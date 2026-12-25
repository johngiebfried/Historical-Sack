/**
 * The instructor's sheet, not for the projector: the endgame numbers, who
 * holds what, and each student's sack for the fama ledger. Copy it, or take
 * it away as a file.
 */
import { useMemo, useState } from 'react'
import { endgameBlock, resultsOf, progressOf, claimingOf } from '../../core/index.js'
import { content, roster, regionNames, character, studentName, download, slug } from '../store.js'
import { endgameText } from '../derive.js'

const csvCell = (v) => {
  const s = String(v ?? '')
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export default function EndgameScreen({ session }) {
  const [copied, setCopied] = useState('')
  const { results, broken } = useMemo(() => resultsOf(session, content, roster), [session])
  const progress = progressOf(session)
  const e = useMemo(() => endgameBlock(content, results, roster, session.students.length, (r) => studentName(session, r.student)), [results, session])
  const claiming = useMemo(() => claimingOf(session), [session])

  const rows = session.order.map((id) => {
    const st = session.students.find((s) => s.id === id)
    const ch = character(st.characterId)
    const r = results.find((x) => x.student === id)
    const a = claiming.assignments.find((x) => x.student === id)
    const refused = claiming.refused.includes(id)
    return {
      id,
      name: studentName(session, id),
      faction: ch.faction,
      place: refused ? 'refused' : a ? `${regionNames[a.region]} ${a.position === 7 ? 'St Simeon' : a.position}` : 'not claimed',
      fama: r ? (r.fama > 0 ? `+${r.fama}` : `${r.fama}`) : refused ? '0' : '',
      collected: r?.collected ?? '',
      silver: r?.silver ?? '',
      kept: r?.kept ?? '',
      nefas: r?.nefas ?? '',
      items: r ? r.items.map((it) => it.name.replace(/^Item card:\s*/, '').split(/[.(]/)[0].trim()).join('; ') : '',
      waiting: Boolean(a && !r),
    }
  })

  const text = endgameText(session, e, rows, progress)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied('Copied.')
    } catch {
      setCopied('Your browser would not copy; use the file instead.')
    }
  }
  const csv = () => {
    const head = ['Student', 'Faction', 'Place', 'Fama change', 'Collected', 'Handed in', 'Kept', 'Nefas', 'Prizes']
    const body = rows.map((r) => [r.name, r.faction, r.place, r.fama, r.collected, r.silver, r.kept, r.nefas, r.items].map(csvCell).join(','))
    download(`sack-${slug(session.title)}-students.csv`, [head.join(','), ...body].join('\n') + '\n', 'text/csv')
  }

  return (
    <section className="gm-screen endgame">
      <div className="gm-private" role="note">Instructor only. Not for the projector: this page shows nefas and names.</div>
      <header className="gm-head">
        <div>
          <span className="rubric">Step 6</span>
          <h2 className="display">The endgame</h2>
        </div>
        <p className="gm-lede">The numbers the Endgame Calculator and the Phase Four committees need, and each student&rsquo;s sack for your fama ledger.</p>
      </header>

      {!progress.complete && (
        <p className="gm-note warn">Not final: {progress.missing.length > 0 && <><span className="tally">{progress.missing.length}</span> codes still missing</>}{progress.missing.length > 0 && progress.unclaimed.length > 0 && ', '}{progress.unclaimed.length > 0 && <><span className="tally">{progress.unclaimed.length}</span> students not yet claimed</>}. These numbers will change.</p>
      )}
      {broken.length > 0 && <p className="gm-note warn">{broken.length} saved codes no longer read against the current scenes and are left out: {broken.map((b) => `${studentName(session, b.student)} (${b.code})`).join('; ')}.</p>}

      <div className="endgame-cards">
        <div className="vellum ink-frame big-number">
          <span className="rubric">Nefas for the endgame</span>
          <span className="tally huge">{e.endgameNefas}</span>
          <span className="meta">Class total <span className="tally">{e.nefasTotal >= 0 ? '+' : ''}{e.nefasTotal}</span>, per ten students over a class of <span className="tally">{progress.classSize}</span>, rounded, never below 0.</span>
        </div>
        <div className="vellum ink-frame big-number">
          <span className="rubric">Venice</span>
          <span className={`display ${e.venice.paid ? 'ok' : 'bad'}`} style={{ fontSize: '1.6rem' }}>{e.venice.paid ? 'Paid in full' : 'Not paid'}</span>
          <span className="meta"><span className="tally">{e.venice.turnedIn}</span> handed in of <span className="tally">{e.venice.threshold}</span> owed{!e.venice.paid && <>; <span className="tally">{e.venice.shortfall}</span> short</>}.</span>
        </div>
        <dl className="vellum ink-frame holders">
          <dt>Empress Margaret</dt><dd>{e.empress.join('; ') || 'free'}</dd>
          <dt>The patriarch</dt><dd>{e.patriarchTaken.join('; ') || 'not taken'}</dd>
          <dt>Niketas Choniates</dt><dd>{e.choniatesHeld.join('; ') || 'not held'}</dd>
          <dt>Relics</dt><dd>{e.relics.map((r) => `${r.item} (${r.holder})`).join('; ') || 'none'}</dd>
          <dt>Regalia</dt><dd>{e.regalia.map((r) => `${r.item} (${r.holder})`).join('; ') || 'none'}</dd>
          <dt>Houses and claims</dt><dd>{e.claims.map((r) => `${r.item} (${r.holder})`).join('; ') || 'none'}</dd>
          <dt>Votes</dt><dd>{e.votes.map((x) => `${x.holder}: +${x.votes} ${x.kind}`).join('; ') || 'none'}</dd>
        </dl>
      </div>

      <div className="gm-toolbar">
        <button type="button" className="quill-button rubricated" onClick={copy}>Copy as text</button>
        <button type="button" className="quill-button" onClick={csv}>Download the student table (CSV)</button>
        <span className="meta" role="status">{copied}</span>
      </div>

      <table className="gm-table endgame-table">
        <thead><tr><th scope="col">Student</th><th scope="col">Faction</th><th scope="col">Place</th><th scope="col">Fama</th><th scope="col">Collected</th><th scope="col">Handed in</th><th scope="col">Kept</th><th scope="col">Nefas</th><th scope="col">Prizes</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={r.waiting ? 'waiting' : ''}>
              <td>{r.name}</td><td>{r.faction}</td><td>{r.place}</td>
              <td className="tally">{r.fama}</td><td className="tally">{r.collected}</td><td className="tally">{r.silver}</td><td className="tally">{r.kept}</td><td className="tally">{r.nefas}</td>
              <td>{r.waiting ? <span className="meta">code not in</span> : r.items}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
