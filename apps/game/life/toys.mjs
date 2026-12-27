import { DT } from '#core/time.mjs'
import { height, water, mix, smooth } from '#game/world/terrain/terrain.mjs'
import { gap, heading } from './targets.mjs'
import { rollOver, stepBody } from './offer-motion.mjs'

export const ballRadius = 0.209
const gravity = 14.8
const landingTimes = [0.68, 0.896, 1]
const gains = [1, 0.44, 0.17]

// Piecewise ballistic flight. Horizontal travel is continuous across the
// impacts. Each smaller arc loses vertical speed and has a shorter flight.
export function throwBall(from, to, pass = false) {
  return {
    kind: '球',
    from: { ...from },
    to: { ...to },
    x: from.x,
    y: from.y + ballRadius,
    z: from.z,
    reach: 0,
    angle: heading(from, to),
    spin: 0,
    age: 0,
    hit: 0,
    squash: 0,
    carried: false,
    duration: (pass ? 0.72 : 0.95) + gap(from, to) * 0.091,
    pass
  }
}
// A ball the player let go. It starts with a body of its own and follows real
// bounces until it lies still. From then on it is the same ball as above: a
// swat, a pick up and a drop work on it without making another one.
export function looseBall(body, tint = '') {
  const at = { x: body.x, y: body.y, z: body.z }
  return {
    kind: '球',
    from: at,
    to: { ...at },
    x: at.x,
    y: at.y + ballRadius,
    z: at.z,
    reach: 0,
    angle: Math.atan2(body.vx, body.vz),
    spin: 0,
    age: 0,
    hit: 0,
    squash: 0,
    carried: false,
    duration: 1,
    pass: false,
    tint,
    body
  }
}
// One fixed step for a loose ball. Returns the impact, if there was one.
export function rollBall(b, spec, solid) {
  const q = b.body
  const hit = stepBody(q, spec, solid)
  b.age += DT
  b.squash = hit && hit.on !== '水' ? Math.min(0.2, hit.v * 0.026) : b.squash * 0.86
  b.x = q.x
  b.y = q.y + ballRadius
  b.z = q.z
  if (q.still) settleBall(b)
  return hit
}
export function settleBall(b) {
  const q = b.body
  b.hit = 3
  b.squash = 0
  b.to = { x: q.x, y: q.y, z: q.z }
  b.wool = q.q
  b.body = null
  b.rest = true
}
// The wool of a ball that was thrown by hand has an orientation of its own.
// `angle` and `spin` add the roll since the last contact.
export function woolOf(b) {
  const q = [...(b.body?.q ?? b.wool)]
  if (!b.body) rollOver(q, Math.sin(b.angle) * b.spin, Math.cos(b.angle) * b.spin, 1)
  return q
}
// A swat or a drop changes the rolling axis, not the orientation of the
// stitched pattern at the point of contact. The ball stays the same object, so
// whoever keeps track of it still holds the one that is on screen.
export function returnBall(b, target) {
  const firstRoll = { angle: b.angle, spin: b.spin }
  if (b.body || b.wool) b.wool = woolOf(b)
  Object.assign(b, throwBall({ x: b.x, y: b.y - ballRadius, z: b.z }, target, true), { firstRoll })
  delete b.body
  delete b.rest
  return b
}
export function feather(at, seed) {
  return {
    kind: '羽毛',
    x: at.x,
    z: at.z,
    y: at.y + 0.74,
    origin: { ...at },
    age: 0,
    seed,
    slack: 0,
    carried: false,
    hit: 0
  }
}
// Once the cat has swatted a feather its flight starts at the paw.
// Keep this anchor in the simulation so a random seek catches the same arc.
export function flick(b) {
  b.strike = { x: b.x, y: b.y, z: b.z }
  b.hit = 1
}
export function playToy(q) {
  const b = q.toy
  // A loose ball is stepped with the other things in the yard, once per tick.
  if (!b || b.carried || b.body || b.rest) return
  b.age += DT
  if (b.kind === '羽毛') {
    const t = b.age
    const x = t * 3.17 + b.seed,
      s = Math.sin(x)
    if (b.hit) {
      const start = b.strike
      const u = Math.min(1, (b.hit++ * DT) / 0.72)
      const ease = smooth(0, 1, u)
      const arc = Math.sin(Math.PI * u)
      b.x = mix(start.x, b.origin.x, ease) + 0.21 * arc * Math.sin(b.bearing)
      b.z = mix(start.z, b.origin.z, ease) + 0.21 * arc * Math.cos(b.bearing)
      b.y = mix(start.y, b.origin.y + 0.74, ease) + 0.653 * arc
    } else {
      b.slack = mix(b.slack, q.lead?.held ? 0.24 : 1, 0.114)
      if (!q.lead) b.lift = (b.lift || 0) * 0.84
      b.x = b.origin.x + b.slack * (0.33 * s + 0.09 * Math.sin(2.15 * x))
      b.z = b.origin.z + b.slack * 0.32 * Math.sin(x * 0.73)
      b.y = b.origin.y + 0.74 + (b.lift || 0) + b.slack * (0.25 * Math.sin(4.1 * t) + 0.145 * Math.cos(7 * t))
      if (b.resume) {
        const t0 = b.resume
        const w = smooth(0, 0.137, t - t0.t)
        b.x = mix(t0.x, b.x, w)
        b.z = mix(t0.z, b.z, w)
        b.y = mix(t0.y, b.y, w)
        if (w === 1) b.resume = null
      }
    }
    return
  }
  const u = Math.min(1, b.age / b.duration)
  const frac = u * (1.52 - 0.52 * u)
  const x = mix(b.from.x, b.to.x, frac),
    z = mix(b.from.z, b.to.z, frac)
  const along = mix(b.from.y, b.to.y, frac)
  const y = Math.max(water, height(x, z, along))
  let phase = 0
  while (phase < 2 && u > landingTimes[phase]) phase++
  const start = phase ? landingTimes[phase - 1] : 0
  const end = landingTimes[phase]
  const flight = 0.5 * gravity * (end - u) * (u - start) * b.duration ** 2
  b.spin += gap(b, { x, z }) / ballRadius
  b.reach = frac
  b.x = x
  b.z = z
  b.y = Math.max(y, along) + ballRadius + Math.max(0, flight)
  b.squash =
    0.22 * gains[phase] * smooth(0.047, 0, Math.abs(u - end)) + 0.084 * smooth(0.04, 0, Math.abs(u - start))
  if (u >= 1) b.squash = 0
  b.hit = u >= 1 ? 3 : phase
}
// A ball of the player's is where it can be seen: on its way up from `pick`, at
// the lips, on its way down to the release. The kitten's own toy stays at the
// place where it was picked up, as in the takes from before 0.6.
const held = { ahead: 1.3, up: 0.62 }
export function mouthBall(q, pose) {
  const b = q.toy
  if (!b?.carried || !b.pick) return
  const s = Math.sin(pose.yaw) * held.ahead,
    c = Math.cos(pose.yaw) * held.ahead
  const p = { x: pose.x + s, y: pose.y + held.up + ballRadius, z: pose.z + c }
  const down = q.task?.release
  if (pose.id === '叼起') blend(p, b.pick, 1 - smooth(20, 23.6, pose.t))
  else if (pose.id === '放球' && down) blend(p, { ...down, y: down.y + ballRadius }, smooth(15.4, 19, pose.t))
  b.x = p.x
  b.y = p.y
  b.z = p.z
}
function blend(p, to, w) {
  for (const key of ['x', 'y', 'z']) p[key] = mix(p[key], to[key], w)
}
export function carryBall(q, on, place, target = place) {
  const b = q.toy
  if (!b) return
  b.carried = on
  if (b.body || b.wool) {
    b.wool = woolOf(b)
    b.spin = 0
  }
  delete b.body
  delete b.rest
  b.age = 0
  b.squash = 0
  // Only for a ball of the player's, see mouthBall.
  delete b.pick
  if (on && b.gift != null) b.pick = { x: b.x, y: b.y, z: b.z }
  if (!on) {
    b.firstRoll = { angle: b.angle, spin: b.spin }
    b.spin = 0
    b.from = { ...place }
    b.to = { ...target }
    if (gap(place, target) > 0.001) b.angle = heading(place, target)
    b.duration = 0.27 + Math.min(0.16, gap(place, target) * 0.66)
    b.x = place.x
    b.y = place.y + ballRadius
    b.z = place.z
  }
}
