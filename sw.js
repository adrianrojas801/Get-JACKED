// Service worker: keeps the app's own files on the phone so Get Jacked opens with no signal.
// Your data is not cached here. The app keeps its own copy (see "offline copy" in js/core.js).
// Bump CACHE when the list of files changes.
const CACHE = 'gj-shell-v3';
// Everything the page needs to run. These files only work together, so they're always saved and used as one set.
const SHELL = ['./', 'config.js', 'vendor/supabase.js', 'css/app.css',
  'js/program.js', 'js/core.js', 'js/training.js', 'js/shared.js', 'js/today.js', 'js/workout.js', 'js/progress.js', 'js/plan.js', 'js/events.js', 'js/app.js'];
// Files that hardly ever change. A new version gets a new name, so the saved copy is always good.
const EXTRA = ['fonts/big-shoulders-display.woff2', 'manifest.webmanifest', 'icons/icon-192.png?v=2', 'icons/apple-touch-icon.png?v=2'];
const WAIT_MS = 3500; // on a weak signal, stop waiting for the network and open the saved copy

const full = u => new URL(u, self.registration.scope).href;
// The whole set from the network: a Map of URL to response. Fails if any file does.
const download = async () => new Map(await Promise.all(SHELL.map(async u => {
  const res = await fetch(full(u), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${u}: ${res.status}`);
  return [full(u), res];
})));
const keep = async set => { const c = await caches.open(CACHE); await Promise.all([...set].map(([u, res]) => c.put(u, res))); };
const copyOf = set => new Map([...set].map(([u, res]) => [u, res.clone()]));

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.all([download().then(keep), ...EXTRA.map(u => c.add(full(u)).catch(() => {}))]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Reminders: show what the send-reminders function sent, and open the app when it's tapped.
self.addEventListener('push', e => {
  let msg = {};
  try { msg = e.data ? e.data.json() : {}; } catch (err) { /* not JSON: fall back to the default text */ }
  e.waitUntil(self.registration.showNotification(msg.title || 'Get Jacked', {
    body: msg.body || '', icon: 'icons/icon-192.png?v=2', badge: 'icons/icon-192.png?v=2', data: { url: msg.url || './' }, ...(msg.tag ? { tag: msg.tag } : {}),
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list =>
    list.length ? list[0].focus() : self.clients.openWindow(e.notification.data.url)));
});

// Network first, so a new deploy shows up right away; the saved copy is the fallback.
// Opening the app asks for the whole set at once. If all of it arrives in time, that's what the page uses. If not (weak
// signal, no signal, a server error), the page gets the saved set right away, never a mix of old and new files. A slow
// download carries on in the background and is saved for next time.
let using = null; // the set the open page is running on

async function openPage(req, downloading) {
  const saved = await savedSet();
  if (!saved) { using = null; return fetch(req); }
  const late = new Promise(resolve => setTimeout(() => resolve(saved), WAIT_MS));
  using = await Promise.race([downloading.then(copyOf).catch(() => saved), late]);
  return using.get(full('./')).clone();
}
async function savedSet() {
  const c = await caches.open(CACHE), set = new Map();
  for (const u of SHELL) { const res = await c.match(full(u)); if (!res) return null; set.set(full(u), res); }
  return set;
}

// Only this site's own GET requests are handled. Supabase calls always go straight to the network.
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    if (![full('./'), full('index.html')].includes(url.origin + url.pathname)) return;
    const downloading = download();
    // Copied before anything reads them, and saved only as a full set.
    const copies = downloading.then(copyOf);
    e.waitUntil(copies.then(keep).catch(() => {}));
    e.respondWith(openPage(req, downloading));
    return;
  }
  const mine = SHELL.some(u => full(u) === url.href), extra = EXTRA.some(u => full(u) === url.href);
  if (!mine && !extra) return;
  e.respondWith((async () => {
    if (mine && using && using.has(url.href)) return using.get(url.href).clone();
    return await (await caches.open(CACHE)).match(url.href) || fetch(req);
  })());
});
