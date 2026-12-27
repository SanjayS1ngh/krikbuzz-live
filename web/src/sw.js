// The service worker: lets the app open without internet.
// The build (vite.config.js) fills in the list of files and copies this to /sw.js.
//
//   Pages     network first, so a new deploy shows up at once; the saved page if offline.
//   /assets   saved copy first: their names change whenever their content does.
//   API       never touched. An old score must not look like a live one; the app
//             itself keeps the last match and says how old it is.

const FILES = self.__FILES__;
const CACHE = `krikbuzz-${self.__VERSION__}`;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/')));
  } else {
    event.respondWith(savedFirst(request, url.pathname.startsWith('/assets/')));
  }
});

async function savedFirst(request, keep) {
  const saved = await caches.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (keep && response.ok) { // e.g. the 3D players: big, so only saved once used
    const copy = response.clone();
    caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
  }
  return response;
}

// A wicket alert from the server (server/src/push/alerts.js). It also arrives when the app is closed.
self.addEventListener('push', (event) => {
  let message = {};
  try { message = event.data.json(); } catch { /* show the plain text below */ }
  event.waitUntil(self.registration.showNotification(message.title ?? 'Krikbuzz Live', {
    body: message.body ?? 'Something happened in the match.',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: 'wicket', // a new one takes the place of the last, so they don't pile up
    renotify: true,
  }));
});

// Tapping it brings the open app forward, or opens it.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (open) return open.focus();
    return self.clients.openWindow('/#live');
  })());
});
