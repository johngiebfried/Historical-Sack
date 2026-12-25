/**
 * The instructor's console: one class's sack from roster to endgame.
 *
 * The session is saved to this browser after every change. "Save to file"
 * writes it out, so a sack can continue on another day or computer.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { newSession, readSession, progressOf } from '../core/index.js'
import { roster, isDraft, storage, download, slug } from './store.js'
import ClassScreen from './screens/ClassScreen.jsx'
import OrderScreen from './screens/OrderScreen.jsx'
import ClaimScreen from './screens/ClaimScreen.jsx'
import CodesScreen from './screens/CodesScreen.jsx'
import RevealScreen from './screens/RevealScreen.jsx'
import EndgameScreen from './screens/EndgameScreen.jsx'
import PrintScreen from './screens/PrintScreen.jsx'

const STEPS = [
  { key: 'class', label: 'Class', Screen: ClassScreen },
  { key: 'order', label: 'Sack order', Screen: OrderScreen },
  { key: 'claim', label: 'Claiming', Screen: ClaimScreen, projector: true },
  { key: 'codes', label: 'Codes', Screen: CodesScreen },
  { key: 'reveal', label: 'The sack', Screen: RevealScreen, projector: true },
  { key: 'endgame', label: 'Endgame', Screen: EndgameScreen, private: true },
  { key: 'print', label: 'Print', Screen: PrintScreen },
]

export default function App() {
  const [session, setSession] = useState(() => storage.load() ?? newSession())
  const [saved, setSaved] = useState(true)
  const [message, setMessage] = useState('')
  const fileRef = useRef(null)

  const update = useCallback((fn) => {
    setSession((s) => {
      const next = fn(s)
      if (next !== s) setSaved(storage.save(next))
      return next
    })
  }, [])
  const go = useCallback((stage) => update((s) => ({ ...s, stage })), [update])

  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => setMessage(''), 6000)
    return () => clearTimeout(t)
  }, [message])

  const step = STEPS.find((s) => s.key === session.stage) ?? STEPS[0]
  const progress = progressOf(session)
  const badge = {
    class: progress.classSize || null,
    claim: progress.classSize ? `${progress.claimed + progress.refused}/${progress.classSize}` : null,
    codes: progress.claimed ? `${progress.received}/${progress.claimed}` : null,
  }

  const saveFile = () => {
    const date = new Date().toISOString().slice(0, 10)
    download(`sack-${slug(session.title)}-${date}.json`, JSON.stringify(session, null, 1))
    setMessage('Saved to a file. Open it here on any computer to carry on.')
  }
  const openFile = async (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    const r = readSession(await f.text(), roster)
    if (!r.ok) { setMessage(r.message); return }
    if (session.students.length && !window.confirm('Replace the class open now with the one in this file?')) return
    update(() => r.session)
    setMessage(`Opened ${r.session.title || 'the saved class'}.`)
  }
  const fresh = () => {
    if (session.students.length && !window.confirm('Start a new class? The one open now is lost unless you have saved it to a file.')) return
    update(() => newSession())
  }

  const { Screen } = step
  return (
    <div className={`gm ${step.projector ? 'is-projector' : ''}`}>
      <header className="gm-bar">
        <span className="display gm-title"><span className="gm-title-long">The Sack of Constantinople </span><span className="gm-title-short" aria-hidden="true">The Sack </span><span className="gm-sub">instructor&rsquo;s console</span></span>
        <nav className="gm-steps" aria-label="Steps">
          {STEPS.map((s, i) => (
            <button key={s.key} type="button" className={s.key === step.key ? 'on' : ''} aria-current={s.key === step.key ? 'page' : undefined} onClick={() => go(s.key)}>
              <span className="tally">{i + 1}</span> {s.label}{badge[s.key] != null && <span className="badge tally">{badge[s.key]}</span>}{s.private && <span className="sr-only"> (instructor only)</span>}
            </button>
          ))}
        </nav>
        <div className="gm-file">
          <button type="button" className="linklike" onClick={saveFile}>Save to file</button>
          <button type="button" className="linklike" onClick={() => fileRef.current?.click()}>Open a file</button>
          <button type="button" className="linklike" onClick={fresh}>New class</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={openFile} />
          {!saved && <span className="warn-inline" role="alert">This browser is not saving: use Save to file.</span>}
        </div>
      </header>
      {isDraft && <div className="draft">Draft content: not yet approved for class use</div>}
      {message && <div className="gm-message" role="status">{message}</div>}
      <main className="gm-main">
        <Screen session={session} update={update} go={go} />
      </main>
    </div>
  )
}
