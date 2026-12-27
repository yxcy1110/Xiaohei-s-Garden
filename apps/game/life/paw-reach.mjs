// Solve the last part of a swat against a round target in pad space.
// The close-up friend reacts a frame before the smaller yarn ball.
// Neither the moving solver nor the frame being replayed is sampled here.
import { Vector3 } from '#three/three.module.js'
import { channel } from '#animation/motion.mjs'
import { clamp, smooth } from '#game/world/terrain/terrain.mjs'
import { ahead } from './targets.mjs'
import { ballRadius } from './toys.mjs'
import { phaseAt } from './cues.mjs'

export function swatPoint(d, ball) {
  const v = ahead(d, d.a - 0.333, ball ? 1.051 : 0.979)
  v.y += ball ? ballRadius : 0.529
  return v
}

function roundGap({ x, y, z }, ball) {
  // Tangent approximation of the two rounded surfaces. Reference centres
  // and stride gain are measured at frames 10/11 of the authored swat.
  const dx = x + 0.34
  const dy = y - (ball ? 0.352 : 0.356)
  return ball ? z - 0.703 + 1.32 * dy * dy + 1.16 * dx * dx : z - 0.761 + 1.06 * dy * dy + 0.9 * dx * dx
}

// Place the friend a little nearer on a steep uphill slope. Evaluate the
// same round surface used by the foreleg, before choosing a landing.
export function inviteReach(k, point) {
  if (!k.g.toLocal) return 1.112
  const centre = k.g.toLocal(new Vector3(point.x, point.y + 0.284, point.z))
  const gap = roundGap(centre, false)
  return 1.112 - clamp(gap - clamp(gap, -0.024, 0.089), -0.052, 0.055)
}

// Capture the resting centre once, before takeoff. Following its live
// stretch (or its launch) would jerk the foreleg upwards on the way out.
function reach(k, ball, lying) {
  const b = k.environment.buddy
  const point = lying ?? (ball ? swatPoint(k.d, true) : { x: b.x, y: b.base + 0.284, z: b.z })
  const centre = k.g.toLocal(new Vector3().copy(point))
  const gap = roundGap(centre, ball)
  const u = clamp(gap * (ball ? 205 : 231), -8, 22)
  // Share a long reach with the shoulder. The small change in lift
  // cancels the vertical component of the curved limb extension.
  const swing = Math.max(0, u - 10) * 0.32
  const stride = u - 0.86 * swing
  const raise =
    0.0022 * stride + 0.16 * clamp(centre.y - (ball ? ballRadius : 0.284), -0.12, 0.12) - 0.0055 * swing
  return { swing, stride, raise }
}

export function fitSwat(k, a, t, p) {
  // A crumpled paper on the ground is about as round as the ball, but it is not
  // moved into place: the pad goes to where it lies.
  const found = a.gift != null
  const ball = a.id === '传球' || found
  if (!ball && a.id !== '玩伴') return
  const f = phaseAt(a.knots, t)
  const w = smooth(4, ball ? 11 : 10, f) * smooth(17, 11, f)
  if (!w) return
  const at = found ? a.spot.target : null
  const r = (a.swat ??= reach(k, ball, at && { x: at.x, y: at.y + ballRadius, z: at.z }))
  for (const key of ['stride', 'raise', 'swing']) {
    const id = 'FR.' + key
    p[id] = channel(id, p[id] + w * r[key])
  }
}
