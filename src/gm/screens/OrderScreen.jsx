/** The sack order: computed by the IM's rule, typed or pasted from the siege, and adjusted by hand. */
import { useState } from 'react'
import { TIERS, moveInOrder, resetOrder, parseOrder, applyOrder } from '../../core/index.js'
import { roster, character, factionOf, studentName } from '../store.js'

export default function OrderScreen({ session, update, go }) {
  const [paste, setPaste] = useState('')
  const [parsed, setParsed] = useState(null)
  const claimed = new Set(session.claimLog.map((c) => c.student))
  const tierOf = (id) => session.students.find((s) => s.id === id)?.tier
  const claiming = session.claimLog.length > 0

  if (!session.students.length) {
    return (
      <section className="gm-screen">
        <header className="gm-head"><div><span className="rubric">Step 2</span><h2 className="display">The sack order</h2></div></header>
        <p className="gm-note">No one is in the class yet. <button type="button" className="linklike dark" onClick={() => go('class')}>Add the class first.</button></p>
      </section>
    )
  }

  // A heading wherever the tier changes, unless the order has been arranged by hand.
  const heads = session.order.map((id, i) => (!session.orderEdited && (i === 0 || tierOf(id) !== tierOf(session.order[i - 1])) ? TIERS.find((t) => t.key === tierOf(id)).label : null))
  return (
    <section className="gm-screen">
      <header className="gm-head">
        <div>
          <span className="rubric">Step 2</span>
          <h2 className="display">The sack order</h2>
        </div>
        <p className="gm-lede">The IM&rsquo;s order: first the crusaders who entered the city, in the order they got in; then those who reached the walls; then everyone else by fama, highest first; the shipwrecked last. The last tier is the point, as the IM says: it reproduces Robert of Clari&rsquo;s complaint that the great lords took the best and left the poor knights little.</p>
      </header>

      <div className="order-cols">
        <div>
          <div className="gm-toolbar">
            <button type="button" className="quill-button" disabled={!session.orderEdited} onClick={() => update((s) => resetOrder(s))}>Back to the IM order</button>
            <span className="meta">{session.orderEdited ? 'Arranged by hand.' : 'Computed from step 1.'}</span>
          </div>
          <ol className="order-list">
            {session.order.map((id, i) => {
              const st = session.students.find((s) => s.id === id)
              const ch = character(st.characterId)
              const head = heads[i]
              return (
                <li key={id} className={claimed.has(id) ? 'done' : ''}>
                  {head && <div className="order-tier rubric">{head}</div>}
                  <div className="order-row">
                    <span className="tally order-n">{i + 1}</span>
                    <span className="swatch" style={{ background: factionOf(ch.faction).field }} aria-hidden="true" />
                    <span className="order-name">{studentName(session, id)}</span>
                    <span className="meta">{ch.faction} &middot; fama <span className="tally">{st.fama}</span></span>
                    <span className="order-move">
                      <button type="button" className="icon-button" aria-label={`Move ${studentName(session, id)} up`} disabled={i === 0 || claimed.has(id) || claimed.has(session.order[i - 1])} onClick={() => update((s) => moveInOrder(s, id, -1))}>&uarr;</button>
                      <button type="button" className="icon-button" aria-label={`Move ${studentName(session, id)} down`} disabled={i === session.order.length - 1 || claimed.has(id)} onClick={() => update((s) => moveInOrder(s, id, 1))}>&darr;</button>
                    </span>
                  </div>
                </li>
              )
            })}
          </ol>
        </div>

        <aside className="gm-panel">
          <h3 className="display">From the siege</h3>
          <p>The siege&rsquo;s results screen lists the sack order. Type or paste it here, one name per line; numbers and factions on the line are ignored. Character numbers work too.</p>
          <label className="sr-only" htmlFor="paste-order">Sack order, one per line</label>
          <textarea id="paste-order" rows={10} value={paste} disabled={claiming} onChange={(e) => { setPaste(e.target.value); setParsed(null) }}
                    placeholder={'1. Hugh of Saint-Pol\n2. Boniface of Montferrat\n3. Robert of Clari'} />
          <div className="gm-toolbar">
            <button type="button" className="quill-button" disabled={!paste.trim() || claiming} onClick={() => setParsed(parseOrder(paste, session, roster))}>Read it</button>
            {parsed && (
              <button type="button" className="quill-button rubricated" onClick={() => { update((s) => applyOrder(s, parsed.order)); setParsed(null); setPaste('') }}>
                Use this order
              </button>
            )}
          </div>
          {parsed && (
            <div className="parse-report" role="status">
              <p><span className="tally">{parsed.matched}</span> matched.{parsed.missing.length > 0 && <> <span className="tally">{parsed.missing.length}</span> not named; they follow in the IM order.</>}</p>
              {parsed.ambiguous.length > 0 && <p className="warn">Could be more than one student: {parsed.ambiguous.join('; ')}. Give the full name.</p>}
              {parsed.unmatched.length > 0 && <p className="warn">Not in this class: {parsed.unmatched.join('; ')}</p>}
            </div>
          )}
          {claiming && <p className="gm-note">Claiming has begun, so the order of those still waiting can only be moved by hand.</p>}
        </aside>
      </div>
    </section>
  )
}
