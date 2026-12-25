/**
 * The map swap, end to end in a browser: the pin tool calibrates a base image
 * and pins the map, and the exported map.json then drives the real site with
 * no change to any code or content.
 *
 *   npm run build && node scripts/check-pin.mjs
 *
 * Local only (Chromium and Playwright). The base image is made here, with a
 * known geometry (scaled, turned 4 degrees, shifted), so the calibration the
 * tool works out can be checked against the truth.
 * - eight landmarks clicked: the fitted image must put each within a fifth of
 *   a block of where it belongs;
 * - a stop dragged, the way in placed by a click, a region resized; zoom and
 *   pan; the work survives a reload, and the same image keeps its calibration;
 * - the downloaded map.json carries the image, the calibration and every pin;
 * - a copy of the site with that map.json and image passes check-assets and
 *   the quick student-page check, and both the console and the student page
 *   draw the base image.
 */
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { ROOT, readJSON } from './lib/env.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const { imageToWorld, worldToImage } = await import(pathToFileURL(path.join(ROOT, 'src', 'play', 'draw', 'mapPainter.js')).href)
const baseMap = readJSON('src/data/map.json')
const SHOTS = process.env.SHOTS
const QUICK = Boolean(process.env.QUICK) // under the mutation suite: stop at the first failure

let failures = 0, checks = 0
const ok = (cond, msg) => { checks++; if (!cond) { failures++; console.error('  FAIL ' + msg) } }
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`)
const near = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, wanted ${b} ± ${tol}`)

function serve(dir) {
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png' }
  const server = http.createServer((req, res) => {
    const p = path.join(dir, decodeURIComponent(new URL(req.url, 'http://x').pathname))
    if (!p.startsWith(dir) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return }
    res.writeHead(200, { 'content-type': TYPES[path.extname(p)] ?? 'application/octet-stream' })
    fs.createReadStream(p).pipe(res)
  })
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, base: `http://127.0.0.1:${server.address().port}` })))
}

const DIST = path.join(ROOT, 'dist')
if (!fs.existsSync(path.join(DIST, 'pin.html'))) { console.error('check-pin: no dist/pin.html. Run `npm run build` first.'); process.exit(1) }
const { server, base: BASE } = await serve(DIST)
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'sack-pin-'))
const browser = await chromium.launch()

/* The true geometry of the made-up base map: 0.062 world units a pixel, turned 4 degrees, its middle at (-2, 0). */
const W = 1400, H = 1000
const s = 0.062, th = (4 * Math.PI) / 180
const a = s * Math.cos(th), b = -s * Math.sin(th), d = s * Math.sin(th), e = s * Math.cos(th)
const TRUE = [a, b, -2 - (a * W / 2 + b * H / 2), d, e, 0 - (d * W / 2 + e * H / 2)]
const LANDMARKS = baseMap.places.map((p) => ({ name: p.name, x: (p.glyphAt ?? p.at)[0], z: (p.glyphAt ?? p.at)[1] }))
const MINT = [217, 240, 224]

// Draw it: a mint ground (a colour the placeholder never uses), a magenta frame, and a ringed dot on each landmark.
const imagePath = path.join(SCRATCH, 'synthetic-map.png')
{
  const page = await (await browser.newContext()).newPage()
  await page.goto(`${BASE}/index.html`)
  const dots = LANDMARKS.map((l) => worldToImage(TRUE, l.x, l.z))
  ok(dots.every((p) => p.px > 20 && p.py > 20 && p.px < W - 20 && p.py < H - 20), 'every landmark falls on the made-up image')
  const url = await page.evaluate(({ W, H, dots, MINT }) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H
    const x = c.getContext('2d')
    x.fillStyle = `rgb(${MINT.join(',')})`; x.fillRect(0, 0, W, H)
    x.strokeStyle = '#ff00ff'; x.lineWidth = 12; x.strokeRect(6, 6, W - 12, H - 12)
    for (const p of dots) { x.beginPath(); x.arc(p.px, p.py, 10, 0, Math.PI * 2); x.strokeStyle = '#000'; x.lineWidth = 3; x.stroke(); x.beginPath(); x.arc(p.px, p.py, 2, 0, Math.PI * 2); x.fillStyle = '#000'; x.fill() }
    return c.toDataURL('image/png')
  }, { W, H, dots, MINT })
  fs.writeFileSync(imagePath, Buffer.from(url.split(',')[1], 'base64'))
  await page.context().close()
}

const ctx = await browser.newContext({ viewport: { width: 1400, height: 860 }, deviceScaleFactor: 1, acceptDownloads: true })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (err) => errors.push(String(err)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('dialog', (dl) => dl.accept())
await page.goto(`${BASE}/pin.html`)

const canvas = page.locator('.pin-stage canvas')
const state = async () => {
  const box = await canvas.boundingBox()
  const view = JSON.parse(await canvas.getAttribute('data-view'))
  const aff = await canvas.getAttribute('data-affine')
  return { box, view, affine: aff ? JSON.parse(aff) : null }
}
const toScreen = ({ box, view }, x, z) => {
  const k = Math.min(box.width, box.height * 1.35) / view.span
  return { sx: box.x + box.width / 2 + (x - view.cx) * k, sy: box.y + box.height / 2 + (z - view.cz) * k }
}
const toWorldAt = ({ box, view }, sx, sy) => {
  const k = Math.min(box.width, box.height * 1.35) / view.span
  return { x: view.cx + (sx - box.x - box.width / 2) / k, z: view.cz + (sy - box.y - box.height / 2) / k }
}

// 1. The image.
await page.locator('input[aria-label="Base image"]').setInputFiles(imagePath)
await page.getByText('Opened synthetic-map.png, 1400 × 1000.').waitFor()
ok((await state()).affine, 'the image gets a first-guess calibration')

// 2. Calibrate: click each landmark where the image really has it (zoomed out a little, so none sits at the edge).
await page.getByRole('button', { name: 'Zoom out' }).click()
for (const l of LANDMARKS) {
  await page.getByRole('button', { name: l.name, exact: true }).click()
  const st = await state()
  const truePx = worldToImage(TRUE, l.x, l.z)
  const w = imageToWorld(st.affine, truePx.px, truePx.py) // where the image's dot is drawn now
  const { sx, sy } = toScreen(st, w.x, w.z)
  await page.mouse.click(sx, sy)
}
const fitted = (await state()).affine
const misses = LANDMARKS.map((l) => { const p = worldToImage(TRUE, l.x, l.z); const w = imageToWorld(fitted, p.px, p.py); return Math.hypot(w.x - l.x, w.z - l.z) })
ok(Math.max(...misses) < 0.2, `calibration puts every landmark within 0.2 of its place (worst ${Math.max(...misses).toFixed(3)})`)
for (let i = 0; i < 6; i++) near(fitted[i], TRUE[i], [0, 1, 3, 4].includes(i) ? 0.0008 : 0.15, `calibration term ${'abcdef'[i]}`)
const fitText = await page.getByTestId('fit').innerText()
ok(fitText.includes(`Fitted to ${LANDMARKS.length} landmarks`), `the fit is reported (${fitText})`)
if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'pin-calibrated.png') })

// 3. Pin. First, the image is drawn where its calibration says: sample the magenta frame along all four edges, at the screen spots the true geometry gives.
await page.getByRole('button', { name: '3. Pin' }).click()
{
  const st0 = await state()
  const edge = []
  for (const f of [0.2, 0.4, 0.6, 0.8]) edge.push([f * W, 6], [f * W, H - 6], [6, f * H], [W - 6, f * H])
  const spots = edge.map(([px, py]) => { const w = imageToWorld(TRUE, px, py); const p = toScreen(st0, w.x, w.z); return [p.sx - st0.box.x, p.sy - st0.box.y] })
  const magenta = await canvas.evaluate((c, spots) => {
    const x = c.getContext('2d')
    const k = c.width / c.getBoundingClientRect().width
    return spots.filter(([sx, sy]) => { const [r, g, b] = x.getImageData(Math.round(sx * k), Math.round(sy * k), 1, 1).data; return r > 190 && g < 110 && b > 190 }).length
  }, spots)
  ok(magenta >= spots.length - 2, `the base image is drawn where its calibration puts it (${magenta} of ${spots.length} frame samples magenta)`)
}
if (QUICK && failures) { console.error(`check-pin: ${failures} failed, ${checks - failures} passed`); process.exit(1) }

// Drag a stop, click the way in into place, resize a region.
await page.locator('.pin-list summary', { hasText: 'The Great Palace' }).click()
await page.getByRole('button', { name: /^G-2 · / }).click()
let st = await state()
const g2 = baseMap.stops['G-2']
const from = toScreen(st, g2.x, g2.z)
const to = { sx: from.sx + 60, sy: from.sy + 35 }
await page.mouse.move(from.sx, from.sy)
await page.mouse.down()
await page.mouse.move(from.sx + 20, from.sy + 10, { steps: 3 })
await page.mouse.move(to.sx, to.sy, { steps: 5 })
await page.mouse.up()
const g2want = toWorldAt(st, to.sx, to.sy)
ok(await page.locator('.phone canvas').isVisible(), 'a phone preview for the chosen stop')

await page.locator('.pin-list summary', { hasText: 'The way in' }).click()
await page.getByRole('button', { name: baseMap.start.label, exact: true }).click()
st = await state()
const spot = { sx: st.box.x + st.box.width * 0.3, sy: st.box.y + st.box.height * 0.8 }
await page.mouse.click(spot.sx, spot.sy)
const startWant = toWorldAt(st, spot.sx, spot.sy)

await page.locator('.pin-list summary', { hasText: 'Regions' }).click()
await page.getByRole('button', { name: 'Hagia Sophia: its area', exact: true }).click()
await page.getByLabel('Region width').fill('4.5')

// A street point dragged onto the map's own street, and a corner of a burnt quarter clicked into place.
await page.locator('.pin-list summary', { hasText: 'Streets' }).click()
await page.getByRole('button', { name: 'Xerolophos', exact: true }).click()
st = await state()
const xero = baseMap.geo.streets.nodes.xerolophos
const xFrom = toScreen(st, xero[0], xero[1]), xTo = { sx: xFrom.sx + 18, sy: xFrom.sy - 12 }
await page.mouse.move(xFrom.sx, xFrom.sy); await page.mouse.down()
await page.mouse.move(xFrom.sx + 6, xFrom.sy - 4, { steps: 2 }); await page.mouse.move(xTo.sx, xTo.sy, { steps: 4 }); await page.mouse.up()
const xeroWant = toWorldAt(st, xTo.sx, xTo.sy)
await page.locator('.pin-list summary', { hasText: 'Burnt quarters' }).click()
await page.getByRole('button', { name: 'Burnt July 1203: corner 1', exact: true }).click()
const corner = baseMap.geo.burnt[0].pts[0], cFrom = toScreen(st, corner[0], corner[1])
const cSpot = { sx: cFrom.sx - 14, sy: cFrom.sy - 10 }
await page.mouse.click(cSpot.sx, cSpot.sy)
const cornerWant = toWorldAt(st, cSpot.sx, cSpot.sy)

// Zoom and pan.
const span0 = (await state()).view.span
await page.getByRole('button', { name: 'Zoom in' }).click()
ok((await state()).view.span < span0, 'zoom in narrows the view')
st = await state()
await page.mouse.move(st.box.x + 40, st.box.y + 40)
await page.mouse.down(); await page.mouse.move(st.box.x + 140, st.box.y + 90, { steps: 4 }); await page.mouse.up()
ok((await state()).view.cx < st.view.cx, 'dragging empty map pans it')
await page.getByRole('button', { name: 'Whole city' }).click()
if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'pin-pinned.png') })

// The work survives a reload; the same image keeps its calibration.
await page.reload()
ok(await page.getByText('Open synthetic-map.png (1400 × 1000) again to carry on.').isVisible(), 'after a reload the tool asks for the same image')
await page.locator('input[aria-label="Base image"]').setInputFiles(imagePath)
await page.getByText('Opened synthetic-map.png').waitFor()
eq((await state()).affine, fitted, 'the same image keeps its calibration after a reload')

// 4. Download.
const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download map.json' }).click()])
const out = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'))
eq([out.placeholder, out.image.src, out.image.width, out.image.height], [false, 'synthetic-map.png', W, H], 'the map file names the image and its size')
eq(out.image.affine, fitted, 'the map file carries the calibration')
eq(Object.keys(out.stops).sort(), Object.keys(baseMap.stops).sort(), 'every stop is in the map file')
near(out.stops['G-2'].x, g2want.x, 0.05, 'dragged stop G-2: x'); near(out.stops['G-2'].z, g2want.z, 0.05, 'dragged stop G-2: z')
near(out.start.x, startWant.x, 0.05, 'the way in, placed by a click: x'); near(out.start.z, startWant.z, 0.05, 'the way in: z')
eq(out.regions.S.shape[0], 4.5, 'Hagia Sophia region resized')
near(out.geo.streets.nodes.xerolophos[0], xeroWant.x, 0.05, 'dragged street point: x'); near(out.geo.streets.nodes.xerolophos[1], xeroWant.z, 0.05, 'dragged street point: z')
near(out.geo.burnt[0].pts[0][0], cornerWant.x, 0.05, 'burnt corner, placed by a click: x'); near(out.geo.burnt[0].pts[0][1], cornerWant.z, 0.05, 'burnt corner: z')
eq(out.geo.streets.nodes.milion, baseMap.geo.streets.nodes.milion, 'a street point not touched is unchanged')
eq(out.stops['P-1'], baseMap.stops['P-1'], 'a stop not touched is unchanged')
ok(out.places.every((p) => !('glyph' in p) && !('glyphAt' in p)), 'the placeholder buildings are left out')
eq(errors, [], 'pin tool errors')
await ctx.close()

// 5. The swap: a copy of the site with this map and image, and nothing else changed. (Under QUICK, only if all is well so far.)
if (QUICK && failures) { console.error(`check-pin: ${failures} failed, ${checks - failures} passed`); process.exit(1) }
const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'sack-swap-'))
for (const part of ['src', 'scripts', 'content', 'public']) fs.cpSync(path.join(ROOT, part), path.join(copy, part), { recursive: true })
for (const f of ['index.html', 'play.html', 'gm.html', 'pin.html', 'vite.config.js', 'package.json']) fs.copyFileSync(path.join(ROOT, f), path.join(copy, f))
fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(copy, 'node_modules'))
fs.writeFileSync(path.join(copy, 'src', 'data', 'map.json'), JSON.stringify(out, null, 1) + '\n')
fs.copyFileSync(imagePath, path.join(copy, 'src', 'data', 'synthetic-map.png'))
const run = (args, env = {}) => spawnSync(process.execPath, args, { cwd: copy, env: { ...process.env, SACK_ROOT: copy, ...env }, encoding: 'utf8', timeout: 400000 })
const assets = run([path.join(copy, 'scripts', 'check-assets.mjs')])
ok(assets.status === 0, `check-assets passes with the pinned map (${(assets.stderr || assets.stdout).trim().split('\n').slice(0, 3).join(' / ')})`)
const built = run([path.join(copy, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--logLevel', 'error'])
ok(built.status === 0, `the site builds with the pinned map ${built.stderr}`)
if (built.status === 0) {
  const play = run([path.join(copy, 'scripts', 'check-play.mjs')], { QUICK: '1' })
  ok(play.status === 0, `the student page check passes with the pinned map (${(play.stderr || play.stdout).trim().split('\n').filter((l) => /FAIL|passed/.test(l)).slice(0, 3).join(' / ')})`)
  const { server: s2, base: B2 } = await serve(path.join(copy, 'dist'))
  const mintShare = (pg) => pg.locator('canvas').first().evaluate((c, M) => {
    const dd = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let n = 0, all = 0
    for (let i = 0; i < dd.length; i += 4 * 7) { all++; if (Math.abs(dd[i] - M[0]) < 14 && Math.abs(dd[i + 1] - M[1]) < 14 && Math.abs(dd[i + 2] - M[2]) < 14) n++ }
    return n / all
  }, MINT)
  const c2 = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })
  const p2 = await c2.newPage()
  const e2 = []
  p2.on('pageerror', (err) => e2.push(String(err)))
  await p2.goto(`${B2}/gm.html`)
  await p2.getByRole('button', { name: 'Add all 52' }).click()
  await p2.locator('.gm-steps button', { hasText: 'Claiming' }).click()
  await p2.waitForTimeout(600)
  const consoleMint = await mintShare(p2)
  ok(consoleMint > 0.15, `the console draws the base image (${Math.round(consoleMint * 100)}% of the map)`)
  if (SHOTS) await p2.screenshot({ path: path.join(SHOTS, 'swap-console.png') })
  await p2.goto(`${B2}/play.html`)
  await p2.getByLabel('Your join code').fill('12G2-' + (await import(pathToFileURL(path.join(copy, 'src', 'core', 'checkchar.js')).href)).checkChar('12G2'))
  await p2.getByRole('button', { name: 'Go to my place', exact: true }).click()
  await p2.locator('#h-G-Q1').waitFor()
  await p2.waitForTimeout(400)
  const playMint = await mintShare(p2)
  ok(playMint > 0.15, `the student page draws the base image (${Math.round(playMint * 100)}% of the map)`)
  if (SHOTS) await p2.screenshot({ path: path.join(SHOTS, 'swap-play.png') })
  eq(e2, [], 'errors on the swapped site')
  await c2.close()
  s2.close()
}
fs.rmSync(copy, { recursive: true, force: true })

await browser.close()
server.close()
fs.rmSync(SCRATCH, { recursive: true, force: true })
if (failures) {
  console.error(`check-pin: ${failures} failed, ${checks - failures} passed`)
  process.exit(1)
}
console.log(`check-pin: ${checks} checks passed`)
