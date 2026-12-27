// World-space support layer. The source tetrahedra and their signed
// subdivision stencils remain untouched. Fit a tangent under the torso,
// then use a small, bounded translation of the four lower legs before the
// single subdivision pass. A planted pad stays rigid across a stair nose.
import { Quaternion, Vector3 } from '#three/three.module.js'
import { displacement, subdivide } from '#character/mesh/binding.mjs'
import { footprint, pawRegions } from '#character/rig/stance.mjs'
import { hub } from '#game/movement/origin.mjs'
import {
  mix,
  clamp,
  height,
  dist,
  smooth,
  blocks,
  bridgeX,
  bridgeHalf,
  bridgeZ,
  length,
  stairs
} from '#game/world/terrain/terrain.mjs'
import { suspension } from './suspension.mjs'
import { Soles } from './sole.mjs'
import { TorsoPressure } from './torso-pressure.mjs'
import { WristField } from './wrist.mjs'
import { landGait } from '#game/movement/steering.mjs'
import { PadContact, TailClearance } from './support.mjs'
const up = new Vector3(0, 1, 0)
const ring = Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)])
const frame = new Quaternion(),
  normal = new Vector3()

// On a tight turn the neck rings can slide along each other. Compare
// directions across the rings in a plane normal to the seam. Only where
// they almost double back, ease the same collar as the rig. Keep all
// neighbours at their original positions until every shift is known.
const centre = new Vector3(),
  along = new Vector3(),
  lower = new Vector3(),
  upper = new Vector3()
function unfold(collar, shifts, p, pressure) {
  let n = 0
  for (const { i, w, a, b, l, h } of collar) {
    centre.fromArray(p, i)
    along.fromArray(p, l).sub(lower.fromArray(p, h))
    lower.fromArray(p, a).sub(centre).cross(along)
    upper.fromArray(p, b).sub(centre).cross(along)
    const dot = lower.dot(upper)
    if (dot <= 0) continue
    const cosine = dot / Math.sqrt(lower.lengthSq() * upper.lengthSq())
    // Let an ordinary bend alone. At less than ten degrees between
    // strips they are approaching the same side of the tangent.
    const gain = 0.18 * pressure * w * smooth(0.985, 0.995, cosine)
    if (!gain) continue
    shifts[n++] = i
    for (let k = 0; k < 3; k++) {
      const mean = (p[a + k] + p[b + k] + p[l + k] + p[h + k]) * 0.25
      shifts[n++] = gain * (mean - p[i + k])
    }
  }
  for (let j = 0; j < n; j += 4) {
    const i = shifts[j]
    for (let k = 0; k < 3; k++) p[i + k] += shifts[j + 1 + k]
  }
}

export class Support {
  constructor(r) {
    this.r = r
    this.o = new Vector3()
    this.q = new Quaternion()
    this.foot = new Vector3()
    this.probe = new Vector3()
    this.pads = pawRegions.map(k => r.K.regions[k])
    this.plane = new PadContact(r, this.pads)
    this.soles = new Soles(r, this.pads)
    this.tail = new TailClearance(r)
    this.wrist = new WristField(r)
    this.torso = new TorsoPressure(r)
    this.collar = []
    for (const [i, w, adjacent] of r.art.collar) {
      const q = r.controlInfo[i / 3]
      if (adjacent.length !== 4 || q.head < 0.2 || q.z > -0.32 || q.y < 0.75 || q.y > 1.22) continue
      const [a, l, h, b] = adjacent.slice().sort((u, v) => r.c0[u + 1] - r.c0[v + 1])
      this.collar.push({ i, w, a, b, l, h })
    }
    this.shifts = new Float64Array(4 * this.collar.length)
    this.reset()
  }
  reset() {
    this.heldPlane = null
    this.sleeve = 0
    this.cold = true
    this.leanX = this.leanZ = 0
    this.raise = 0
    this.shift = [0, 0, 0, 0]
    this.centres = this.pads.map(() => new Vector3())
    this.correction = 0
  }
  track(st, s, lively) {
    const b = s.body
    this.jumping = st.id === '跳跃' && !b.override && !b.carry
    this.sleeve = clamp(this.sleeve + (landGait(st.id) ? 0.126 : -0.083), 0, 1)
    // An offset is first transferred to the game at the instant of contact
    // recovery. Keep the displayed body in its own local moving frame.
    this.ox = b.offset.x
    this.oz = b.offset.z
    this.yaw = st.yaw
    const x = st.x,
      z = st.z
    const h = height(x, z, st.y)
    let gx = 0,
      gz = 0,
      cy = 0,
      upper = 0,
      step = 0,
      fx = 0,
      fz = 0,
      cliff = blocks(x, z, st.y) >= h
    for (const [u, v] of ring) {
      const X = x + u * 0.526,
        Z = z + v * 0.526,
        level = height(X, Z, st.y),
        rise = level - h
      if (blocks(X, Z, st.y) >= level) cliff = true
      const h0 = clamp(rise, -0.248, 0.252)
      fx += rise * u
      fz += rise * v
      gx += u * h0
      gz += v * h0
      cy += h0
      upper = Math.max(upper, h0)
      if (this.jumping && lively) step = Math.max(step, Math.abs(rise))
    }
    gx /= 3.156
    gz /= 3.156
    cy /= 12
    if (!cliff) {
      gx = fx / 3.156
      gz = fz / 3.156
    }
    if (
      cliff &&
      ((Math.abs(x - bridgeX) < bridgeHalf - 0.7 && Math.abs(z - bridgeZ) < length + 0.83) ||
        (Math.abs(x - stairs.x) < stairs.w * 0.5 - 0.44 && z > stairs.top - 0.6 && z < stairs.z + 0.72))
    ) {
      // Both approaches have continuous tangent ramps between the curbs.
      cliff = false
      gx = fx / 3.156
      gz = fz / 3.156
    }
    const land = (1 - st.air) * (1 - (st.waterWeight || 0))
    const ratio = Math.min(1, (cliff ? 0.404 : 1.57) / Math.max(0.001, dist(gx, gz))) * land
    const fade = this.cold ? 1 : cliff ? 0.187 : 0.249 + 0.243 * smooth(0.31, 0.92, dist(gx, gz))
    const hand = b.carry && this.heldPlane
    const tilt = b.override ? 1 - smooth(0.046, 0.427, b.h) : 1
    const settle = hand ? (hand.weight || 0) * (1 - smooth(0.02, 0.164, Math.abs(h - hand.level))) : 0
    const tx = tilt * (hand ? mix(hand.leanX, gx * ratio, settle) : gx * ratio)
    const tz = tilt * (hand ? mix(hand.leanZ, gz * ratio, settle) : gz * ratio)
    if (b.override) {
      this.leanX += clamp((tx - this.leanX) * fade, -0.017, 0.017)
      this.leanZ += clamp((tz - this.leanZ) * fade, -0.017, 0.017)
    } else {
      this.leanX = mix(this.leanX, tx, fade)
      this.leanZ = mix(this.leanZ, tz, fade)
    }
    // The launch arc already spans the change in level. As the centre
    // leaves a high lip, the ring's mean changes sign in one step. Keep
    // its tilt and all actual contacts, but avoid a second vertical step.
    const weight = cliff && step ? land * smooth(0.3, 0.15, step) : land
    const y = st.y + clamp(0.9 * cy + 0.09 * Math.max(0, upper - dist(gx, gz) * 0.52), -0.14, 0.169) * weight
    // Filter only changes of the floor. The authored COM and the hand
    // solver run at full speed and never pass through a smoothing filter.
    this.raise = hand
      ? hand.level
      : this.cold
        ? y
        : mix(this.raise, y, st.air ? 0.789 : cliff ? 0.32 : 0.41 + 0.48 * smooth(0.23, 0.74, dist(gx, gz)))
    this.o.set(x, this.raise, z)
    normal.set(-this.leanX, 1, -this.leanZ).normalize()
    this.q.setFromUnitVectors(up, normal).multiply(frame.setFromAxisAngle(up, st.yaw))
    const pts = s.rig.cPose
    this.correction = 0
    for (let i = 0; i < 4; i++) {
      const c = footprint(pts, this.pads[i], this.foot)
      this.centres[i].copy(c)
    }
    suspension(this, st, s)
    this.plane.track(this, s, lively && st.id === '站立')
    this.tail.track(this, s)
    this.cold = false
  }
  skin(s, out, lively) {
    const c = s.rig.cPose,
      ctrl = s.ctrl
    if (s.mix && (s.moving || s.active)) {
      displacement(s.K, s.off, c, ctrl)
      if (s.mix < 1) for (let j = 0; j < c.length; j++) ctrl[j] = mix(c[j], ctrl[j], s.mix)
      if (s.detached) ctrl.set(c.subarray(3 * 3146, 3 * 3402), 3 * 3146)
    } else ctrl.set(c)
    if (this.tail.active) ctrl.set(this.tail.best, 3 * 3146)
    this.plane.fit(this, s, ctrl, lively)
    this.wrist.apply(ctrl, this.sleeve, this.jumping, s.mix)
    const pressure =
      s.body.override || s.body.carry
        ? 0
        : Math.max(this.sleeve, this.jumping ? 1 : 0) * smooth(0.26, 0.05, s.body.h)
    this.torso.apply(ctrl, pressure)
    this.soles.fit(this, s, ctrl, lively)
    if (lively && this.sleeve && pressure) unfold(this.collar, this.shifts, ctrl, pressure)
    subdivide(s.K, ctrl, out)
    this.plane.finish(this, out)
    return out
  }
  toLocal(v) {
    v.sub(this.o).applyQuaternion(frame.copy(this.q).invert())
    v.x += this.ox
    v.z += this.oz - hub
    return v
  }
  toWorld(v) {
    v.x -= this.ox
    v.z += hub - this.oz
    return v.applyQuaternion(this.q).add(this.o)
  }
}
