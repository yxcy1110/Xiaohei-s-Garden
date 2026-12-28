import { rad, fade } from '#core/math.mjs'

const N = 96
export const span = 0.615,
  step = span / N
export function legTable() {
  return {
    h: new Float64Array(N + 1),
    d: new Float64Array(N + 1),
    sn: new Float64Array(N + 1),
    cs: new Float64Array(N + 1)
  }
}
// Integrate the tangent along each pad-to-shoulder axis. Rotate a cross-section
// about its moving centre rather than blending the two end positions.
function turn(s) {
  const k = 0.078,
    L = 0.5
  if (s >= L) return 1
  return (
    (s < k ? (s * s) / (2 * k) : s > L - k ? L - k - ((L - s) * (L - s)) / (2 * k) : s - k * 0.5) / (L - k)
  )
}
// Both samples of the integrator have fixed material coordinates. In
// particular, form the midpoint by adding half a step after rounding s.
const basis = f => Float64Array.from({ length: N + 1 }, (_, i) => f(i * step))
const bendAt = basis(turn),
  halfway = basis(s => turn(s + step * 0.5))
const arcAt = basis(s => fade(s, 0, 0.46)),
  arcMid = basis(s => fade(s + step * 0.5, 0, 0.46))
const hookAt = basis(s => fade(s, 0.21, 0.54)),
  hookMid = basis(s => fade(s + step * 0.5, 0.21, 0.54))
const liftAt = basis(s => fade(s, 0.04, 0.52)),
  supportAt = basis(s => fade(s, 0.05, 0.31)),
  lengthAt = basis(s => fade(s, 0.04, 0.28))
export function bend(t, angle, lift, length, splay, sign, socket = 0, hook = 0, hock = 0, dome = 0) {
  t.x = Math.sin(rad * splay)
  t.z = sign * Math.cos(rad * splay)
  const forward =
    sign > 0 ? socket * 0.01 * fade(Math.abs(angle), 25, 78) * (1 - fade(Math.abs(splay), 18, 57)) : 0
  // Spread the hind bend over the whole hock so inside fibres can turn
  // without doubling back. Shift the centre of curvature towards the heel.
  const hind = sign < 0 ? hock * 0.01 * fade(Math.abs(angle), 22, 74) : 0,
    even = forward + hind
  t.shift = hind * (angle > 0 ? 0.091 : -0.036)
  t.dome = (sign > 0 ? 0.000104 : 0.00058) * dome * fade(Math.abs(angle), 25, 78)
  t.tight = fade(Math.abs(angle), 29, 85)
  t.socket = 0.065 + 0.061 * forward
  angle *= rad
  let d = 0,
    h = 0,
    base = 0
  for (let i = 0; i <= N; i++) {
    const s = i * step,
      theta = angle * (even * bendAt[i] + (1 - even) * arcAt[i]) + hook * rad * hookAt[i]
    t.h[i] = s - h + lift * liftAt[i]
    t.d[i] = d
    const support = supportAt[i] * (1 - even) + even
    t.sn[i] = Math.sin(theta) * support
    t.cs[i] = (Math.cos(theta) - 1) * support
    const q = angle * (even * halfway[i] + (1 - even) * arcMid[i]) + hook * rad * hookMid[i]
    const len = step * (1 + length * 0.013 * lengthAt[i])
    h += len * Math.cos(q)
    d += len * Math.sin(q)
    if (hind) base += len * Math.cos(angle * arcMid[i] + hook * rad * hookMid[i])
  }
  if (hind) {
    const restore = 0.2 * (h - base + t.shift * Math.sin(angle))
    for (let i = 0; i <= N; i++) t.h[i] += restore * liftAt[i]
  }
}
// Rest weights of the points that follow one paw. Column order is shared with
// shapePaws below.
export const pawZone = leg => {
  const fore = leg < 2,
    sign = leg % 2 ? -1 : 1
  return {
    width: 12,
    test: q => q.leg === leg && q.dist > 0 && q.pad > 0,
    row(q, w, k) {
      const d = Math.min(N, q.dist),
        i = Math.min(N - 1, Math.floor(d))
      // Scale the transverse radius in the transported limb frame. No
      // shortening along the shin, no change to the neutral leg or gait.
      const prox = fade(q.y, 0.012, 0.257)
      w[k] = i
      w[k + 1] = d - i
      w[k + 2] = q.pad
      w[k + 3] = q.dome
      w[k + 4] = q.x - sign * (fore ? 0.312 : 0.333)
      w[k + 5] = q.z
      w[k + 6] = 1 - fade(q.y, 0.063, 0.224)
      w[k + 7] = 1 - fade(q.y, 0.294, 0.526)
      w[k + 8] = q.x - sign * (fore ? 0.312 : 0.343)
      w[k + 9] = q.z - (fore ? 0.083 : -0.712)
      w[k + 10] = fore ? 0.077 + 0.129 * prox : -0.021 - 0.294 * prox
      w[k + 11] = fore ? 0.027 + 0.063 * prox : -0.025 - 0.118 * prox
    }
  }
}
const mix = (arr, i, u) => arr[i] + (arr[i + 1] - arr[i]) * u

export function shapePaws(state, leg, { count, ids, rest }, x) {
  const f = leg < 2,
    t = state.legs[leg],
    xaxis = t.x * (leg % 2 ? -1 : 1),
    zaxis = t.z,
    pivot = f ? t.socket : -0.705,
    form = state.pawRound * t.tight,
    girth = form * (f ? 0.248 : 0.046),
    sole = f ? 0.062 : 0.026,
    heel = f ? 0 : 0.064,
    slide = f ? 0.026 : t.shift - 0.018,
    balance = state.balance * t.tight
  for (let n = 0, k = 0; n < count; n++, k += 12) {
    const i = rest[k] | 0,
      u = rest[k + 1],
      pad = rest[k + 2],
      dome = rest[k + 3],
      p = ids[n]
    const w = rest[k + 4] * xaxis + (rest[k + 5] - pivot) * zaxis - t.shift
    const sn = mix(t.sn, i, u),
      cs = mix(t.cs, i, u)
    const end = dome * t.dome + form * dome * sole
    const width = girth * rest[k + 6] * (w - heel)
    const radial = pad * (mix(t.d, i, u) + cs * w + sn * end + (cs + 1) * width)
    let a = x[p] + xaxis * radial,
      b = x[p + 1] + pad * (mix(t.h, i, u) + sn * (w + width) - (cs + 1) * end),
      c = x[p + 2] + zaxis * radial
    if (balance) {
      const g = balance * pad * rest[k + 7]
      const dv = rest[k + 8] * zaxis - rest[k + 9] * xaxis
      const dw = (w + slide) * rest[k + 10] * g
      const dx = dv * rest[k + 11] * g
      a += dx * zaxis + dw * (cs + 1) * xaxis
      c += -dx * xaxis + dw * (cs + 1) * zaxis
      b += dw * sn
    }
    x[p] = a
    x[p + 1] = b
    x[p + 2] = c
  }
}
