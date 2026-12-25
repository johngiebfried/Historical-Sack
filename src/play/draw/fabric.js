/**
 * The fabric of the city, worked out once per map: the streets as drawn
 * strokes, lanes off them, the houses that line both, gardens where the city
 * thinned out toward the land walls, and which houses stand in the burnt
 * quarters of 1203–04. All in world units, and the same on every draw.
 *
 * Sizes are in world units. One unit is very roughly a hundred metres on the
 * placeholder plan, so nothing here is to true scale: a house is drawn about
 * half a unit across, and a person a little shorter than a house is high.
 */
import { streetGraph } from './streets.js'

export const WIDTH = { main: 0.55, street: 0.36, lane: 0.16 }
export const HOUSE = 0.62 // a house's length along its street, on average
export const PERSON = 0.34 // a person's height: shorter than the house beside them

function rng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function inside(poly, x, z) {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j]
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c
  }
  return c
}

/**
 * A fast inside-test for one polygon: the crossings of each scanline, worked
 * out once at a fine step. Close enough for scattering houses (to a twentieth of a unit).
 */
function scanTest(poly, step = 0.05) {
  const zs = poly.map((p) => p[1]), z0 = Math.min(...zs), z1 = Math.max(...zs)
  const rows = []
  for (let z = z0; z <= z1 + step; z += step) {
    const xs = []
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, zi] = poly[i], [xj, zj] = poly[j]
      if ((zi > z) !== (zj > z)) xs.push(((xj - xi) * (z - zi)) / (zj - zi) + xi)
    }
    rows.push(xs.sort((a, b) => a - b))
  }
  return (x, z) => {
    const row = rows[Math.round((z - z0) / step)]
    if (!row) return false
    let n = 0
    for (const cx of row) { if (cx < x) n++; else break }
    return n % 2 === 1
  }
}

function segDist(x, z, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2))
  return Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t))
}

/** Which of the map's burnt quarters a point stands in (its index), or -1. */
export function burntAt(geo, x, z) {
  return (geo?.burnt ?? []).findIndex((f) => inside(f.pts, x, z))
}

export function buildFabric(geo) {
  const g = streetGraph(geo)
  const inWalls = scanTest(geo.peninsula)
  const inCity = (x, z) => x > geo.landWall.x + 0.5 && inWalls(x, z)
  const fires = (geo.burnt ?? []).map((f) => scanTest(f.pts))
  const fireAt = (x, z) => fires.findIndex((test) => test(x, z))
  const r = rng(1204)
  const strokes = [] // { kind, a: {x,z}, b: {x,z} }
  if (g) for (const e of g.edges) strokes.push({ kind: e.kind, a: g.nodes.get(e.a), b: g.nodes.get(e.b) })
  const streetsOnly = strokes.slice()

  // Lanes: short ways off each street, on alternate sides, into the blocks behind.
  for (const s of streetsOnly) {
    const dx = s.b.x - s.a.x, dz = s.b.z - s.a.z, len = Math.hypot(dx, dz)
    const ux = dx / len, uz = dz / len
    for (let d = 1.4 + r() * 1.2, side = r() < 0.5 ? 1 : -1; d < len - 1; d += 2.2 + r() * 1.4, side = -side) {
      const ax = s.a.x + ux * d, az = s.a.z + uz * d
      const l = 1.4 + r() * 2.2, bend = (r() - 0.5) * 0.5
      const nx = -uz * side, nz = ux * side
      const bx = ax + (nx + ux * bend) * l, bz = az + (nz + uz * bend) * l
      if (!inCity(bx, bz) || !inCity((ax + bx) / 2, (az + bz) / 2)) continue
      // Stop a lane short of another street rather than crossing it.
      if (streetsOnly.some((o) => o !== s && segDist(bx, bz, o.a, o.b) < 0.9)) continue
      strokes.push({ kind: 'lane', a: { x: ax, z: az }, b: { x: bx, z: bz } })
    }
  }

  // Houses, first along every street and lane, then filling the blocks between.
  const houses = []
  const cell = 0.5, grid = new Map()
  const key = (x, z) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`
  const near = (x, z, min) => {
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell)
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      for (const h of grid.get(`${cx + i},${cz + j}`) ?? []) if (Math.hypot(h.x - x, h.z - z) < min) return true
    }
    return false
  }
  // Strokes by 2-unit cell (each in every cell within reach of it), so a house checks only the strokes near it.
  const SC = 2, strokeCells = new Map()
  const indexStroke = (s) => {
    for (let i = Math.floor((Math.min(s.a.x, s.b.x) - 1.5) / SC); i <= Math.floor((Math.max(s.a.x, s.b.x) + 1.5) / SC); i++) {
      for (let j = Math.floor((Math.min(s.a.z, s.b.z) - 1.5) / SC); j <= Math.floor((Math.max(s.a.z, s.b.z) + 1.5) / SC); j++) {
        const k = `${i},${j}`
        if (!strokeCells.has(k)) strokeCells.set(k, [])
        strokeCells.get(k).push(s)
      }
    }
  }
  strokes.forEach(indexStroke)
  const strokesNear = (x, z) => strokeCells.get(`${Math.floor(x / SC)},${Math.floor(z / SC)}`) ?? []
  const clearOfStreets = (x, z, pad) => strokesNear(x, z).every((s) => segDist(x, z, s.a, s.b) > WIDTH[s.kind] / 2 + pad)
  const place = (x, z, a, w, d, min) => {
    if (!inCity(x, z) || near(x, z, min) || !clearOfStreets(x, z, d * 0.45) || !inside(geo.peninsula, x, z)) return false
    const h = { x, z, a, w, d, k: r(), fire: fireAt(x, z) }
    houses.push(h)
    const kk = key(x, z)
    if (!grid.has(kk)) grid.set(kk, [])
    grid.get(kk).push(h)
    return true
  }
  for (const s of strokes) {
    const dx = s.b.x - s.a.x, dz = s.b.z - s.a.z, len = Math.hypot(dx, dz)
    const ux = dx / len, uz = dz / len, a = Math.atan2(dz, dx)
    const half = WIDTH[s.kind] / 2
    for (const side of [1, -1]) {
      for (let t = 0.3 + r() * 0.3; t < len - 0.3; t += HOUSE * (1.05 + r() * 0.35)) {
        const w = HOUSE * (0.8 + r() * 0.45), d = HOUSE * (0.62 + r() * 0.3)
        const off = half + d / 2 + 0.06
        place(s.a.x + ux * t - uz * off * side, s.a.z + uz * t + ux * off * side, a, w, d, HOUSE * 0.86)
      }
    }
  }
  // The blocks behind: denser in the old city to the east, thinning to gardens toward the land walls.
  const gardens = []
  for (let i = 0; i < 26000; i++) {
    const x = geo.landWall.x + r() * 68, z = -23 + r() * 50
    if (!inCity(x, z)) continue
    const west = Math.max(0, Math.min(1, (x - geo.landWall.x) / 26)) // 0 at the land walls, 1 well inside
    if (r() > 0.25 + 0.75 * west) {
      if (r() < 0.05 && clearOfStreets(x, z, 0.3)) gardens.push({ x, z, k: r() })
      continue
    }
    // Lie square to the nearest street, as blocks do.
    let best = null
    for (const s of strokesNear(x, z)) { const d = segDist(x, z, s.a, s.b); if (!best || d < best.d) best = { d, s } }
    const a = best ? Math.atan2(best.s.b.z - best.s.a.z, best.s.b.x - best.s.a.x) : 0
    place(x, z, a + (r() - 0.5) * 0.12, HOUSE * (0.75 + r() * 0.5), HOUSE * (0.6 + r() * 0.35), HOUSE * 0.92)
  }

  // Where to name each burnt quarter: the middle of its part inside the walls.
  const fireLabels = (geo.burnt ?? []).map((f, fi) => {
    let sx = 0, sz = 0, n = 0
    const xs = f.pts.map((p) => p[0]), zs = f.pts.map((p) => p[1])
    for (let x = Math.min(...xs); x < Math.max(...xs); x += 0.4) for (let z = Math.min(...zs); z < Math.max(...zs); z += 0.4) {
      if (fires[fi](x, z) && inCity(x, z)) { sx += x; sz += z; n++ }
    }
    if (!n) return null
    const [x, z] = f.labelAt ?? [sx / n, sz / n]
    return { x, z, name: f.name, small: n < 400 }
  })

  return { strokes, houses, gardens, fireLabels, graph: g }
}
