// M2. A mass-centre frame and a deformable residual share a single surface.
// The authored rig is read only. The simulation cannot key or rewind it.
import { TailSwing } from '#character/rig/tail-chain.mjs'
import { Coherence } from './pose-coherence.mjs'
import { EarPhysics } from './ears.mjs'
import { Nape } from './neck.mjs'
import { Skull } from './skull.mjs'
import { Body } from './body-motion.mjs'
import { finishFloor } from './ground-contact.mjs'
import { SelfContact } from './self-contact.mjs'
import { Grip, nearestVertex } from '#character/interaction/grip.mjs'
import { PoseCat } from './pose-solver.mjs'
import { clamp } from '#animation/motion.mjs'
export class WorldCat extends PoseCat {
  constructor(authored, rest) {
    const body = new Body(authored)
    super(body.target, rest)
    this.authored = authored
    this.body = body
    this.tailMotion = new TailSwing(this)
    this.mass.set(body.inv)
    this.grip = new Grip(this)
    this.self = new SelfContact(this)
    this.skull = new Skull(this)
    this.neck = new Nape(this)
    this.neckFollow = 0
    this.earSoft = new EarPhysics(this)
    this.coherence = new Coherence(this)
    this.finishGround = finishFloor(this)
    const floor = this.floor
    this.floor = (x, g, m) => {
      if (this.active && this.surfaceHold && !this.tailPicked()) this.grip.project(x, g, m)
      this.iter++
      if (this.iter <= 3) this.skull.solve(x, g)
      if (this.iter === 2 || this.iter === 3) this.earSoft.solve(x, g)
      this.coherence.solve(x, g)
      this.neck.solve(x, g, m)
      if (this.authored.active18 && this.body.grounded && !this.body.override) this.planted(x, g)
      if (this.iter === 4 || (this.iter === 2 && this.active && this.strain > 0.065)) this.self.solve()
      floor(x, g, m)
    }
    this.seek()
  }
  // Static friction acts on the material band of a supported pad, after
  // each distance pass. The toe is free to roll off towards the next step.
  // A pickup transfers ownership to the hand instead of fighting the floor.
  planted(x, g) {
    const p = this.authored.p,
      mu = this.body.parameters.friction
    if (!mu || !(p['FL.stance'] || p['FR.stance'] || p['HL.stance'] || p['HR.stance'])) return
    const gain = Math.min(0.82, 0.615 * mu) * this.mix
    for (let i = 0, j = 0; i < this.n; i++, j += 3) {
      const contact = this.contact[i]
      if (contact < 0.02 || this.kind[i] < 5) continue
      const amount = p[this.authored.states[this.kind[i] - 5].id + '.stance'] * 0.01
      if (!amount) continue
      const w = amount * gain * contact * (1 - this.grab[i])
      x[j] += w * (g[j] - x[j])
      x[j + 2] += w * (g[j + 2] - x[j + 2])
      x[j + 1] += 0.45 * w * (g[j + 1] - x[j + 1])
    }
  }
  configure(settings) {
    this.body.configure(settings)
    this.soft = settings.softness ?? 0.73
  }
  seek(resetPlacement = true) {
    this.replaying = null
    this.neckFollow = 0
    this.tailMotion.reset()
    this.earSoft.reset()
    this.body.reset(resetPlacement)
    this.surfaceHold = false
    super.seek()
    this.self.reset()
    this.self.finish()
    this.updateFeet()
  }
  sync() {
    this.neckFollow = 0
    this.tailMotion.reset()
    this.earSoft.reset()
    this.body.reset(false)
    this.retarget(false)
    this.updateFeet()
  }
  toggle(enabled) {
    if (!enabled && this.active) this.release()
    super.toggle(enabled)
    if (!enabled) this.body.letGo()
  }
  // Original five tests can still address a node. Real input uses a picked
  // triangle and barycentrics, retained for the entire grab and its replay.
  hold(id, radius = 0) {
    if (this.active) this.release()
    this.surfaceHold = false
    super.hold(id, radius)
  }
  attach(binding, whole = true) {
    if (!this.enabled) return
    if (this.active) this.release()
    this.grip.attach(binding, whole)
    super.hold(this.grip.source)
    this.grab.set(this.grip.weight)
    if (this.detached && this.grip.a.kind === 4) this.grab.fill(0)
    this.surfaceHold = true
    if (whole) this.body.pick(this.grip.current, this.grip.a.region)
    return this.grip
  }
  at(point, whole = true) {
    return this.attach(nearestVertex(this.surfaceRest, point), whole)
  }
  pull(dx, dy, dz) {
    if (this.body.carry) this.body.drag(dx, dy, dz)
    else super.pull(dx, dy, dz)
  }
  release() {
    this.replaying = null
    this.body?.letGo()
    this.surfaceHold = false
    super.release()
  }
  tailPicked() {
    return !!(this.detached && this.active && this.surfaceHold && this.grip.a.kind === 4)
  }
  updateFeet() {
    const body = this.body,
      s = body.footStats,
      x = this.p
    let low = 10
    for (let i = 0; i < 4; i++) {
      const q = s[i]
      q.y = 10
      q.normal = 0
      q.x = 0
      q.z = 0
      q.count = 0
    }
    for (let i = 0, j = 0; i < this.n; i++, j += 3) {
      const y = x[j + 1]
      if (y < low && !this.detached?.nodes[i]) low = y
      const part = this.kind[i]
      if (part >= 5 && y < s[part - 5].y) s[part - 5].y = y
    }
    let total = 0
    for (let i = 0, j = 0; i < this.n; i++, j += 3) {
      const part = this.kind[i]
      if (part < 5) continue
      const q = s[part - 5]
      if (x[j + 1] > q.y + 0.024) continue
      q.count++
      q.x += x[j]
      q.z += x[j + 2]
    }
    for (let i = 0; i < 4; i++) {
      const q = s[i]
      if (q.count) {
        q.x /= q.count
        q.z /= q.count
      }
      const w = clamp(1 - (q.y - 0.002) / 0.021, 0, 1)
      q.normal = w
      total += w
    }
    for (const q of s) {
      q.normal = total > 1e-8 && this.enabled && body.grounded ? (q.normal * body.normal) / total : 0
      q.active = q.normal > 0.0001
    }
    body.minNode = low
  }
  tick(dynamic = false) {
    this.earSoft.step()
    const b = this.body
    const prev = this.mix
    this.mix = clamp(this.mix + (this.enabled ? 1 : -1) / 14, 0, 1)
    if (this.mix < 1e-7) this.mix = 0
    if (1 - this.mix < 1e-7) this.mix = 1
    if (this.enabled) {
      this.neckFollow =
        this.active && this.surfaceHold && !this.grip.whole ? 9 : Math.max(0, this.neckFollow - 1)
      const localTail = this.tailPicked() && !this.grip.whole
      const cursor = this.delta
      if (localTail) this.active = false
      const point = b.carry ? this.grip.position() : null
      b.advance(this.soft, point, this.mix)
      if (dynamic || this.tracking || b.moving || this.moving || b.applied || prev !== this.mix) {
        this.retarget(true)
      }
      if (!b.grounded) {
        this.contact.fill(0)
        this.sole.fill(0)
      }
      if (this.surfaceHold && this.active && !this.tailPicked()) this.grip.prepare(b.force)
      // During a lift start the contact sweep on the same animated target
      // as the residuals. Its sign stays well-defined even across fast motion.
      if (this.authored.active18 && (b.override || (this.active && this.surfaceHold)) && this.self.ready) {
        this.self.old.set(this.rig.cPose)
      }
      if (this.moving || this.active || b.moving || dynamic) {
        this.moving = true
        this.iter = 0
        this.step()
        this.self.finish()
      }
      if (b.moving) this.moving = true
      // Keep the input and recorded gesture unfiltered. Only the temporary
      // constraint in the solver should see the compliant pin.
      if (this.surfaceHold && !this.grip.whole) this.delta = cursor
      if (localTail) this.active = true
    } else {
      if (prev !== this.mix && this.mix === 0) b.reset(false)
      else if (!this.mix) b.followPose()
      else {
        b.measure()
        b.transform(this.mix)
      }
      if (this.mix) this.retarget(false)
      else {
        this.follow()
        // Only a check can hold a node on plain bones. Its floor band is wider.
        if (this.active) this.settle()
      }
    }
    this.tailMotion.step()
    this.updateFeet()
  }
  state() {
    const b = this.body
    return {
      step: b.step,
      phase: b.phase,
      grounded: b.grounded,
      held: b.carry,
      height: b.h,
      offset: b.offset.toArray(),
      centre: b.c.toArray(),
      velocity: b.v.toArray(),
      normal: b.normal,
      friction: b.friction,
      sliding: b.sliding,
      stretch: b.stretch,
      roll: b.tilt.z * b.air,
      pitch: b.tilt.x * b.air,
      impact: b.lastSpeed,
      contacts: b.contacts,
      compression: b.squash,
      feet: b.footStats.map(q => ({ ...q })),
      air: b.air,
      minNode: b.minNode,
      load: b.gripLoad
    }
  }
}
