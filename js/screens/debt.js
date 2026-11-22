// Debt — payoff calculator. Each debt's payoff date and the overall debt-free date at your
// current plan, the minimum-payments-only comparison, and a sandbox to try other numbers
// without saving anything.

import * as S from '../storage.js';
import * as M from '../model.js';
import * as A from '../actions.js';
import { simulate } from '../debt.js';
import { ICON, moneyInput } from '../ui.js';
import { esc, money, dollars, monthKey, addMonths, monthYear, monthStart, parseMoney, sum } from '../util.js';

const STRATEGIES = [['none', 'As planned'], ['avalanche', 'Avalanche'], ['snowball', 'Snowball']];
const STRATEGY_HELP = {
  none: 'Each debt gets the payment you set. When one is paid off, that money goes back to you.',
  avalanche: 'Same total each month. Minimums on everything; the rest goes to the highest interest rate first, then rolls to the next. Saves the most interest.',
  snowball: 'Same total each month. Minimums on everything; the rest goes to the smallest balance first, then rolls to the next. Quicker wins.',
};

const when = (months) => (months == null ? 'Never at this rate' : months === 0 ? 'Paid off' : monthYear(monthStart(addMonths(monthKey(), months))));
const span = (months) => {
  if (months == null) return '—';
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y ? `${y} yr` : '', m ? `${m} mo` : ''].filter(Boolean).join(' ') || '0 mo';
};

function debtInputs(debts) {
  return debts.map((d) => ({ id: d.id, balance: M.debtBalance(d), apr: d.apr, method: d.method, min_payment: d.min_payment, payment: d.payment }));
}

export function render(ui) {
  const meId = M.meId();
  const debts = M.debtsOf(meId);
  const strategy = M.profile().debt_strategy || 'none';
  if (!debts.length) {
    return `<section class="screen">
      <div class="top"><div class="title">Debt payoff</div></div>
      <div class="help" style="font-size:14px;line-height:1.5">Add your credit cards, loans and mortgage to see when each one is paid off, your debt-free date, and how much interest you'd save by paying more.</div>
      <button class="dashed" style="min-height:56px" data-act="new-debt">+ Add a debt</button>
    </section>`;
  }
  const inputs = debtInputs(debts);
  const plan = simulate(inputs, { strategy });
  const mins = simulate(inputs, { minimumOnly: true });
  const total = sum(inputs, (d) => d.balance);
  const env = M.debtEnvelope(meId);
  const envSt = env ? M.envStatus(env) : null;

  // Sandbox (never saved unless you tap "Use these numbers")
  ui.sandbox ||= { payments: {}, strategy };
  const sb = ui.sandbox;
  const sbPayments = Object.fromEntries(inputs.map((d) => [d.id, sb.payments[d.id] ?? d.payment]));
  const trial = simulate(inputs, { payments: sbPayments, strategy: sb.strategy });
  const changed = inputs.some((d) => sbPayments[d.id] !== d.payment) || sb.strategy !== strategy;
  const dInterest = plan.interest - trial.interest; // positive = trial saves money
  const dMonths = (plan.months ?? Infinity) - (trial.months ?? Infinity);

  const savedVsMin = mins.never ? null : mins.interest - plan.interest;

  return `<section class="screen">
    <div class="top"><div class="title">Debt payoff</div><button class="btn-chip" data-act="new-debt">+ Add</button></div>

    <section class="gf" aria-label="Debt-free date">
      <div class="label">Debt-free</div>
      <div class="big" style="font-size:38px;margin-top:6px">${when(plan.months)}</div>
      <div class="note">${plan.never ? 'At least one debt never gets paid off at the current payments — the payment doesn\'t cover the interest.' : `${span(plan.months)} from now · ${dollars(plan.interest)} in interest on ${money(total)} owed.`}</div>
    </section>

    <div class="field"><span>Payoff method</span>${segHtml('strategy', strategy)}<span class="help">${STRATEGY_HELP[strategy]}</span></div>

    <div class="compare">
      <div><div class="h">Your plan</div><div class="v">${when(plan.months)}</div><div class="tiny muted">${plan.never ? '—' : `${dollars(plan.interest)} interest`}</div></div>
      <div><div class="h">Minimums only</div><div class="v">${when(mins.months)}</div><div class="tiny muted">${mins.never ? 'never paid off' : `${dollars(mins.interest)} interest`}</div></div>
    </div>
    ${savedVsMin != null && !plan.never ? `<div class="small green" style="margin-top:-6px">Your plan saves ${dollars(savedVsMin)} in interest and ${span(mins.months - plan.months)} versus paying only the minimums.</div>` : ''}

    ${env ? `<button class="notice" data-act="env" data-id="${env.id}" style="text-align:left;width:100%">
      <div class="text"><b>${esc(env.name)}</b> envelope: ${money(env.budget)} a month · ${money(envSt.spent)} paid so far this month</div>${ICON.chev}</button>` : ''}

    <section class="stack-sm" aria-label="Debts">
      ${debts.map((d) => {
        const r = plan.debts[d.id] || {};
        const bal = M.debtBalance(d);
        return `<button class="debt-row" data-act="edit-debt" data-id="${d.id}">
          <div class="between"><span style="font-weight:500">${esc(d.name)}</span><span style="font-weight:500">${money(bal)}</span></div>
          <div class="between tiny muted"><span>${esc(M.DEBT_TYPES[d.type]?.label || '')} · ${d.apr}% APR · ${money(d.payment)}/mo (min ${money(d.min_payment)})</span></div>
          <div class="between tiny"><span class="muted">Paid off</span><span class="${r.never ? 'red' : ''}">${when(r.months)}${r.never ? '' : ` · ${dollars(r.interest)} interest`}</span></div>
        </button>`;
      }).join('')}
    </section>

    <section class="sandbox" aria-label="Try different numbers">
      <div class="between"><h2 style="font-size:14px">Try different numbers</h2><span class="tiny muted">nothing here is saved</span></div>
      ${inputs.map((d) => `<div class="row"><span class="grow small" style="flex:1">${esc(S.get('debts', d.id).name)}<br><span class="tiny muted">min ${money(d.min_payment)}</span></span><span style="width:130px">${moneyInput(`sb-${d.id}`, sbPayments[d.id], { sm: true, attrs: `data-sb="${d.id}"` })}</span></div>`).join('')}
      ${segHtml('sb-strategy', sb.strategy)}
      <div class="card" style="padding:12px" data-sb-result>${sandboxResult(trial, changed, dInterest, dMonths)}</div>
      <div class="btn-row">
        <button class="btn small-btn secondary" data-act="sb-reset" ${changed ? '' : 'disabled'}>Reset</button>
        <button class="btn small-btn" data-act="sb-save" ${changed ? '' : 'disabled'}>Use these numbers</button>
      </div>
    </section>
  </section>`;
}

function segHtml(name, value) {
  return `<div class="seg" role="radiogroup" data-seg="${name}">${STRATEGIES.map(([v, l]) => `<button type="button" role="radio" aria-checked="${v === value}" data-act="${name}" data-value="${v}">${l}</button>`).join('')}</div>`;
}

function sandboxResult(trial, changed, dInterest, dMonths) {
  if (!changed) return '<div class="small muted">Change a payment or the method to compare against your current plan.</div>';
  const moneyLine = dInterest === 0 ? 'Same interest as your plan.'
    : dInterest > 0 ? `<span class="delta-pos">Saves ${dollars(dInterest)}</span> in interest`
      : `<span class="delta-neg">Costs ${dollars(-dInterest)} more</span> in interest`;
  const timeLine = !Number.isFinite(dMonths) ? (trial.never ? '<span class="delta-neg">Never paid off at these numbers.</span>' : '')
    : dMonths === 0 ? 'same debt-free date' : dMonths > 0 ? `<span class="delta-pos">${span(dMonths)} sooner</span>` : `<span class="delta-neg">${span(-dMonths)} later</span>`;
  return `<div class="between"><span class="small muted">Debt-free</span><span style="font-weight:500">${when(trial.months)}</span></div>
    <div class="small" style="margin-top:6px">${moneyLine}${timeLine ? `, ${timeLine}` : ''}.</div>`;
}

export function bind(root, { rerender, ui }) {
  root.querySelectorAll('[data-sb]').forEach((inp) => inp.addEventListener('input', () => {
    ui.sandbox.payments[inp.dataset.sb] = parseMoney(inp.value);
    // Update just the result so the keyboard stays up while typing.
    const meId = M.meId();
    const inputs = debtInputs(M.debtsOf(meId));
    const strategy = M.profile().debt_strategy || 'none';
    const plan = simulate(inputs, { strategy });
    const pays = Object.fromEntries(inputs.map((d) => [d.id, ui.sandbox.payments[d.id] ?? d.payment]));
    const trial = simulate(inputs, { payments: pays, strategy: ui.sandbox.strategy });
    const changed = inputs.some((d) => pays[d.id] !== d.payment) || ui.sandbox.strategy !== strategy;
    root.querySelector('[data-sb-result]').innerHTML = sandboxResult(trial, changed, plan.interest - trial.interest, (plan.months ?? Infinity) - (trial.months ?? Infinity));
    root.querySelector('[data-act="sb-reset"]').disabled = !changed;
    root.querySelector('[data-act="sb-save"]').disabled = !changed;
  }));
  return {
    strategy: (b) => { A.setProfile({ debt_strategy: b.dataset.value }); ui.sandbox = null; },
    'sb-strategy': (b) => { ui.sandbox.strategy = b.dataset.value; rerender(); },
    'sb-reset': () => { ui.sandbox = null; rerender(); },
    'sb-save': async (b, { makeRoom, toast }) => {
      const meId = M.meId();
      const debts = M.debtsOf(meId);
      const pays = Object.fromEntries(debts.map((d) => [d.id, Math.max(d.min_payment || 0, ui.sandbox.payments[d.id] ?? d.payment)]));
      const newPlan = sum(Object.values(pays));
      const env = M.debtEnvelope(meId);
      const ok = await makeRoom(meId, newPlan - (env?.budget || 0), { excludeId: env?.id, what: `A ${money(newPlan)} monthly debt plan` });
      if (!ok) return;
      S.batch(() => {
        debts.forEach((d) => A.saveDebt({ id: d.id, payment: pays[d.id] }));
        A.setProfile({ debt_strategy: ui.sandbox.strategy });
        A.syncDebtEnvelope(meId, newPlan);
      });
      ui.sandbox = null;
      toast('Debt plan updated');
    },
  };
}
