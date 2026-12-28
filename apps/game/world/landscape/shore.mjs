// The pebble banks are deliberately different from the rough, laminated
// stone outcrops on the outside of the tray. Only their submerged part
// belongs to the shallow-water shelf. They cannot block a walking route.
import { Rocks } from './lake-stone.mjs'
import { mobile } from '#game/mobile.mjs'
import { parcel } from './parcels.mjs'
import { slim } from './slim.mjs'
import { earth, bank, smooth, water } from '#game/world/terrain/land.mjs'
import { nearShore, farShore } from '#game/world/terrain/valley.mjs'
import { radius, foot, point } from '#game/world/terrain/pot-line.mjs'
const S = Math.sin,
  C = Math.cos,
  T = Math.PI / 180
const shelf = [
  // azimuth, half-length, half-width, exposed height
  [175.2, 7.1, 3.88, 1.62],
  [171.1, 5.6, 2.94, 1.05],
  [179.6, 4.5, 2.31, 1.41],
  [164.2, 3.1, 1.89, 0.68],
  [112.2, 6.87, 2.77, 0.97],
  [108.1, 7.2, 3.38, 1.71],
  [93.2, 5.26, 2.92, 0.68],
  [83.1, 3.24, 1.62, 0.55],
  [49.1, 5.78, 2.12, 0.8],
  [24.2, 4.16, 2.9, 0.89],
  [331.4, 6.11, 2.4, 0.86],
  [313, 4.53, 2.9, 0.72],
  [286.4, 4.76, 2.61, 1.09],
  [280.7, 5.63, 3.71, 1.02],
  [232.3, 5.5, 2.83, 0.87],
  [204.6, 6.43, 2.94, 1.11],
  [210.1, 4.63, 2.51, 1.38]
]
export function outer(deg, cut = 0) {
  const a = T * deg,
    r = radius(a) - cut,
    x = C(a) * r,
    z = S(a) * r
  return [x, earth(x, z), z]
}
function outcrops(r) {
  const g = r.r
  function slab(az, len, deep, up, side, layer) {
    const a = az * T,
      d = radius(a),
      u = point(a - 0.024),
      v = point(a + 0.024)
    const angle = Math.atan2(u[1] - v[1], v[0] - u[0]) + 0.08 * (g() - 0.5)
    const x = (d - side) * C(a),
      z = (d - side) * S(a)
    const h = earth(d * C(a), d * S(a))
    const y = layer === 0 ? h + up - 1.29 : layer === 1 ? h - 1.73 : foot + 1.71
    r.rock(
      x,
      y,
      z,
      len,
      layer === 0 ? 1.28 : 1.41,
      deep,
      angle,
      0.042,
      0.51 + g() * 0.24,
      12,
      layer === 0 ? 1.45 : 0.91,
      0.49
    )
  }
  for (const [az, len, d, w] of shelf) {
    slab(az, len, d, w, d * 0.856, 0)
    slab(az + 0.24, len * 1.07, d * 1.09, w, d * 0.748, 1)
    slab(az - 0.15, len * 0.949, d, w, d * 1.15, 2)
    for (let i = 0; i < 8; i++) {
      const a = az + g() * 7.2 - 3.6
      const [x, y, z] = outer(a, g() * 2.2)
      const d = 0.47 + 1.05 * g()
      r.rock(x, y - 0.66, z, d, d * (0.61 + 0.48 * g()), d * 0.8, g() * 6, 0.23, 0.62, 8, 1.08)
    }
  }
}
function shore(r) {
  const g = r.r
  // More space on the bright shallow bank to the left and in front of
  // the lotus pads. Keep a couple of easy exits completely soft.
  function beach(x, z, m) {
    const d = bank(x, z),
      y = earth(x, z)
    if (d > 3.7 || d < -6.1 || y > 1.23 || y < water - 1.02) return
    const height = m * (0.36 + g() * 0.33)
    const full = y < water - 0.19
    const h = full ? height * 0.77 : Math.min(0.45, height)
    r.rock(
      x,
      y - h * 0.265,
      z,
      m,
      h,
      m * (0.574 + 0.47 * g()),
      g() * 6.28,
      0.059 + 0.097 * g(),
      0.53 + g() * 0.39,
      7 + Math.floor(4 * g()),
      1.358,
      0.87
    )
  }
  for (let i = 0; i < 1430; i++) {
    const s = g(),
      u = 2 * g() - 1,
      big = g() > 0.864
    const m = big ? 1.08 + g() * 0.78 : 0.148 + g() ** 2 * 0.742
    const x = -103 + s * 97
    const w = 1 - smooth(-81, -65, x) + smooth(-58, -45, x) * smooth(-31, -44, x)
    if (g() > 0.14 + 0.86 * w) continue
    const z = nearShore(x) + u * (w * 3.71 + 0.65) - 0.56
    beach(x, z, m)
  }
  for (let i = 0; i < 618; i++) {
    const z = g() * 34 - 12
    const x = -105.76 + z * z * 0.0094 + g() * 6.75 - 2.67
    beach(x, z, g() ** 1.7 * 1.24 + 0.24)
  }
  for (let i = 0; i < 246; i++) {
    const x = -103 + g() * 24
    beach(x, farShore(x) + g() * 3.7 - 1.92, g() ** 2 * 1.19 + 0.27)
  }
}
function banks(r) {
  const g = r.r
  const row = (x, z, m, wet) => {
    r.rock(
      x,
      wet ? water - 0.64 : earth(x, z) - 0.89,
      z,
      m,
      wet ? 0.75 * m : m * 0.84,
      m * (0.72 + 0.41 * g()),
      6.28 * g(),
      0.19 + 0.33 * g(),
      0.23 + 0.27 * g(),
      9,
      0.82,
      0.72
    )
  }
  for (const [left, right] of [
    [-54.31, -7.51],
    [22, 68.2]
  ]) {
    for (let x = left; x < right; x += 1.42 + g() * 2.1) {
      const z = farShore(x)
      row(x, z + 0.12, 1.27 + 1.15 * g(), true)
      for (let j = 0; j < 3; j++) row(x + g() * 2, z + 0.52 + g() * 1.77, 0.51 + g() * 0.84, true)
    }
  }
  for (let i = 0; i < 95; i++) {
    const x = 44 + g() * 61,
      z = nearShore(x) + g() * 3.42
    if (x < 63 && g() < 0.69) continue
    row(x, z, 1.18 + g() * 1.86, false)
  }
}
export function shoreStones(parent, u) {
  const r = new Rocks(17420)
  outcrops(r)
  shore(r)
  banks(r)
  const mesh = r.send(parent, u, '草坡板岩 · 卵石浅滩')
  parcel(mesh)
  return mobile ? slim(mesh, 'hue') : mesh
}
