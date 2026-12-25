/** Collecting result codes: paste any number at once; each is checked, matched to its student, and reported. */
import { useMemo, useState } from 'react'
import { addCodes, removeCode, claimingOf, progressOf } from '../../core/index.js'
import { content, roster, regionNames, studentName } from '../store.js'

const KIND_LABEL = { added: 'Added', duplicate: 'Already in', replaced: 'Replaced', warning: 'Added, with a warning' }

export default function CodesScreen({ session, update, go }) {
  const [text, setText] = useState('')
  const [report, setReport] = useState([])
  const claiming = useMemo(() => claimingOf(session), [session])
  const progress = progressOf(session)

  const submit = (e) => {
    e.preventDefault()
    const r = addCodes(session, text, content, roster)
    update(() => r.session)
    setReport(r.report)
    if (r.report.length && r.report.every((x) => x.ok)) setText('')
    else setText(r.report.filter((x) => !x.ok).map((x) => x.input).join('\n'))
  }

  return (
    <section className="gm-screen">
      <header className="gm-head">
        <div>
          <span className="rubric">Step 4</span>
          <h2 className="display">The codes</h2>
        </div>
        <p className="gm-lede">Paste or type the result codes students send you, as many as you like at once, one per line or separated by spaces. Names and notes around them are ignored. Each code is checked as it comes in: a typo fails its check letter.</p>
      </header>

      <div className="codes-cols">
        <form className="gm-panel" onSubmit={submit}>
          <label htmlFor="codes-in" className="display">Result codes</label>
          <textarea id="codes-in" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={'05H2CCA-375-Q\nBoniface: 01G1ABA-200-K'} spellCheck="false" autoCapitalize="characters" />
          <div className="gm-toolbar">
            <button type="submit" className="quill-button rubricated" disabled={!text.trim()}>Add the codes</button>
            <span className="meta" role="status"><span className="tally">{progress.received}</span> of <span className="tally">{progress.claimed}</span> in{progress.refused ? <>, <span className="tally">{progress.refused}</span> refused</> : null}</span>
          </div>
          {report.length > 0 && (
            <ul className="intake-report" aria-label="What happened to each code">
              {report.map((r, i) => (
                <li key={i} className={r.ok ? (r.kind === 'warning' || r.kind === 'replaced' ? 'warn' : 'ok') : 'bad'}>
                  <span className="tally">{r.input}</span>
                  <span>{r.ok ? <>{KIND_LABEL[r.kind]}: {studentName(session, r.student)}.{r.kind !== 'added' && r.kind !== 'duplicate' ? ` ${r.message}` : ''}</> : r.message}</span>
                </li>
              ))}
            </ul>
          )}
          {progress.complete && (
            <p className="gm-note ok">Every code is in. <button type="button" className="linklike dark" onClick={() => go('reveal')}>Narrate the sack.</button></p>
          )}
        </form>

        <div>
          <table className="gm-table codes-table">
            <thead><tr><th scope="col">#</th><th scope="col">Student</th><th scope="col">Place</th><th scope="col">Code</th><th scope="col"><span className="sr-only">Remove</span></th></tr></thead>
            <tbody>
              {session.order.map((id, i) => {
                const a = claiming.assignments.find((x) => x.student === id)
                const refused = claiming.refused.includes(id)
                const code = session.codes[id]
                return (
                  <tr key={id} className={code ? 'in' : refused ? 'refused' : a ? 'waiting' : 'unclaimed'}>
                    <td className="tally">{i + 1}</td>
                    <td>{studentName(session, id)}</td>
                    <td>{refused ? <span className="meta">refused</span> : a ? <>{regionNames[a.region]} <span className="tally">{a.position === 7 ? 'St Simeon' : a.position}</span></> : <span className="meta">not yet claimed</span>}</td>
                    <td>{code ? <span className="tally">{code}</span> : a ? <span className="meta">waiting</span> : ''}</td>
                    <td>{code && <button type="button" className="linklike dark" onClick={() => update((s) => removeCode(s, id))} aria-label={`Remove the code for ${studentName(session, id)}`}>remove</button>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}
