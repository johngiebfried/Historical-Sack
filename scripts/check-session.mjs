/**
 * The console's session: roster, sack order, claiming, code intake, saving.
 * Expected orders and matches are worked out by hand here, and a whole class
 * of thirty is run through the session and tallied against arithmetic done
 * straight from the data, not through the tally code.
 */
import { core, readJSON, suite } from './lib/env.mjs'

const t = suite('check-session')
const S = await core('session.js')
const { makeContent } = await core('content.js')
const { encodeResult } = await core('codes.js')
const { qualityTally, venice, endgameBlock } = await core('tally.js')
const data = readJSON('src/data/sack.json')
const roster = readJSON('src/data/roster.json')
const content = makeContent(data)
const name = (id) => roster.find((c) => c.id === id).name

/* ------------------------------------------------------------ the roster */
let s = S.newSession({ title: 'Test', createdAt: '2026-12-25T00:00:00Z' })
for (const id of [1, 2, 3, 4, 5, 6]) s = S.addStudent(s, id, roster)
t.eq(s.students.map((x) => x.id), ['c01', 'c02', 'c03', 'c04', 'c05', 'c06'], 'students take ids from their characters')
t.eq(s.students.map((x) => x.fama), [10, 10, 6, 3, 1, 5], 'fama starts at the roster value')
s = S.addStudent(s, 5, roster)
t.eq(s.students.at(-1).id, 'c05-2', 'a second player of a character gets a second id')
t.eq(S.addStudent(s, 99, roster), s, 'a character not on the roster is not added')

/* -------------------------------------------------------- the sack order */
// By hand. Fama now: c01 10, c02 10, c03 6, c04 3, c05 1, c06 5, c05-2 1.
// c04 entered second, c05 entered first; c06 reached the walls; c02 was shipwrecked.
s = S.updateStudent(s, 'c05', { tier: 'inside', rank: 1 })
s = S.updateStudent(s, 'c04', { tier: 'inside', rank: 2 })
s = S.updateStudent(s, 'c06', { tier: 'walls', rank: 1 })
s = S.updateStudent(s, 'c02', { tier: 'shipwrecked' })
s = S.updateStudent(s, 'c03', { fama: 12 })
// Inside: c05, c04. Walls: c06. Fama: c03 (12), c01 (10), c05-2 (1). Shipwrecked: c02.
t.eq(s.order, ['c05', 'c04', 'c06', 'c03', 'c01', 'c05-2', 'c02'], 'the IM order: entered in order, walls, then fama, shipwrecked last')
t.eq(S.updateStudent(s, 'c01', { fama: 12 }).order.slice(3, 5), ['c01', 'c03'], 'a tie in fama keeps roster order')
t.eq(S.updateStudent(s, 'c03', { tier: 'fama', rank: 4 }).students.find((x) => x.id === 'c03').rank, null, 'a rank means nothing outside the ranked tiers')

const moved = S.moveInOrder(s, 'c01', -1)
t.eq(moved.order.slice(3, 5), ['c01', 'c03'], 'moving a student up the order')
t.ok(moved.orderEdited, 'a hand-arranged order is marked as edited')
t.eq(S.updateStudent(moved, 'c03', { fama: 20 }).order.slice(3, 5), ['c01', 'c03'], 'a hand-arranged order is not re-sorted by later fama changes')
t.eq(S.resetOrder(moved).order, s.order, 'resetting returns to the IM order')
t.eq(S.moveInOrder(s, 'c05', -1), s, 'the first student cannot move up')

// A pasted order, as typed or copied off the siege's results screen.
const pasted = ['1. Hugh of Saint-Pol', '2 Bishop Nivelons of Soissons', 'Boniface', '5', 'Someone Else', 'baldwin of flanders'].join('\n')
let q = S.newSession()
for (const id of [1, 3, 4, 5, 9]) q = S.addStudent(q, id, roster)
const parsed = S.parseOrder(pasted, q, roster)
t.eq(parsed.order, ['c09', 'c04', 'c01', 'c05', 'c03'], 'a pasted order: by name with numbers, by part of a name, by character number, any case')
t.eq(parsed.unmatched, ['Someone Else'], 'a line that names nobody is reported')
t.eq(parsed.missing, [], 'everyone was named')
const partial = S.parseOrder('Robert of Clari\nBaldwin of Flanders', q, roster)
t.eq(partial.order.slice(0, 2), ['c05', 'c03'], 'named students go first')
t.eq(partial.missing, S.sackOrder(q.students).filter((id) => !['c05', 'c03'].includes(id)), 'the rest follow in the IM order')
const baldwins = roster.filter((x) => /^Baldwin/.test(x.name)).map((x) => x.id)
let bw = S.newSession()
for (const id of baldwins) bw = S.addStudent(bw, id, roster)
const amb = S.parseOrder('Baldwin\nBaldwin of Beauvoir', bw, roster)
t.eq([amb.ambiguous, amb.unmatched, amb.matched], [['Baldwin'], [], 1], 'a part of a name shared by two students is reported, not guessed')
const numbered = S.parseOrder('1. 09\n2) 4\n3. Robert of Clari', q, roster)
t.eq(numbered.order.slice(0, 3), ['c09', 'c04', 'c05'], 'a numbered list of character numbers ("1. 09")')
t.eq(S.parseOrder('12', q, roster).unmatched, ['12'], 'a character number not in the class is reported')
t.eq(S.applyOrder(q, parsed.order).order, parsed.order, 'a parsed order applies')
t.eq(S.applyOrder(q, ['c01']), q, 'an order that leaves students out is refused')

// A class list pasted from a spreadsheet, or typed.
const listText = ['Name\tFama\tSiege', 'Boniface of Montferrat\t12\tentered 2', 'Robert of Clari, -3, walls 1', '1. Hugh of Saint-Pol 7',
  'Dandolo +4 shipwrecked', '14 6', 'Baldwin 3', 'Nobody Atall 5', 'Robert of Clari 2', 'Geoffrey of Villehardouin'].join('\n')
const list = S.parseClassList(listText, roster)
t.eq(list.entries.map((e) => [e.characterId, e.fama, e.tier, e.rank]), [[1, 12, 'inside', 2], [5, -3, 'walls', 1], [9, 7, null, null], [2, 4, 'shipwrecked', null], [14, 6, null, null], [5, 2, null, null], [roster.find((c) => /Villehardouin/.test(c.name)).id, null, null, null]],
  'a class list: tabs, commas, plain words, numbering, signs, tiers, a character number, a name alone')
t.eq([list.unmatched, list.ambiguous], [['Nobody Atall 5'], ['Baldwin 3']], 'a class list reports a stranger and a name that fits two characters')
const applied = S.applyClassList(S.newSession(), list.entries, roster)
t.eq(applied.session.students.map((x) => [x.id, x.fama, x.tier, x.rank]), [['c01', 12, 'inside', 2], ['c05', -3, 'walls', 1], ['c09', 7, 'fama', null], ['c02', 4, 'shipwrecked', null], ['c14', 6, 'fama', null], ['c05-2', 2, 'fama', null], [`c${String(list.entries[6].characterId).padStart(2, '0')}`, roster.find((c) => c.id === list.entries[6].characterId).fama ?? 0, 'fama', null]],
  'a class list applied: everyone added, a character named twice is a second player, a name alone keeps roster fama')
t.eq(applied.session.order.slice(0, 2), ['c05', 'c01'].reverse(), 'a class list applied: the order follows (entered first, then the walls)')
const twice = S.applyClassList(applied.session, list.entries, roster)
t.eq([twice.added, twice.session.students.length], [0, applied.session.students.length], 'pasting the same list again adds no one')
const changed = S.applyClassList(applied.session, S.parseClassList('Boniface of Montferrat 3', roster).entries, roster)
t.eq([changed.added, changed.updated, changed.session.students.find((x) => x.id === 'c01').fama, changed.session.students.find((x) => x.id === 'c01').tier], [0, 1, 3, 'inside'], 'a later list corrects fama and leaves the tier alone when it gives none')

/* -------------------------------------------------------------- claiming */
let c = S.newSession()
for (let id = 1; id <= 34; id++) c = S.addStudent(c, id, roster)
t.eq(S.nextToClaim(c), c.order[0], 'the first to claim is the first in the order')
let r = S.claimFor(c, c.order[0], 'G')
t.ok(r.ok && r.assignment.position === 1 && r.assignment.joinCode, 'the first claim on the Great Palace takes position 1 and gets a join code')
c = r.session
r = S.claimFor(c, c.order[1], 'G')
t.eq(r.assignment.position, 2, 'the next claim on the same region takes position 2')
c = r.session
t.eq(S.claimFor(c, c.order[0], 'P').kind, 'already', 'a student cannot claim twice')
r = S.claimFor(c, c.order[2], 'H', { simeon: true })
t.eq(r.assignment.position, 7, 'St Simeon is position 7')
c = r.session
t.eq(S.claimingOf(c).counts.H, [0, 0, 0, 0, 0, 0], 'St Simeon takes no place')
r = S.refuseFor(c, c.order[3])
c = r.session
t.eq(S.claimingOf(c).refused, [c.order[3]], 'a refusal is recorded')
t.eq(S.nextToClaim(c), c.order[4], 'claiming moves on past a refusal')
t.eq(S.undoClaim(c).claimLog.length, 3, 'undo removes the last entry')
t.eq(S.nextToClaim(S.undoClaim(c)), c.order[3], 'and that student is next again')
t.eq(S.setMode(c, 'multiplied').mode, 'standard', 'the mode cannot change once claiming has begun')
{
  const before = c.order.slice(0, 4)
  const lastWaiting = c.order.at(-1)
  const late = S.updateStudent(c, lastWaiting, { fama: 99 })
  t.eq(late.order.slice(0, 4), before, 'a fama change after claiming begins leaves those who have claimed where they are')
  t.eq(late.order[4], lastWaiting, 'and moves the changed student to the head of those still waiting')
  const rest = S.resetOrder(c)
  t.eq(rest.order.slice(0, 4), before, 'resetting the order after claiming begins keeps the claimed at the front')
}
t.eq(S.removeStudent(c, c.order[0]), c, 'a claimed student cannot be removed')
t.eq(S.moveInOrder(c, c.order[4], -1).order, c.order, 'nobody moves past a student who has claimed or refused')
t.eq(S.moveInOrder(c, c.order[5], -1).order.slice(4, 6), [c.order[5], c.order[4]], 'students still to claim can be moved')
// Fill the Great Palace: 4 more claims take 3..6; the next is refused as full while other regions are open.
for (let i = 4; i < 8; i++) c = S.claimFor(c, c.order[i], 'G').session
t.eq(S.claimingOf(c).counts.G, [1, 1, 1, 1, 1, 1], 'the Great Palace is full')
t.eq(S.claimFor(c, c.order[8], 'G').kind, 'region-full', 'a full region is refused while others have room')
// Fill everything else, then overflow takes position 6.
const left = { P: 6, B: 6, S: 6, H: 6 }
let i = 8
for (const [reg, n] of Object.entries(left)) for (let k = 0; k < n; k++) c = S.claimFor(c, c.order[i++], reg).session
t.eq(i, 32, 'thirty places and two others have been used')
r = S.claimFor(c, c.order[32], 'B')
t.eq(r.assignment?.position, 6, 'once all thirty are full, a claim takes position 6')
t.eq(S.claimFor(r.session, c.order[33], 'P').assignment?.position, 6, 'in any region')

/* ----------------------------------------------------------- code intake */
let k = S.newSession()
for (const id of [1, 2, 3]) k = S.addStudent(k, id, roster)
k = S.addStudent(k, 3, roster) // c03 and c03-2
k = S.applyOrder(k, ['c01', 'c02', 'c03', 'c03-2'])
k = S.claimFor(k, 'c01', 'G').session // G1
k = S.claimFor(k, 'c02', 'B').session // B1
k = S.claimFor(k, 'c03', 'H').session // H1
k = S.claimFor(k, 'c03-2', 'H').session // H2
const code = (id, region, position, picks, silver) => encodeResult({ characterId: id, region, position, picks }, silver)
const g1 = code(1, 'G', 1, ['A', 'A', 'A'], 0)
const h2 = code(3, 'H', 2, ['B', 'B', 'B'], 0)
const h1 = code(3, 'H', 1, ['A', 'B', 'C'], 0)
const pasteIn = [`Boniface: ${g1.toLowerCase()}`, `${h2}, ${h1}`, '05H2-K', '01G1AAA-200', 'hello there', '33G1AAA-50-Q', code(9, 'S', 1, ['A', 'A', 'A'], 0)].join('\n')
let added = S.addCodes(k, pasteIn, content, roster)
const rep = added.report
t.eq(rep.filter((x) => x.ok).map((x) => [x.student, x.kind]), [['c01', 'added'], ['c03-2', 'added'], ['c03', 'added']], 'codes match their students, a doubled character by its claim')
t.eq(rep.filter((x) => !x.ok).map((x) => x.kind), ['join', 'legacy', 'check', 'not-in-class'], 'a join code, an old code, a mistyped code and a stranger are each refused with a reason')
t.ok(!rep.some((x) => x.input === 'hello' || x.input === 'there'), 'words without digits are not taken for codes')
k = added.session
t.eq(S.addCodes(k, g1, content, roster).report[0].kind, 'duplicate', 'the same code twice is noted, not doubled')
const g1b = code(1, 'G', 1, ['B', 'B', 'B'], 0)
const again = S.addCodes(k, g1b, content, roster)
t.eq([again.report[0].kind, again.session.codes.c01], ['replaced', g1b], 'a new code for the same student replaces the old, and says so')
const wrongPlace = S.addCodes(k, code(2, 'B', 3, ['A', 'A', 'A'], 0), content, roster)
t.eq(wrongPlace.report[0].kind, 'warning', 'a code for a different place than claimed is taken, with a warning')
t.ok(/claimed B1/.test(wrongPlace.report[0].message), 'the warning names the claim')
t.eq(S.progressOf(k), { classSize: 4, claimed: 4, refused: 0, received: 3, missing: ['c02'], unclaimed: [], complete: false }, 'progress: one code still out')
t.eq(S.resultsOf(k, content, roster).results.map((x) => x.student), ['c01', 'c03', 'c03-2'], 'results carry their students')
t.eq(S.undoClaim(k).codes['c03-2'], undefined, 'undoing a claim drops its code')

/* ---------------------------------------------------------------- saving */
const saved = JSON.stringify(k)
const back = S.readSession(saved, roster)
t.ok(back.ok && JSON.stringify(back.session) === saved, 'a saved session reads back exactly')
t.eq(S.readSession('{not json', roster).ok, false, 'a broken file is refused')
t.eq(S.readSession(JSON.stringify({ ...k, version: 9 }), roster).ok, false, 'a newer version is refused')
t.eq(S.readSession(JSON.stringify({ ...k, order: ['c01'] }), roster).ok, false, 'a damaged order is refused')
t.eq(S.readSession(JSON.stringify({ ...k, students: [...k.students, { id: 'c99', characterId: 99, fama: 0, tier: 'fama' }], order: [...k.order, 'c99'] }), roster).ok, false, 'an unknown character is refused')

/* ---------------------------------------------- a class of thirty, whole */
let seed = 4
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
const any = (xs) => xs[Math.floor(rand() * xs.length)]
for (let run = 0; run < 40; run++) {
  const size = 12 + Math.floor(rand() * 40)
  let w = S.newSession()
  const ids = roster.map((x) => x.id).sort(() => rand() - 0.5).slice(0, Math.min(size, 52))
  for (const id of ids) w = S.addStudent(w, id, roster)
  while (w.students.length < size) w = S.addStudent(w, any(ids), roster)
  for (const st of w.students) w = S.updateStudent(w, st.id, { fama: Math.floor(rand() * 15) - 2, tier: any(['fama', 'fama', 'fama', 'walls', 'shipwrecked']) })
  // Claim in order: a few refuse, a few take St Simeon, the rest pick a region with room.
  let next
  while ((next = S.nextToClaim(w))) {
    const roll = rand()
    if (roll < 0.05) w = S.refuseFor(w, next).session
    else if (roll < 0.1) w = S.claimFor(w, next, 'H', { simeon: true }).session
    else {
      const open = ['P', 'B', 'G', 'S', 'H'].filter((reg) => S.claimFor(w, next, reg).ok)
      w = S.claimFor(w, next, any(open)).session
    }
  }
  const claiming = S.claimingOf(w)
  // Each claimed student plays at random and hands in a random share; one in ten never sends a code.
  const lines = []
  const sent = []
  for (const a of claiming.assignments) {
    if (rand() < 0.1) continue
    const seq = content.sequence(a.region, a.position)
    const picks = seq.map((id) => any(content.question(id).choices).key)
    const marks = seq.reduce((sum, id, j) => sum + content.question(id).choices.find((x) => x.key === picks[j]).marks, 0)
    const silver = Math.floor(rand() * (Math.max(0, marks) + 1))
    lines.push(`${name(a.characterId)}: ${encodeResult({ characterId: a.characterId, region: a.region, position: a.position, picks }, silver)}`)
    sent.push({ a, seq, picks, silver, marks: Math.max(0, marks) })
  }
  const { session: done, report } = S.addCodes(w, lines.sort(() => rand() - 0.5).join('\n'), content, roster)
  if (!report.every((x) => x.ok && x.kind !== 'warning')) t.ok(false, `class ${run}: every code is taken without warning: ${JSON.stringify(report.filter((x) => !x.ok || x.kind === 'warning'))}`)
  const { results } = S.resultsOf(done, content, roster)
  t.eq(results.length, sent.length, `class ${run}: every code sent is in`)
  t.eq(S.progressOf(done).missing.length, claiming.assignments.length - sent.length, `class ${run}: the missing codes are counted`)
  // Arithmetic straight from the data.
  const turnedIn = sent.reduce((sum, x) => sum + x.silver, 0)
  const nefas = sent.reduce((sum, x) => sum + x.seq.reduce((n, id, j) => n + content.question(id).choices.find((y) => y.key === x.picks[j]).nefas, 0), 0)
  const violence = sent.reduce((sum, x) => sum + x.seq.filter((id, j) => content.question(id).shared && content.question(id).choices.find((y) => y.key === x.picks[j]).quality === 'Violence').length, 0)
  const v = venice(results, size)
  t.eq([v.turnedIn, v.threshold, v.paid], [turnedIn, size * 100, turnedIn >= size * 100], `class ${run}: Venice`)
  const e = endgameBlock(content, results, roster, size)
  t.eq([e.nefasTotal, e.endgameNefas], [nefas, Math.max(0, Math.round((nefas * 10) / size))], `class ${run}: nefas, raw and per ten`)
  t.eq(qualityTally(content, results, size).find((x) => x.quality === 'Violence').count, violence, `class ${run}: violence counted`)
  // Holders on the instructor's sheet are told apart by the namer, so a doubled character's two players never merge.
  const named = endgameBlock(content, results, roster, size, (r) => `holder:${r.student}`)
  const held = [...named.relics, ...named.regalia, ...named.claims]
  const wantHeld = results.flatMap((r) => r.items.filter((it) => it.tags.includes('relic') || it.tags.includes('regalia') || /Claim|Great House|Warehouse/.test(it.name)).map(() => `holder:${r.student}`)).sort()
  t.eq(held.map((h) => h.holder).sort(), wantHeld, `class ${run}: each holding named by its own student`)
  // Every student matched to the right claim, even when doubled.
  for (const x of results) {
    const a = claiming.assignments.find((y) => y.student === x.student)
    if (!a || a.region !== x.region || a.position !== x.position || a.characterId !== x.characterId) t.ok(false, `class ${run}: ${x.code} matched to the wrong student`)
  }
}

t.done()
