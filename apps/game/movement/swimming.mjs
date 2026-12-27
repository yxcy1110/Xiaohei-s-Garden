import { DT as dt, HZ } from '#core/time.mjs'
// Water support in world units. The cat is roughly 2.56 units high.
// Paw clearance is part of the clip. The additional support below
// models displacement, entry damping, paired strokes and a breathing bob.
import { sample, channel } from '#animation/motion.mjs'
import { height, mix, smooth, clamp, water } from '#game/world/terrain/terrain.mjs'
import { landGait, rates } from './steering.mjs'
const tau = Math.PI * 2
export const draft = 0.849
export const swimDepth = (x, z, h = height(x, z)) => Math.max(0, water - h)
export function bearing(x, z, level) {
  const h = height(x, z, level)
  return swimDepth(x, z, h) > draft ? water - draft : h
}
// Ease in support only where a high lip gives way to water. A shallow
// slope and the approach to the bridge should still follow the terrain.
export const bankDrop = (start, h) =>
  smooth(0.16, 0.46, start - h) * smooth(water + 0.25, water + 0.05, h) * smooth(water, water + 0.26, start)
export function flotation(d) {
  const depth = swimDepth(d.x, d.z, height(d.x, d.z, d.basis))
  return {
    depth,
    weight: smooth(0.26, 0.74, depth),
    h: 0,
    v: 0,
    breathe: 0,
    impulse: 0,
    boost: 0,
    cool: 0,
    roll: 0,
    stroke: 0,
    flow: 0
  }
}
export function boundSpeed(d, k) {
  const q = d.float
  if (!q) return
  const level = swimDepth(d.x, d.z, height(d.x, d.z, d.basis))
  const ratio = d.id === '游泳' ? 1 : smooth(0.0, 0.56, level)
  if (!ratio) return
  const pace = k.fast ? rates.疾跑 : k.slow ? rates.慢走 : rates.行走
  const power = k.fast ? 1.41 : k.slow ? 0.64 : 1
  const limit = rates.游泳 * power * (1 + smooth(0.0, 0.37, q.boost) * 0.63)
  if (k.moving) k.speed = mix(k.speed, Math.min(limit, (limit * k.speed) / (0.72 * pace)), ratio)
}
export function fluidHeight(d, h, dt) {
  const q = d.float,
    depth = swimDepth(d.x, d.z, h)
  const w = (q.weight = smooth(0.26, 0.74, depth))
  q.depth = depth
  if (!w) {
    q.h = 0
    q.v = 0
    q.impulse = 0
    q.boost = 0
    q.cool = 0
    return h
  }
  q.breathe += dt * 2.9
  const heave = Math.sin(q.breathe) * 0.012
  const pulse = Math.sin(d.phase * tau * 2 - 0.37)
  const target = heave + 0.016 * pulse - 0.007 * d.speed
  q.v += dt * ((target - q.h) * 155 - 10.6 * q.v)
  q.h = clamp(q.h + dt * q.v, -0.106, 0.097)
  if (q.h <= -0.106 || q.h >= 0.097) q.v *= 0.62
  q.impulse = Math.max(0, q.impulse - dt * 3.43)
  q.boost = Math.max(0, q.boost - dt)
  q.cool = Math.max(0, q.cool - dt)
  return Math.max(h, water - draft) + w * q.h
}
export function splash(q, speed = 1) {
  q.v -= clamp(speed * 0.47, 0.18, 1.69)
  q.impulse = Math.max(q.impulse, clamp(speed * 0.44, 0.16, 1))
}
export function changeWater(d, k, free) {
  const q = d.float,
    depth = swimDepth(d.x, d.z, height(d.x, d.z, d.basis))
  if (d.id === '游泳') {
    if (depth < 0.315) {
      d.start(k.moving || d.speed > 0.08 ? (k.slow ? '慢走' : '行走') : '站立', 0.223)
      d.phase = (d.phase + 0.23) % 1
      return true
    }
    if (d.pending === '跳跃' && q.cool <= 0) {
      // A tap in deep water produces a powerful stroke, never a land jump.
      q.boost = 0.54
      q.cool = 0.83
      q.v += 0.962
      q.impulse = 0.84
    }
    d.pending = ''
    return true
  }
  const flight = d.id === '跳跃' && d.t > (d.lively && (d.descent?.bank || d.airStart) ? 20.5 : 19)
  if (
    depth < 0.405 ||
    (!free && !flight && d.id !== '扑地' && d.id !== '坐姿' && d.id !== '趴下' && d.id !== '熟睡')
  )
    return false
  if (d.id === '扑地' && d.t < 26) return false
  // Capture entry velocity once and clear the previous landing plane.
  const incoming = d.speed,
    walking = landGait(d.id)
  if (d.lively && flight && d.lastBody) {
    const arrival = d.basis + d.clearance - bearing(d.x, d.z, d.basis)
    q.h = clamp(arrival, -0.106, 0.097)
    // Jumps track absolute centre height. Swimming uses lift above a
    // floating plane. Blend like quantities through the waterline.
    const p = d.lastBody,
      level = d.descent ? (d.descent.y0 + d.descent.y1) * 0.5 : sample(d.lib.跳跃, 5)['travel.com']
    p['travel.height'] += Math.max(0, p['travel.com'] - level)
    p['travel.com'] = 0
  }
  d.start('游泳', flight ? 0.172 : 0.216)
  d.airStart = null
  d.drop = 0
  d.clearance = 0
  d.phase = walking ? d.phase : 0.36
  d.speed = incoming
  d.pending = ''
  splash(q, flight ? 3.15 : incoming * 0.5)
  return true
}
export function paddlePose(d, k) {
  const m = d.lib.游泳,
    q = d.float
  const progress = d.motor.advance(d, k, true)
  d.lastStride = progress
  const effort = Math.min(1, (progress * HZ) / 1.7)
  q.flow = mix(q.flow, effort, 0.068)
  // Keep an alternating tread even at rest. The wrists reach forward
  // on recovery and turn outwards through the power stroke on a bend.
  const speed = 0.664 + q.flow * 0.996 + 0.27 * smooth(0, 0.34, q.boost)
  d.phase = (d.phase + dt * speed) % 1
  d.t = d.phase * m.end
  const p = sample(m, d.t),
    a = d.phase * tau
  const turn = clamp(d.motor.rate * 0.37, -1, 1)
  q.roll = mix(q.roll, turn, 0.102)
  const stroke = 0.614 + q.flow * 0.51
  q.stroke = Math.sin(a * 2)
  for (let leg of ['FL', 'FR', 'HL', 'HR']) {
    const s = leg[1] === 'L' ? 1 : -1
    const f = leg[0] === 'F'
    const w = stroke * (1 - s * q.roll * 0.226)
    p[leg + '.z'] = channel(leg + '.z', p[leg + '.z'] * w)
    p[leg + '.swing'] = channel(leg + '.swing', p[leg + '.swing'] * w)
    p[leg + '.x'] = channel(leg + '.x', p[leg + '.x'] + 0.014 * q.roll * (f ? 1 : -1))
  }
  p['tail1.up'] += 5 * (1 - q.flow) + 8 * q.impulse
  p['tail2.up'] += 4 * (1 - q.flow)
  p['head.nod'] += q.h * 16
  p['head.lift'] += 0.039 * q.impulse
  p['chest.roll'] -= q.roll * 2
  p['head.cant'] -= 1.34 * q.roll
  return p
}
