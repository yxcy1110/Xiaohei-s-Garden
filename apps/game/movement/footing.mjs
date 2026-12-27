import { sample, feet, channel } from '#animation/motion.mjs'
import { DT as dt } from '#core/time.mjs'
import { height, smooth, dist, stones, nearStones } from '#game/world/terrain/terrain.mjs'
import { rot, mix, clamp } from '#core/math.mjs'
import { hub } from './origin.mjs'
import { landGait } from './steering.mjs'

// A full side roll has nearly 4.4 units of root travel. Shorten that
// translation on a narrow shelf before the first shoulder touches. The
// body can still complete its rotation without dropping on the low ear.
export function rollRoom(d, id) {
  const dream = id === '梦中翻身'
  if (id !== '左翻滚' && id !== '右翻滚' && !dream) return 1
  const m = d.lib[id],
    key = sample(m, dream ? m.end * 0.54 : m.end)
  const dx = key['travel.side'],
    dz = key['travel.forward'],
    span = dist(dx, dz)
  if (span < 0.02) return 1
  const [ux, uz] = rot(dx / span, dz / span, d.a)
  const base = height(d.x, d.z)
  let prev = base
  for (let l = 0.047; l < span + 0.69; l += 0.047) {
    const x = d.x + l * ux,
      z = d.z + l * uz,
      h = height(x, z)
    if (Math.abs(h - prev) > 0.241 || (Math.abs(h - base) > 0.69 && Math.abs(h - prev) > 0.137)) {
      return clamp((l - 0.733) / span, 0, 1)
    }
    prev = h
  }
  return 1
}

// A stationary jump should start and end on the same prints. Bring the
// shoulders and forepaws in together before blending, so letGo sees the
// same support on both sides of a transition. Keep the normal step up
// when the ground below no longer has room for a whole pad.
const lowerPad = room => smooth(0.325, 0.395, room)
export function collectPaws(p, d) {
  if (!d.lively) return
  const jumping = d.id === '跳跃'
  if (jumping && (d.jump?.moving || d.descent || d.hop || d.caught)) return
  const still = !d.held && (jumping || d.id === '站立')
  // A returning heel can trail another 0.16 beyond the bent pad. Only
  // that part of the jump needs the wider search around the hips.
  const heel = jumping && d.t > 16 ? smooth(25.4, 23.1, d.t) : 0
  const margin = !still ? 0.84 : heel ? 1.04 : 0.92
  if (!nearStones(d.x, d.z, margin)) return
  const ready = jumping ? smooth(6.38, 5.25, d.t) + smooth(16, 20.4, d.t) : 1
  if (!ready) return
  for (const [x, z, radius, top] of stones) {
    const rise = smooth(0.12, 0.21, top - d.basis - d.clearance)
    if (!rise) continue
    const [a, b] = rot(x - d.x, z - d.z, -d.a)
    const length = dist(a, b),
      room = length - radius
    if (room <= 0 || room >= margin) continue
    const toward = smooth(0.1, 0.75, b / length)
    let pull = clamp(0.84 - room, 0, 0.25) * rise * toward * lowerPad(room) * ready
    // Stay tucked next to a high face even in the hand. At a low lip,
    // allow the wrists to reach the top, then ease them back from the
    // previous shoulder position as the kitten takes its own weight.
    if (d.held) pull *= smooth(0.29, 0.35, top - d.basis - d.clearance)
    if (room < 0.84 && d.lastBody && d.id === '站立' && !d.from) {
      const prior = clamp((p['chest.z'] - d.lastBody['chest.z']) / 0.42, 0, 0.25)
      pull = clamp(pull, prior - 2.5 * dt, prior + 2.5 * dt)
    }
    // A second rim can be beside the toes or behind a heel. Reserve
    // the width of the bent pad in the standing print, before pinning
    // it, and use the same print again on touchdown.
    if (still) {
      const weight = rise * ready * lowerPad(room)
      for (const leg of feet) {
        const front = leg[0] === 'F'
        const X = leg + '.groundX',
          Z = leg + '.groundZ'
        const dx = d.base[X] - a,
          dz = d.base[Z] + hub - (front ? pull : 0) - b
        const span = dist(dx, dz)
        const gap = span - radius
        if (span < 0.001 || gap >= 0.48) continue
        const shift = (weight * clamp(0.32 - gap, 0, 0.15)) / span
        p[X] += dx * shift
        p[Z] += dz * shift
        p[leg + '.x'] += dx * shift
        p[leg + '.z'] += dz * shift
        // Gauge the tuck at the print itself. Keep a small bend past
        // neutral so a tucked thigh still clears the belly.
        if (!front && heel) {
          const tuck = weight * smooth(0.48, 0.34, gap) * heel
          const swing = leg + '.swing'
          p[swing] += tuck * Math.max(0, p['stride.rear'] + 5 - p[swing])
        }
      }
    }
    if (!pull) continue
    if (landGait(d.id)) {
      // Hand the print back to the stride as it takes over.
      const rest = pull * smooth(0.72, 0.1, d.mixTime / d.duration)
      p['FL.groundZ'] -= rest
      p['FR.groundZ'] -= rest
      continue
    }
    p['chest.z'] = channel('chest.z', p['chest.z'] - 0.42 * pull)
    p['chest.y'] = channel('chest.y', p['chest.y'] + 0.32 * pull)
    // Keep a returning wrist behind the edge until the pad can take weight.
    const landing = jumping ? smooth(16, 20, d.t) * smooth(23, 21, d.t) : 0
    for (const f of ['FL.', 'FR.']) {
      p[f + 'groundZ'] -= pull
      p[f + 'z'] = channel(f + 'z', p[f + 'z'] - 0.8 * pull * (1 + landing))
    }
  }
}

// A tight turn sweeps the outside shoulder and then the hip past the
// wall. Share the lean along the trunk. At a standstill only the feet
// need to collect. All offsets stay in the pose, clear of world pins.
function roundStone(p, d, a, b, radius, rise, turn) {
  const side = a < 0 ? 1 : -1
  if (side * d.motor.rate > 0) {
    const gap = dist(a, b - clamp(b, -0.415, 0.32)) - radius
    const lean = rise * turn * smooth(0.86, 0.48, gap) * smooth(0.05, 0.35, side * d.motor.bend)
    const bias = 0.09 * side * lean
    p['root.x'] = channel('root.x', p['root.x'] + bias)
    p['chest.x'] = channel('chest.x', p['chest.x'] + bias * smooth(-0.8, 0.28, b))
  }
  // The stone can still catch a passing heel after it leaves the view
  // ahead. Only draw in the unloaded foot, up to its normal swing width.
  const h = a < 0 ? 'HR.' : 'HL.'
  const gap = dist(a - d.base[h + 'groundX'], b - d.base[h + 'groundZ'] - hub) - radius
  const tuck = rise * turn * smooth(0.63, 0.23, gap) * smooth(82, 6, p[h + 'stance'])
  p[h + 'x'] += side * tuck * clamp(0.12 - side * p[h + 'x'], 0, 0.12)
}

const heels = ['HL.', 'HR.']
// When running past a taller stone, tuck a swinging forepaw before the
// toe reaches its vertical face. Aim the next pad just outside the worn
// rim. PawAnchors still owns any foot already bearing weight.
function passStone(p, d, jumping, landing) {
  // A standing jump folds the head farther forward on landing. On a
  // descent even a lip level with the hips may be above the muzzle.
  const standing = jumping && !d.jump?.moving
  // The gallop has its own passing arc. Its last pose already includes
  // a wrist tuck, so let the deeper walking fold come in with the gait.
  const walk = !jumping && d.id !== '疾跑'
  const blend = !jumping && d.from ? smooth(0, d.duration, d.mixTime) : 1
  const turning = walk ? smooth(0.3, 2.5, Math.abs(d.motor.rate)) : 0
  for (const [x, z, radius, top] of stones) {
    const step = top - d.basis - d.clearance
    const rise = smooth(0.08, 0.25, step)
    if (!rise && !standing) continue
    const [a, b] = rot(x - d.x, z - d.z, -d.a)
    const flank = walk ? blend * smooth(0.18, 0.82, (Math.abs(a) - 0.31) / radius) : 0
    const arc = flank * turning
    if (arc) roundStone(p, d, a, b, radius, rise, arc)
    // A walking heel can sweep back onto a rim behind the hips. Its
    // next print can already have changed while the foot is in flight.
    // Follow the swing until the pad actually starts taking weight.
    if (walk && b < -hub) {
      const room = dist(a, b) - radius
      if (room >= 1.3) continue
      const weight = rise * lowerPad(room) * smooth(-hub, -radius, b)
      for (const h of heels) {
        const X = h + 'groundX',
          Z = h + 'groundZ'
        const load = 0.01 * p[h + 'stance']
        const dx = mix(d.base[X] + p[h + 'x'], p[X], load) - a
        const dz = mix(d.base[Z] + p[h + 'z'], p[Z], load) + hub - b
        const span = dist(dx, dz)
        if (span < 0.001 || span >= radius + 0.3) continue
        const shift = (weight * Math.min(radius + 0.3 - span, 0.16)) / span
        const pad = shift * smooth(0, 0.5, load)
        p[X] += dx * pad
        p[Z] += dz * pad
        p[h + 'x'] += dx * shift
        p[h + 'z'] += dz * shift
      }
      continue
    }
    const forward = smooth(0, 0.55, b)
    const ahead = rise * forward
    if (!forward) continue
    // A gallop normally brings the chin down as the forepaws reach.
    // Lift it early enough to clear the rim without unloading the feet.
    const jawRoom = dist(a, b - 1) - radius
    const wall = jumping ? ahead * (landing ? 1 : smooth(0.48, 0.66, step)) * smooth(0.7, 0.32, jawRoom) : 0
    let guard = 0
    if (standing && !d.landing && jawRoom < 1.3 && (landing || rise < 1)) {
      // Estimate the support tangent toward the rim over a paw span.
      // At compression the round cheek is centred about 0.75 forward,
      // 1.2 up. A downhill tilt swings that centre out and down.
      const span = dist(a, b)
      const u = (0.5 * (x - d.x)) / span
      const v = (0.5 * (z - d.z)) / span
      const grade = height(d.x + u, d.z + v, d.basis) - height(d.x - u, d.z - v, d.basis)
      const reach = dist(a, b - 0.75) - radius + 1.2 * grade
      const above = 1.2 - step + (0.75 * b * grade) / span
      guard = 0.8 * forward * smooth(1.11, 0.8, dist(Math.max(0, reach), above))
    }
    if (landing) {
      const lift = Math.max(wall, guard) * landing
      p['travel.pitch'] = mix(p['travel.pitch'], Math.max(8, p['travel.pitch']), lift)
      p['action.chin'] = mix(p['action.chin'], Math.max(0.18, p['action.chin']), lift)
      continue
    }
    const chin = ahead * smooth(0.72, 0.12, jawRoom)
    const curl = standing ? smooth(0, 1.8, d.t) : 1
    const lift = jumping ? chin * smooth(5.6, 2.8, d.t) * curl : chin
    // A low step only needs the chin level. Lifting as high as for a
    // tall face compresses the trunk as the load moves to the hind pair.
    const facing = jumping ? 0 : smooth(0.66, 0.9, b / (radius + 0.4))
    const level = 0.045 * (1 - facing * smooth(0.48, 0.24, step))
    p['action.chin'] = mix(p['action.chin'], Math.max(level, p['action.chin']), lift)
    if (jumping) {
      // The two forepaws brace before takeoff. Leave space for the hind
      // pair if already close to the rim, then lift over the edge. The
      // push time and rate are those of toes() on the active jump.
      const room = dist(a, b) - radius
      const brace = chin * smooth(5.6, 3.85, d.t) * smooth(1.2, 0.3, room)
      // At the foot of a step the supporting slope already pitches
      // the trunk up. Leave room for the tail during compression.
      const pitch = standing ? mix(-6, 8, smooth(0.51, 0.65, room)) : 8
      p['travel.pitch'] = mix(p['travel.pitch'], Math.max(pitch, p['travel.pitch']), brace * curl)
      // After braking the paws may clear a tall step while the muzzle
      // reaches its edge. Raise the shoulders and draw the chin back
      // through compression, then extend as the hind toes leave.
      const rim = standing ? smooth(0.08, 0.12, step) * forward * smooth(0.72, 0.32, jawRoom) : wall
      const tuckHead = Math.max(rim, guard * (1 - rise)) * smooth(0, 1.8, d.t) * smooth(6.38, 4.15, d.t)
      if (tuckHead) {
        p['travel.pitch'] = mix(p['travel.pitch'], Math.max(pitch - 3, p['travel.pitch']), tuckHead)
        p['action.reach'] = mix(p['action.reach'], Math.min(-0.2, p['action.reach']), tuckHead)
      }
      // At a slant the cheek can meet a tall rim beyond the muzzle.
      // Let the shoulders rise with the chin, keeping the neck long.
      if (standing && step > 0.36) {
        const cheek =
          forward *
          smooth(0.42, 0.72, jawRoom) *
          smooth(0.36, 0.65, step) *
          smooth(1.15, 0.72, jawRoom) *
          curl *
          smooth(6.38, 4.15, d.t)
        p['travel.pitch'] = mix(p['travel.pitch'], Math.max(6, p['travel.pitch']), cheek)
        p['action.chin'] = mix(p['action.chin'], Math.max(0.18, p['action.chin']), cheek)
      }
      const roomAtPush = room + ((d.t - 3.67) * d.speed) / 25.2
      // With less than a pad's room below, brace on the upper lip
      // instead. Keep the wrist low until the load begins to transfer.
      const below = lowerPad(roomAtPush)
      // A standing jump lacks the running stride's backward toe sweep.
      // Keep the wrists tucked below the rim until the hind toes lift.
      const sweep = standing ? chin * below * smooth(1.2, 0.8, room) * smooth(6.38, 5.25, d.t) : 0
      const arm = Math.max(brace, sweep)
      if (!arm || (d.t >= 5.6 && !sweep)) continue
      const setback = arm * mix(-0.035, 0.095, below)
      // Fold during the approach so a swinging pad does not brush the
      // top, slip off it, and then touch down a second time.
      const fold = standing ? 0 : smooth(0, 1.4, d.t) * smooth(3.45, 1.8, d.t)
      const tuck = 0.16 * arm * (1 + fold)
      const toeLift = 0.16 * arm * smooth(4.1, 4.4, d.t)
      for (const f of ['FL.', 'FR.']) {
        if (standing && setback > 0) {
          // Use the room already reserved in the standing pose once.
          p[f + 'groundZ'] = Math.min(p[f + 'groundZ'], d.base[f + 'groundZ'] - setback)
          p[f + 'z'] = Math.min(p[f + 'z'], -tuck)
          // Roll the near wrist back over its print. A forward sweep
          // can catch a corner even while the pad centre is still clear.
          const edge = dist(a - d.base[f + 'groundX'], b - d.base[f + 'groundZ'] - hub) - radius
          const roll = curl * arm * smooth(0.42, 0.2, edge)
          p[f + 'swing'] -= roll * Math.max(0, p['stride.front'] + p[f + 'swing'])
        } else {
          p[f + 'groundZ'] -= setback
          p[f + 'z'] = channel(f + 'z', p[f + 'z'] - tuck)
        }
        p[f + 'y'] = channel(f + 'y', p[f + 'y'] + toeLift)
      }
      continue
    }
    for (const f of ['FL.', 'FR.']) {
      const X = f + 'groundX',
        Z = f + 'groundZ'
      const gap = dist(a - d.base[X], b - d.base[Z] - hub) - radius
      const near = ahead * smooth(0.68, 0.26, gap)
      const w = near * smooth(82, 6, p[f + 'stance'])
      const turn = p[f + 'swing'],
        reach = p[f + 'stride']
      p[f + 'swing'] = channel(f + 'swing', turn - w * Math.max(0, p['stride.front'] + turn))
      p[f + 'stride'] = channel(f + 'stride', reach - w * Math.max(0, p['stride.arms'] + reach))
      const tight = smooth(0.3, 0.08, gap)
      // A running paw that has cleared the face can open alongside it.
      // Keeping it tucked pulls the flank into the advancing hind leg.
      let fold = walk ? w : w * Math.max(facing, tight)
      if (flank && a * d.base[X] > 0) {
        // The stone is still beside the paw as a turn slows or reverses.
        // Keep lateral room for the swinging toe even at zero yaw rate.
        const side = a < 0 ? 1 : -1
        const shift = clamp(0.12 - side * p[f + 'x'], 0, 0.14)
        p[f + 'x'] += w * side * flank * Math.max(turning, 0.6 * tight) * shift
        if (side * d.motor.rate > 0) {
          const curl = w * arc * smooth(0.17, 0, p[f + 'z'])
          p[f + 'pitch'] += curl * Math.max(0, 13 - p[f + 'pitch'])
          fold *= 1 - arc
        }
      }
      // A walking toe can still hit the face while the opposite paw
      // supports the body. Finish folding before this pad takes weight.
      const close = walk && tight ? ahead * lowerPad(dist(a, b) - radius) * tight * facing : 0
      const depth = d.swap ? blend * close : close
      fold = Math.max(fold, depth * smooth(98, 63, p[f + 'stance']))
      // An inward wrist has less room to fold back under its shoulder.
      const tuck = depth && clamp(0.16 + 0.25 * Math.sign(d.base[X]) * p[f + 'x'], 0, 0.16)
      p[f + 'z'] = mix(p[f + 'z'], Math.min(-0.07 - tuck * depth, p[f + 'z']), fold)
      const dx = p[X] - a,
        dz = p[Z] + hub - b,
        length = dist(dx, dz)
      if (length < 0.001 || length >= radius + 0.42) continue
      // Keep the wrist behind its shoulder rather than pulling a loaded
      // toe across the chest and releasing its anchor mid-stride.
      const offset = (ahead * Math.min(0.3, radius + 0.42 - length)) / length
      const weight = 0.52 * smooth(0, 49, p[f + 'stance'])
      // Protect the outgoing print during a restart. As the next one
      // takes weight, finish making room before its anchor is set, so
      // the wrist won't be pulled back on toe-off.
      let free = 1
      if (d.from) {
        const held = d.from[f + 'stance'] * 0.01 * (1 - blend)
        free -= held * smooth(1, 0, blend * p[f + 'stance'] * 0.01)
      }
      const u = free * clamp(dx * offset, -0.08, 0.08)
      let v = free * clamp(1.35 * dz * offset, -0.32, 0.15)
      if (close && dz < 0) v = Math.min(v, free * close * (d.base[Z] - 0.24 - p[Z]))
      p[X] += u
      p[Z] += v
      p[f + 'x'] = channel(f + 'x', p[f + 'x'] + weight * u)
      p[f + 'z'] = channel(f + 'z', p[f + 'z'] + weight * v)
    }
  }
}
// A planted turn alternates a world-space print with a free swing. The
// next print can already be on the far side of the arc before touchdown.
// Follow the pad taking weight and leave its world anchor to PawAnchors.
function pivotPaws(p, d) {
  for (const [x, z, radius, top] of stones) {
    const step = top - d.basis - d.clearance
    if (step <= 0.12) continue
    const room = dist(x - d.x, z - d.z) - radius
    if (room >= 1 || room <= 0.325) continue
    const [a, b] = rot(x - d.x, z - d.z, -d.a)
    const weight = smooth(0.12, 0.21, step) * lowerPad(room)
    for (const leg of feet) {
      const f = leg + '.',
        X = f + 'groundX',
        Z = f + 'groundZ'
      const load = 0.01 * p[f + 'stance']
      const dx = mix(d.base[X] + p[f + 'x'], p[X], load) - a
      const dz = mix(d.base[Z] + p[f + 'z'], p[Z], load) + hub - b
      const span = dist(dx, dz)
      if (span < 0.001 || span >= radius + 0.32) continue
      const shift = (weight * Math.min(radius + 0.32 - span, 0.15)) / span
      // The forepaws pass close together. Add a tangent along the rim
      // to fold the wrist back without reducing its radial clearance.
      const steer = leg[0] === 'F' ? (0.6 * dx * dz) / (span * span) : 0
      const u = (dx - dz * steer) * shift
      const v = (dz + dx * steer) * shift
      p[X] += u
      p[Z] += v
      p[f + 'x'] += u
      p[f + 'z'] += v
    }
  }
}

// Reserve space for the whole pad at the lip, before its first load.
// Project the proposed touchdown only. A planted toe keeps its original
// world anchor as weight comes across it.
export function ledgePaws(p, d) {
  if (d.held) return
  const jump = d.lively && d.id === '跳跃' && !d.descent && !d.hop && !d.caught
  const landing = jump ? smooth(19.4, 22.2, d.t) * smooth(31, 25.6, d.t) : 0
  if (d.air > 0.17 && !landing) return
  const { x, z, a } = d
  const slab = nearStones(x, z) && stones.find(([X, Z, r]) => dist(x - X, z - Z) < r)
  if (!slab) {
    if (d.lively && nearStones(x, z, 1.7)) {
      if (landGait(d.id) || (jump && (d.t < 6.38 || landing))) passStone(p, d, jump, landing)
      else if ((d.id === '左转' || d.id === '右转') && !d.speed) pivotPaws(p, d)
    }
    return
  }
  if (d.air > 0.17 || Math.abs(d.basis + d.clearance - slab[3]) > 0.036) return
  // A taking-off forefoot can roll onto the toe. A resting paw uses a wider margin.
  const r = slab[2] - (d.descent ? 0.065 : 0.132)
  for (const foot of feet) {
    const X = foot + '.groundX',
      Z = foot + '.groundZ',
      s = p[foot + '.stance']
    if (s < 0.004) continue
    const [u, v] = rot(p[X], p[Z] + hub, a)
    const dx = slab[0] - x - u,
      dz = slab[1] - z - v,
      l = dist(dx, dz)
    if (l <= r) continue
    const w = (smooth(0.015, 68, s) * Math.min(0.151, l - r)) / l
    const [tx, tz] = rot(dx * w, dz * w, -a)
    p[X] += tx
    p[Z] += tz
  }
}
// A wrist takes about 40% of a print correction on the first step.
// An edited contact can be many body lengths away. Bound that first
// share by the normal reach of the pad, also during a handover.
const reach = 0.187
const turnReach = 0.112
export const wristScale = span => Math.min(1, reach / Math.max(0.001, 0.4 * span))

// Keep a world-space pad still for its entire support beat. If a player
// changes direction mid-stride, release excess reach progressively at the
// wrist. Never lock the returning foot to the preceding footprint.
export class PawAnchors {
  constructor() {
    this.clear()
  }
  clear() {
    this.pads = new Array(4).fill(null)
    this.offset = feet.map(() => ({ x: 0, z: 0, h: 0 }))
  }
  pin(p, x, z, a, moving = false, lively = false, standingJump = false) {
    let error = 0
    for (let i = 0; i < 4; i++) {
      const id = feet[i],
        X = id + '.groundX',
        Z = id + '.groundZ',
        s = p[id + '.stance'] * 0.01
      const [u, v] = rot(p[X], p[Z] + hub, a),
        o = this.offset[i]
      let q = this.pads[i]
      // Keep an existing print through partial loading on the same
      // beat as PadContact.track. A new print still requires full load.
      const turning = lively && standingJump && i >= 2
      if ((s < 0.999 && !q) || s <= 0 || (!moving && s < (turning ? 0.7 : 0.999))) {
        this.pads[i] = null
        // Keep residual wrist velocity on toe-off. A plant should never
        // disappear in a single render frame when the leg starts its swing.
        if (moving) {
          o.x *= 0.73
          o.z *= 0.73
          o.h *= 0.75
          p[id + '.x'] += o.x
          p[id + '.z'] += o.z
          p[id + '.y'] += o.h
        }
        continue
      }
      if (!q) {
        this.pads[i] = q = [u + x, v + z, 0, false]
        continue
      }
      const dx = q[0] - x - u,
        dz = q[1] - z - v,
        r = dist(dx, dz)
      error = Math.max(r, error)
      if (!moving) {
        // A standing jump can still turn while the hind legs push.
        // Give a loaded hind pad the same turning room as a walking
        // one, without starting the walking release on this beat.
        const span = turning ? turnReach : 0.034
        const t = Math.min(1, span / Math.max(0.0001, r))
        const [px, pz] = rot(dx * t, dz * t, -a)
        p[X] += px
        p[Z] += pz
        if (t < 1) {
          q[0] = u + x + dx * t
          q[1] = v + z + dz * t
        }
        continue
      }
      const [px, pz] = rot(dx, dz, -a),
        ax = (p[X] + px - p['travel.side']) * (i % 2 ? -1 : 1)
      const az = Math.abs(p[Z] + pz - p['travel.forward'] - (i < 2 ? 0.145 : -0.73))
      // A change of direction after touchdown can put a pad behind the
      // shoulder. Roll off that toe and fold it into its next swing. Until
      // that transfer starts the world anchor remains exact.
      if (r > turnReach || ax < (i < 2 ? 0.218 : 0.205) || ax > 0.515 || az > (i < 2 ? 0.376 : 0.343))
        q[3] = true
      // On a long handover the new stride can already be well past its
      // normal reach. Give that toe time to unload before clipping its
      // correction, or the planted pad snaps to the shorter reach.
      const limit = Math.min(1, reach / Math.max(r, 0.001))
      const scale = lively ? wristScale(r) : 1
      if (q[3]) q[2] = Math.min(1, q[2] + (dt / 0.062) * (lively ? Math.sqrt(limit / scale) : 1))
      const release = smooth(0, 1, q[2])
      const w = (1 - release) * smooth(0.05, 0.9, s) * scale
      const gain = lively ? mix(scale, limit, smooth(0.3, 1, release)) : limit
      p[id + '.stance'] *= 1 - release
      p[X] += px * gain
      p[Z] += pz * gain
      o.x = mix(o.x, px * 0.82 * w, 0.49)
      o.z = mix(o.z, pz * 0.8 * w, 0.49)
      o.h = mix(o.h, 0.085 * release, 0.53)
      p[id + '.x'] += o.x
      p[id + '.z'] += o.z
      p[id + '.y'] += o.h
      if (s < 0.999 && q[3] && s < 0.11) this.pads[i] = null
    }
    return error
  }
}
