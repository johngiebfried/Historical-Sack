/**
 * The built site keeps nefas off the student page. Follows everything
 * play.html loads up front (its script, the modules it preloads, and their
 * static imports) and fails if any of it carries a nefas value or the
 * instructor's notes. The console and preview may load them; the student
 * page's own code may not.
 *
 *   npm run build && node scripts/check-dist.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, suite } from './lib/env.mjs'

const t = suite('check-dist')
const DIST = path.join(ROOT, 'dist')
if (!fs.existsSync(path.join(DIST, 'play.html'))) {
  console.error('check-dist: no dist/play.html. Run `npm run build` first.')
  process.exit(1)
}
const html = fs.readFileSync(path.join(DIST, 'play.html'), 'utf8')
const local = (href) => path.join(DIST, href.replace(/^.*?\/assets\//, 'assets/'))
const start = [...html.matchAll(/<(?:script[^>]*src|link[^>]*rel="modulepreload"[^>]*href)="([^"]+\.js)"/g)].map((m) => local(m[1]))
t.ok(start.length > 0, 'play.html loads a script')

// Static imports only: `import ... from "./x.js"` and `import "./x.js"`. A dynamic import() is loaded on demand (preview).
const seen = new Set()
const queue = [...start]
while (queue.length) {
  const f = queue.shift()
  if (seen.has(f)) continue
  seen.add(f)
  const src = fs.readFileSync(f, 'utf8')
  for (const m of src.matchAll(/(?:^|[;\n}])\s*import\s*(?:[^'"()]*?\sfrom\s*)?["']\.\/([^"']+\.js)["']/g)) queue.push(path.join(path.dirname(f), m[1]))
}
const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'data', 'sack.json'), 'utf8'))
const aNote = sample.questions.find((q) => q.source && q.source.length > 80).source.slice(20, 70)
for (const f of seen) {
  const src = fs.readFileSync(f, 'utf8')
  const rel = path.relative(DIST, f)
  t.ok(!/\bnefas\s*:\s*-?\d/.test(src) && !/"nefas"\s*:\s*-?\d/.test(src), `${rel}: the student page loads nefas values`)
  t.ok(!src.includes(aNote), `${rel}: the student page loads the instructor's notes`)
}
t.ok(seen.size >= 2, `followed ${seen.size} files from play.html`)
t.done()
