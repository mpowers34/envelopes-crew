// sw.js — offline support. The app is a handful of static files: precache them all and serve
// cache-first. Your data lives in IndexedDB, which the service worker never touches.
//
// Releasing a change: bump VERSION (and APP_VERSION in js/version.js). On the next launch the app
// notices the new worker, it installs, takes over, and app.js reloads once.

const VERSION = 'envelopes-v0.1.2';
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'js/app.js',
  'js/util.js',
  'js/storage.js',
  'js/model.js',
  'js/actions.js',
  'js/debt.js',
  'js/demo.js',
  'js/ui.js',
  'js/sheets.js',
  'js/version.js',
  'js/screens/today.js',
  'js/screens/log.js',
  'js/screens/jars.js',
  'js/screens/debt.js',
  'js/screens/metrics.js',
  'js/screens/settings.js',
  'js/screens/setup.js',
  'fonts/dm-sans-latin-400-normal.woff2',
  'fonts/dm-sans-latin-500-normal.woff2',
  'fonts/dm-sans-latin-600-normal.woff2',
  'fonts/dm-mono-latin-400-normal.woff2',
  'fonts/dm-mono-latin-500-normal.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))),
  );
});
