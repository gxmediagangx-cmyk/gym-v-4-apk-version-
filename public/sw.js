// Osama the best - Production Offline-First Service Worker
const CACHE_NAME = 'osama-gym-cache-v13';

const BASE_PATH = new URL(self.registration.scope).pathname.replace(/\/+$/, '');
const APP_ROOT = `${BASE_PATH}/`;
const appUrl = (p) => `${BASE_PATH}${p.startsWith('/') ? p : `/${p}`}`;

const PRECACHE_ASSETS = [
  APP_ROOT,
  appUrl('/manifest.webmanifest'),
  appUrl('/favicon.ico'),
  appUrl('/icon.svg'),
  appUrl('/apple-touch-icon.png'),
  appUrl('/pwa-192x192.png'),
  appUrl('/pwa-512x512.png'),
  appUrl('/pwa-maskable-512x512.png'),
  appUrl('/app-avatar.jpg'),
  appUrl('/app-cover.jpg'),
];

async function fetchWithTimeout(request, timeoutMs = 3500) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function safeCacheMatch(request, options) {
  try {
    return await caches.match(request, options);
  } catch {
    return undefined;
  }
}

async function safeCachePut(request, response) {
  try {
    if (!response || response.status !== 200) return;
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response);
  } catch {
    // Never let a corrupt or full CacheStorage break app loading
  }
}

async function warmUrlsIntoCache(urls) {
  if (!Array.isArray(urls) || urls.length === 0) return;
  let cache;
  try {
    cache = await caches.open(CACHE_NAME);
  } catch {
    return;
  }
  await Promise.all(
    urls.map(async (rawUrl) => {
      try {
        const urlObj = new URL(rawUrl, self.location.origin);
        if (urlObj.origin !== self.location.origin) return;
        const existing = await cache.match(urlObj.href);
        if (!existing) {
          const res = await fetchWithTimeout(urlObj.href, 4000);
          if (res && res.ok) {
            await cache.put(urlObj.href, res.clone());
          }
        }
      } catch {
        // Ignore non-blocking warm failures
      }
    })
  );
}

// Install Event: Precaches core app shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll(PRECACHE_ASSETS).catch((err) => {
          console.warn('[SW] Precache non-blocking warning:', err);
        })
      )
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

// Activate Event: Clean up stale caches and claim clients immediately
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames.map((cache) => {
            if (cache !== CACHE_NAME) {
              return caches.delete(cache);
            }
          })
        )
      )
      .catch(() => undefined)
      .then(() => self.clients.claim())
  );
});

// Client Cache Warming: Precaches runtime /_next/static JS & CSS bundles off the main thread
self.addEventListener('message', (event) => {
  if (!event.data || event.data.type !== 'WARM_CACHE_URLS') return;
  const urls = Array.isArray(event.data.urls) ? event.data.urls : [];
  if (urls.length === 0) return;

  event.waitUntil(warmUrlsIntoCache(urls));
});

// Fetch Event: Offline-first caching strategy with safe error guards
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith('http')) {
    return;
  }

  const url = new URL(event.request.url);

  // Skip dev websocket / HMR & API routes
  if (url.pathname.includes('webpack-hmr') || url.pathname.startsWith('/api/')) {
    return;
  }

  // Only handle same-origin requests in cache to avoid breaking Firebase Auth / Firestore network channels
  if (url.origin !== self.location.origin) {
    return;
  }

  const isLocalDevHost =
    url.hostname === 'localhost' || url.hostname === '127.0.0.1';

  // 1. Navigation requests (HTML pages): Timeout-guarded Network-first with safe offline shell fallback
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetchWithTimeout(event.request, 3500)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            const rootClone = networkResponse.clone();
            void safeCachePut(event.request, responseClone);
            if (url.pathname === APP_ROOT || url.pathname === BASE_PATH) {
              void safeCachePut(APP_ROOT, rootClone);
            }
          }
          return networkResponse;
        })
        .catch(async () => {
          const cachedPage = await safeCacheMatch(event.request, {
            ignoreSearch: true,
          });
          if (cachedPage) return cachedPage;
          const rootFallback = await safeCacheMatch(APP_ROOT, { ignoreSearch: true });
          if (rootFallback) return rootFallback;
          return new Response(
            '<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Osama The Best - Offline</title></head><body style="background:#0b0b0e;color:#ededf0;font-family:sans-serif;padding:24px;text-align:center;"><h2 style="color:#eed891;">App Loading Offline</h2><p style="color:#a1a1aa;font-size:14px;">Please open the app while online once to complete offline caching.</p><button onclick="window.location.reload()" style="background:#d4b26f;color:#000;border:none;padding:10px 20px;border-radius:10px;font-weight:bold;margin-top:12px;">Reload</button></body></html>',
            { headers: { 'Content-Type': 'text/html' } }
          );
        })
    );
    return;
  }

  // 2. Next.js static assets (_next/static/ JS & CSS):
  //    Production/mobile PWA: Immutable content-hashed Cache-First (no redundant background fetches slowing boot).
  //    Local dev host: fast network-with-timeout fallback to cache.
  if (url.pathname.includes('/_next/static/')) {
    if (isLocalDevHost) {
      event.respondWith(
        fetchWithTimeout(event.request, 2000)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              void safeCachePut(event.request, networkResponse.clone());
            }
            return networkResponse;
          })
          .catch(async () => {
            const exact = await safeCacheMatch(event.request);
            if (exact) return exact;
            const loose = await safeCacheMatch(event.request, { ignoreSearch: true });
            return loose || Response.error();
          })
      );
      return;
    }

    event.respondWith(
      safeCacheMatch(event.request, { ignoreSearch: true }).then((cachedResponse) => {
        if (cachedResponse) return cachedResponse;
        return fetchWithTimeout(event.request, 4500)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              void safeCachePut(event.request, networkResponse.clone());
            }
            return networkResponse;
          })
          .catch(() => Response.error());
      })
    );
    return;
  }

  // 3. Static assets (images, icons, fonts, manifest): Safe Stale-While-Revalidate
  event.respondWith(
    safeCacheMatch(event.request, { ignoreSearch: true }).then((cachedResponse) => {
      const fetchPromise = fetchWithTimeout(event.request, 4000)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            void safeCachePut(event.request, networkResponse.clone());
          }
          return networkResponse;
        })
        .catch(() => cachedResponse || Response.error());

      return cachedResponse || fetchPromise;
    })
  );
});
