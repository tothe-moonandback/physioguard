// PhysioGuard service worker: makes the site installable and keeps the last good copy for offline use.
// Network first, always: the saved copy is used only when the network fails, so an update is never hidden.
const CACHE = 'physioguard-3.1.0';
const SHELL = ['./', 'styles.css', 'js/bundle.js', 'manifest.webmanifest', 'vendor/tailwind.js', 'vendor/chart.js', 'vendor/lucide.js', 'vendor/fonts/fonts.css', 'assets/icon-192.png', 'assets/favicon.svg'];
const ROOT = new URL('./', self.location).pathname;

self.addEventListener('install', (e) => {
  // One missing file must not block the install.
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' }))))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('physioguard-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(ROOT)) return;
  const path = url.pathname.slice(ROOT.length);
  // Chat proxy and the large camera model files go straight to the network.
  if (path.startsWith('api/') || path.startsWith('.netlify/') || req.headers.has('range')) return;
  if (path.startsWith('vendor/') && !SHELL.includes(path) && !path.startsWith('vendor/fonts/')) return;
  const page = req.mode === 'navigate';
  const key = page ? new Request(ROOT) : req;
  e.respondWith((async () => {
    try {
      // no-cache: check with the server even if the browser holds a copy, so files of two versions never mix.
      const res = await fetch(page ? new Request(url.href, { cache: 'no-cache', credentials: 'same-origin' }) : new Request(req, { cache: 'no-cache' }));
      if (res.ok && !res.redirected) {
        const copy = res.clone();
        e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy)));
      }
      return res;
    } catch (err) {
      const saved = await caches.match(key, { ignoreSearch: true });
      if (saved) return saved;
      throw err;
    }
  })());
});
