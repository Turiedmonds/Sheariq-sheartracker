const CACHE_NAME = 'sheariq-shear-tracker-v42';
const APP_SHELL = [
  './',
  './index.html',
  './tv.html',
  './tv-display.js',
  './display-clock.js',
  './tv.css',
  './connection.html',
  './script.js',
  "./analysis.js",
  "./review-ui.js",
  "./day-pdf.js",
  './styles.css',
  './vendor/jspdf.umd.min.js',
  './vendor/jspdf.plugin.autotable.min.js',
  './manifest.json',
  './assets/ram-head.png',
  './assets/shear-text.png',
  './assets/SHEAR_iQ_logo_black.png',
  './assets/SHEAR_iQ_logo_white.png',
  './assets/favicon-96x96.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Do not retire a working cache if a local file is missing.
    await cache.addAll(APP_SHELL.map(asset=>new Request(asset,{cache:"reload"})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("sheariq-shear-tracker-") && key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

function shouldRefreshFromNetwork(requestUrl, request) {
  if (request.mode === 'navigate') return true;
  return requestUrl.pathname.endsWith("/display-clock.js") || requestUrl.pathname.endsWith("/tv-display.js") || requestUrl.pathname.endsWith("/tv.css") || requestUrl.pathname.endsWith("/day-pdf.js") || requestUrl.pathname.endsWith("/analysis.js") || requestUrl.pathname.endsWith("/review-ui.js") || requestUrl.pathname.endsWith("/")
    || requestUrl.pathname.endsWith('/index.html')
    || requestUrl.pathname.endsWith('/connection.html')
    || requestUrl.pathname.endsWith('/script.js');
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin || !APP_SHELL.includes('.'+requestUrl.pathname)) {
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);

    if (shouldRefreshFromNetwork(requestUrl, event.request)) {
      try {
        const networkResponse = await fetch(event.request, { cache: 'no-store' });
        if (networkResponse.ok) {
          cache.put(event.request, networkResponse.clone());
        }
        return networkResponse;
      } catch (error) {
        const cached = await cache.match(event.request);
        if (cached) return cached;
        const fallback = event.request.mode === 'navigate' && await cache.match('./index.html');
        if (fallback) return fallback;
        throw error;
      }
    }

    const cached = await cache.match(event.request);
    if (cached) {
      return cached;
    }

    try {
      const networkResponse = await fetch(event.request);
      if (networkResponse.ok) {
        cache.put(event.request, networkResponse.clone());
      }
      return networkResponse;
    } catch (error) {
      const fallback = event.request.mode === 'navigate' && await cache.match('./index.html');
      if (fallback) return fallback;
      throw error;
    }
  })());
});
