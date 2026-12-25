/**
 * The console check, proved able to fail. Each mutant breaks the instructor's
 * console in a scratch copy, builds it, and runs check-console (QUICK)
 * against it; the check must fail. An unbroken copy goes first as the control.
 * The rules under the console (order, claiming, codes, tally) have their own
 * mutants in check-mutants; these break the console itself.
 *
 *   node scripts/check-console-mutants.mjs
 *
 * Local only, like check-console. Takes several minutes.
 */
import { once, runMutants } from './lib/browser-mutants.mjs'

const MUTANTS = [
  ["a doubled character's two players merged on the endgame sheet", 'src/gm/screens/EndgameScreen.jsx', once(', (r) => studentName(session, r.student))', ')')],
  ['the debrief reads out the source note', 'src/gm/screens/RevealScreen.jsx', once("{q.gloss ?? 'There is no note for this place yet.'}", '{q.source}')],
  ['the city card shows the whole sack from its first page', 'src/gm/screens/RevealScreen.jsx', once('const layers = place ? ALL_LAYERS : PAGES[page].layers', 'const layers = ALL_LAYERS')],
  ['the clicker skips the city card\'s pages', 'src/gm/screens/RevealScreen.jsx', once("else if (key === 'city' && page < PAGES.length - 1) { setPage(page + 1); setTucked(false) }", '')],
  ['the city stays under the card', 'src/gm/screens/RevealScreen.jsx', once('<ConsoleMap padRight={cardRoom}', '<ConsoleMap padRight={0}')],
  ['a click on the map opens no place', 'src/gm/ConsoleMap.jsx', once('if (onPlace) { const id = placeFrom(e); if (id) onPlace(id); return }', 'if (onPlace) return')],
  ['endgame nefas over the codes in, not the class', 'src/gm/screens/EndgameScreen.jsx', once('endgameBlock(content, results, roster, session.students.length,', 'endgameBlock(content, results, roster, results.length,')],
  ['reveal bands over the codes in, not the class', 'src/gm/screens/RevealScreen.jsx', once('const classSize = session.students.length', 'const classSize = results.length')],
  ['the reveal shows nefas', 'src/gm/screens/RevealScreen.jsx', once('<span className="rubric">The common stock</span>', '<span className="rubric">The common stock, nefas {results.reduce((s, r) => s + r.nefas, 0)}</span>')],
  ['the S key claims the Golden Horn', 'src/gm/screens/ClaimScreen.jsx', once("s: 'S'", "s: 'H'")],
  ['St Simeon takes an ordinary place', 'src/gm/screens/ClaimScreen.jsx', once('onClick={() => doClaim(\'H\', true)}', "onClick={() => doClaim('H')}")],
  ['typed fama not kept', 'src/gm/screens/ClassScreen.jsx', once('updateStudent(s, st.id, { fama: v })', 'updateStudent(s, st.id, { fama: st.fama })')],
  ['refused codes cleared from the box', 'src/gm/screens/CodesScreen.jsx', once('if (r.report.length && r.report.every((x) => x.ok)) setText(\'\')', "if (true) setText('')")],
  ['the class not saved in the browser', 'src/gm/App.jsx', once('if (next !== s) setSaved(storage.save(next))', 'if (next !== s) setSaved(true)')],
  ['a file opened without checking it', 'src/gm/App.jsx', once('const r = readSession(await f.text(), roster)', 'const r = { ok: true, session: JSON.parse(await f.text()) }')],
  ['kept shown as handed in', 'src/gm/screens/EndgameScreen.jsx', once("kept: r?.kept ?? ''", "kept: r?.silver ?? ''")],
  ['the CSV drops a student', 'src/gm/screens/EndgameScreen.jsx', once('const body = rows.map(', 'const body = rows.slice(1).map(')],
  ['no join slip for St Simeon', 'src/gm/screens/PrintScreen.jsx', once('.filter((r) => r.a)', '.filter((r) => r.a && r.a.position !== 7)')],
  ['no offline worker', 'src/gm/main.jsx', once('\nkeepOffline()\n', '\n')],
  ['a student named on a deed', 'src/gm/screens/RevealScreen.jsx', once('<p className="deed-choice">{d.choice}</p>', '<p className="deed-choice">{d.choice} ({roster.find((c) => c.faction === d.faction)?.name})</p>')],
]

runMutants({ suite: 'check-console-mutants', tag: 'console', script: 'check-console.mjs', mutants: MUTANTS, timeout: 400000 })
