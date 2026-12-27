// Pose-space volume correction for the *existing* tail. The control mesh on
// kitten.neutral.1 has 12 bands of 20 points followed by a 4 x 4 end cap.
// Do not change the bind arrays. Transfer cross-sections in rotation-minimising
// frames so large left-to-right bends don't lose diameter through matrix blending.
import { Vector3 as V, Quaternion as Q, Matrix4 as M } from '#three/three.module.js'
import { clamp, smooth } from '#animation/motion.mjs'
const Y = new V(0, 1, 0),
  X = new V(1, 0, 0)
const yawQ = angle => new Q().setFromAxisAngle(Y, angle)
// Degree offsets for a full hanging pose, in the local frames of the existing
// three joints. Only these rotations are fitted; bind positions never change.
const hanging = [
  [-33.8, 7, 0],
  [27.8, -10, 18],
  [10.1, 36, -20]
]
function sweep(d, arc) {
  // Preserve the vertical component and length of every segment. Only the
  // azimuth changes as the arc passes through zero from one side to the other.
  if (arc === 1) return d
  if (arc === -1) {
    d.x = -d.x
    return d
  }
  const angle = Math.atan2(-d.x, -d.z) * arc,
    r = Math.hypot(d.x, d.z)
  d.x = -r * Math.sin(angle)
  d.z = -r * Math.cos(angle)
  return d
}
const dir = (a, b) => b.clone().sub(a).normalize()
const between = (a, b) => new Q().setFromUnitVectors(a, b)
function center(points) {
  const c = new V()
  for (const p of points) c.add(p)
  return c.multiplyScalar(1 / points.length)
}
function blend(q, weights) {
  const result = new Q(0, 0, 0, 0)
  for (let j = 0; j < 4; j++) {
    const a = q[j],
      w = weights[j] * (q[0].dot(a) < 0 ? -1 : 1)
    result.x += a.x * w
    result.y += a.y * w
    result.z += a.z * w
    result.w += a.w * w
  }
  return result.normalize()
}
export class Tail {
  constructor(K) {
    const ids = K.regions.tail
    if (ids.length !== 256 || !ids.every((v, i) => v === 3146 + i)) throw Error('尾巴截面次序不符')
    this.bones = K.bones.slice(6, 9)
    this.hanging = hanging
    this.yaw = this.bones.map(b => Math.atan2(b.head[0] - b.tail[0], b.head[2] - b.tail[2]))
    const start = (this.start = new V(...K.bones[6].head))
    let previous = start
    const rings = (this.rings = [])
    for (let i = 0; i < 12; i++) {
      const row = ids.slice(20 * i, 20 * i + 20),
        pts = row.map(k => new V(...K.controls[k])),
        p = center(pts)
      const weights = [0, 0, 0, 0]
      for (const k of row)
        K.controlJoints[k].forEach(
          (j, m) => (weights[j < 6 || j > 8 ? 0 : j - 5] += K.controlWeights[k][m] / 20)
        )
      const d = p.clone().sub(previous),
        normal = new V()
      for (let j = 0; j < 20; j++)
        normal.add(
          pts[j]
            .clone()
            .sub(p)
            .cross(pts[(j + 1) % 20].clone().sub(p))
        )
      normal.normalize()
      if (normal.dot(d) < 0) normal.negate()
      const segment = new V(0, d.y, -Math.hypot(d.x, d.z)),
        yaw = Math.atan2(-d.x, -d.z)
      rings.push({
        p,
        normal,
        segment,
        yaw,
        weights,
        current: new V(),
        q: new Q(),
        matrix: new M(),
        turn: new Q()
      })
      previous = p
    }
    this.controls = ids.map((id, j) => ({ id, lo: Math.min(11, Math.floor(j / 20)), hi: 11, t: 0, mix: 1 }))
    this.nodes = []
    // Locate rest nodes between adjacent material sections. The blend at the base
    // retains the original torso and pelvis weights where the tail joins the body.
    K.nodes.forEach((n, id) => {
      const w = K.nodeJoints[id].reduce((s, j, k) => s + (j >= 6 && j <= 8 ? K.nodeWeights[id][k] : 0), 0)
      if (w < 0.38) return
      const x = new V(...n)
      const distances = rings.map(r => x.clone().sub(r.p).dot(r.normal))
      let hi = distances.findIndex(v => v < 0)
      if (hi < 0) hi = 11
      const lo = Math.max(hi - 1, 0)
      const t = hi === lo ? 0 : clamp(distances[lo] / (distances[lo] - distances[hi] || 1e-9), 0, 1)
      this.nodes.push({ id, lo, hi, t, mix: smooth(clamp((w - 0.38) / 0.51, 0, 1)) })
    })
  }
  // Compose lift in the right-facing bind frame first, sweep through the
  // centre plane, then apply the individual joint edits. Both the bone drivers
  // and the material sections below use this same order of operations.
  chain(p, hip, angles) {
    this.pose = p
    this.flow = (p['tail.flow'] || 0) * 0.01
    this.tuck = ((p['tail.tuck'] || 0) * Math.PI) / 180
    const drape = (p['tail.drape'] || 0) * 0.01,
      arc = -p['tail.arc'] * 0.01
    const natural = (this.natural = [new Q()]),
      extra = (this.extra = [new Q()]),
      skin = []
    let joint = this.start.clone(),
      heading = 0
    for (let i = 0; i < 3; i++) {
      const id = 'tail' + (i + 1),
        a = new V(...this.bones[i].head),
        b = new V(...this.bones[i].tail)
      const [rise, side, roll] = this.hanging[i]
      const lift = angles(-p[id + '.up'] - rise * drape, -side * drape, roll * drape)
      const q = natural[i].clone().multiply(yawQ(heading)).multiply(lift).multiply(yawQ(-heading))
      natural.push(q)
      const d = b.clone().sub(a).applyQuaternion(q)
      const yaw = Math.atan2(-d.x, -d.z)
      const steer = angles(0, -p[id + '.side'], p[id + '.curl'])
      const turn = extra[i]
        .clone()
        .multiply(yawQ(heading * arc))
        .multiply(steer)
        .multiply(yawQ(-heading * arc))
      extra.push(turn)
      const orient = turn
        .clone()
        .multiply(yawQ((arc - 1) * yaw))
        .multiply(q)
      const delta = new M().makeRotationFromQuaternion(orient).setPosition(joint)
      delta.multiply(new M().makeTranslation(-a.x, -a.y, -a.z))
      skin.push(hip.clone().multiply(delta))
      joint.add(
        sweep(d, arc)
          .applyQuaternion(turn)
          .applyAxisAngle(X, this.tuck * smooth((i + 0.4) / 3))
      )
      heading = this.yaw[i]
    }
    return skin
  }
  update(m, arc) {
    const rings = this.rings,
      hip = m[1]
    let prev = this.start
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i]
      const d = r.current
        .copy(r.segment)
        .applyAxisAngle(Y, r.yaw)
        .applyQuaternion(blend(this.natural, r.weights))
      sweep(d, arc).applyQuaternion(blend(this.extra, r.weights))
      if (this.tuck) d.applyAxisAngle(X, this.tuck * smooth(clamp((i - 1.2) / 9.8, 0, 1)))
      // The neutral bend is signed and asymmetric. For a centred rig, author
      // azimuth and elevation independently along arc length. Still transport
      // the original cross-sections, cap, skin weights and length of each link.
      if (this.flow) {
        const p = this.pose,
          u = i / 11,
          rad = Math.PI / 180
        const S = (a, b) => smooth(clamp((u - a) / (b - a), 0, 1))
        const dl = r.segment.length(),
          ramp = 0.51 + 0.49 * S(-0.12, 0.32),
          wa = S(0.08, 0.72),
          wb = S(0.46, 1)
        const ang =
          rad *
          (-24 -
            5.5 * S(0, 0.35) +
            26 * S(0.32, 1) +
            ramp * p['tail1.up'] +
            p['tail2.up'] * wa +
            p['tail3.up'] * wb +
            p['tail.tuck'] * S(0.15, 1) -
            p['tail.drape'] * 0.215 * (1 - S(0.29, 0.9)))
        const y =
          rad *
          (0.89 * p['tail.arc'] * S(-0.03, 1.12) +
            p['tail1.side'] * ramp +
            p['tail2.side'] * wa +
            p['tail3.side'] * wb +
            0.4 * (p['tail1.curl'] * u + p['tail2.curl'] * wa + p['tail3.curl'] * wb))
        const h = dl * Math.cos(ang)
        d.lerp(new V(Math.sin(y) * h, dl * Math.sin(ang), -Math.cos(y) * h), this.flow).setLength(dl)
      }
      d.add(prev)
      prev = d
    }
    let oldT, newT, turn
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i],
        a = rings[i - 1],
        b = rings[i + 1] || r
      const t0 = dir(a?.p || this.start, b.p),
        t1 = dir(a?.current || this.start, b.current)
      turn = i ? between(newT, t1).multiply(turn).multiply(between(t0, oldT)) : between(t0, t1)
      oldT = t0
      newT = t1
      r.turn.copy(turn)
      const rm = r.matrix.makeRotationFromQuaternion(turn).setPosition(r.current)
      rm.multiply(new M().makeTranslation(-r.p.x, -r.p.y, -r.p.z)).premultiply(hip)
    }
  }
  apply(bind, out, rows) {
    const x = new V(),
      y = new V()
    for (const { id, lo, hi, t, mix } of rows) {
      const k = id * 3
      x.fromArray(bind, k).applyMatrix4(this.rings[lo].matrix)
      if (t) x.lerp(y.fromArray(bind, k).applyMatrix4(this.rings[hi].matrix), t)
      if (mix < 1) x.lerp(y.fromArray(out, k), 1 - mix)
      x.toArray(out, k)
    }
  }
}
