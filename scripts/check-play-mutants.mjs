/**
 * The browser check, proved able to fail. Each mutant breaks the student page
 * in a scratch copy, builds it, and runs check-play (QUICK) against it; the
 * check must fail. An unbroken copy goes first as the control.
 *
 *   node scripts/check-play-mutants.mjs
 *
 * Local only, like check-play. Takes a few minutes.
 */
import { once, runMutants } from './lib/browser-mutants.mjs'

const MUTANTS = [
  ['after the sack, a tapped place opens its neighbour', 'src/play/MapPanel.jsx', once('if (best) p.onPlace(best.id)', 'if (best) p.onPlace(p.places[(p.places.findIndex((x) => x.id === best.id) + 1) % p.places.length].id)')],
  ['after the sack, the next place goes back', 'src/play/Screens.jsx', once('onClick={() => step(1)}', 'onClick={() => step(-1)}')],
  ['after the sack, the open place hides under the card', 'src/play/App.jsx', once('cover={explore !== null ? sideRef : null}', 'cover={null}')],
  ['after the sack, a phone\'s map dodges the card sideways', 'src/play/draw/mapPainter.js', once('? { right } : { bottom }', '? { right } : { right }')],
  ['after the sack, the gloss is missing', 'src/play/Screens.jsx', once("<p>{q.gloss ?? 'There is no note for this place yet.'}</p>", '<p>There is no note for this place yet.</p>')],
  ['every pick recorded as A', 'src/play/App.jsx', once('picks: [...record.picks, k]', "picks: [...record.picks, 'A']")],
  ['one mark less handed in than entered', 'src/play/App.jsx', once('update({ ...record, silver })', 'update({ ...record, silver: Math.max(0, silver - 1) })')],
  ['progress not saved', 'src/play/game.js', once("localStorage.setItem(PREFIX + 'run:' + rec.key, JSON.stringify(rec))", '')],
  ['the student page ships nefas', 'src/play/Scene.jsx', once('{signed(choice.marks)}</span> marks of silver</span>)', '{signed(choice.marks)}</span> marks of silver, nefas {choice.nefas}</span>)')],
  ['a prize card not shown', 'src/play/App.jsx', once('.items.filter((it) => it.from === q.id)', '.items.filter((it) => it.from === q.id).slice(1)')],
  ['the leaf too wide for a phone', 'src/play/play.css', once('.choices { display: grid;', '.choices { min-width: 480px; display: grid;')],
  ['preview cannot start', 'src/play/App.jsx', once('const saved = preview ? null : storage.load(slot.key)', 'const saved = !preview && storage.load(slot.key)')],
  ['no offline worker', 'src/play/main.jsx', once('\nkeepOffline()\n', '\n')],
  ['an error in the console', 'src/play/main.jsx', once("import App from './App.jsx'", "import App from './App.jsx'\nconsole.error('mutant')")],
]

runMutants({ suite: 'check-play-mutants', tag: 'play', script: 'check-play.mjs', mutants: MUTANTS, timeout: 300000 })
