// actions.js — every write the app makes, in plain verbs. Screens call these; these call storage.

import * as S from './storage.js';
import * as M from './model.js';
import { uuid, dayKey, monthKey, nowISO, sum } from './util.js';

// ---------- Purchases ----------

export function logTxn({ envelope_id = null, amount, note = '', date = dayKey(), bill_id = null, debt_id = null, jar_id = null, user_id = M.meId(), source = null }) {
  return S.put('txns', uuid(), { user_id, envelope_id, amount, note: note.trim(), date, bill_id, debt_id, jar_id, source });
}
export const deleteTxn = (id) => S.del('txns', id);
export const restoreTxn = (t) => S.put('txns', t.id, { ...t });

// ---------- Moving money ----------

/** This-month moves (covering an overspent envelope, rebalancing). pulls: [{id, amount}] */
export function moveIn(toId, pulls, month = monthKey()) {
  S.batch(() => pulls.filter((p) => p.amount > 0).forEach((p) => {
    S.put('moves', uuid(), { month, from_id: p.id, to_id: toId, amount: p.amount });
  }));
}
/** This-month move out of one envelope into several. */
export function moveOut(fromId, gives, month = monthKey()) {
  S.batch(() => gives.filter((g) => g.amount > 0).forEach((g) => {
    S.put('moves', uuid(), { month, from_id: fromId, to_id: g.id, amount: g.amount });
  }));
}

/** Permanent budget changes: lower each envelope's monthly budget by its amount. */
export function reduceBudgets(pulls) {
  S.batch(() => pulls.filter((p) => p.amount > 0).forEach((p) => {
    const e = S.get('envelopes', p.id);
    if (e) S.put('envelopes', e.id, { budget: Math.max(0, (e.budget || 0) - p.amount) });
  }));
}

export function raiseTotal(userId, by) {
  const b = M.budgetOf(userId);
  if (b.mode === 'income') S.put('budgets', userId, { mode: 'total', total: b.total + by, income: b.income });
  else S.put('budgets', userId, { total: b.total + by });
}

export function setBudget(userId, { mode, income, total }) {
  S.put('budgets', userId, { mode, income: income || 0, total: mode === 'income' ? (income || 0) : (total || 0) });
}

// ---------- Envelopes ----------

export function saveEnvelope(fields) {
  const id = fields.id || uuid();
  const existing = S.get('envelopes', id);
  const sort = existing?.sort ?? (Math.max(0, ...M.envelopesOf(fields.owner).map((e) => e.sort ?? 0)) + 1);
  S.put('envelopes', id, { sort, ...fields, id: undefined });
  return id;
}
export const archiveEnvelope = (id) => S.put('envelopes', id, { archived: true });

// ---------- Joint envelopes ----------

/** Creates/updates a joint envelope and a matching "share" envelope in each contributor's budget. */
export function saveJoint({ id, name, color, kind = 'must', shares }) {
  return S.batch(() => {
    const jid = id || uuid();
    const budget = sum(Object.values(shares));
    saveEnvelope({ id: jid, owner: M.JOINT, name, color, kind, budget, shares });
    Object.entries(shares).forEach(([uid, amt]) => {
      const share = S.where('envelopes', (e) => e.special === 'share' && e.link_id === jid && e.owner === uid)[0];
      saveEnvelope({ id: share?.id, owner: uid, name, color, kind: 'must', special: 'share', link_id: jid, budget: amt, archived: amt <= 0 });
    });
    return jid;
  });
}

// ---------- Jars ----------

/** Creates/updates a jar and a contribution envelope for each contributor. */
export function saveJar({ id, owner, name, goal, color, shares, start_balance }) {
  return S.batch(() => {
    const jid = id || uuid();
    const fields = { owner, name, goal, color, shares };
    if (start_balance != null) fields.start_balance = start_balance;
    S.put('jars', jid, fields);
    Object.entries(shares).forEach(([uid, amt]) => {
      const env = S.where('envelopes', (e) => e.special === 'jar' && e.link_id === jid && e.owner === uid)[0];
      saveEnvelope({ id: env?.id, owner: uid, name, color, kind: 'must', special: 'jar', link_id: jid, budget: amt, archived: amt <= 0 });
    });
    return jid;
  });
}

/** Put money in a jar. If it comes from the person's jar envelope, it's spent from there too. */
export function depositToJar(jarId, amount, { fromEnvelope = true, userId = M.meId(), source = 'deposit', date = dayKey() } = {}) {
  const env = fromEnvelope ? M.jarEnvelopes(jarId).find((e) => e.owner === userId) : null;
  return logTxn({ envelope_id: env?.id ?? null, amount, jar_id: jarId, user_id: userId, note: 'Deposit', source, date });
}

export function archiveJar(id) {
  S.batch(() => {
    S.put('jars', id, { archived: true });
    M.jarEnvelopes(id).forEach((e) => archiveEnvelope(e.id));
  });
}

// ---------- Debts ----------

export function saveDebt(fields) {
  const id = fields.id || uuid();
  const prev = S.get('debts', id);
  const payload = { ...fields };
  delete payload.id;
  // A new balance means a new statement: payments logged before now no longer count against it.
  if (!prev || (payload.balance != null && payload.balance !== prev.balance)) payload.as_of = nowISO();
  S.put('debts', id, payload);
  return id;
}
export const archiveDebt = (id) => S.put('debts', id, { archived: true });

/** Total planned payments for a person's debts (what the debt envelope should hold). */
export const debtPlanTotal = (userId) => sum(M.debtsOf(userId), (d) => d.payment || 0);

export function syncDebtEnvelope(userId, budget = debtPlanTotal(userId)) {
  const env = M.debtEnvelope(userId);
  return saveEnvelope({ id: env?.id, owner: userId, name: env?.name || 'Debt payoff', color: env?.color ?? 8, kind: 'must', special: 'debt', budget });
}

// ---------- Utilities ----------

export function reconcileUtilities(envId, month = monthKey(), outcome = {}) {
  S.put('recons', `${envId}:${month}`, { envelope_id: envId, month, ...outcome });
}

// ---------- Month close-out ----------

/**
 * Close out last month. allocations: [{type: 'jar'|'envelope', id, amount}] — jars get a deposit
 * dated the 1st of this month; envelopes get extra money this month. Anything unallocated resets.
 */
export function closeMonth(userId, month, allocations) {
  const pc = M.pendingClose(userId);
  S.batch(() => {
    const now = monthKey();
    (pc?.month === month ? pc.jarRows : []).forEach((r) => depositToJar(r.env.link_id, r.left, { fromEnvelope: false, userId, source: 'contribution', date: `${now}-01` }));
    allocations.filter((a) => a.amount > 0).forEach((a) => {
      if (a.type === 'jar') depositToJar(a.id, a.amount, { fromEnvelope: false, userId, source: 'rollover', date: `${now}-01` });
      else S.put('moves', uuid(), { month: now, from_id: null, to_id: a.id, amount: a.amount, source: 'rollover' });
    });
    S.put('closes', `${userId}:${month}`, { user_id: userId, month, moved: sum(allocations, (a) => a.amount) });
  });
}

// ---------- Profile ----------

/** One-time migration: the old "set-aside" category was retired (Dec 2026); those envelopes become guilt-free. */
export function migrateKinds() {
  const old = S.where('envelopes', (e) => e.kind === 'setaside');
  if (old.length) S.batch(() => old.forEach((e) => S.put('envelopes', e.id, { kind: 'guilt' })));
}

export function setProfile(fields) { S.put('meta', 'profile', fields); }
