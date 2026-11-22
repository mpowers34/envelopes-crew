// Jars — savings goals. The selected jar is drawn as a glass jar filling with bills and coins
// (the one hand-drawn touch the design keeps); the rest are listed below.

import * as M from '../model.js';
import { ICON } from '../ui.js';
import { esc, money, monthYear, monthStart } from '../util.js';

function seedFrom(str) {
  let h = 7;
  for (const ch of str) h = (h * 31 + ch.charCodeAt(0)) % 2147483647;
  return h || 11;
}

function jarArt(jar, frac) {
  let seed = seedFrom(jar.id);
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const W = 205;
  const fill = Math.max(0.02, Math.min(1, frac)) * 285;
  const items = [];
  const n = Math.round(30 + 140 * Math.min(1, frac / 0.35));
  for (let i = 0; i < n; i++) {
    const x = rnd() * (W - 30);
    const mid = 1 - ((x + 15 - W / 2) / (W / 2)) ** 2 * 0.35;
    const y = rnd() ** 0.8 * fill * mid - 6;
    if (rnd() < 0.45) items.push(`<div style="position:absolute;left:${x.toFixed(0)}px;bottom:${y.toFixed(0)}px;width:40px;height:19px;border-radius:2px;background:${rnd() < 0.5 ? '#D4E2CC' : '#C8DABF'};border:1px solid #8EA582;transform:rotate(${Math.round(rnd() * 70 - 35)}deg)"></div>`);
    else {
      const s = 13 + Math.round(rnd() * 7);
      const gold = rnd() < 0.55;
      items.push(`<div style="position:absolute;left:${x.toFixed(0)}px;bottom:${y.toFixed(0)}px;width:${s}px;height:${s}px;border-radius:50%;background:${gold ? '#E6D49A' : '#DEE0E2'};border:1px solid ${gold ? '#B49D5C' : '#9EA3A8'}"></div>`);
    }
  }
  return `<div role="img" aria-label="${esc(jar.name)} jar, about ${Math.round(frac * 100)}% full" style="position:relative;width:210px;height:330px;margin-top:4px">
    <div style="position:absolute;left:42px;top:0;width:126px;height:30px;border-radius:7px;background:#DCC6A2;border:1.5px solid #6E6860;box-sizing:border-box;background-image:repeating-linear-gradient(90deg,transparent 0 8px,rgba(0,0,0,0.07) 8px 9px)"></div>
    <div style="position:absolute;left:48px;top:27px;width:114px;height:20px;background:rgba(222,232,233,0.6);border-left:1.5px solid #6E6860;border-right:1.5px solid #6E6860;box-sizing:border-box"></div>
    <div style="position:absolute;left:0;top:44px;width:210px;height:286px;border:1.5px solid #6E6860;border-radius:42px 42px 30px 30px;background:rgba(222,232,233,0.4);overflow:hidden;box-sizing:border-box">
      ${items.join('')}
      <div style="position:absolute;left:20px;top:18px;width:12px;height:180px;border-radius:6px;background:rgba(255,255,255,0.6)"></div>
    </div>
    <div style="position:absolute;left:44px;top:112px;width:122px;padding:8px 6px;background:#F3ECDD;border:1.5px solid #6E6860;transform:rotate(-3deg);text-align:center">
      <div style="font-size:19px;font-weight:500;line-height:1.1;overflow-wrap:anywhere">${esc(jar.name)}</div>
      <div style="font-size:10px;font-weight:500;letter-spacing:0.12em;color:var(--muted);margin-top:2px">${jar.owner === M.JOINT ? 'JOINT' : esc(M.ownerName(jar.owner).toUpperCase())}</div>
    </div>
  </div>`;
}

export function render(ui) {
  const jars = M.jarsVisible();
  if (!jars.some((j) => j.id === ui.jarId)) ui.jarId = jars[0]?.id || null;
  const jar = jars.find((j) => j.id === ui.jarId);

  if (!jar) {
    return `<section class="screen">
      <div class="top"><div class="title">Jars</div></div>
      <div class="help" style="font-size:14px;line-height:1.5">Jars are savings goals. Make one just for you or a joint one, set a monthly contribution, and watch it fill.</div>
      <button class="dashed" style="min-height:56px" data-act="new-jar">+ New jar</button>
    </section>`;
  }

  const bal = M.jarBalance(jar);
  const frac = jar.goal ? bal / jar.goal : 0;
  const eta = M.jarEta(jar);
  const editable = M.canEdit(jar.owner);
  const contributors = Object.entries(jar.shares || {}).filter(([, a]) => a > 0);
  const notes = contributors.map(([uid], i) => {
    const amt = M.jarDepositedThisMonth(jar, uid);
    const pos = i % 2 === 0 ? 'left:4px;top:40px;transform:rotate(-4deg)' : 'right:4px;top:220px;transform:rotate(3deg)';
    const color = M.ownerColor(uid);
    return `<div class="sticky-note" style="${pos};background:color-mix(in srgb, ${color} 16%, #FBF8F2);border:1px solid color-mix(in srgb, ${color} 55%, #FBF8F2)">${esc(M.ownerName(uid))}<br><span style="font-weight:600">${amt ? `+${money(amt)}` : 'not yet'}</span><br><span class="tiny muted">this month</span></div>`;
  }).join('');

  return `<section class="screen">
    <div class="top"><div class="title">Jars</div>${editable ? `<button class="btn-chip" data-act="edit-jar" data-id="${jar.id}">Edit</button>` : ''}</div>
    <div class="jar-hero">${jarArt(jar, frac)}${notes}</div>
    <div class="between">
      <div class="stat-big">${money(bal)} <span style="font-size:15px;font-weight:400;color:var(--muted);letter-spacing:0">of ${money(jar.goal)}</span></div>
      <div class="small ${eta?.done ? 'green' : 'muted'}" style="text-align:right">${eta?.done ? 'Goal reached!' : eta ? `On track for ${monthYear(monthStart(eta.month))}` : 'Set a monthly contribution'}</div>
    </div>
    <div class="bar on-paper"><i style="width:${Math.min(100, frac * 100).toFixed(1)}%;background:var(--green-bar)"></i></div>
    <div class="tiny muted">${money(M.jarMonthly(jar))} a month${contributors.length > 1 ? ` · ${contributors.map(([uid, a]) => `${esc(M.ownerName(uid))} ${money(a)}`).join(' · ')}` : ''}</div>
    ${!editable ? `<div class="readonly-banner">${esc(M.ownerName(jar.owner))}'s jar · view only</div>` : ''}
    <div class="stack-sm">
      ${jars.filter((j) => j.id !== jar.id).map((j) => {
        const b = M.jarBalance(j);
        const pct = j.goal ? Math.min(100, (b / j.goal) * 100) : 0;
        return `<button class="jar-list-item" data-act="pick-jar" data-id="${j.id}">
          <div class="mini-jar"><i style="height:${pct}%;background:#D5E3DA"></i></div>
          <div style="flex:1"><div style="font-weight:500;font-size:14px">${esc(j.name)} <span class="tiny muted">· ${j.owner === M.JOINT ? 'joint' : esc(M.ownerName(j.owner))}</span></div><div class="tiny muted" style="margin-top:2px">${money(b)} of ${money(j.goal)} · +${money(M.jarDepositedThisMonth(j))} this month</div></div>${ICON.chev}</button>`;
      }).join('')}
      <button class="dashed" style="min-height:56px" data-act="new-jar">+ New jar</button>
    </div>
    ${editable ? `<button class="btn" data-act="deposit" data-id="${jar.id}">Add to the ${esc(jar.name)} jar</button>` : ''}
  </section>`;
}
