import { wrap } from '#core/math.mjs'
// Look ahead along the velocity that will actually reach the ground.
// The input stick can already point behind a still turning cat. Resolve
// a projected contact into inward and tangent components before the last
// stride. The exact fence test remains authoritative on the actual tick.
import { constrain } from './collision.mjs'
import { clamp, smooth, mix, dist, nearStones, stones } from '#game/world/terrain/terrain.mjs'
const step = 0.24,
  stopGap = 0.041,
  margin = 0.012,
  minTangent = 0.112,
  minProgress = 0.14 // Same fraction as Driver.move.

// As slip fades, a corner can alternately steer the next stride left
// and right. Check where the stick itself would take us before restarting.
function wedged(d, contact, ground, tx, tz, gap, tangent, slide, length) {
  const { x, z, solid } = d
  const base = d.basis + d.clearance
  const [u, w] = constrain(x, z, x + step * tx, z + step * tz, ground, base, 0, solid, contact, true)
  if (!contact.corner) return false

  const forward = (u - x) * tx + (w - z) * tz
  // Slow progress can lead out of a tight turn. Only brake a moving
  // gait here if the two faces actually push our probe backwards.
  if (forward >= 0 && d.id !== '站立') return false
  if (forward >= stopGap + margin || Math.min(gap, forward) >= stopGap) return false

  // The last bit of headroom and a push to the opposite side don't
  // count as room to follow the anticipated tangent.
  const side = (u - x) * tz - (w - z) * tx
  const limit = forward < 0 ? stopGap : step * mix(minProgress, minTangent, slide)
  if (side * Math.sign(tangent) < limit) return true

  // A second face further ahead may promise more lateral motion than
  // a short first step can deliver. Check that step in borderline cases.
  if (d.id !== '站立' || Math.abs(tangent) >= minProgress || length >= step) return false
  const [a, b] = constrain(x, z, x + length * tx, z + length * tz, ground, base, 0, solid, null, true)
  return Math.abs((a - x) * tz - (b - z) * tx) < length * minTangent
}

export function approachWall(d, k, ground) {
  const v = Math.max(d.speed, k.speed)
  const motor = d.motor
  if (v < 0.015 || !k.moving || k.hop || d.held || d.pending) return
  // On a slab the footfall planner owns the gap. Treating the next
  // slab as a wall would steer a sprint off the side before takeoff.
  if (nearStones(d.x, d.z) && stones.some(([x, z, r]) => dist(d.x - x, d.z - z) <= r)) return
  const error = wrap(k.aim - d.a)
  const dir = d.a + (motor.slip || 0)
  const anticipated = wrap(dir + clamp(wrap(k.aim - dir), -0.28, 0.28) * 0.51)
  const brake = 6.68 + 11.9 * smooth(1.85, 5.07, v),
    delay = 0.113
  const span = v * (delay + (0.5 * v) / brake) + 0.146
  const px = d.x,
    pz = d.z
  const samples = Math.max(1, Math.ceil(span / step))
  const x = Math.sin(anticipated),
    z = Math.cos(anticipated)
  const basis = d.basis + d.clearance
  // A wedged gait can have motor speed but no travel. Keep checking
  // through the last braking tick, when a tiny push can reset stuck.
  const stopping =
    (d.stuck > 0.294 || (d.speed < 0.06 && motor.acc < 0)) && d.id !== '游泳' && Math.abs(motor.rate) < 0.18
  const track = d.lively && (d.id === '站立' || stopping)
  const onFoot = d.lively && nearStones(px, pz, span + 1.35)
  const contact = track || onFoot ? {} : null
  for (let j = 1; j <= samples; j++) {
    const L = (j * span) / samples
    const a = px + L * x,
      b = pz + L * z
    const [u, w] = constrain(px, pz, a, b, ground, basis, 0, d.solid, contact, onFoot)
    const r = dist(a - u, b - w)
    if (r < 0.00001) continue
    const nx = (a - u) / r,
      nz = (b - w) / r
    const inward = nx * x + nz * z
    if (inward < 0.057) return
    // Distance to the supporting tangent at the first obstructed sample.
    let gap = Math.max(0, L * inward - r)
    // A step or ledge rejects the whole obstructed axis. That gives a
    // projected gap of zero even when the last probe was a metre away.
    // Locate the lip between probes, so a wading cat can reach the bank.
    if (gap < 1e-6) {
      let lo = ((j - 1) * span) / samples,
        hi = L
      for (let n = 0; n < 5; n++) {
        const m = (lo + hi) * 0.5,
          ax = px + m * x,
          az = pz + m * z
        const [hx, hz] = constrain(px, pz, ax, az, ground, basis, 0, d.solid, null, onFoot)
        if (dist(ax - hx, az - hz) < 1e-5) lo = m
        else hi = m
      }
      gap = lo * inward
    }
    const tx = Math.sin(k.aim),
      tz = Math.cos(k.aim)
    const into = nx * tx + nz * tz
    if (into < -0.031) return
    const tangent = tx * nz - tz * nx
    const corrected = wrap(Math.atan2(tangent * nz, -tangent * nx) - k.aim)
    // Near a low lip keep an almost straight run lined up for a jump.
    // A more oblique approach still rolls onto the tangent.
    const side = Math.abs(tangent)
    const slide = contact?.edge ? smooth(0.21, 0.64, side) : smooth(0.074, 0.47, side)
    if (Math.abs(error) < 1.05 && !d.destination && into > 0) {
      const deflect = slide * smooth(span * 0.938, 0.009, gap)
      k.aim = wrap(k.aim + corrected * deflect)
    }
    const stop = brake * delay
    const safe = Math.sqrt(stop * stop + 2 * brake * Math.max(0, gap - margin)) - stop
    // A head-on lip returns the travel direction as its normal. Rounding can
    // leave that dot product just above one, so clamp before the root. A NaN
    // speed here would never leave the motor, while the position stays finite.
    const through = Math.sqrt(Math.max(0, 1 - inward * inward))
    const room = clamp(Math.max(through * 0.813, side) * 0.963, 0, 1)
    const allowed = Math.hypot(safe, room * k.speed)
    k.speed = Math.min(k.speed, allowed)
    if (gap < stopGap + margin && into > 0.91) {
      const blocked = gap < stopGap && side < minTangent
      if (blocked || (track && wedged(d, contact, ground, tx, tz, gap, tangent, slide, L))) {
        k.speed = 0
        k.moving = false
        k.aim = d.a
      }
    }
    k.delta = wrap(k.aim - d.a)
    return
  }
}
