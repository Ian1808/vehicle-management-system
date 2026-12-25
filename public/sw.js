// Vehicle Management System — service worker
// Strategy: cache-first for hashed static assets, network-first for pages/API,
// with a basic cache fallback so the app shell survives short offline periods.
const CACHE_VERSION = 'vms-v4'
const STATIC_CACHE = `${CACHE_VERSION}-static`
const PAGE_CACHE = `${CACHE_VERSION}-pages`

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      cache.addAll(['/', '/icons/icon-192.png', '/icons/icon-512.png']).catch(() => {})
    )
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(CACHE_VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Private vehicle files: never keep a copy in the offline cache.
  if (url.pathname === '/api/files') return

  // Dev mode (localhost): never intercept. The dev server recompiles chunks
  // in place with stable names, so cache-first would hand browsers stale UI
  // after every edit. PWA caching only kicks in for the deployed app.
  if (self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1') return

  // Hashed build assets (/_next/static/*) and icons: immutable → cache-first.
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            const clone = response.clone()
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, clone))
            return response
          })
      )
    )
    return
  }

  // Pages and API routes: network-first, fall back to cache (best-effort offline).
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && url.pathname.startsWith('/_next/static/') === false) {
          const clone = response.clone()
          caches.open(PAGE_CACHE).then((cache) => cache.put(request, clone))
        }
        return response
      })
      .catch(() =>
        caches.match(request).then((cached) => cached || caches.match('/'))
      )
  )
})
