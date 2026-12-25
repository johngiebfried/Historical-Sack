/** What the console works out from a class's results, kept apart from the screens so the checks can use it too. */
import { content, REGIONS } from './store.js'

/** Per scene: how many came, what they did (shared scenes), prizes taken. Per region: how harsh the sack ran (0..1). */
export function aggregate(results) {
  const scenes = {}
  const routes = []
  const byRegion = Object.fromEntries(REGIONS.map((r) => [r, { harsh: 0, coded: 0 }]))
  for (const r of results) {
    routes.push(r.seq)
    r.seq.forEach((id, i) => {
      const q = content.question(id)
      const c = q.choices.find((x) => x.key === r.picks[i])
      const s = (scenes[id] ??= { visits: 0, qualities: {}, prize: 0 })
      s.visits++
      if (q.shared && c.quality) {
        s.qualities[c.quality] = (s.qualities[c.quality] ?? 0) + 1
        byRegion[q.region].coded++
        if (c.quality === 'Violence' || c.quality === 'Sacrilege') byRegion[q.region].harsh++
      }
      if (c.kind === 'prize' || c.tags.includes('prize')) s.prize++
    })
  }
  const smoke = Object.fromEntries(REGIONS.map((r) => [r, byRegion[r].coded ? byRegion[r].harsh / byRegion[r].coded : 0]))
  // Across the whole city: the share of shared-scene choices that were violence or sacrilege.
  const coded = REGIONS.reduce((a, r) => a + byRegion[r].coded, 0)
  const harsh = coded ? REGIONS.reduce((a, r) => a + byRegion[r].harsh, 0) / coded : 0
  return { scenes, routes, smoke, harsh, refugees: results.length ? refugeesFor(harsh) : 0 }
}

/** How many figures walk the road to the Golden Gate on the reveal: a few always (the leaders let those who wished leave), more as the sack runs harsher. */
export function refugeesFor(harsh) {
  return Math.round(8 + 34 * Math.max(0, Math.min(1, harsh)))
}


/** The endgame sheet as plain text, for pasting into the Endgame Calculator or an email. */
export function endgameText(session, e, rows, progress) {
  const L = []
  const list = (xs) => (xs.length ? xs.join('; ') : 'none')
  L.push(`THE SACK OF CONSTANTINOPLE: ENDGAME${session.title ? ` (${session.title})` : ''}`)
  if (!progress.complete) L.push(`INCOMPLETE: ${progress.missing.length} codes missing, ${progress.unclaimed.length} not claimed.`)
  L.push('')
  L.push(`Nefas for the endgame: ${e.endgameNefas}  (class total ${e.nefasTotal >= 0 ? '+' : ''}${e.nefasTotal}, per ten students over ${progress.classSize}, never below 0)`)
  L.push(`Venice: ${e.venice.paid ? 'paid in full' : `NOT paid, ${e.venice.shortfall} marks short`} (${e.venice.turnedIn} handed in of ${e.venice.threshold} owed)`)
  L.push(`Empress Margaret held by: ${list(e.empress)}`)
  L.push(`Patriarch taken by: ${list(e.patriarchTaken)}`)
  L.push(`Niketas Choniates held by: ${list(e.choniatesHeld)}`)
  L.push(`Relics: ${list(e.relics.map((r) => `${r.item} (${r.holder})`))}`)
  L.push(`Regalia: ${list(e.regalia.map((r) => `${r.item} (${r.holder})`))}`)
  L.push(`Houses and claims: ${list(e.claims.map((r) => `${r.item} (${r.holder})`))}`)
  L.push(`Votes: ${list(e.votes.map((x) => `${x.holder} +${x.votes} ${x.kind} (${x.item})`))}`)
  L.push('')
  L.push('Student | Faction | Place | Fama | Collected | Handed in | Kept | Prizes')
  for (const r of rows) L.push([r.name, r.faction, r.place, r.fama, r.collected, r.silver, r.kept, r.items].join(' | '))
  return L.join('\n')
}

