import { DT } from '#core/time.mjs'
// Mass frame and unilateral vertical compliance, in the model's Y-up units.
// Only the external wrench advances the free centre. Authored changes to
// crouch and limb motion change the distance of the feet to that centre.
import { Vector3 as V, Quaternion as Q, Euler, Matrix4 as M } from '#three/three.module.js'
import { signedVolume } from '#character/mesh/measure.mjs'
import { clamp, smooth } from '#animation/motion.mjs'
export const H = 2.56
export const dynamicsDefaults = { gravity: 22.8, friction: 0.72, rebound: 0.53 }
const one = x => smooth(clamp(x, 0, 1))
const vec = () => new V()
const gentle = (speed, depth) => Math.abs(speed) < 0.68 && depth < 0.029
const maxReaction = 0.074
// A turn that leaves each coordinate as it is, to the last bit.
const level = ({ elements: e }) =>
  e[0] === 1 && e[5] === 1 && e[10] === 1 && !(e[1] || e[2] || e[4] || e[6] || e[8] || e[9])
function massProps(rig) {
  const { K, vol0 } = rig,
    n = K.nodes.length,
    m = new Float64Array(n),
    sum = vol0.reduce((s, v) => s + v)
  for (let j = 0; j < K.tets.length; j++) {
    for (const i of K.tets[j]) m[i] += vol0[j] / (4 * sum)
  }
  const inv = Float32Array.from(m, a => 1 / (a * n))
  if (m.some(a => !(a > 0))) throw Error('内部网格有零质量点')
  return { m, inv }
}
export class Body {
  constructor(rig) {
    this.rig = rig
    const { m, inv } = massProps(rig)
    this.m = m
    this.inv = inv
    this.parameters = { ...dynamicsDefaults }
    this.c = vec()
    this.last = vec()
    this.v = vec()
    this.speed = vec()
    this.poseSpeed = vec()
    this.force = vec()
    this.offset = vec()
    this.tilt = vec()
    this.omega = vec()
    this.rot = new Q()
    this.pivot = vec()
    this.grab = null
    // Keep the fields stable through the first airborne transform.
    this.stabilise = undefined
    this.events = []
    this.target = Object.create(rig)
    this.target.xPose = new Float64Array(rig.xPose.length)
    this.target.cPose = new Float64Array(rig.cPose.length)
    this.target.matrices = rig.matrices.map(() => new M())
    this.rotMat = new M()
    this.legs = rig.legs
    this.stance = new Float64Array(rig.legs.length)
    this.swing = vec()
    this.swingSpeed = vec()
    const weights = info =>
      info.map(({ x, y, z, lw, leg }) => {
        const pad = rig.legs[leg].sole,
          dx = x - pad.x,
          dz = z - pad.z
        const m = one((lw - 0.14) / 0.68),
          u = clamp(y / 0.45, 0, 1),
          core = 1 - u * u * u * (10 + u * (6 * u - 15))
        const sole = 1 - one((y - 0.02) / 0.15)
        const rim = 1.45 * (1 - Math.exp(-(dx * dx + dz * dz) / 0.075))
        const fall = 1 - one((y - 0.08) / 0.36)
        // Smooth across the midline, so the stretched belly never acquires a crease.
        return {
          leg,
          lock: m * (1 - one((y - 0.055) / 0.47)),
          fall: fall * m,
          core: core * m,
          rim: sole * m * (rim - 0.36),
          slope: (m * 30 * u * u * (1 - u) * (1 - u)) / 0.45,
          ring: null
        }
      })
    this.nodeFeet = weights(rig.nodeInfo)
    this.controlFeet = weights(rig.controlInfo)
    this.skullCenter = vec()
    this.skullQ = vec()
    this.cranium = []
    for (let i = 0; i < rig.controlInfo.length; i++) {
      const p = rig.controlInfo[i]
      if (p.y > 1.37 && p.y < 1.81 && Math.abs(p.z) < 0.931 && Math.abs(p.x) < 1) this.cranium.push(i * 3)
    }
    this.tailCenters = rig.tail.rings.map(vec)
    for (const [feet, rows] of [
      [this.nodeFeet, rig.tail.nodes],
      [this.controlFeet, rig.tail.controls]
    ]) {
      for (const row of rows)
        feet[row.id].ring = { ...row, w: 0.92 * row.mix * one((row.lo + row.t + 1) / 4) }
    }
    this.footStats = rig.legs.map(({ id }) => ({ id, normal: 0, x: 0, z: 0, y: 0, active: false }))
    this.measure()
    this.inertiaX = this.yy + this.zz
    this.inertiaZ = this.yy + this.xx
    this.reset()
  }
  configure(settings = {}) {
    for (const [k, defaultValue] of Object.entries(dynamicsDefaults))
      this.parameters[k] = settings[k] ?? defaultValue
  }
  measure() {
    const isolated = this.rig.p?.['tail.unit'] ? this.rig.unit.detached : null
    const p = this.rig.xPose,
      m = isolated?.mass || this.m
    let x = 0,
      y = 0,
      z = 0,
      xx = 0,
      yy = 0,
      zz = 0
    for (let i = 0, k = 0; i < m.length; i++, k += 3) {
      const a = p[k],
        b = p[k + 1],
        c = p[k + 2],
        w = m[i]
      x += a * w
      y += b * w
      z += c * w
      xx += a * a * w
      yy += b * b * w
      zz += c * c * w
    }
    this.c.set(x, y, z)
    this.xx = xx - x * x
    this.yy = yy - y * y
    this.zz = zz - z * z
    let low = 1e6,
      points = this.rig.cPose
    for (let j = 1; j < points.length; j += 3)
      if (!isolated?.mask[(j - 1) / 3]) low = Math.min(low, points[j])
    this.low = Math.max(0, low)
    if (this.low < 1e-4) this.low = 0
    this.base = this.c.y - this.low
  }
  reset(resetPlacement = true) {
    this.measure()
    this.last.copy(this.c)
    this.prevBase = this.base
    if (resetPlacement) this.offset.set(0, 0, 0)
    this.offset.y = 0
    for (const v of [
      this.speed,
      this.poseSpeed,
      this.v,
      this.force,
      this.tilt,
      this.omega,
      this.swing,
      this.swingSpeed
    ])
      v.set(0, 0, 0)
    this.rot.identity()
    this.grab = null
    this.carry = false
    this.moving = false
    this.h = this.low
    this.vy = 0
    this.step = 0
    this.events.length = 0
    this.override = false
    this.handback = null
    this.reaction = 0
    this.reactionRate = 0
    this.previousPathX = this.rig.p['travel.side']
    this.previousPathZ = this.rig.p['travel.forward']
    this.grounded = this.h < 0.00001
    this.phase = this.grounded ? 'support' : 'flight'
    this.normal = this.parameters.gravity
    this.sliding = false
    this.friction = 0
    this.stretch = 0
    this.stretchRate = 0
    this.releaseStep = -1
    this.lastLanding = -1
    this.contacts = 0
    this.lastSpeed = 0
    this.settled = 0
    this.touchDown = false
    this.lastTakeoff = -1000
    this.gripLoad = 0
    this.squash = 0
    this.maxCompression = 0
    this.target.matrices[1].copy(this.rig.matrices[1])
    this.transform(1)
  }
  note(type, extra = {}) {
    if (this.events.length >= 240) this.events.shift()
    this.events.push({
      type,
      step: this.step,
      h: this.h,
      vy: this.vy,
      x: this.offset.x,
      z: this.offset.z,
      ...extra
    })
  }
  pick(point, part) {
    this.grab = {
      start: point.clone(),
      target: point.clone(),
      cursor: point.clone(),
      part,
      ceiling: 1.31 + Math.max(0, this.h)
    }
    this.carry = true
    this.moving = true
    this.settled = 0
    this.override = true
    this.handback = null
    this.reaction = 0
    this.reactionRate = 0
    this.contacts = 0
    this.maxCompression = 0
    this.lastLanding = -1
    this.releaseStep = -1
    this.note('grab', { part })
  }
  drag(dx, dy, dz) {
    const g = this.grab
    if (!g) return
    g.target.set(clamp(dx, -2.6, 2.6), clamp(dy, -2.8, 2.3), clamp(dz, -2.6, 2.6)).add(g.start)
  }
  letGo() {
    if (!this.grab) return
    this.grab = null
    this.carry = false
    this.releaseStep = this.step
    this.note('release', { vx: this.v.x, vz: this.v.z })
  }
  // Bounded, damped grasp. The real attachment, including its soft displacement,
  // feeds back to the centre and two rocking modes. The pointer is never a pose key.
  wrench(point) {
    const F = this.force,
      g = this.grab
    F.set(0, 0, 0)
    if (g) {
      const q = g.cursor
      F.subVectors(g.target, q).clampLength(0, 5.3 * DT)
      q.add(F)
      const ax = q.x - point.x,
        ay = q.y - point.y,
        az = q.z - point.z
      const k = g.part === 4 || g.part === 2 || g.part === 3 ? 610 : 760
      const b = 1.67 * Math.sqrt(k)
      F.set(k * ax - b * this.v.x, k * ay - b * this.vy, k * az - b * this.v.z)
      // A controlled lift rather than a slingshot.
      if (this.h > g.ceiling)
        F.y = Math.min(F.y, this.parameters.gravity + 730 * (g.ceiling - this.h) - 48 * this.vy)
      F.y = Math.max(-47, F.y)
      F.clampLength(0, 105)
    }
    this.gripLoad = F.length()
  }
  // N is the sum of an actuator with a finite budget, a passive spring and
  // a damper. Contact never pulls on the floor. Locate first contact inside
  // the step so short falls do not acquire a one-tick penetration.
  integrate(soft, point) {
    const { gravity: g, friction: mu, rebound } = this.parameters
    const dt = DT,
      anchor = this.grab,
      forces = this.force
    const refV = (this.base - this.prevBase) / dt
    const refA = (refV - this.poseSpeed.y) / dt
    const was = this.grounded
    const contactSpeed = was ? this.poseSpeed.y : refV
    let rel = this.vy - contactSpeed
    const follow = was ? refA : 0
    const muscle = clamp(g + follow, 0, 2.25 * g)
    const w = 51 - 22 * soft,
      stiff = w * w
    const damping = 2 * w * (0.655 - 0.51 * rebound + Math.min(0.28, 0.18 * Math.max(0, this.contacts - 1)))
    const h = dt / 4
    let pressure = 0,
      slipBudget = 0,
      impulseX = 0,
      impulseZ = 0
    this.touchDown = false
    if (!was) {
      this.offset.x -= this.c.x - this.last.x - (this.rig.p['travel.side'] - this.previousPathX)
      this.offset.z -= this.c.z - this.last.z - (this.rig.p['travel.forward'] - this.previousPathZ)
    }
    for (let i = 0; i < 4; i++) {
      let span = h
      const accel = forces.y - g - follow
      if (!this.grounded) {
        const end = this.h + rel * h + 0.5 * accel * h * h
        if (end > 0) {
          this.h = end
          rel += h * accel
          span = 0
        } else {
          const discriminant = Math.max(0, rel * rel - 2 * accel * this.h)
          const time = clamp((2 * this.h) / (Math.sqrt(discriminant) - rel || 1), 0, h)
          rel += accel * time
          this.h = 0
          span -= time
          this.grounded = true
          if (this.step - this.lastTakeoff > 1 || rel < -0.25) {
            this.contacts++
            this.lastLanding = this.step
            this.lastSpeed = Math.max(0, -rel)
            this.touchDown = true
            this.note('touch', { impact: this.lastSpeed, substep: i / 4 + time / dt })
          }
        }
      }
      let N = 0
      if (span > 0) {
        const depth = Math.max(0, -this.h),
          spring = stiff * depth * (1 + 13 * depth * depth)
        const damp = (gentle(rel, depth) ? 1.38 * w : damping) * rel
        const unloading = Math.max(0, forces.y)
        N = clamp(muscle - unloading + spring - damp, 0, 685)
        // Static support solves a nonnegative normal impulse, limited by the actuator.
        if (
          depth < 0.00007 &&
          Math.abs(rel) < 0.012 &&
          Math.abs(forces.y) < 0.01 &&
          -accel >= 0 &&
          -accel <= 2.25 * g
        ) {
          N = clamp(-accel - rel / span, 0, 2.25 * g)
          this.h = 0
          rel = 0
        } else {
          const next = rel + (accel + N) * span
          this.h += 0.5 * (rel + next) * span
          rel = next
          if (this.h > 0 && rel > 0 && rel < 0.16 && !anchor) {
            this.h = 0
            rel = 0
          }
          if (this.h > 0 && rel > 0) {
            this.grounded = false
            this.lastTakeoff = this.step
            this.note('off', { speed: rel })
          }
        }
        pressure += span * N
        slipBudget += mu * span * N
      }
      const vx = this.v.x + forces.x * h,
        vz = this.v.z + forces.z * h
      const len = Math.hypot(vx, vz),
        budget = mu * N * span
      const loss = len > 0 ? Math.min(1, budget / len) : 0
      const dx = vx * loss,
        dz = vz * loss
      this.v.x = vx - dx
      this.v.z = vz - dz
      impulseX += dx
      impulseZ += dz
      this.offset.x += this.v.x * h
      this.offset.z += this.v.z * h
    }
    this.normal = pressure / dt
    this.friction = Math.hypot(impulseX, impulseZ) / dt
    this.sliding = slipBudget > 0 && Math.hypot(this.v.x, this.v.z) > 0.0001
    this.vy = rel + refV
    this.v.y = this.vy
    this.poseSpeed.set((this.c.x - this.last.x) / dt, refV, (this.c.z - this.last.z) / dt)
    this.last.copy(this.c)
    this.prevBase = this.base
    this.maxCompression = Math.max(this.maxCompression, -this.h)
    // Angular inertia from the distributed tetrahedral mass. The neutral
    // orientation is actively recovered before the next stance.
    const hingeX = anchor
      ? (point.y - this.c.y - this.offset.y) * forces.z - (point.z - this.c.z - this.offset.z) * forces.y
      : 0
    const hingeZ = anchor
      ? (point.x - this.c.x - this.offset.x) * forces.y - (point.y - this.c.y - this.offset.y) * forces.x
      : 0
    for (const axis of ['x', 'z']) {
      const deflect = -clamp(forces[axis], -36, 36) * 0.0025
      this.swingSpeed[axis] += dt * (162 * (deflect - this.swing[axis]) - 9 * this.swingSpeed[axis])
      this.swing[axis] = clamp(this.swing[axis] + dt * this.swingSpeed[axis], -0.095, 0.095)
      const moment = axis === 'x' ? hingeX / this.inertiaX : hingeZ / this.inertiaZ
      const spring = anchor ? 116 : 175
      this.omega[axis] +=
        dt *
        (clamp(moment, -52, 52) * 0.65 - spring * this.tilt[axis] - this.omega[axis] * (anchor ? 13 : 15))
      this.tilt[axis] = clamp(this.tilt[axis] + dt * this.omega[axis], -0.208, 0.208)
    }
    const stretchTarget = anchor ? clamp(forces.y / g, -0.1, 1.8) * (0.018 + 0.034 * soft) : 0
    this.stretchRate += dt * (312 * (stretchTarget - this.stretch) - 18 * this.stretchRate)
    this.stretch += dt * this.stretchRate
    const quiet =
      this.grounded &&
      Math.abs(this.h) < 0.00016 &&
      Math.abs(rel) < 0.011 &&
      Math.hypot(this.v.x, this.v.z) < 0.001 &&
      this.tilt.length() < 0.002 &&
      Math.abs(this.stretch) < 0.001
    this.settled = quiet && !anchor ? this.settled + 1 : 0
    this.moving = !!anchor || this.settled < 12
    if (!this.moving) {
      this.h = 0
      this.vy = refV
      this.tilt.set(0, 0, 0)
      this.omega.set(0, 0, 0)
      this.stretch = this.stretchRate = 0
    }
    this.phase = anchor
      ? this.h > 0.035
        ? 'held'
        : 'gripping'
      : !this.grounded
        ? this.vy > 0.28 && this.contacts
          ? 'rebound'
          : 'fall'
        : this.h < -0.004
          ? rel < 0
            ? 'impact'
            : 'recover'
          : this.contacts && this.moving
            ? 'recover'
            : 'support'
  }
  // A volume-preserving low-frequency mode for compressible support. The
  // vertical map has derivative d(y). Both horizontal axes use 1/sqrt(d).
  // Feet expand about their own pads. XPBD solves the remaining local detail.
  transform(mix) {
    const rig = this.rig,
      frame = this.target
    this.air = one(Math.max(0, this.h) / 0.35) * mix
    this.squash = Math.max(0, -this.h) * mix
    const strain = this.squash - this.air * this.stretch
    const h = this.base
    const a = 1.34,
      b = 0.3
    const avg = a * h - 0.5 * b * (this.yy + h * h)
    this.k = clamp(strain / Math.max(0.46, avg), -0.1, 0.235)
    const k = this.k
    this.vertical = (Math.max(0, this.h) - this.low) * mix - this.air * this.stretch
    this.dangling = rig.active18 ? this.air * rig.p['touch.swing'] * 0.01 : this.air
    this.hang = this.dangling * (0.027 + 0.046 * clamp(this.rig.p['body.depth'] / 0.19, 0, 1))
    this.offset.y = this.vertical
    // During an inverted roll the shoulder and sacrum are the support
    // patch. Blending in all the hand torque at once can rotate the socket
    // through that patch before the lifted pelvis has cleared the ground.
    // Keep the authored bank and the full vertical motion. Permit the extra
    // swing as soon as the body has actually risen.
    const inverted =
      rig.active18 && this.override
        ? one((-Math.cos((rig.p['travel.bank'] * Math.PI) / 180) + 0.06) / 0.68)
        : 0
    const swing = this.air * (1 - 0.89 * inverted * (1 - one((this.h - 0.215) / 0.427)))
    this.rot.setFromEuler(new Euler(this.tilt.x * swing, 0, this.tilt.z * swing, 'XYZ'))
    this.pivot.copy(this.c)
    this.pivot.y += this.vertical - k * avg
    this.rotMat.makeRotationFromQuaternion(this.rot)
    frame.matrices[1].multiplyMatrices(this.rotMat, rig.active18 ? rig.art.pelvis : rig.matrices[1])
    this.applied = !!(
      k ||
      this.dangling ||
      (this.air && this.tilt.lengthSq()) ||
      this.vertical ||
      this.offset.x ||
      this.offset.z
    )
    if (!this.applied) {
      frame.xPose.set(rig.xPose)
      frame.cPose.set(rig.cPose)
      return
    }
    if (k)
      for (let i = 0; i < this.tailCenters.length; i++) {
        if (rig.active18) this.tailCenters[i].copy(rig.art.tailCenters[i])
        else this.tailCenters[i].copy(rig.tail.rings[i].current).applyMatrix4(rig.matrices[1])
      }
    this.stabilise = rig.p['head.module'] * 0.01
    if (k && this.stabilise) {
      const o = this.skullCenter.set(0, 0, 0),
        P = rig.cPose
      let bottom = 1e8
      for (let i of this.cranium) {
        o.x += P[i]
        o.y += P[i + 1]
        o.z += P[i + 2]
      }
      o.multiplyScalar(1 / this.cranium.length)
      for (let i = 0; i < rig.controlInfo.length; i++)
        if (rig.controlInfo[i].maskHead > 0.42) bottom = Math.min(bottom, P[3 * i + 1])
      // Move the whole head with its neck support. If the chin itself is the
      // first point on the floor, use that plane as the compression pivot.
      const h = o.y - this.low,
        t = clamp(bottom - this.low, 0, h)
      const radius = 1 / Math.sqrt(1 - k * (1.34 - 0.3 * h)) - 1
      const dy = t + Math.min(0.26, Math.max(0, h - t)) * 0.38 * one(t / 0.23)
      this.skullQ.set(radius * (o.x - this.c.x), -k * dy * (1.34 - 0.15 * dy), radius * (o.z - this.c.z))
    }
    if (k || this.dangling || !level(this.rotMat)) {
      // The node and control passes share four stance values. Keep their
      // precision and multiplication order without a string lookup per point.
      if (rig.active18)
        for (let i = 0; i < this.stance.length; i++) this.stance[i] = rig.p[rig.states[i].id + '.stance']
      this.warp(rig.xPose, frame.xPose, this.nodeFeet)
      this.warp(rig.cPose, frame.cPose, this.controlFeet)
    } else {
      this.shift(rig.xPose, frame.xPose)
      this.shift(rig.cPose, frame.cPose)
    }
    if (this.stabilise && Math.abs(k) > 0.00001) {
      // The collar is neither a rigid plate nor a pure volume-preserving
      // compression. Recover its small residual on the closed support surface.
      // Never include the animated appendage when measuring this correction.
      const faces = rig.p['tail.unit'] ? rig.unit.detached.cage : rig.art.cageFaces
      const reference = signedVolume(rig.cPose, faces)
      const gain = clamp(Math.cbrt(reference / signedVolume(frame.cPose, faces)), 0.972, 1.028)
      const x = this.pivot.x + this.offset.x,
        y = Math.max(0, this.low + this.offset.y),
        z = this.pivot.z + this.offset.z
      for (const a of [frame.xPose, frame.cPose])
        for (let j = 0; j < a.length; j += 3) {
          a[j] += (a[j] - x) * (gain - 1)
          a[j + 1] += (a[j + 1] - y) * (gain - 1)
          a[j + 2] += (a[j + 2] - z) * (gain - 1)
        }
    }
    if (rig.p['tail.unit']) {
      rig.unit.solve(frame.cPose, rig.p, frame.matrices[1])
      rig.unit.proxies(frame.xPose)
    }
  }
  // Set down away from its own centre, the body keeps that offset for good.
  // Without strain, swing or turn every other term of warp() is an exact
  // zero. What is left has to add up in the same order.
  shift(a, b) {
    const { offset: o, c, pivot: q } = this
    const { x: cx, z: cz } = c,
      { y } = q,
      x = q.x + o.x,
      z = q.z + o.z,
      h = o.y
    for (let j = 0; j < a.length; j += 3) {
      b[j] = x + (a[j] - cx)
      b[j + 1] = y + (a[j + 1] + h - y)
      b[j + 2] = z + (a[j + 2] - cz)
    }
  }
  warp(a, b, feet) {
    const o = this.offset,
      c = this.c,
      e = this.rotMat.elements,
      q = this.pivot,
      k = this.k,
      low = this.low
    const states = this.rig.states
    const info = feet === this.nodeFeet ? this.rig.nodeInfo : this.rig.controlInfo
    for (let j = 0, i = 0; j < a.length; j += 3, i++) {
      const y = a[j + 1] - low
      const f = 1 / Math.sqrt(1 - k * (1.34 - 0.3 * y)) - 1
      const { leg, lock, core, rim, fall, slope, ring } = feet[i],
        pad = this.rig.active18 ? this.rig.art.pads[leg] : states[leg].center
      const pin = this.rig.active18 ? lock * (1 - this.air) * this.stance[leg] * 0.01 : lock
      let x = a[j] - c.x + f * (a[j] - c.x - (pad.x - c.x) * pin)
      let z = a[j + 2] - c.z + f * (a[j + 2] - c.z - (pad.z - c.z) * pin)
      let h = a[j + 1] - k * y * (1.34 - 0.15 * y) + o.y - q.y
      // The unsupported tail follows the centre of each material ring. Avoid
      // squeezing its circular sections together with the load-bearing torso.
      if (ring && k) {
        const { lo, hi, t, w } = ring,
          l = this.tailCenters[lo],
          r = this.tailCenters[hi]
        const rx = l.x + (r.x - l.x) * t - c.x,
          ry = l.y + (r.y - l.y) * t - low,
          rz = l.z + (r.z - l.z) * t - c.z
        const u = 1 / Math.sqrt(1 - k * (1.34 - 0.3 * ry)) - 1
        x += w * (u * rx - f * (a[j] - c.x))
        z += w * (u * rz - f * (a[j + 2] - c.z))
        h += w * k * (y * (1.34 - 0.15 * y) - ry * (1.34 - 0.15 * ry))
      }
      if (this.stabilise && k && (info[i].maskHead || (k < 0 && this.override))) {
        const shell = info[i].pinna * info[i].pinWall * (this.rig.p['head.pinna'] || 0) * 0.01
        const delta = this.skullQ
        let keep = (this.stabilise + shell * (1 - this.stabilise)) * info[i].maskHead
        if (k < 0 && this.override && this.rig.active18) {
          // A common spatial field for points in contact. Adjacent points on
          // opposite sides of a crease should receive the same bulk extension,
          // irrespective of which bone happens to own the point.
          const skull = this.skullCenter,
            lx = a[j] - skull.x,
            ly = a[j + 1] - skull.y,
            lz = a[j + 2] - skull.z
          const d = lx * lx + ly * ly + lz * lz
          keep = Math.max(keep, this.stabilise * (1 - one((d - 0.97) / 0.93)))
        }
        x += keep * (delta.x - f * (a[j] - c.x))
        z += keep * (delta.z - f * (a[j + 2] - c.z))
        h += keep * (delta.y + k * y * (1.34 - 0.15 * y))
      }
      if (this.dangling && fall > 0) {
        const t = this.dangling * fall
        const spread = 1 / Math.sqrt(1 + this.hang * slope) - 1
        const dx = a[j] - pad.x,
          dz = a[j + 2] - pad.z
        const rot = leg < 2 ? 0.17 : -0.13
        const sy = rot * t,
          cy = Math.sqrt(1 - sy * sy)
        x += t * this.swing.x + dx * spread
        z += t * this.swing.z + dz * (spread + cy - 1) + sy * (y - 0.17)
        h += -core * this.hang + rim * this.dangling * 0.014 - sy * dz + (cy - 1) * (y - 0.17)
      }
      b[j] = q.x + o.x + e[0] * x + e[4] * h + e[8] * z
      b[j + 1] = q.y + e[1] * x + e[5] * h + e[9] * z
      b[j + 2] = q.z + o.z + e[2] * x + e[6] * h + e[10] * z
    }
  }
  // The author controls takeoff velocity, gravity arc and contact timing with
  // Hermite COM keys. Local XPBD stays live. Only free manipulation takes
  // ownership of the centre, until support is stable again.
  track(soft) {
    const was = this.grounded,
      vy = this.vy,
      g = this.parameters.gravity
    const refV = (this.base - this.prevBase) / DT
    this.grounded = this.low < 0.00001
    this.touchDown = !!(this.grounded && !was)
    const velocity = (this.c.y - this.last.y) / DT
    if (was && !this.grounded) {
      this.lastTakeoff = this.step
      this.note('off', { speed: velocity })
    } else if (this.touchDown) {
      this.contacts++
      this.lastSpeed = clamp(refV - vy, 0, 14)
      this.lastLanding = this.step
      this.note('touch', { impact: this.lastSpeed, substep: 0 })
      this.reactionRate += this.lastSpeed * 0.01 * this.rig.p['touch.spring'] * (0.4 + soft * 0.42)
    }
    const omega = 48 - 16 * soft
    this.reactionRate -= DT * (omega * omega * this.reaction + 1.2 * omega * this.reactionRate)
    this.reaction = clamp(this.reaction + DT * this.reactionRate, 0, maxReaction)
    if (!this.grounded || (this.reaction <= 0.00002 && this.reactionRate < 0))
      this.reaction = this.reactionRate = 0
    this.normal = this.grounded ? clamp(g + (velocity - vy) / DT + omega * omega * this.reaction, 0, 685) : 0
    this.h = this.low - this.reaction
    this.maxCompression = Math.max(this.maxCompression, this.reaction)
    this.vy = velocity
    this.v.set(0, velocity, 0)
    this.friction = 0
    this.sliding = false
    this.poseSpeed.set((this.c.x - this.last.x) / DT, refV, (this.c.z - this.last.z) / DT)
    this.last.copy(this.c)
    this.prevBase = this.base
    this.moving = this.reaction > 0.00002
    this.phase = !this.grounded
      ? velocity < -0.25
        ? 'fall'
        : this.contacts
          ? 'rebound'
          : 'flight'
      : this.moving
        ? this.reactionRate > 0
          ? 'impact'
          : 'recover'
        : 'support'
  }
  // Keep the ground query and the next handover current while XPBD is
  // fully disabled. An initial frame in the water or air is not a floor.
  followPose() {
    this.measure()
    this.h = this.low
    this.grounded = this.h < 0.00001
    this.phase = this.grounded ? 'support' : 'flight'
    this.poseSpeed.subVectors(this.c, this.last).multiplyScalar(1 / DT)
    this.vy = this.v.y = this.poseSpeed.y
    this.last.copy(this.c)
    this.prevBase = this.base
    this.previousPathX = this.rig.p['travel.side']
    this.previousPathZ = this.rig.p['travel.forward']
    this.transform(0)
  }
  // A hand can put the feet down before it lets go. After a fall, wait
  // for the real support (including any rebound), not just the blended
  // height. Allow a push as the spring returns to its gentle range.
  canPush(settling) {
    if (!this.grounded || this.handback?.ground === false) return false
    if (this.lastLanding <= this.releaseStep) return true
    return !settling && this.phase !== 'impact' && gentle(this.vy - this.poseSpeed.y, -this.h)
  }
  pushOff() {
    this.reaction = clamp(-this.h, 0, maxReaction)
    this.reactionRate = this.poseSpeed.y - this.vy
    this.resume(this.poseSpeed.y)
  }
  resume(velocity) {
    this.override = false
    this.handback = null
    this.h = this.low
    this.vy = this.v.y = velocity
    this.tilt.set(0, 0, 0)
    this.omega.set(0, 0, 0)
    this.stretch = this.stretchRate = 0
    this.v.x = this.v.z = 0
    this.grounded = this.low < 0.00001
    this.note('resume')
  }
  advance(soft, point, mix = 1) {
    this.step++
    if (this.grab) {
      const dx = this.rig.p['travel.side'] - this.previousPathX,
        dz = this.rig.p['travel.forward'] - this.previousPathZ
      for (const v of [this.grab.start, this.grab.target, this.grab.cursor, point]) {
        v.x += dx
        v.z += dz
      }
    }
    this.measure()
    this.wrench(point)
    const authored =
      this.rig.p['touch.body'] > 0 || this.rig.p['travel.height'] > 0 || this.rig.p['travel.com'] > 0
    if (authored && !this.override) this.track(soft)
    else {
      const previousY = this.last.y
      if (this.handback) {
        this.h = this.handback.h
        this.vy = this.handback.vy
        this.grounded = this.handback.ground
      }
      this.integrate(soft, point)
      if (authored && this.override && !this.carry) {
        // Contact starts the blend, never the release. Preserve the first impact
        // and let the free spring rebound; match the moving support surface in
        // value and velocity before handing the centre to the next authored step.
        if (!this.handback && this.grounded) {
          this.handback = { from: this.step, duration: clamp(36 + this.lastSpeed * 3, 38, 72) }
        }
        const state = this.handback
        if (state) {
          state.h = this.h
          state.vy = this.vy
          state.ground = this.grounded
          const t = clamp((this.step - state.from - 6) / state.duration, 0, 1)
          const u = t * t * t * (10 + t * (-15 + 6 * t)),
            dv = (30 * t * t * (1 - t) * (1 - t)) / (state.duration * DT)
          const velocity = (this.c.y - previousY) / DT
          this.vy = (1 - u) * this.vy + u * velocity + dv * (this.low - this.h)
          this.h += (this.low - this.h) * u
          this.v.y = this.vy
          this.grounded = this.h < 0.00001
          if (t === 1 || (this.grounded && this.low < 0.00001 && this.settled >= 10)) this.resume(velocity)
        }
      } else if (this.override && !this.carry && this.grounded && this.low < 0.001 && this.settled >= 10) {
        this.override = false
        this.handback = null
      }
    }
    this.previousPathX = this.rig.p['travel.side']
    this.previousPathZ = this.rig.p['travel.forward']
    this.transform(mix)
  }
}
