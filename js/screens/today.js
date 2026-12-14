// Today — guilt-free number, envelopes for the selected person (or Joint), daily-spend receipt,
// gold stars, and any notices that need a decision (close out last month, utilities, overspend).

import * as M from '../model.js';
import { ICON, envBar } from '../ui.js';
import { esc, money, dollars, monthName, monthKey, addMonths, weekdayShort, sum, today, daysInMonth } from '../util.js';
import * as S from '../storage.js';

export function render(ui) {
  const meId = M.meId();
  const people = M.people();
  if (!people.some((u) => u.id === ui.tab) && ui.tab !== M.JOINT) ui.tab = meId;
  const tab = ui.tab;
  const mk = monthKey();
  const g = tab !== M.JOINT ? M.guiltFree(tab) : null;

  // ---- notices (only for me) ----
  const notices = [];
  const pc = M.pendingClose(meId);
  if (pc) notices.push(`<div class="notice gold"><div class="text">${monthName(pc.month)} is over${pc.total > 0 ? ` — ${money(pc.total)} was left in your envelopes` : ''}. Close it out?</div><button class="btn-chip" data-act="close-month">Close out</button></div>`);
  M.envelopesOf(meId).filter((e) => e.special === 'utilities').forEach((e) => {
    const u = M.utilitiesStatus(e);
    if (u.allPaid && !u.reconciled) notices.push(`<div class="notice"><div class="text">All your utility bills are in: ${money(u.actual)} against ${money(u.budget)} budgeted.</div><button class="btn-chip" data-act="utilities" data-id="${e.id}">Review</button></div>`);
  });

  const tabs = `<div class="seg" role="tablist" aria-label="Whose budget">${people.map((u) =>
    `<button role="tab" aria-selected="${tab === u.id}" data-act="tab" data-id="${u.id}"><span class="dot" style="background:${u.color}"></span>${esc(u.name)}</button>`).join('')}
    <button role="tab" aria-selected="${tab === M.JOINT}" data-act="tab" data-id="${M.JOINT}"><span class="dot" style="background:${M.JOINT_COLOR}"></span>Joint</button></div>`;

  let body = '';
  if (tab === M.JOINT) body = jointBody();
  else body = personBody(tab, g, tab === meId);

  return `<section class="screen">
    <div class="top">
      <div class="title">${monthName(mk)}</div>
      <div class="row"><span class="small muted">Day ${today().getDate()} of ${daysInMonth(mk)}</span><a class="icon-btn plain" href="#settings" aria-label="Settings">${ICON.gear}</a></div>
    </div>
    ${notices.join('')}
    ${tabs}
    ${body}
  </section>`;
}

function personBody(uid, g, mine) {
  const envs = M.envelopesOf(uid);
  const status = new Map(envs.map((e) => [e.id, M.envStatus(e)]));
  const groups = [
    ['Guilt-free', envs.filter((e) => !e.special && e.kind === 'guilt')],
    ['Bills & commitments', envs.filter((e) => e.special !== 'jar' && (e.special || e.kind === 'must'))],
    ['Jars', envs.filter((e) => e.special === 'jar')],
  ].filter(([, list]) => list.length);
  const discretionary = envs.filter((e) => !e.special && e.kind !== 'must');
  const leftD = sum(discretionary, (e) => status.get(e.id).available);
  const fundedD = sum(discretionary, (e) => status.get(e.id).funded);
  const unassigned = M.unassigned(uid);
  const over = envs.find((e) => status.get(e.id).over && e.special !== 'share');

  const gfCard = g.hasGuilt ? `<section class="gf" aria-label="Daily guilt-free spend">
      <div class="label">Guilt-free today</div>
      <div class="row" style="align-items:baseline;gap:8px;margin-top:6px">
        <div class="big${g.left < 0 ? ' neg' : ''}">${g.left < 0 ? '−' : ''}${dollars(Math.abs(g.left))}</div>
        <div class="of">${g.left < 0 ? 'over' : 'left'} of ${dollars(g.today)}</div>
      </div>
      <div class="note">${g.tomorrow == null ? `Last day of the month. Envelopes refill tomorrow.` : g.left >= 0 ? `Spend nothing else today and tomorrow is ${money(g.tomorrow, { cents: true })}.` : `Tomorrow drops to ${money(g.tomorrow, { cents: true })} to stay on track.`}</div>
    </section>` : (mine ? `<div class="notice gold"><div class="text">Mark some envelopes as guilt-free to get a daily safe-to-spend number.</div></div>` : '');

  const receipt = receiptHtml(uid);
  const stars = M.goldStars(uid);

  return `
    ${!mine ? `<div class="readonly-banner">${esc(M.user(uid)?.name)}'s budget · view only</div>` : ''}
    ${gfCard}
    <section class="envs" aria-label="Envelopes">
      <div class="section-h"><h2>Envelopes</h2><div class="small muted">${dollars(leftD)} left of ${dollars(fundedD)}</div></div>
      ${groups.map(([label, list]) => `<div class="group-label">${label}</div>${list.map((e) => envBar(e, status.get(e.id))).join('')}`).join('')}
      ${mine ? `<button class="dashed" data-act="new-env">+ New envelope</button>` : ''}
      ${mine && unassigned !== 0 ? `<div class="help" style="text-align:center">${unassigned > 0 ? `${money(unassigned)} of your ${money(M.budgetOf(uid).total)} monthly total isn't in an envelope yet.` : `Envelopes add up to ${money(-unassigned)} more than your monthly total.`} <a href="#settings">Budget settings</a></div>` : ''}
      ${mine && over ? `<div class="notice" style="margin-top:4px">${ICON.clip}<div class="text">${esc(over.name)} is ${dollars(-status.get(over.id).available)} over. Cover it from another envelope?</div><button class="btn-chip" data-act="cover" data-id="${over.id}">Cover</button></div>` : ''}
    </section>
    ${receipt}
    ${M.envelopesOf(uid).some((e) => e.kind === 'guilt' && !e.special) ? starsHtml(stars, mine) : ''}`;
}

const STAR_ICON = {
  platinum: (l) => ICON.star('#D6DDE4', '#8F9BA8', 'none', `${l} no spending, platinum star`),
  gold: (l) => ICON.star('#DCC27A', '#C2A65C', 'none', `${l} gold star`),
  none: (l) => ICON.star('none', '#D3CCC1', 'none', `${l} no star`),
  today: (l) => ICON.star('none', '#8F897F', '2 2', `${l} today`),
};

function starsHtml(stars, mine) {
  const bar = dollars(stars.bar);
  const summary = stars.mode === 'zero' ? `No-spend days · ${stars.gold} of ${stars.finished}`
    : stars.mode === 'low' ? `Days at or under ${bar} · ${stars.gold} of ${stars.finished}`
    : `${stars.platinum} platinum · ${stars.gold} gold · ${stars.finished} days`;
  const rule = stars.mode === 'zero' ? 'Gold star: no discretionary spending.'
    : stars.mode === 'low' ? `Gold star: ${bar} or less of discretionary spending.`
    : `Platinum: no discretionary spending. Gold: ${bar} or less.`;
  return `<section aria-label="Gold stars" class="stack-sm" style="padding-top:6px">
      <div class="section-h"><h2>Gold stars</h2><div class="tiny muted">${summary}</div></div>
      <div class="stars">${stars.days.map((d) => STAR_ICON[d.star ?? 'today'](d.day)).join('')}</div>
      <div class="tiny" style="color:#8F897F">${rule}${mine ? ' <a href="#settings">Change</a>' : ''}</div>
      <div class="tiny" style="color:#8F897F">Envelopes refill on ${monthName(addMonths(monthKey(), 1), { month: 'short' })} 1. Overspending never carries over.</div>
    </section>`;
}

function receiptHtml(uid) {
  const days = M.dailySpend(uid, 7);
  const max = Math.max(1, ...days.map((d) => d.amount));
  const total = sum(days, (d) => d.amount);
  const from = days[0].day;
  const byEnv = new Map();
  S.where('txns', (t) => t.user_id === uid && t.date >= from && M.isSpending(t)).forEach((t) => {
    const e = S.get('envelopes', t.envelope_id);
    if (!e || e.kind === 'must') return;
    byEnv.set(e.name, (byEnv.get(e.name) || 0) + t.amount);
  });
  const cats = [...byEnv.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n, v]) => `${esc(n.toLowerCase())} ${dollars(v)}`);
  const catLines = [];
  for (let i = 0; i < cats.length; i += 2) catLines.push(cats.slice(i, i + 2).join(' · '));
  return `<section class="receipt" aria-label="Daily spend">
    <div class="rh">DAILY SPEND</div>
    <div class="rows">${days.map((d) => `<div class="rrow" style="color:${d.isToday ? 'var(--ink)' : '#6B675F'}">
      <span class="l">${d.isToday ? 'Today' : weekdayShort(d.day)}</span>
      <span class="b"><i style="width:${Math.round((d.amount / max) * 100)}%;background:${d.isToday ? '#E3D3A0' : '#D5E3DA'}"></i></span>
      <span class="v">${dollars(d.amount)}</span></div>`).join('')}</div>
    <div class="rule"></div>
    <div class="tot"><span>Total</span><span>${dollars(total)}</span></div>
    ${catLines.length ? `<div class="cats">${catLines.join('<br>')}</div>` : ''}
  </section>`;
}

function jointBody() {
  const envs = M.envelopesOf(M.JOINT);
  const jars = M.jarsVisible().filter((j) => j.owner === M.JOINT);
  return `
    <section class="envs" aria-label="Joint envelopes">
      <div class="section-h"><h2>Joint envelopes</h2><div class="small muted">shared expenses</div></div>
      ${envs.map((e) => envBar(e, M.envStatus(e), { showKind: true })).join('') || '<div class="help">No joint envelopes yet. Make one for rent, household supplies, or anything you split.</div>'}
      <button class="dashed" data-act="new-joint">+ New joint envelope</button>
    </section>
    <section class="stack-sm" aria-label="Joint jars">
      <div class="section-h"><h2>Joint jars</h2><a class="small muted" href="#jars">See jars</a></div>
      ${jars.map((j) => {
        const bal = M.jarBalance(j);
        const pct = j.goal ? Math.min(100, (bal / j.goal) * 100) : 0;
        return `<a class="jar-list-item" href="#jars/${j.id}" style="text-decoration:none;color:inherit">
          <div class="mini-jar"><i style="height:${pct}%;background:${M.pal(j.color)[0]}"></i></div>
          <div style="flex:1"><div style="font-weight:500;font-size:14px">${esc(j.name)}</div><div class="tiny muted" style="margin-top:2px">${money(bal)} of ${money(j.goal)} · ${money(M.jarMonthly(j))}/mo</div></div>${ICON.chev}</a>`;
      }).join('') || '<div class="help">No joint jars yet.</div>'}
    </section>`;
}
