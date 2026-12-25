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
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { ROOT } from './lib/env.mjs'

const once = (find, replace) => (s) => {
  if (!s.includes(find)) throw new Error(`mutant does not apply: ${find}`)
  return s.replace(find, replace)
}

const MUTANTS = [
  ['endgame nefas over the codes in, not the class', 'src/gm/screens/EndgameScreen.jsx', once('endgameBlock(content, results, roster, session.students.length)', 'endgameBlock(content, results, roster, results.length)')],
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

function copyRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sack-console-mutant-'))
  for (const part of ['src', 'scripts', 'content']) fs.cpSync(path.join(ROOT, part), path.join(dir, part), { recursive: true })
  for (const f of ['index.html', 'play.html', 'gm.html', 'vite.config.js', 'package.json']) fs.copyFileSync(path.join(ROOT, f), path.join(dir, f))
  fs.cpSync(path.join(ROOT, 'public'), path.join(dir, 'public'), { recursive: true })
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(dir, 'node_modules'))
  return dir
}

function buildAndCheck(dir) {
  const b = spawnSync(process.execPath, [path.join(dir, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--logLevel', 'error'], { cwd: dir, encoding: 'utf8' })
  if (b.status !== 0) return { built: false, status: b.status, out: b.stderr }
  const r = spawnSync(process.execPath, [path.join(dir, 'scripts', 'check-console.mjs')], { env: { ...process.env, SACK_ROOT: dir, QUICK: '1' }, encoding: 'utf8', timeout: 400000 })
  return { built: true, status: r.status, out: (r.stderr || r.stdout).trim().split('\n').find((l) => /FAIL|Error|check-console/.test(l)) ?? '' }
}

const control = copyRepo()
const c = buildAndCheck(control)
fs.rmSync(control, { recursive: true, force: true })
if (!c.built || c.status !== 0) {
  console.error(`check-console-mutants: the unbroken control fails (${c.out}); no mutant result can be trusted`)
  process.exit(1)
}

const survivors = []
for (const [name, file, mutate] of MUTANTS) {
  const dir = copyRepo()
  const f = path.join(dir, file)
  fs.writeFileSync(f, mutate(fs.readFileSync(f, 'utf8')))
  const r = buildAndCheck(dir)
  fs.rmSync(dir, { recursive: true, force: true })
  const caught = r.status !== 0
  console.log(`${caught ? 'caught  ' : 'SURVIVED'} ${name}${caught ? `: ${r.out.slice(0, 140)}` : ''}`)
  if (!caught) survivors.push(name)
}
if (survivors.length) {
  console.error(`check-console-mutants: ${survivors.length} of ${MUTANTS.length} mutants survived`)
  process.exit(1)
}
console.log(`check-console-mutants: all ${MUTANTS.length} mutants caught, control passes`)
