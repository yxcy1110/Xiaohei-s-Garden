// Scanline offsets specify the art director's shore. A fixed vertical
// offset is much narrower in a bend. Compute a second distance measured
// normal to the contour, so a stride has similar room on every bank.
import { pond } from './valley.mjs'
const pitch = 0.296,
  x0 = -136,
  z0 = -91,
  n = 926,
  h = 547
let field
function bake() {
  const d = (field = new Float32Array(n * h))
  for (let j = 0; j < h; j++)
    for (let i = 0; i < n; i++) {
      const p = pond(x0 + i * pitch, z0 + j * pitch)
      d[j * n + i] = p < 0 ? 0 : p <= pitch ? p / pitch : 999
    }
  const solve = (x, y) =>
    Math.abs(x - y) >= 1 ? 1 + Math.min(x, y) : 0.5 * (x + y + Math.sqrt(2 - (x - y) * (x - y)))
  for (const u of [1, -1])
    for (const v of [1, -1]) {
      for (let j = 1; j < h - 1; j++) {
        let k = (v === 1 ? j : h - 1 - j) * n + (u === 1 ? 1 : n - 2)
        for (let i = 1; i < n - 1; i++, k += u) {
          if (d[k] <= 0.47) continue
          d[k] = Math.min(d[k], solve(d[k - u], d[k - v * n]))
        }
      }
    }
  // Round sub-stride changes in normal before they reach the character.
  const tmp = d.slice()
  for (let m = 0; m < 3; m++) {
    for (let j = n * 3; j < d.length - n * 3; j++)
      tmp[j] =
        0.3125 * d[j] +
        0.22656 * (d[j - 1] + d[j + 1]) +
        0.09375 * (d[j - 2] + d[j + 2]) +
        0.02344 * (d[j - 3] + d[j + 3])
    for (let j = n * 3; j < d.length - n * 3; j++)
      d[j] =
        0.3125 * tmp[j] +
        0.22656 * (tmp[j - n] + tmp[j + n]) +
        0.09375 * (tmp[j - 2 * n] + tmp[j + 2 * n]) +
        0.02344 * (tmp[j - 3 * n] + tmp[j + 3 * n])
  }
}
export function bankRise(x, z) {
  if (!field) bake()
  const X = (x - x0) / pitch,
    Z = (z - z0) / pitch,
    i = X | 0,
    j = Z | 0
  if (i < 4 || j < 4 || i >= n - 5 || j >= h - 5) return 999
  const k = j * n + i,
    f = X - i,
    g = Z - j,
    d = field
  return pitch * ((d[k] * (1 - f) + d[k + 1] * f) * (1 - g) + (d[k + n] * (1 - f) + d[k + 1 + n] * f) * g)
}
