import { HZ } from '#core/time.mjs'
// A ledge has no next footfall at the current height. Look ahead before
// the front foot has left the lip, then retime the *same* edited jump.
// Only applies to continuous manual motion, never to a planned route.
import { height, blocks, dist, smooth, mix, clamp, stones, unit } from '#game/world/terrain/terrain.mjs'
import { quayLine, courtY } from '#game/world/terrain/valley.mjs'
import { bearing, swimDepth } from './swimming.mjs'
import { constrain, roomAt } from './collision.mjs'
import { toes } from './jump-link.mjs'
import { sample } from '#animation/motion.mjs'
const feelers = [
  [0, 0.64],
  [0, -0.72],
  [0.3, 0.46],
  [-0.3, 0.46],
  [0.3, -0.51],
  [-0.3, -0.51]
]
function surface(x, z, y, u, v) {
  let mismatch = 0
  for (const [a, b] of feelers) {
    const d = height(x + v * a + u * b, z - u * a + v * b) - y
    if (d > 0.292 || d < -0.317) return Infinity
    mismatch += Math.abs(d)
  }
  return mismatch
}
export function probeDrop(d, k) {
  if (
    d.destination ||
    d.demo ||
    k.hop ||
    !k.moving ||
    d.held ||
    d.clearance > 0.06 ||
    Math.abs(k.delta) > 0.34 ||
    k.speed < 0.16
  )
    return
  const { x, z, a } = d
  // The apron behind the narrow stone coping is ground at the same
  // level. A running forefoot can reach the lip while the body is there.
  const bank = d.lively && d.basis === courtY / unit && Math.abs(z - quayLine(x * unit) / unit) < 1.5
  const h = bank ? d.basis : blocks(x, z, d.basis)
  if (!bank && !stones.some(([a, b, r]) => Math.abs(x - a) < r + 1 && Math.abs(z - b) < r + 1)) return
  if (!Number.isFinite(h) || d.basis > h + 0.015) return
  const u = Math.sin(a),
    v = Math.cos(a),
    reach = bank ? (k.fast ? 1.24 : 0.95) : k.fast ? 0.756 : 0.685
  // Detect a discontinuity over a single short interval. A continuous
  // bank or an ordinary stair should never ask the player to jump.
  let edge = 0,
    prev = h,
    link = false
  for (let i = 1; i <= 7; i++) {
    const t = (i * reach) / 7,
      b = height(x + t * u, z + t * v)
    if (prev - b > 0.313) {
      edge = t
      break
    }
    prev = b
  }
  // The gap between adjacent slabs is too narrow for a footfall.
  // With an aligned neighbour, reserve its centre before the paw
  // reaches the downhill lip, even if the next slab is a bit higher.
  const slab = stones.find(([a, b, r, y]) => y === h && dist(x - a, z - b) <= r)
  if (slab && height(x + u * 0.878, z + v * 0.878) < h - 0.114 && !edge) {
    link = true
    edge = 0.878
  }
  if (!edge) return
  const want = edge + (k.fast ? 1.956 : 1.646)
  let best = null,
    score = Infinity
  const offer = (tx, tz, bonus = 0) => {
    const dx = tx - x,
      dz = tz - z,
      len = dist(dx, dz)
    if (len < 1.36 || len > 3.26 || dx * u + dz * v < (bonus ? 0.851 : 0.94) * len) return
    const y = bank ? bearing(tx, tz) : height(tx, tz),
      drop = h - y
    if (drop > 1.63 || (bank && swimDepth(tx, tz) < 0.45)) return
    if (bonus) {
      if (len > 2.95 || Math.abs(v * dx - u * dz) > 1.426 || drop < -0.526) return
    } else if (link || drop < 0.02) return
    // A narrow four-foot patch next to the side of a step still leaves
    // the extended hock and the tail above that step on the way down.
    if (!bonus && !roomAt(tx, tz, -0.091)) return
    // The support ring alone does not span the swept volume of a tucked
    // rear foot. Reserve a full pad beyond any nearby taller stone as well.
    for (const [sx, sz, r, top] of stones) {
      const rise = top - y
      if (rise < 0.124) continue
      const a = sx - tx,
        b = sz - tz
      const same = Math.abs(u * a + v * b) / Math.max(0.001, dist(a, b))
      if (dist(a, b) < r + 0.726 + 0.332 * same * same + 0.193 * smooth(0.2, 0.62, rise)) return
    }
    // Land on the water's support plane. The riverbed beneath a swimmer
    // need not be level under all four feet.
    const mismatch = bank ? 0 : surface(tx, tz, y, u, v)
    if (!Number.isFinite(mismatch)) return
    const cost = Math.abs(want - len) + Math.abs(v * dx - u * dz) * 1.64 + 0.17 * mismatch - bonus
    if (cost >= score) return
    // Reject paths crossing a raised ledge, a fence or the base of a tree.
    let a = x,
      b = z
    for (let j = 1; j <= 12; j++) {
      const t = j / 12,
        X = x + dx * t,
        Z = z + dz * t
      const lift = 2.69 * t * (1 - t),
        base = mix(h, y, t)
      const [p, q] = constrain(a, b, X, Z, height(a, b), base, lift, d.solid)
      if (dist(p - X, q - Z) > 0.002 || blocks(X, Z) > base + lift + 0.13) return
      a = p
      b = q
    }
    score = cost
    best = { x, z, dx, dz, h, y, link: !!bonus }
    if (bank) best.bank = true
  }
  for (const [a, b, r] of stones)
    if (r >= 0.83) {
      offer(a, b, 0.45)
      // A glancing approach may use the near side of a broad top while
      // retaining a complete patch for the four feet on touchdown.
      const slide = clamp((a - x) * v - (b - z) * u, -0.313, 0.313)
      if (Math.abs(slide) > 0.12 && r > 1.07) offer(a - v * slide, b + u * slide, 0.043)
    }
  if (!link)
    for (const angle of [0, 0.143, -0.143, 0.266, -0.266, 0.337, -0.337]) {
      const du = Math.sin(a + angle),
        dv = Math.cos(a + angle)
      for (const offset of [0, 0.24, -0.22, 0.46, -0.42, 0.62])
        offer(x + du * (want + offset), z + dv * (want + offset))
    }
  if (!best) return
  const jump = d.lib.跳跃
  const y0 = sample(jump, 5)['travel.com'],
    y1 = sample(jump, 22)['travel.com']
  const peak = sample(jump, 13.5)['travel.com'] - 0.5 * (y0 + y1)
  // Centre motion relative to a line from takeoff to landing. The absolute
  // apex lies earlier and lower on a larger drop. Units match the solver.
  const arch = clamp(0.503 + 0.206 * Math.abs(h - best.y) + (k.fast ? 0.112 : 0), 0.552, 0.91)
  const duration = Math.sqrt((8 * arch) / 24.6)
  const span = dist(best.dx, best.dz),
    prep = 5 / (1.28 * jump.fps)
  // A quay has room for the last half-stride before liftoff. On a small
  // stone reserve a shorter push. Both segments share the same tangent.
  const lead = bank
    ? Math.min(0.66 * edge, Math.max(1.05, d.speed) * prep * 0.77)
    : Math.min(0.264, 0.348 * edge, 0.097 * span, 0.096 + 0.065 * d.speed)
  const v0 = Math.min(d.speed, (1.47 * lead) / prep),
    v1 = Math.min((1.44 * lead) / prep, (0.72 * span) / duration)
  return {
    ...best,
    y0,
    y1,
    lead,
    span,
    prep,
    v0,
    v1,
    duration,
    scale: clamp(arch / Math.max(0.01, peak), 0.28, 0.83),
    rate: 17 / (duration * jump.fps)
  }
}
function travel(t, range, a, b) {
  return t * t * (3 - 2 * t) * range + t * (1 - t) * (a * (1 - t) - b * t)
}
export function downPose(d, p, t, k) {
  const b = d.descent || d.caught
  if (!b) return
  const u = clamp((t - 5) / 17, 0, 1),
    w = 4 * u * (1 - u)
  if (t >= 5 && t <= 22) {
    const c = mix(b.y0, b.y1, u)
    p['travel.com'] = c + (p['travel.com'] - c) * b.scale
  }
  // Lead the fall by looking down. Keep the rear pair extended until
  // clear, then place the front pair first. Position is analytic to make
  // a different render cadence and replay land on exactly the same patch.
  const down = smooth(-0.36, 0.33, b.h - b.y)
  p['head.nod'] += smooth(1, 7, t) * (1 - smooth(17, 22, t)) * mix(-4, 7, down)
  p['gaze.y'] = clamp(p['gaze.y'] - smooth(0, 5, t) * (1 - smooth(18, 25, t)) * mix(-6, 16, down), -100, 100)
  p['travel.pitch'] -= w * (mix(-8, 9, down) + 2.6 * (b.h - b.y))
  d.air = smooth(5, 8, t) * (1 - smooth(18.6, 22, t))
  if (!d.descent) return
  const { lead, prep, v0, v1, span, duration } = b
  const pace = k.moving && Math.abs(k.delta) < 1.37 ? Math.min(k.speed, span / duration, 3.96) : 0
  const advance = d.total
  if (!b.landed) {
    if (b.v2 == null || t < 9) b.v2 = pace * 0.654
    const f =
      (t < 5
        ? travel(t / 5, lead, v0 * prep, v1 * prep)
        : lead + travel(u, span - lead, v1 * duration, b.v2 * duration)) / span
    d.move(b.x + b.dx * f - d.x, b.z + b.dz * f - d.z, 1.12 * w)
    if (t < 5 || (b.bank && t < 6.38)) toes(p, t, lead / prep, true, smooth(0.17, 0.78, d.jump.initial))
    if (t >= 22) {
      b.landed = true
      b.rateOut = Math.min(pace, b.v2)
    }
  } else if (k.moving) {
    const v = (b.rateOut = mix(b.rateOut, pace * (0.78 + 0.22 * smooth(23, 25.3, t)), 0.174))
    d.move((v * Math.sin(d.a)) / HZ, (v * Math.cos(d.a)) / HZ)
  }
  const actual = HZ * (d.total - advance)
  d.speed = d.jump.pace = b.landed ? b.rateOut : actual
  if (!b.bank && t > 19 && t < 27.5)
    toes(p, t, b.rateOut ?? b.v2, false, smooth(0.14, 1.34, b.rateOut ?? b.v2))
}
