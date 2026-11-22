// demo.js — sample household so every screen has something to show. Dated relative to today,
// so it always looks like "this month". Polina here is a sample partner (read-only), standing in
// until real accounts and invites exist.

import * as S from './storage.js';
import * as A from './actions.js';
import { JOINT } from './model.js';
import { uuid, monthKey, addMonths, daysInMonth, today } from './util.js';

function rng(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

const VENDORS = {
  Groceries: ["Trader Joe's", 'Ralphs', 'Whole Foods', 'Farmers market'],
  'Dining out': ['Sweetgreen', 'Tartine', 'Sugarfish', 'Night + Market'],
  Shopping: ['Target', 'Amazon', 'Uniqlo'],
  Fun: ['AMC', 'Bowling', 'Comedy club'],
  Misc: ['CVS', 'Hardware store', 'Post office'],
  Gas: ['Shell', 'Chevron'],
  Coffee: ['Blue Bottle', 'Verve', 'Alfred'],
  Beauty: ['Sephora', 'Salon'],
  'Household supplies': ['Target', 'Costco'],
};

export function seedDemo() {
  const mk = monthKey();
  const prev = addMonths(mk, -1);
  const dayNow = today().getDate();
  const r = rng(7);
  const day = (m, d) => `${m}-${String(d).padStart(2, '0')}`;

  S.batch(() => {
    const me = uuid();
    const pol = uuid();
    S.put('users', me, { name: 'Michael', color: '#CDB46A' });
    S.put('users', pol, { name: 'Polina', color: '#CF9DAE', is_demo: true });
    A.setProfile({ me, setup_done: true, start_month: prev, show_demo_partner: true, demo: true });
    S.put('closes', `${me}:${prev}`, { user_id: me, month: prev, moved: 0 });
    S.put('closes', `${pol}:${prev}`, { user_id: pol, month: prev, moved: 0 });
    A.setBudget(me, { mode: 'income', income: 440000 });
    A.setBudget(pol, { mode: 'total', total: 300000 });

    const env = (owner, name, budget, color, kind, extra = {}) => A.saveEnvelope({ owner, name, budget, color, kind, ...extra });

    // Michael
    const mine = {
      Groceries: env(me, 'Groceries', 50000, 0, 'guilt'),
      'Dining out': env(me, 'Dining out', 30000, 1, 'guilt'),
      Shopping: env(me, 'Shopping', 30000, 2, 'guilt'),
      Fun: env(me, 'Fun', 25000, 3, 'guilt'),
      Misc: env(me, 'Misc', 18500, 4, 'guilt'),
      Gas: env(me, 'Gas', 14000, 5, 'guilt'),
      Coffee: env(me, 'Coffee', 6000, 6, 'guilt'),
    };
    const gifts = env(me, 'Gifts', 6000, 7, 'setaside');
    const bills = ['Electric', 'Gas', 'Internet', 'Phone'].map((name) => ({ id: uuid(), name }));
    const util = env(me, 'Utilities', 22000, 8, 'must', { special: 'utilities', bills });

    // Polina
    const hers = {
      Groceries: env(pol, 'Groceries', 40000, 0, 'guilt'),
      'Dining out': env(pol, 'Dining out', 25000, 1, 'guilt'),
      Beauty: env(pol, 'Beauty', 15000, 4, 'guilt'),
      Fun: env(pol, 'Fun', 20000, 3, 'guilt'),
      Coffee: env(pol, 'Coffee', 4000, 6, 'guilt'),
    };
    env(pol, 'Phone', 6000, 8, 'must');

    // Joint envelopes (each creates a share envelope in both budgets)
    A.saveJoint({ name: 'Rent', color: 7, kind: 'must', shares: { [me]: 125000, [pol]: 125000 } });
    const household = A.saveJoint({ name: 'Household supplies', color: 2, kind: 'guilt', shares: { [me]: 5000, [pol]: 5000 } });

    // Jars
    const paris = A.saveJar({ owner: JOINT, name: 'Paris', goal: 600000, color: 0, start_balance: 170000, shares: { [me]: 15000, [pol]: 15000 } });
    const ef = A.saveJar({ owner: me, name: 'Emergency fund', goal: 1000000, color: 7, start_balance: 405000, shares: { [me]: 20000 } });
    A.saveJar({ owner: pol, name: 'New laptop', goal: 180000, color: 3, start_balance: 40000, shares: { [pol]: 10000 } });

    // Debts
    const visa = A.saveDebt({ owner: me, name: 'Chase Visa', type: 'card', balance: 320000, apr: 24.99, method: 'daily', min_payment: 9500, payment: 25000, due_day: 12 });
    const loan = A.saveDebt({ owner: me, name: 'Federal student loans', type: 'student', balance: 2800000, apr: 6.8, method: 'simple', min_payment: 32000, payment: 40000, due_day: 1 });
    A.syncDebtEnvelope(me, 65000);

    // --- Transactions ---
    const spendPlan = (who, envs, month, uptoDay, scale) => {
      Object.entries(envs).forEach(([name, id]) => {
        const e = S.get('envelopes', id);
        let target = Math.round((e.budget * scale * uptoDay) / daysInMonth(month) * (0.6 + r() * 0.5));
        if (who === me && name === 'Coffee' && month === mk) target = e.budget + 1100; // over, to show "Cover"
        const n = Math.max(1, Math.round(uptoDay / (name === 'Coffee' ? 2 : 4)));
        for (let i = 0; i < n && target > 0; i++) {
          const amt = i === n - 1 ? target : Math.round((target / (n - i)) * (0.6 + r() * 0.8));
          const v = VENDORS[name] || ['Store'];
          A.logTxn({ envelope_id: id, amount: Math.max(100, amt), note: v[Math.floor(r() * v.length)], date: day(month, 1 + Math.floor(r() * uptoDay)), user_id: who });
          target -= amt;
        }
      });
    };
    spendPlan(me, mine, mk, dayNow, 1);
    spendPlan(pol, hers, mk, dayNow, 0.9);
    spendPlan(me, mine, prev, daysInMonth(prev), 1.05);
    spendPlan(pol, hers, prev, daysInMonth(prev), 0.95);

    A.logTxn({ envelope_id: household, amount: 3400, note: 'Costco', date: day(mk, Math.min(dayNow, 3)), user_id: pol });
    A.logTxn({ envelope_id: household, amount: 1850, note: 'Target', date: day(mk, Math.min(dayNow, 6)), user_id: me });

    const billAmt = { Electric: 8400, Internet: 6500, Phone: 4500 };
    bills.filter((b) => billAmt[b.name]).forEach((b, i) => A.logTxn({ envelope_id: util, amount: billAmt[b.name], note: b.name, bill_id: b.id, date: day(mk, Math.min(dayNow, 2 + i * 3)), user_id: me }));

    A.depositToJar(paris, 15000, { userId: me, date: day(mk, 1) });
    A.depositToJar(paris, 15000, { userId: pol, date: day(mk, 1) });
    A.depositToJar(ef, 20000, { userId: me, date: day(mk, 1) });

    const debtEnv = S.where('envelopes', (e) => e.owner === me && e.special === 'debt')[0];
    A.logTxn({ envelope_id: debtEnv.id, amount: 40000, note: 'Federal student loans', debt_id: loan, date: day(mk, 1), user_id: me });
    if (dayNow >= 5) A.logTxn({ envelope_id: debtEnv.id, amount: 25000, note: 'Chase Visa', debt_id: visa, date: day(mk, 5), user_id: me });
    void gifts;
  });
}
