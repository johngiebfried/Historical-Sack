/** Who is in the class, their fama now, and how far each got in the siege. */
import { useMemo, useState } from 'react'
import { TIERS, addStudent, removeStudent, updateStudent, setMode, parseClassList, applyClassList } from '../../core/index.js'
import { roster, factionOf, studentName } from '../store.js'

const FACTION_ORDER = ['Imperial', 'Venetian', 'N. French', 'Clerical', 'Indeterminate']

function Swatch({ faction }) {
  const f = factionOf(faction)
  return <span className="swatch" style={{ background: f.field, borderColor: f.mark === '#f2e8d4' ? 'rgba(0,0,0,0.4)' : f.mark }} aria-hidden="true" />
}

export default function ClassScreen({ session, update }) {
  const claiming = session.claimLog.length > 0
  const claimed = useMemo(() => new Set(session.claimLog.map((c) => c.student)), [session.claimLog])
  const byCharacter = useMemo(() => {
    const m = new Map()
    for (const s of session.students) m.set(s.characterId, [...(m.get(s.characterId) ?? []), s])
    return m
  }, [session.students])
  const n = session.students.length
  const [paste, setPaste] = useState('')
  const [openAtFirst] = useState(!n) // open for an empty class; after that the panel stays as the instructor leaves it
  const [pasted, setPasted] = useState(null)
  const readList = () => {
    const r = parseClassList(paste, roster)
    const a = applyClassList(session, r.entries, roster)
    update(() => a.session)
    setPasted({ ...r, added: a.added, updated: a.updated })
    setPaste([...r.ambiguous, ...r.unmatched].join('\n'))
  }

  const toggle = (id) => {
    const players = byCharacter.get(id) ?? []
    if (players.length) update((s) => players.reduceRight((acc, p) => removeStudent(acc, p.id), s))
    else update((s) => addStudent(s, id, roster))
  }
  const everyone = () => update((s) => roster.reduce((acc, c) => (acc.students.some((x) => x.characterId === c.id) ? acc : addStudent(acc, c.id, roster)), s))
  const nobody = () => update((s) => s.students.reduce((acc, st) => removeStudent(acc, st.id), s))

  return (
    <section className="gm-screen">
      <header className="gm-head">
        <div>
          <span className="rubric">Step 1</span>
          <h2 className="display">The class</h2>
        </div>
        <p className="gm-lede">Tick everyone playing in the sack, type each one&rsquo;s fama as it stands now, and say how far they got in the siege. The sack order follows from these (step 2).</p>
      </header>

      <div className="gm-toolbar">
        <label className="field-inline">
          <span>Class name</span>
          <input type="text" value={session.title} placeholder="e.g. HIST 210, spring" onChange={(e) => { const v = e.target.value; update((s) => ({ ...s, title: v })) }} />
        </label>
        <span className="gm-count"><span className="tally">{n}</span> in the sack</span>
        <button type="button" className="quill-button" onClick={everyone} disabled={claiming}>Add all 52</button>
        <button type="button" className="quill-button" onClick={nobody} disabled={claiming || !n}>Clear</button>
      </div>
      {claiming && <p className="gm-note">Claiming has begun. You can still add a late arrival or correct fama; to remove someone who has claimed, undo their claim first.</p>}

      <div className="gm-toolbar">
        <span className="meta">Large classes</span>
        <div className="seg" role="group" aria-label="Places per region">
          <button type="button" aria-pressed={session.mode === 'standard'} disabled={claiming} onClick={() => update((s) => setMode(s, 'standard'))}>Thirty places</button>
          <button type="button" aria-pressed={session.mode === 'multiplied'} disabled={claiming} onClick={() => update((s) => setMode(s, 'multiplied'))}>Each place once per thirty students</button>
        </div>
        <span className="meta">
          {session.mode === 'standard'
            ? n > 30 ? `With ${n} students, ${n - 30} will share position 6 once the thirty places are gone. The IM offers the other rule for very large classes.` : 'Once all thirty places are taken, later students take position 6 of any region again.'
            : `Every place can be taken ${Math.max(1, Math.ceil(n / 30))} times; position 1 fills that many times before position 2.`}
        </span>
      </div>

      <details className="gm-panel paste-class" open={openAtFirst}>
        <summary className="display">Paste the class from a spreadsheet</summary>
        <p>One student per line: the character&rsquo;s name (or the distinctive part, or the character number), then fama, and if you like how far they got in the siege: <i>entered 2</i>, <i>walls 1</i>, <i>shipwrecked</i>. Columns copied from a spreadsheet work as they are. A character named twice gets a second player. No one already ticked is removed.</p>
        <label className="sr-only" htmlFor="paste-class">Class list, one student per line</label>
        <textarea id="paste-class" rows={6} value={paste} onChange={(e) => { setPaste(e.target.value); setPasted(null) }} spellCheck="false"
                  placeholder={'Boniface of Montferrat\t10\tentered 2\nRobert of Clari, 3, walls 1\nHugh of Saint-Pol 6\nDandolo 9'} />
        <div className="gm-toolbar">
          <button type="button" className="quill-button" disabled={!paste.trim()} onClick={readList}>Read the list</button>
          {pasted && (
            <span className="meta" role="status">
              <span className="tally">{pasted.entries.length}</span> read: <span className="tally">{pasted.added}</span> added, <span className="tally">{pasted.updated}</span> updated.
            </span>
          )}
        </div>
        {pasted?.ambiguous.length > 0 && <p className="warn">Could be more than one character (give the full name): {pasted.ambiguous.join('; ')}</p>}
        {pasted?.unmatched.length > 0 && <p className="warn">Not on the roster: {pasted.unmatched.join('; ')}</p>}
      </details>

      <div className="roster">
        {FACTION_ORDER.map((faction) => (
          <div className="roster-group" key={faction}>
            <h3 className="display"><Swatch faction={faction} /> {faction}</h3>
            <table className="gm-table">
              <thead>
                <tr><th scope="col"><span className="sr-only">In the sack</span></th><th scope="col">Character</th><th scope="col">Fama</th><th scope="col">In the siege</th><th scope="col">Order</th><th scope="col"><span className="sr-only">More</span></th></tr>
              </thead>
              <tbody>
                {roster.filter((c) => c.faction === faction).map((c) => {
                  const players = byCharacter.get(c.id) ?? []
                  const rows = players.length ? players : [null]
                  return rows.map((st, i) => (
                    <tr key={st?.id ?? c.id} className={st ? 'on' : ''}>
                      <td>
                        {i === 0 && (
                          <input type="checkbox" aria-label={`${c.name} in the sack`} checked={players.length > 0}
                                 disabled={players.some((p) => claimed.has(p.id))} onChange={() => toggle(c.id)} />
                        )}
                      </td>
                      <td>{st ? studentName(session, st.id) : <span className="off">{c.name}</span>}</td>
                      <td>
                        {st && (
                          <input type="number" className="num" aria-label={`Fama of ${studentName(session, st.id)}`} value={st.fama}
                                 onChange={(e) => { const v = e.target.value; update((s) => updateStudent(s, st.id, { fama: v })) }} />
                        )}
                      </td>
                      <td>
                        {st && (
                          <select aria-label={`How far ${studentName(session, st.id)} got in the siege`} value={st.tier}
                                  onChange={(e) => { const v = e.target.value; update((s) => updateStudent(s, st.id, { tier: v, rank: v === 'inside' || v === 'walls' ? st.rank ?? 1 : null })) }}>
                            {TIERS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                          </select>
                        )}
                      </td>
                      <td>
                        {st && TIERS.find((t) => t.key === st.tier).ranked && (
                          <input type="number" className="num" min="1" aria-label={st.tier === 'inside' ? `Order in which ${studentName(session, st.id)} entered` : `Rank on the walls for ${studentName(session, st.id)}`}
                                 value={st.rank ?? ''} onChange={(e) => { const v = e.target.value; update((s) => updateStudent(s, st.id, { rank: v === '' ? null : Number(v) })) }} />
                        )}
                      </td>
                      <td>
                        {st && i === players.length - 1 && (
                          <button type="button" className="linklike" aria-label={`Another player as ${c.name}`} onClick={() => update((s) => addStudent(s, c.id, roster))}>+ player</button>
                        )}
                        {st && i > 0 && !claimed.has(st.id) && (
                          <button type="button" className="linklike" aria-label={`Remove ${studentName(session, st.id)}`} onClick={() => update((s) => removeStudent(s, st.id))}>remove</button>
                        )}
                      </td>
                    </tr>
                  ))
                })}
              </tbody>
            </table>
          </div>
        ))}
      </div>
      <p className="meta">&ldquo;Order&rdquo; is the order they got in, for those who entered the city, and their rank in the roll-off, for those who reached the walls (the IM has them roll again). Everyone else goes by fama.</p>
    </section>
  )
}
