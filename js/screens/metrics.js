// Metrics — weekly-ish spending analytics: by category, by day of week, top vendors, and
// this month's pace against last month. Purchases only (no jar deposits, debt payments or bills).

import * as S from '../storage.js';
import * as M from '../model.js';
import { esc, money, dollars, monthKey, addMonths, dayKey, addDays, daysInMonth, today, parseDay, monthName, sum } from '../util.js';

const RANGES = [['month', 'This month'], ['6m', '6 months'], ['year', 'Year']];

function rangeStart(r) {
  const mk = monthKey();
  if (r === 'month') return `${mk}-01`;
  if (r === '6m') return `${addMonths(mk, -5)}-01`;
  return `${addMonths(mk, -11)}-01`;
}

export function render(ui) {
  const meId = M.meId();
  ui.metricsRange ||= 'month';
  const from = rangeStart(ui.metricsRange);
  const to = dayKey();
  const txns = S.where('txns', (t) => t.user_id === meId && t.date >= from && t.date <= to && M.isSpending(t))
    .map((t) => ({ ...t, env: S.get('envelopes', t.envelope_id) }))
    .filter((t) => t.env && t.env.special !== 'utilities');
  const total = sum(txns, (t) => t.amount);

  // By category (envelope name; joint envelopes marked)
  const cats = new Map();
  txns.forEach((t) => {
    const key = t.env.owner === M.JOINT ? `${t.env.name} (joint)` : t.env.name;
    const c = cats.get(key) || { n: key, v: 0, color: M.pal(t.env.color)[1] };
    c.v += t.amount;
    cats.set(key, c);
  });
  const catList = [...cats.values()].sort((a, b) => b.v - a.v);

  // By day of week: average per calendar day of that weekday in the range
  const counts = Array(7).fill(0);
  for (let d = from; d <= to; d = addDays(d, 1)) counts[parseDay(d).getDay()]++;
  const dowTot = Array(7).fill(0);
  txns.forEach((t) => { dowTot[parseDay(t.date).getDay()] += t.amount; });
  const order = [1, 2, 3, 4, 5, 6, 0];
  const labels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const dow = order.map((i) => ({ l: labels[i], v: counts[i] ? dowTot[i] / counts[i] : 0, i }));
  const dowMax = Math.max(1, ...dow.map((d) => d.v));
  const top = dow.reduce((a, b) => (b.v > a.v ? b : a), dow[0]);
  const dayNames = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

  // Top vendors
  const vend = new Map();
  txns.filter((t) => t.note && t.env.kind !== 'must').forEach((t) => {
    const k = t.note.trim();
    const v = vend.get(k) || { n: k, v: 0, visits: 0, cat: t.env.name, color: M.pal(t.env.color)[1] };
    v.v += t.amount; v.visits++;
    vend.set(k, v);
  });
  const vendors = [...vend.values()].sort((a, b) => b.v - a.v).slice(0, 5);
  const vMax = Math.max(1, ...vendors.map((v) => v.v));

  // Pace: cumulative this month vs last month
  const mk = monthKey();
  const prev = addMonths(mk, -1);
  const cum = (month, upto) => {
    const out = [0];
    let run = 0;
    for (let d = 1; d <= upto; d++) {
      const dk = `${month}-${String(d).padStart(2, '0')}`;
      run += sum(S.where('txns', (t) => t.user_id === meId && t.date === dk && M.isSpending(t)), (t) => {
        const e = S.get('envelopes', t.envelope_id);
        return e && e.special !== 'utilities' ? t.amount : 0;
      });
      out.push(run);
    }
    return out;
  };
  const dayN = today().getDate();
  const nowC = cum(mk, dayN);
  const prevC = cum(prev, daysInMonth(prev));
  const prevAtDay = prevC[Math.min(dayN, prevC.length - 1)];
  const W = 316; const H = 90;
  const maxV = Math.max(1, ...prevC, ...nowC);
  const dim = Math.max(daysInMonth(mk), daysInMonth(prev));
  const pt = (d, v) => `${((d / dim) * W).toFixed(1)},${(H - (v / maxV) * (H - 6)).toFixed(1)}`;
  const pacePct = prevAtDay ? Math.round(((nowC[dayN] - prevAtDay) / prevAtDay) * 100) : null;

  // Savings (needs income)
  const b = M.budgetOf(meId);
  const savedThisMonth = sum(S.where('txns', (t) => t.user_id === meId && t.jar_id && t.date.startsWith(mk)), (t) => t.amount);

  return `<section class="screen">
    <div class="top"><div class="title">Metrics</div></div>
    <div class="seg" role="tablist" aria-label="Time range">${RANGES.map(([v, l]) => `<button role="tab" aria-selected="${ui.metricsRange === v}" data-act="range" data-value="${v}">${l}</button>`).join('')}</div>

    <section class="card" aria-label="Spending by category">
      <div class="section-h"><h2>Spending by category</h2><div class="tiny muted">${dollars(total)}${ui.metricsRange === 'month' ? ' this month' : ''}</div></div>
      ${catList.length ? `<div class="stackbar" style="margin-top:14px">${catList.map((c) => `<div style="flex:${c.v};background:${c.color}"></div>`).join('')}</div>
      <div class="stack-sm" style="margin-top:14px">${catList.map((c) => `<div class="row small"><span class="dot" style="width:8px;height:8px;background:${c.color}"></span><span style="flex:1">${esc(c.n)}</span><span class="tiny" style="width:36px;text-align:right;color:#8F897F">${Math.round((c.v / total) * 100)}%</span><span style="width:56px;text-align:right;font-weight:500">${dollars(c.v)}</span></div>`).join('')}</div>`
        : '<div class="help" style="margin-top:10px">No purchases in this range yet.</div>'}
    </section>

    <section class="card" aria-label="Spending by day of the week">
      <div class="section-h"><h2>By day of the week</h2><div class="tiny muted">avg per day</div></div>
      ${total ? `<div class="tiny muted" style="margin-top:4px">${dayNames[top.i]} run highest — about ${dollars(top.v)}.</div>` : ''}
      <div class="dow" style="margin-top:12px">${dow.map((d) => `<div class="col">
        <div class="tiny" style="text-align:center;font-size:10px;color:${d === top && total ? 'var(--ink)' : '#8F897F'}">${dollars(d.v)}</div>
        <div style="height:${Math.max(2, Math.round((d.v / dowMax) * 68))}px;background:${d === top && total ? '#C3907B' : '#E6DCCF'}"></div>
        <div class="tiny muted" style="text-align:center">${d.l}</div></div>`).join('')}</div>
    </section>

    <section class="card" aria-label="Top vendors">
      <div class="section-h"><h2>Top vendors</h2><div class="tiny muted">excl. bills</div></div>
      <div class="list" style="margin-top:4px">${vendors.map((v, i) => `<div class="li">
        <span class="tiny" style="width:14px;color:#8F897F">${i + 1}</span>
        <div class="grow"><div class="between small"><span style="font-weight:500">${esc(v.n)}</span><span style="font-weight:500">${dollars(v.v)}</span></div>
        <div class="row" style="gap:8px;margin-top:5px"><div style="flex:1;height:4px;border-radius:2px;background:#F0ECE5;overflow:hidden"><div style="width:${Math.round((v.v / vMax) * 100)}%;height:100%;background:${v.color}"></div></div><span class="tiny" style="color:#8F897F;min-width:100px;text-align:right">${esc(v.cat)} · ${v.visits} visit${v.visits === 1 ? '' : 's'}</span></div></div></div>`).join('') || '<div class="help" style="padding:8px 0">Add notes when you log purchases to see vendors here.</div>'}</div>
    </section>

    ${b.income ? `<section class="card" aria-label="Savings rate">
      <div class="section-h"><h2>Savings rate</h2><div class="tiny muted">into jars this month</div></div>
      <div class="row" style="align-items:baseline;gap:8px;margin-top:10px"><div class="stat-big">${((savedThisMonth / b.income) * 100).toFixed(1)}%</div><div class="small muted">${money(savedThisMonth)} of ${money(b.income)} income</div></div>
    </section>` : ''}

    <section class="card" aria-label="Spending pace">
      <div class="section-h"><h2>Spending pace</h2>${pacePct != null ? `<div class="tiny ${pacePct <= 0 ? 'green' : 'red'}">${Math.abs(pacePct)}% ${pacePct <= 0 ? 'behind' : 'ahead of'} ${monthName(prev)}</div>` : ''}</div>
      <div class="tiny muted" style="margin-top:4px">${dollars(nowC[dayN])} by day ${dayN} · ${monthName(prev)} was ${dollars(prevAtDay)}</div>
      <svg viewBox="0 0 ${W} 96" width="100%" role="img" aria-label="Cumulative spending, ${monthName(mk)} against ${monthName(prev)}" style="display:block;margin-top:12px;overflow:visible">
        <line x1="0" y1="90" x2="${W}" y2="90" stroke="#E7E2DA" stroke-width="1"/>
        <polyline points="${prevC.map((v, d) => pt(d, v)).join(' ')}" fill="none" stroke="#CFC8BC" stroke-width="1.6" stroke-dasharray="4 3" stroke-linejoin="round"/>
        <polyline points="${nowC.map((v, d) => pt(d, v)).join(' ')}" fill="none" stroke="#5A5650" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
        <circle cx="${pt(dayN, nowC[dayN]).split(',')[0]}" cy="${pt(dayN, nowC[dayN]).split(',')[1]}" r="3.5" fill="#5A5650"/>
      </svg>
      <div class="row tiny muted" style="gap:16px;margin-top:8px">
        <span><span style="display:inline-block;width:14px;border-top:2px solid #5A5650;vertical-align:middle;margin-right:5px"></span>${monthName(mk)}</span>
        <span><span style="display:inline-block;width:14px;border-top:1.6px dashed #CFC8BC;vertical-align:middle;margin-right:5px"></span>${monthName(prev)}</span>
      </div>
    </section>
  </section>`;
}
