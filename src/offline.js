/**
 * Register the offline worker (public/sw.js) and hand it the files this page
 * loaded, so a reload with no network still works. Does nothing in development
 * or where service workers are unavailable.
 */
export function keepOffline() {
  if (import.meta.env.DEV || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  const send = (worker) => {
    const page = location.href.split('#')[0]
    const files = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(location.origin) && !u.endsWith('sw.js'))
    worker?.postMessage({ keep: [page, ...new Set(files)] })
  }
  const go = () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
    .then(() => navigator.serviceWorker.ready)
    .then((reg) => send(reg.active))
    .catch(() => {})
  if (document.readyState === 'complete') go()
  else window.addEventListener('load', go, { once: true })
}
