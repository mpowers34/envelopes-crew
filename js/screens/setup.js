// Setup — first run. Explore with sample data, or set up a budget in three short steps:
// your name → income or a monthly total → envelopes (each marked guilt-free or bills & commitments).

import * as S from '../storage.js';
import * as M from '../model.js';
import * as A from '../actions.js';
import { moneyInput } from '../ui.js';
import { esc, money, parseMoney, uuid, monthKey } from '../util.js';

const SUGGESTED = [
  ['Groceries', 50000, 'guilt', 0], ['Dining out', 25000, 'guilt', 1], ['Fun', 15000, 'guilt', 3],
  ['Shopping', 15000, 'guilt', 2], ['Coffee', 5000, 'guilt', 6], ['Gas', 12000, 'guilt', 5],
  ['Gifts', 5000, 'guilt', 7], ['Utilities', 20000, 'must', 8], ['Phone', 0, 'must', 4],
];

const st = { step: 0, name: '', mode: 'income', amount: 0, envs: null, bills: ['Electric', 'Internet'] };

function initEnvs() {
  st.envs = SUGGESTED.map(([name, budget, kind, color]) => ({ name, budget, kind, color, on: name !== 'Phone' && name !== 'Shopping', special: name === 'Utilities' ? 'utilities' : null }));
}

export function render() {
  if (!st.envs) initEnvs();
  if (st.step === 0) {
    return `<section class="screen no-nav" style="min-height:100dvh;justify-content:center">
      <div class="hero-title">Envelopes Crew</div>
      <div class="small muted" style="line-height:1.5;margin-top:-8px">A shared envelope budget for two. Your own envelopes, a daily guilt-free number, and jars you fill together.</div>
      <button class="btn" data-act="start">Set up my budget</button>
      <button class="btn secondary" data-act="demo">Explore with sample data</button>
      <div class="help" style="text-align:center">Your data stays on this device for now.</div>
    </section>`;
  }
  const steps = `<div class="steps">${[1, 2, 3].map((i) => `<i class="${i <= st.step ? 'on' : ''}"></i>`).join('')}</div>`;
  if (st.step === 1) {
    return `<section class="screen no-nav">${steps}
      <div class="hero-title">What should we call you?</div>
      <input class="input" data-act="name" value="${esc(st.name)}" placeholder="Your first name" autocomplete="given-name">
      <button class="btn" data-act="next">Next</button>
    </section>`;
  }
  if (st.step === 2) {
    return `<section class="screen no-nav">${steps}
      <div class="hero-title">How do you want to budget?</div>
      <div class="seg" role="radiogroup">
        <button role="radio" aria-checked="${st.mode === 'income'}" data-act="mode" data-value="income">Start from income</button>
        <button role="radio" aria-checked="${st.mode === 'total'}" data-act="mode" data-value="total">Set a total</button>
      </div>
      <label class="field"><span>${st.mode === 'income' ? 'Monthly take-home income' : 'How much you\'ll budget each month'}</span>${moneyInput('amt', st.amount)}
      <span class="help">${st.mode === 'income' ? 'You\'ll divide your income into envelopes.' : 'No need to share your income — just the amount you want to divide into envelopes.'}</span></label>
      <div class="btn-row"><button class="btn secondary" data-act="back">Back</button><button class="btn" data-act="next">Next</button></div>
    </section>`;
  }
  const total = st.envs.filter((e) => e.on).reduce((a, e) => a + e.budget, 0);
  const left = st.amount - total;
  return `<section class="screen no-nav">${steps}
    <div class="hero-title">Your envelopes</div>
    <div class="small muted" style="margin-top:-8px;line-height:1.5">Pick the ones you want and set a monthly amount. Mark each as <b>guilt-free</b> (discretionary spending; counts toward your daily number) or <b>bills &amp; commitments</b> (non-negotiables). Saving for something? Make a jar later; its monthly contribution gets its own envelope. You can change all of this later.</div>
    <div class="stack-sm">${st.envs.map((e, i) => `<div class="check-row" style="flex-wrap:wrap;${e.on ? `background:${M.pal(e.color)[0]}` : ''}">
        <input type="checkbox" data-act="toggle" data-i="${i}" ${e.on ? 'checked' : ''} aria-label="Use ${esc(e.name)}">
        <span class="grow" style="font-weight:500">${esc(e.name)}</span>
        ${moneyInput(`b-${i}`, e.budget, { sm: true, attrs: `data-budget="${i}"` })}
        ${e.on && !e.special ? `<div class="seg" style="width:100%" role="radiogroup" aria-label="${esc(e.name)} type">${Object.entries(M.KINDS).map(([k, v]) => `<button role="radio" aria-checked="${e.kind === k}" data-act="kind" data-i="${i}" data-value="${k}" style="height:30px;font-size:12px">${v.label}</button>`).join('')}</div>` : ''}
        ${e.on && e.special === 'utilities' ? `<div style="width:100%" class="stack-sm"><span class="tiny muted">Which utilities do you pay each month?</span><div class="chips">${M.UTILITY_CHOICES.map((n) => `<button class="chip" role="checkbox" aria-checked="${st.bills.includes(n)}" data-act="bill" data-value="${n}" style="height:32px">${n}</button>`).join('')}</div></div>` : ''}
      </div>`).join('')}
      <div class="row"><input class="input" data-act="custom" placeholder="Add your own envelope"><button class="btn-chip" data-act="add">Add</button></div>
    </div>
    <div class="between small" style="position:sticky;bottom:0;background:var(--paper);padding:10px 0"><span class="muted">In envelopes: ${money(total)}</span><span class="${left < 0 ? 'red' : 'muted'}">${left >= 0 ? `${money(left)} left to assign` : `${money(-left)} over`}</span></div>
    <div class="help">Joint envelopes, jars and debts come next, from the app itself.</div>
    <div class="btn-row"><button class="btn secondary" data-act="back">Back</button><button class="btn" data-act="finish">Finish</button></div>
  </section>`;
}

function syncInputs(root) {
  const n = root.querySelector('[data-act="name"]');
  if (n) st.name = n.value;
  const a = root.querySelector('[name="amt"]');
  if (a) st.amount = parseMoney(a.value);
  root.querySelectorAll('[data-budget]').forEach((inp) => { st.envs[Number(inp.dataset.budget)].budget = parseMoney(inp.value); });
}

export function bind(root, { rerender, go }) {
  root.querySelectorAll('[data-budget]').forEach((inp) => inp.addEventListener('change', () => { syncInputs(root); rerender(); }));
  root.onclick = async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.tagName === 'INPUT' && b.type !== 'checkbox') return;
    syncInputs(root);
    const act = b.dataset.act;
    if (act === 'demo') {
      const { seedDemo } = await import('../demo.js');
      await S.resetAll();
      seedDemo();
      go('#today');
      return;
    }
    if (act === 'start') st.step = 1;
    else if (act === 'next') {
      if (st.step === 1 && !st.name.trim()) { root.querySelector('[data-act="name"]').focus(); return; }
      if (st.step === 2 && !st.amount) { root.querySelector('[name="amt"]').focus(); return; }
      st.step++;
    } else if (act === 'back') st.step--;
    else if (act === 'mode') st.mode = b.dataset.value;
    else if (act === 'toggle') st.envs[Number(b.dataset.i)].on = b.checked;
    else if (act === 'kind') st.envs[Number(b.dataset.i)].kind = b.dataset.value;
    else if (act === 'bill') { const v = b.dataset.value; st.bills = st.bills.includes(v) ? st.bills.filter((x) => x !== v) : [...st.bills, v]; }
    else if (act === 'add') {
      const name = root.querySelector('[data-act="custom"]').value.trim();
      if (name) st.envs.push({ name, budget: 0, kind: 'guilt', color: st.envs.length % M.PALETTE.length, on: true, special: null });
    } else if (act === 'finish') { finish(); go('#today'); return; }
    rerender();
  };
}

function finish() {
  S.batch(() => {
    const me = uuid();
    S.put('users', me, { name: st.name.trim(), color: M.USER_COLORS[0] });
    A.setProfile({ me, setup_done: true, start_month: monthKey(), show_demo_partner: false, demo: false });
    A.setBudget(me, st.mode === 'income' ? { mode: 'income', income: st.amount } : { mode: 'total', total: st.amount });
    st.envs.filter((e) => e.on).forEach((e) => A.saveEnvelope({
      owner: me, name: e.name, budget: e.budget, kind: e.special === 'utilities' ? 'must' : e.kind, color: e.color, special: e.special,
      bills: e.special === 'utilities' ? st.bills.map((name) => ({ id: uuid(), name })) : undefined,
    }));
  });
  Object.assign(st, { step: 0, envs: null });
}
