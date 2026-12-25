/**
 * A class's sack, as the instructor's console keeps it: who is playing, the
 * sack order, the claims, and the result codes that come back.
 *
 * Everything here is a pure function over a plain object, so the console can
 * save the session to the browser or a file, and the checks can run whole
 * classes through it in Node. Claims are kept as a log and the claiming state
 * is replayed from it, so "undo the last claim" is exact.
 *
 * A student is usually their character. Very large classes double up roles, so
 * a student has an id of their own ("c05", then "c05-2" for a second player of
 * character 5); codes carry only the character, and intake matches them back.
 */
import { newClaiming, claim, refuse } from './claims.js'
import { decodeResult, normalize } from './codes.js'

export const SESSION_VERSION = 1

/** The sack order's four tiers, in the order the IM takes them (the siege builds the same list). */
export const TIERS = [
  { key: 'inside', label: 'Entered the city', ranked: true },
  { key: 'walls', label: 'Reached the walls', ranked: true },
  { key: 'fama', label: 'Outside the walls, by fama', ranked: false },
  { key: 'shipwrecked', label: 'Shipwrecked', ranked: false },
]
const TIER_KEYS = TIERS.map((t) => t.key)

const pad = (n) => String(n).padStart(2, '0')

export function newSession({ title = '', createdAt = new Date().toISOString() } = {}) {
  return { version: SESSION_VERSION, title, createdAt, mode: 'standard', students: [], order: [], orderEdited: false, claimLog: [], codes: {}, stage: 'setup' }
}

/* ------------------------------------------------------------- the roster */

export function addStudent(session, characterId, roster) {
  const ch = roster.find((c) => c.id === characterId)
  if (!ch) return session
  const same = session.students.filter((s) => s.characterId === characterId).length
  const id = same ? `c${pad(characterId)}-${same + 1}` : `c${pad(characterId)}`
  if (session.students.some((s) => s.id === id)) return session
  const student = { id, characterId, fama: ch.fama ?? 0, tier: 'fama', rank: null }
  return withOrder({ ...session, students: [...session.students, student] })
}

export function removeStudent(session, id) {
  if (session.claimLog.some((c) => c.student === id)) return session // claimed: undo the claim first
  const codes = { ...session.codes }
  delete codes[id]
  return withOrder({ ...session, students: session.students.filter((s) => s.id !== id), order: session.order.filter((x) => x !== id), codes })
}

export function updateStudent(session, id, patch) {
  const students = session.students.map((s) => {
    if (s.id !== id) return s
    const next = { ...s, ...patch }
    if (!TIER_KEYS.includes(next.tier)) next.tier = 'fama'
    next.fama = Number.isFinite(Number(next.fama)) ? Math.round(Number(next.fama)) : 0
    if (!TIERS.find((t) => t.key === next.tier).ranked) next.rank = null
    return next
  })
  return withOrder({ ...session, students })
}

export function setMode(session, mode) {
  if (session.claimLog.length) return session // the rule cannot change once claiming has begun
  return { ...session, mode: mode === 'multiplied' ? 'multiplied' : 'standard' }
}

/* --------------------------------------------------------- the sack order */

/**
 * The IM's order: those who entered the city, in the order they got in; those
 * who reached the second land wall or the sea wall, in the order the GM ranks
 * them (the IM has them roll off); everyone else by fama, highest first; the
 * shipwrecked last. Ties in fama keep roster order, and the GM can move anyone.
 */
export function sackOrder(students) {
  const byRank = (a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || b.fama - a.fama || a.characterId - b.characterId || a.id.localeCompare(b.id)
  const byFama = (a, b) => b.fama - a.fama || a.characterId - b.characterId || a.id.localeCompare(b.id)
  const of = (tier) => students.filter((s) => s.tier === tier)
  return [...of('inside').sort(byRank), ...of('walls').sort(byRank), ...of('fama').sort(byFama), ...of('shipwrecked').sort(byFama)].map((s) => s.id)
}

/**
 * Keep the order in step with the roster: computed, unless the GM has arranged
 * it by hand. Whoever has already claimed stays at the front in the order they
 * claimed, so a late arrival or a corrected fama can only reorder those still
 * waiting.
 */
function withOrder(session) {
  const ids = new Set(session.students.map((s) => s.id))
  const claimed = [...new Set(session.claimLog.map((c) => c.student))].filter((id) => ids.has(id))
  const computed = sackOrder(session.students)
  let rest
  if (!session.orderEdited) rest = computed
  else {
    const kept = session.order.filter((id) => ids.has(id))
    rest = [...kept, ...computed.filter((id) => !kept.includes(id))]
  }
  return { ...session, order: [...claimed, ...rest.filter((id) => !claimed.includes(id))] }
}

export function resetOrder(session) {
  return withOrder({ ...session, orderEdited: false })
}

/** Move a student up (negative) or down (positive) the order. Claimed students stay put. */
export function moveInOrder(session, id, delta) {
  const order = [...session.order]
  const i = order.indexOf(id)
  const j = i + delta
  if (i < 0 || j < 0 || j >= order.length) return session
  const claimed = new Set(session.claimLog.map((c) => c.student))
  if (claimed.has(id) || claimed.has(order[j])) return session
  ;[order[i], order[j]] = [order[j], order[i]]
  return { ...session, order, orderEdited: true }
}

const simplify = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

/**
 * Read a sack order pasted or typed from the siege's results screen: one
 * student per line, by name (or the distinctive part of it) or by character
 * number. Lines that match nobody, or match more than one student, are
 * reported; students the text leaves out keep their computed places after
 * those it names.
 */
export function parseOrder(text, session, roster) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const pool = session.students.map((s) => ({ s, name: simplify(roster.find((c) => c.id === s.characterId)?.name ?? '') }))
  const used = new Set()
  const order = []
  const unmatched = []
  const ambiguous = []
  for (const line of lines) {
    const plain = simplify(line).replace(/^\d+\s+(?=\S)/, '') // "1. Boniface...", or "2. 14" for character 14
    let hit = null
    const num = plain.match(/^(\d{1,2})$/)
    if (num) hit = pool.find((p) => !used.has(p.s.id) && p.s.characterId === Number(num[1]))
    // A full name in the line; failing that, a part of exactly one name ("Boniface"). A part shared by
    // two students in the class ("Baldwin", "Peter") is not guessed at: it is reported.
    if (!hit) {
      const open = pool.filter((p) => !used.has(p.s.id) && p.name)
      const full = open.filter((p) => ` ${plain} `.includes(` ${p.name} `))
      const part = plain.length >= 4 ? open.filter((p) => ` ${p.name} `.includes(` ${plain} `)) : []
      if (full.length) hit = full.sort((a, b) => b.name.length - a.name.length)[0]
      else if (part.length === 1) hit = part[0]
      else if (part.length > 1) ambiguous.push(line)
    }
    if (hit) {
      used.add(hit.s.id)
      order.push(hit.s.id)
    } else if (!ambiguous.includes(line)) unmatched.push(line)
  }
  const missing = sackOrder(session.students).filter((id) => !used.has(id))
  return { order: [...order, ...missing], matched: order.length, unmatched, ambiguous, missing }
}

/* A tier written beside a name in a pasted class list: "entered 2", "walls 1", "shipwrecked". */
const TIER_WORDS = [
  { tier: 'inside', re: /\b(?:entered|inside|in the city|city)\D{0,10}?(\d{1,2})\b/ },
  { tier: 'walls', re: /\b(?:walls?|on the walls)\D{0,10}?(\d{1,2})\b/ },
  { tier: 'shipwrecked', re: /\bship ?wreck(?:ed)?\b/ },
]
const HEADER = /^(?:name|character|student|player)s?\b/

/**
 * Read a class list pasted from a spreadsheet or typed: one student per line,
 * a name (or the distinctive part of one, or a character number), then fama,
 * and optionally how far they got in the siege ("entered 2", "walls 1",
 * "shipwrecked"). Cells may be split by tabs, commas or semicolons, or the
 * line may be plain words. A character named twice is a second player.
 * Returns the entries read, and the lines it could not read.
 */
export function parseClassList(text, roster) {
  const pool = roster.map((c) => ({ id: c.id, name: simplify(c.name) }))
  const entries = []
  const unmatched = []
  const ambiguous = []
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const cells = line.split(/\t|[,;|]/).map((c) => c.trim()).filter(Boolean)
    let nameCell, rest
    if (cells.length > 1) {
      const i = cells.findIndex((c) => /[a-z]/i.test(c) && !TIER_WORDS.some((t) => t.re.test(simplify(c))))
      const j = i >= 0 ? i : cells.findIndex((c) => /^\d{1,2}$/.test(c))
      nameCell = j >= 0 ? cells[j] : ''
      rest = cells.filter((_, k) => k !== j).join(' ')
    } else {
      // Plain words: the name runs until the first number or tier word; what follows is fama and tier.
      const toks = line.split(/\s+/)
      if (toks.length > 1 && /^\d+[.)]$/.test(toks[0])) toks.shift() // "1." numbering
      let k = 0
      while (k < toks.length && !/^[+-]?\d/.test(toks[k]) && !/^(?:entered|inside|city|walls?|ship)/i.test(toks[k])) k++
      if (k === 0) k = 1 // a character number first
      nameCell = toks.slice(0, k).join(' ')
      rest = toks.slice(k).join(' ')
    }
    const name = simplify(nameCell).replace(/^\d+\s+(?=[a-z])/, '')
    if (!name || HEADER.test(name)) continue
    let id = null
    if (/^\d{1,2}$/.test(name)) id = pool.find((p) => p.id === Number(name))?.id ?? null
    else {
      const full = pool.filter((p) => ` ${name} `.includes(` ${p.name} `))
      const part = name.length >= 4 ? pool.filter((p) => ` ${p.name} `.includes(` ${name} `)) : []
      if (full.length) id = full.sort((a, b) => b.name.length - a.name.length)[0].id
      else if (part.length === 1) id = part[0].id
      else if (part.length > 1) { ambiguous.push(line); continue }
    }
    if (id === null) { unmatched.push(line); continue }
    let restPlain = rest.toLowerCase()
    let tier = null
    let rank = null
    for (const t of TIER_WORDS) {
      const m = restPlain.match(t.re)
      if (m) { tier = t.tier; rank = m[1] ? Number(m[1]) : null; restPlain = restPlain.replace(m[0], ' '); break }
    }
    const f = restPlain.match(/(?:^|[^\w-])([+-]?\d{1,3})(?![\w])/)
    entries.push({ characterId: id, fama: f ? Number(f[1]) : null, tier, rank, line })
  }
  return { entries, unmatched, ambiguous }
}

/**
 * Put a parsed class list into the session: add whoever is not yet in it (a
 * character named twice becomes a second player) and set fama and tier where
 * the list gives them. No one is removed.
 */
export function applyClassList(session, entries, roster) {
  let next = session
  const seen = {}
  let added = 0
  let updated = 0
  for (const e of entries) {
    const n = (seen[e.characterId] = (seen[e.characterId] ?? 0) + 1)
    let players = next.students.filter((s) => s.characterId === e.characterId)
    if (players.length < n) {
      next = addStudent(next, e.characterId, roster)
      players = next.students.filter((s) => s.characterId === e.characterId)
      added++
    }
    const st = players[n - 1]
    if (!st) continue
    const patch = {}
    if (e.fama !== null) patch.fama = e.fama
    if (e.tier) { patch.tier = e.tier; patch.rank = e.rank ?? null }
    if (Object.keys(patch).length) { next = updateStudent(next, st.id, patch); updated++ }
  }
  return { session: next, added, updated }
}

export function applyOrder(session, order) {
  if (session.claimLog.length) return session
  const ids = new Set(session.students.map((s) => s.id))
  if (order.length !== ids.size || !order.every((id) => ids.has(id))) return session
  return { ...session, order: [...order], orderEdited: true }
}

/* -------------------------------------------------------------- claiming */

/** The claiming state, replayed from the log. */
export function claimingOf(session) {
  let state = newClaiming({ classSize: session.students.length, mode: session.mode })
  for (const c of session.claimLog) {
    const st = session.students.find((s) => s.id === c.student)
    if (!st) continue
    const r = c.refused ? refuse(state, c.student) : claim(state, st.characterId, c.region, { simeon: c.simeon, student: c.student })
    if (r.ok) state = r.state
  }
  return state
}

/** The next student to choose, in sack order, or null when everyone has. */
export function nextToClaim(session) {
  const done = new Set(session.claimLog.map((c) => c.student))
  return session.order.find((id) => !done.has(id)) ?? null
}

export function claimFor(session, studentId, region, { simeon = false } = {}) {
  const st = session.students.find((s) => s.id === studentId)
  if (!st) return { ok: false, kind: 'no-student', session }
  const r = claim(claimingOf(session), st.characterId, region, { simeon, student: studentId })
  if (!r.ok) return { ok: false, kind: r.kind, session }
  return { ok: true, assignment: r.assignment, session: { ...session, claimLog: [...session.claimLog, { student: studentId, region, simeon }] } }
}

export function refuseFor(session, studentId) {
  if (!session.students.some((s) => s.id === studentId)) return { ok: false, kind: 'no-student', session }
  const r = refuse(claimingOf(session), studentId)
  if (!r.ok) return { ok: false, kind: r.kind, session }
  return { ok: true, session: { ...session, claimLog: [...session.claimLog, { student: studentId, refused: true }] } }
}

export function undoClaim(session) {
  if (!session.claimLog.length) return session
  const last = session.claimLog[session.claimLog.length - 1]
  const codes = { ...session.codes }
  delete codes[last.student]
  return { ...session, claimLog: session.claimLog.slice(0, -1), codes }
}

export function assignmentOf(session, studentId) {
  return claimingOf(session).assignments.find((a) => a.student === studentId) ?? null
}

/* ----------------------------------------------------------- code intake */

/** Pull candidate codes out of whatever was pasted: one per line, or several on a line, with names or notes around them. */
function candidates(text) {
  const out = []
  for (const line of String(text).split(/\r?\n/)) {
    if (!line.trim()) continue
    const whole = normalize(line.replace(/^[^:]*:\s*/, ''))
    if (/^\d{2}[A-Z0-9]\d[A-D]{3}-\d+-[0-9A-Z]$/.test(whole)) {
      out.push(line.replace(/^[^:]*:\s*/, '').trim())
      continue
    }
    for (const token of line.split(/[\s,;]+/)) if (/\d/.test(token)) out.push(token)
  }
  return out
}

/**
 * Take in result codes. Each is decoded and matched to a student by its
 * character; for a doubled-up character, to the player whose claim it fits.
 * Returns the new session and a line of report per code.
 */
export function addCodes(session, text, content, roster) {
  let next = session
  const report = []
  for (const input of candidates(text)) {
    const d = decodeResult(input, content, roster)
    if (!d.ok) {
      report.push({ input, ok: false, kind: d.kind, message: d.message })
      continue
    }
    const claiming = claimingOf(next)
    const players = next.students.filter((s) => s.characterId === d.characterId)
    if (!players.length) {
      const name = roster.find((c) => c.id === d.characterId)?.name ?? `character ${d.characterId}`
      report.push({ input, ok: false, kind: 'not-in-class', message: `${name} is not in this class.` })
      continue
    }
    const fits = (s) => {
      const a = claiming.assignments.find((x) => x.student === s.id)
      return a && a.region === d.region && a.position === d.position
    }
    const already = players.find((s) => next.codes[s.id] === d.code)
    if (already) {
      report.push({ input, ok: true, kind: 'duplicate', student: already.id, message: 'Already in.' })
      continue
    }
    const student = players.find((s) => fits(s) && !next.codes[s.id]) ?? players.find((s) => fits(s)) ?? players.find((s) => !next.codes[s.id]) ?? players[0]
    const warnings = []
    if (!fits(student)) {
      const a = claiming.assignments.find((x) => x.student === student.id)
      warnings.push(a ? `Played ${d.region}${d.position}, but claimed ${a.region}${a.position}.` : claiming.refused.includes(student.id) ? 'This student refused to sack.' : 'This student has no claim.')
    }
    const replaced = next.codes[student.id] && next.codes[student.id] !== d.code ? next.codes[student.id] : null
    if (replaced) warnings.push(`Replaces ${replaced}.`)
    next = { ...next, codes: { ...next.codes, [student.id]: d.code } }
    report.push({ input, ok: true, kind: replaced ? 'replaced' : warnings.length ? 'warning' : 'added', student: student.id, message: warnings.join(' ') || 'Added.', code: d.code })
  }
  return { session: next, report }
}

export function removeCode(session, studentId) {
  const codes = { ...session.codes }
  delete codes[studentId]
  return { ...session, codes }
}

/* -------------------------------------------------------------- the class */

/** The decoded results, each with its student, for the tally. Codes that no longer decode (content changed) are skipped and listed. */
export function resultsOf(session, content, roster) {
  const results = []
  const broken = []
  for (const s of session.students) {
    const code = session.codes[s.id]
    if (!code) continue
    const d = decodeResult(code, content, roster)
    if (d.ok) results.push({ ...d, student: s.id })
    else broken.push({ student: s.id, code, message: d.message })
  }
  return { results, broken }
}

/** Where the class stands: who has claimed, refused, sent a code, and who is still out. */
export function progressOf(session) {
  const claiming = claimingOf(session)
  const claimed = claiming.assignments.map((a) => a.student)
  const refused = claiming.refused
  const received = claimed.filter((id) => session.codes[id])
  const missing = claimed.filter((id) => !session.codes[id])
  const unclaimed = session.order.filter((id) => !claimed.includes(id) && !refused.includes(id))
  return { classSize: session.students.length, claimed: claimed.length, refused: refused.length, received: received.length, missing, unclaimed, complete: !unclaimed.length && !missing.length && session.students.length > 0 }
}

/* ------------------------------------------------------------- saving */

/** Check a session read back from a file or the browser, so a bad file is refused rather than half-loaded. */
export function readSession(raw, roster) {
  let s
  try {
    s = typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    return { ok: false, message: 'That file is not a saved sack.' }
  }
  if (!s || typeof s !== 'object' || s.version !== SESSION_VERSION || !Array.isArray(s.students) || !Array.isArray(s.claimLog) || !Array.isArray(s.order) || typeof s.codes !== 'object') {
    return { ok: false, message: 'That file is not a saved sack, or comes from a newer version of the console.' }
  }
  const ids = new Set(s.students.map((x) => x.id))
  if (ids.size !== s.students.length || s.students.some((x) => !roster.some((c) => c.id === x.characterId))) {
    return { ok: false, message: 'That file names characters that are not on the roster.' }
  }
  if (s.order.length !== ids.size || !s.order.every((id) => ids.has(id)) || s.claimLog.some((c) => !ids.has(c.student))) {
    return { ok: false, message: 'That file is damaged: its order or claims do not match its students.' }
  }
  return { ok: true, session: { ...newSession(), ...s } }
}
