/*
 * Keeps the sack working when the classroom wifi drops. Each page tells this
 * worker which files it loaded (offline.js), and they are kept; files fetched
 * later are kept as they arrive. Pages are fetched fresh when the network
 * answers within a few seconds, so a new release still reaches students, and
 * come from the cache when it does not. Only this site's own files are kept,
 * and only what a page actually loaded: the student page never stores the
 * console's data.
 */
const CACHE = 'sack-v1'
const WAIT = 3500 // ms to wait for the network before using the kept copy of a page

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('sack-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
))

self.addEventListener('message', (e) => {
  const urls = (e.data?.keep ?? []).filter((u) => typeof u === 'string' && new URL(u).origin === location.origin)
  e.waitUntil(caches.open(CACHE).then(async (cache) => {
    // A long-lived cache of hashed files from old releases is cleared now and then.
    if ((await cache.keys()).length > 300) { await caches.delete(CACHE); cache = await caches.open(CACHE) }
    await Promise.all(urls.map((u) => cache.match(u).then((hit) => hit || fetch(u).then((res) => (res.ok ? cache.put(u, res) : null)).catch(() => null))))
  }))
})

const keep = (req, res) => {
  if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)) }
  return res
}

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return
  if (req.mode === 'navigate') {
    const fresh = fetch(req).then((res) => keep(req, res))
    fresh.catch(() => {}) // when the kept copy wins, a failed fetch is expected
    const late = new Promise((resolve) => setTimeout(resolve, WAIT))
    e.respondWith(
      Promise.race([fresh, late.then(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || fresh))])
        .catch(() => caches.match(req, { ignoreSearch: true }))
        .then((res) => res || fresh),
    )
    return
  }
  // Files with a content hash in their name never change: the kept copy first.
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => keep(req, res))))
})
