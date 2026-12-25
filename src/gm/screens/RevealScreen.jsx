/**
 * The reveal, on the projector, in the IM's order ("Narrating the Sack"): the
 * four qualities as bands, the deeds worth telling (by faction, never by
 * name), the silver against what Venice is owed, and then the class's sack
 * drawn on the city. Nefas is never shown here.
 */
import { useMemo, useState } from 'react'
import { qualityTally, venice, notableDeeds, resultsOf, progressOf, QUALITIES } from '../../core/index.js'
import { content, roster, REGIONS, regionNames, QUALITY_COLOURS, factionOf } from '../store.js'
import ConsoleMap from '../ConsoleMap.jsx'
import { revealOverlay } from '../overlays.js'
import { aggregate } from '../derive.js'

/* What each quality means in the city, for the narration. The band words are the IM's. */
const MEANING = {
  Violence: 'Crusaders turned their swords on the Greeks of the city',
  Piety: 'Crusaders showed mercy, kept their oaths, or knelt where others looted',
  Plunder: 'Houses, palaces and shops were stripped of what could be carried',
  Sacrilege: 'Churches, altars and relics were despoiled',
}
const SAY = {
  scarce: (q) => `${q} was scarce.`,
  occasional: (q) => `${q} was occasional.`,
  common: (q) => `${q} was common.`,
  widespread: (q) => `${q} was widespread.`,
  overwhelming: (q) => `${q} was overwhelming.`,
  legendary: (q) => `${q} was legendary: the city will remember it.`,
}

const STEPS = ['qualities', 'deeds', 'silver', 'city']
const STEP_LABEL = { qualities: 'The four qualities', deeds: 'Deeds worth telling', silver: 'The silver', city: 'The city after' }

/** Notable deeds, told once each with how many did them and from which factions. */
function groupDeeds(deeds) {
  const m = new Map()
  for (const d of deeds) {
    const k = `${d.sceneId}|${d.choice}`
    const g = m.get(k) ?? { ...d, factions: [] }
    g.factions.push(d.faction)
    m.set(k, g)
  }
  return [...m.values()]
}

const COUNT = ['No one', 'One crusader', 'Two crusaders', 'Three crusaders', 'Four crusaders', 'Five crusaders', 'Six crusaders']
const who = (factions) => {
  const n = factions.length
  const tally = Object.entries(factions.reduce((a, f) => ({ ...a, [f]: (a[f] ?? 0) + 1 }), {}))
  return { head: COUNT[n] ?? `${n} crusaders`, factions: tally }
}

export default function RevealScreen({ session }) {
  const [step, setStep] = useState(0)
  const [deed, setDeed] = useState(0)
  const [numbers, setNumbers] = useState(false)
  const { results } = useMemo(() => resultsOf(session, content, roster), [session])
  const progress = progressOf(session)
  const classSize = session.students.length
  const tally = useMemo(() => qualityTally(content, results, classSize), [results, classSize])
  const v = useMemo(() => venice(results, classSize), [results, classSize])
  const deeds = useMemo(() => groupDeeds(notableDeeds(content, results, roster)), [results])
  const agg = useMemo(() => aggregate(results), [results])
  const overlay = useMemo(() => revealOverlay(agg), [agg])
  const tint = useMemo(() => (k) => 0.06 + agg.smoke[k] * 0.22, [agg])

  const key = STEPS[step]
  const missing = progress.missing.length + progress.unclaimed.length

  return (
    <section className="gm-screen reveal">
      <nav className="reveal-steps" aria-label="The narration">
        {STEPS.map((k, i) => (
          <button key={k} type="button" aria-current={i === step ? 'step' : undefined} className={i === step ? 'on' : ''} onClick={() => setStep(i)}>
            <span className="tally">{i + 1}</span> {STEP_LABEL[k]}
          </button>
        ))}
        {missing > 0 && <span className="meta warn-inline">{results.length} of {classSize - progress.refused} codes in</span>}
      </nav>

      {key === 'qualities' && (
        <div className="reveal-body">
          <h2 className="display reveal-title">The sack of Constantinople</h2>
          <div className="qualities">
            {tally.map((q) => (
              <div key={q.quality} className="quality vellum ink-frame" style={{ borderTopColor: QUALITY_COLOURS[q.quality] }}>
                <span className="display quality-name" style={{ color: QUALITY_COLOURS[q.quality] }}>{q.quality}</span>
                <span className="display quality-band">{q.label}</span>
                <span className="quality-meaning">{MEANING[q.quality]}.</span>
                <span className="quality-say">{SAY[q.label](q.quality)}</span>
                {numbers && <span className="meta tally">{q.count} of {classSize} ({Math.round(q.pct)}%)</span>}
              </div>
            ))}
          </div>
          <label className="gm-check"><input type="checkbox" checked={numbers} onChange={(e) => setNumbers(e.target.checked)} /> Show the counts (the IM speaks in bands)</label>
        </div>
      )}

      {key === 'deeds' && (
        <div className="reveal-body">
          {deeds.length === 0 ? <p className="reveal-lede">No deed stands out from the rest.</p> : (() => {
            const d = deeds[Math.min(deed, deeds.length - 1)]
            const w = who(d.factions)
            return (
              <article className="deed vellum ink-frame" aria-live="polite">
                <span className="rubric">{d.scene} &middot; deed <span className="tally">{Math.min(deed, deeds.length - 1) + 1}</span> of <span className="tally">{deeds.length}</span></span>
                <p className="deed-who display">
                  {w.head}
                  <span className="deed-factions">
                    {w.factions.map(([f, n]) => <span key={f}><span className="swatch" style={{ background: factionOf(f).field }} aria-hidden="true" />{f}{n > 1 ? ` ×${n}` : ''}</span>)}
                  </span>
                </p>
                <p className="deed-choice">{d.choice}</p>
                <p className="deed-outcome">{d.outcome}</p>
              </article>
            )
          })()}
          {deeds.length > 1 && (
            <div className="gm-toolbar center">
              <button type="button" className="quill-button" disabled={deed === 0} onClick={() => setDeed(deed - 1)}>Previous deed</button>
              <button type="button" className="quill-button" disabled={deed >= deeds.length - 1} onClick={() => setDeed(deed + 1)}>Next deed</button>
            </div>
          )}
        </div>
      )}

      {key === 'silver' && (
        <div className="reveal-body">
          <div className="silver vellum ink-frame">
            <span className="rubric">The common stock</span>
            <p className="silver-head display">{v.paid ? 'Venice is paid in full' : 'Venice is not paid'}</p>
            <div className="silver-bar" role="img" aria-label={`${v.turnedIn} marks handed in of ${v.threshold} needed`}>
              <div className="silver-fill" style={{ width: `${Math.min(100, (v.turnedIn / Math.max(1, v.threshold)) * 100)}%` }} />
              <div className="silver-mark" style={{ left: '100%' }} />
            </div>
            <p className="silver-line"><span className="tally">{v.turnedIn.toLocaleString('en-US')}</span> marks were brought to the churches, against <span className="tally">{v.threshold.toLocaleString('en-US')}</span> owed to Venice, a hundred for every crusader.</p>
            {!v.paid && <p className="silver-line">The host is <span className="tally">{v.shortfall.toLocaleString('en-US')}</span> marks short.</p>}
            <p className="silver-line meta">Crusaders carried away <span className="tally">{v.kept.toLocaleString('en-US')}</span> marks that never reached the common stock.</p>
          </div>
        </div>
      )}

      {key === 'city' && (
        <div className="reveal-city">
          <ConsoleMap overlay={overlay} tint={tint} label={`The class's sack: ${results.length} routes through the city`} />
          <div className="reveal-legend vellum ink-frame">
            <span className="rubric">The city after</span>
            {QUALITIES.map((q) => <span key={q}><span className="swatch" style={{ background: QUALITY_COLOURS[q] }} aria-hidden="true" />{q}</span>)}
            <span><span className="swatch round" style={{ background: '#c9a227' }} aria-hidden="true" />A prize taken</span>
            <span className="meta">Each mark is a place; its size, how many came; its ring, what they did. Smoke rises where violence and sacrilege ran highest.</span>
            <ul className="region-summary">
              {REGIONS.map((r) => <li key={r}><span className="display">{regionNames[r]}</span> <span className="meta">{agg.smoke[r] >= 0.5 ? 'burned and broken' : agg.smoke[r] >= 0.25 ? 'scarred' : results.some((x) => x.region === r) ? 'stripped, but standing' : 'untouched'}</span></li>)}
            </ul>
          </div>
        </div>
      )}

      <div className="reveal-nav">
        <button type="button" className="quill-button" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</button>
        {step < STEPS.length - 1 && <button type="button" className="quill-button rubricated" onClick={() => setStep(step + 1)}>Next: {STEP_LABEL[STEPS[step + 1]]}</button>}
      </div>
    </section>
  )
}
