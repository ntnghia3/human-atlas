const MODEL_CACHE = 'ha-models-v1';
const DATA_CACHE = 'ha-data-v1';
const SHELL_CACHE = 'ha-shell-v1';
const VALID_CACHES = new Set([MODEL_CACHE, DATA_CACHE, SHELL_CACHE]);

const SHELL_PRECACHE_URLS = ['/', '/manifest.webmanifest', '/favicon.svg'];
const MODEL_PATH_RE = /\/models\/(?:atlas\.json|body-\d+\.bin(?:\.gz)?|high-lod\/[^/]+\.glb)$/;
const DATA_ASSET_PATH_RE = /^(?:\/pro-inspect\/[^/]+\.json|\/assets\/|\/manifest\.webmanifest$|\/favicon\.svg$|\/icon-\d+\.png$)/;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(cache => Promise.allSettled(
        SHELL_PRECACHE_URLS.map(url =>
          fetch(url, {cache: 'no-cache'}).then(res => {
            if (res && res.ok) return cache.put(url, res);
            return undefined;
          }),
        ),
      ))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.map(key => (VALID_CACHES.has(key) ? undefined : caches.delete(key))),
      ))
      .then(() => self.clients.claim()),
  );
});

async function networkFirstNavigation(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type === 'basic') {
      const url = new URL(request.url);
      if (url.pathname === '/' || url.pathname === '/index.html') {
        cache.put('/', response.clone()).catch(() => undefined);
      } else {
        cache.put(request, response.clone()).catch(() => undefined);
      }
    }
    return response;
  } catch {
    const exact = await cache.match(request);
    if (exact) return exact;
    const root = await cache.match('/');
    if (root) return root;
    throw new Error('Offline and no cached shell available');
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok && (response.type === 'basic' || response.type === 'cors')) {
    cache.put(request, response.clone()).catch(() => undefined);
  }
  return response;
}

async function staleWhileRevalidate(event, request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const fetchPromise = fetch(request)
    .then(response => {
      if (response && response.ok && (response.type === 'basic' || response.type === 'cors')) {
        cache.put(request, response.clone()).catch(() => undefined);
      }
      return response;
    })
    .catch(() => cached);

  if (cached) {
    event.waitUntil(fetchPromise);
    return cached;
  }
  const networkResponse = await fetchPromise;
  if (networkResponse) return networkResponse;
  return new Response('', {status: 504, statusText: 'Offline'});
}

self.addEventListener('fetch', event => {
  const {request} = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  if (request.mode === 'navigate' && url.origin === self.location.origin) {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  if (MODEL_PATH_RE.test(url.pathname)) {
    event.respondWith(cacheFirst(request, MODEL_CACHE));
    return;
  }

  if (url.origin === self.location.origin && DATA_ASSET_PATH_RE.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(event, request, DATA_CACHE));
  }
});
