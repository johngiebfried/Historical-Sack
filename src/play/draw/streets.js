/**
 * The city's streets as a graph, and the way along them from one place to
 * another. Pure functions over the map file's `geo.streets`, so the student's
 * banner, the console's routes and the refugees on the road all walk the same
 * streets, and a pinned map's streets move them all.
 *
 * Coordinates are world units, x east and z south.
 */

/** Build the graph once per map: nodes by id, edges with their lengths, and each node's edges. */
export function streetGraph(geo) {
  const s = geo?.streets
  if (!s?.nodes || !s?.ways) return null
  const nodes = new Map(Object.entries(s.nodes).map(([id, [x, z]]) => [id, { id, x, z }]))
  const edges = []
  for (const w of s.ways) {
    for (let i = 1; i < w.through.length; i++) {
      const a = nodes.get(w.through[i - 1]), b = nodes.get(w.through[i])
      if (!a || !b) continue
      edges.push({ a: a.id, b: b.id, kind: w.kind ?? 'street', len: Math.hypot(b.x - a.x, b.z - a.z) })
    }
  }
  const adj = new Map([...nodes.keys()].map((id) => [id, []]))
  edges.forEach((e, i) => { adj.get(e.a).push(i); adj.get(e.b).push(i) })
  return { nodes, edges, adj }
}

/** The nearest point on any street: the edge, how far along it (0..1), the point, and the distance. */
export function nearestOnStreets(g, x, z) {
  let best = null
  g.edges.forEach((e, i) => {
    const a = g.nodes.get(e.a), b = g.nodes.get(e.b)
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2))
    const px = a.x + dx * t, pz = a.z + dz * t
    const d = Math.hypot(x - px, z - pz)
    if (!best || d < best.d) best = { e: i, t, x: px, z: pz, d }
  })
  return best
}

/** Distance from a point to the nearest street. */
export const distToStreets = (g, x, z) => nearestOnStreets(g, x, z).d

/**
 * The way from one point to another along the streets: off the first point to
 * its nearest street, along the shortest run of streets, and in to the second.
 * Two points close together inside one building (the Great Church, the palace)
 * are walked between directly. Returns [{ x, z }, …], first and last the points themselves.
 */
export function streetPath(g, from, to) {
  const direct = [{ x: from.x, z: from.z }, { x: to.x, z: to.z }]
  const straight = Math.hypot(to.x - from.x, to.z - from.z)
  if (!g || straight < 1e-9) return direct
  const A = nearestOnStreets(g, from.x, from.z), B = nearestOnStreets(g, to.x, to.z)
  // Dijkstra from A's point on its edge to B's point on its edge.
  const ea = g.edges[A.e], eb = g.edges[B.e]
  const dist = new Map(), prev = new Map(), done = new Set()
  const start = [[ea.a, ea.len * A.t], [ea.b, ea.len * (1 - A.t)]]
  for (const [id, d] of start) if (!dist.has(id) || d < dist.get(id)) { dist.set(id, d); prev.set(id, 'A') }
  for (;;) {
    let u = null, du = Infinity
    for (const [id, d] of dist) if (!done.has(id) && d < du) { u = id; du = d }
    if (u === null) break
    done.add(u)
    for (const ei of g.adj.get(u)) {
      const e = g.edges[ei], v = e.a === u ? e.b : e.a, dv = du + e.len
      if (!dist.has(v) || dv < dist.get(v)) { dist.set(v, dv); prev.set(v, u) }
    }
  }
  // The end: in from either end of B's edge, or straight along a shared edge.
  let best = { d: Infinity, via: null }
  for (const [id, frac] of [[eb.a, B.t], [eb.b, 1 - B.t]]) {
    const d = (dist.get(id) ?? Infinity) + eb.len * frac
    if (d < best.d) best = { d, via: id }
  }
  if (A.e === B.e) {
    const d = ea.len * Math.abs(A.t - B.t)
    if (d <= best.d) best = { d, via: null }
  }
  const walked = A.d + best.d + B.d
  // Inside one building complex the streets are no shorter a way round.
  if (straight < 2.5 || (straight < 5 && walked > straight * 2.2)) return direct
  const chain = []
  for (let id = best.via; id && id !== 'A'; id = prev.get(id)) chain.unshift(g.nodes.get(id))
  const pts = [{ x: from.x, z: from.z }, { x: A.x, z: A.z }, ...chain.map((n) => ({ x: n.x, z: n.z })), { x: B.x, z: B.z }, { x: to.x, z: to.z }]
  // Drop points that repeat (a place standing on its street).
  return pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) > 1e-6)
}

/** A path's length. */
export const pathLength = (pts) => pts.reduce((a, p, i) => (i ? a + Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) : 0), 0)

/** The point a fraction u (0..1) of the way along a path, by distance walked. */
export function pointAlong(pts, u) {
  if (pts.length < 2) return { ...pts[0] }
  const total = pathLength(pts)
  let left = Math.max(0, Math.min(1, u)) * total
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], l = Math.hypot(b.x - a.x, b.z - a.z)
    if (left <= l || i === pts.length - 1) {
      const k = l ? Math.min(1, left / l) : 1
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }
    }
    left -= l
  }
  return { ...pts[pts.length - 1] }
}

/** A cache of paths between points, for a page that asks for the same legs every frame. */
export function pathCache(g) {
  const memo = new Map()
  return (from, to) => {
    const key = `${from.x},${from.z}>${to.x},${to.z}`
    if (!memo.has(key)) memo.set(key, streetPath(g, from, to))
    return memo.get(key)
  }
}
