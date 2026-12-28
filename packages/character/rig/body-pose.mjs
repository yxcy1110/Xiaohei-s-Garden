// Long-range articulation on the existing material points. The ordinary
// IK/FK, joint and tail controls remain live underneath this deformation.
import { Matrix4 as M, Vector3 as V, Quaternion as Q, Euler } from '#three/three.module.js'
import { signedVolume } from '#character/mesh/measure.mjs'
import { PinnaPair, earZones, standEars } from './ear-pose.mjs'
import { EarRest } from './ear-ground.mjs'
import { Cheeks } from './cheeks.mjs'
import { Plant, paws } from './stance.mjs'
import { clamp, fade, rad } from '#core/math.mjs'
import { Zone, Links, bake, transform } from './zone.mjs'
import { span, step, bend, legTable, pawZone, shapePaws } from './limb-arc.mjs'
import { SpineChain } from './spine-chain.mjs'
import { uprightZone, sitUpright } from './upright.mjs'
import { sweepAmount, sweepZone, sweepForeleg } from './fore-sweep.mjs'
import { trunkZones, settleHips, extendTrunk, supportBack, shapeUnderside } from './trunk.mjs'
import { chinZones, articulateNeck, roundJaw, holdSkull } from './chin.mjs'

const vec = new V()
const zones = {
  paws: paws.map((_, leg) => pawZone(leg)),
  upright: uprightZone,
  sweep: [sweepZone(1), sweepZone(-1)],
  ...trunkZones,
  ...chinZones,
  ...earZones,
  carry: {
    width: 2,
    test: () => true,
    row(q, w, k) {
      w[k] = q.carry
      w[k + 1] = q.maskHead
    }
  }
}
// What the solver, the contacts and the editor read from a point later on. All
// the other weights only exist while its zones are filled.
const shared = 'tail ear head fore sign rib belly maskHead plant pinna pinR pinWall'.split(' ')
// All zones of one set of points: the cage, the volume or a single handle.
const field = make =>
  Object.fromEntries(
    Object.entries(zones).map(([id, spec]) => [id, Array.isArray(spec) ? spec.map(make) : make(spec)])
  )

// Each fold has its own boundary. Seed it from the preceding fold, then
// write every pair of Jacobi passes back into the cage in the original order.
function relax(links, gain, pairs, cage, scratch) {
  if (!gain) return
  scratch.set(cage)
  for (let pair = 0; pair < pairs; pair++) {
    links.smooth(cage, scratch, gain)
    links.smooth(scratch, cage, gain)
  }
}

// A curled paw and a high swimming recovery both close the inside elbow.
function elbowFold(swing, hook, raise) {
  return Math.max(fade(hook, 14, 36) * fade(swing, 12, 36), fade(raise, 0.07, 0.146) * fade(swing, 10, 33))
}

export class Articulation {
  constructor(rig) {
    this.r = rig
    this.pinna = new PinnaPair()
    this.spine = new SpineChain()
    // One handle at a time. Only its position, leg and first joint vary.
    this.handleLocal = new V()
    this.handle = rig.prepare([[0, 0, 0]], [[0, 0, 0, 0]], [[1, 0, 0, 0]])[0]
    this.single = { points: [{}], x: new Float64Array(3), zones: field(spec => new Zone(spec, 1)) }
    this.cageFaces = Uint16Array.from(rig.K.quads.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]))
    this.cageVolume = signedVolume(rig.c0, this.cageFaces)
    this.legs = paws.map(() => legTable())
    this.pads = rig.legs.map(() => new V())
    this.tailCenters = rig.tail.rings.map(() => new V())
    this.pelvis = new M()
    this.angular = new V()
    this.adjust = new M()
    this.headSpace = new M()
    this.hub = new V()
    this.headLocal = new M()
    this.headInv = new M()
    this.transform = new M()
    this.rotate = new Q()
    this.root = new M()
    this.inverse = new M()
    this.mass = new Float64Array(rig.K.nodes.length)
    let sum = 0
    for (let i = 0; i < rig.K.tets.length; i++) {
      const vol = rig.vol0[i]
      for (const j of rig.K.tets[i]) this.mass[j] += vol * 0.25
      sum += vol
    }
    this.mass.forEach((v, i) => (this.mass[i] /= sum))
    this.hubT = new V()
    this.soles = rig.legs.map((l, leg) => {
      let x0 = 9,
        x1 = -9,
        z0 = 9,
        z1 = -9
      for (const q of rig.controlInfo)
        if (q.leg === leg && q.y < 0.045 && q.lw > 0.3) {
          x0 = Math.min(x0, q.x)
          x1 = Math.max(x1, q.x)
          z0 = Math.min(z0, q.z)
          z1 = Math.max(z1, q.z)
        }
      return x1 > x0
        ? {
            x: (x0 + x1) / 2,
            z: (z0 + z1) / 2,
            rx: Math.max(0.1, (x1 - x0) / 2),
            rz: Math.max(0.1, (z1 - z0) / 2)
          }
        : { x: l.sole.x, z: l.sole.z, rx: 0.16, rz: 0.2 }
    })
    this.fields = new Map(
      [rig.controlInfo, rig.nodeInfo].map(points => {
        const full = points.map(q => this.weigh(q, {}))
        points.forEach((q, i) => this.share(q, full[i]))
        return [points, field(spec => bake(spec, full))]
      })
    )
    // The four pad centres use the same virtual point weights every frame.
    // Bake them together, just like the volume and the control cage.
    const points = rig.legs.map(({ sole }) => this.weigh(this.handleAt(sole), {}))
    this.padField = {
      points,
      zones: field(spec => bake(spec, points)),
      x: new Float64Array(3 * points.length)
    }
    this.plant = new Plant(rig)
    this.cheeks = new Cheeks(this)
    this.earRest = new EarRest(this)
    const adj = rig.controlInfo.map(() => new Set())
    for (const row of rig.K.quads)
      for (let k = 0; k < 4; k++) {
        const i = row[k],
          j = row[(k + 1) % 4]
        adj[i].add(3 * j)
        adj[j].add(3 * i)
      }
    this.smooth = []
    this.collar = []
    const nape = [],
      elbows = [[], []]
    for (let i = 0; i < adj.length; i++) {
      const { x, y, z, tail } = rig.controlInfo[i]
      const w = 0.81 * fade(y, 0.01, 0.17) * (1 - fade(y, 0.75, 1.23)) * (1 - fade(tail, 0.08, 0.69))
      const collar =
        0.58 * fade(y, 0.36, 0.63) * (1 - fade(y, 0.84, 1.15)) +
        0.59 * fade(y, 0.922, 1.012) * (1 - fade(y, 1.075, 1.37)) * (1 - fade(z, -0.42, -0.255))
      // Continue onto the back of the skull. An abrupt end at the collar
      // transfers the crease one ring higher when the head turns.
      const rim = 0.51 * fade(y, 0.98, 1.16) * fade(y, 1.53, 1.22)
      const back = Math.max(collar * fade(y, 0.67, 0.835) * fade(y, 1.25, 1.06), rim) * fade(z, -0.21, -0.4)
      const elbow =
        0.68 *
        fade(y, 0.065, 0.16) *
        fade(y, 0.507, 0.383) *
        fade(z, -0.14, 0.097) *
        fade(Math.abs(x), 0.012, 0.086) *
        fade(Math.abs(x), 0.402, 0.283)
      if (!(collar || back || elbow || w)) continue
      const near = [...adj[i]]
      if (collar) this.collar.push([3 * i, collar, near])
      if (back) nape.push([3 * i, back, near])
      if (elbow) elbows[x > 0 ? 0 : 1].push([3 * i, elbow, near])
      if (w) this.smooth.push([3 * i, w, near])
    }
    this.skinLinks = new Links(this.smooth)
    this.neckLinks = new Links(this.collar)
    this.napeLinks = new Links(nape)
    this.elbowLinks = elbows.map(rows => new Links(rows))
  }
  share(q, full) {
    for (const k of shared) q[k] = full[k]
    // Cheeks fills the contact weights only inside its support region.
    q.cheek = 0
    q.palm = 0
    return q
  }
  prepare(q) {
    return this.share(q, this.weigh(q, {}))
  }
  // All rest weights of a point, written to q.
  weigh({ x, y, z, j, w, leg }, q) {
    q.x = x
    q.y = y
    q.z = z
    q.leg = leg
    const f = leg < 2
    const sign = x < 0 ? -1 : 1
    let tail = 0
    for (let k = 0; k < 4; k++) if (j[k] >= 6 && j[k] <= 8) tail += w[k]
    q.tail = tail
    q.ear = 0
    for (let k = 0; k < 4; k++) if (j[k] === 4 || j[k] === 5) q.ear += w[k]
    q.ear = fade(q.ear, 0.13, 0.96) * fade(y, 1.72, 2.28)
    q.head = fade(y, 0.245, 1.31) * (1 - fade(tail, 0.0, 0.53))
    q.torso18 = (1 - q.head) * (1 - fade(y, 0.7, 1.2))
    q.fore = fade(z, -0.63, 0.075)
    q.sign = sign
    // Bound the rotational falloff to the throat. The chin, cheek and
    // occipital rim keep their own section of the neutral head.
    q.cranium = fade(y + 0.19 * Math.max(0, z) + 0.08 * Math.abs(x), 0.55, 1.04) * (1 - fade(tail, 0.03, 0.5))
    q.jaw =
      q.cranium *
      (1 - fade(y, 1.18, 1.44)) *
      fade(y + 0.315 * Math.max(0, z - 0.245) + 0.135 * Math.abs(x), 0.79, 1.09) *
      (0.09 + 0.91 * fade(z, -0.316, 0.5))
    q.radius = Math.hypot(q.x, (q.y - 1.595) / 0.853, q.z / 0.904)
    q.bowl =
      fade(y + 0.06 * z + 0.07 * Math.abs(x), 0.74, 1.034) *
      (1 - fade(y, 1.21, 1.52)) *
      (1 - fade(tail, 0.02, 0.12))
    q.rim = fade(y, 0.0, 0.285) * (1 - fade(y, 1.55, 2.05)) * (1 - fade(tail, 0.02, 0.21))
    q.shell =
      fade(y + 0.116 * Math.max(0, z - 0.197) + 0.035 * Math.abs(x), 0.764, 1.059) *
      (1 - fade(y, 1.36, 1.795)) *
      (1 - fade(tail, 0.02, 0.14))
    q.frontJaw =
      fade(y + 0.258 * Math.max(0, z - 0.18) + 0.065 * Math.abs(x), 0.641, 0.924) *
      fade(z, -0.298, 0.315) *
      (1 - fade(y, 1.12, 1.39))
    const rear = 1 - fade(z, -0.7, -0.075),
      upper = fade(y, 0.209, 0.824)
    const support = fade(y, 0.155, 0.45) * (1 - fade(y, 0.88, 1.27))
    q.lumbar =
      (upper - 0.13) *
      (0.78 + 0.22 * (1 - fade(Math.abs(x), 0.18, 0.53))) *
      (1 - fade(y, 0.885, 1.29)) *
      rear *
      (0.99 - 0.3 * fade(z, -0.5, -0.06))
    q.lumbar += (0.767 - q.lumbar) * fade(tail, 0.16, 0.91)
    q.pelvic = rear * support * (1 - fade(tail, 0.1, 0.64))
    q.rib =
      fade(z, -0.77, -0.27) *
      (1 - fade(z, 0.21, 0.42)) *
      fade(y, 0.16, 0.256) *
      (1 - fade(y, 0.32, 0.588)) *
      (1 - fade(Math.abs(x), 0.32, 0.54))
    q.belly =
      (1 - fade(Math.abs(z + 0.335), 0.12, 0.608)) *
      (1 - fade(y, 0.317, 0.646)) *
      (1 - fade(Math.abs(x), 0.32, 0.57)) *
      fade(y, 0.031, 0.202)
    q.carry = fade(y, 0.72, 1.16) * (1 - fade(tail, 0, 0.53))
    q.maskHead = fade(y + 0.15 * Math.max(0, z - 0.08), 0.64, 1.07) * (1 - fade(tail, 0.02, 0.21))
    q.maskCore =
      (0.13 + 0.87 * fade(z, -0.445, 0.113)) *
      fade(y + 0.15 * Math.max(0, z - 0.03) - 0.405 * Math.max(0, -0.08 - z), 0.875, 1.42) *
      (1 - fade(tail, 0.02, 0.21)) *
      (1 - fade(q.ear, 0.01, 0.14)) *
      (1 - fade(y, 1.83, 2.27))
    q.keepSeat =
      (1 - fade(z, -0.72, -0.3)) *
      fade(y, 0.18, 0.42) *
      (1 - fade(y, 0.95, 1.25)) *
      (1 - fade(tail, 0.1, 0.6))
    const sole = this.soles[leg],
      rr = ((x - sole.x) / sole.rx) ** 2 + ((z - sole.z) / sole.rz) ** 2
    q.dome = (1 - fade(y, 0, 0.16)) * Math.max(0, 1 - rr)
    q.seat = (1 - fade(z, -0.926, 0.027)) * (1 - fade(y, 0.58, 1.27))
    q.thigh =
      fade(y, 0.0, 0.18) *
      (1 - fade(y, 0.3, 0.62)) *
      fade(Math.abs(x), 0.05, 0.376) *
      (1 - fade(tail, 0.02, 0.36))
    q.croup = fade(y, 0.15, 0.54) * (1 - fade(y, 0.67, 1.15)) * (1 - fade(tail, 0.05, 0.89))
    q.dist = (span - y) / step
    const area = fade(y, 0.08, 0.36)
    q.pad =
      fade(Math.abs(x), -0.014, 0.106 + 0.139 * area) *
      fade((f ? 1 : -1) * (z + 0.317), 0, 0.134 + 0.081 * area) *
      (1 - fade(tail, 0.02, 0.27))
    q.plant =
      (1 - fade(y, 0.165, 0.544)) *
      fade(Math.abs(x), 0.011, 0.121) *
      fade((f ? 1 : -1) * (z + 0.317), 0.013, 0.142) *
      (1 - fade(tail, 0.01, 0.28))
    return this.pinna.prepare(q)
  }
  settings(p) {
    this.pinna.setup(p)
    this.spine.update(p)
    const v = k => p['action.' + k],
      f = k => p['stride.' + k],
      w = k => p['travel.' + k]
    this.sit = v('sit') * 0.01
    this.bow = (v('bow') || 0) * 0.01
    this.curl = (v('curl') || 0) * 0.01
    this.loaf = (v('loaf') || 0) * 0.01
    this.sacrum = (v('sacrum') || 0) * 0.00615
    this.nest = (v('nest') || 0) * 0.01
    this.perch = (v('perch') || 0) * 0.01
    this.upright = (v('upright') || 0) * 0.01
    this.leftSweep = sweepAmount(p['FL.wind'], p['FL.stance'])
    this.rightSweep = sweepAmount(p['FR.wind'], p['FR.stance'])
    for (let i = 0; i < 4; i++) bend(this.legs[i], p, i)
    this.hug = f('hug') * 0.0058
    this.offset = f('offset') * 0.004
    this.cuddle = f('cuddle') * 0.00405
    this.pawRound = f('pads') * 0.01
    this.balance = f('balance') * 0.01
    this.saddle = v('saddle') * 0.01 * fade(f('rear'), 21, 77)
    this.domeF = v('contour') * 0.01 * fade(f('front'), 23, 83)
    this.domeH = v('contour') * 0.01 * fade(f('rear'), 26, 81)
    this.lean = v('lean') * 0.01
    this.headDy = v('chin')
    this.headDz = v('reach')
    this.belly = v('belly') * 0.00135
    this.arch = v('haunch') * (0.00305 + 0.00052 * fade(f('rear'), 72, 93)) * fade(f('rear'), 18, 89)
    this.ribs = v('rib') * 0.00176 * fade(f('front'), 23, 86)
    this.chest = v('chest')
    this.rump = v('rump')
    this.stretch = v('long') * 0.01
    this.flow = p['tail.unit'] ? 1 : p['tail.flow'] * 0.01
    this.scale = 1 + v('squash') * 0.01
    this.comp = 1 / Math.sqrt(this.scale)
    const axis = w('axis') || 0
    this.rotate.setFromEuler(new Euler(-rad * (w('pitch') + axis), rad * w('yaw'), -rad * w('bank'), 'YXZ'))
    // Roll about the actual head-to-pelvis line. A flat bank around local Z
    // would swing the whole head under the spine halfway through the turn.
    if (axis) this.rotate.multiply(new Q().setFromEuler(new Euler(rad * axis, 0, 0)))
    this.transform.makeRotationFromQuaternion(this.rotate)
    this.distance = w('forward')
    this.drift = w('side')
    this.height = w('height')
    this.pad = p['touch.pad']
    this.root.copy(this.r.root)
    this.inverse.copy(this.root).invert()
    this.stand = [p['earL.stand'], p['earR.stand']]
    this.flop = [p['earL.flop'] * 0.01, p['earR.flop'] * 0.01]
    this.headLocal.multiplyMatrices(this.inverse, this.r.matrices[3])
    this.headInv.copy(this.headLocal).invert()
    this.nod = !!(p['head.nod'] || p['head.turn'] || p['head.cant'])
    {
      const tilt = new M().makeRotationX(this.lean * rad * 26)
      const rest = this.hub.set(0, 1.595, 0).applyMatrix4(this.headLocal)
      rest.y += this.chest
      rest.y -= 0.51
      rest.z += 0.115
      rest.applyMatrix4(tilt)
      rest.y += 0.51 + this.headDy - 0.118 * this.lean
      rest.z += -0.115 + this.headDz + 0.123 * this.lean
      this.headSpace.multiplyMatrices(tilt, this.headLocal).setPosition(0, 0, 0)
      const motion = new M().makeRotationFromEuler(
        new Euler(-p['head.nod'] * rad, p['head.turn'] * rad, -p['head.cant'] * rad, 'YXZ')
      )
      this.adjust.multiplyMatrices(this.headSpace, motion).multiply(tilt.copy(this.headSpace).invert())
      const rot = new Q().setFromRotationMatrix(this.adjust)
      this.rigidHead = this.adjust.clone().multiply(this.headSpace).setPosition(rest)
      this.throat = this.throat || new V()
      this.throat
        .set(0, 0.54 + this.chest, -0.065)
        .sub(rest)
        .normalize()
      this.jawStrength = p['head.round'] * 0.01
      this.roundness =
        p['head.volume'] *
        0.01 *
        fade(
          Math.abs(this.lean) +
            Math.abs(this.headDy) +
            (Math.abs(p['head.nod']) +
              Math.abs(p['head.turn']) +
              Math.abs(p['head.yaw']) +
              Math.abs(p['head.pitch'])) *
              0.018,
          0.02,
          0.48
        )
      this.exposed = fade(this.rigidHead.elements[9], -0.355, 0.16)
      this.hubT.copy(this.hub).applyMatrix4(this.root)
      this.hubT.y -= 0.57
      this.hubT.z += 0.316
      this.hubT.applyMatrix4(this.transform)
      this.module = p['head.module'] * 0.01
      this.isolate = p['head.volume'] * 0.0046
      this.angular
        .set(rot.x, rot.y, rot.z)
        .normalize()
        .multiplyScalar((2 * Math.acos(clamp(rot.w, -1, 1))) / 7)
    }
  }
  // The pose of a single point with the weights of q, for handles.
  point(q, x, y, z) {
    const { points, zones, x: at } = this.single
    this.weigh(q, points[0])
    for (const id in zones)
      if (Array.isArray(zones[id])) for (const zone of zones[id]) zone.only(points[0])
      else zones[id].only(points[0])
    at[0] = x
    at[1] = y
    at[2] = z
    this.shape(points, zones, at)
    return vec.fromArray(at)
  }
  // Every field in turn, each over its own points. The points don't depend on
  // each other, so this rounds like taking one point through all the fields.
  shape(points, zones, x) {
    const body = zones.carry.body
    if (body?.target === x) body.local(this.inverse)
    else transform(this.inverse, x)
    standEars(this, points, x)
    for (let leg = 0; leg < 4; leg++) shapePaws(this, leg, zones.paws[leg], x)
    settleHips(this, zones, x)
    extendTrunk(this, zones, x)
    articulateNeck(this, zones, x)
    roundJaw(this, zones, x)
    supportBack(this, zones, x)
    shapeUnderside(this, zones, x)
    if (this.module && !zones.mask.correct?.(this, x)) holdSkull(this, zones.mask, x)
    this.pinna.shape(zones, this.rigidHead, x)
    if (this.leftSweep) sweepForeleg(this.leftSweep, 1, zones.sweep[0], x)
    if (this.rightSweep) sweepForeleg(this.rightSweep, -1, zones.sweep[1], x)
    if (this.upright) sitUpright(this.upright, zones.upright, x)
    if (body?.target === x) return body.travel(this)
    transform(this.root, x, 1 / this.root.elements[15])
    return this.travel(zones.carry, x)
  }
  // Turn and scale the whole body. Returns the lowest height.
  travel({ rest: w }, x) {
    const e = this.transform.elements,
      { comp, scale, isolate, hubT: o } = this,
      follow = (1 - isolate) * this.module
    let low = 1000
    for (let i = 0, k = 0; i < x.length; i += 3, k += 2) {
      const a = x[i],
        b = x[i + 1] - 0.57,
        c = x[i + 2] + 0.316
      const X = e[0] * a + e[4] * b + e[8] * c,
        Y = e[1] * a + e[5] * b + e[9] * c,
        Z = e[2] * a + e[6] * b + e[10] * c
      const keep = isolate * w[k] + follow * w[k + 1],
        kx = keep * (1 - comp),
        ky = keep * (1 - scale)
      x[i] = X * comp + kx * (X - o.x)
      const y = (x[i + 1] = Y * scale + 0.57 + ky * (Y - o.y))
      x[i + 2] = Z * comp - 0.316 + kx * (Z - o.z)
      if (y < low) low = y
    }
    return low
  }
  // Pose one of the two sets of points of the rig in place.
  warp(items, data) {
    return this.shape(items, this.fields.get(items), data)
  }
  fair(measure = true) {
    // Smooth displacement across the elbow, wrist and throat transition.
    // Rigid rotations are included in the baseline so their scale is unchanged.
    const r = this.r,
      c = r.cPose
    let a = r.diff,
      b = r.work
    if (this.body) this.body.baseline()
    else {
      const e = this.transform.elements,
        w = 1 / e[15],
        rigid = r.rigid
      for (let i = 0; i < c.length; i += 3) {
        const x = rigid[i],
          y = rigid[i + 1] - 0.57,
          z = rigid[i + 2] + 0.316
        a[i] = b[i] = c[i] - (e[0] * x + e[4] * y + e[8] * z + e[12]) * w
        a[i + 1] = b[i + 1] = c[i + 1] - ((e[1] * x + e[5] * y + e[9] * z + e[13]) * w + 0.57)
        a[i + 2] = b[i + 2] = c[i + 2] - ((e[2] * x + e[6] * y + e[10] * z + e[14]) * w - 0.316)
      }
      for (let i = 0; i < c.length; i++) c[i] -= a[i]
    }
    for (let k = 0; k < 5; k++) {
      this.skinLinks.smooth(a, b)
      const temp = a
      a = b
      b = temp
    }
    for (let i = 0; i < c.length; i++) c[i] += a[i]
    // Spread the compression of the neck over several rings before XPBD.
    // This operates on full rotations too, so the inner side of a flexed
    // throat cannot reverse its surface when a finger pushes the other cheek.
    const mix = Math.max(this.perch, fade(Math.abs(this.lean) + 2 * Math.abs(this.headDy), 0.17, 0.94))
    // Tucking the chin while turning, or lifting the gaze over lowered
    // shoulders, presses the nape into the withers. Extension opens it up.
    const p = r.p
    const twist = this.spine.tuck * (0.38 + 0.62 * fade(Math.abs(p['head.turn']), 0, 38))
    const lift =
      fade(-this.headDy, 0.01, 0.095) *
      fade(p['head.nod'], 3, 16) *
      (1 - 0.7 * fade(this.stretch, 0.085, 0.212))
    const left = elbowFold(p['FL.swing'], p['FL.hook'], p['FL.raise'])
    const right = elbowFold(p['FR.swing'], p['FR.hook'], p['FR.raise'])
    relax(this.elbowLinks[0], left, 4, c, a)
    relax(this.elbowLinks[1], right, 4, c, a)
    relax(this.neckLinks, mix, 2, c, a)
    relax(this.napeLinks, Math.max(twist, lift), 5, c, a)
    // Ear contact and a detached tail require a later measurement.
    if (!measure) return 1e6
    let low = 1e6
    for (let i = 1; i < c.length; i += 3) low = Math.min(low, c[i])
    return low
  }
  ground(data, free = 0) {
    for (let j = 0; j < data.length; j += 3) {
      const dy = data[j + 1] - this.low
      data[j + 1] = this.floor(dy) + free + (dy < 0 ? Math.max(-free * 0.65, dy) : 0)
    }
  }
  floor(t) {
    const p = this.pad
    if (p < 0.000001) return Math.max(0, t)
    if (t >= p * 2) return t - p
    return t <= 0 ? 0 : (t * t) / (4 * p)
  }
  apply(p) {
    this.settings(p)
    const r = this.r
    this.low = this.warp(r.controlInfo, r.cPose)
    this.nodeLow = this.warp(r.nodeInfo, r.xPose)
    const independent = p['tail.unit'] ? r.unit.detached : null
    const measureLater = independent || p['touch.ear']
    this.low = this.fair(!measureLater)
    this.low = this.cheeks.solve(p)
    this.earRest.solve(p)
    if (measureLater) {
      this.low = 1e6
      for (let i = 0; i < r.cPose.length / 3; i++)
        if (!independent?.mask[i]) this.low = Math.min(this.low, r.cPose[3 * i + 1])
    }
    // In a suspended bound the lowest point changes from hind to forepaw.
    // Ease the reference back toward the rest plane in flight so that switch
    // cannot yank the trunk down. Keep exact ground contact at either end.
    if (this.height > 0 && this.stretch > 0.07) {
      const flight = fade(this.height, 0, 0.17) * fade(this.stretch, 0.07, 0.14)
      this.height += flight * 0.033 * Math.tanh(23 * this.low)
    }
    const free = Math.min(0.17, this.height + Math.max(0, p['travel.com'] - 2.02))
    this.ground(r.xPose, free)
    this.ground(r.cPose)
    r.projections += r.project(0.39, 24, true)
    if (free) for (let k = 1; k < r.xPose.length; k += 3) r.xPose[k] -= free
    // A single small isotropic correction keeps the relaxed target close to
    // its neutral volume. Keep the floor fixed, including when rolling over.
    // The two rest volumes are different. Integrate both closed boundaries,
    // otherwise a well-conditioned projected tet goal can still leave an
    // inflated or deflated render cage after the shoulders expand.
    const ratio = r.kernel ? r.kernel.ratio(free !== 0) : r.volume().ratio
    const s0 = clamp(1 / Math.cbrt(ratio), 0.91, 1.09)
    let factor = Math.cbrt(this.cageVolume / signedVolume(r.cPose, this.cageFaces))
    const seatedWeight = Math.max(this.perch, this.upright)
    if (independent && seatedWeight) {
      // The folded, inactive tail carrier is replaced by its own swept surface.
      // Use the capped trunk alone to measure seated volume.
      const shell = independent.cage
      this.trunkVolume ??= signedVolume(r.c0, shell)
      const seated = Math.cbrt(this.trunkVolume / signedVolume(r.cPose, shell))
      factor += seatedWeight * (seated - factor)
    }
    const gain = (this.gain = clamp(factor, s0 - 0.034, s0 + 0.034))
    for (let i = 0; i < r.cPose.length; i++) r.cPose[i] *= gain
    for (let i = 0; i < r.xPose.length; i++) r.xPose[i] *= s0
    // Once a projection has settled, no cell is below its limit, or below that
    // scaled by s0 where no paw stands. The smallest cell then needs no look.
    // From 0.316 to 0.32 is far more than the tolerance and all rounding.
    const least = this.plant.apply(p, this) ? 0.372 : 0.39 * s0 ** 3,
      sound = r.kernel?.settled && least > 0.32
    // Rare nearly coplanar cells at a tucked wrist can take extra passes
    // after their support plane has moved. Leave the rest of the pose alone.
    if (!sound && r.volume().min < 0.316) r.projections += r.project(0.357, 40, true)
    this.com = new V()
    const mass = independent?.mass || this.mass
    for (let i = 0; i < mass.length; i++) this.com.addScaledVector(vec.fromArray(r.xPose, 3 * i), mass[i])
    if (p['travel.com'] > 0) this.height += Math.max(0, p['travel.com'] - this.com.y)
    this.pelvis.multiplyMatrices(this.transform, r.matrices[1])
    for (const a of [r.cPose, r.xPose])
      for (let i = 0; i < a.length; i += 3) {
        a[i] += this.drift
        a[i + 1] += this.height
        a[i + 2] += this.distance
      }
    const { points, zones, x } = this.padField
    for (let i = 0; i < points.length; i++) r.states[i].center.toArray(x, 3 * i)
    this.shape(points, zones, x)
    for (let i = 0; i < points.length; i++) this.place(this.pads[i], vec.fromArray(x, 3 * i), points[i])
    // TailUnit.pose replaces all twelve centres for an independent tail.
    if (!r.handles && independent) return
    for (let j = 0; j < 12; j++) {
      const c = this.tailCenters[j].set(0, 0, 0),
        ids = r.K.regions.tail
      for (let k = 0; k < 20; k++) c.add(vec.fromArray(r.cPose, 3 * ids[j * 20 + k]))
      c.multiplyScalar(0.05)
    }
    if (!r.handles) return
    for (const id in r.handles) {
      const foot = r.states.find(l => l.id === id)
      if (id.startsWith('tail'))
        r.handles[id].copy(this.tailCenters[{ tail1: 3, tail2: 7, tail3: 11, tail: 11 }[id]])
      else if (id === 'earL' || id === 'earR') {
        // Use one spot on the stitched rim in all poses, even when the ear
        // has curled past the end of its original bone.
        const ids = r.K.regions[id === 'earL' ? 'ear.L' : 'ear.R']
        const v = r.handles[id].set(0, 0, 0)
        for (let k = 132; k <= 135; k++) v.add(vec.fromArray(r.cPose, 3 * ids[k]))
        v.multiplyScalar(0.25)
      } else this.map(r.handles[id], foot?.c)
    }
  }
  handleAt(source) {
    const q = this.handle
    q.x = source.x
    q.y = source.y
    q.z = source.z
    q.leg = (q.z > -0.313 ? 0 : 2) + (q.x < 0 ? 1 : 0)
    q.j[0] = q.z < -1 ? 6 : 0
    return q
  }
  map(v, rest = null) {
    const q = this.handleAt(rest || this.handleLocal.copy(v).applyMatrix4(this.inverse))
    this.point(q, v.x, v.y, v.z)
    return this.place(v, vec, this.single.points[0])
  }
  place(v, vec, q) {
    const gain = this.gain
    return v
      .set(
        vec.x * gain + this.drift,
        this.floor(vec.y - this.low) * gain + this.height,
        vec.z * gain + this.distance
      )
      .addScaledVector(this.plant.move[q.leg], q.plant)
  }
}
