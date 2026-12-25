/**
 * The map and the font keep up with the content.
 *
 * - Every scene has a stop on the map, with a label and a drawing it knows.
 * - Every stop stands inside the city walls (the placeholder map only; a
 *   pinned instructor map is checked against its own image instead: the
 *   image is in src/data/, its size and calibration are sound, and every
 *   stop falls on it).
 * - Every character in the content is one the bundled font was cut to draw,
 *   so no name ever falls back to a different face mid-line.
 */
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, core, readJSON, suite } from './lib/env.mjs'
import { inFont } from './lib/font-ranges.mjs'

const t = suite('check-assets')
const data = readJSON('src/data/sack.json')
const map = readJSON('src/data/map.json')
const { KINDS } = await core('../play/draw/vignettes.js')

function inside(poly, x, z) {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]
    const [xj, zj] = poly[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c
  }
  return c
}

for (const q of data.questions) {
  const s = map.stops[q.id]
  t.ok(Boolean(s), `${q.id}: no stop on the map`)
  if (!s) continue
  t.ok(typeof s.label === 'string' && s.label.length > 0, `${q.id}: stop has no label`)
  t.ok(KINDS.includes(s.kind), `${q.id}: no drawing called "${s.kind}"`)
  if (map.placeholder) t.ok(inside(map.geo.peninsula, s.x, s.z), `${q.id}: stop (${s.x}, ${s.z}) is outside the walls`)
}
t.eq(Object.keys(map.stops).sort(), data.questions.map((q) => q.id).sort(), 'map stops and scenes match one for one')
for (const r of Object.keys(data.regions)) t.ok(Boolean(map.regions[r]), `region ${r} has no shape on the map`)

for (const r of Object.keys(data.regions)) {
  const reg = map.regions[r]
  if (!reg) continue
  t.ok(reg.centre?.length === 2 && reg.label?.length === 2 && reg.shape?.length === 3 && [...reg.centre, ...reg.label, ...reg.shape].every(Number.isFinite), `region ${r}: centre, label and shape are numbers`)
  t.ok(reg.shape[0] > 0 && reg.shape[1] > 0, `region ${r}: its shape has a size`)
}
t.ok(Number.isFinite(map.start?.x) && Number.isFinite(map.start?.z), 'the way in (start) has a position')

// A pinned instructor map: its base image is in the repository beside map.json, its calibration is sound, and every stop is on it.
if (map.image) {
  const im = map.image
  t.ok(typeof im.src === 'string' && /^[\w.-]+\.(png|jpe?g|webp)$/i.test(im.src), `base image name "${im.src}" is a plain PNG, JPEG or WebP file name`)
  const file = path.join(ROOT, 'src', 'data', String(im.src))
  t.ok(fs.existsSync(file), `base image ${im.src} is in src/data/`)
  t.ok(Number.isInteger(im.width) && Number.isInteger(im.height) && im.width > 0 && im.height > 0, 'base image size is whole pixels')
  if (fs.existsSync(file) && /\.png$/i.test(im.src)) {
    const b = fs.readFileSync(file)
    t.eq([b.readUInt32BE(16), b.readUInt32BE(20)], [im.width, im.height], 'base image size in map.json matches the PNG')
  }
  const a = im.affine
  t.ok(Array.isArray(a) && a.length === 6 && a.every(Number.isFinite) && Math.abs(a[0] * a[4] - a[1] * a[3]) > 1e-9, 'base image calibration is six numbers and not flat')
  if (Array.isArray(a) && a.length === 6) {
    const det = a[0] * a[4] - a[1] * a[3]
    for (const [id, st] of Object.entries(map.stops)) {
      const px = (a[4] * (st.x - a[2]) - a[1] * (st.z - a[5])) / det
      const py = (a[0] * (st.z - a[5]) - a[3] * (st.x - a[2])) / det
      t.ok(px >= 0 && py >= 0 && px <= im.width && py <= im.height, `${id}: stop is off the base image (pixel ${Math.round(px)}, ${Math.round(py)})`)
    }
  }
}

const seen = new Set()
const walk = (o) => {
  if (typeof o === 'string') for (const ch of o) seen.add(ch)
  else if (o && typeof o === 'object') Object.values(o).forEach(walk)
}
walk(data)
walk(map.stops)
walk(map.places)
const missing = [...seen].filter((ch) => !inFont(ch))
t.eq(missing.map((ch) => `U+${ch.codePointAt(0).toString(16)}`), [], 'characters the bundled font cannot draw')

// The streets: a connected network inside the walls, and every way along it from the breach keeps to the land.
{
  const { streetGraph, streetPath, pathLength, pointAlong, nearestOnStreets } = await core('../play/draw/streets.js')
  const { buildFabric, WIDTH } = await core('../play/draw/fabric.js')
  const { figureSize } = await core('../play/draw/mapPainter.js')
  const st = map.geo?.streets
  t.ok(Boolean(st?.nodes && st?.ways), 'the map has streets')
  if (st?.nodes && st?.ways) {
    for (const w of st.ways) {
      t.ok(w.through.length >= 2, `a street of one point (${w.through.join(', ')})`)
      for (const id of w.through) t.ok(Boolean(st.nodes[id]), `a street runs through "${id}", which is not a point on the map`)
      t.ok(['main', 'street'].includes(w.kind), `a street of unknown kind "${w.kind}"`)
    }
    const inCity = (x, z) => x > map.geo.landWall.x && inside(map.geo.peninsula, x, z)
    if (map.placeholder) for (const [id, [x, z]] of Object.entries(st.nodes)) t.ok(inCity(x, z), `street point ${id} (${x}, ${z}) is outside the walls`)
    const g = streetGraph(map.geo)
    const seen = new Set([g.nodes.keys().next().value]), todo = [...seen]
    while (todo.length) { const u = todo.pop(); for (const ei of g.adj.get(u)) { const e = g.edges[ei], v = e.a === u ? e.b : e.a; if (!seen.has(v)) { seen.add(v); todo.push(v) } } }
    t.eq(seen.size, g.nodes.size, 'every street can be reached from every other')
    for (const [id, s] of [['start', map.start], ...Object.entries(map.stops)]) {
      t.ok(nearestOnStreets(g, s.x, s.z).d < 5, `${id} is more than five units from any street`)
      if (id === 'start') continue
      const way = streetPath(g, map.start, s)
      t.ok(way[0].x === map.start.x && way[0].z === map.start.z && way.at(-1).x === s.x && way.at(-1).z === s.z, `the way to ${id} starts at the breach and ends there`)
      const straight = Math.hypot(s.x - map.start.x, s.z - map.start.z), len = pathLength(way)
      t.ok(len >= straight - 1e-9 && len <= straight * 1.6 + 6, `the way to ${id} is ${len.toFixed(1)} long for ${straight.toFixed(1)} as the crow flies`)
      // On the placeholder plan, no step of the way is out over the water.
      if (map.placeholder) {
        const wet = []
        for (let u = 0; u <= 1; u += 0.01) { const p = pointAlong(way, u); if (!inside(map.geo.peninsula, p.x, p.z)) wet.push(u.toFixed(2)) }
        t.eq(wet, [], `the way from the breach to ${id} keeps to the land`)
      }
    }
    // The router itself, on a small town worked out by hand: a square with one long way round and one short cut.
    const town = { streets: { nodes: { a: [0, 0], b: [10, 0], c: [10, 10], d: [0, 10], e: [5, 5] }, ways: [{ kind: 'street', through: ['a', 'b', 'c', 'd', 'a'] }, { kind: 'street', through: ['a', 'e', 'c'] }] } }
    const tg = streetGraph(town)
    const viaCut = streetPath(tg, { x: 0, z: -1 }, { x: 10, z: 11 })
    t.eq(viaCut.map((p) => [Math.round(p.x * 100) / 100, Math.round(p.z * 100) / 100]), [[0, -1], [0, 0], [5, 5], [10, 10], [10, 11]], 'router: the short cut across the square, not the long way round')
    t.ok(Math.abs(pathLength(viaCut) - (2 + Math.SQRT2 * 10)) < 1e-9, 'router: the short cut is 2 + 10√2 long')
    const along = streetPath(tg, { x: 2, z: -0.5 }, { x: 8, z: -0.5 })
    t.eq(along.map((p) => [p.x, p.z]), [[2, -0.5], [2, 0], [8, 0], [8, -0.5]], 'router: two points on one street walk straight along it')
    t.eq(streetPath(tg, { x: 1, z: 1 }, { x: 2, z: 2 }).length, 2, 'router: two points a step apart are walked between directly')
    const mid = pointAlong([{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 4 }], 0.5)
    t.eq([mid.x, mid.z], [3, 0.5], 'router: halfway along a 3-then-4 path is half a unit up the second leg')

    // The fabric: houses line the streets, none in the water or in a street.
    const fab = buildFabric(map.geo)
    t.ok(fab.houses.length > 1500, `the city has ${fab.houses.length} houses`)
    if (map.placeholder) {
      const wet = fab.houses.filter((h) => !inside(map.geo.peninsula, h.x, h.z) || h.x <= map.geo.landWall.x)
      t.eq(wet.length, 0, 'no house stands outside the walls')
    }
    const segD = (x, z, a, b) => { const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1, k = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)); return Math.hypot(x - a.x - dx * k, z - a.z - dz * k) }
    const inStreet = fab.houses.filter((h) => fab.strokes.some((s) => s.kind !== 'lane' && segD(h.x, h.z, s.a, s.b) < WIDTH[s.kind] / 2))
    t.eq(inStreet.length, 0, 'no house stands in a street')
    // People are drawn shorter than the houses beside them, at every scale a page uses.
    for (const scale of [2, 4.5, 8, 11, 14, 20, 30, 45]) {
      const f = figureSize(scale)
      t.ok(f.person < f.house, `at ${scale}px a unit, a person (${f.person.toFixed(1)}px) is shorter than a house (${f.house.toFixed(1)}px)`)
    }
  }

  // The burnt quarters of 1203–04: about a third of the city, and only the Burned Streets stands in them.
  const burnt = map.geo?.burnt ?? []
  t.ok(burnt.length >= 1, 'the map shows the burnt quarters')
  for (const f of burnt) {
    t.ok(f.pts?.length >= 3 && typeof f.name === 'string', `a burnt quarter without a shape or a name (${f.name})`)
    t.ok(/\(M\)|approximate/i.test(f.note ?? ''), `${f.name}: the note does not say its extent is approximate`)
  }
  if (map.placeholder && burnt.length) {
    let n = 0, b = 0
    for (let x = map.geo.landWall.x; x < 40; x += 0.25) for (let z = -25; z < 30; z += 0.25) {
      if (!inside(map.geo.peninsula, x, z)) continue
      n++
      if (burnt.some((f) => inside(f.pts, x, z))) b++
    }
    t.ok(b / n > 0.28 && b / n < 0.38, `a third of the city burnt before the sack (${Math.round((b / n) * 100)}%)`)
  }
  const inAsh = Object.entries(map.stops).filter(([, s]) => burnt.some((f) => inside(f.pts, s.x, s.z))).map(([id]) => id)
  t.eq(inAsh, ['H-6'], 'the Burned Streets stand in burnt ground, and no other scene does (their texts have standing buildings)')
}

// The student page's data is the full data less what only the instructor sees: no nefas, no notes.
const student = readJSON('src/data/sack-student.json')
const leaks = []
const hunt = (o, path) => {
  if (Array.isArray(o)) o.forEach((v, i) => hunt(v, `${path}[${i}]`))
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) {
    if (['nefas', 'source', 'gm'].includes(k)) leaks.push(`${path}.${k}`)
    hunt(v, `${path}.${k}`)
  }
}
hunt(student, 'student')
t.eq(leaks, [], 'instructor-only fields in the student data')
t.eq(student.questions.map((q) => q.id), data.questions.map((q) => q.id), 'student data has every scene, in order')
for (const [i, q] of student.questions.entries()) {
  const full = data.questions[i]
  t.eq(q.choices.map((c) => [c.key, c.marks, c.fama, c.text]), full.choices.map((c) => [c.key, c.marks, c.fama, c.text]), `${q.id}: student choices match`)
}

t.done()
