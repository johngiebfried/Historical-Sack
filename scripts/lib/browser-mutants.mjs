/**
 * Shared by the browser mutation suites (check-play-mutants,
 * check-console-mutants, check-pin-mutants): copy the site to a scratch
 * directory, break one file, build it, run one browser check (QUICK) against
 * it, and demand that the check fails. An unbroken copy goes first as the
 * control, so a check that cannot pass at all proves nothing.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { ROOT } from './env.mjs'

/** Replace the first `find` with `replace`, and refuse if `find` is not there (a mutant that silently does nothing would "survive" for the wrong reason). */
export const once = (find, replace) => (s) => {
  if (!s.includes(find)) throw new Error(`mutant does not apply: ${find}`)
  return s.replace(find, replace)
}

/** Every HTML page vite.config builds, so a copy always builds. */
const PAGES = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html'))

export function copyRepo(tag) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `sack-${tag}-mutant-`))
  for (const part of ['src', 'scripts', 'content', 'public']) fs.cpSync(path.join(ROOT, part), path.join(dir, part), { recursive: true })
  for (const f of [...PAGES, 'vite.config.js', 'package.json']) fs.copyFileSync(path.join(ROOT, f), path.join(dir, f))
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(dir, 'node_modules'))
  return dir
}

function buildAndCheck(dir, script, timeout) {
  const b = spawnSync(process.execPath, [path.join(dir, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--logLevel', 'error'], { cwd: dir, encoding: 'utf8' })
  if (b.status !== 0) return { built: false, status: b.status, out: b.stderr }
  const r = spawnSync(process.execPath, [path.join(dir, 'scripts', script)], { env: { ...process.env, SACK_ROOT: dir, QUICK: '1' }, encoding: 'utf8', timeout })
  const name = script.replace(/\.mjs$/, '')
  return { built: true, status: r.status, out: (r.stderr || r.stdout).trim().split('\n').find((l) => new RegExp(`FAIL|Error|${name}`).test(l)) ?? '' }
}

/** Run the control and every mutant; exit 1 if the control fails or any mutant survives. */
export function runMutants({ suite, tag, script, mutants, timeout = 400000 }) {
  const control = copyRepo(tag)
  const c = buildAndCheck(control, script, timeout)
  fs.rmSync(control, { recursive: true, force: true })
  if (!c.built || c.status !== 0) {
    console.error(`${suite}: the unbroken control fails (${c.out}); no mutant result can be trusted`)
    process.exit(1)
  }
  const only = process.env.ONLY
  const survivors = []
  const chosen = mutants.filter(([name]) => !only || name.includes(only))
  for (const [name, file, mutate] of chosen) {
    const dir = copyRepo(tag)
    const f = path.join(dir, file)
    fs.writeFileSync(f, mutate(fs.readFileSync(f, 'utf8')))
    const r = buildAndCheck(dir, script, timeout)
    fs.rmSync(dir, { recursive: true, force: true })
    const caught = r.status !== 0
    console.log(`${caught ? 'caught  ' : 'SURVIVED'} ${name}${caught ? `: ${r.out.slice(0, 140)}` : ''}`)
    if (!caught) survivors.push(name)
  }
  if (survivors.length) {
    console.error(`${suite}: ${survivors.length} of ${chosen.length} mutants survived`)
    process.exit(1)
  }
  console.log(`${suite}: all ${chosen.length} mutants caught, control passes`)
}
