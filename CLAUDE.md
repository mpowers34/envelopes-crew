# Envelopes Crew — notes for Claude

Michael and Polina's shared budgeting PWA (vanilla JS, no build step), hosted on GitHub Pages from `main`.
Michael is not a coder: he describes changes in plain English; Claude edits, tests, and pushes.

## Releasing a change (every time)
1. Bump `VERSION` in `sw.js` AND `APP_VERSION` in `js/version.js` (same number; shown in Settings).
2. If you add a file the app loads, add it to `FILES` in `sw.js`.
3. Test headless at phone sizes (390x844 and 375x667), including the flows you touched.
4. Commit to `main` with a plain-English message and push. Pages deploys in about a minute.
5. Tell Michael: fully close the app and reopen it; the update applies on that reopen.

## Rules
- Money is integer cents everywhere. Dates are local `YYYY-MM-DD` strings.
- Data is an append-only event log (`js/storage.js`); don't change the data shape without a migration.
- Pulling money from envelopes always uses the multi-select amount picker (`amountPicker` in `js/ui.js`).
- Style: refined Stationery — DM Sans, low contrast, no bold shadows, nothing hand-drawn except the jars.
