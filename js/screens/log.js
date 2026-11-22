// Log a purchase — amount keypad, note, envelope chips, one tap to save. Utilities ask which
// bill; Debt payoff asks which debt; a jar envelope logs a deposit into its jar.

import * as S from '../storage.js';
import * as M from '../model.js';
import * as A from '../actions.js';
import { ICON, toast } from '../ui.js';
import { utilitiesWrapUp } from '../sheets.js';
import { esc, money, dayKey, parseDay, addDays } from '../util.js';

const st = { amount: '', note: '', envId: null, billId: null, debtId: null, date: null };

export function reset(envId = null) {
  Object.assign(st, { amount: '', note: '', envId, billId: null, debtId: null, date: null });
}

const cents = () => Math.round((parseFloat(st.amount) || 0) * 100);

export function render() {
  const meId = M.meId();
  const envs = M.loggable(meId);
  if (st.envId && !envs.some((e) => e.id === st.envId)) st.envId = null;
  if (!st.envId && envs.length) st.envId = envs.find((e) => e.kind === 'guilt')?.id || envs[0].id;
  const env = st.envId ? S.get('envelopes', st.envId) : null;
  const c = cents();
  const date = st.date || dayKey();

  let sub = '';
  if (env?.special === 'utilities') {
    const u = M.utilitiesStatus(env);
    if (!st.billId || !u.rows.some((r) => r.id === st.billId)) st.billId = (u.rows.find((r) => !r.paid) || u.rows[0])?.id || null;
    sub = `<div class="small muted">Which bill?</div><div class="chips" role="radiogroup" aria-label="Bill" style="margin-top:-6px">${u.rows.map((r) =>
      `<button class="chip" role="radio" aria-checked="${r.id === st.billId}" data-act="bill" data-id="${r.id}">${esc(r.name)}${r.paid ? ' ✓' : ''}</button>`).join('') || '<span class="help">Add bills by editing the Utilities envelope.</span>'}</div>`;
  } else if (env?.special === 'debt') {
    const debts = M.debtsOf(meId);
    if (!st.debtId || !debts.some((d) => d.id === st.debtId)) st.debtId = debts[0]?.id || null;
    sub = `<div class="small muted">Which debt?</div><div class="chips" role="radiogroup" aria-label="Debt" style="margin-top:-6px">${debts.map((d) =>
      `<button class="chip" role="radio" aria-checked="${d.id === st.debtId}" data-act="debt" data-id="${d.id}">${esc(d.name)}</button>`).join('') || '<span class="help">Add your debts on the Debt tab.</span>'}</div>`;
  }

  // Tomorrow's guilt-free, before and after this purchase.
  let preview = '';
  const g = M.guiltFree(meId);
  if (env && g.hasGuilt && g.tomorrow != null) {
    const after = M.tomorrowIf(meId, env.id, c);
    preview = `<div class="between" style="align-items:center;background:var(--gold-bg);border-radius:12px;padding:12px 14px">
      <div class="small" style="color:var(--gold-ink-2)">Tomorrow's guilt-free</div>
      <div style="font-size:14px">${after !== g.tomorrow ? `<s style="color:#A39878">${money(g.tomorrow, { cents: true })}</s> <span style="font-weight:500;margin-left:4px">${money(after, { cents: true })}</span>` : `<span style="font-weight:500">${money(g.tomorrow, { cents: true })}</span>`}</div></div>`;
  }

  const verb = env?.special === 'jar' ? `Deposit ${money(c, { cents: c % 100 !== 0 })} into ${esc(S.get('jars', env.link_id)?.name || 'jar')}`
    : env?.special === 'debt' ? `Pay ${money(c, { cents: c % 100 !== 0 })} toward ${esc(S.get('debts', st.debtId)?.name || 'debt')}`
    : env ? `Pull ${money(c, { cents: c % 100 !== 0 })} from ${esc(env.name)}` : 'Log';

  const dateLabel = date === dayKey() ? 'Today' : date === addDays(dayKey(), -1) ? 'Yesterday' : parseDay(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  return `<section class="screen no-nav log-screen">
    <div class="top">
      <a class="icon-btn" href="#today" aria-label="Close">${ICON.close}</a>
      <div class="center">${env?.special === 'jar' ? 'Log a deposit' : env?.special === 'debt' ? 'Log a payment' : 'Log a purchase'}</div>
      <label class="icon-btn" style="width:auto;padding:0 12px;font-size:13px;position:relative" aria-label="Date">${dateLabel}<input type="date" data-act="date" value="${date}" max="${dayKey()}" style="position:absolute;inset:0;opacity:0"></label>
    </div>
    <div class="amount-card">
      <div class="label">AMOUNT</div>
      <div class="amount${c ? '' : ' empty'}" aria-live="polite">${st.amount ? `$${esc(st.amount)}` : '$0'}</div>
      <label class="sr" for="lnote">Note</label>
      <input id="lnote" data-act="note" value="${esc(st.note)}" placeholder="What was it? (optional)" autocomplete="off">
    </div>
    <div class="small muted">Which envelope?</div>
    <div class="env-chips" role="radiogroup" aria-label="Envelope" style="margin-top:-6px">${envs.map((e) => {
      const [bg, bar] = M.pal(e.color);
      const on = e.id === st.envId;
      return `<button class="env-chip" role="radio" aria-checked="${on}" data-act="env" data-id="${e.id}" style="background:${bg};border-color:${on ? bar : 'transparent'}">${esc(e.name)}${e.owner === M.JOINT ? '<br><span class="tiny muted">joint</span>' : ''}</button>`;
    }).join('') || '<span class="help">No envelopes yet.</span>'}</div>
    ${sub}
    ${preview}
    <div class="push">
      <div class="keypad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '←'].map((k) =>
        `<button data-act="key" data-k="${k}" aria-label="${k === '←' ? 'Delete' : k}">${k}</button>`).join('')}</div>
      <button class="btn" data-act="save" ${c > 0 && env && !(env.special === 'debt' && !st.debtId) ? '' : 'disabled'}>${verb}</button>
    </div>
  </section>`;
}

function press(k) {
  if (k === '←') st.amount = st.amount.slice(0, -1);
  else if (k === '.') { if (!st.amount.includes('.')) st.amount = (st.amount || '0') + '.'; }
  else {
    const [, dec] = st.amount.split('.');
    if (dec != null && dec.length >= 2) return;
    if (st.amount.replace('.', '').length >= 7) return;
    st.amount = st.amount === '0' ? k : st.amount + k;
  }
}

export function bind(root, { rerender, go }) {
  root.querySelector('[data-act="note"]')?.addEventListener('input', (e) => { st.note = e.target.value; });
  root.querySelector('[data-act="date"]')?.addEventListener('change', (e) => { st.date = e.target.value || null; rerender(); });
  root.onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'key') { press(b.dataset.k); rerender(); }
    else if (act === 'env') { st.envId = b.dataset.id; rerender(); }
    else if (act === 'bill') { st.billId = b.dataset.id; rerender(); }
    else if (act === 'debt') { st.debtId = b.dataset.id; rerender(); }
    else if (act === 'save') save(go);
  };
}

/** Hardware keyboard on desktop: digits, dot, backspace, Enter. */
export function onKey(e, { rerender, go }) {
  if (e.target.closest('input')) { if (e.key === 'Enter') save(go); return; }
  if (/^[0-9.]$/.test(e.key)) { press(e.key); rerender(); }
  else if (e.key === 'Backspace') { press('←'); rerender(); }
  else if (e.key === 'Enter') save(go);
}

function save(go) {
  const env = S.get('envelopes', st.envId);
  const c = cents();
  if (!env || c <= 0) return;
  const t = { envelope_id: env.id, amount: c, note: st.note, date: st.date || dayKey() };
  if (env.special === 'utilities') { t.bill_id = st.billId; if (!t.note) t.note = env.bills?.find((b) => b.id === st.billId)?.name || ''; }
  if (env.special === 'debt') { if (!st.debtId) return; t.debt_id = st.debtId; if (!t.note) t.note = S.get('debts', st.debtId)?.name || ''; }
  if (env.special === 'jar') { t.jar_id = env.link_id; if (!t.note) t.note = 'Deposit'; }
  const id = A.logTxn(t);
  const label = env.special === 'jar' ? `Deposited ${money(c, { cents: true })}` : `${money(c, { cents: true })} from ${env.name}`;
  reset(null);
  go('#today');
  toast(label, { action: 'Undo', onAction: () => A.deleteTxn(id) });
  if (env.special === 'utilities') {
    const u = M.utilitiesStatus(env);
    if (u.allPaid && !u.reconciled) setTimeout(() => utilitiesWrapUp(env.id), 350);
  }
}
