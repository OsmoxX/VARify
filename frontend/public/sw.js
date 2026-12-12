/**
 * VARify Service Worker — PWA (cache) + Web Push.
 * Port Django `matches/templates/matches/sw.js`, dopasowany do Next.js:
 *   • nawigacja (HTML)              → Network First (fallback do cache, gdy offline)
 *   • /_next/static, ikony, obrazy  → Cache First + odświeżanie w tle
 *   • API / Socket.IO               → zawsze sieć (nie keszujemy: dzwoneczki i wyniki muszą być świeże)
 */
const CACHE_NAME = 'varify-static-v3';
const DYNAMIC_CACHE = 'varify-dynamic-v3';
const PRE_CACHE_URLS = ['/', '/icons/icon-192x192.png'];
const NEVER_CACHE = [/^\/api\//, /^\/socket\.io\//, /^\/auth\//];
const STATIC = [/^\/_next\/static\//, /^\/icons\//, /^\/images\//, /\.(?:png|jpg|jpeg|svg|webp|ico|woff2?)$/];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(PRE_CACHE_URLS)).catch(() => {}));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== DYNAMIC_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (NEVER_CACHE.some((p) => p.test(url.pathname))) return;
  if (STATIC.some((p) => p.test(url.pathname))) {
    event.respondWith(cacheFirst(request));
  } else if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request));
  }
});

async function networkFirst(request) {
  const cache = await caches.open(DYNAMIC_CACHE);
  try {
    const res = await fetch(request);
    if (res && res.status === 200) cache.put(request, res.clone());
    return res;
  } catch {
    const cached = (await cache.match(request)) || (await caches.match('/'));
    return cached || new Response('Offline – brak dostępu do sieci', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) {
    fetch(request).then((r) => r && r.status === 200 && cache.put(request, r)).catch(() => {});
    return cached;
  }
  try {
    const res = await fetch(request);
    if (res && res.status === 200) cache.put(request, res.clone());
    return res;
  } catch {
    return new Response('Zasób niedostępny offline', { status: 503 });
  }
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'VARify', body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    (async () => {
      // Gdy karta jest widoczna, użytkownik widzi już toast z WebSocketu — nie dublujemy.
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (!data.force && wins.some((w) => w.visibilityState === 'visible')) return;
      await self.registration.showNotification(data.title || data.head || 'VARify', {
        body: data.body || 'Sprawdź aktualny wynik meczu.',
        icon: '/icons/icon-192x192.png',
        badge: '/icons/icon-192x192.png',
        tag: data.key || undefined, // ten sam tag = jedno powiadomienie (brak duplikatów)
        data: { url: data.url || '/' },
        vibrate: [200, 100, 200],
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  let url = (event.notification.data && event.notification.data.url) || '/';
  if (url.startsWith('/')) url = self.location.origin + url;
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const exact = wins.find((w) => w.url === url && 'focus' in w);
      if (exact) return exact.focus();
      for (const w of wins) {
        if ('navigate' in w) {
          await w.focus();
          return w.navigate(url);
        }
      }
      return self.clients.openWindow(url);
    })(),
  );
});
