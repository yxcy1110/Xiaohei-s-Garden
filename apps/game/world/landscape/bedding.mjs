// Broken edges of the two exposed limestone beds. Each rock is sunk into
// the continuous profile. The same undulating bedding plane is shared by
// the two layers, with staggered joints and an occasional thin lens.
import { earth, mix, smooth, random } from '#game/world/terrain/land.mjs'
import { point, radius, foot } from '#game/world/terrain/pot-line.mjs'
const S = Math.sin,
  C = Math.cos,
  tau = 2 * Math.PI
const plane = t => 0.32 + 0.062 * S(17 * t) + 0.049 * C(43 * t + 0.3) + 0.027 * S(71 * t)
const cap = t => 0.64 + 0.052 * C(t * 19 - 0.22) + 0.029 * S(41 * t) + 0.017 * S(70 * t)
export function bedding(out, tex, faces, travel) {
  const r = random(7153)
  const length = travel.at(-1)
  const angle = h => {
    let l = 0,
      k = travel.length - 1
    h = (h + length) % length
    while (k - l > 1) {
      const j = (l + k) >> 1
      if (travel[j] > h) k = j
      else l = j
    }
    return ((l + (h - travel[l]) / (travel[k] - travel[l])) * tau) / (travel.length - 1)
  }
  function piece(start, end, row, tilt0, tilt1) {
    const hue = r(),
      seed = 0.32 + 0.68 * r(),
      lo = r() * 0.045 - 0.006,
      hi = r() * 0.052 - 0.016
    const reach = 0.31 + 0.77 * r() + (row === 2 ? 0.19 : 0)
    const lips = [0.88 + 0.062 * r(), 0.48 + 0.36 * r(), 0.49 + 0.39 * r()]
    const a = angle((start + end) / 2)
    const depth = 0.84 + 0.58 * r()
    // For a long slab the two extra points prevent a straight face cutting
    // across a cove. Surface coordinates use total distance around the tray.
    const corners = [
      [0.073 + r() * 0.12, 0.02 + r() * 0.059],
      [0.32 + r() * 0.094, 0.013],
      [0.68 + r() * 0.084, 0],
      [0.84 + r() * 0.106, 0.041 * r()],
      [0.996, 0.168 + r() * 0.135],
      [1, 0.74 + 0.14 * r()],
      [0.92 - 0.105 * r(), 0.933 + 0.067 * r()],
      [0.646 + 0.093 * r(), 0.986],
      [0.342, 0.96 + r() * 0.04],
      [0.16 * r(), 0.916 + 0.084 * r()],
      [0, 0.74 + r() * 0.15],
      [r() * 0.06, 0.189 + r() * 0.15]
    ]
    const ring = (x, y, rock, shade) => {
      const h = mix(start + tilt0 * (y - 0.5), end + tilt1 * (y - 0.5), x)
      const t = angle(h),
        [X, Z] = point(t)
      const join = mix(plane(a), plane(t), 0.67)
      let v =
        row === 0
          ? mix(0.024 + lo, join - hi, y)
          : row === 1
            ? mix(join + lo, cap(t) - hi, y)
            : mix(join - 0.027, join + 0.086, y)
      v = Math.max(0.022, v + (r() - 0.5) * 0.021)
      const d = radius(t) - 0.145 - 1.8 * (1 - smooth(0.0, 0.368, v)) + 0.08 * S(t * 97) + rock
      const m = out.length / 3
      out.push(d * C(t), mix(foot, earth(X, Z), v), d * S(t))
      // A negative third channel identifies a face of fractured limestone.
      tex.push(h, 2 + hue, -shade * depth)
      return m
    }
    const centre = ring(0.47, 0.51, reach * 0.862, 0.724 + 0.27 * seed)
    let prev
    for (let k = 0; k < 3; k++) {
      const first = out.length / 3
      for (const [x, y] of corners) {
        const f = k === 2 ? 1 : k === 1 ? 0.9 : 0.72
        const u = mix(0.5, x, f),
          v = mix(0.5, y, f + (k === 0 ? -0.17 : 0))
        const forward = reach * (k === 0 ? 1 : k === 1 ? 0.66 : -0.88)
        const gain = k === 0 ? 0.935 + 0.2 * (r() - 0.5) : k === 1 ? 0.817 + 0.312 * y : 0.38 + 0.149 * y
        ring(u, v, forward + (r() - 0.5) * 0.181, gain * (0.79 + 0.31 * lips[x < 0.3 ? 0 : x < 0.78 ? 1 : 2]))
      }
      for (let j = 0; j < corners.length; j++) {
        const q = (j + 1) % corners.length
        if (k === 0) faces.push(centre, first + q, first + j)
        else faces.push(prev + j, first + q, first + j, prev + j, prev + q, first + q)
      }
      prev = first
    }
  }
  for (let j = 0; j < 2; j++) {
    let x = r() * 8,
      t = r() * 2.1 - 1,
      end = length + x
    while (x < end - 0.1) {
      let z = x + 3.9 + 9.8 * r(),
        q = r() * 2.9 - 1.77
      if (end - z < 3.6) z = end
      if (r() < 0.871) piece(x, z, j, t, q)
      else if (j === 1) piece(x, z, 2, t, q)
      x = z
      t = q
    }
  }
}
