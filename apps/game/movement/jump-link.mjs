import { DT as step } from '#core/time.mjs'
import { wrap } from '#core/math.mjs'
// Horizontal momentum through the last grounded stride and the contact
// pair on impact. Height, body arc and facial pose come from the jump clip.
import { clamp, mix, smooth, dist } from '#game/world/terrain/land.mjs'
import { feet, channel } from '#animation/motion.mjs'
import { height, nearStones, stones } from '#game/world/terrain/terrain.mjs'
import { constrain } from './collision.mjs'
import { bankDrop, bearing } from './swimming.mjs'
const settle = (u, v, r) => u + clamp(v - u, -r, r)
export function motionJump(d) {
  return {
    initial: d.speed,
    launch: d.speed,
    pace: d.speed,
    travel: 0,
    last: 0,
    spent: 0,
    moving: d.speed > 0.24,
    exit: 0
  }
}
export function toes(p, t, speed, enter, ratio = 1) {
  const period = 1 / (24 * 1.05)
  for (let i = 0; i < 4; i++) {
    const k = feet[i] + '.',
      front = i < 2
    const centre = enter ? (front ? 2.58 : 3.67) : front ? 23.56 : 25.53
    const dz = clamp((centre - t) * speed * period, -0.176, 0.176) * ratio
    const weight = enter
      ? smooth(front ? 0.1 : 1.1, front ? 1.67 : 2.38, t)
      : smooth(front ? 26.42 : 27.5, front ? 25 : 26, t)
    const u = enter ? smooth(0, 1.9, t) * smooth(6.38, 4.96, t) : smooth(19, 22, t) * smooth(28, 26, t)
    p[k + 'stance'] *= mix(1, weight, ratio)
    p[k + 'groundZ'] += dz
    p[k + 'z'] = channel(k + 'z', p[k + 'z'] + 0.69 * dz * u)
    p[k + 'swing'] = channel(k + 'swing', p[k + 'swing'] + dz * 56 * u)
    if (enter && weight < 1) p[k + 'y'] += 0.036 * (1 - weight) * ratio
  }
}
// A sideways jump can finish beside a different stone from the one
// at takeoff. Leave room to land before a pad comes under load.
function fly(d, t, speed, dx, dz) {
  if (d.lively && !d.hop && !d.landing?.planned && t > 8 && t < 21) {
    // Free steering uses Driver.ground's estimate. A reserved landing
    // eases out over frames 20–22, giving one frame of full travel.
    // Include half a tick since this step has yet to move.
    const remaining = d.landing ? (21 - t) / 25.2 + step * 0.5 : ((22 - t) / 25.2) * 0.94
    const x = d.x + d.lx * remaining,
      z = d.z + d.lz * remaining
    const margin = 1.08
    if (nearStones(x, z, margin)) {
      const floor = height(x, z, d.basis)
      const active = smooth(8, 12, t) * smooth(21, 18, t) * smooth(0.21, 1.54, speed)
      for (const [a, b, r, top] of stones) {
        const u = x - a,
          v = z - b,
          span = dist(u, v),
          room = span - r
        // Never push a landing on top off the stone.
        if (room <= 0 || room >= margin || top <= floor + 0.1) continue
        const ahead = -(u * Math.sin(d.a) + v * Math.cos(d.a)) / span
        // With the landing fixed, the rear paws must also clear the
        // stone just crossed. Free jumps can still steer away from it.
        const reach = d.landing ? 1 : smooth(-0.35, 0.25, ahead)
        const ease = smooth(0.1, 0.45, room) * smooth(0.1, 0.25, top - floor) * reach
        const shift = (step * active * ease * Math.min(1.75, 11 * (margin - room))) / span
        dx += u * shift
        dz += v * shift
      }
    }
  }
  // The hind toes still press against the ground at the start of flight.
  // Release the wall normal over the same interval as the toe sweep,
  // keeping the tangent and any reserved landing intact.
  if (d.lively && d.jump.last && !d.landing && t < 6.38) {
    const [x, z] = constrain(
      d.x,
      d.z,
      d.x + dx,
      d.z + dz,
      d.basis,
      d.basis + d.clearance,
      1.27 * d.air,
      d.solid,
      null,
      true
    )
    const u = smooth(5, 6.38, t)
    dx = mix(x - d.x, dx, u)
    dz = mix(z - d.z, dz, u)
  }
  d.move(dx, dz, 1.27 * d.air)
}
// A tall wall was already limiting travel before the approach changed.
// Keep its push unless the sloping apron actually shortened this step.
function clippedByRim(d, x, z, dx, dz) {
  const [u, v] = constrain(x, z, x + dx, z + dz, d.basis, d.basis + d.clearance, 0, d.solid)
  return dist(u - d.x, v - d.z) > 1e-8
}
export function carryJump(d, k, p, t) {
  const j = d.jump
  if (!j || d.held || d.descent || d.caught) return false
  const planned = d.landing || d.hop
  // Reserving a landing can end travel just before the takeoff frame.
  // Let a braced wrist finish the push instead of dropping its offset.
  const braced = d.lively && j.last > 0 && t < 6.38 && (planned || t >= 5)
  if (braced) toes(p, t, j.last, true, smooth(0.23, 1.63, j.initial))
  if (t < 5) {
    if (!j.moving || planned) return false
    // Keep the last half stride, flex, then push through the back paws.
    const w = smooth(0, 1, t / 5),
      v = mix(j.initial, dist(d.lx, d.lz), w)
    const q = v * (1 - 0.446 * Math.sin((Math.PI * t) / 5) ** 2)
    d.speed = q
    j.pace = q
    const dx = Math.sin(d.a),
      dz = Math.cos(d.a),
      x = d.x,
      z = d.z,
      stride = q * step
    // A descending approach can hide the face of a stone. Keep the
    // walking clearance through compression. Only the forward component
    // of the actual slide should draw the forepaws back under the ribs.
    const edge = d.lively && nearStones(x, z, 1.45)
    d.move(stride * dx, stride * dz, 0, edge)
    let sweep = v * 0.667
    if (edge && stride > 0) {
      const share = clamp(((d.x - x) * dx + (d.z - z) * dz) / stride, 0, 1)
      if (j.last || (share < 1 - 1e-6 && clippedByRim(d, x, z, stride * dx, stride * dz))) {
        j.launch = j.initial * share
        sweep *= share
        j.last = Math.max(0.1, sweep)
      }
    }
    toes(p, t, Math.max(0.1, sweep), true, smooth(0.23, 1.63, j.initial))
    return true
  }
  if (t < 22) {
    const v = dist(d.lx, d.lz)
    const w = planned
      ? smooth(5, 6.51, t) * smooth(22, 20, t)
      : mix(smooth(5, 7.1, t), 1, smooth(0.21, 1.84, j.launch))
    const slow = planned ? 1 : k.moving ? mix(1, 0.8, smooth(19, 22, t)) : mix(1, 0.37, smooth(15, 22, t))
    fly(d, t, v, step * w * slow * d.lx, step * w * slow * d.lz)
    d.speed = j.pace = w * slow * v
    // Over an exposed lip the hind toes are still pushing at frame 5.
    // Finish the same release curve that a bound off the quay uses.
    if (d.lively && j.moving && !planned && !braced && t < 6.38) {
      const start = d.airStart?.y ?? d.basis + d.clearance
      const landing = d.airStart?.to ?? bearing(d.x + d.lx * 0.64, d.z + d.lz * 0.64, d.basis)
      const bank = bankDrop(start, landing)
      if (bank) toes(p, t, Math.max(0.1, v * 0.667), true, bank * smooth(0.23, 1.63, j.initial))
    }
    if (t > 19 && !planned) toes(p, t, Math.min(3.42, v * 0.74), false, smooth(0.21, 1.54, v))
    return true
  }
  if (planned) return false
  const angle = Math.abs(wrap(k.aim - d.a)),
    speed = k.moving ? k.speed * smooth(1.53, 0.14, angle) : 0
  // Compression absorbs approach velocity, then the new gait can take
  // over as soon as a diagonal pair is supporting the kitten.
  const stop = !k.moving || angle > 1.61
  const target = stop ? 0 : speed * (0.73 + 0.27 * smooth(24.02, 26.61, t))
  j.pace = settle(j.pace, target, step * (stop ? 15 : 10))
  if (t > 25.7 && !k.moving) j.pace = Math.max(0, j.pace - 0.1)
  d.speed = j.pace
  const v = d.speed * step
  d.move(Math.sin(d.a) * v, Math.cos(d.a) * v)
  if (t < 27.5) toes(p, t, j.pace, false, smooth(0.14, 1.34, j.pace))
  return true
}
export function exitJump(d, k) {
  if (!d.jump || d.held || d.caught || d.pending || d.hop || d.landing?.planned || !k.moving || d.t < 25.39)
    return false
  const s = d.jump.pace
  const id = s >= 2.6 && k.fast ? '疾跑' : k.slow ? '慢走' : '行走'
  d.start(id, 0.166)
  d.speed = s
  d.phase = id === '疾跑' ? 0.565 : 0.07
  return true
}
