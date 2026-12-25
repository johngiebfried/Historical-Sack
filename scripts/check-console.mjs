/**
 * Runs a whole class through the instructor's console in a real browser and
 * checks every number it shows against arithmetic done here, from the data,
 * without the console's own code.
 *
 *   npm run build && node scripts/check-console.mjs
 *
 * Local only (Chromium and Playwright), like check-play. Serves dist/ itself.
 *
 * The class of 30: 29 characters and one played twice; three got into the city
 * and two reached the walls, one was shipwrecked; fama typed in for several.
 * - the sack order on screen against the IM's rule worked out here; an order
 *   pasted from the siege, with a name that fits two students and one that
 *   fits nobody; moving a student by hand and going back;
 * - claiming by key, button and a click on the map; a refusal, St Simeon twice,
 *   an undo; each join code and place against the claiming rule worked out
 *   here; a full region refusing more;
 * - two students play their join codes on the student page for real; the rest
 *   are played here from the data; codes pasted in batches with names, a
 *   typo, a join code, a duplicate and two missing at first;
 * - the reveal: the four bands, the silver, deeds without names and without
 *   nefas, the city drawn;
 * - the endgame: nefas per ten students, Venice, every student's row, the
 *   copied text and the CSV;
 * - saving to a file, starting a new class, opening the file, and a reload;
 * - the print set; then a class of 52 claimed to overflow, and the
 *   once-per-thirty rule.
 * No console errors anywhere. QUICK=1 skips the class of 52 and tells only two deeds, for the mutation run.
 */
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { ROOT, core, readJSON } from './lib/env.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const { encodeJoin, encodeResult } = await core('index.js')
const { toWorld, regionAt } = await import(pathToFileURL(path.join(ROOT, 'src', 'play', 'draw', 'mapPainter.js')).href)

const data = readJSON('src/data/sack.json')
const roster = readJSON('src/data/roster.json')
const map = readJSON('src/data/map.json')
const SHOTS = process.env.SHOTS
const QUICK = Boolean(process.env.QUICK)
const REGIONS = Object.keys(data.regions)
const regionName = (r) => data.regions[r].name
const Q = new Map(data.questions.map((q) => [q.id, q]))

/* Static server for dist/. */
const DIST = path.join(ROOT, 'dist')
if (!fs.existsSync(path.join(DIST, 'gm.html'))) {
  console.error('check-console: no dist/gm.html. Run `npm run build` first.')
  process.exit(1)
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json', '.svg': 'image/svg+xml' }
const server = http.createServer((req, res) => {
  const p = path.join(DIST, decodeURIComponent(new URL(req.url, 'http://x').pathname))
  if (!p.startsWith(DIST) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return }
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] ?? 'application/octet-stream' })
  fs.createReadStream(p).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`

let failures = 0, checks = 0
const ok = (cond, msg) => { checks++; if (!cond) { failures++; console.error('  FAIL ' + msg) } }
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`)

let seed = 2041
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
const any = (xs) => xs[Math.floor(rand() * xs.length)]
const shuffle = (xs) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
const pad = (n) => String(n).padStart(2, '0')

const browser = await chromium.launch()
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'sack-console-'))

async function shot(page, name) {
  if (!SHOTS) return
  fs.mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: path.join(SHOTS, name + '.png') })
}
const tab = (page, name) => page.locator('.gm-steps button', { hasText: name }).click()

/* ------------------------------------------------ the rules, worked out here */

/** The scenes a place meets: the region's order with U as the place's own scene. */
const sceneSeq = (region, position) => data.regions[region].order.map((s) => (s === 'U' ? `${region}-${position}` : `${region}-${s}`))

/** One student's sack, from the data: marks floor at nothing collected, nefas summed, coded qualities on shared scenes. */
function play(region, position, picks) {
  const seq = sceneSeq(region, position)
  let marks = 0, fama = 0, nefas = 0
  const qualities = []
  const prizes = []
  const held = []
  seq.forEach((id, i) => {
    const q = Q.get(id)
    const c = q.choices.find((x) => x.key === picks[i])
    marks += c.marks; fama += c.fama; nefas += c.nefas ?? 0
    if (q.shared && c.quality) qualities.push(c.quality)
    if (c.item) prizes.push(c.item)
    if (c.item) held.push({ item: c.item, tags: c.tags })
  })
  return { seq, marks, fama, nefas, collected: Math.max(0, marks), qualities, prizes, held }
}

/** The IM's sack order for the class as set up here. */
function expectedOrder(students) {
  const byRank = (a, b) => a.rank - b.rank
  const byFama = (a, b) => b.fama - a.fama || a.characterId - b.characterId || (a.second ? 1 : 0) - (b.second ? 1 : 0)
  const tier = (t) => students.filter((s) => s.tier === t)
  return [...tier('inside').sort(byRank), ...tier('walls').sort(byRank), ...tier('fama').sort(byFama), ...tier('shipwrecked').sort(byFama)]
}

/** Claiming: the lowest open place; once all thirty are taken (or each taken `cap` times), place 6 of any region again. */
function claimer(cap = 1) {
  const counts = Object.fromEntries(REGIONS.map((r) => [r, [0, 0, 0, 0, 0, 0]]))
  const full = () => REGIONS.every((r) => counts[r].every((n) => n >= cap))
  const next = (r) => { const i = counts[r].findIndex((n) => n < cap); return i >= 0 ? i + 1 : full() ? 6 : null }
  return { next, full, take(r) { const p = next(r); counts[r][p - 1]++; return p } }
}

/** IM bands: [0,15) scarce, [15,30) occasional, [30,45) common, [45,60) widespread, [60,75] overwhelming, above 75 legendary. */
const bandOf = (pct) => (pct > 75 ? 'legendary' : ['scarce', 'occasional', 'common', 'widespread', 'overwhelming'][Math.min(4, Math.floor(pct / 15))])

/* --------------------------------------------------------- the class of 30 */

const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1, acceptDownloads: true })
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
const page = await ctx.newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(String(e)))
page.on('dialog', (d) => d.accept())
await page.goto(`${BASE}/gm.html`)

const chosen = shuffle(roster).slice(0, 29)
const doubled = chosen[3]
const students = chosen.map((c) => ({ characterId: c.id, name: c.name, fama: c.fama ?? 0, tier: 'fama', rank: null, second: false }))
students.push({ characterId: doubled.id, name: `${doubled.name} (2)`, fama: doubled.fama ?? 0, tier: 'fama', rank: null, second: true })
const byName = (n) => students.find((s) => s.name === n)

// Step 1: the class, through the page.
await page.getByLabel('Class name').fill('HIST 210 check')
for (const c of chosen) await page.getByLabel(`${c.name} in the sack`, { exact: true }).check()
await page.getByRole('button', { name: `Another player as ${doubled.name}`, exact: true }).click()
eq(await page.locator('.gm-count .tally').innerText(), '30', 'class count after ticking 29 and doubling one')

// Fama typed in for some, two of them tied, so the tie goes by roster number.
const famaSet = students.slice(5, 13)
famaSet.forEach((s, i) => { s.fama = i < 2 ? 7 : Math.floor(rand() * 12) - 2 })
for (const s of famaSet) await page.getByLabel(`Fama of ${s.name}`, { exact: true }).fill(String(s.fama))
// Fama for two more pasted as from a spreadsheet, with a stranger in the list.
students[20].fama = 9; students[21].fama = -1
ok(await page.locator('.paste-class').evaluate((d) => d.open), 'the paste panel stays open once the class has students')
await page.locator('#paste-class').fill([`${students[20].name}\t9`, `${students[21].name}, -1`, 'Nobody Atall of Nowhere\t4'].join('\n'))
await page.getByRole('button', { name: 'Read the list' }).click()
eq((await page.locator('.paste-class [role=status]').innerText()).replace(/\s+/g, ' ').trim(), '2 read: 0 added, 2 updated.', 'pasted class list: two updated')
ok((await page.locator('.paste-class .warn').innerText()).includes('Nobody Atall of Nowhere'), 'pasted class list: the stranger is reported')
eq(await page.locator('#paste-class').inputValue(), 'Nobody Atall of Nowhere\t4', 'pasted class list: the unread line stays in the box')
eq([await page.getByLabel(`Fama of ${students[20].name}`, { exact: true }).inputValue(), await page.getByLabel(`Fama of ${students[21].name}`, { exact: true }).inputValue()], ['9', '-1'], 'pasted fama in the table')
// Three entered the city (entered 3rd, 1st, 2nd), two reached the walls, one shipwrecked with high fama.
const setTier = async (s, tier, rank) => {
  s.tier = tier; s.rank = rank
  await page.getByLabel(`How far ${s.name} got in the siege`, { exact: true }).selectOption(tier)
  if (rank != null) await page.getByLabel(tier === 'inside' ? `Order in which ${s.name} entered` : `Rank on the walls for ${s.name}`, { exact: true }).fill(String(rank))
}
await setTier(students[14], 'inside', 3)
await setTier(students[15], 'inside', 1)
await setTier(students[16], 'inside', 2)
await setTier(students[17], 'walls', 2)
await setTier(students[18], 'walls', 1)
students[19].fama = 15
await page.getByLabel(`Fama of ${students[19].name}`, { exact: true }).fill('15')
await setTier(students[19], 'shipwrecked', null)
await shot(page, 'console-class')

// Step 2: the order on screen against the IM's rule.
await tab(page, 'Sack order')
const want = expectedOrder(students).map((s) => s.name)
const shownOrder = () => page.locator('.order-name').allInnerTexts()
eq(await shownOrder(), want, 'sack order on screen')
ok((await page.locator('.order-tier').allInnerTexts()).length === 4, 'four tier headings')

// Moving by hand, then back.
await page.getByRole('button', { name: `Move ${want[6]} up`, exact: true }).click()
const moved = [...want]; [moved[5], moved[6]] = [moved[6], moved[5]]
eq(await shownOrder(), moved, 'order after moving one up')
await page.getByRole('button', { name: 'Back to the IM order' }).click()
eq(await shownOrder(), want, 'order back to the IM rule')

// Pasted from the siege: a full name, a character number with numbering, a part-name shared by two, and a stranger.
const twoBaldwins = roster.filter((c) => /Baldwin/.test(c.name))
const pasteLines = [`1. ${want[20]}`, `2. ${byName(want[25]).second ? byName(want[25]).name : pad(byName(want[25]).characterId)}`, 'Nobody Atall of Nowhere']
let ambiguousExpected = false
if (twoBaldwins.every((b) => chosen.some((c) => c.id === b.id))) { pasteLines.push('Baldwin'); ambiguousExpected = true }
await page.locator('#paste-order').fill(pasteLines.join('\n'))
await page.getByRole('button', { name: 'Read it' }).click()
const report = await page.locator('.parse-report').innerText()
ok(/^2 matched/.test(report), `pasted order: two matched ("${report.split('\n')[0]}")`)
ok(report.includes('Nobody Atall of Nowhere'), 'pasted order: the stranger is reported')
if (ambiguousExpected) ok(/more than one student: Baldwin/.test(report), 'pasted order: a name that fits two students is reported')
await page.getByRole('button', { name: 'Use this order' }).click()
const pasted = [want[20], want[25], ...want.filter((n) => n !== want[20] && n !== want[25])]
eq(await shownOrder(), pasted, 'order after pasting: the two named first, the rest in IM order')
await page.getByRole('button', { name: 'Back to the IM order' }).click()
eq(await shownOrder(), want, 'order back to the IM rule after pasting')
await shot(page, 'console-order')

// Step 3: claiming.
await tab(page, 'Claiming')
await page.locator('.gm-map canvas').waitFor()
const C = claimer()
const assignments = [] // { name, student, region, position, joinCode }
const refused = []
const keyOf = { P: 'p', B: 'b', G: 'g', S: 'S', H: 'h' }

async function checkCard(name, region, position) {
  const code = encodeJoin({ characterId: byName(name).characterId, region, position })
  eq((await page.locator('.joincard-code').innerText()).trim(), code, `join code for ${name}`)
  const place = (await page.locator('.joincard-place').innerText()).trim()
  eq(place, `${regionName(region)}, ${position === 7 ? 'the St Simeon path' : `place ${position}`}`, `place shown for ${name}`)
  ok((await page.locator('.joincard .rubric').innerText()).trim() === name, `join card names ${name}`)
  return code
}

/** A point on the canvas inside the region, found with the painter's own projection. */
async function pointIn(region) {
  const box = await page.locator('.gm-map canvas').boundingBox()
  const view = { cx: 1.5, cz: 1.5, span: 70 }
  for (let y = 10; y < box.height; y += 7) {
    for (let x = 10; x < box.width; x += 7) {
      const w = toWorld(x, y, { W: box.width, H: box.height, view })
      if (regionAt(map, w.x, w.z) === region) {
        const c = map.regions[region].centre
        if (Math.hypot(w.x - c[0], w.z - c[1]) < 2) return { x: box.x + x, y: box.y + y }
      }
    }
  }
  return null
}

// Petrion is filled first, so its button must then show Full and refuse a key press.
const plan = want.map((name, i) => {
  if (i === 4) return { name, how: 'refuse' }
  if (i === 7) return { name, how: 'simeon-button' }
  if (i === 19) return { name, how: 'simeon-key' }
  if (i < 7 && i !== 4) return { name, how: 'key', region: 'P' }
  return { name, how: any(['key', 'button']), region: null }
})
plan[2].how = 'map'
let undone = false
for (let i = 0; i < plan.length; i++) {
  const step = plan[i]
  eq((await page.locator('.now-name').innerText()).trim().toUpperCase(), step.name.toUpperCase(), `now choosing #${i + 1}`)
  if (step.how === 'refuse') {
    await page.keyboard.press('r')
    refused.push(step.name)
    ok((await page.locator('.joincard-place').innerText()).includes('refuses'), `${step.name}: refusal shown`)
    continue
  }
  if (step.how.startsWith('simeon')) {
    if (step.how === 'simeon-key') await page.keyboard.press('7')
    else await page.locator('.region-button.simeon').click()
    assignments.push({ name: step.name, region: 'H', position: 7, joinCode: await checkCard(step.name, 'H', 7) })
    continue
  }
  // An undo on the twelfth: claim, take it back, claim again.
  if (i === 11 && !undone) {
    const r0 = REGIONS.find((r) => C.next(r) !== null)
    await page.keyboard.press(keyOf[r0].toLowerCase())
    await page.keyboard.press('u')
    undone = true
    ok(await page.locator('.joincard').count() === 0, 'undo clears the join card')
    eq((await page.locator('.now-name').innerText()).trim().toUpperCase(), step.name.toUpperCase(), 'undo gives the same student back')
  }
  const open = REGIONS.filter((r) => C.next(r) !== null)
  const region = step.region && open.includes(step.region) ? step.region : any(open.filter((r) => r !== 'P').length ? open.filter((r) => r !== 'P') : open)
  const expectPos = C.next(region)
  const label = await page.locator('.region-button', { hasText: regionName(region) }).first().innerText()
  ok(label.includes(`place ${expectPos}:`), `${step.name}: ${regionName(region)} button offers place ${expectPos} ("${label.replace(/\s+/g, ' ')}")`)
  if (step.how === 'map') {
    const pt = await pointIn(region)
    ok(pt, `a point inside ${region} on the map`)
    if (pt) await page.mouse.click(pt.x, pt.y)
  } else if (step.how === 'button') await page.locator('.region-button', { hasText: regionName(region) }).first().click()
  else await page.keyboard.press(keyOf[region].toLowerCase())
  const position = C.take(region)
  assignments.push({ name: step.name, region, position, joinCode: await checkCard(step.name, region, position) })
  if (region === 'P' && position === 6) {
    const pb = page.locator('.region-button', { hasText: regionName('P') }).first()
    ok(await pb.isDisabled(), 'Petrion button disabled once full')
    ok((await pb.innerText()).includes('Full'), 'Petrion button says Full')
    const before = await page.locator('.now-name').innerText()
    await page.keyboard.press('p')
    eq(await page.locator('.now-name').innerText(), before, 'P key does nothing once Petrion is full')
  }
  if (i === 12) await shot(page, 'console-claiming')
}
ok((await page.locator('.now .rubric').innerText()).includes('Claiming is done'), 'claiming done')
await page.getByRole('button', { name: 'All join codes' }).click()
eq(await page.locator('.joinboard li').count(), assignments.length + refused.length, 'join board lists everyone who has chosen')
eq((await page.locator('.jb-code').allInnerTexts()).sort(), assignments.map((a) => a.joinCode).sort(), 'join board codes')
await page.getByRole('button', { name: 'The map' }).click()
await shot(page, 'console-claimed')

// Results: two played for real on the student page, the rest from the data here.
const results = new Map()
async function playForReal(a) {
  const sctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  const sp = await sctx.newPage()
  const serr = []
  sp.on('pageerror', (e) => serr.push(String(e)))
  await sp.goto(`${BASE}/play.html`)
  await sp.getByLabel('Your join code').fill(a.joinCode)
  await sp.getByRole('button', { name: 'Go to my place', exact: true }).click()
  const seq = sceneSeq(a.region, a.position)
  const picks = []
  for (let i = 0; i < seq.length; i++) {
    await sp.locator(`#h-${seq[i]}`).waitFor()
    const key = any(Q.get(seq[i]).choices.map((c) => c.key))
    await sp.getByRole('button', { name: new RegExp(`^Choice ${key}:`) }).click()
    picks.push(key)
    await sp.getByRole('button', { name: i === seq.length - 1 ? 'To the collection' : 'Move on', exact: true }).click()
  }
  const t = play(a.region, a.position, picks)
  const silver = Math.floor(t.collected * 0.6)
  await sp.getByLabel('Marks you hand in').fill(String(silver))
  await sp.getByRole('button', { name: 'Seal your confession', exact: true }).click()
  await sp.getByRole('heading', { name: 'Your sack is recorded' }).waitFor()
  const code = (await sp.locator('.code').innerText()).trim()
  eq(serr, [], `student page errors for ${a.name}`)
  await sctx.close()
  return { picks, silver, code }
}
for (const [i, a] of assignments.entries()) {
  let r
  if (i < 2) r = await playForReal(a)
  else {
    // The doubled character's second player takes a prize where the scenes offer one, so the endgame must tell the two players apart.
    const keep = (c) => Boolean(c.item)
    const picks = sceneSeq(a.region, a.position).map((id) => {
      const cs = Q.get(id).choices
      return byName(a.name).second && cs.some(keep) ? cs.find(keep).key : any(cs.map((c) => c.key))
    })
    const t = play(a.region, a.position, picks)
    const silver = any([0, t.collected, Math.floor(rand() * (t.collected + 1))])
    r = { picks, silver, code: encodeResult({ characterId: byName(a.name).characterId, region: a.region, position: a.position, picks }, silver) }
  }
  results.set(a.name, { ...r, ...play(a.region, a.position, r.picks) })
}

// Step 4: the codes, in batches, with the noise a real inbox has.
await page.getByRole('button', { name: 'Collect the codes' }).click()
const codeOf = (a) => results.get(a.name).code
const holdBack = assignments.slice(-2)
const first = assignments.slice(0, -2)
const typo = (code) => { const k = code.lastIndexOf('-'); const c = code[k + 1]; return code.slice(0, k + 1) + (c === 'Z' ? 'Y' : 'Z') }
const batch1 = [
  ...first.slice(0, 10).map((a) => `${a.name}: ${codeOf(a)}`),
  first.slice(10, 16).map(codeOf).join(' '),
  typo(codeOf(first[16])),
  assignments[0].joinCode,
  `${codeOf(first[0])}`,
].join('\n')
await page.locator('#codes-in').fill(batch1)
await page.getByRole('button', { name: 'Add the codes' }).click()
const rows = await page.locator('.intake-report li').evaluateAll((ls) => ls.map((l) => ({ cls: l.className, text: l.innerText })))
eq(rows.filter((r) => r.cls === 'ok').length, 17, 'batch 1: sixteen added and one already in')
eq(rows.filter((r) => r.cls === 'bad').length, 2, 'batch 1: the typo and the join code refused')
ok(rows.some((r) => r.cls === 'bad' && /check letter/.test(r.text)), 'batch 1: the typo fails its check letter')
ok(rows.some((r) => r.cls === 'bad' && /join code/.test(r.text)), 'batch 1: the join code is recognised')
ok(rows.some((r) => /Already in/.test(r.text)), 'batch 1: the duplicate is noticed')
const left = (await page.locator('#codes-in').inputValue()).split('\n')
eq(left.length, 2, 'refused codes stay in the box to fix')
await page.locator('#codes-in').fill([codeOf(first[16]), ...first.slice(17).map(codeOf)].join('\n'))
await page.getByRole('button', { name: 'Add the codes' }).click()
eq((await page.locator('.codes-cols .meta[role=status]').innerText()).replace(/\s+/g, ' ').trim(), `${first.length} of ${assignments.length} in, 1 refused`, 'progress with two codes missing')

// The endgame warns while codes are missing.
await tab(page, 'Endgame')
ok((await page.locator('.gm-note.warn').first().innerText()).includes('2 codes still missing'), 'endgame says two codes are missing')
await tab(page, 'Codes')
await page.locator('#codes-in').fill(holdBack.map((a) => `sent late — ${codeOf(a)}`).join('\n'))
await page.getByRole('button', { name: 'Add the codes' }).click()
ok(await page.getByText('Every code is in.').isVisible(), 'every code is in')
eq(await page.locator('.codes-table tr.in').count(), assignments.length, 'every claimed student has a code in the table')
eq(await page.locator('.codes-table tr.refused').count(), 1, 'the refuser is marked')
await shot(page, 'console-codes')

// The numbers, worked out here.
const classSize = students.length
const all = [...results.values()]
const counts = { Violence: 0, Piety: 0, Plunder: 0, Sacrilege: 0 }
for (const r of all) for (const q of r.qualities) counts[q]++
const turnedIn = all.reduce((s, r) => s + r.silver, 0)
const collected = all.reduce((s, r) => s + r.collected, 0)
const nefasTotal = all.reduce((s, r) => s + r.nefas, 0)
const endNefas = Math.max(0, Math.round((nefasTotal * 10) / classSize))
const owed = 100 * classSize

// Step 5: the reveal.
await tab(page, 'The sack')
eq(await page.locator('.quality.turned').count(), 0, 'the quality cards start face down')
await page.keyboard.press('ArrowRight')
eq(await page.locator('.quality.turned').count(), 1, 'the right arrow turns one card')
await page.keyboard.press('PageDown')
eq(await page.locator('.quality.turned').count(), 2, 'a clicker (Page Down) turns the next')
await page.keyboard.press('ArrowLeft')
eq(await page.locator('.quality.turned').count(), 1, 'the left arrow turns it back')
await page.getByRole('button', { name: 'Turn all four' }).click()
const cards = await page.locator('.quality').evaluateAll((ls) => ls.map((l) => [l.querySelector('.quality-name').innerText, l.querySelector('.quality-band').innerText]))
eq(cards.map(([q, b]) => [q.toLowerCase(), b.toLowerCase()]), Object.keys(counts).map((q) => [q.toLowerCase(), bandOf((counts[q] / classSize) * 100)]), 'quality bands')
await page.getByLabel('Show the counts').check()
eq(await page.locator('.quality .meta').allInnerTexts(), Object.keys(counts).map((q) => `${counts[q]} of ${classSize} (${Math.round((counts[q] / classSize) * 100)}%)`), 'quality counts')
await shot(page, 'console-reveal-qualities')
// No character's name on the projector, whether or not they are in this class; only names the scenes themselves use (Henry of Flanders takes the surrender) may appear.
const sceneText = data.questions.flatMap((q) => [q.title, q.prompt, ...q.choices.flatMap((c) => [c.text, c.outcome])]).join(' ')
const forbiddenNames = roster.map((c) => c.name).filter((n) => !sceneText.includes(n))
const noNames = async (where) => {
  const text = await page.locator('.reveal').innerText()
  const named = forbiddenNames.filter((n) => text.includes(n))
  eq(named, [], `${where}: character names on the projector`)
  ok(!/nefas/i.test(text), `${where}: nefas on the projector`)
}
await noNames('qualities')
await page.getByRole('button', { name: /Next: Deeds/ }).click()
const deedCount = await page.locator('.deed .rubric').count() ? Number((await page.locator('.deed .rubric .tally').last().innerText())) : 0
ok(deedCount > 0, 'some deeds to tell')
for (let i = 0; i < Math.min(deedCount, QUICK ? 2 : 40); i++) {
  await noNames(`deed ${i + 1}`)
  if (i < deedCount - 1) await page.getByRole('button', { name: 'Next deed' }).click()
}
await shot(page, 'console-reveal-deed')
await page.getByRole('button', { name: /Next: The silver/ }).click()
const silverText = (await page.locator('.silver').innerText()).replace(/\s+/g, ' ')
ok(silverText.includes(`${turnedIn.toLocaleString('en-US')} marks were brought to the churches, against ${owed.toLocaleString('en-US')} owed`), `silver: handed in and owed ("${silverText.slice(0, 160)}")`)
ok(silverText.toLowerCase().includes(turnedIn >= owed ? 'venice is paid in full' : 'venice is not paid'), 'silver: Venice paid or not')
if (turnedIn < owed) ok(silverText.includes(`${(owed - turnedIn).toLocaleString('en-US')} marks short`), 'silver: the shortfall')
ok(silverText.includes(`carried away ${(collected - turnedIn).toLocaleString('en-US')} marks`), 'silver: kept back')
await noNames('silver')
await shot(page, 'console-reveal-silver')
await page.getByRole('button', { name: /Next: The city after/ }).click()
await page.locator('.reveal-city canvas').waitFor()
const painted = await page.locator('.reveal-city canvas').evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 40) if (d[i]) n++; return n / (d.length / 40) })
ok(painted > 0.9, `the city is drawn (${Math.round(painted * 100)}% painted)`)
await noNames('city')
// The city after is a card that steps over the map, each page adding a layer: first the city as it stood.
{
  const layersNow = () => page.locator('.reveal-city').getAttribute('data-layers')
  const picture = () => page.locator('.reveal-city canvas').evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) >>> 0; return h })
  eq(await layersNow(), '', 'city: the first page shows the city before the sack, nothing of the class')
  ok((await page.locator('.city-card').innerText()).includes('A third of the city was already ash'), 'city: the first page says a third of the city was already ash')
  const before = await picture()
  const want = ['routes', 'routes marks', 'routes marks smoke', 'routes marks smoke refugees', 'routes marks smoke refugees']
  for (const [i, w] of want.entries()) {
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(120)
    eq(await layersNow(), w, `city: the clicker turns to page ${i + 2}, adding its layer`)
    if (i === 0) {
      await page.waitForTimeout(200)
      ok((await picture()) !== before, 'city: the routes appear on the map')
    }
    if (w.endsWith('smoke')) eq(await page.locator('.region-summary li').count(), 5, 'city: a line for every region where the smoke page says how it fared')
  }
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(120)
  ok(await page.locator('.reveal-city').isVisible(), 'city: the clicker stops at the last page')
  ok(await page.getByLabel('Read a place').isVisible(), 'city: the last page offers every place to read')
  await page.getByRole('button', { name: 'Hide the card' }).click()
  eq(await page.locator('.city-card').count(), 0, 'city: the card tucks away, leaving the whole map')
  await page.getByRole('button', { name: 'Show the card' }).click()
  eq(await page.locator('.city-card').count(), 1, 'city: and comes back')
  await noNames('city card')
}
// The debrief: a place clicked on the map, then one chosen from the list, each shows its student gloss and nothing for the instructor.
{
  const order = REGIONS.flatMap((r) => data.questions.filter((q) => q.region === r).map((q) => q.id))
  const cv = page.locator('.reveal-city canvas')
  const box = await cv.boundingBox()
  // Where the map is drawn now: shifted left of the card so the city stays clear of it.
  const v = JSON.parse(await cv.getAttribute('data-view'))
  ok(v.cx > 1.5, `debrief: the city moves left, clear of the card (view centre ${v.cx.toFixed(1)})`)
  const k = Math.min(box.width, box.height * 1.35) / v.span
  const tapId = 'G-5'
  await page.mouse.click(box.x + box.width / 2 + (map.stops[tapId].x - v.cx) * k, box.y + box.height / 2 + (map.stops[tapId].z - v.cz) * k)
  const read = async (id, how) => {
    const q = data.questions.find((x) => x.id === id)
    const panel = page.getByTestId('place-gloss')
    await panel.waitFor({ timeout: 3000 }).catch(() => {})
    const text = (await panel.count()) ? await panel.innerText() : ''
    ok(text.includes(q.gloss ?? 'There is no note for this place yet.'), `debrief (${how}): ${id} shows its gloss`)
    ok(text.includes(map.stops[id].label), `debrief (${how}): ${id} names its place`)
    ok(text.includes(`${order.indexOf(id) + 1} of ${order.length}`), `debrief (${how}): ${id} says where it is in the round of places`)
    ok(!/nefas|source note|Status:|\bM:/i.test(text) && !text.includes(q.source.slice(0, 40)), `debrief (${how}): nothing for the instructor`)
  }
  await read(tapId, 'map')
  eq(await page.locator('.reveal-city').getAttribute('data-layers'), 'routes marks smoke refugees', 'debrief: a place is read over the whole sack')
  await page.getByRole('button', { name: 'Next place' }).click()
  await read(order[order.indexOf(tapId) + 1], 'next')
  await page.keyboard.press('ArrowLeft')
  await read(tapId, 'clicker back')
  await page.getByLabel('Read a place').selectOption('S-3')
  await read('S-3', 'list')
  await page.getByLabel('Read a place').focus()
  await page.keyboard.press('ArrowLeft')
  await page.waitForTimeout(150)
  ok(await page.locator('.reveal-city').isVisible(), 'debrief: arrow keys in the list choose a place, not a step')
  if (!(await page.getByTestId('place-gloss').count())) await page.getByLabel('Read a place').selectOption('S-3')
  await shot(page, 'console-reveal-city')
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  eq(await page.getByTestId('place-gloss').count(), 0, 'debrief: the place closes')
  ok((await page.locator('.city-card').textContent()).includes('What the sources say'), 'debrief: closing a place goes back to the card where it was')
}

// Step 6: the endgame, against arithmetic done here.
await tab(page, 'Endgame')
ok(await page.locator('.gm-note.warn').count() === 0, 'no warning once every code is in')
eq((await page.locator('.huge').innerText()).trim(), String(endNefas), 'endgame nefas, per ten students')
const nefasMeta = (await page.locator('.big-number .meta').first().innerText()).replace(/\s+/g, ' ')
ok(nefasMeta.includes(`${nefasTotal >= 0 ? '+' : ''}${nefasTotal}`) && nefasMeta.includes(`class of ${classSize}`), `endgame nefas explanation ("${nefasMeta}")`)
const veniceCard = (await page.locator('.big-number').nth(1).innerText()).replace(/\s+/g, ' ')
ok(veniceCard.includes(`${turnedIn} handed in of ${owed} owed`), `endgame Venice ("${veniceCard}")`)
const table = await page.locator('.endgame-table tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.children].map((td) => td.innerText.trim())))
eq(table.length, classSize, 'a row for every student')
for (const row of table) {
  const [name, , place, fama, coll, silver, kept, nefas] = row
  const r = results.get(name)
  if (!r) { ok(refused.includes(name) && place === 'refused' && fama === '0', `${name}: refuser row ${JSON.stringify(row)}`); continue }
  eq([fama, coll, silver, kept, nefas], [`${r.fama > 0 ? '+' : ''}${r.fama}`, String(r.collected), String(r.silver), String(r.collected - r.silver), String(r.nefas)], `${name}: endgame row`)
}
// Every relic and piece of regalia is listed with the student who holds it, a doubled character's second player by their own name.
{
  const holders = (await page.locator('.holders').innerText()).replace(/\s+/g, ' ')
  // The sheet's forms, worked out here: "Item (holder)" for relics, regalia, houses and claims; "holder: +n kind" for votes.
  const lineFor = (name, { item, tags }) => {
    const v = item.match(/\+(\d+) votes? (in the imperial election|on [^;)]*)/)
    if (v) return `${name}: +${v[1]} ${v[2].startsWith('in the imperial') ? 'imperial election' : 'committee'}`
    if (tags.includes('relic') || tags.includes('regalia') || /Claim|Great House|Warehouse/.test(item)) return `${item.split(' (')[0]} (${name})`
    return null
  }
  const want = [...results.entries()].flatMap(([name, r]) => r.held.map((h) => lineFor(name, h)).filter(Boolean))
  eq(want.filter((w) => !holders.includes(w)), [], 'endgame: each holding named with its holder')
  const second = [...results.keys()].find((n) => / \(2\)$/.test(n))
  const secondHolds = second ? results.get(second).held.map((h) => lineFor(second, h)).filter(Boolean) : []
  ok(secondHolds.length > 0, `test setup: the doubled character's second player holds something the sheet names (${second}: ${second && results.get(second).seq.join(', ')})`)
  if (secondHolds.length) ok(holders.includes(second), 'endgame: the second player of a doubled character is named as such')
}
await page.getByRole('button', { name: 'Copy as text' }).click()
await page.getByText('Copied.').waitFor()
const copied = await page.evaluate(() => navigator.clipboard.readText())
ok(copied.includes(`Nefas for the endgame: ${endNefas} `), 'copied text has the endgame nefas')
ok(copied.includes('(HIST 210 check)'), 'copied text has the class name')
eq(copied.split('\n').filter((l) => l.split(' | ').length === 8).length, classSize + 1, 'copied text has a line per student and a header')
const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Download the student table/ }).click()])
const csv = fs.readFileSync(await dl.path(), 'utf8').trim().split('\n')
eq(csv.length, classSize + 1, 'CSV: header and a row per student')
eq(dl.suggestedFilename(), 'sack-hist-210-check-students.csv', 'CSV file name')
await shot(page, 'console-endgame')

// Saving and opening: to a file, a new class, the file back; and a reload.
const [saved] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save to file' }).click()])
const savedPath = path.join(SCRATCH, saved.suggestedFilename())
await saved.saveAs(savedPath)
// SAVE_SESSION=path keeps a copy of the finished class, for looking at the reveal by hand.
if (process.env.SAVE_SESSION) fs.copyFileSync(savedPath, process.env.SAVE_SESSION)
ok(/^sack-hist-210-check-\d{4}-\d{2}-\d{2}\.json$/.test(saved.suggestedFilename()), `saved file name ${saved.suggestedFilename()}`)
await page.getByRole('button', { name: 'New class' }).click()
eq(await page.locator('.gm-steps .badge').count(), 0, 'new class is empty')
await page.locator('.gm-file input[type=file]').setInputFiles(savedPath)
await page.getByText('Opened HIST 210 check.').waitFor()
await tab(page, 'Endgame')
eq((await page.locator('.huge').innerText()).trim(), String(endNefas), 'endgame nefas after opening the saved file')
await page.reload()
eq((await page.locator('.huge').innerText()).trim(), String(endNefas), 'endgame nefas after a reload')
await page.locator('.gm-file input[type=file]').setInputFiles({ name: 'junk.json', mimeType: 'application/json', buffer: Buffer.from('{"hello": 1}') })
ok((await page.locator('.gm-message').innerText()).length > 0, 'a file that is not a saved class is refused with a message')
eq((await page.locator('.huge').innerText()).trim(), String(endNefas), 'refusing a bad file keeps the class')

// Step 7: print.
await tab(page, 'Print')
await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++ } })
eq(await page.locator('.slip').count(), assignments.length, 'a join slip for every claim')
eq((await page.locator('.slip-code').allInnerTexts()).sort(), assignments.map((a) => a.joinCode).sort(), 'join slip codes')
await page.getByRole('button', { name: 'Print', exact: true }).click()
eq(await page.evaluate(() => window.__printed), 1, 'print asked for')
await page.getByRole('button', { name: 'Instructor’s key' }).click()
await page.getByLabel('Which region').selectOption('B')
eq(await page.locator('.scene-print').count(), data.questions.filter((q) => q.region === 'B').length, 'key for one region has its scenes')
ok(await page.locator('.gm-private').isVisible(), 'the key is marked instructor only')
{
  const keyText = (await page.locator('.print-area').innerText()).replace(/\s+/g, ' ')
  const missingGloss = data.questions.filter((q) => q.region === 'B' && q.gloss && !keyText.includes(q.gloss.replace(/\s+/g, ' ')))
  eq(missingGloss.map((q) => q.id), [], 'the key carries every scene’s gloss, to read out on paper')
}
await page.getByRole('button', { name: 'Student leaves' }).click()
await page.getByLabel('Which region').selectOption('all')
eq(await page.locator('.leaf-print').count(), 31, 'a student leaf for every place')
ok(!/nefas/i.test(await page.locator('.print-area').innerText()), 'student leaves carry no nefas')
for (const name of ['Claiming sheet', 'Tally sheet']) {
  await page.getByRole('button', { name, exact: true }).click()
  ok((await page.locator('.print-area').innerText()).length > 200, `${name} has content`)
}

// The wifi drops: the console reloads from what it kept, with the class intact.
const keptConsole = await page.evaluate(async () => {
  // No worker at all must fail the check, not hang it.
  if (!(await Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise((r) => setTimeout(() => r(false), 8000))]))) return []
  for (let i = 0; i < 50; i++) {
    const keys = (await caches.open('sack-v1').then((c) => c.keys())).map((k) => new URL(k.url).pathname)
    if (keys.some((k) => /gm\.html$/.test(k)) && keys.some((k) => /\.js$/.test(k))) return keys
    await new Promise((r) => setTimeout(r, 100))
  }
  return []
})
ok(keptConsole.length >= 3, `offline: the console's files are kept (${keptConsole.length})`)
await ctx.setOffline(true)
await page.reload()
await tab(page, 'Endgame')
eq((await page.locator('.huge').innerText()).trim(), String(endNefas), 'offline: the console reloads with no network, class intact')
await ctx.setOffline(false)

// Narrow screens: the working pages do not scroll sideways.
await page.setViewportSize({ width: 1024, height: 768 })
for (const name of ['Class', 'Sack order', 'Codes', 'Endgame', 'Print']) {
  await tab(page, name)
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  ok(over <= 0, `${name} at 1024px scrolls sideways by ${over}px`)
}
eq(errors, [], 'console errors in the class of 30')
await ctx.close()

/* ---------------------------------- a class of 52: overflow, and once per thirty */

for (const mode of QUICK ? [] : ['standard', 'multiplied']) {
  const c2 = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })
  const p2 = await c2.newPage()
  const e2 = []
  p2.on('pageerror', (e) => e2.push(String(e)))
  p2.on('dialog', (d) => d.accept())
  await p2.goto(`${BASE}/gm.html`)
  await p2.getByRole('button', { name: 'Add all 52' }).click()
  if (mode === 'multiplied') await p2.getByRole('button', { name: 'Each place once per thirty students' }).click()
  await tab(p2, 'Sack order')
  const order = await p2.locator('.order-name').allInnerTexts()
  await tab(p2, 'Claiming')
  const cl = claimer(mode === 'multiplied' ? 2 : 1)
  const got = []
  for (let i = 0; i < 52; i++) {
    const open = REGIONS.filter((r) => cl.next(r) !== null)
    const r = open[(i * 3) % open.length]
    const againShown = cl.full()
    await p2.keyboard.press(r.toLowerCase())
    const position = cl.take(r)
    const code = (await p2.locator('.joincard-code').innerText()).trim()
    const ch = roster.find((x) => x.name === order[i])
    got.push(code === encodeJoin({ characterId: ch.id, region: r, position }))
    if (againShown && i === 50) {
      const label = await p2.locator('.region-button', { hasText: regionName('G') }).first().innerText()
      ok(label.includes('Again, place 6'), `${mode}: once all are taken the buttons offer place 6 again`)
    }
  }
  eq(got.filter((x) => !x).length, 0, `${mode}: all 52 join codes follow the claiming rule`)
  ok((await p2.locator('.now .rubric').innerText()).includes('Claiming is done'), `${mode}: claiming done for 52`)
  eq(e2, [], `${mode}: console errors in the class of 52`)
  await c2.close()
}

await browser.close()
server.close()
fs.rmSync(SCRATCH, { recursive: true, force: true })
if (failures) {
  console.error(`check-console: ${failures} failed, ${checks - failures} passed`)
  process.exit(1)
}
console.log(`check-console: ${checks} checks passed`)
