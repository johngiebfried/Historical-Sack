/*
 * The city plan, painted to a canvas from src/data/map.json.
 *
 * Everything positional comes from the map file: coastlines, regions, stops,
 * place names. When the instructor's own map replaces the placeholder, this
 * painter draws a base image instead of the coastlines, and nothing else in
 * the game changes.
 */
import { buildFabric, WIDTH, HOUSE, PERSON } from './fabric.js'
import { pathCache } from './streets.js'

const INK = '#2b2118', RUB = '#a32b25', GOLD = '#c9a227'

/** The city's fabric for a map, worked out once (the pin tool redraws often, with the same streets). */
const fabrics = new Map()
function fabricFor(geo) {
  const key = JSON.stringify([geo.peninsula, geo.landWall, geo.streets, geo.burnt])
  if (!fabrics.has(key)) {
    if (fabrics.size > 3) fabrics.delete(fabrics.keys().next().value)
    fabrics.set(key, buildFabric(geo))
  }
  return fabrics.get(key)
}

/**
 * How big to draw a house and a person at a given scale (pixels per world
 * unit), so every page keeps the same proportions: a person is always
 * shorter than the house beside them.
 */
export function figureSize(scale) {
  const house = Math.max(2.2, HOUSE * scale)
  return { house, person: Math.max(1.6, Math.min(house * 0.62, PERSON * scale * 1.1)) }
}

function inside(poly, x, z) {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]
    const [xj, zj] = poly[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c
  }
  return c
}

/**
 * The view that keeps the city clear of a card over the map: `right` pixels
 * along the right edge, or `bottom` pixels along the foot. The same view,
 * shrunk if need be to fit the room left, and centred in it.
 */
export function fitAround(v, W, H, { right = 0, bottom = 0 } = {}) {
  if ((!right && !bottom) || !W || !H) return v
  const full = Math.min(W, H * 1.35)
  const room = Math.min(Math.max(1, W - right), Math.max(1, H - bottom) * 1.35)
  const span = v.span * Math.max(1, full / room)
  const scale = full / span
  return { cx: v.cx + right / 2 / scale, cz: v.cz + bottom / 2 / scale, span }
}

/** How much of the canvas's right edge or foot a card covers: whichever leaves the larger open map. */
export function clearOf(c, b) {
  const right = Math.max(0, c.right - b.left + 8), bottom = Math.max(0, c.bottom - b.top + 8)
  return Math.max(0, c.width - right) * c.height >= c.width * Math.max(0, c.height - bottom) ? { right } : { bottom }
}

/** A numbered stop's disc: big enough to read, never much bigger than the houses around it. */
const discR = (scale) => Math.max(9, Math.min(13, scale * 0.55))

/** A way cut off where a walker on it stands: its points up to the nearest place to the walker, then the walker. */
function upTo(way, w) {
  let best = { i: 1, d: Infinity }
  for (let i = 1; i < way.length; i++) {
    const a = way[i - 1], b = way[i], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1
    const t = Math.max(0, Math.min(1, ((w.x - a.x) * dx + (w.z - a.z) * dz) / l2))
    const d = Math.hypot(w.x - a.x - dx * t, w.z - a.z - dz * t)
    if (d < best.d - 1e-9) best = { i, d }
  }
  return [...way.slice(0, best.i), w]
}

/** Where a point on the canvas falls in world units, for clicks. Matches the transform paint() uses. */
export function toWorld(px, py, { W, H, view }) {
  const scale = Math.min(W, H * 1.35) / view.span
  return { x: view.cx + (px - W / 2) / scale, z: view.cz + (py - H / 2) / scale }
}

/** The region whose shape holds a world point, if any. */
export function regionAt(map, x, z) {
  for (const [k, reg] of Object.entries(map.regions)) {
    const [rx, rz, tilt] = reg.shape
    const dx = x - reg.centre[0], dz = z - reg.centre[1]
    const c = Math.cos(-tilt), s = Math.sin(-tilt)
    const u = dx * c - dz * s, v = dx * s + dz * c
    if ((u * u) / (rx * rx) + (v * v) / (rz * rz) <= 1) return k
  }
  return null
}

/**
 * Where a base image's pixel falls in world units, by the map's calibration:
 * x = a·px + b·py + c, z = d·px + e·py + f.
 */
export function imageToWorld(affine, px, py) {
  const [a, b, c, d, e, f] = affine
  return { x: a * px + b * py + c, z: d * px + e * py + f }
}

/** The reverse: the base image's pixel for a world point. */
export function worldToImage(affine, x, z) {
  const [a, b, c, d, e, f] = affine
  const det = a * e - b * d
  return { px: (e * (x - c) - b * (z - f)) / det, py: (a * (z - f) - d * (x - c)) / det }
}

/**
 * `image`, when the map has a base image, is the loaded picture (or a function
 * returning it); until it has loaded the plan is drawn without it.
 */
export function createPainter(map, regionNames, { image = null } = {}) {
  const geo = map.geo
  const fab = geo?.peninsula ? fabricFor(geo) : null
  // The plan under everything that moves, kept as a picture while the view stands still.
  const still = { key: '', canvas: null }
  // The way between two stops along the streets; without streets, straight.
  const wayBetween = fab?.graph ? pathCache(fab.graph) : (a, b) => [a, b]


  /** The still plan: water, land, burnt quarters, streets, houses, walls; or the base image. */
  function drawPlan(ctx, { W, H, X, Y, scale, drawn, img, imgReady, view }) {
    const poly = (pts, fill, stroke, lw = 1.2) => {
      ctx.beginPath()
      pts.forEach(([x, z], i) => (i ? ctx.lineTo(X(x), Y(z)) : ctx.moveTo(X(x), Y(z))))
      ctx.closePath()
      if (fill) { ctx.fillStyle = fill; ctx.fill() }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke() }
    }
    const tower = (x, z, r = 1) => {
      const cx = X(x), cy = Y(z), s = scale * r
      ctx.fillStyle = '#d8cdb4'; ctx.fillRect(cx - s / 2, cy - s * 1.6, s, s * 1.6)
      ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.strokeRect(cx - s / 2, cy - s * 1.6, s, s * 1.6)
      ctx.fillStyle = RUB; ctx.fillRect(cx - s / 2, cy - s * 0.8, s, s * 0.12)
    }
    if (drawn !== 'full' || !geo) {
      // The instructor's map: the base image, laid into world units by its calibration.
      ctx.fillStyle = '#e9dcbc'; ctx.fillRect(0, 0, W, H)
      if (map.image?.affine && imgReady) {
        const [a, b, c, d, e, f] = map.image.affine
        ctx.save()
        ctx.transform(scale * a, scale * d, scale * b, scale * e, W / 2 + (c - view.cx) * scale, H / 2 + (f - view.cz) * scale)
        ctx.drawImage(img, 0, 0)
        ctx.restore()
      }
      if (fab && geo.burnt?.length) {
        ctx.save()
        for (const f of geo.burnt) poly(f.pts, 'rgba(70,58,46,0.16)', 'rgba(70,58,46,0.5)', 1.2)
        ctx.restore()
      }
      if (drawn === 'outline' && geo) {
        for (const g of [geo.peninsula, geo.europe, geo.asia, geo.galata]) poly(g, null, 'rgba(163,43,37,0.85)', 2)
      }
    } else {
    // Water, with the scribe's wavelets.
    ctx.fillStyle = '#86a3a1'; ctx.fillRect(0, 0, W, H)
    ctx.strokeStyle = 'rgba(30,59,69,0.35)'; ctx.lineWidth = 1
    const step = Math.max(14, scale * 2.2)
    for (let y = Y(-60) % step; y < H; y += step) {
      for (let x = ((y / step) % 2) * step * 0.6; x < W; x += step * 1.4) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + step * 0.25, y - 3, x + step * 0.5, y); ctx.stroke()
      }
    }

    // Land, the city, its ridge and its houses.
    poly(geo.europe, '#e3d3ab', INK, 1.4)
    poly(geo.asia, '#e0cfa6', INK, 1.4)
    poly(geo.galata, '#e3d3ab', INK, 1.2)
    poly(geo.peninsula, '#efe2c4', null)
    ctx.strokeStyle = 'rgba(90,74,55,0.45)'; ctx.lineWidth = 1
    for (let i = 0; i < 9; i++) {
      const a = (i / 8) * Math.PI * 2
      const x = geo.ridge.cx + Math.cos(a) * geo.ridge.rx * 0.6
      const z = geo.ridge.cz + Math.sin(a) * geo.ridge.rz * 0.5
      ctx.beginPath(); ctx.arc(X(x), Y(z) + scale, scale * 1.4, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke()
    }
    if (fab) drawFabric(ctx, { X, Y, scale })

    // Sea walls along the shore, and the land walls facing Thrace.
    poly(geo.peninsula, null, INK, Math.max(1.6, scale * 0.28))
    for (let i = 0; i < geo.peninsula.length; i += 3) {
      const [x, z] = geo.peninsula[i]
      ctx.fillStyle = INK; ctx.fillRect(X(x) - scale * 0.25, Y(z) - scale * 0.25, scale * 0.5, scale * 0.5)
    }
    const lw = geo.landWall
    ctx.strokeStyle = INK
    for (const dx of [0, 0.9]) {
      ctx.lineWidth = Math.max(1.6, scale * (dx ? 0.18 : 0.32))
      ctx.beginPath(); ctx.moveTo(X(lw.x - dx), Y(lw.from)); ctx.lineTo(X(lw.x - dx), Y(lw.to)); ctx.stroke()
    }
    for (let z = lw.from + 1; z < lw.to; z += 2.2) tower(lw.x, z, 0.55)
    }

  }

  /** Gardens, the burnt quarters, streets and lanes, and the houses: standing, or burnt to their walls. */
  function drawFabric(ctx, { X, Y, scale }) {
    const { house } = figureSize(scale)
    const k = house / (HOUSE * scale) // houses keep a readable size when the whole city is in view
    // Gardens and orchards where the city thinned out toward the land walls.
    ctx.fillStyle = 'rgba(96,120,70,0.5)'
    for (const g of fab.gardens) {
      ctx.beginPath(); ctx.arc(X(g.x), Y(g.z), Math.max(1.2, scale * (0.16 + g.k * 0.1)), 0, Math.PI * 2); ctx.fill()
    }
    // Ash where the fires of 1203 and 1204 went through, darker toward the edges where they burned out.
    if (geo.burnt?.length) {
      ctx.save()
      ctx.beginPath(); geo.peninsula.forEach(([x, z], i) => (i ? ctx.lineTo(X(x), Y(z)) : ctx.moveTo(X(x), Y(z)))); ctx.closePath(); ctx.clip()
      for (const f of geo.burnt) {
        ctx.beginPath(); f.pts.forEach(([x, z], i) => (i ? ctx.lineTo(X(x), Y(z)) : ctx.moveTo(X(x), Y(z)))); ctx.closePath()
        ctx.fillStyle = '#c3b59b'; ctx.fill()
        ctx.save(); ctx.clip()
        ctx.strokeStyle = 'rgba(64,50,38,0.22)'; ctx.lineWidth = Math.max(4, scale * 1.4); ctx.stroke()
        ctx.strokeStyle = 'rgba(64,50,38,0.3)'; ctx.lineWidth = Math.max(1.5, scale * 0.35); ctx.stroke()
        ctx.restore()
      }
      ctx.restore()
    }
    // Lanes, then streets, then the Mese: each a paved way between darker edges.
    for (const kind of ['lane', 'street', 'main']) {
      const w = Math.max(kind === 'lane' ? 0.8 : kind === 'street' ? 1.6 : 2.4, WIDTH[kind] * scale)
      const ways = fab.strokes.filter((s) => s.kind === kind)
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'
      if (kind !== 'lane') {
        ctx.beginPath(); for (const s of ways) { ctx.moveTo(X(s.a.x), Y(s.a.z)); ctx.lineTo(X(s.b.x), Y(s.b.z)) }
        ctx.strokeStyle = kind === 'main' ? 'rgba(120,96,62,0.85)' : 'rgba(140,116,80,0.7)'; ctx.lineWidth = w + Math.max(1.2, scale * 0.08); ctx.stroke()
      }
      ctx.beginPath(); for (const s of ways) { ctx.moveTo(X(s.a.x), Y(s.a.z)); ctx.lineTo(X(s.b.x), Y(s.b.z)) }
      ctx.strokeStyle = kind === 'lane' ? 'rgba(150,126,90,0.55)' : kind === 'main' ? '#f6eedb' : '#efe4ca'; ctx.lineWidth = w; ctx.stroke()
      ctx.lineCap = 'butt'
    }
    // Houses, batched by roof: tile for most, lead for a few, and the burnt ones as broken shells.
    const quad = (h, grow) => {
      const c = Math.cos(h.a), s = Math.sin(h.a), w = (h.w * k * grow) / 2, d = (h.d * k * grow) / 2
      const x = X(h.x), y = Y(h.z)
      ctx.moveTo(x + (c * w - s * d) * scale, y + (s * w + c * d) * scale)
      ctx.lineTo(x + (-c * w - s * d) * scale, y + (-s * w + c * d) * scale)
      ctx.lineTo(x + (-c * w + s * d) * scale, y + (-s * w - c * d) * scale)
      ctx.lineTo(x + (c * w + s * d) * scale, y + (s * w - c * d) * scale)
      ctx.closePath()
    }
    const standing = fab.houses.filter((h) => h.fire < 0)
    for (const [fill, pick] of [['#b4643f', (h) => h.k <= 0.72], ['#c47c55', (h) => h.k > 0.72 && h.k <= 0.88], ['#8fa3a8', (h) => h.k > 0.88]]) {
      ctx.beginPath(); for (const h of standing) if (pick(h)) quad(h, 1)
      ctx.fillStyle = fill; ctx.fill()
    }
    if (house > 6) { ctx.beginPath(); for (const h of standing) quad(h, 1); ctx.strokeStyle = 'rgba(43,33,24,0.45)'; ctx.lineWidth = 0.8; ctx.stroke() }
    // Burnt: a third of these are gone to bare ash; the rest are rubble inside broken walls.
    const burnt = fab.houses.filter((h) => h.fire >= 0 && h.k > 0.3)
    ctx.beginPath(); for (const h of burnt) quad(h, 0.85)
    ctx.fillStyle = 'rgba(120,106,90,0.32)'; ctx.fill()
    // Scattered stones and charred beams across the ash.
    ctx.beginPath()
    for (const h of fab.houses) {
      if (h.fire < 0) continue
      const x = X(h.x + Math.cos(h.k * 40) * 0.25), y = Y(h.z + Math.sin(h.k * 40) * 0.25), l = Math.max(1.2, scale * 0.12)
      ctx.moveTo(x - l, y - l * 0.4); ctx.lineTo(x + l, y + l * 0.4)
    }
    ctx.strokeStyle = 'rgba(40,32,26,0.55)'; ctx.lineWidth = Math.max(0.7, scale * 0.05); ctx.stroke()
    // What is left standing of each: two or three walls, blackened.
    ctx.beginPath()
    for (const h of burnt) {
      const c = Math.cos(h.a), s = Math.sin(h.a), w = (h.w * k * 0.9) / 2, d = (h.d * k * 0.9) / 2
      const x = X(h.x), y = Y(h.z)
      const P = [[c * w - s * d, s * w + c * d], [-c * w - s * d, -s * w + c * d], [-c * w + s * d, -s * w - c * d], [c * w + s * d, s * w - c * d]].map(([u, v]) => [x + u * scale, y + v * scale])
      const from = Math.floor(h.k * 4) % 4, sides = h.k > 0.75 ? 3 : 2
      ctx.moveTo(...P[from])
      for (let i = 1; i <= sides; i++) ctx.lineTo(...P[(from + i) % 4])
    }
    ctx.strokeStyle = 'rgba(46,38,31,0.85)'; ctx.lineWidth = Math.max(0.7, Math.min(1.6, scale * 0.07)); ctx.stroke()
    // The burnt quarters named, once there is room.
    for (const l of fab.fireLabels) {
      if (!l || scale < (l.small ? 24 : 6)) continue
      const size = Math.max(11, Math.min(16, scale * 1.1))
      ctx.font = `italic ${size}px Hand, Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(207,194,169,0.9)'; ctx.strokeText(l.name, X(l.x), Y(l.z))
      ctx.fillStyle = '#4a3b2c'; ctx.fillText(l.name, X(l.x), Y(l.z))
    }
  }

  /** The April fire still smoulders on the day of the sack: thin smoke over it. */
  const smokeFrom = (geo?.burnt ?? []).filter((f) => f.smoulders).flatMap((f) => {
    const xs = f.pts.map((p) => p[0]), zs = f.pts.map((p) => p[1])
    const out = []
    for (let i = 0; i < 40 && out.length < 3; i++) {
      const x = Math.min(...xs) + ((i * 0.618) % 1) * (Math.max(...xs) - Math.min(...xs))
      const z = Math.min(...zs) + ((i * 0.382 + 0.5) % 1) * (Math.max(...zs) - Math.min(...zs))
      if (inside(f.pts, x, z) && inside(geo.peninsula, x, z)) out.push({ x, z })
    }
    return out
  })
  function smoulder(ctx, { X, Y, scale, t }) {
    smokeFrom.forEach((p, i) => {
      for (let j = 0; j < 5; j++) {
        const rise = (t * 0.18 + j / 5 + i * 0.27) % 1
        ctx.beginPath(); ctx.arc(X(p.x + Math.sin(rise * 3 + i) * 0.5 + rise * 1.2), Y(p.z - rise * 3.2), Math.max(1.5, scale * (0.25 + rise * 0.8)), 0, Math.PI * 2)
        ctx.fillStyle = `rgba(88,80,74,${0.22 * (1 - rise)})`; ctx.fill()
      }
    })
  }

  // placeholder: 'full' draws the drawn plan; 'outline' its coast over the base image (for calibrating); 'none' neither.
  return function paint(ctx, { W, H, view, region, route, done, walker, t, banner = true, tint = 0.07, hover = null, overlay = null, underlay = null, placeholder }) {
    const scale = Math.min(W, H * 1.35) / view.span
    const X = (x) => W / 2 + (x - view.cx) * scale
    const Y = (z) => H / 2 + (z - view.cz) * scale

    const label = (text, x, z, { size = 14, color = INK, italic = false, align = 'center' } = {}) => {
      ctx.font = `${italic ? 'italic ' : ''}${size}px Hand, Georgia, serif`
      ctx.textAlign = align; ctx.textBaseline = 'middle'
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(239,226,196,0.85)'; ctx.strokeText(text, X(x), Y(z))
      ctx.fillStyle = color; ctx.fillText(text, X(x), Y(z))
    }
    const glyphs = {
      dome(x, z, r = 1, wash = '#a8b0ad') {
        const cx = X(x), cy = Y(z), s = scale * r
        ctx.fillStyle = '#ded2ba'; ctx.fillRect(cx - s * 1.4, cy - s * 0.2, s * 2.8, s * 1.1)
        ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.strokeRect(cx - s * 1.4, cy - s * 0.2, s * 2.8, s * 1.1)
        ctx.beginPath(); ctx.arc(cx, cy - s * 0.2, s, Math.PI, 0); ctx.fillStyle = wash; ctx.fill(); ctx.stroke()
        ctx.beginPath(); ctx.moveTo(cx, cy - s * 1.2); ctx.lineTo(cx, cy - s * 1.7); ctx.moveTo(cx - s * 0.2, cy - s * 1.5); ctx.lineTo(cx + s * 0.2, cy - s * 1.5); ctx.stroke()
      },
      tower(x, z, r = 1) {
        const cx = X(x), cy = Y(z), s = scale * r
        ctx.fillStyle = '#d8cdb4'; ctx.fillRect(cx - s / 2, cy - s * 1.6, s, s * 1.6)
        ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.strokeRect(cx - s / 2, cy - s * 1.6, s, s * 1.6)
        ctx.fillStyle = RUB; ctx.fillRect(cx - s / 2, cy - s * 0.8, s, s * 0.12)
      },
      palace(x, z, r = 1) {
        const cx = X(x), cy = Y(z), s = scale * r
        ctx.fillStyle = '#ded2ba'; ctx.fillRect(cx - s * 1.8, cy - s, s * 3.6, s * 1.2)
        ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.strokeRect(cx - s * 1.8, cy - s, s * 3.6, s * 1.2)
        ctx.beginPath(); ctx.moveTo(cx - s * 2, cy - s); ctx.lineTo(cx, cy - s * 1.9); ctx.lineTo(cx + s * 2, cy - s); ctx.closePath()
        ctx.fillStyle = 'rgba(180,100,63,0.85)'; ctx.fill(); ctx.stroke()
      },
      hippodrome(x, z) {
        const cx = X(x), cy = Y(z), s = scale
        ctx.beginPath(); ctx.moveTo(cx - s * 4, cy - s * 1.1); ctx.lineTo(cx + s * 3, cy - s * 1.1)
        ctx.arc(cx + s * 3, cy, s * 1.1, -Math.PI / 2, Math.PI / 2); ctx.lineTo(cx - s * 4, cy + s * 1.1); ctx.closePath()
        ctx.fillStyle = '#d8c79c'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke()
        ctx.beginPath(); ctx.moveTo(cx - s * 3, cy); ctx.lineTo(cx + s * 2.6, cy); ctx.lineWidth = 2; ctx.stroke()
      },
    }

    const img = typeof image === 'function' ? image() : image
    const drawn = placeholder ?? (map.image ? 'none' : 'full')
    const imgReady = !!(img?.complete && img.naturalWidth)
    const m = ctx.getTransform?.()
    const dpr = m ? m.a : 1
    const cacheable = typeof document !== 'undefined' && m && m.b === 0 && m.c === 0 && m.e === 0 && m.f === 0 && Math.abs(m.a - m.d) < 1e-9
    const fontReady = typeof document === 'undefined' || !document.fonts || document.fonts.check('12px Hand')
    const key = [W, H, dpr, view.cx.toFixed(4), view.cz.toFixed(4), view.span.toFixed(4), drawn, imgReady, fontReady].join('|')
    if (cacheable) {
      if (still.key !== key) {
        still.canvas ??= document.createElement('canvas')
        still.canvas.width = Math.max(1, Math.round(W * dpr)); still.canvas.height = Math.max(1, Math.round(H * dpr))
        const c2 = still.canvas.getContext('2d')
        c2.setTransform(dpr, 0, 0, dpr, 0, 0)
        drawPlan(c2, { W, H, X, Y, scale, drawn, img, imgReady, view })
        still.key = key
      }
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(still.canvas, 0, 0); ctx.restore()
    } else {
      drawPlan(ctx, { W, H, X, Y, scale, drawn, img, imgReady, view })
    }
    if (drawn === 'full' && fab) smoulder(ctx, { X, Y, scale, t })

    // Regions: the player's tinted and outlined; all named before a run starts.
    const big = Math.max(12, Math.min(20, scale * 1.6))
    for (const [k, reg] of Object.entries(map.regions)) {
      const on = k === region || k === hover
      const [rx, rz, tilt] = reg.shape
      ctx.beginPath(); ctx.ellipse(X(reg.centre[0]), Y(reg.centre[1]), scale * rx, scale * rz, tilt, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(${reg.tint},${on ? 0.22 : typeof tint === 'function' ? tint(k) : tint})`; ctx.fill()
      if (on) { ctx.setLineDash([5, 4]); ctx.strokeStyle = `rgba(${reg.tint},0.9)`; ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]) }
    }

    // Places and their names.
    for (const p of map.places) {
      if (p.glyphAt) glyphs[p.glyph]?.(p.glyphAt[0], p.glyphAt[1], p.size ?? 1, p.wash)
    }
    // What the page draws under the names (the class's sack on the reveal), so the names stay legible over it.
    underlay?.({ ctx, X, Y, scale, label, big, t })
    for (const w of map.waters) label(w.name, w.at[0], w.at[1], { size: big + (w.name.includes('Marmara') ? 2 : 0), italic: true, color: '#1e3b45' })
    for (const l of map.lands) label(l.name, l.at[0], l.at[1], { size: big - 1, italic: true })
    // A place named like a region whose own label is showing is not named twice.
    const regionLabels = new Set(Object.keys(map.regions).filter((k) => !region || k === region).map((k) => regionNames[k].replace(/^The /, '')))
    for (const p of map.places) {
      if (regionLabels.has(p.name)) continue
      if (p.big) label(p.name, p.at[0], p.at[1], { size: big - 1 })
      else if (scale > 9) label(p.name, p.at[0], p.at[1], { size: big - 4, align: p.align ?? 'center' })
    }
    // The route's numbered stops are drawn over everything; a region's name steps up or down out of their way.
    const discs = (route ?? []).slice(1).map((p) => ({ cx: X(p.x), cy: Y(p.z), r: discR(scale) + 3 }))
    const clearOf = (text, size, x, y) => {
      ctx.font = `${size}px Hand, Georgia, serif`
      const hw = ctx.measureText(text).width / 2, hh = size * 0.6
      return discs.every((d) => {
        const nx = Math.max(x - hw, Math.min(d.cx, x + hw)), ny = Math.max(y - hh, Math.min(d.cy, y + hh))
        return (nx - d.cx) ** 2 + (ny - d.cy) ** 2 > d.r * d.r
      })
    }
    for (const [k, reg] of Object.entries(map.regions)) {
      if (region && k !== region) continue
      const text = regionNames[k].replace(/^The /, '')
      const size = big + (k === region || k === hover ? 3 : 0)
      const x = X(reg.label[0]), y = Y(reg.label[1])
      const dy = [0, -1, 1, -2, 2, -3, 3].map((n) => n * size * 1.1).find((d) => clearOf(text, size, x, y + d)) ?? 0
      label(text, reg.label[0], reg.label[1] + dy / scale, { size, color: k === region || k === hover ? RUB : INK })
    }
    // Whatever the page lays over the plan (the console's claims, the class's sack), drawn with the same transform.
    overlay?.({ ctx, X, Y, scale, label, big, t })

    // The route so far, the numbered stops, and the banner.
    if (route?.length) {
      // The way walked so far, along the streets; the leg being walked only as far as the banner.
      const visible = Math.min(route.length, done + 2)
      ctx.setLineDash([Math.max(4, scale * 0.6), Math.max(3, scale * 0.5)]); ctx.strokeStyle = RUB; ctx.lineWidth = Math.max(2, scale * 0.2)
      ctx.lineJoin = 'round'
      ctx.beginPath(); ctx.moveTo(X(route[0].x), Y(route[0].z))
      for (let i = 1; i < visible; i++) {
        const way = wayBetween(route[i - 1], route[i])
        const pts = i === visible - 1 && walker ? upTo(way, walker) : way
        for (const p of pts.slice(1)) ctx.lineTo(X(p.x), Y(p.z))
      }
      ctx.stroke(); ctx.setLineDash([]); ctx.lineJoin = 'miter'
      route.slice(1).forEach((p, i) => {
        const cx = X(p.x), cy = Y(p.z), rr = discR(scale)
        ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.fillStyle = i < done ? GOLD : '#f7eed9'; ctx.fill()
        ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke()
        ctx.font = `700 ${Math.round(rr * 1.1)}px 'Iowan Old Style', Georgia, serif`; ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.fillText(String(i + 1), cx, cy + 1)
      })
    }
    if (walker && banner) {
      // The player: a figure a little smaller than a house, carrying the banner on its pole.
      const { house } = figureSize(scale)
      const ph = Math.max(5, Math.min(14, house * 0.85)), pole = ph * 2.4
      // At a stop the figure stands beside its disc rather than under the number.
      let cx = X(walker.x), cy = Y(walker.z)
      const rr = discR(scale)
      for (const p of (route ?? []).slice(1)) {
        const d = Math.hypot(X(p.x) - cx, Y(p.z) - cy), k = Math.max(0, 1 - d / (rr * 2.2))
        if (k > 0) { cx += k * (rr + 3); cy += k * rr * 0.55; break }
      }
      const u = ph / 10
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(cx, cy, 4 * u, 1.5 * u, 0, 0, Math.PI * 2); ctx.fill()
      // The figure: head, body, legs.
      ctx.strokeStyle = INK; ctx.fillStyle = INK; ctx.lineWidth = Math.max(1, 1.6 * u)
      ctx.beginPath(); ctx.arc(cx - 1.5 * u, cy - 8.6 * u, 1.5 * u, 0, Math.PI * 2); ctx.fill()
      ctx.beginPath(); ctx.moveTo(cx - 1.5 * u, cy - 7 * u); ctx.lineTo(cx - 1.5 * u, cy - 3.5 * u); ctx.lineTo(cx - 3 * u, cy); ctx.moveTo(cx - 1.5 * u, cy - 3.5 * u); ctx.lineTo(cx, cy)
      ctx.moveTo(cx - 1.5 * u, cy - 6 * u); ctx.lineTo(cx + 1.2 * u, cy - 6.5 * u); ctx.stroke()
      // The pole and the banner.
      ctx.lineWidth = Math.max(1, 1.2 * u); ctx.beginPath(); ctx.moveTo(cx + 1.2 * u, cy - 1 * u); ctx.lineTo(cx + 1.2 * u, cy - pole); ctx.stroke()
      const wave = Math.sin(t * 6) * 0.8 * u, top = cy - pole, bx = cx + 1.2 * u
      ctx.beginPath(); ctx.moveTo(bx, top); ctx.lineTo(bx + 9 * u, top + 1.5 * u + wave); ctx.lineTo(bx + 6.5 * u, top + 4 * u)
      ctx.lineTo(bx + 9 * u, top + 6.5 * u + wave); ctx.lineTo(bx, top + 6 * u); ctx.closePath()
      ctx.fillStyle = '#b8402f'; ctx.fill(); ctx.lineWidth = Math.max(0.8, 0.6 * u); ctx.stroke()
      ctx.strokeStyle = '#e8e2d2'; ctx.lineWidth = Math.max(0.8, 0.8 * u); ctx.beginPath()
      ctx.moveTo(bx + 3.4 * u, top + 1.4 * u); ctx.lineTo(bx + 3.4 * u, top + 4.8 * u); ctx.moveTo(bx + 1.8 * u, top + 3.1 * u); ctx.lineTo(bx + 5 * u, top + 3.1 * u); ctx.stroke()
    }
  }
}
