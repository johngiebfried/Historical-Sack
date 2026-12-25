/**
 * The console's data and how its session is kept.
 *
 * The console loads the full data (nefas and the instructor's notes included):
 * it is the instructor's page. The session is saved to the browser after every
 * change and can be written to a file, so a sack can span class meetings or
 * move to another computer.
 */
import sack from '../data/sack.json'
import roster from '../data/roster.json'
import map from '../data/map.json'
import { makeContent, readSession } from '../core/index.js'

export const content = makeContent(sack)
export { sack, roster, map }
export const isDraft = sack.questions.some((q) => !q.approvedBy)
export const REGIONS = Object.keys(sack.regions)
export const regionNames = Object.fromEntries(REGIONS.map((k) => [k, sack.regions[k].name]))
export const character = (id) => roster.find((c) => c.id === id)

/*
 * Faction colours from the siege (fourth-crusade-siege src/three/factions.js), so a
 * class sees the same banners on the sack's map as on the walls. Uniform livery by
 * contingent is a game convention, not a historical one; the siege says so too.
 */
export const FACTIONS = {
  Venetian: { field: '#a32b25', mark: '#f2e8d4' },
  'N. French': { field: '#2f4d8a', mark: '#f2e8d4' },
  Imperial: { field: '#d3a734', mark: '#2b2620' },
  Clerical: { field: '#ece4d4', mark: '#a32b25' },
  Indeterminate: { field: '#3f6b3a', mark: '#f2e8d4' },
}
export const factionOf = (name) => FACTIONS[name] ?? FACTIONS.Indeterminate

/** The four qualities' colours on the reveal: the manuscript's own pigments. */
export const QUALITY_COLOURS = { Violence: '#a32b25', Piety: '#2f4d8a', Plunder: '#c9a227', Sacrilege: '#5b2d5b' }

/** A student's display name: the character, and "(2)" for a second player of the same role. */
export function studentName(session, id) {
  const s = session.students.find((x) => x.id === id)
  if (!s) return id
  const base = character(s.characterId)?.name ?? `Character ${s.characterId}`
  const n = id.match(/-(\d+)$/)
  return n ? `${base} (${n[1]})` : base
}

/** Where a position stands: its scene's title and its stop's label. */
export function placeOf(region, position) {
  const id = `${region}-${position}`
  const q = content.question(id)
  return { id, title: q?.title ?? id, where: map.stops[id]?.label ?? '' }
}

const KEY = 'historical-sack:console'

export const storage = {
  load() {
    try {
      const raw = localStorage.getItem(KEY)
      if (!raw) return null
      const r = readSession(raw, roster)
      return r.ok ? r.session : null
    } catch {
      return null
    }
  },
  save(session) {
    try {
      localStorage.setItem(KEY, JSON.stringify(session))
      return true
    } catch {
      return false
    }
  },
}

/** Hand the instructor a file. */
export function download(filename, text, type = 'application/json') {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const slug = (s) => (s || 'class').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'class'
