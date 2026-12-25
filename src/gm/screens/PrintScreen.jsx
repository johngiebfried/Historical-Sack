/**
 * The print set, made from the same data: join slips for the class, the
 * claiming and tally sheets, and the paper fallback (a leaf per place for
 * students, and the key with outcomes and values for the instructor).
 */
import { useMemo, useState } from 'react'
import { claimingOf } from '../../core/index.js'
import { content, REGIONS, regionNames, studentName, placeOf, sack } from '../store.js'

const SETS = [
  { key: 'slips', label: 'Join slips', note: 'One slip per student, with their place and join code. Cut along the lines.' },
  { key: 'claiming', label: 'Claiming sheet', note: 'Every place in the city, for claiming on paper if the projector fails.' },
  { key: 'tally', label: 'Tally sheet', note: 'For writing down result codes by hand.' },
  { key: 'leaves', label: 'Student leaves', note: 'The paper sack: each place’s three scenes with their choices, and the confession. No outcomes.' },
  { key: 'key', label: 'Instructor’s key', note: 'Every scene’s outcomes, marks, fama, nefas and prizes, and what the sources say. Not for students.' },
]

const studentPage = () => {
  try {
    return new URL('play.html', window.location.href).href.replace(/#.*$/, '')
  } catch {
    return 'play.html'
  }
}

function Slips({ session }) {
  const claiming = claimingOf(session)
  const rows = session.order.map((id) => ({ id, a: claiming.assignments.find((x) => x.student === id) })).filter((r) => r.a)
  if (!rows.length) return <p className="meta">No one has claimed yet: slips appear here once claiming starts.</p>
  const url = studentPage()
  return (
    <div className="slips">
      {rows.map(({ id, a }) => {
        const place = a.position === 7 ? { title: 'The St Simeon path' } : placeOf(a.region, a.position)
        return (
          <div className="slip" key={id}>
            <div className="slip-name">{studentName(session, id)}</div>
            <div>{regionNames[a.region]}, {a.position === 7 ? 'St Simeon' : `place ${a.position}`}: {place.title}</div>
            <div className="slip-code">{a.joinCode}</div>
            <div className="slip-url">{url}</div>
          </div>
        )
      })}
    </div>
  )
}

function ClaimingSheet() {
  return (
    <div>
      <h2>Claiming sheet</h2>
      <p>Call names in sack order. Each student names a region and takes its next open place. Once all thirty are taken, later students take place 6 of any region again. Anyone may take the St Simeon path instead.</p>
      {REGIONS.map((r) => (
        <table className="print-table" key={r}>
          <caption>{regionNames[r]}: {sack.regions[r].sub}</caption>
          <thead><tr><th>Place</th><th>Scene</th><th style={{ width: '45%' }}>Claimed by</th></tr></thead>
          <tbody>
            {[1, 2, 3, 4, 5, 6].map((p) => <tr key={p}><td>{p}</td><td>{placeOf(r, p).title}</td><td /></tr>)}
            {r === 'H' && <tr><td>7</td><td>St Simeon (any number)</td><td /></tr>}
          </tbody>
        </table>
      ))}
    </div>
  )
}

function TallySheet({ session }) {
  const claiming = claimingOf(session)
  const ids = session.order.length ? session.order : Array.from({ length: 30 }, (_, i) => `blank-${i}`)
  return (
    <div>
      <h2>Tally sheet</h2>
      <table className="print-table">
        <thead><tr><th>#</th><th>Student</th><th>Place</th><th style={{ width: '40%' }}>Result code</th></tr></thead>
        <tbody>
          {ids.map((id, i) => {
            const a = claiming.assignments.find((x) => x.student === id)
            return <tr key={id}><td>{i + 1}</td><td>{id.startsWith('blank') ? '' : studentName(session, id)}</td><td>{a ? `${a.region}${a.position}` : ''}</td><td /></tr>
          })}
        </tbody>
      </table>
    </div>
  )
}

function Leaves({ region }) {
  const regions = region === 'all' ? REGIONS : [region]
  return (
    <div>
      {regions.flatMap((r) => content.positions(r).map((p) => (
        <div className="leaf-print" key={`${r}${p}`}>
          <h2>{regionNames[r]}, {p === 7 ? 'the St Simeon path' : `place ${p}`}</h2>
          <p className="print-meta">{sack.regions[r].blurb}</p>
          {content.sequence(r, p).map((id, i) => {
            const q = content.question(id)
            return (
              <div className="scene-print" key={id}>
                <h3>{i + 1}. {q.title}</h3>
                <p>{q.prompt}</p>
                <ol className="choices-print">{q.choices.map((c) => <li key={c.key}><span className="box" /> <b>{c.key}.</b> {c.text}</li>)}</ol>
              </div>
            )
          })}
          <div className="scene-print">
            <h3>The collection</h3>
            <p>You swore on relics to bring all gold, silver and new cloth to the common stock. Write the marks you collected, and the marks you hand in.</p>
            <p>Collected: ________ &nbsp;&nbsp; Handed in: ________ &nbsp;&nbsp; Name: ____________________</p>
          </div>
        </div>
      )))}
    </div>
  )
}

function Key({ region }) {
  const regions = region === 'all' ? REGIONS : [region]
  return (
    <div>
      <h2>Instructor&rsquo;s key</h2>
      {regions.flatMap((r) => content.data.questions.filter((q) => q.region === r)).map((q) => (
        <div className="scene-print" key={q.id}>
          <h3>{q.id} &middot; {q.title}</h3>
          <table className="print-table">
            <thead><tr><th>Choice</th><th>Outcome</th><th>Marks</th><th>Fama</th><th>Nefas</th><th>Prize or card</th></tr></thead>
            <tbody>
              {q.choices.map((c) => (
                <tr key={c.key}>
                  <td><b>{c.key}</b>{c.quality ? ` · ${c.quality}` : ''}</td>
                  <td>{c.outcome}</td>
                  <td>{c.marks}</td><td>{c.fama}</td><td>{c.nefas}</td>
                  <td>{c.item ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {q.card && <p className="print-meta">Every player here also receives: {q.card.replace(/^Item card:\s*/, '')}</p>}
          {q.gloss && <p className="print-meta"><b>What the sources say</b> (read it to the student after they choose): {q.gloss}</p>}
        </div>
      ))}
    </div>
  )
}

export default function PrintScreen({ session }) {
  const [set, setSet] = useState('slips')
  const [region, setRegion] = useState('all')
  const info = SETS.find((s) => s.key === set)
  const body = useMemo(() => {
    if (set === 'slips') return <Slips session={session} />
    if (set === 'claiming') return <ClaimingSheet />
    if (set === 'tally') return <TallySheet session={session} />
    if (set === 'leaves') return <Leaves region={region} />
    return <Key region={region} />
  }, [set, region, session])

  return (
    <section className="gm-screen print">
      {set === 'key' && <div className="gm-private" role="note">Instructor only: the key shows nefas.</div>}
      <header className="gm-head">
        <div>
          <span className="rubric">Step 7</span>
          <h2 className="display">Print</h2>
        </div>
        <p className="gm-lede">{info.note}</p>
      </header>
      <div className="gm-toolbar">
        <div className="seg" role="group" aria-label="What to print">
          {SETS.map((s) => <button key={s.key} type="button" aria-pressed={s.key === set} onClick={() => setSet(s.key)}>{s.label}</button>)}
        </div>
        {(set === 'leaves' || set === 'key') && (
          <select aria-label="Which region" value={region} onChange={(e) => setRegion(e.target.value)}>
            <option value="all">All regions</option>
            {REGIONS.map((r) => <option key={r} value={r}>{regionNames[r]}</option>)}
          </select>
        )}
        <button type="button" className="quill-button rubricated" onClick={() => window.print()}>Print</button>
      </div>
      <div className="print-area">{body}</div>
    </section>
  )
}
