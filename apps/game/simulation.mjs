import { fitContact } from '#game/life/notice.mjs'
import { gateBusy } from '#game/life/gate.mjs'
import { HZ } from '#core/time.mjs'
import { sample } from '#animation/motion.mjs'
import { WorldCat } from '#character/physics/world-cat.mjs'
import { Pipeline } from '#game/character/pipeline.mjs'
import { rot } from '#core/math.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { takePlane, clearPlane, releasePlane, settle } from '#game/character/carry.mjs'
import { bearing, swimDepth, splash } from '#game/movement/swimming.mjs'
import { Support } from '#game/character/contact-solver.mjs'
import { height, water, start, place } from '#game/world/terrain/terrain.mjs'
// This class also runs without WebGL or a DOM in the acceptance tests.
export class Kit {
  constructor(r, rest, lib, { parallel = false, physics = true, solid = [] } = {}) {
    this.r = r
    this.d = new Driver(lib, solid)
    this.d.onInput = () => this.environment?.life?.interrupt(this)
    r.pose(this.d.ready.p)
    this.s = new WorldCat(r, rest)
    this.s.configure(lib.站立.physics)
    this.s.toggle(physics)
    this.s.mix = +physics
    this.g = new Support(r)
    this.pipe = new Pipeline(r, parallel)
    if (!parallel) this.pipe.delay = 0
    // The workers normally handle every moving pose. Exercise the local
    // fallback with a bent stride while they start, before reset restores
    // the opening stance. No input, queued pose or physics step is involved.
    if (parallel) r.pose(sample(lib.疾跑, lib.疾跑.end / 4))
    this.reset()
  }
  reset(loc = start) {
    this.pipe.reset()
    this.st = this.d.reset(loc)
    this.r.pose(this.st.p)
    if (this.s.active) this.s.release()
    this.s.seek()
    this.ox = 0
    this.oz = 0
    this.hand = null
    this.landShift = null
    this.g.reset()
    this.g.track(this.st, this.s, this.d.lively)
    this.environment?.reset()
    return this.st
  }
  // Hand velocity belongs to the input. In particular a vigorous head
  // shake must not launch a kitten sideways from an unmoving pointer.
  attach(binding, whole = true) {
    // Halfway through a gate the body is under the ground. Nobody pulls it out
    // of there. Takes from before 0.6 have no seed and keep what they did.
    const life = this.environment?.life?.q
    if (life?.seed != null && gateBusy(life.task)) return null
    this.d.onInput()
    this.event?.('grip', binding, whole)
    const landing = this.d.lively && this.s.body.override && !this.s.body.carry
    const grip = this.s.attach(binding, whole)
    this.hand = grip && whole ? { prev: [0, 0, 0], to: [0, 0, 0], velocity: [0, 0, 0] } : null
    if (this.hand) {
      // A second pickup supersedes an order waiting for that landing.
      if (landing && this.d.pending === '跳跃') this.d.pending = ''
      this.g.heldPlane = takePlane(this.g)
      this.landShift = null
    }
    return grip
  }
  pull(x, y, z) {
    if (this.s.active) this.event?.('pull', x, y, z)
    if (this.hand) this.hand.to = [x, y, z]
    this.s.pull(x, y, z)
  }
  trackHand() {
    if (!this.hand) return
    const { prev, to, velocity } = this.hand
    for (let i = 0; i < 3; i++) {
      const v = Math.max(-9, Math.min(9, (to[i] - prev[i]) * HZ))
      velocity[i] += 0.147 * (v - velocity[i])
      prev[i] = to[i]
    }
  }
  release() {
    if (this.s.active) this.event?.('drop')
    if (this.s.body.carry && this.hand) {
      const b = this.s.body,
        w = this.hand.velocity
      const x = b.v.x * 0.121 + w[0] * 0.61,
        z = b.v.z * 0.121 + w[2] * 0.61
      const u = Math.min(1, 1.64 / Math.max(0.01, Math.hypot(x, z)))
      b.v.x = x * u
      b.v.z = z * u
      b.v.y = b.vy = Math.max(-2.6, Math.min(1.73, b.vy * 0.32 + w[1] * 0.57))
      this.landShift = releasePlane(this)
    }
    this.hand = null
    this.s.release()
  }
  transfer(st) {
    const d = this.d,
      s = this.s,
      b = s.body,
      off = b.offset
    let [dx, dz] = rot(off.x - this.ox, off.z - this.oz, st.yaw)
    const ledge = this.landShift?.shelf
    if (this.landShift) {
      const [u, v] = settle(this)
      dx += u
      dz += v
      if (this.landShift.i >= this.landShift.ticks) this.landShift = null
    }
    this.ox = off.x
    this.oz = off.z
    if (Math.abs(dx) + Math.abs(dz) < 1e-10) return
    const x = d.x,
      z = d.z,
      held = d.held
    const free = b.h + (this.g.heldPlane ? this.g.heldPlane.level - d.basis - 0.533 : 0)
    d.held = false
    d.move(dx, dz, Math.max(0, free, ledge != null ? ledge - d.basis : 0))
    d.held = held
    d.plants.clear()
    const u = d.x - x,
      v = d.z - z
    // Move the support by the change in the floor. Replacing it with
    // the bare floor here would accumulate the wave heave as drop clearance.
    d.basis += bearing(d.x, d.z, d.basis) - bearing(x, z, d.basis)
    const shift = q => {
      q.y += bearing(q.x + u, q.z + v, q.y) - bearing(q.x, q.z, q.y)
      q.x += u
      q.z += v
      q.area = place(q.x, q.z)
      q.wet = height(q.x, q.z, q.y) < water - 0.01
    }
    shift(st)
    for (const { state } of this.pipe.queue) shift(state)
  }
  // The jump cut moves the entire delayed world trajectory at once. Poses,
  // tetrahedra, their velocities and the local skin stay in their own frame.
  crossTo(p, pose) {
    const d = this.d
    const dx = p.x - d.x,
      dz = p.z - d.z,
      dy = bearing(p.x, p.z, p.y) - d.basis
    d.x = p.x
    d.z = p.z
    d.basis += dy
    d.plants.clear()
    d.destination = null
    d.stuck = 0
    const move = q => {
      q.x += dx
      q.z += dz
      q.y += dy
      q.area = place(q.x, q.z)
      q.wet = false
    }
    move(this.st)
    move(pose)
    for (const { state } of this.pipe.queue) move(state)
    this.g.reset()
    const memo = this.environment?.memo
    if (memo) {
      memo.last = null
      memo.pads.fill(null)
    }
  }
  tick(keys) {
    const d = this.d,
      s = this.s
    d.held = s.body.carry
    if (this.environment) d.sights = this.environment.sights || []
    const settlingPaws = this.environment?.life?.step(this, keys)
    // Let the free body land before the crouch shortens its legs. If a
    // jump actually starts, carry the remaining spring into its first
    // pose. The controller may be a few steps ahead of the drawn pose.
    const landing = d.lively && s.body.override && !d.held
    const jump = d.jump
    const state = d.step(keys, landing && !s.body.canPush(!!this.landShift), settlingPaws)
    if (landing && d.jump && d.jump !== jump && !d.descent) s.body.pushOff()
    fitContact(this, d, state.p)
    const st = this.pipe.push(state)
    if (!st) return this.st
    this.environment?.life?.present(this, st)
    this.trackHand()
    if (this.g.heldPlane && s.body.carry) clearPlane(this, st)
    const falling = s.body.override && s.body.h > 0.005 && s.body.vy < -0.6 ? s.body.vy : 0
    s.tick(true)
    if (falling && s.body.h <= 0.005 && swimDepth(st.x, st.z, height(st.x, st.z, st.y)) > 0.27)
      splash(d.float, -falling)
    this.transfer(st)
    if (!s.body.carry && this.landShift?.shelf > st.y + 0.28) {
      st.y = this.landShift.shelf
      st.air = 1
    }
    this.g.track(st, s, d.lively)
    this.environment?.tick(this, st)
    return (this.st = st)
  }
  skin(pos) {
    return this.g.skin(this.s, pos, this.d.lively)
  }
}
