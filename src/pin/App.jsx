/**
 * The pin tool: put the instructor's own map under the sack.
 *
 * 1. Open the base image (it stays on this computer).
 * 2. Calibrate: click four or more landmarks where they are on the image, and
 *    the image is laid into the game's world units.
 * 3. Pin: drag every scene's stop, the regions and the names to their places;
 *    and the streets the banner walks and the outlines of the burnt quarters.
 * 4. Download map.json, and put it with the image in src/data/.
 *
 * Positions stay in world units, so the student page's zooms and the
 * console's views keep working, and the content never changes.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import baseMap from '../data/map.json'
import sack from '../data/sack-student.json'
import { createPainter, toWorld, worldToImage } from '../play/draw/mapPainter.js'
import { fitAffine, fitOver, exportMap } from './calibrate.js'

const KEY = 'historical-sack:pin'
const REGIONS = Object.keys(sack.regions)
const regionNames = Object.fromEntries(REGIONS.map((k) => [k, sack.regions[k].name]))
const clone = (o) => JSON.parse(JSON.stringify(o))
const CITY = { cx: 1.5, cz: 1.5, span: 70 }
const round = (n) => Math.round(n * 100) / 100

/* Landmarks for calibrating: the placeholder's named places, where the siege's model puts them. */
const LANDMARKS = baseMap.places.map((p) => ({ name: p.name, x: (p.glyphAt ?? p.at)[0], z: (p.glyphAt ?? p.at)[1] }))

function loadSaved() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY))
    if (s?.map?.stops && Array.isArray(s.anchors)) return s
  } catch { /* nothing saved */ }
  return null
}

/* Everything that can be pinned, as [key, label, get, set]. */
function itemsOf(map) {
  const out = []
  for (const r of REGIONS) {
    for (const id of Object.keys(map.stops).filter((k) => k.startsWith(`${r}-`))) {
      out.push({ key: `stop:${id}`, group: regionNames[r], label: `${id} · ${map.stops[id].label}`, kind: 'stop', get: (m) => [m.stops[id].x, m.stops[id].z], set: (m, [x, z]) => { m.stops[id].x = round(x); m.stops[id].z = round(z) } })
    }
  }
  out.push({ key: 'start', group: 'The way in', label: map.start.label, kind: 'start', get: (m) => [m.start.x, m.start.z], set: (m, [x, z]) => { m.start.x = round(x); m.start.z = round(z) } })
  for (const r of REGIONS) {
    out.push({ key: `region:${r}`, group: 'Regions', label: `${regionNames[r]}: its area`, kind: 'region', region: r, get: (m) => m.regions[r].centre, set: (m, [x, z]) => { m.regions[r].centre = [round(x), round(z)] } })
    out.push({ key: `rlabel:${r}`, group: 'Regions', label: `${regionNames[r]}: its name`, kind: 'name', get: (m) => m.regions[r].label, set: (m, [x, z]) => { m.regions[r].label = [round(x), round(z)] } })
  }
  map.places.forEach((p, i) => out.push({ key: `place:${i}`, group: 'Place names', label: p.name, kind: 'name', get: (m) => m.places[i].at, set: (m, [x, z]) => { m.places[i].at = [round(x), round(z)] } }))
  map.waters.forEach((p, i) => out.push({ key: `water:${i}`, group: 'Place names', label: p.name, kind: 'name', get: (m) => m.waters[i].at, set: (m, [x, z]) => { m.waters[i].at = [round(x), round(z)] } }))
  map.lands.forEach((p, i) => out.push({ key: `land:${i}`, group: 'Place names', label: p.name, kind: 'name', get: (m) => m.lands[i].at, set: (m, [x, z]) => { m.lands[i].at = [round(x), round(z)] } }))
  // The streets every walker follows, point by point, and the corners of the quarters burnt in 1203–04.
  for (const id of Object.keys(map.geo?.streets?.nodes ?? {})) {
    out.push({ key: `street:${id}`, group: 'Streets', label: streetLabel(id), kind: 'street', get: (m) => m.geo.streets.nodes[id], set: (m, [x, z]) => { m.geo.streets.nodes[id] = [round(x), round(z)] } })
  }
  ;(map.geo?.burnt ?? []).forEach((f, i) => f.pts.forEach((_, j) => {
    out.push({ key: `burnt:${i}:${j}`, group: 'Burnt quarters', label: `${f.name}: corner ${j + 1}`, kind: 'burnt', get: (m) => m.geo.burnt[i].pts[j], set: (m, [x, z]) => { m.geo.burnt[i].pts[j] = [round(x), round(z)] } })
  }))
  return out
}

/** A street point's name for the list: its own where it has one (the Milion, the Golden Gate), else where the street bends. */
function streetLabel(id) {
  if (/\d$/.test(id) || id.length <= 3) return `A bend in the street (${id})`
  const words = id.replace(/([a-z])([A-Z])/g, '$1 $2')
  return words[0].toUpperCase() + words.slice(1)
}

function warningsOf(map) {
  const w = []
  for (const q of sack.questions) if (!map.stops[q.id]) w.push(`${q.id} has no stop.`)
  if (map.image?.affine) {
    const { width, height, affine } = map.image
    for (const [id, s] of Object.entries(map.stops)) {
      const { px, py } = worldToImage(affine, s.x, s.z)
      if (px < 0 || py < 0 || px > width || py > height) w.push(`${id} lies off the image.`)
    }
  }
  return w
}

export default function App() {
  const [saved] = useState(loadSaved)
  const [map, setMap] = useState(() => saved?.map ?? clone(baseMap))
  const [anchors, setAnchors] = useState(() => saved?.anchors ?? LANDMARKS.map((l) => ({ ...l, px: null, py: null })))
  const [img, setImg] = useState(null) // { el, name, width, height }
  const [mode, setMode] = useState('calibrate')
  const [selected, setSelected] = useState(null)
  const [anchor, setAnchor] = useState(0)
  const [outline, setOutline] = useState(true)
  const [keepNames, setKeepNames] = useState(true)
  const [keepDrawings, setKeepDrawings] = useState(false)
  const [message, setMessage] = useState('')
  const fileRef = useRef(null)
  const mapFileRef = useRef(null)

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify({ map, anchors })) } catch { /* private window */ }
  }, [map, anchors])

  const items = useMemo(() => itemsOf(map), [map])
  const fit = useMemo(() => fitAffine(anchors.filter((a) => a.px != null).map((a) => ({ px: a.px, py: a.py, x: a.x, z: a.z }))), [anchors])
  const warnings = useMemo(() => warningsOf(map), [map])
  const wantedImage = map.image && !img

  // A landmark clicked or cleared refits the image, and the map takes the new calibration at once.
  const changeAnchors = (next) => {
    setAnchors(next)
    const f = fitAffine(next.filter((a) => a.px != null).map((a) => ({ px: a.px, py: a.py, x: a.x, z: a.z })))
    if (f) setMap((m) => (m.image ? { ...m, image: { ...m.image, affine: f.affine } } : m))
  }

  const openImage = (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    const el = new Image()
    el.onload = () => {
      const width = el.naturalWidth, height = el.naturalHeight
      setImg({ el, name: f.name, width, height })
      setMap((m) => {
        // The same image again (after a reload) keeps its calibration; a new one starts from a first guess.
        const same = m.image && m.image.src === f.name && m.image.width === width && m.image.height === height
        return same ? m : { ...m, image: { src: f.name, width, height, affine: fitOver(width, height) } }
      })
      setMessage(`Opened ${f.name}, ${width} × ${height}.`)
    }
    el.onerror = () => setMessage('That file is not an image this browser can open.')
    el.src = URL.createObjectURL(f)
  }
  const openMap = async (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      const m = JSON.parse(await f.text())
      if (!m.stops || !m.regions || !m.start) throw new Error('not a map')
      setMap(m)
      setMessage(`Opened ${f.name}. Open its base image too, to see it.`)
    } catch {
      setMessage('That file is not a map.json.')
    }
  }
  const download = () => {
    const out = exportMap(map, { keepNames, keepDrawings })
    const blob = new Blob([JSON.stringify(out, null, 1) + '\n'], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'map.json'
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const startAgain = () => {
    if (!window.confirm('Throw away the pins and calibration, and start again from the placeholder?')) return
    setMap(clone(baseMap)); setAnchors(LANDMARKS.map((l) => ({ ...l, px: null, py: null }))); setImg(null); setSelected(null)
  }

  const item = items.find((i) => i.key === selected)
  const region = item?.kind === 'region' ? item.region : null
  const setShape = (i, v) => setMap((m) => { const n = clone(m); n.regions[region].shape[i] = v; return n })
  const groups = [...new Set(items.map((i) => i.group))]

  return (
    <div className="pin">
      <header className="pin-bar">
        <span className="display">Map pins</span>
        <span className="meta">Put your own map under the sack. Nothing leaves this computer.</span>
      </header>
      {message && <div className="pin-message" role="status">{message}</div>}
      <main className="pin-main">
        <PinCanvas
          map={map} img={img} mode={mode} items={items} selected={selected} anchors={anchors} anchor={anchor} outline={outline}
          onSelect={setSelected}
          onMove={(key, pos) => setMap((m) => { const n = clone(m); items.find((i) => i.key === key).set(n, pos); return n })}
          onAnchor={(px, py) => changeAnchors(anchors.map((a, i) => (i === anchor ? { ...a, px: round(px), py: round(py) } : a)))}
        />
        <aside className="pin-panel">
          <section>
            <h2 className="display">1. Your map</h2>
            <p>A scan or drawing of the city, as PNG, JPEG or WebP. It stays on this computer; you add it to the site at the end.</p>
            <button type="button" className="quill-button" onClick={() => fileRef.current?.click()}>Open the base image</button>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={openImage} aria-label="Base image" />
            {img && <p className="meta">{img.name}, <span className="tally">{img.width} × {img.height}</span></p>}
            {wantedImage && <p className="warn">Open {map.image.src} ({map.image.width} × {map.image.height}) again to carry on.</p>}
          </section>

          <div className="seg" role="group" aria-label="Step">
            <button type="button" aria-pressed={mode === 'calibrate'} onClick={() => setMode('calibrate')}>2. Calibrate</button>
            <button type="button" aria-pressed={mode === 'pin'} onClick={() => setMode('pin')}>3. Pin</button>
          </div>

          {mode === 'calibrate' ? (
            <section>
              <p>Choose a landmark, then click where it stands on your map. Four or more, spread across the city, give the best fit. Drag to move around; scroll to zoom.</p>
              <ol className="anchors">
                {anchors.map((a, i) => (
                  <li key={a.name} className={i === anchor ? 'on' : ''}>
                    <button type="button" onClick={() => setAnchor(i)} aria-pressed={i === anchor}>{a.name}</button>
                    <span className="meta">{a.px == null ? 'not yet' : fit ? `off by ${fit.residuals[anchors.filter((x) => x.px != null).indexOf(a)].toFixed(2)}` : 'set'}</span>
                    {a.px != null && <button type="button" className="linklike dark" onClick={() => changeAnchors(anchors.map((x, k) => (k === i ? { ...x, px: null, py: null } : x)))} aria-label={`Clear ${a.name}`}>clear</button>}
                  </li>
                ))}
              </ol>
              <p className="meta" role="status" data-testid="fit">{fit ? <>Fitted to <span className="tally">{anchors.filter((a) => a.px != null).length}</span> landmarks; average miss <span className="tally">{fit.rms.toFixed(2)}</span> (a city block is about 1).</> : 'Three landmarks fit the image; four check it.'}</p>
              <label className="gm-check"><input type="checkbox" checked={outline} onChange={(e) => setOutline(e.target.checked)} /> Show the placeholder&rsquo;s coastline over it</label>
            </section>
          ) : (
            <section>
              <p>Choose anything below, then drag it on the map or click where it belongs. The student page zooms to these spots, so put each stop on the building itself. Every walker follows the streets: choose one of them to move its points onto your map&rsquo;s own streets, and the burnt quarters to trace the fires.</p>
              <div className="pin-list">
                {groups.map((g) => (
                  <details key={g} open={g === (item?.group ?? regionNames.P)}>
                    <summary>{g}</summary>
                    {items.filter((i) => i.group === g).map((i) => (
                      <button key={i.key} type="button" className={i.key === selected ? 'on' : ''} aria-pressed={i.key === selected} onClick={() => setSelected(i.key)}>{i.label}</button>
                    ))}
                  </details>
                ))}
              </div>
              {region && (
                <div className="shape">
                  <label>Width <input type="range" min="1" max="14" step="0.1" value={map.regions[region].shape[0]} onChange={(e) => setShape(0, Number(e.target.value))} aria-label="Region width" /></label>
                  <label>Height <input type="range" min="1" max="14" step="0.1" value={map.regions[region].shape[1]} onChange={(e) => setShape(1, Number(e.target.value))} aria-label="Region height" /></label>
                  <label>Turn <input type="range" min="-1.6" max="1.6" step="0.02" value={map.regions[region].shape[2]} onChange={(e) => setShape(2, Number(e.target.value))} aria-label="Region turn" /></label>
                </div>
              )}
              {item?.kind === 'stop' && <PhonePreview map={map} img={img} at={item.get(map)} region={item.key.slice(5, 6)} />}
            </section>
          )}

          <section>
            <h2 className="display">4. Finish</h2>
            <label className="gm-check"><input type="checkbox" checked={keepNames} onChange={(e) => setKeepNames(e.target.checked)} /> Keep the place names drawn over the map</label>
            <label className="gm-check"><input type="checkbox" checked={keepDrawings} onChange={(e) => setKeepDrawings(e.target.checked)} /> Keep the placeholder&rsquo;s little buildings</label>
            {warnings.length > 0 && <ul className="warn">{warnings.slice(0, 6).map((w) => <li key={w}>{w}</li>)}{warnings.length > 6 && <li>and {warnings.length - 6} more</li>}</ul>}
            <div className="gm-toolbar">
              <button type="button" className="quill-button rubricated" onClick={download}>Download map.json</button>
              <button type="button" className="linklike dark" onClick={() => mapFileRef.current?.click()}>Open a map.json</button>
              <button type="button" className="linklike dark" onClick={startAgain}>Start again</button>
              <input ref={mapFileRef} type="file" accept="application/json,.json" hidden onChange={openMap} aria-label="Map file" />
            </div>
            <p className="meta">Then put <b>map.json</b>{map.image ? <> and <b>{map.image.src}</b></> : null} in <code>src/data/</code>, replacing the old map.json, and run <code>npm run check</code>. Nothing else changes.</p>
          </section>
        </aside>
      </main>
    </div>
  )
}

/** The map, with pins or landmarks, to drag, click, pan and zoom. */
function PinCanvas({ map, img, mode, items, selected, anchors, anchor, outline, onSelect, onMove, onAnchor }) {
  // Street points and burnt corners are many and small: they show, and can be picked, only while one of their kind is chosen.
  const showing = items.find((i) => i.key === selected)?.kind
  const shown = (it) => (it.kind !== 'street' && it.kind !== 'burnt') || it.kind === showing
  const ref = useRef(null)
  const [view, setView] = useState(CITY)
  const [size, setSize] = useState({ W: 800, H: 600 })
  const drag = useRef(null)
  const paint = useMemo(() => createPainter(map, regionNames, { image: () => img?.el }), [map, img])

  useEffect(() => {
    const c = ref.current
    const ro = new ResizeObserver(() => { const r = c.getBoundingClientRect(); setSize({ W: r.width, H: r.height }) })
    ro.observe(c)
    return () => ro.disconnect()
  }, [])

  const X = (x) => size.W / 2 + (x - view.cx) * (Math.min(size.W, size.H * 1.35) / view.span)
  const Y = (z) => size.H / 2 + (z - view.cz) * (Math.min(size.W, size.H * 1.35) / view.span)

  useEffect(() => {
    const c = ref.current
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    c.width = Math.round(size.W * dpr); c.height = Math.round(size.H * dpr)
    const ctx = c.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    paint(ctx, { W: size.W, H: size.H, view, region: null, tint: 0.08, placeholder: map.image ? (mode === 'calibrate' && outline ? 'outline' : 'none') : 'full', t: 0 })
    if (mode === 'calibrate') {
      anchors.forEach((a, i) => {
        // Where the placeholder has it (hollow), and where it was clicked on the image (filled).
        ctx.beginPath(); ctx.arc(X(a.x), Y(a.z), 6, 0, Math.PI * 2); ctx.strokeStyle = i === anchor ? '#a32b25' : 'rgba(43,33,24,0.6)'; ctx.lineWidth = 2; ctx.stroke()
        if (a.px != null && map.image) {
          const [A, B, C, D, E, F] = map.image.affine
          const wx = A * a.px + B * a.py + C, wz = D * a.px + E * a.py + F
          ctx.beginPath(); ctx.arc(X(wx), Y(wz), 5, 0, Math.PI * 2); ctx.fillStyle = i === anchor ? '#a32b25' : '#2f4d8a'; ctx.fill()
          ctx.beginPath(); ctx.moveTo(X(a.x), Y(a.z)); ctx.lineTo(X(wx), Y(wz)); ctx.strokeStyle = 'rgba(47,77,138,0.6)'; ctx.lineWidth = 1; ctx.stroke()
        }
        ctx.font = '13px Hand, Georgia, serif'; ctx.fillStyle = '#2b2118'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'
        ctx.fillText(a.name, X(a.x) + 9, Y(a.z))
      })
    } else {
      // The streets and the burnt quarters as lines, faint; their points only while one of them is chosen.
      const st = map.geo?.streets
      if (st) {
        ctx.beginPath()
        for (const w of st.ways) w.through.forEach((id, i) => { const [x, z] = st.nodes[id]; if (i) ctx.lineTo(X(x), Y(z)); else ctx.moveTo(X(x), Y(z)) })
        ctx.strokeStyle = showing === 'street' ? 'rgba(138,106,20,0.95)' : 'rgba(138,106,20,0.4)'; ctx.lineWidth = showing === 'street' ? 2.5 : 1.2; ctx.stroke()
      }
      for (const f of map.geo?.burnt ?? []) {
        ctx.beginPath(); f.pts.forEach(([x, z], i) => (i ? ctx.lineTo(X(x), Y(z)) : ctx.moveTo(X(x), Y(z)))); ctx.closePath()
        ctx.setLineDash([6, 4]); ctx.strokeStyle = showing === 'burnt' ? 'rgba(64,50,38,0.95)' : 'rgba(64,50,38,0.4)'; ctx.lineWidth = showing === 'burnt' ? 2.2 : 1.2; ctx.stroke(); ctx.setLineDash([])
      }
      for (const it of items) {
        if (!shown(it)) continue
        const [x, z] = it.get(map)
        const on = it.key === selected
        ctx.beginPath()
        if (it.kind === 'name' || it.kind === 'street') ctx.rect(X(x) - 4, Y(z) - 4, 8, 8)
        else if (it.kind === 'burnt') { ctx.moveTo(X(x), Y(z) - 5); ctx.lineTo(X(x) + 5, Y(z)); ctx.lineTo(X(x), Y(z) + 5); ctx.lineTo(X(x) - 5, Y(z)); ctx.closePath() }
        else ctx.arc(X(x), Y(z), it.kind === 'stop' ? 6 : 8, 0, Math.PI * 2)
        ctx.fillStyle = on ? '#a32b25' : it.kind === 'stop' ? '#f7eed9' : it.kind === 'region' ? 'rgba(201,162,39,0.9)' : it.kind === 'street' ? '#c9a227' : it.kind === 'burnt' ? '#8a7f70' : 'rgba(47,77,138,0.85)'
        ctx.fill(); ctx.lineWidth = on ? 3 : 1.5; ctx.strokeStyle = '#2b2118'; ctx.stroke()
        if (it.kind === 'stop') {
          ctx.font = `${on ? 'bold ' : ''}11px Georgia, serif`; ctx.fillStyle = '#2b2118'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'
          ctx.fillText(it.key.slice(5), X(x) + 8, Y(z))
        }
      }
    }
  })

  const hit = (sx, sy) => {
    let best = null
    for (const it of items) {
      if (!shown(it)) continue
      const [x, z] = it.get(map)
      const d = Math.hypot(X(x) - sx, Y(z) - sy)
      if (d < 11 && (!best || d < best.d || it.key === selected)) best = { it, d }
    }
    return best?.it ?? null
  }
  const local = (e) => { const r = ref.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  const world = (sx, sy) => toWorld(sx, sy, { W: size.W, H: size.H, view })

  return (
    <div className="pin-stage">
      <canvas
        ref={ref}
        data-view={JSON.stringify(view)}
        data-affine={map.image ? JSON.stringify(map.image.affine) : ''}
        aria-label="The map, to pin on"
        onPointerDown={(e) => {
          const [sx, sy] = local(e)
          ref.current.setPointerCapture?.(e.pointerId)
          const h = mode === 'pin' ? hit(sx, sy) : null
          if (h) onSelect(h.key)
          drag.current = { sx, sy, moved: false, item: h?.key ?? null, view }
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          const [sx, sy] = local(e)
          if (Math.hypot(sx - d.sx, sy - d.sy) > 3) d.moved = true
          if (!d.moved) return
          if (d.item) { const w = world(sx, sy); onMove(d.item, [w.x, w.z]) }
          else {
            const k = d.view.span / Math.min(size.W, size.H * 1.35)
            setView({ ...d.view, cx: d.view.cx - (sx - d.sx) * k, cz: d.view.cz - (sy - d.sy) * k })
          }
        }}
        onPointerUp={(e) => {
          const d = drag.current
          drag.current = null
          if (!d || d.moved) return
          const [sx, sy] = local(e)
          const w = world(sx, sy)
          if (mode === 'calibrate') {
            if (map.image) { const { px, py } = worldToImage(map.image.affine, w.x, w.z); onAnchor(px, py) }
          } else if (!d.item && selected) onMove(selected, [w.x, w.z])
        }}
        onWheel={(e) => {
          const [sx, sy] = local(e)
          const before = world(sx, sy)
          const span = Math.min(160, Math.max(4, view.span * Math.exp(e.deltaY * 0.0015)))
          const k = span / Math.min(size.W, size.H * 1.35)
          setView({ span, cx: before.x - (sx - size.W / 2) * k, cz: before.z - (sy - size.H / 2) * k })
        }}
      />
      <div className="pin-zoom">
        <button type="button" onClick={() => setView({ ...view, span: view.span / 1.4 })} aria-label="Zoom in">+</button>
        <button type="button" onClick={() => setView({ ...view, span: view.span * 1.4 })} aria-label="Zoom out">&minus;</button>
        <button type="button" onClick={() => setView(CITY)}>Whole city</button>
      </div>
    </div>
  )
}

/** What a student's phone will show around this stop: the same zoom as the student page's. */
function PhonePreview({ map, img, at, region }) {
  const ref = useRef(null)
  const paint = useMemo(() => createPainter(map, regionNames, { image: () => img?.el }), [map, img])
  useEffect(() => {
    const c = ref.current
    const W = 360, H = 240, dpr = Math.min(2, window.devicePixelRatio || 1)
    c.width = W * dpr; c.height = H * dpr
    const ctx = c.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    paint(ctx, { W, H, view: { cx: at[0], cz: at[1], span: 24 }, region, tint: 0.07, t: 0 })
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 6, 0, Math.PI * 2); ctx.fillStyle = '#a32b25'; ctx.fill()
  })
  return (
    <figure className="phone">
      <canvas ref={ref} style={{ width: 360, height: 240 }} aria-label="How a phone shows this stop" />
      <figcaption className="meta">How a phone shows this stop. Can you read the names?</figcaption>
    </figure>
  )
}
