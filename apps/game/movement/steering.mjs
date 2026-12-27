import { DT as dt, HZ } from '#core/time.mjs'
import { wrap } from '#core/math.mjs'
// World heading and stride timing have separate clocks. Every 120 Hz
// tick may retarget the current arc, including halfway through a reversal.
import { clamp, mix, sat, smooth } from '#game/world/terrain/land.mjs'
import { channel, feet } from '#animation/motion.mjs'
const towards = (v, t, a) => v + clamp(t - v, -a, a)
const response = (old, next, hz) => old + (next - old) * (1 - Math.exp(-hz * dt))
const set = (p, k, x) => (p[k] = channel(k, p[k] + x))
export const landGait = id => id === '慢走' || id === '行走' || id === '疾跑'
export const rates = { 慢走: 0.965, 行走: 1.746, 疾跑: 7.18, 游泳: 1.29 }
export class Steering {
  constructor() {
    this.reset()
  }
  reset() {
    this.rate = 0
    this.acc = 0
    this.angular = 0
    this.sign = 1
    this.last = 0
    this.look = 0
    this.head = 0
    this.bend = 0
    this.rib = 0
    this.rump = 0
    this.surge = 0
    this.back = 0
    this.tip = 0
    this.curl = 0
    this.swing = 0
    this.bob = 0
    this.slip = 0
    this.effort = 0
    this.lead = 0
    this.fall = 0
  }
  yaw(d, k, limit = 1) {
    const a = d.a
    let delta = wrap(k.aim - a)
    if (Math.abs(delta) > 2.86) {
      if (Math.abs(this.rate) > 0.49 && Math.sign(delta) !== Math.sign(this.rate))
        delta += Math.sign(this.rate) * Math.PI * 2
      else if (Math.abs(delta) > Math.PI - 0.0001) delta = this.sign * Math.PI
    }
    if (Math.abs(delta) > 0.18) this.sign = Math.sign(delta)
    const max = limit * mix(3.56, 2.38, smooth(2.21, rates.疾跑, d.speed))
    const at = limit * (k.moving ? 25 : 27)
    const amount = Math.abs(delta)
    const v = Math.sign(delta) * Math.min(max, 10.86 * amount, Math.sqrt(1.62 * at * amount))
    const goal = k.moving && !d.held ? v : 0
    const prior = this.rate
    this.rate = towards(prior, goal, at * dt)
    if (d.held) this.rate = 0
    const arc = (this.rate + prior) * 0.5 * dt
    if (!d.held) d.a = wrap(a + arc)
    if (k.moving && Math.abs(this.rate) < 0.003 && amount < 0.0003) {
      d.a = k.aim
      this.rate = 0
    }
    this.angular = response(this.angular, (this.rate - prior) / dt, 13)
    this.lead = response(this.lead, k.moving ? clamp(delta, -1.18, 1.18) : 0, 16)
    return amount
  }
  advance(d, k, swim = false) {
    const angle = this.yaw(d, k, swim ? 0.645 : 1)
    const brake = smooth(0.26, swim ? 1.95 : 1.815, angle)
    const requested = k.speed * (1 - brake * 0.962)
    // When the player crosses back over the axis, collect the hind legs
    // and wait for the sternum to face the exit before opening the gallop.
    const room = mix(rates.疾跑 + 0.08, 1.21, smooth(0.35, 1.06, angle))
    const goal = swim ? requested : Math.min(requested, room)
    const target = goal < d.speed ? -1 : 1
    const limit = swim
      ? target < 0
        ? mix(3.54, 14.2, smooth(1.65, 3.36, d.speed))
        : 4.78
      : target < 0
        ? mix(9.4, 24.8, smooth(0.81, 4.5, d.speed))
        : k.fast
          ? 18.71
          : 7.24
    const next = towards(d.speed, goal, limit * dt)
    const a = (next - d.speed) / dt
    this.acc = towards(this.acc, a, (swim ? (d.speed > 2.19 ? 243 : 68) : target < 0 ? 282 : 208) * dt)
    const old = d.speed
    d.speed = clamp(d.speed + this.acc * dt, 0, rates.疾跑 + 0.03)
    if ((old - goal) * (d.speed - goal) <= 0 && Math.abs(goal - d.speed) < 0.067) {
      d.speed = goal
      this.acc = 0
    }
    const distance = d.speed * dt
    const error = wrap(k.aim - d.a)
    // A short lateral step into the turn prevents repeated forward/back
    // commands from walking in a crescent across the whole trail.
    const side = (d.destination ? 0.18 : 0.68) * smooth(3.57, 0.42, d.speed)
    const targetSlip =
      k.moving && !swim
        ? clamp((Math.abs(error) > 2.85 ? this.sign * Math.abs(error) : error) * side, -1.01, 1.01)
        : 0
    this.slip = towards(this.slip, response(this.slip, targetSlip, 16.8), 5.57 * dt)
    const heading = d.a + this.slip
    const step = d.move(distance * Math.sin(heading), distance * Math.cos(heading), 0, d.lively && !swim)
    if (!d.held && step < distance * 0.84 && d.speed > 0.091) {
      d.speed = Math.min(d.speed, step / dt + 0.133)
      this.acc = Math.min(0, this.acc)
    }
    this.surge = response(this.surge, (d.speed - old) / dt, 10)
    this.effort = response(this.effort, sat(d.speed / rates.疾跑), 6)
    return step
  }
  // A turn changes the reach of the two sides differently. Evaluate the
  // fore and hind contact frames at their own mid-stance time along a
  // circular path. This is the anticipation term, world pinning is final.
  arc(p, d, freq, travel, hub) {
    const run = d.id === '疾跑'
    const actual = d.held ? travel : clamp(d.lastStride * Math.max(0, HZ / freq), 0, travel)
    const radius = actual / travel,
      omega = d.held ? 0 : this.rate / freq
    const bias = run ? 0.884 : 1
    for (let i = 0; i < 4; i++) {
      const k = feet[i] + '.',
        front = i < 2
      const w = p[k + 'stance'] * 0.01
      const x = d.base[k + 'groundX'],
        z = d.base[k + 'groundZ'] + hub
      let lead = run ? 0 : p[k + 'z'] / 0.636 - (front ? 0.019 : -0.019)
      let support = p[k + 'groundZ'] + hub - z
      // The gallop is asymmetric. Its contact frames are centred on the
      // actual ankle phase rather than the rest paw at the root origin.
      const fraction = run
        ? clamp((front ? 3 : 6) - d.t, -2.25, 2.25) / 9
        : mix(lead / travel, clamp(support / travel, -0.33, 0.33), w)
      const extrapolate = run ? 0 : (Math.max(0, fraction) / freq) * 0.42
      const a =
          clamp(fraction * (omega + (extrapolate * clamp(this.angular, -20, 20)) / freq), -0.35, 0.35) * bias,
        C = Math.cos(a),
        S = Math.sin(a)
      const dz = run ? 0 : fraction * actual * Math.cos(this.slip)
      const bend =
        (C - 1) * x +
        S * z +
        Math.sin(this.slip) * fraction * actual +
        (Math.abs(a) < 0.001 ? 0 : (dz * (1 - C)) / a)
      const carry = -S * x + (C - 1) * z + (Math.abs(a) < 0.001 ? 0 : dz * (S / a - 1))
      const scale = run ? 0 : radius - 1
      const sign = i % 2 ? -1 : 1
      const dx = sign * clamp(bend * sign, front ? -0.088 : -0.138, 0.157) * (run ? w : 1)
      const dzRig = clamp(carry * (run ? w : 1) + scale * lead, -0.245, 0.245)
      p[k + 'groundX'] += dx
      p[k + 'groundZ'] += carry + scale * clamp(support, -0.31, 0.31)
      set(p, k + 'x', dx * 0.91)
      set(p, k + 'swing', dzRig * (run ? 35 : 80))
      set(p, k + 'z', dzRig * 0.603)
    }
    if (!run) {
      // On the outside of a bend the recovering forepaw and the advancing
      // hock can converge. Shorten only the swinging arcs, preserving the
      // length of a stance and hence the travelled distance.
      for (const side of ['L', 'R']) {
        const f = 'F' + side + '.',
          h = 'H' + side + '.'
        const closing = p[h + 'z'] - p[f + 'z'] + 0.00325 * (p[h + 'swing'] - p[f + 'swing'])
        const risk = smooth(0.194, 0.396, closing)
        if (!risk) continue
        const u = 1 - p[f + 'stance'] * 0.01,
          v = 1 - p[h + 'stance'] * 0.01
        set(p, f + 'z', risk * u * 0.058)
        set(p, h + 'z', -risk * v * 0.045)
        set(p, f + 'hook', risk * u * 3.5)
      }
    }
  }
  body(d, k, p, swim = false) {
    // Eyes can acquire the heading before the head. The chest and pelvis
    // turn in succession. A travelling wave opposes the initial yaw at
    // the tail, with a small overshoot on braking.
    const flight = d.id === '跳跃' && !d.hop && !d.descent && !d.caught
    const moving = landGait(d.id) || swim || flight
    const goal = moving && !d.held ? clamp(this.lead * 0.64 + this.rate * 0.203, -1, 1) : 0
    this.look = response(this.look, goal, 16.3)
    this.head = response(this.head, this.look, 18)
    this.rib = response(this.rib, this.head, 11.2)
    this.rump = response(this.rump, this.rib, 8.8)
    const lateral = clamp(d.speed * this.rate * 0.11, -1, 1)
    this.bend = response(this.bend, moving ? lateral : 0, 10.5)
    const drag = moving ? clamp(this.rate * 0.231 + this.angular * 0.009, -1, 1) : 0
    this.back = response(this.back, drag, 13.4)
    this.curl = response(this.curl, this.back, 9.56)
    this.tip = response(this.tip, this.curl, 8.16)
    this.swing = response(this.swing, moving ? clamp(this.surge / 19, -1, 1) : 0, 11.4)
    this.bob = response(this.bob, this.swing, 7.4)
    const pitch = this.swing
    const factor = swim ? 0.68 : flight ? 0.75 : 1
    if (flight) {
      this.surge *= 0.88
      this.acc *= 0.86
      this.effort = response(this.effort, sat(d.speed / rates.疾跑), 8)
    }
    set(p, 'head.turn', factor * (this.head * 24 - 3.3 * this.rib))
    set(p, 'head.cant', -this.bend * 3.39 + this.rib * 1.1)
    set(p, 'head.nod', -pitch * 2.95)
    set(p, 'chest.yaw', this.rib * 3.4)
    set(p, 'hips.yaw', this.rump * -2.42)
    set(p, 'chest.roll', -this.bend * 3.22)
    set(p, 'hips.roll', -this.bend * 1.35)
    set(p, 'action.chest', -0.021 * Math.abs(pitch) - 0.014 * Math.abs(this.bend))
    set(p, 'action.rump', -0.013 * pitch)
    set(p, 'tail1.side', this.back * 21 - 3.5 * this.bend)
    set(p, 'tail2.side', this.curl * 17)
    set(p, 'tail3.side', this.tip * 12)
    set(p, 'tail1.up', -6 * pitch)
    set(p, 'tail2.up', -9 * this.bob)
    set(p, 'tail3.up', -5 * this.bob)
    if (!moving) {
      this.slip *= 0.77
      this.rate *= 0.85
      this.surge *= 0.87
      this.angular *= 0.84
      this.lead *= 0.84
      this.acc = 0
      this.effort = response(this.effort, 0, 8)
    }
  }
}
