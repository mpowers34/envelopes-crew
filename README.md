# Envelopes Crew

A shared envelope budget for two, built as a PWA (vanilla JS, no build step) and hosted on
GitHub Pages. Visual style: "Stationery," refined (DM Sans, warm paper, soft single-color envelopes).

**Prototype status:** single user, data stored on the device (IndexedDB). A sample partner
("Polina") can be shown so the shared, read-only and joint views can be tried. Accounts, sync and
real invites come next — see [docs/ACCOUNTS.md](docs/ACCOUNTS.md).

## What it does
- **Monthly budget**: start from income *or* just set a monthly total, then divide it into envelopes.
- **Envelope categories**: guilt-free (discretionary; counts toward the daily number and gold stars),
  bills & commitments (non-negotiables), and jars (each jar's monthly contribution envelope).
  Joint shares and debt payoff sit under bills & commitments. (Set-aside was retired in v0.1.2;
  old set-aside envelopes become guilt-free on launch.)
- **Guilt-free today** = what's left in guilt-free envelopes ÷ days left in the month (today included).
  "Tomorrow" = left now ÷ remaining days after today.
- **Adding or raising an envelope** past your total asks: raise the total, or pull from other
  envelopes (pick several, amount for each).
- **Covering overspending / moving money** between envelopes changes this month only.
- **Utilities**: pick which bills you pay; once all are logged, the app compares actual vs budget and
  offers: extra → a jar or other envelopes; overage → pull from envelopes.
- **Month close-out**: leftovers can go to jars and/or next month's envelopes; the rest resets.
  Unspent jar contributions go into their jar automatically. Overspending never carries over.
- **Joint envelopes** (shared expenses): contributions split between people; each share becomes a
  bills & commitments envelope in that person's budget.
- **Jars** (savings goals): individual or joint, each contribution becomes an envelope.
- **Debt payoff**: per-debt payoff dates and a debt-free date (daily-compounding cards, simple-interest
  loans, monthly-compounding mortgages), minimum-only comparison, "as planned / avalanche / snowball,"
  and a sandbox to try numbers without saving. Logged payments lower balances.
- **Metrics**: by category, by day of week, top vendors, savings rate, spending pace vs last month.

## Files
```
index.html, manifest.webmanifest, sw.js     shell, install, offline cache
css/styles.css                               all styles
js/storage.js     event log in IndexedDB (the only module that touches persistence)
js/model.js       derived numbers (what's left, guilt-free, utilities, close-out, jars, debts)
js/actions.js     every write, as plain verbs
js/debt.js        pure payoff simulation
js/ui.js          sheets, toasts, multi-envelope amount picker, over-the-total prompt
js/sheets.js      envelope / joint / jar / debt editors, cover, utilities wrap-up, close-out
js/screens/*.js   Today, Log, Jars, Debt, Metrics, Settings, Setup
js/demo.js        sample household
```
