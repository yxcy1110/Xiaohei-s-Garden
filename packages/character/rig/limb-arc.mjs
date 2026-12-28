import { clamp, rad, fade } from '#core/math.mjs'
import { paws } from './stance.mjs'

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
  lengthAt = basis(s => fade(s, 0.04, 0.28)),
  sleeveAt = basis(s => 0.08 + 0.92 * fade(s, 0.3, 0.54))

// Angular offsets on the scapula, upper limb, forearm/shin and paw. The
// centres of the transitions lie at the shoulder/hip, elbow/knee and
// wrist/hock. Sample both rings and integration midpoints in bind space.
const curve = (a, b) => Float64Array.from({ length: 2 * N + 2 }, (_, i) => fade(i * step * 0.5, a, b))
const shoulder = curve(0.032, 0.22),
  elbow = curve(0.18, 0.392),
  wrist = curve(0.335, 0.57)

function joints(p, leg) {
  const fore = leg < 2,
    sign = fore ? 1 : -1,
    id = paws[leg],
    other = paws[leg ^ 1],
    swing = p[id + '.swing'],
    raise = p[id + '.raise'],
    sweep = p[fore ? 'stride.front' : 'stride.rear'],
    lift = p[fore ? 'stride.liftF' : 'stride.liftH'],
    angle = sweep + sign * swing,
    splay = p[fore ? 'stride.open' : 'stride.out'] + p[id + '.spread'] * (angle < 0 ? -1 : 1),
    hook = sign * p[id + '.hook'],
    rise = Math.max(0, lift + raise + p[id + '.y']),
    load = fade(p[id + '.stance'], 0, 100)
  // Keep the keyed shape of wide gestures and direct IK edits. During a
  // reversal the ground solver can already have drawn the wrist up under
  // the chest. Give up the extra fold as this space closes.
  const active =
    fade(Math.abs(splay), 56, 15) *
    fade(Math.abs(hook), 41, 15) *
    Math.max(
      fade(Math.max(Math.abs(sweep), Math.abs(swing)), 0, 5),
      fade(Math.max(Math.abs(raise), Math.abs(lift)), 0, 0.01)
    )
  const room = fore ? fade(rise + p['body.depth'] - p[id + '.z'] + Math.abs(p[id + '.x']), 0.24, 0.175) : 1
  // A paired bound has a common sweep and small, opposite offsets. Use
  // those as timing cues, never a fixed leading side or a playback clock.
  // At full extension separate the two pads by reach and roll instead.
  const push = Math.max(fade(Math.abs(sweep), 5, 49), fade(lift, 0.015, 0.1))
  const lead = (swing - p[other + '.swing']) * 0.5,
    curl = (p[id + '.hook'] - p[other + '.hook']) * 0.5,
    height = (raise - p[other + '.raise']) * 0.5
  // In a face-first landing the pads and cheeks are already pressing
  // together. Hand the forepaws back to the keyed arc before that contact.
  const clearance = fore ? fade(p['action.chin'], -0.32, -0.215) : 1
  const free =
    clearance *
    active *
    (1 - load) *
    push *
    fade(Math.abs(lead), 13, 5) *
    fade(Math.abs(curl), 23, 8) *
    fade(Math.abs(height), 0.055, 0.018)
  const open = fade(Math.abs(angle), 35, 76),
    reach = Math.sin(clamp(105 * height, -Math.PI / 2, Math.PI / 2)) * open * free
  const lag =
    sign *
    (1.81 * lead - 0.67 * curl - 92 * height) *
    free *
    (1 - 0.72 * open) *
    Math.max(room, fade(lift + raise, 0.06, 0.127))
  const bounce = 1.8 * height * free * room * fade(rise, 0.146, 0.072)

  // Fold the forelimb back at the elbow and the hind leg forward at the
  // knee. The distal joint turns back the other way. Uncurl the toes as
  // the limb reaches forward, then level the pad for support.
  // A swimming stroke can lift the paw through both the arc and its IK
  // target. Ease out the extra fold so the inner wrist and hock stay round.
  const stroke = 1 - fade(raise, 0.045, 0.095) * fade(p[id + '.y'], 0.01, 0.065)
  const gait = room * active * stroke * fade(Math.abs(angle), 53, 23)
  const forward = fade(sign * angle, -12, 19),
    flex = fade(rise, 0, 0.127) * (1 - load),
    recovery = flex * (1 - 0.82 * forward),
    plant = (1 - flex) * fade(Math.abs(swing), 2.1, 16),
    glide = Math.max(flex, plant) * Math.sin(angle * rad)
  const blade = (fore ? 0.67 * glide + 0.2 * recovery : 0.21 * glide - 0.05 * recovery) * gait
  const upper =
    -(fore
      ? 0.61 * Math.max(0, glide) + 0.18 * flex + 0.16 * recovery
      : 0.41 * Math.abs(glide) + 0.2 * flex) * gait
  const lower =
    0.097 * reach +
    (fore ? 0.4 * glide + 0.31 * flex + 0.18 * recovery : 0.43 * Math.abs(glide) + 0.36 * flex) * gait
  const roll = -(angle * rad * plant * (0.34 + 0.4 * forward) + sign * (fore ? 0.36 : 0.28) * recovery) * gait
  const length = p[fore ? 'stride.arms' : 'stride.legs'] + p[id + '.stride'] - 8.8 * reach
  return {
    blade,
    upper,
    lower,
    roll,
    reach,
    sweep: angle + lag,
    lift: lift + raise + bounce,
    rise,
    length,
    splay,
    hook
  }
}

// Approximate the smooth lower envelope of a rolling pad. Take up the
// change in height near contact and let the toes dip in the air.
function padLift(angle, roll, centre, rise) {
  if (!roll) return 0
  const before = Math.sin(angle),
    after = Math.sin(angle + roll)
  const height = (before - after) * centre + 0.117 * (Math.hypot(0.065, after) - Math.hypot(0.065, before))
  return height * (0.55 + 0.45 * fade(rise, 0.11, 0.03))
}

export function bend(t, p, leg) {
  const { blade, upper, lower, roll, reach, sweep, lift, rise, length, splay, hook } = joints(p, leg)
  const sign = leg < 2 ? 1 : -1
  let angle = sweep
  t.x = Math.sin(rad * splay)
  t.z = sign * Math.cos(rad * splay)
  const forward =
    sign > 0
      ? p['stride.socket'] * 0.01 * fade(Math.abs(angle), 25, 78) * (1 - fade(Math.abs(splay), 18, 57))
      : 0
  // Spread the hind bend over the whole hock so inside fibres can turn
  // without doubling back. Shift the centre of curvature towards the heel.
  const hind = sign < 0 ? p['stride.hock'] * 0.01 * fade(Math.abs(angle), 22, 74) : 0,
    even = forward + hind
  t.shift = hind * (angle > 0 ? 0.091 : -0.036)
  t.dome = (sign > 0 ? 0.000104 : 0.00058) * p['stride.dome'] * fade(Math.abs(angle), 25, 78)
  t.tight = fade(Math.abs(angle), 29, 85)
  t.socket = 0.065 + 0.061 * forward
  angle *= rad
  const toe = roll + 0.272 * reach
  const extra = j =>
    blade + (upper - blade) * shoulder[j] + (lower - upper) * elbow[j] + (toe - lower) * wrist[j]
  const liftHeight =
    lift + padLift(angle + hook * rad, roll, sign > 0 ? 0.121 - t.socket : 0.024 - t.shift, rise)
  let d = 0,
    h = 0,
    base = 0
  for (let i = 0; i <= N; i++) {
    const s = i * step,
      // The broad shoulder sleeve takes up the bend without twisting its
      // inner edge. The pad follows the full joint rotation.
      theta =
        angle * (even * bendAt[i] + (1 - even) * arcAt[i]) +
        hook * rad * hookAt[i] +
        extra(i * 2) * sleeveAt[i]
    t.h[i] = s - h + liftHeight * liftAt[i]
    t.d[i] = d
    const support = supportAt[i] * (1 - even) + even
    t.sn[i] = Math.sin(theta) * support
    t.cs[i] = (Math.cos(theta) - 1) * support
    const joint = extra(i * 2 + 1),
      q = angle * (even * halfway[i] + (1 - even) * arcMid[i]) + hook * rad * hookMid[i] + joint
    const len = step * (1 + length * 0.013 * lengthAt[i])
    h += len * Math.cos(q)
    d += len * Math.sin(q)
    // Compare against the same articulated leg without hock redistribution.
    // The height correction must vanish as the hock blend reaches zero.
    if (hind) base += len * Math.cos(angle * arcMid[i] + hook * rad * hookMid[i] + joint)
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
