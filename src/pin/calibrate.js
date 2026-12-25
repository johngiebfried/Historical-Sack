/**
 * Calibration for a base map: the affine transform that carries the image's
 * pixels into the game's world units, from landmarks clicked on the image.
 * Pure functions, so the checks can use them.
 */

/** Solve the 3×3 system m·v = r by Gaussian elimination; null if singular. */
function solve3(m, r) {
  const A = m.map((row, i) => [...row, r[i]])
  for (let c = 0; c < 3; c++) {
    let p = c
    for (let i = c + 1; i < 3; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i
    if (Math.abs(A[p][c]) < 1e-12) return null
    ;[A[c], A[p]] = [A[p], A[c]]
    for (let i = 0; i < 3; i++) {
      if (i === c) continue
      const f = A[i][c] / A[c][c]
      for (let k = c; k < 4; k++) A[i][k] -= f * A[c][k]
    }
  }
  return [A[0][3] / A[0][0], A[1][3] / A[1][1], A[2][3] / A[2][2]]
}

/**
 * Least-squares affine from pairs { px, py, x, z }: x = a·px + b·py + c,
 * z = d·px + e·py + f. Needs three points not in a line; returns
 * { affine, residuals (world units, per point), rms } or null.
 */
export function fitAffine(pairs) {
  if (pairs.length < 3) return null
  const n = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
  const rx = [0, 0, 0]
  const rz = [0, 0, 0]
  for (const { px, py, x, z } of pairs) {
    const v = [px, py, 1]
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) n[i][j] += v[i] * v[j]
      rx[i] += v[i] * x
      rz[i] += v[i] * z
    }
  }
  const abc = solve3(n, rx)
  const def = solve3(n, rz)
  if (!abc || !def) return null
  const affine = [...abc, ...def]
  const residuals = pairs.map(({ px, py, x, z }) => Math.hypot(abc[0] * px + abc[1] * py + abc[2] - x, def[0] * px + def[1] * py + def[2] - z))
  const rms = Math.sqrt(residuals.reduce((s, r) => s + r * r, 0) / residuals.length)
  return { affine, residuals, rms }
}

/** A first guess before any landmark is clicked: the image fitted over the city, unrotated. */
export function fitOver(width, height, { cx = 1.5, cz = 1.5, span = 70 } = {}) {
  const k = span / Math.max(width, height * 1.35)
  return [k, 0, cx - (k * width) / 2, 0, k, cz - (k * height) / 2]
}

/** The finished map file: the working map, marked as pinned, with the image's name, size and calibration. */
export function exportMap(map, { keepNames, keepDrawings }) {
  const out = JSON.parse(JSON.stringify(map))
  out._about = "Where each scene happens, and how to draw the city. Coordinates are the game's world units (x east, z south); the base image is laid into them by image.affine (x = a·px + b·py + c, z = d·px + e·py + f). Made with the pin tool (pin.html)."
  out.placeholder = !out.image
  if (!keepNames) { out.places = []; out.waters = []; out.lands = [] }
  if (!keepDrawings) out.places = out.places.map(({ glyph: _g, glyphAt: _a, size: _s, wash: _w, ...p }) => p)
  return out
}

