// How the walk and the gallop take over from each other: where the new stride is
// entered, and what becomes of the old one while the new one comes in.
import { feet, channel, sampleTrack } from '#animation/motion.mjs'
import { blendPose } from '#animation/blend.mjs'
import { arch } from '#game/character/suspension.mjs'
import { mix, dist, smooth } from '#game/world/terrain/terrain.mjs'
import { DT as dt, HZ } from '#core/time.mjs'
import { rot } from '#core/math.mjs'
import { hub } from './origin.mjs'
import { wristScale } from './footing.mjs'

// Speeding up: the hind pair carries the gallop until 0.833. The crossfade of
// 0.162 s is a quarter of a stride at the speed of the change, so from here on
// the push fills all of it and the kitten takes off as the walk has faded out.
const push = { phase: 7 / 12, down: ['HL', 'HR'], up: ['FL', 'FR'] }
// Slowing down: a loaded pad that the walk puts down close to its last print
// never loses its weight. The support plane then keeps the old print and pulls
// at the paw on a grade. The entries that do this shift with the phase of the
// exit, along one line for each pad, so no single entry is clear of them all.
// These two are, before and after a cut anywhere from 0.39 to 0.47.
const cut = 0.43
const front = { phase: 15 / 16, down: ['FR', 'HR'], up: ['HL'] },
  hind = { ...front, phase: 13 / 16 }

// The player's own gait may put its feet down at other times. These moments
// mean nothing without the right pads on the ground.
function fits(clip, { phase, down, up }) {
  const stance = f =>
    sampleTrack(clip.curves[f + '.stance'], clip.end * phase, f + '.stance', clip.interpolation)
  return down.every(f => stance(f) > 99) && up.every(f => stance(f) < 50)
}

const entry = (prev, next) => (next === '疾跑' ? push : prev < cut ? front : hind)
export const onBeat = (prev, next, clip) => !!clip && fits(clip, entry(prev, next))

// `clip` is the gait about to start. Takes from before 0.6 leave it out: they
// entered half of their gallops on the front pair, which drags a pad along the
// ground and drops the chest first, and have to replay as they were.
export function entryPhase(prev, next, clip) {
  if (onBeat(prev, next, clip)) return entry(prev, next).phase
  if (next === '疾跑') return prev % 0.5 < 0.23 ? 0.565 : 0.217
  return prev > 0.5 ? 0.049 : 0.295
}

// Strides per second. Turning on the spot takes steps, too.
export function cadence(d, id) {
  const { motor } = d,
    run = id === '疾跑'
  return Math.max(
    d.held ? 24 / d.lib[id].end : 0,
    (d.lastStride * HZ) / d.strides[id],
    Math.abs(motor.rate) / (run ? 1.37 : 1.13),
    run ? 1.53 : mix(0.935, 2.68, smooth(0.18, 2.12, Math.abs(motor.rate) + Math.abs(motor.angular) * 0.069))
  )
}

// The old pose fades from where it stood still. Two things may not stand still
// with it. Its prints belong to the ground, not to the body that moves on, and a
// body that was coming down would stop in mid-air.
//
// No joint is carried on past the two gaits at a speed of its own. In a tight
// turn that made the skin fold into itself. Staying between them lowers the risk
// but rules nothing out, so a change here needs the surface checked again. Only
// the whole kitten may rise, and a paw without weight fold up. `id` and `phase`
// are the gait that ends, `spot` is where its last pose was struck.
export function takeOver(d, id, phase, spot) {
  const rise = (arch(id, phase) - arch(id, phase - cadence(d, id) * dt)) / dt
  return { ...spot, rise, age: 0, at: null, held: null }
}

// Between two steps a hand or a jump cut may move the kitten. The prints go
// with it.
export function follow(q, { x, z }) {
  if (q.at) {
    q.x += x - q.at.x
    q.z += z - q.at.z
  }
}

// The body goes on at the speed it had and slows to a rest: how far in all, and
// how far by now. Upwards it takes the whole crossfade. Downwards it stops short
// of `room`. The suspension gives 0.051 and no more, and the crossfade takes back
// about half. Any further and all four paws are pressed on the ground.
const room = 0.1
function reach({ swap: { rise }, duration }) {
  const free = (Math.abs(rise) * duration) / 3
  return rise > 0 ? free : free / (1 + free / room)
}
function coast(d) {
  const { rise } = d.swap,
    all = reach(d)
  if (!all) return 0
  const s = Math.min(1, (d.mixTime * Math.abs(rise)) / (3 * all))
  return Math.sign(rise) * all * (1 - (1 - s) ** 3)
}

// The weight the new gait puts on a pad over the next 0.06 s, as far as the
// crossfade goes. It eases off before the paw is lifted. Dropped at once, the
// paw would have to catch up with the body in a single step.
const ahead = 0.06
function bearing(d, f) {
  const key = f + '.stance',
    { curves, end, interpolation } = d.lib[d.id],
    hz = cadence(d, d.id),
    left = d.duration - d.mixTime
  let sum = 0
  for (let i = 1; i <= 3; i++) {
    const phase = (d.phase + hz * Math.min(left, (ahead * i) / 3)) % 1
    sum += sampleTrack(curves[key], phase * end, key, interpolation)
  }
  return sum / 3
}

// The pose of this step. `target` is the new gait, `w` its share.
export function carryOver(d, target, w) {
  const { swap: q, from } = d
  // Slowing down, a pad that bears weight in both gaits stays on its print. Not
  // when speeding up: the body leaves the hind prints behind so fast that it
  // would be held down on a grade.
  const both = f => from[f + '.stance'] >= 99 && target[f + '.stance'] >= 99
  q.held ??= d.id === '疾跑' ? [] : feet.filter(both)
  q.at = { x: d.x, z: d.z }
  q.age = d.mixTime
  if (w >= 1) return target
  // Once the beat of the new gait is over, that pad swings like any other. The
  // old print is done with. Its weight would come back and pull at the paw.
  for (const f of q.held) if (target[f + '.stance'] < 1) from[f + '.stance'] = 0
  q.held = q.held.filter(f => target[f + '.stance'] >= 1)
  const old = { ...from }
  for (const f of feet) {
    const X = f + '.groundX',
      Z = f + '.groundZ',
      [u, v] = rot(from[X], from[Z] + hub, q.a),
      [x, z] = rot(u + q.x - d.x, v + q.z - d.z, -d.a)
    old[X] = x
    old[Z] = z - hub
  }
  const p = blendPose(old, target, w)
  letGo(p, old, target, w, d.id !== '疾跑')
  for (const f of q.held) {
    const X = f + '.groundX',
      Z = f + '.groundZ',
      dx = old[X] - p[X],
      dz = old[Z] - p[Z],
      load = bearing(d, f)
    // A long stop can leave the new wrist more than a paw behind the
    // print. Share the reach with the wrist as a loaded pad normally
    // does on its first anchored step, before the skin runs out of give.
    const reach = dist(dx, dz)
    const share = 0.4 * wristScale(reach) * smooth(0.09, 0.195, reach) * smooth(15, 95, load)
    p[f + '.x'] += dx * share
    p[f + '.z'] += dz * share
    p[f + '.stance'] = load
    p[X] = old[X]
    p[Z] = old[Z]
  }
  const add = (key, v) => {
    p[key] = channel(key, p[key] + v)
  }
  if (q.rise > 0) {
    // The kitten rises as a whole. Left to the suspension, which has little to
    // give above a gallop, the body would hit its limit and drop off it again.
    add('travel.height', coast(d) * (1 - w))
  } else if (d.id !== '疾跑') {
    // While the body sinks, a paw without weight folds up under it. It would be
    // pressed on the ground and dragged to its next print. The pose stands on its
    // lowest paw, though. From 2.3 on the body drops when there is none left.
    const s = Math.min(1, d.mixTime / d.duration),
      lift = 1.7 * reach(d) * 4 * s * (1 - s)
    for (const f of feet) add(f + '.y', lift * (1 - p[f + '.stance'] / 100))
  }
  return p
}

// The height the body is carried at.
export const rideOver = (d, target, w) => mix(d.oldY + coast(d), target, w)

// Stances with different anchor points are separate steps. Release the wrist
// between the old and new support instead of dragging it.
export function letGo(p, from, target, w, slowing = false) {
  for (const f of feet) {
    const X = f + '.groundX',
      Z = f + '.groundZ',
      load = f + '.stance'
    const u = smooth(0.008, 0.145, dist(target[X] - from[X], target[Z] - from[Z]))
    const gain = 1 - u * 4 * w * (1 - w)
    // As a gallop ends, the swinging paw can sweep back over its old
    // print. Give the outgoing load the full release curve, independent
    // of that distance. A shared print gets its bearing in carryOver.
    if (slowing && u < 1 && from[load] > 0)
      p[load] = from[load] * (1 - w) * (1 - 2 * w) ** 2 + target[load] * w * gain
    else p[load] *= gain
  }
}
