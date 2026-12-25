/**
 * What the console lays over the plan: the claims during claiming, and the
 * class's sack in the reveal. Each returns an overlay function for the
 * painter, which hands it the plan's transform.
 */
import { map, factionOf, QUALITY_COLOURS } from './store.js'
import { figureSize } from '../play/draw/mapPainter.js'
import { pathCache, pointAlong, streetGraph } from '../play/draw/streets.js'

const INK = '#2b2118'

function pennant(ctx, cx, cy, s, field, mark, wave) {
  ctx.strokeStyle = INK; ctx.lineWidth = 1.6 * s
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - 22 * s); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(cx, cy - 22 * s); ctx.lineTo(cx + 15 * s, cy - 19 * s + wave); ctx.lineTo(cx + 10 * s, cy - 15.5 * s)
  ctx.lineTo(cx + 15 * s, cy - 12 * s + wave); ctx.lineTo(cx, cy - 13 * s); ctx.closePath()
  ctx.fillStyle = field; ctx.fill(); ctx.lineWidth = 1 * s; ctx.stroke()
  ctx.strokeStyle = mark; ctx.lineWidth = 1.4 * s; ctx.beginPath()
  ctx.moveTo(cx + 5.5 * s, cy - 20 * s); ctx.lineTo(cx + 5.5 * s, cy - 14.5 * s); ctx.moveTo(cx + 3 * s, cy - 17.3 * s); ctx.lineTo(cx + 8 * s, cy - 17.3 * s); ctx.stroke()
}

function roundel(ctx, cx, cy, r, fill, text, { ring = INK, textColour = INK } = {}) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill()
  ctx.lineWidth = 2; ctx.strokeStyle = ring; ctx.stroke()
  ctx.font = `700 ${Math.round(r * 1.05)}px 'Iowan Old Style', Georgia, serif`
  ctx.fillStyle = textColour; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText(text, cx, cy + 1)
}

/**
 * Keep badges from overlapping: each starts on its stop and is pushed apart
 * from any it touches, with a pull back toward home, so clustered places (the
 * Great Church, the palace) fan out a little and spread ones stay where they
 * are. Deterministic, so the picture is the same on every frame.
 * `items` are [{ x, y }] in canvas pixels; returns [{ bx, by }].
 */
export function relax(items, minD, iterations = 90) {
  // Items may carry their own radius (r); then two keep apart by the sum of theirs and a small gap.
  const need = (i, j) => (items[i].r != null ? items[i].r + items[j].r + 3 : minD)
  const b = items.map((it) => ({ bx: it.x, by: it.y }))
  for (let k = 0; k < iterations; k++) {
    for (let i = 0; i < b.length; i++) {
      for (let j = i + 1; j < b.length; j++) {
        let dx = b[j].bx - b[i].bx, dy = b[j].by - b[i].by
        let d = Math.hypot(dx, dy)
        const want = need(i, j)
        if (d >= want) continue
        if (d < 0.01) { const a = (i * 2.399 + j) % (Math.PI * 2); dx = Math.cos(a); dy = Math.sin(a); d = 1 }
        const push = (want - d) / 2
        b[i].bx -= (dx / d) * push; b[i].by -= (dy / d) * push
        b[j].bx += (dx / d) * push; b[j].by += (dy / d) * push
      }
    }
    for (let i = 0; i < b.length; i++) {
      b[i].bx += (items[i].x - b[i].bx) * 0.04
      b[i].by += (items[i].y - b[i].by) * 0.04
    }
  }
  return b
}

/**
 * Claims: each region's places as numbered badges at their stops (fanned out
 * where they crowd, with a line back to the spot), a banner in the claimant's
 * faction colours on each one taken, the next open place ringed, and the St
 * Simeon path with how many have taken it.
 * `claims` is [{ region, position, faction }]; `next` maps region → next open position.
 */
export function claimsOverlay({ claims, next, capacity = 1 }) {
  return ({ ctx, X, Y, scale, t }) => {
    const r = Math.max(10, Math.min(16, scale * 0.85))
    const s = Math.max(0.8, Math.min(1.4, scale / 13))
    const places = []
    for (const region of Object.keys(map.regions)) {
      for (let p = 1; p <= 6; p++) if (map.stops[`${region}-${p}`]) places.push({ region, p, stop: map.stops[`${region}-${p}`] })
    }
    if (map.stops['H-7']) places.push({ region: 'H', p: 7, stop: map.stops['H-7'] })
    const at = places.map((pl) => ({ x: X(pl.stop.x), y: Y(pl.stop.z) }))
    const fanned = relax(at, r * 2.35)
    places.forEach((pl, i) => {
      const { bx, by } = fanned[i]
      if (Math.hypot(bx - at[i].x, by - at[i].y) > r * 0.7) {
        ctx.strokeStyle = 'rgba(43,33,24,0.6)'; ctx.lineWidth = 1.2
        ctx.beginPath(); ctx.moveTo(at[i].x, at[i].y); ctx.lineTo(bx, by); ctx.stroke()
        ctx.beginPath(); ctx.arc(at[i].x, at[i].y, 2.6, 0, Math.PI * 2); ctx.fillStyle = INK; ctx.fill()
      }
    })
    places.forEach(({ region, p }, i) => {
      const { bx: cx, by: cy } = fanned[i]
      const here = claims.filter((c) => c.region === region && c.position === p)
      if (p === 7) {
        roundel(ctx, cx, cy, r * 0.95, '#efe2c4', '7', { ring: '#3f6b3a' })
        if (here.length) {
          ctx.beginPath(); ctx.arc(cx + r * 0.9, cy - r * 0.8, r * 0.62, 0, Math.PI * 2); ctx.fillStyle = '#3f6b3a'; ctx.fill()
          ctx.font = `700 ${Math.round(r * 0.75)}px 'Iowan Old Style', Georgia, serif`; ctx.fillStyle = '#f2e8d4'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
          ctx.fillText(String(here.length), cx + r * 0.9, cy - r * 0.8 + 1)
        }
        return
      }
      const full = here.length >= capacity
      if (next[region] === p) {
        ctx.beginPath(); ctx.arc(cx, cy, r + 5, 0, Math.PI * 2)
        ctx.strokeStyle = 'rgba(163,43,37,0.95)'; ctx.lineWidth = 2.5; ctx.setLineDash([4, 3]); ctx.stroke(); ctx.setLineDash([])
      }
      roundel(ctx, cx, cy, r, full ? '#d9c79a' : '#f7eed9', String(p), { textColour: full ? 'rgba(43,33,24,0.5)' : INK })
      here.slice(0, 4).forEach((c, k) => {
        const f = factionOf(c.faction)
        pennant(ctx, cx + r * 0.5 + k * 6 * s, cy - r * 0.45, s, f.field, f.mark, Math.sin(t * 5 + p + k) * 1.2 * s)
      })
      if (here.length > 1) {
        ctx.font = `700 ${Math.round(r * 0.8)}px 'Iowan Old Style', Georgia, serif`; ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'
        ctx.fillText(`×${here.length}`, cx + r + 2, cy + r * 0.7)
      }
    })
  }
}

/**
 * The class's sack: every route from the breach, faint; at each scene a mark
 * sized by how many came there, its ring divided by what they did; smoke over
 * the regions where violence and sacrilege ran highest. No names, ever.
 *
 * `routes` is [[sceneId, …]]; `scenes` maps sceneId → { visits, qualities: {Violence: n…}, prize: n };
 * `smoke` maps region → 0..1.
 */
/**
 * The road refugees took out of the city: from the Great Church along the
 * streets to the Golden Gate, and on past the walls into Thrace (Choniates
 * went out by the Golden Gate and made for Selymbria, Mag. 323–26). Taken from
 * the map file, so a pinned map moves it too; none if the map names no Golden Gate.
 * Returns { pts, gate }: the way as points, and the gate.
 */
export function refugeeRoad(m = map) {
  const gate = m.places?.find((p) => /golden gate/i.test(p.name))
  if (!gate) return null
  const [gx, gz] = gate.glyphAt ?? gate.at
  const church = m.places?.find((p) => /hagia sophia/i.test(p.name))
  const stops = Object.values(m.stops)
  const from = church ? { x: (church.glyphAt ?? church.at)[0], z: (church.glyphAt ?? church.at)[1] }
    : { x: stops.reduce((a, p) => a + p.x, 0) / stops.length, z: stops.reduce((a, p) => a + p.z, 0) / stops.length }
  const g = streetGraph(m.geo)
  const inCity = g ? pathCache(g)(from, { x: gx, z: gz }) : [from, { x: gx, z: gz }]
  // Past the gate, west into Thrace (world x runs east on any map).
  return { pts: [...inCity, { x: gx - 7, z: gz - 0.6 }], gate: { x: gx, z: gz } }
}

/** A point a fraction u along the road (0 the Great Church, 1 well past the gate). */
export const alongRoad = (road, u) => pointAlong(road.pts, u)

/** One small figure, shorter than a house: head, body, legs mid-stride; a bundle on the back for some. */
function person(ctx, x, y, h, stride, bundle) {
  const u = h / 10
  ctx.beginPath(); ctx.arc(x, y - 8.6 * u, 1.5 * u, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.moveTo(x, y - 7 * u); ctx.lineTo(x, y - 3.4 * u)
  ctx.lineTo(x - 2 * u * stride, y); ctx.moveTo(x, y - 3.4 * u); ctx.lineTo(x + 2 * u * stride, y); ctx.stroke()
  if (bundle) ctx.fillRect(x - 2.6 * u, y - 7.4 * u, 2.2 * u, 2.6 * u)
}

export function revealOverlay({ routes, scenes, smoke, refugees = 0, show = { routes: true, marks: true, smoke: true, refugees: true } }) {
  const road = refugees ? refugeeRoad() : null
  // Each group on the road (a family, a household) has its place in the column, its pace and its size,
  // fixed, so the column reads as people walking, not a conveyor.
  const groups = Array.from({ length: refugees }, (_, i) => ({
    u: (i + 0.5) / refugees,
    pace: 0.004 + (Math.sin(i * 3.7) + 1) * 0.0015,
    side: Math.sin(i * 9.1) * 0.18,
    people: Array.from({ length: 2 + (i % 3) }, (_, j) => ({ back: j * 0.32 + Math.abs(Math.sin(i * 5 + j)) * 0.12, off: Math.sin(i * 7 + j * 3.3) * 0.16, child: j > 0 && (i + j) % 4 === 0, bundle: (i + j) % 3 === 0 })),
  }))
  // Each route along the streets, with a small fixed jitter, so thirty routes down the same street read as a crowd, not one line.
  const way = pathCache(streetGraph(map.geo))
  const routeWays = routes.map((ids) => {
    const pts = [map.start, ...ids.map((id) => map.stops[id]).filter(Boolean)]
    return pts.slice(1).flatMap((p, i) => way(pts[i], p).slice(i ? 1 : 0))
  })
  const jitter = routes.map((_, i) => [Math.sin(i * 12.9898) * 0.16, Math.cos(i * 78.233) * 0.16])
  return ({ ctx, X, Y, scale, t }) => {
    if (show.refugees !== false && road) {
      // The road out, faint, then the people on it: small figures in households, each shorter than a house.
      ctx.setLineDash([Math.max(3, scale * 0.4), Math.max(3, scale * 0.5)]); ctx.strokeStyle = 'rgba(90,74,55,0.5)'; ctx.lineWidth = Math.max(1.2, scale * 0.1)
      ctx.lineJoin = 'round'
      ctx.beginPath(); road.pts.forEach((p, i) => (i ? ctx.lineTo(X(p.x), Y(p.z)) : ctx.moveTo(X(p.x), Y(p.z)))); ctx.stroke()
      ctx.setLineDash([]); ctx.lineJoin = 'miter'
      const { person: h } = figureSize(scale)
      const total = road.pts.reduce((a, p, i) => (i ? a + Math.hypot(p.x - road.pts[i - 1].x, p.z - road.pts[i - 1].z) : 0), 0) || 1
      ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(0.8, h * 0.14)
      for (const g of groups) {
        const u0 = (g.u + t * g.pace) % 1
        ctx.globalAlpha = u0 > 0.94 ? (1 - u0) / 0.06 : u0 < 0.04 ? u0 / 0.04 : 1
        for (const [j, pp] of g.people.entries()) {
          const u = Math.max(0, u0 - pp.back / total)
          const p = alongRoad(road, u), q = alongRoad(road, Math.min(1, u + 0.004))
          const nx = -(q.z - p.z), nz = q.x - p.x, nl = Math.hypot(nx, nz) || 1
          const side = g.side + pp.off
          const stride = Math.sin(t * 7 + j * 1.7 + g.u * 40)
          person(ctx, X(p.x + (nx / nl) * side), Y(p.z + (nz / nl) * side), pp.child ? h * 0.65 : h, stride, pp.bundle && !pp.child)
        }
        ctx.globalAlpha = 1
      }
    }
    if (show.smoke) {
      for (const [region, k] of Object.entries(smoke)) {
        if (k <= 0.05) continue
        const reg = map.regions[region]
        const plumes = 1 + Math.round(k * 4)
        for (let i = 0; i < plumes; i++) {
          const bx = reg.centre[0] + (i - (plumes - 1) / 2) * reg.shape[0] * 0.35
          const bz = reg.centre[1] + Math.sin(i * 2.1) * reg.shape[1] * 0.3
          for (let j = 0; j < 6; j++) {
            const rise = ((t * 0.35 + j / 6 + i * 0.13) % 1)
            const px = X(bx + Math.sin(rise * 4 + i) * 0.6), py = Y(bz - rise * 5)
            ctx.beginPath(); ctx.arc(px, py, scale * (0.5 + rise * 1.4), 0, Math.PI * 2)
            ctx.fillStyle = `rgba(60,54,50,${(0.28 + k * 0.25) * (1 - rise)})`; ctx.fill()
          }
        }
      }
    }
    if (show.routes) {
      ctx.lineWidth = Math.max(1.2, scale * 0.12); ctx.strokeStyle = 'rgba(163,43,37,0.28)'
      ctx.lineJoin = 'round'
      routeWays.forEach((pts, i) => {
        const [jx, jz] = jitter[i]
        ctx.beginPath(); pts.forEach((p, k) => (k ? ctx.lineTo(X(p.x + jx), Y(p.z + jz)) : ctx.moveTo(X(p.x + jx), Y(p.z + jz))))
        ctx.stroke()
      })
      ctx.lineJoin = 'miter'
    }
    if (show.marks) {
      const most = Math.max(1, ...Object.values(scenes).map((s) => s.visits))
      const marks = Object.entries(scenes).filter(([id, s]) => map.stops[id] && s.visits).map(([id, s]) => {
        const p = map.stops[id]
        return { id, s, x: X(p.x), y: Y(p.z), r: Math.max(6, Math.min(scale * 1.6, 6 + Math.sqrt(s.visits / most) * scale * 1.1)) }
      })
      // Marks that would sit on each other fan out, with a line back to their spot.
      const fanned = relax(marks, 0)
      marks.forEach((m, i) => {
        if (Math.hypot(fanned[i].bx - m.x, fanned[i].by - m.y) < m.r * 0.6) return
        ctx.strokeStyle = 'rgba(43,33,24,0.55)'; ctx.lineWidth = 1
        ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(fanned[i].bx, fanned[i].by); ctx.stroke()
      })
      for (const [i, { s, r }] of marks.entries()) {
        const cx = fanned[i].bx, cy = fanned[i].by
        const q = Object.entries(s.qualities ?? {}).filter(([, n]) => n > 0)
        const total = q.reduce((a, [, n]) => a + n, 0)
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = 'rgba(247,238,217,0.92)'; ctx.fill()
        if (total) {
          let a = -Math.PI / 2
          for (const [quality, n] of q) {
            const da = (n / total) * Math.PI * 2
            ctx.beginPath(); ctx.arc(cx, cy, r, a, a + da); ctx.lineWidth = Math.max(4, r * 0.45); ctx.strokeStyle = QUALITY_COLOURS[quality]; ctx.stroke()
            a += da
          }
        } else {
          ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke()
        }
        if (s.prize) {
          ctx.beginPath(); ctx.arc(cx, cy, r * 0.42, 0, Math.PI * 2); ctx.fillStyle = '#c9a227'; ctx.fill()
          ctx.lineWidth = 1; ctx.strokeStyle = INK; ctx.stroke()
        }
        ctx.font = `700 ${Math.round(Math.max(10, r * 0.75))}px 'Iowan Old Style', Georgia, serif`
        ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        if (!s.prize) ctx.fillText(String(s.visits), cx, cy + 1)
      }
    }
  }
}
