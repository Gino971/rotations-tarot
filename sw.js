const VERSION = 'v139'
const PREFIX = `rotations-tarot:${self.registration.scope}:`
const CACHE = PREFIX + VERSION
const FILES = ['./', './index.html', './canon-test.html', './arbitrage.json', './style.css', './app.js', './engine.js', './timer.js', './timer.js?v=138', './app.js?v=138', './engine.js?v=138', './optimizer.js', './optimizer.js?v=138', './movements.js', './print-pdf.js', './print-pdf.js?v=138', './vendor/pdf-lib.esm.min.js', './icon.svg', './icon-180.png', './icon-192.png', './icon-512.png', './manifest.webmanifest']

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES.map(file => new Request(new URL(file, self.registration.scope), { cache: 'reload' })))).then(() => self.skipWaiting()))
})
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return
  // Local library management uses the server, not the offline app shell.
  const pathname = new URL(event.request.url).pathname
  if (pathname.endsWith('/library.html') || pathname.endsWith('/library.js') || pathname.includes('/api/library')) return
  // Each installed version is complete: start from its local files without
  // waiting for the network, and update the whole app via the worker lifecycle.
  event.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(event.request)
    if (cached) return cached
    if (event.request.mode === 'navigate') {
      const shell = await cache.match('./index.html')
      if (shell) return shell
    }
    try {
      return await fetch(event.request)
    } catch {
      return Response.error()
    }
  }))
})
