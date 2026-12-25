/**
 * The plan of the city for the projector: the whole city, every region named,
 * with whatever the screen lays over it (claims, or the class's sack). Regions
 * can be clicked when the screen wants them to be (onRegion), or the scenes'
 * places (onPlace, for the debrief).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { loadBaseImage } from '../play/draw/baseImage.js'
import { createPainter, fitAround, toWorld, regionAt } from '../play/draw/mapPainter.js'
import { map, regionNames } from './store.js'

const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
const CITY = { cx: 1.5, cz: 1.5, span: 70 }

export default function ConsoleMap({ overlay, underlay, tint = 0.1, onRegion, onPlace, canPick, label, view = CITY, padRight = 0 }) {
  const canvasRef = useRef(null)
  const [hover, setHover] = useState(null)
  const props = useRef({})
  const size = useRef({ W: 0, H: 0 })
  useLayoutEffect(() => {
    props.current = { ...props.current, overlay, underlay, tint, hover: canPick ? hover : null, view, padRight, dirty: true }
  })

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const base = loadBaseImage(map, () => { props.current.dirty = true })
    const paint = createPainter(map, regionNames, { image: base })
    const clock = { raf: 0, last: 0, dpr: 1 }
    const draw = (now) => {
      const p = props.current
      const dt = Math.min(0.05, (now - (clock.last || now)) / 1000)
      clock.last = now
      p.dirty = false
      const { W, H } = size.current
      // Glide to the view that keeps the city clear of the card (at once if the viewer prefers less motion).
      const target = fitAround(p.view, W, H, { right: p.padRight })
      const live = p.live ?? { ...target }
      let moving = false
      for (const k of ['cx', 'cz', 'span']) {
        const d = target[k] - live[k]
        if (Math.abs(d) > 0.005) moving = true
        live[k] += reducedMotion() || !p.live ? d : d * Math.min(1, dt * 4)
      }
      p.live = live
      if (moving) p.dirty = true
      canvas.dataset.view = JSON.stringify(live)
      ctx.setTransform(clock.dpr, 0, 0, clock.dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      paint(ctx, { W, H, view: live, region: null, hover: p.hover, tint: p.tint, overlay: p.overlay, underlay: p.underlay, t: reducedMotion() ? 0 : now / 1000 })
    }
    const resize = () => {
      const r = canvas.getBoundingClientRect()
      clock.dpr = Math.min(2, window.devicePixelRatio || 1)
      size.current = { W: r.width, H: r.height }
      canvas.width = Math.round(r.width * clock.dpr)
      canvas.height = Math.round(r.height * clock.dpr)
      // Resizing clears the canvas: paint again now, not on the next frame, so it never shows blank.
      draw(performance.now())
    }
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    resize()
    const tick = (now) => {
      // The banners stir and the smoke rises, so redraw about twelve times a second; at once on any change.
      if (props.current.dirty || (!reducedMotion() && now - clock.last > 83)) draw(now)
      clock.raf = requestAnimationFrame(tick)
    }
    clock.raf = requestAnimationFrame(tick)
    document.fonts?.load('16px Hand').then(() => { props.current.dirty = true }).catch(() => {})
    return () => {
      cancelAnimationFrame(clock.raf)
      ro.disconnect()
    }
  }, [])

  const shown = () => props.current.live ?? view
  const regionFrom = (e) => {
    const r = canvasRef.current.getBoundingClientRect()
    const { x, z } = toWorld(e.clientX - r.left, e.clientY - r.top, { W: r.width, H: r.height, view: shown() })
    return regionAt(map, x, z)
  }
  // The scene whose place is nearest a click, if one is close enough to mean it.
  const placeFrom = (e) => {
    const r = canvasRef.current.getBoundingClientRect()
    const v = shown()
    const { x, z } = toWorld(e.clientX - r.left, e.clientY - r.top, { W: r.width, H: r.height, view: v })
    const scale = Math.min(r.width, r.height * 1.35) / v.span
    let best = null
    for (const [id, st] of Object.entries(map.stops)) {
      const d = Math.hypot(st.x - x, st.z - z) * scale
      if (d < 20 && (!best || d < best.d)) best = { id, d }
    }
    return best?.id ?? null
  }

  return (
    <div className="gm-map">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={label}
        style={{ cursor: onPlace || (canPick && hover && canPick(hover)) ? 'pointer' : 'default' }}
        onMouseMove={(e) => { if (canPick) setHover(regionFrom(e)) }}
        onMouseLeave={() => setHover(null)}
        onClick={(e) => {
          if (onPlace) { const id = placeFrom(e); if (id) onPlace(id); return }
          if (!onRegion) return
          const k = regionFrom(e)
          if (k && (!canPick || canPick(k))) onRegion(k)
        }}
      />
    </div>
  )
}
