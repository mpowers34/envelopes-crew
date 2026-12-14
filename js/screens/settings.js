// Settings — name, monthly budget (income or a set total), household & invites (placeholder until
// accounts exist), backups, and a "pretend it's another day" switch for testing month changes.

import * as S from '../storage.js';
import * as M from '../model.js';
import * as A from '../actions.js';
import { ICON, moneyInput, openSheet, toast } from '../ui.js';
import { esc, money, parseMoney, dayKey, today, getDayOffset, setDayOffset, daysInMonth, monthKey } from '../util.js';
import { APP_VERSION } from '../version.js';

export function render(ui) {
  const meId = M.meId();
  const me = M.me();
  const b = M.budgetOf(meId);
  ui.budgetMode ||= b.mode;
  const assigned = M.assigned(meId);
  const p = M.profile();
  const demoPartner = S.where('users', (u) => u.is_demo)[0];
  const off = getDayOffset();
  const stars = M.starSettings(meId);
  ui.starMode ||= stars.mode;
  ui.starBar ??= stars.bar;

  return `<section class="screen">
    <div class="top"><a class="icon-btn" href="#today" aria-label="Back">${ICON.back}</a><div class="center">Settings</div><div class="spacer44"></div></div>

    <section class="card stack">
      <h2>You</h2>
      <label class="field"><span>Name</span><input class="input" data-act="name" value="${esc(me?.name || '')}"></label>
    </section>

    <section class="card stack">
      <h2>Monthly budget</h2>
      <div class="seg" role="radiogroup" aria-label="Budget mode">
        <button role="radio" aria-checked="${ui.budgetMode === 'income'}" data-act="mode" data-value="income">Start from income</button>
        <button role="radio" aria-checked="${ui.budgetMode === 'total'}" data-act="mode" data-value="total">Set a total</button>
      </div>
      <label class="field"><span>${ui.budgetMode === 'income' ? 'Monthly take-home income' : 'Monthly budget total'}</span>${moneyInput('budget-amt', ui.budgetMode === 'income' ? (b.income || b.total) : b.total)}
        <span class="help">${ui.budgetMode === 'income' ? 'Your envelopes divide up your income.' : 'Skip income — just set what you\'ll budget each month and divide it into envelopes.'}</span></label>
      <div class="kv"><span class="k">In envelopes</span><span>${money(assigned)}</span><span class="k">${b.total - assigned >= 0 ? 'Not in an envelope yet' : 'Over your total by'}</span><span class="${b.total - assigned >= 0 ? '' : 'red'}">${money(Math.abs(b.total - assigned))}</span></div>
      <button class="btn small-btn" data-act="save-budget">Save budget</button>
    </section>

    <section class="card stack" id="stars-settings">
      <h2>Gold stars</h2>
      <div class="seg" role="radiogroup" aria-label="Star rule">${Object.entries(M.STAR_MODES).map(([k, m]) =>
        `<button role="radio" aria-checked="${ui.starMode === k}" data-act="star-mode" data-value="${k}">${m.label}</button>`).join('')}</div>
      <div class="help">${M.STAR_MODES[ui.starMode].help} Only discretionary spending counts: purchases from guilt-free envelopes. Bills, jar contributions and debt payments don't.</div>
      ${ui.starMode !== 'zero' ? `<label class="field"><span>Your bar for a low-spend day</span>${moneyInput('star-bar', ui.starBar)}
        <span class="help">${stars.barIsDefault ? 'Starts at your even daily share of guilt-free money. ' : ''}A day at or under this amount earns a gold star.</span></label>` : ''}
      <button class="btn small-btn" data-act="save-stars">Save star rule</button>
    </section>

    <section class="card stack">
      <h2>Household</h2>
      <div class="list">${M.people().map((u) => `<div class="li"><span class="dot" style="background:${u.color}"></span><span class="grow">${esc(u.name)}${u.id === meId ? ' <span class="tiny muted">(you)</span>' : ''}${u.is_demo ? ' <span class="tiny muted">(sample partner)</span>' : ''}</span><span class="tiny muted">${u.id === meId ? 'owner' : 'can view your envelopes'}</span></div>`).join('')}</div>
      <button class="btn small-btn" data-act="invite">Invite your partner</button>
      ${demoPartner ? `<label class="check-row"><input type="checkbox" data-act="demo-partner" ${p.show_demo_partner !== false ? 'checked' : ''}><span class="grow small">Show the sample partner<br><span class="tiny muted">Stands in for ${esc(demoPartner.name)} until invites work, so you can try the shared views.</span></span></label>` : ''}
      <div class="help">Everyone can see each other's envelopes (view only) and can edit joint envelopes and joint jars.</div>
      <button class="btn small-btn secondary" data-act="new-joint">+ New joint envelope</button>
    </section>

    <section class="card stack">
      <h2>Your data</h2>
      <div class="help">Everything is saved on this device only, for now. Back it up before clearing your browser data.</div>
      <div class="btn-row"><button class="btn small-btn secondary" data-act="export">Download backup</button><label class="btn small-btn secondary" style="cursor:pointer">Restore backup<input type="file" accept="application/json,.json" data-act="import" hidden></label></div>
      <button class="btn small-btn secondary" data-act="sample">${p.demo ? 'Reload sample data' : 'Replace with sample data'}</button>
      <button class="btn small-btn secondary danger" data-act="reset">Start over (erase everything)</button>
    </section>

    <section class="card stack">
      <h2>Testing</h2>
      <div class="help">Pretend it's another day to try the month close-out and the guilt-free math. ${off ? `<b>Currently pretending it's ${today().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}.</b>` : ''}</div>
      <div class="btn-row"><button class="btn small-btn secondary" data-act="day" data-value="-1">− 1 day</button><button class="btn small-btn secondary" data-act="day" data-value="1">+ 1 day</button></div>
      <div class="btn-row"><button class="btn small-btn secondary" data-act="next-month">Jump to next month</button><button class="btn small-btn secondary" data-act="day-reset" ${off ? '' : 'disabled'}>Back to today</button></div>
    </section>

    <div class="tiny muted" style="text-align:center">Envelopes Crew ${APP_VERSION} · prototype</div>
  </section>`;
}

function inviteSheet() {
  openSheet({
    title: 'Invite your partner',
    render(el) {
      el.innerHTML = `
        <div class="small" style="line-height:1.5">Once accounts are connected, this makes a private invite link you can text to your partner. They open it, sign in with their email (no password), and join your household.</div>
        <label class="field"><span>Invite link</span><input class="input" value="${location.origin}${location.pathname}#invite=coming-soon" readonly></label>
        <button class="btn" disabled>Copy invite link</button>
        <div class="notice gold"><div class="text">Coming soon. Invites need accounts, which come with the Supabase step. Until then, the sample partner lets you try the shared views.</div></div>`;
    },
  });
}

export function bind(root, { rerender, ui, go }) {
  root.querySelector('[data-act="name"]')?.addEventListener('change', (e) => {
    const n = e.target.value.trim();
    if (n) { S.put('users', M.meId(), { name: n }); toast('Name saved'); }
  });
  root.querySelector('[data-act="demo-partner"]')?.addEventListener('change', (e) => A.setProfile({ show_demo_partner: e.target.checked }));
  root.querySelector('[data-act="import"]')?.addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { await S.importData(JSON.parse(await f.text())); toast('Backup restored'); go('#today'); } catch (err) { toast(`Couldn't restore: ${err.message}`); }
  });
  return {
    mode: (b) => { ui.budgetMode = b.dataset.value; rerender(); },
    'save-budget': () => {
      const amt = parseMoney(root.querySelector('[name="budget-amt"]').value);
      A.setBudget(M.meId(), ui.budgetMode === 'income' ? { mode: 'income', income: amt } : { mode: 'total', total: amt, income: M.budgetOf(M.meId()).income });
      toast('Budget saved');
    },
    'star-mode': (b) => {
      const bar = root.querySelector('[name="star-bar"]');
      if (bar) ui.starBar = parseMoney(bar.value);
      ui.starMode = b.dataset.value; rerender();
    },
    'save-stars': () => {
      const bar = root.querySelector('[name="star-bar"]');
      const fields = { star_mode: ui.starMode };
      if (bar) {
        const cents = parseMoney(bar.value);
        if (!(cents > 0)) { toast('Set a bar above $0, or pick No-spend.'); return; }
        fields.star_bar = cents; ui.starBar = cents;
      }
      S.put('users', M.meId(), fields);
      toast('Star rule saved');
    },
    invite: () => inviteSheet(),
    export: () => {
      const blob = new Blob([JSON.stringify(S.exportData(), null, 1)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `envelopes-crew-backup-${dayKey()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    },
    sample: async () => {
      if (!confirm('Replace everything with the sample household? Your current data will be erased.')) return;
      await S.resetAll();
      const { seedDemo } = await import('../demo.js');
      seedDemo();
      go('#today');
    },
    reset: async () => {
      if (!confirm('Erase everything and start over? This can\'t be undone.')) return;
      await S.resetAll();
      setDayOffset(0);
      go('#setup');
    },
    day: (b) => { setDayOffset(getDayOffset() + Number(b.dataset.value)); rerender(); },
    'next-month': () => {
      const rest = daysInMonth(monthKey()) - today().getDate() + 1;
      setDayOffset(getDayOffset() + rest);
      go('#today');
    },
    'day-reset': () => { setDayOffset(0); rerender(); },
  };
}
