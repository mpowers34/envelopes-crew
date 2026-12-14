// app.js — boot, routing (hash-based), one delegated click handler, service worker.

import * as S from './storage.js';
import * as M from './model.js';
import * as A from './actions.js';
import { makeRoom, toast, closeAllSheets, ICON } from './ui.js';
import * as Sheets from './sheets.js';
import * as Today from './screens/today.js';
import * as Log from './screens/log.js';
import * as Jars from './screens/jars.js';
import * as Debt from './screens/debt.js';
import * as Metrics from './screens/metrics.js';
import * as Settings from './screens/settings.js';
import * as Setup from './screens/setup.js';
import { monthKey } from './util.js';

const ui = {
  route: 'today',
  tab: null, // whose envelopes are showing on Today (user id or 'joint')
  jarId: null,
  sandbox: null,
  metricsRange: 'month',
};

const SCREENS = { today: Today, log: Log, jars: Jars, debt: Debt, metrics: Metrics, settings: Settings, setup: Setup };
const NAV = ['today', 'jars', 'debt', 'metrics'];

const app = document.getElementById('app');
const nav = document.getElementById('tabbar');
let screenActions = {};
let lastMonth = null;

function go(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

function parseRoute() {
  const [r, arg] = (location.hash.replace(/^#/, '') || 'today').split('/');
  return { r: SCREENS[r] ? r : 'today', arg };
}

function render() {
  const { r, arg } = parseRoute();
  const setupDone = !!M.profile().setup_done && !!M.me();
  if (!setupDone && r !== 'setup') { location.replace('#setup'); return; }
  if (r === 'log' && ui.route !== 'log') Log.reset(arg || null);
  if (r === 'jars' && arg) ui.jarId = arg;
  ui.route = r;
  ui.tab ||= M.meId();

  const screen = SCREENS[r];
  const scrollY = window.scrollY;
  app.innerHTML = screen.render(ui);
  const ctx = { rerender: render, go, ui };
  screenActions = screen.bind ? (screen.bind(app, ctx) || {}) : {};
  window.scrollTo(0, scrollY);

  const showNav = r !== 'log' && r !== 'setup';
  nav.hidden = !showNav;
  if (showNav) {
    nav.innerHTML = `<div class="in">
      <a href="#today" ${r === 'today' ? 'aria-current="page"' : ''}>Today</a>
      <a href="#jars" ${r === 'jars' ? 'aria-current="page"' : ''}>Jars</a>
      <a href="#log" class="fab" aria-label="Log a purchase">${ICON.plus}</a>
      <a href="#debt" ${r === 'debt' ? 'aria-current="page"' : ''}>Debt</a>
      <a href="#metrics" ${r === 'metrics' ? 'aria-current="page"' : ''}>Metrics</a>
    </div>`;
  }
  document.title = r === 'today' ? 'Envelopes Crew' : `${r[0].toUpperCase()}${r.slice(1)} · Envelopes Crew`;
}

// One click handler for the shared actions; screens add their own through bind().
app.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || ui.route === 'log' || ui.route === 'setup') return;
  const act = b.dataset.act;
  const id = b.dataset.id;
  const meId = M.meId();
  if (screenActions[act]) { await screenActions[act](b, { makeRoom, toast }); render(); return; }
  switch (act) {
    case 'tab': ui.tab = id; render(); break;
    case 'env': Sheets.envelopeDetail(id, { onLog: (envId) => go(`#log/${envId}`) }); break;
    case 'new-env': Sheets.envelopeEditor({ owner: meId }); break;
    case 'new-joint': Sheets.jointEditor(null); break;
    case 'cover': Sheets.coverFlow(id); break;
    case 'close-month': Sheets.monthCloseOut(meId); break;
    case 'utilities': Sheets.utilitiesWrapUp(id); break;
    case 'new-jar': Sheets.jarEditor(null, { onDone: (jid) => { if (jid) ui.jarId = jid; render(); } }); break;
    case 'edit-jar': Sheets.jarEditor(id); break;
    case 'pick-jar': ui.jarId = id; window.scrollTo(0, 0); render(); break;
    case 'deposit': Sheets.depositSheet(id); break;
    case 'new-debt': Sheets.debtEditor(null); break;
    case 'edit-debt': Sheets.debtEditor(id); break;
    case 'range': ui.metricsRange = b.dataset.value; render(); break;
    default: break;
  }
});

document.addEventListener('keydown', (e) => {
  if (ui.route === 'log' && !document.querySelector('.sheet-wrap')) Log.onKey(e, { rerender: render, go });
});

window.addEventListener('hashchange', () => { closeAllSheets(); render(); });

// Re-render whenever data changes, unless someone is typing in a sheet (it re-renders itself).
S.subscribe(() => {
  const typing = document.activeElement?.matches('input, select, textarea');
  if (!typing || !document.activeElement.closest('#app')) render();
});

// Coming back to the app on a new day/month: refresh the numbers.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && monthKey() !== lastMonth) { lastMonth = monthKey(); render(); }
});

function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  const hadController = !!navigator.serviceWorker.controller;
  const openedAt = Date.now();
  let pending = false;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      if (pending) location.reload();
      else reg.update().catch(() => {});
    });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || pending) return;
    if (document.hidden || Date.now() - openedAt < 15_000) location.reload();
    else pending = true;
  });
}

(async function boot() {
  await S.init();
  A.migrateKinds();
  lastMonth = monthKey();
  render();
  registerSW();
})();
