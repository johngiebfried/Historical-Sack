/**
 * Claiming, on the projector. Names are called in sack order; each student
 * names a region and their banner goes onto its next open place. The join
 * code appears at once, large enough to copy from the back of the room.
 */
import { useEffect, useMemo, useState } from 'react'
import { claimingOf, nextToClaim, claimFor, refuseFor, undoClaim, nextPosition, allFull } from '../../core/index.js'
import { REGIONS, regionNames, character, factionOf, studentName, placeOf } from '../store.js'
import ConsoleMap from '../ConsoleMap.jsx'
import { claimsOverlay } from '../overlays.js'
import FullScreen from '../FullScreen.jsx'

const KEYS = { p: 'P', b: 'B', g: 'G', s: 'S', h: 'H' }

export default function ClaimScreen({ session, update, go }) {
  const [view, setView] = useState('map')
  const [last, setLast] = useState(null)
  const claiming = useMemo(() => claimingOf(session), [session])
  const current = nextToClaim(session)
  const st = current && session.students.find((s) => s.id === current)
  const ch = st && character(st.characterId)
  const next = useMemo(() => Object.fromEntries(REGIONS.map((r) => [r, nextPosition(claiming, r)])), [claiming])
  const full = allFull(claiming)

  const doClaim = (region, simeon = false) => {
    if (!current) return
    const r = claimFor(session, current, region, { simeon })
    if (!r.ok) return
    update(() => r.session)
    setLast({ student: current, ...r.assignment })
  }
  const doRefuse = () => {
    if (!current) return
    const r = refuseFor(session, current)
    if (r.ok) { update(() => r.session); setLast({ student: current, refused: true }) }
  }
  const doUndo = () => { update((s) => undoClaim(s)); setLast(null) }

  // Keyboard: the region's letter claims it, 7 takes St Simeon, R refuses, U undoes.
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (KEYS[k] && next[KEYS[k]] !== null) { e.preventDefault(); doClaim(KEYS[k]) }
      else if (k === '7') { e.preventDefault(); doClaim('H', true) }
      else if (k === 'r') { e.preventDefault(); doRefuse() }
      else if (k === 'u') { e.preventDefault(); doUndo() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const claims = claiming.assignments.map((a) => ({ ...a, faction: character(a.characterId)?.faction }))
  const overlay = useMemo(() => claimsOverlay({ claims, next, capacity: claiming.capacity }), [claims, next, claiming.capacity])
  const queue = session.order.filter((id) => !session.claimLog.some((c) => c.student === id)).slice(1, 7)

  if (!session.students.length) {
    return (
      <section className="gm-screen">
        <header className="gm-head"><div><span className="rubric">Step 3</span><h2 className="display">Claiming</h2></div></header>
        <p className="gm-note">No one is in the class yet. <button type="button" className="linklike dark" onClick={() => go('class')}>Add the class first.</button></p>
      </section>
    )
  }

  return (
    <section className="gm-screen claim">
      <div className="claim-stage">
        {view === 'map'
          ? <ConsoleMap overlay={overlay} tint={0.12} onRegion={(k) => doClaim(k)} canPick={(k) => Boolean(current) && next[k] !== null} label={`Plan of the city with ${claims.length} claims`} />
          : <JoinBoard session={session} claiming={claiming} />}
        <div className="claim-switch seg" role="group" aria-label="Show">
          <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}>The map</button>
          <button type="button" aria-pressed={view === 'codes'} onClick={() => setView('codes')}>All join codes</button>
        </div>
        <div className="claim-full"><FullScreen /></div>
      </div>

      <aside className="claim-rail">
        {last && !last.refused && (
          <div className="joincard vellum ink-frame" role="status" aria-live="polite">
            <span className="rubric">{studentName(session, last.student)}</span>
            <span className="joincard-place">{regionNames[last.region]}, {last.position === 7 ? 'the St Simeon path' : `place ${last.position}`}</span>
            <span className="joincard-code tally">{last.joinCode}</span>
            <span className="meta">Join code: open the student page and type this in.</span>
          </div>
        )}
        {last?.refused && <div className="joincard vellum ink-frame" role="status"><span className="rubric">{studentName(session, last.student)}</span><span className="joincard-place">refuses to take part in the sack.</span></div>}

        {current ? (
          <div className="now vellum ink-frame">
            <span className="rubric">Now choosing &middot; <span className="tally">{session.claimLog.length + 1}</span> of <span className="tally">{session.students.length}</span></span>
            <div className="now-name display">
              <span className="swatch big" style={{ background: factionOf(ch.faction).field }} aria-hidden="true" />
              {studentName(session, current)}
            </div>
            <span className="meta">{ch.faction} &middot; fama <span className="tally">{st.fama}</span></span>
            <div className="region-buttons">
              {REGIONS.map((r) => {
                const p = next[r]
                const place = p && placeOf(r, p)
                return (
                  <button key={r} type="button" className="region-button" disabled={p === null} onClick={() => doClaim(r)} aria-keyshortcuts={r.toLowerCase()}>
                    <span className="display region-name">{regionNames[r]}</span>
                    <span className="meta">{p === null ? 'Full' : <>{full ? 'Again, ' : ''}place <span className="tally">{p}</span>: {place.title}</>}</span>
                  </button>
                )
              })}
              <button type="button" className="region-button simeon" onClick={() => doClaim('H', true)} aria-keyshortcuts="7">
                <span className="display region-name">St Simeon</span>
                <span className="meta">The Golden Horn&rsquo;s seventh path: takes no place; any number may go</span>
                <span className="meta short-note">no place; any number</span>
              </button>
            </div>
            <div className="gm-toolbar">
              <button type="button" className="quill-button" onClick={doRefuse} aria-keyshortcuts="r">Refuses to sack</button>
              <button type="button" className="quill-button" onClick={doUndo} disabled={!session.claimLog.length} aria-keyshortcuts="u">Undo last</button>
            </div>
            <p className="meta keys">Keys: P B G S H claim a region &middot; 7 St Simeon &middot; R refuses &middot; U undo &middot; F full screen</p>
          </div>
        ) : (
          <div className="now vellum ink-frame">
            <span className="rubric">Claiming is done</span>
            <p>Every student has a place or has refused. Students now play on their phones and bring back a result code.</p>
            <div className="gm-toolbar">
              <button type="button" className="quill-button rubricated" onClick={() => go('codes')}>Collect the codes</button>
              <button type="button" className="quill-button" onClick={() => go('print')}>Print join slips</button>
              <button type="button" className="quill-button" onClick={doUndo}>Undo last</button>
            </div>
          </div>
        )}

        {queue.length > 0 && (
          <div className="queue">
            <span className="rubric">Then</span>
            <ol>{queue.map((id) => <li key={id}><span className="swatch" style={{ background: factionOf(character(session.students.find((s) => s.id === id).characterId).faction).field }} aria-hidden="true" /> {studentName(session, id)}</li>)}</ol>
          </div>
        )}
      </aside>
    </section>
  )
}

/** Every join code so far, large, for the class to read off the projector. */
function JoinBoard({ session, claiming }) {
  const rows = session.order.map((id) => ({ id, a: claiming.assignments.find((x) => x.student === id), refused: claiming.refused.includes(id) })).filter((r) => r.a || r.refused)
  return (
    <div className="joinboard">
      {rows.length === 0 && <p className="meta">No one has claimed yet.</p>}
      <ul>
        {rows.map(({ id, a, refused }) => (
          <li key={id}>
            <span className="jb-name">{studentName(session, id)}</span>
            {refused ? <span className="meta">refused</span> : <><span className="meta">{regionNames[a.region]} {a.position === 7 ? 'St Simeon' : a.position}</span><span className="tally jb-code">{a.joinCode}</span></>}
          </li>
        ))}
      </ul>
    </div>
  )
}
