// model.js — read-only derivations over storage: what's left, guilt-free today, utilities
// status, month close-out, jar and debt balances. Pure functions of the stored rows plus
// "today", so every screen agrees on the numbers.

import * as S from './storage.js';
import { today, dayKey, monthKey, monthOfDay, daysInMonth, addMonths, sum, addDays } from './util.js';

export const JOINT = 'joint';

/** Envelope categories you can pick. The third category, Jars, holds the monthly contribution
 *  envelopes that jars (savings goals) create; those aren't picked here (special: 'jar'). */
export const KINDS = {
  guilt: { label: 'Guilt-free', help: 'Discretionary spending. Counts toward your daily guilt-free number and your gold stars.' },
  must: { label: 'Bills & commitments', help: 'Bills and other non-negotiables. Not counted as discretionary.' },
};

/** Envelope colors: [light fill, darker bar]. Lifted from the Stationery mock-ups. */
export const PALETTE = [
  ['#E3ECE5', '#86A994'], ['#F2E3DB', '#C3907B'], ['#E2E8F0', '#8099B5'], ['#E8E4F0', '#9B8EBE'],
  ['#F1E4E9', '#BF91A2'], ['#F2ECD9', '#BBA266'], ['#ECE4DB', '#A38B74'], ['#DFEBEA', '#7FA6A3'],
  ['#E9E7E3', '#9C978E'],
];
export const pal = (i) => PALETTE[((i ?? 0) % PALETTE.length + PALETTE.length) % PALETTE.length];

export const USER_COLORS = ['#CDB46A', '#CF9DAE', '#8FA9C8', '#B49BC9'];
export const JOINT_COLOR = '#93B8A4';

export const UTILITY_CHOICES = ['Electric', 'Gas', 'Water', 'Internet', 'Phone', 'Trash'];

export const DEBT_TYPES = {
  card: { label: 'Credit card', method: 'daily' },
  student: { label: 'Student loan', method: 'simple' },
  mortgage: { label: 'Mortgage', method: 'monthly' },
  auto: { label: 'Auto loan', method: 'simple' },
  personal: { label: 'Personal loan', method: 'monthly' },
  other: { label: 'Other', method: 'monthly' },
};
export const INTEREST_METHODS = {
  daily: 'Compounds daily (most credit cards)',
  simple: 'Simple daily interest (most student and auto loans)',
  monthly: 'Compounds monthly (mortgages, most personal loans)',
};

// ---------- People ----------

export const profile = () => S.get('meta', 'profile') || {};
export const meId = () => profile().me;
export const me = () => S.get('users', meId());
export const user = (id) => S.get('users', id);

/** Everyone in the household that's visible right now (the sample partner can be hidden). */
export function people() {
  const p = profile();
  return S.all('users')
    .filter((u) => u.id === p.me || (!u.is_demo || p.show_demo_partner !== false))
    .sort((a, b) => (a.id === p.me ? -1 : b.id === p.me ? 1 : (a.created_at < b.created_at ? -1 : 1)));
}
export const partners = () => people().filter((u) => u.id !== meId());
export const ownerName = (owner) => (owner === JOINT ? 'Joint' : user(owner)?.name ?? '—');
export const ownerColor = (owner) => (owner === JOINT ? JOINT_COLOR : user(owner)?.color ?? '#999');

/** Can the current user change this envelope / jar? Own and joint: yes. Partner's: view only. */
export const canEdit = (owner) => owner === meId() || owner === JOINT;

// ---------- Budget totals ----------

export function budgetOf(userId) {
  const b = S.get('budgets', userId) || {};
  const total = b.mode === 'income' ? (b.income || 0) : (b.total || 0);
  return { mode: b.mode || 'total', income: b.income || 0, total };
}

export const envelopesOf = (owner) => S.where('envelopes', (e) => e.owner === owner && !e.archived)
  .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || (a.created_at < b.created_at ? -1 : 1));

/** Budgeted across a person's envelopes (shares of joint envelopes and jar contributions included). */
export const assigned = (userId) => sum(envelopesOf(userId), (e) => e.budget || 0);
export const unassigned = (userId) => budgetOf(userId).total - assigned(userId);

// ---------- Envelope status for a month ----------

const txnMonth = (t) => monthOfDay(t.date);

export function envStatus(env, month = monthKey()) {
  const budget = env.budget || 0;
  const moves = S.where('moves', (m) => m.month === month && (m.from_id === env.id || m.to_id === env.id));
  const moved = sum(moves, (m) => (m.to_id === env.id ? m.amount : -m.amount));
  const funded = budget + moved;
  const spent = env.special === 'share'
    ? funded // a share of a joint envelope is handed over in full each month
    : sum(S.where('txns', (t) => t.envelope_id === env.id && txnMonth(t) === month), (t) => t.amount);
  const available = funded - spent;
  return { budget, moved, funded, spent, available, over: available < 0 };
}

export const txnsFor = (envId, month = monthKey()) => S.where('txns', (t) => t.envelope_id === envId && txnMonth(t) === month)
  .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.created_at < b.created_at ? 1 : -1));

/** Envelopes this person can log a purchase against: their own (not joint shares) + joint ones. */
export const loggable = (userId) => [
  ...envelopesOf(userId).filter((e) => e.special !== 'share'),
  ...envelopesOf(JOINT),
];

/** Envelopes money can be pulled from (by the current user) when covering or rebalancing. */
export const pullable = (userId, excludeId) => envelopesOf(userId)
  .filter((e) => e.id !== excludeId && e.special !== 'share' && e.special !== 'debt');

// ---------- Guilt-free spending ----------

/** Purchases count as spending; deposits into jars, debt payments and joint shares don't. */
export const isSpending = (t) => !t.jar_id && !t.debt_id && !!t.envelope_id;

export function guiltFree(userId) {
  const mk = monthKey();
  const dk = dayKey();
  const dim = daysInMonth(mk);
  const day = today().getDate();
  const daysLeft = dim - day + 1; // including today
  const envs = envelopesOf(userId).filter((e) => e.kind === 'guilt');
  const ids = new Set(envs.map((e) => e.id));
  const remainingNow = sum(envs, (e) => envStatus(e, mk).available);
  const spentToday = sum(S.where('txns', (t) => ids.has(t.envelope_id) && t.date === dk), (t) => t.amount);
  const startOfDay = remainingNow + spentToday;
  const todayAmt = Math.max(0, Math.floor(startOfDay / daysLeft));
  const left = todayAmt - spentToday;
  const tomorrow = daysLeft > 1 ? Math.max(0, Math.floor(remainingNow / (daysLeft - 1))) : null;
  const monthlyGuilt = sum(envs, (e) => e.budget || 0);
  return { today: todayAmt, left, spentToday, tomorrow, remainingNow, daysLeft, day, dim, monthlyGuilt, hasGuilt: envs.length > 0 };
}

/** What tomorrow's number would be if `extraCents` more were spent today from envelope `envId`. */
export function tomorrowIf(userId, envId, extraCents) {
  const g = guiltFree(userId);
  if (g.tomorrow == null) return null;
  const env = S.get('envelopes', envId);
  const counts = env && env.owner === userId && env.kind === 'guilt';
  return Math.max(0, Math.floor((g.remainingNow - (counts ? extraCents : 0)) / (g.daysLeft - 1)));
}

/** Per-day spending (purchases only) for the last n days, oldest first. */
export function dailySpend(userId, n = 7) {
  const out = [];
  const dk = dayKey();
  for (let i = n - 1; i >= 0; i--) {
    const d = addDays(dk, -i);
    const v = sum(S.where('txns', (t) => t.user_id === userId && t.date === d && isSpending(t)), (t) => t.amount);
    out.push({ day: d, amount: v, isToday: i === 0 });
  }
  return out;
}

/** Star rules a person can pick in Settings. */
export const STAR_MODES = {
  zero: { label: 'No-spend', help: 'A gold star for each day with no discretionary spending.' },
  low: { label: 'Low-spend', help: 'A gold star for each day your discretionary spending stays at or under your bar.' },
  hybrid: { label: 'Hybrid', help: 'A gold star for days at or under your bar, and a platinum star for days with no discretionary spending.' },
};

/** Discretionary spending: purchases this person made from guilt-free envelopes (their own or joint).
 *  Bills & commitments, joint shares, debt payments and jar contributions don't count. */
export function discretionarySpent(userId, dk) {
  return sum(S.where('txns', (t) => t.user_id === userId && t.date === dk && isSpending(t)), (t) => {
    const e = S.get('envelopes', t.envelope_id);
    return e && e.kind === 'guilt' && !e.special ? t.amount : 0;
  });
}

/** This person's star settings. The bar defaults to the even daily share of guilt-free money, in whole dollars. */
export function starSettings(userId) {
  const u = user(userId) || {};
  const g = guiltFree(userId);
  const evenShare = Math.max(100, Math.floor(g.monthlyGuilt / g.dim / 100) * 100);
  const mode = STAR_MODES[u.star_mode] ? u.star_mode : 'low';
  return { mode, bar: u.star_bar ?? evenShare, barIsDefault: u.star_bar == null };
}

/** Stars for each day this month so far. Each day's star is 'platinum', 'gold', 'none', or null for today. */
export function goldStars(userId) {
  const mk = monthKey();
  const g = guiltFree(userId);
  const { mode, bar } = starSettings(userId);
  const days = [];
  const started = profile().created_at ? dayKey(new Date(profile().created_at)) : '';
  for (let d = 1; d <= g.day; d++) {
    const dk = `${mk}-${String(d).padStart(2, '0')}`;
    if (dk < started && !profile().demo) continue; // no stars for days before you started
    const spent = discretionarySpent(userId, dk);
    let star = null;
    if (d < g.day) {
      if (mode === 'zero') star = spent === 0 ? 'gold' : 'none';
      else if (mode === 'low') star = spent <= bar ? 'gold' : 'none';
      else star = spent === 0 ? 'platinum' : spent <= bar ? 'gold' : 'none';
    }
    days.push({ day: dk, spent, star });
  }
  return {
    mode, bar, days,
    gold: days.filter((x) => x.star === 'gold').length,
    platinum: days.filter((x) => x.star === 'platinum').length,
    finished: days.length - 1,
  };
}

// ---------- Utilities ----------

export function utilitiesStatus(env, month = monthKey()) {
  const bills = env.bills || [];
  const txns = txnsFor(env.id, month);
  const rows = bills.map((b) => {
    const paid = txns.filter((t) => t.bill_id === b.id && !t.jar_id);
    return { ...b, paid: paid.length > 0, amount: sum(paid, (t) => t.amount) };
  });
  const actual = sum(rows, (r) => r.amount);
  const allPaid = rows.length > 0 && rows.every((r) => r.paid);
  const recon = S.get('recons', `${env.id}:${month}`);
  return { rows, actual, budget: env.budget || 0, diff: (env.budget || 0) - actual, allPaid, reconciled: !!recon };
}

// ---------- Jars ----------

export const jarsVisible = () => {
  const ids = new Set(people().map((u) => u.id));
  return S.where('jars', (j) => !j.archived && (j.owner === JOINT || ids.has(j.owner)))
    .sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
};
export const jarBalance = (jar) => (jar.start_balance || 0) + sum(S.where('txns', (t) => t.jar_id === jar.id), (t) => t.amount);
export const jarMonthly = (jar) => sum(Object.values(jar.shares || {}));
export const jarEnvelopes = (jarId) => S.where('envelopes', (e) => e.special === 'jar' && e.link_id === jarId && !e.archived);
export function jarDepositedThisMonth(jar, userId) {
  const mk = monthKey();
  return sum(S.where('txns', (t) => t.jar_id === jar.id && txnMonth(t) === mk && (!userId || t.user_id === userId)), (t) => t.amount);
}
/** Month the goal is reached at the current monthly contribution, or null. */
export function jarEta(jar) {
  const left = (jar.goal || 0) - jarBalance(jar);
  if (left <= 0) return { done: true };
  const m = jarMonthly(jar);
  if (!m) return null;
  return { done: false, months: Math.ceil(left / m), month: addMonths(monthKey(), Math.ceil(left / m)) };
}

// ---------- Debts ----------

export const debtsOf = (owner) => S.where('debts', (d) => d.owner === owner && !d.archived)
  .sort((a, b) => (a.created_at < b.created_at ? -1 : 1));

/** Balance = last statement balance the user entered, minus payments logged since. */
export function debtBalance(debt) {
  const paid = sum(S.where('txns', (t) => t.debt_id === debt.id && t.created_at >= (debt.as_of || '')), (t) => t.amount);
  return Math.max(0, (debt.balance || 0) - paid);
}
export const debtEnvelope = (userId) => envelopesOf(userId).find((e) => e.special === 'debt');

// ---------- Month close-out ----------

/** The previous month, if it's after this person started and hasn't been closed out yet. */
export function pendingClose(userId) {
  const p = profile();
  const prev = addMonths(monthKey(), -1);
  if (!p.start_month || prev < p.start_month) return null;
  if (S.get('closes', `${userId}:${prev}`)) return null;
  const all = envelopesOf(userId)
    .filter((e) => e.special !== 'share' && monthOfDay(dayKey(new Date(e.created_at))) <= prev)
    .map((e) => ({ env: e, left: envStatus(e, prev).available }))
    .filter((r) => r.left > 0);
  // Unspent jar contributions go into their jar automatically; everything else is the person's call.
  const jarRows = all.filter((r) => r.env.special === 'jar' && S.get('jars', r.env.link_id));
  const rows = all.filter((r) => !jarRows.includes(r));
  return { month: prev, rows, jarRows, total: sum(rows, (r) => r.left) };
}
