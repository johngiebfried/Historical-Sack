/**
 * The reveal, on the projector, in the IM's order ("Narrating the Sack"): the
 * four qualities as bands, the deeds worth telling (by faction, never by
 * name), the silver against what Venice is owed, and then the class's sack
 * drawn on the city. Nefas is never shown here.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { qualityTally, venice, notableDeeds, resultsOf, progressOf, QUALITIES } from '../../core/index.js'
import { content, roster, map, REGIONS, regionNames, QUALITY_COLOURS, factionOf } from '../store.js'
import ConsoleMap from '../ConsoleMap.jsx'
import { revealOverlay } from '../overlays.js'
import { aggregate } from '../derive.js'
import FullScreen from '../FullScreen.jsx'
import { drawVignette } from '../../play/draw/vignettes.js'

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

/*
 * The city after, told as a card that steps over the map: each page adds one
 * layer, so the class sees the city as it stood, then what they did to it.
 */
const PAGES = [
  { key: 'before', title: 'Before the sack', layers: [] },
  { key: 'routes', title: 'Every way from the breach', layers: ['routes'] },
  { key: 'marks', title: 'What was done, place by place', layers: ['routes', 'marks'] },
  { key: 'smoke', title: 'Where the city burned again', layers: ['routes', 'marks', 'smoke'] },
  { key: 'refugees', title: 'The road to the Golden Gate', layers: ['routes', 'marks', 'smoke', 'refugees'] },
  { key: 'places', title: 'What the sources say', layers: ['routes', 'marks', 'smoke', 'refugees'] },
]
const ALL_LAYERS = PAGES[PAGES.length - 1].layers
/** Every place in the city, region by region, for stepping through in the debrief. */
const PLACE_ORDER = REGIONS.flatMap((r) => content.data.questions.filter((q) => q.region === r).map((q) => q.id))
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
  const [turned, setTurned] = useState(0)
  // The city step: which page of the card, the place whose gloss is open ('' for none), and whether the card is tucked away.
  const [page, setPage] = useState(0)
  const [place, setPlace] = useState('')
  const [tucked, setTucked] = useState(false)
  // The card's width, so the map can keep the city clear of it (the card is clamp(320px, 30vw, 470px) wide, 16px in from the edge).
  const [vw, setVw] = useState(() => (typeof window === 'undefined' ? 1280 : window.innerWidth))
  useEffect(() => {
    const onResize = () => setVw(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const cardRoom = vw > 900 && !tucked ? Math.min(470, Math.max(320, vw * 0.3)) + 32 : 0
  const { results } = useMemo(() => resultsOf(session, content, roster), [session])
  const progress = progressOf(session)
  const classSize = session.students.length
  const tally = useMemo(() => qualityTally(content, results, classSize), [results, classSize])
  const v = useMemo(() => venice(results, classSize), [results, classSize])
  const deeds = useMemo(() => groupDeeds(notableDeeds(content, results, roster)), [results])
  const agg = useMemo(() => aggregate(results), [results])
  const layers = place ? ALL_LAYERS : PAGES[page].layers
  const overlay = useMemo(() => revealOverlay({ ...agg, show: Object.fromEntries(['routes', 'marks', 'smoke', 'refugees'].map((l) => [l, layers.includes(l)])) }), [agg, layers])
  const smoky = layers.includes('smoke')
  const tint = useMemo(() => (smoky ? (k) => 0.06 + agg.smoke[k] * 0.22 : 0.06), [agg, smoky])

  const key = STEPS[step]
  const missing = progress.missing.length + progress.unclaimed.length

  // One press moves the narration on: the next card, the next deed, then the next step. A presentation clicker sends the same keys.
  const stepPlace = (d) => setPlace(PLACE_ORDER[(PLACE_ORDER.indexOf(place) + d + PLACE_ORDER.length) % PLACE_ORDER.length])
  const forward = () => {
    if (key === 'qualities' && turned < tally.length) setTurned(turned + 1)
    else if (key === 'deeds' && deed < deeds.length - 1) setDeed(deed + 1)
    else if (key === 'city' && place) stepPlace(1)
    else if (key === 'city' && page < PAGES.length - 1) { setPage(page + 1); setTucked(false) }
    else if (step < STEPS.length - 1) setStep(step + 1)
  }
  const back = () => {
    if (key === 'deeds' && deed > 0) setDeed(deed - 1)
    else if (key === 'qualities' && turned > 0) setTurned(turned - 1)
    else if (key === 'city' && place) stepPlace(-1)
    else if (key === 'city' && page > 0) { setPage(page - 1); setTucked(false) }
    else if (step > 0) setStep(step - 1)
  }
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.('select')) return // its arrows choose an option
      if (e.target.closest?.('input, textarea, button') && (e.key === ' ' || e.key === 'Enter')) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); forward() }
      else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); back() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <section className="gm-screen reveal">
      <nav className="reveal-steps" aria-label="The narration">
        {STEPS.map((k, i) => (
          <button key={k} type="button" aria-current={i === step ? 'step' : undefined} className={i === step ? 'on' : ''} onClick={() => setStep(i)}>
            <span className="tally">{i + 1}</span> {STEP_LABEL[k]}
          </button>
        ))}
        {missing > 0 && <span className="meta warn-inline">{results.length} of {classSize - progress.refused} codes in</span>}
        <span className="reveal-tools"><span className="meta">&rarr; or a clicker moves on</span><FullScreen /></span>
      </nav>

      {key === 'qualities' && (
        <div className="reveal-body">
          <h2 className="display reveal-title">The sack of Constantinople</h2>
          {/* One size for all four band words, set by the longest, so a bigger word never reads as a bigger share. */}
          <div className="qualities" style={{ '--chars': Math.max(...tally.map((q) => q.label.length)) }}>
            {tally.map((q, i) => (i < turned ? (
              <div key={q.quality} className="quality vellum ink-frame turned" style={{ borderTopColor: QUALITY_COLOURS[q.quality] }}>
                <span className="display quality-name" style={{ color: QUALITY_COLOURS[q.quality] }}>{q.quality}</span>
                <span className="display quality-band">{q.label}</span>
                <span className="quality-meaning">{MEANING[q.quality]}.</span>
                <span className="quality-say">{SAY[q.label](q.quality)}</span>
                {numbers && <span className="meta tally">{q.count} of {classSize} ({Math.round(q.pct)}%)</span>}
              </div>
            ) : (
              <button key={q.quality} type="button" className="quality quality-hidden ink-frame" style={{ borderTopColor: QUALITY_COLOURS[q.quality] }} onClick={() => setTurned(i + 1)} aria-label={`Turn the ${q.quality} card`}>
                <span className="display quality-name" style={{ color: QUALITY_COLOURS[q.quality] }}>{q.quality}</span>
                <span className="quality-seal" style={{ background: QUALITY_COLOURS[q.quality] }} aria-hidden="true" />
              </button>
            )))}
          </div>
          <div className="gm-toolbar center">
            {turned < tally.length && <button type="button" className="quill-button" onClick={() => setTurned(tally.length)}>Turn all four</button>}
            <label className="gm-check"><input type="checkbox" checked={numbers} onChange={(e) => setNumbers(e.target.checked)} /> Show the counts (the IM speaks in bands)</label>
          </div>
        </div>
      )}

      {key === 'deeds' && (
        <div className="reveal-body">
          {deeds.length === 0 ? <p className="reveal-lede">No deed stands out from the rest.</p> : (() => {
            const d = deeds[Math.min(deed, deeds.length - 1)]
            const w = who(d.factions)
            return (
              <article className="deed vellum ink-frame" aria-live="polite">
                <DeedPicture sceneId={d.sceneId} />
                <div className="deed-text">
                <span className="rubric">{d.scene} &middot; deed <span className="tally">{Math.min(deed, deeds.length - 1) + 1}</span> of <span className="tally">{deeds.length}</span></span>
                <p className="deed-who display">
                  {w.head}
                  <span className="deed-factions">
                    {w.factions.map(([f, n]) => <span key={f}><span className="swatch" style={{ background: factionOf(f).field }} aria-hidden="true" />{f}{n > 1 ? ` ×${n}` : ''}</span>)}
                  </span>
                </p>
                <p className="deed-choice">{d.choice}</p>
                <p className="deed-outcome">{d.outcome}</p>
                </div>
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
        <div className="reveal-city" data-layers={layers.join(' ')}>
          <ConsoleMap padRight={cardRoom} underlay={overlay} overlay={place ? ringAt(map.stops[place]) : null} onPlace={(id) => { setPlace(id); setTucked(false) }} tint={tint} label={`The class's sack: ${results.length} routes through the city`} />

          {tucked ? (
            <button type="button" className="quill-button city-untuck" onClick={() => setTucked(false)}>Show the card</button>
          ) : place ? (() => {
            const q = content.question(place)
            const n = PLACE_ORDER.indexOf(place)
            return (
              <div className="city-card vellum ink-frame place-gloss" data-testid="place-gloss" aria-live="polite">
                <span className="rubric">{regionNames[q.region]} &middot; {map.stops[q.id].label}</span>
                <p className="display place-title">{q.title}</p>
                <p className="place-text">{q.gloss ?? 'There is no note for this place yet.'}</p>
                <div className="card-foot">
                  <button type="button" className="quill-button" onClick={() => stepPlace(-1)} aria-label="Previous place">&lsaquo;</button>
                  <span className="meta"><span className="tally">{n + 1}</span> of <span className="tally">{PLACE_ORDER.length}</span></span>
                  <button type="button" className="quill-button" onClick={() => stepPlace(1)} aria-label="Next place">&rsaquo;</button>
                  <PlacePicker place={place} setPlace={setPlace} />
                  <button type="button" className="linklike dark" onClick={() => setPlace('')}>Close</button>
                </div>
              </div>
            )
          })() : (
            <div className="city-card vellum ink-frame" aria-live="polite">
              <span className="rubric">The city after &middot; <span className="tally">{page + 1}</span> of <span className="tally">{PAGES.length}</span></span>
              <p className="display card-title">{PAGES[page].title}</p>
              <CityPage page={PAGES[page].key} results={results} agg={agg} setPlace={setPlace} />
              <div className="card-foot">
                <button type="button" className="quill-button" disabled={page === 0} onClick={() => setPage(page - 1)}>Back</button>
                {page < PAGES.length - 1 && <button type="button" className="quill-button rubricated" onClick={() => setPage(page + 1)}>Next</button>}
                <button type="button" className="linklike dark" onClick={() => setTucked(true)}>Hide the card</button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="reveal-nav">
        <button type="button" className="quill-button" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</button>
        {step < STEPS.length - 1 && <button type="button" className="quill-button rubricated" onClick={() => setStep(step + 1)}>Next: {STEP_LABEL[STEPS[step + 1]]}</button>}
      </div>
    </section>
  )
}

/** A ring around the place being read, so the class can see where it is. */
function ringAt(stop) {
  return ({ ctx, X, Y, scale }) => {
    const r = Math.max(14, scale * 1.4)
    ctx.beginPath(); ctx.arc(X(stop.x), Y(stop.z), r, 0, Math.PI * 2)
    ctx.lineWidth = 4; ctx.strokeStyle = '#a32b25'; ctx.stroke()
    ctx.beginPath(); ctx.arc(X(stop.x), Y(stop.z), r + 5, 0, Math.PI * 2)
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(247,238,217,0.9)'; ctx.stroke()
  }
}

/** The scene's drawing, the same one the student saw on the leaf. */
function DeedPicture({ sceneId }) {
  const ref = useRef(null)
  useEffect(() => {
    const c = ref.current
    const draw = () => drawVignette(c, map.stops[sceneId]?.kind ?? 'house', sceneId.charCodeAt(2))
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(c)
    return () => ro.disconnect()
  }, [sceneId])
  return <canvas className="deed-picture" ref={ref} aria-hidden="true" />
}

/** One page of the city card: a few lines for the instructor to read out, and the key to what has just appeared. */
function CityPage({ page, results, agg, setPlace }) {
  if (page === 'before') {
    return (
      <p className="card-text">
        A third of the city was already ash before the crusaders broke in. Villehardouin counts three fires while the host lay before the walls, the worst of them in August 1203. The grey quarters are their burnt streets; smoke still rises from the fire set on the night of 12 April.
      </p>
    )
  }
  if (page === 'routes') {
    return <p className="card-text">Each faint red line is one crusader&rsquo;s way through the streets, from the breach in the Petrion wall to their places: <span className="tally">{results.length}</span> ways in all, and no names.</p>
  }
  if (page === 'marks') {
    return (
      <>
        <p className="card-text">Each mark is a place: its size, how many came; its ring, what they did there.</p>
        <div className="card-key">
          {QUALITIES.map((q) => <span key={q}><span className="swatch" style={{ background: QUALITY_COLOURS[q] }} aria-hidden="true" />{q}</span>)}
          <span><span className="swatch round" style={{ background: '#c9a227' }} aria-hidden="true" />A prize taken</span>
        </div>
      </>
    )
  }
  if (page === 'smoke') {
    return (
      <>
        <p className="card-text">Smoke rises where violence and sacrilege were the larger share of what was done.</p>
        <ul className="region-summary">
          {REGIONS.map((r) => {
            const came = results.filter((x) => x.region === r).length
            const word = !came ? 'untouched' : agg.smoke[r] >= 0.6 ? 'ravaged' : agg.smoke[r] >= 0.35 ? 'scarred' : 'stripped, but standing'
            return <li key={r}><span className="display">{regionNames[r]}</span> <span className="meta">{word}{came ? <>; <span className="tally">{came}</span> came</> : null}</span></li>
          })}
        </ul>
      </>
    )
  }
  if (page === 'refugees') {
    return <p className="card-text">The harsher the sack, the more households take the road out of the city by the Golden Gate, as Choniates and his family did, five days after the city fell.</p>
  }
  return (
    <>
      <p className="card-text">Click any place on the map to read what the sources say about it, or choose one here. The arrows then step from place to place.</p>
      <PlacePicker place="" setPlace={setPlace} />
    </>
  )
}

/** Every place in the city, by region, to open from a list. */
function PlacePicker({ place, setPlace }) {
  return (
    <select className="place-picker" value={place} onChange={(e) => setPlace(e.target.value)} aria-label="Read a place">
      <option value="">Choose a place</option>
      {REGIONS.map((r) => (
        <optgroup key={r} label={regionNames[r]}>
          {content.data.questions.filter((q) => q.region === r).map((q) => <option key={q.id} value={q.id}>{q.title}</option>)}
        </optgroup>
      ))}
    </select>
  )
}

