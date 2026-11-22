// ui.js — shared UI pieces: bottom sheets, toasts, money inputs, the multi-envelope amount
// picker (used for pulling money from several envelopes at once), and the "this goes over
// your monthly total" prompt.

import * as M from './model.js';
import * as A from './actions.js';
import { esc, money, dollars, parseMoney, centsToInput, sum } from './util.js';

export const ICON = {
  close: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  back: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
  chev: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#A39D93" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
  plus: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  plusSm: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  gear: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  clip: '<svg width="16" height="26" viewBox="0 0 22 34" fill="none" stroke="#A39D93" stroke-width="1.8" aria-hidden="true"><path d="M15 9v15a4 4 0 0 1-8 0V7a3 3 0 0 1 6 0v16a1.5 1.5 0 0 1-3 0V10"/></svg>',
  star: (fill, stroke, dash = 'none', label = '') => `<svg viewBox="0 0 24 24" width="24" height="24" role="img" aria-label="${esc(label)}"><path d="M12 2.5l2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5L2.5 9.3l6.6-.8z" fill="${fill}" stroke="${stroke}" stroke-width="1.2" stroke-linejoin="round" stroke-dasharray="${dash}"/></svg>`,
};

// ---------- Sheets ----------

const sheetStack = [];

/**
 * Open a bottom sheet. `render(el, close)` fills it (call again to re-render). Returns close().
 * onClose runs once, however the sheet is dismissed.
 */
export function openSheet({ title, render, onClose, label }) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(label || title || 'Sheet')}"><div class="grab"></div><div class="sheet-h"><h2>${esc(title || '')}</h2><button class="icon-btn" data-sheet-close aria-label="Close">${ICON.close}</button></div><div class="sheet-body stack"></div></div>`;
  document.body.appendChild(wrap);
  const body = wrap.querySelector('.sheet-body');
  let closed = false;
  const close = (result) => {
    if (closed) return;
    closed = true;
    wrap.remove();
    sheetStack.splice(sheetStack.indexOf(close), 1);
    onClose?.(result);
  };
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-sheet-close]')) close(null);
  });
  sheetStack.push(close);
  const rerender = () => render(body, close, rerender);
  rerender();
  return close;
}
export const closeAllSheets = () => [...sheetStack].reverse().forEach((c) => c(null));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheetStack.length) sheetStack[sheetStack.length - 1](null); });

// ---------- Toast ----------

let toastTimer = null;
export function toast(msg, { action, onAction, ms = 4500 } = {}) {
  const host = document.getElementById('toast-host');
  host.innerHTML = `<div class="toast" role="status"><span>${esc(msg)}</span>${action ? `<button>${esc(action)}</button>` : ''}</div>`;
  host.querySelector('button')?.addEventListener('click', () => { host.innerHTML = ''; onAction?.(); });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { host.innerHTML = ''; }, ms);
}

// ---------- Small HTML helpers ----------

export const moneyInput = (name, cents, { sm = false, placeholder = '0', attrs = '' } = {}) =>
  `<span class="money-in${sm ? ' sm' : ''}"><input class="input" name="${esc(name)}" inputmode="decimal" autocomplete="off" placeholder="${esc(placeholder)}" value="${esc(centsToInput(cents))}" ${attrs}></span>`;

export const seg = (name, options, value, { label = '' } = {}) =>
  `<div class="seg" role="radiogroup" aria-label="${esc(label)}" data-seg="${esc(name)}">${options.map(([v, l]) =>
    `<button type="button" role="radio" aria-checked="${v === value}" data-value="${esc(v)}">${l}</button>`).join('')}</div>`;

/** Wire segmented controls inside el: clicking sets aria-checked and calls onChange(name, value). */
export function bindSegs(el, onChange) {
  el.querySelectorAll('[data-seg]').forEach((g) => g.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-value]');
    if (!b) return;
    g.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    onChange?.(g.dataset.seg, b.dataset.value);
  }));
}
export const segValue = (el, name) => el.querySelector(`[data-seg="${name}"] [aria-checked="true"]`)?.dataset.value;

export const swatches = (value) => `<div class="swatches" role="radiogroup" aria-label="Color" data-seg="color">${M.PALETTE.map(([bg, bar], i) =>
  `<button type="button" class="swatch" role="radio" aria-label="Color ${i + 1}" aria-checked="${i === value}" data-value="${i}" style="background:${bg};box-shadow:inset 0 -8px 0 ${bar}"></button>`).join('')}</div>`;

export function envBar(env, st, { showKind = false, button = true } = {}) {
  const [bg, barC] = M.pal(env.color);
  const pct = st.funded > 0 ? Math.min(100, Math.round((st.spent / st.funded) * 100)) : (st.spent > 0 ? 100 : 0);
  const kindTag = env.special === 'share' ? 'Joint share'
    : env.special === 'jar' ? 'Savings'
    : env.special === 'debt' ? 'Debt payoff'
    : showKind && env.kind !== 'guilt' ? M.KINDS[env.kind]?.label : '';
  const right = env.special === 'share' ? `<span class="tag">to joint</span>`
    : st.over ? `${dollars(-st.available)} over` : `${dollars(st.available)} left`;
  const tag = button ? 'button' : 'div';
  return `<${tag} class="env" ${button ? `data-act="env" data-id="${env.id}"` : ''} style="background:${bg}">
    <div class="between">
      <div class="row" style="gap:7px;align-items:baseline;min-width:0;flex-wrap:wrap">
        <span class="name">${esc(env.name)}</span>
        <span class="amt">${money(st.funded)}</span>
        ${kindTag ? `<span class="pill">${esc(kindTag)}</span>` : ''}
        ${st.over ? '<span class="pill-over">Over</span>' : ''}
      </div>
      <div class="right" style="color:${st.over ? 'var(--red)' : 'var(--ink)'}">${right}</div>
    </div>
    <div class="bar"><i style="width:${pct}%;background:${st.over ? 'var(--red-bar)' : barC}"></i></div>
  </${tag}>`;
}

// ---------- Amount picker ----------

/**
 * Pick one or more items and an amount for each. Resolves to [{id, type, amount}] or null.
 *  items:    [{id, type, label, sub, color, max}]   max = most you can take from it (or null)
 *  target:   cents to reach (null = open-ended)
 *  exact:    confirm only when the total equals target (otherwise up to target)
 *  verb:     "Pull" / "Move" / "Put" — used in the running total line
 */
export function amountPicker({ title, intro = '', items, target = null, exact = false, verb = 'Pull', confirm = (t) => `${verb} ${money(t)}`, emptyText = 'Nothing to pick from.' }) {
  return new Promise((resolve) => {
    const picked = new Map(); // id -> cents
    openSheet({
      title,
      onClose: (r) => resolve(r || null),
      render(el, close, rerender) {
        const total = sum([...picked.values()]);
        const okTotal = target == null ? total > 0 : exact ? total === target : total > 0 && total <= target;
        const overMax = items.some((it) => picked.has(it.id) && it.max != null && picked.get(it.id) > it.max);
        el.innerHTML = `
          ${intro ? `<div class="help" style="font-size:13px">${intro}</div>` : ''}
          <div class="stack-sm">${items.length ? items.map((it) => {
            const on = picked.has(it.id);
            const [bg] = it.color != null ? M.pal(it.color) : ['#fff'];
            const over = on && it.max != null && picked.get(it.id) > it.max;
            return `<label class="check-row" style="${on ? `background:${bg}` : ''}">
              <input type="checkbox" data-pick="${it.id}" ${on ? 'checked' : ''}>
              <span class="grow"><span style="font-weight:500">${esc(it.label)}</span><br><span class="tiny ${over ? 'red' : 'muted'}">${esc(it.sub || '')}</span></span>
              ${on ? moneyInput(`amt-${it.id}`, picked.get(it.id), { sm: true, attrs: `data-amt="${it.id}"` }) : ''}
            </label>`;
          }).join('') : `<div class="help">${esc(emptyText)}</div>`}</div>
          <div class="between small">
            <span class="muted">${target != null ? `${verb === 'Pull' ? 'Pulling' : verb === 'Move' ? 'Moving' : 'Putting'} ${money(total, { cents: total % 100 !== 0 })} of ${money(target, { cents: target % 100 !== 0 })}` : `Total ${money(total)}`}</span>
            ${target != null && total !== target ? `<span class="${total > target ? 'red' : 'muted'}">${total > target ? `${money(total - target)} too much` : `${money(target - total)} to go`}</span>` : ''}
          </div>
          ${overMax ? '<div class="help red">One envelope doesn\'t have that much in it. You can still do it — it\'ll go negative.</div>' : ''}
          <button class="btn" data-ok ${okTotal ? '' : 'disabled'}>${esc(confirm(total))}</button>`;

        el.querySelectorAll('[data-pick]').forEach((cb) => cb.addEventListener('change', () => {
          const id = cb.dataset.pick;
          if (cb.checked) {
            const it = items.find((x) => x.id === id);
            const cur = sum([...picked.values()]);
            const need = target != null ? Math.max(0, target - cur) : 0;
            const fill = target != null ? (it.max != null ? Math.min(need, Math.max(0, it.max)) : need) : 0;
            picked.set(id, fill);
          } else picked.delete(id);
          rerender();
          el.querySelector(`[data-amt="${id}"]`)?.focus();
        }));
        el.querySelectorAll('[data-amt]').forEach((inp) => {
          inp.addEventListener('input', () => {
            picked.set(inp.dataset.amt, parseMoney(inp.value));
            // Update the totals line and button without re-rendering (keeps the keyboard up).
            const t = sum([...picked.values()]);
            const ok = target == null ? t > 0 : exact ? t === target : t > 0 && t <= target;
            el.querySelector('[data-ok]').disabled = !ok;
            el.querySelector('[data-ok]').textContent = confirm(t);
            const line = el.querySelector('.between.small');
            line.innerHTML = `<span class="muted">${target != null ? `${verb === 'Pull' ? 'Pulling' : verb === 'Move' ? 'Moving' : 'Putting'} ${money(t, { cents: t % 100 !== 0 })} of ${money(target, { cents: target % 100 !== 0 })}` : `Total ${money(t)}`}</span>${target != null && t !== target ? `<span class="${t > target ? 'red' : 'muted'}">${t > target ? `${money(t - target)} too much` : `${money(target - t)} to go`}</span>` : ''}`;
          });
        });
        el.querySelector('[data-ok]').addEventListener('click', () => {
          const out = [...picked.entries()].filter(([, a]) => a > 0).map(([id, amount]) => ({ id, type: items.find((x) => x.id === id)?.type || 'envelope', amount }));
          close(out);
        });
      },
    });
  });
}

/** Envelope items for the picker. mode 'month' = what's left this month; 'budget' = monthly budget. */
export function envItems(envs, mode = 'month') {
  return envs.map((e) => {
    const st = M.envStatus(e);
    const max = mode === 'month' ? st.available : (e.budget || 0);
    return { id: e.id, type: 'envelope', label: e.name, color: e.color, max: Math.max(0, max),
      sub: mode === 'month' ? `${money(st.available)} left this month` : `${money(e.budget || 0)} a month` };
  });
}

// ---------- Over-the-total prompt ----------

/**
 * A change needs `need` more cents than the person's monthly total has room for. Offer:
 * raise the total, or pull from other envelopes' budgets. Resolves true if handled.
 */
export function coverOverage(userId, need, { excludeId = null, what = 'This' } = {}) {
  return new Promise((resolve) => {
    const b = M.budgetOf(userId);
    openSheet({
      title: 'Over your monthly total',
      onClose: (r) => resolve(!!r),
      render(el, close) {
        el.innerHTML = `
          <div class="small" style="line-height:1.5">${esc(what)} puts you <b>${money(need, { cents: need % 100 !== 0 })}</b> over your monthly total of ${money(b.total)}.</div>
          <button class="btn secondary" data-a="raise">Add ${money(need)} to my monthly total</button>
          ${b.mode === 'income' ? `<div class="help" style="margin-top:-8px">That's more than the income you entered (${money(b.income)}). Your total will switch to a set amount of ${money(b.total + need)}.</div>` : ''}
          <button class="btn secondary" data-a="pull">Pull it from other envelopes</button>
          <button class="link-btn" data-sheet-close>Cancel</button>`;
        el.querySelector('[data-a="raise"]').addEventListener('click', () => { A.raiseTotal(userId, need); close(true); });
        el.querySelector('[data-a="pull"]').addEventListener('click', async () => {
          const pulls = await amountPicker({
            title: `Pull ${money(need)} from…`,
            intro: 'This lowers each envelope\'s monthly budget. Pick one or more and say how much from each.',
            items: envItems(M.pullable(userId, excludeId).filter((e) => e.special !== 'jar'), 'budget'),
            target: need, exact: true,
          });
          if (pulls) { A.reduceBudgets(pulls); close(true); }
        });
      },
    });
  });
}

/**
 * Before raising someone's budgeted amount by `delta`, make sure it fits. If it doesn't, ask how to
 * cover it (raise total / pull from envelopes). Resolves true when it's OK to go ahead.
 */
export async function makeRoom(userId, delta, opts = {}) {
  const need = delta - Math.max(0, M.unassigned(userId));
  if (delta <= 0 || need <= 0) return true;
  return coverOverage(userId, need, opts);
}
