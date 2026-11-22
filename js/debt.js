// debt.js — pure payoff math. No DOM, no storage: give it debts and a plan, get dates back.
//
// Month by month: interest accrues on each balance according to its method, then that
// month's payments are applied. Strategies:
//   none       each debt gets its own planned payment; when one is paid off, that money stops
//   avalanche  the total stays the same; minimums first, everything extra goes to the
//              highest-interest debt, then rolls to the next when it's gone
//   snowball   same, but extra goes to the smallest balance first (quicker wins)
// Minimum-only: each debt gets just its minimum, nothing rolls over.
//
// Simplifications (fine for planning, not a statement): every month is 365/12 days long,
// minimum payments are fixed amounts, and no new charges are added.

const DAYS = 365 / 12;
const MAX_MONTHS = 600; // 50 years: past this we call it "never at this rate"

export function monthlyInterest(balance, aprPct, method) {
  const r = (aprPct || 0) / 100;
  if (balance <= 0 || r <= 0) return 0;
  if (method === 'daily') return balance * ((1 + r / 365) ** DAYS - 1);
  if (method === 'simple') return balance * (r / 365) * DAYS;
  return balance * (r / 12); // monthly
}

/**
 * @param debts [{id, balance (cents), apr (percent), method, min_payment (cents)}]
 * @param opts  {payments: {id: cents}, strategy: 'none'|'avalanche'|'snowball', minimumOnly: bool}
 * @returns {debts: {id: {months, interest, never}}, months, interest, never}
 */
export function simulate(debts, { payments = {}, strategy = 'none', minimumOnly = false } = {}) {
  const live = debts.filter((d) => (d.balance || 0) > 0).map((d) => ({
    id: d.id,
    bal: d.balance,
    apr: d.apr || 0,
    method: d.method || 'monthly',
    min: Math.min(d.min_payment || 0, Infinity),
    plan: minimumOnly ? (d.min_payment || 0) : (payments[d.id] ?? d.payment ?? d.min_payment ?? 0),
    interest: 0,
    months: null,
  }));
  const out = { debts: {}, months: 0, interest: 0, never: false };
  debts.forEach((d) => { if (!(d.balance > 0)) out.debts[d.id] = { months: 0, interest: 0, never: false }; });
  if (!live.length) return out;

  const rolling = !minimumOnly && strategy !== 'none';
  const pool = live.reduce((a, d) => a + d.plan, 0);

  let m = 0;
  while (m < MAX_MONTHS && live.some((d) => d.months == null)) {
    m++;
    const active = live.filter((d) => d.months == null);
    active.forEach((d) => { const i = monthlyInterest(d.bal, d.apr, d.method); d.bal += i; d.interest += i; });

    if (!rolling) {
      active.forEach((d) => { d.bal -= Math.min(d.bal, d.plan); });
    } else {
      let budget = Math.max(pool, active.reduce((a, d) => a + Math.min(d.min, d.bal), 0));
      active.forEach((d) => { const p = Math.min(d.min, d.bal, budget); d.bal -= p; budget -= p; });
      const order = active.slice().sort(strategy === 'snowball'
        ? (a, b) => a.bal - b.bal || b.apr - a.apr
        : (a, b) => b.apr - a.apr || a.bal - b.bal);
      for (const d of order) {
        if (budget <= 0) break;
        const p = Math.min(budget, d.bal);
        d.bal -= p;
        budget -= p;
      }
    }
    active.forEach((d) => { if (d.bal < 0.5) { d.bal = 0; d.months = m; } });
  }

  live.forEach((d) => {
    const never = d.months == null;
    out.debts[d.id] = { months: never ? null : d.months, interest: Math.round(d.interest), never };
    out.interest += d.interest;
  });
  out.interest = Math.round(out.interest);
  out.never = live.some((d) => d.months == null);
  out.months = out.never ? null : Math.max(...live.map((d) => d.months));
  return out;
}
