/**
 * The map-swap check, proved able to fail. Each mutant breaks the pin tool
 * or the painter's base image in a scratch copy, builds it, and runs
 * check-pin against it; the check must fail. An unbroken copy goes first.
 *
 *   node scripts/check-pin-mutants.mjs
 *
 * Local only, like check-pin. Takes several minutes.
 */
import { once, runMutants } from './lib/browser-mutants.mjs'

const MUTANTS = [
  ['least squares fits only x', 'src/pin/calibrate.js', once('rz[i] += v[i] * z', 'rz[i] += v[i] * x')],
  ['street points cannot be moved', 'src/pin/App.jsx', once('set: (m, [x, z]) => { m.geo.streets.nodes[id] = [round(x), round(z)] }', 'set: () => {}')],
  ['clicks ignore where the canvas sits on the page', 'src/pin/App.jsx', once('return [e.clientX - r.left, e.clientY - r.top]', 'return [e.clientX - r.left, e.clientY]')],
  ['the painter lays the image in unrotated', 'src/play/draw/mapPainter.js', once('ctx.transform(scale * a, scale * d, scale * b, scale * e,', 'ctx.transform(scale * a, 0, 0, scale * e,')],
  ['the painter never draws the base image', 'src/play/draw/mapPainter.js', once('ctx.drawImage(img, 0, 0)', '')],
  ['a dragged pin snaps back', 'src/pin/App.jsx', once('if (d.item) { const w = world(sx, sy); onMove(d.item, [w.x, w.z]) }', 'if (d.item) { /* nothing */ }')],
  ['the download drops the calibration', 'src/pin/calibrate.js', once('out.placeholder = !out.image', 'out.placeholder = !out.image\n  if (out.image) delete out.image.affine')],
  ['a reload forgets the calibration', 'src/pin/App.jsx', once('const same = m.image && m.image.src === f.name', 'const same = false && m.image')],
  ['the base image is left out of the site', 'src/play/draw/baseImage.js', once("import.meta.glob('../../data/*.{png,jpg,jpeg,webp}'", "import.meta.glob('../../data/none/*.{png,jpg,jpeg,webp}'")],
  ['region width slider ignored', 'src/pin/App.jsx', once('n.regions[region].shape[i] = v', 'void v')],
]

runMutants({ suite: 'check-pin-mutants', tag: 'pin', script: 'check-pin.mjs', mutants: MUTANTS })
