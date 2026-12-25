/**
 * The plan of the city, with the player's route and banner.
 *
 * The banner stands at route[at]. When `at` changes it walks there (or jumps,
 * if the player prefers reduced motion) and then calls onArrive. The view
 * eases between the whole city, the region and the current stop.
 */
import { useEffect, useLayoutEffect, useRef } from 'react'
import { loadBaseImage } from './draw/baseImage.js'
import { clearOf, createPainter, fitAround, toWorld } from './draw/mapPainter.js'
import { pathCache, pathLength, pointAlong, streetGraph } from './draw/streets.js'
import { map, regionNames } from './game.js'

// The way between two points along the streets, the same the painter draws the route by.
const wayBetween = pathCache(streetGraph(map.geo))

const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

const CITY = { cx: 2, cz: 2, span: 84 }

function frameFor(focus, route, at, places, chosen) {
  if (places) {
    const c = chosen && places.find((p) => p.id === chosen)
    return c ? { cx: c.x, cz: c.z, span: 30 } : CITY
  }
  if (focus === 'city' || !route?.length) return CITY
  if (focus === 'stop') {
    const p = route[at]
    return { cx: p.x, cz: p.z, span: 24 }
  }
  // Walking: the leg from the breach takes in the whole way across the city; later legs, just this place's stops.
  const pts = focus === 'region' ? (at <= 1 ? route.slice(0, 2) : route.slice(1)) : route.slice(0, at + 1)
  const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z)
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2
  const span = Math.max(26, (Math.max(...xs) - Math.min(...xs)) * 1.5, (Math.max(...zs) - Math.min(...zs)) * 2.2)
  return { cx, cz, span }
}

/**
 * `places`, after the sack: every scene's stop, to tap for what the sources
 * say; `chosen` is the one open, and `onPlace` is called with a tapped one.
 * `cover`, a ref to a card laid over the map, which the view keeps the city clear of.
 */
export default function MapPanel({ region, route, at, from, done, focus, onArrive, label, places = null, chosen = null, onPlace = null, cover = null }) {
  const canvasRef = useRef(null)
  const live = useRef({ walker: null, route: null, travel: null, view: { cx: 2, cz: 2, span: 84 }, target: { cx: 2, cz: 2, span: 84 }, dirty: true })
  const props = useRef({})
  useLayoutEffect(() => {
    props.current = { region, route, done, onArrive, places, chosen, onPlace, cover }
    live.current.dirty = true
  })

  // Walk (or jump) to the new stop. A new route (a new place) starts the banner afresh at `from`:
  // the breach for a new run, the current scene for a resumed one.
  useEffect(() => {
    const s = live.current
    if (!route?.length || at == null) {
      s.walker = null
      s.travel = null
      s.dirty = true
      return
    }
    if (s.route !== route) {
      s.route = route
      const f = route[Math.min(from ?? at, route.length - 1)]
      s.walker = { x: f.x, z: f.z }
      s.travel = null
    }
    const to = route[at]
    if (!s.walker || reducedMotion()) {
      s.walker = { x: to.x, z: to.z }
      s.travel = null
      s.dirty = true
      queueMicrotask(() => props.current.onArrive?.(at))
      return
    }
    if (s.walker.x === to.x && s.walker.z === to.z) {
      queueMicrotask(() => props.current.onArrive?.(at))
      return
    }
    // Along the streets, at a walking pace: longer ways take longer, up to a limit.
    const path = wayBetween(s.walker, to)
    s.travel = { path, to, t: 0, dur: Math.min(3.6, 0.9 + pathLength(path) / 16), at }
  }, [route, at, from])

  useEffect(() => {
    live.current.target = frameFor(focus, route, at ?? 0, places, chosen)
    live.current.dirty = true
  }, [focus, route, at, places, chosen])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const base = loadBaseImage(map, () => { live.current.dirty = true })
    const paint = createPainter(map, regionNames, { image: base })
    const clock = { last: performance.now(), lastDraw: 0, raf: 0 }
    const size = live.current.size = { W: 0, H: 0, dpr: 1 }
    const resize = () => {
      const r = canvas.getBoundingClientRect()
      size.dpr = Math.min(2, window.devicePixelRatio || 1)
      size.W = r.width; size.H = r.height
      canvas.width = Math.round(size.W * size.dpr); canvas.height = Math.round(size.H * size.dpr)
      live.current.dirty = true
    }
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    resize()
    const tick = (now) => {
      const s = live.current
      const dt = Math.min(0.05, (now - clock.last) / 1000)
      clock.last = now
      let moving = false
      // A card over the map: the city keeps to the side of it with more room, beside it or above it.
      let target = s.target
      const card = props.current.cover?.current
      if (card) {
        const c = canvas.getBoundingClientRect(), b = card.getBoundingClientRect()
        target = fitAround(s.target, size.W, size.H, clearOf(c, b))
      }
      for (const k of ['cx', 'cz', 'span']) {
        const d = target[k] - s.view[k]
        if (Math.abs(d) > 0.01) moving = true
        s.view[k] += reducedMotion() ? d : d * Math.min(1, dt * 2.6)
      }
      if (s.travel) {
        const tr = s.travel
        tr.t += dt / tr.dur
        const e = tr.t >= 1 ? 1 : 0.5 - Math.cos(Math.PI * tr.t) / 2
        s.walker = pointAlong(tr.path, e)
        if (tr.t >= 1) {
          s.travel = null
          props.current.onArrive?.(tr.at)
        }
      }
      // Full rate while anything moves; at rest only the banner stirs, so about 12 frames a second is enough.
      if (moving || s.travel || s.dirty || now - clock.lastDraw > 83) {
        clock.lastDraw = now
        s.dirty = false
        const p = props.current
        const { W, H, dpr } = size
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.clearRect(0, 0, W, H)
        canvas.dataset.view = JSON.stringify(s.view)
        paint(ctx, { W, H, view: s.view, region: p.region, route: p.route, done: p.done, walker: s.walker, t: reducedMotion() ? 0 : now / 1000, overlay: p.places ? drawPlaces(p.places, p.chosen) : null })
      }
      clock.raf = requestAnimationFrame(tick)
    }
    clock.raf = requestAnimationFrame(tick)
    document.fonts?.load('16px Hand').then(() => { live.current.dirty = true }).catch(() => {})
    return () => {
      cancelAnimationFrame(clock.raf)
      ro.disconnect()
    }
  }, [])

  // A tap near a place opens it. (The list beside the map does the same for keyboards and screen readers.)
  const tap = (e) => {
    const p = props.current
    if (!p.places || !p.onPlace) return
    const r = canvasRef.current.getBoundingClientRect()
    const { W, H } = live.current.size
    const view = live.current.view
    const scale = Math.min(W, H * 1.35) / view.span
    const w = toWorld(e.clientX - r.left, e.clientY - r.top, { W, H, view })
    let best = null
    for (const pl of p.places) {
      const d = Math.hypot(pl.x - w.x, pl.z - w.z) * scale
      if (d < 22 && (!best || d < best.d)) best = { id: pl.id, d }
    }
    if (best) p.onPlace(best.id)
  }

  return (
    <div className={`mapwrap${places ? ' exploring' : ''}`}>
      <canvas ref={canvasRef} role="img" aria-label={`Plan of Constantinople. ${label}`} onClick={tap} />
      <div className="where vellum ink-frame" aria-hidden="true">{label}</div>
    </div>
  )
}

/** The places to tap after the sack: a small seal on each, gold on the player's own route, red on the one open. */
function drawPlaces(places, chosen) {
  return ({ ctx, X, Y, scale }) => {
    const r = Math.max(5, Math.min(9, scale * 0.5))
    for (const p of places) {
      if (p.own && p.id !== chosen) continue // the route's numbered stops already mark these
      const on = p.id === chosen
      ctx.beginPath(); ctx.arc(X(p.x), Y(p.z), on ? r * 1.5 : r, 0, Math.PI * 2)
      ctx.fillStyle = on ? '#a32b25' : '#f7eed9'; ctx.fill()
      ctx.lineWidth = on ? 3 : 1.6; ctx.strokeStyle = '#2b2118'; ctx.stroke()
      if (on) { ctx.beginPath(); ctx.arc(X(p.x), Y(p.z), r * 2.4, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(163,43,37,0.6)'; ctx.lineWidth = 2; ctx.stroke() }
    }
  }
}
