import { Matrix4 as M, Vector3 as V, Quaternion as Q, Euler } from '#three/three.module.js'
import { Articulation } from './body-pose.mjs'
import { TailUnit } from './tail-chain.mjs'
import { Tail } from './tail-profile.mjs'
import { Skin, height } from './skinning.mjs'
import { Links, transform as move } from './zone.mjs'
import { projectCells } from '#character/mesh/barrier.mjs'
import { six } from '#character/mesh/binding.mjs'
import { feet, defaults, clamp } from '#animation/motion.mjs'

const rad = Math.PI / 180,
  Y = new V(0, 1, 0)
const v = a => new V(...a),
  moved = (x, m) => x.clone().applyMatrix4(m)
const angles = (pitch = 0, yaw = 0, roll = 0) =>
  new Q().setFromEuler(new Euler(-pitch * rad, yaw * rad, -roll * rad, 'YXZ'))
function transform(a, q = new Q(), b = a) {
  return new M()
    .makeRotationFromQuaternion(q)
    .setPosition(b)
    .multiply(new M().makeTranslation(-a.x, -a.y, -a.z))
}
function reference(p, id) {
  const o = new V(0, 0, -0.316)
  return transform(
    o,
    angles(0, p[id + '.pinYaw']),
    o.clone().add(new V(p[id + '.pinX'], p[id + '.pinY'], p[id + '.pinZ']))
  )
}
function chain(bones, id, index) {
  const a = v(bones[index].head),
    b = v(bones[index].tail),
    c = v(bones[index + 1].tail)
  const l1 = a.distanceTo(b),
    l2 = b.distanceTo(c),
    dir = c.clone().sub(a).normalize()
  const u = b
    .clone()
    .sub(a)
    .addScaledVector(dir, -dir.dot(b.clone().sub(a)))
    .normalize()
  const sign = (id[1] === 'L' ? 1 : -1) * Math.sign(dir.clone().cross(u).x)
  return {
    id,
    index,
    a,
    b,
    c,
    l1,
    l2,
    dir,
    u,
    sign,
    sole: new V(c.x, 0, c.z),
    mid: (b.y - c.y) / (a.y - c.y)
  }
}
// 正、逆解使用同一个有向弯曲平面。接近伸直时不依赖两段向量的叉乘。
// 在本地静止基上先外展，再侧摆，再绕法线屈曲，因此可直接反解 FK 通道。
function solve(leg, parent, root, p) {
  const { a, b, c, l1, l2, dir, sign, id, sole } = leg
  const read = s => p[id + '.' + s]
  const fk = read('fk'),
    weight = (read('lock') * read('weight')) / 100
  const u = leg.u.clone().applyAxisAngle(dir, sign * read('pole') * rad)
  const normal = dir.clone().cross(u)
  const offset = new V(read('x'), read('y'), read('z'))
  const foot = sole.clone().add(offset)
  const desired = moved(foot, root).lerp(moved(foot, reference(p, id)), weight)
  const pawQ = angles(read('pitch'), read('yaw'))
  const rootYaw = p['root.yaw'] * (1 - weight) + read('pinYaw') * weight
  const q = new Q().setFromAxisAngle(Y, rootYaw * rad).multiply(pawQ)
  // Reserve room for the paw rim when the toes are tilted.
  const pad = 0.216 * Math.abs(Math.sin(read('pitch') * rad))
  desired.y = Math.max(desired.y, pad)
  const ankle = c.clone().sub(sole).applyQuaternion(q)
  let target = desired.clone().add(ankle)
  if (fk) {
    // FK defines the two rotations. Reproject the resulting end only if it leaves the workspace.
    const s = rad * read('side'),
      f = rad * read('upper'),
      b = f - rad * read('bend')
    const base = dir.clone().multiplyScalar(Math.cos(s)).addScaledVector(normal, Math.sin(s))
    target = a
      .clone()
      .addScaledVector(base, l1 * Math.cos(f) + l2 * Math.cos(b))
      .addScaledVector(u, l1 * Math.sin(f) + l2 * Math.sin(b))
      .applyMatrix4(parent)
  }
  const requested = target.clone()
  target.y = Math.max(pad + ankle.y, target.y)
  const local = moved(target, parent.clone().invert())
  // Limit folding as the elbow approaches the chin or the hock the belly.
  const deltaLocal = local.clone().sub(c)
  const maxY = 0.248 - 0.075 * Math.min(1, Math.abs(read('pitch')) / 36)
  deltaLocal.y = clamp(deltaLocal.y, -0.2, maxY)
  const xy = Math.hypot(deltaLocal.x, deltaLocal.z)
  const room = 0.292 - 0.24 * Math.max(0, deltaLocal.y)
  if (xy > room) {
    deltaLocal.x *= room / xy
    deltaLocal.z *= room / xy
  }
  local.copy(c).add(deltaLocal)
  const dest = local.sub(a)
  const len = dest.length(),
    d = clamp(len, Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(145 * rad)), l1 + l2 - 0.00008)
  const ca = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)
  const swing = Math.atan2(dest.dot(normal), dest.dot(dir))
  const bend = Math.acos(clamp((d * d - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1))
  const upper = Math.atan2(dest.dot(u), Math.hypot(dest.dot(normal), dest.dot(dir))) + Math.acos(ca)
  const along = dir.clone().multiplyScalar(Math.cos(swing)).addScaledVector(normal, Math.sin(swing))
  const ray = theta => along.clone().multiplyScalar(Math.cos(theta)).addScaledVector(u, Math.sin(theta))
  const elbow = a.clone().addScaledVector(ray(upper), l1)
  const end = elbow.clone().addScaledVector(ray(upper - bend), l2)
  const upperM = transform(a, new Q().setFromUnitVectors(b.clone().sub(a).normalize(), ray(upper)))
  const lowerM = transform(
    b,
    new Q().setFromUnitVectors(c.clone().sub(b).normalize(), ray(upper - bend)),
    elbow
  )
  const pivot = moved(a, parent),
    knee = moved(elbow, parent),
    tip = moved(end, parent)
  const center = tip.clone().sub(ankle)
  const pawM = transform(sole, q, center)
  const delta = tip.clone().sub(moved(c, parent))
  const bow = knee
    .clone()
    .sub(moved(b, parent))
    .addScaledVector(delta, leg.mid - 1)
  return {
    ...leg,
    parent,
    fk,
    weight,
    pivot,
    knee,
    tip,
    center,
    pawM,
    delta,
    bow,
    pad,
    err: tip.distanceTo(requested),
    upper: upper / rad,
    bend: bend / rad,
    side: swing / rad,
    boneA: parent.clone().multiply(upperM),
    boneB: parent.clone().multiply(lowerM)
  }
}
export class Rig {
  constructor(K, inverses, skeleton = null) {
    this.K = K
    this.skeleton = skeleton
    this.tail = new Tail(K)
    this.inverses = inverses.map(m => m.clone())
    this.bind = inverses.map(m => m.clone().invert())
    this.legs = feet.map((id, i) => chain(K.bones, id, [9, 13, 11, 15][i]))
    this.rootPoint = v(K.bones[0].head)
    this.hindSamples = [...K.regions['hind.L'], ...K.regions['hind.R']].filter(i => K.controls[i][2] < -0.6)
    this.tailSamples = K.regions.tail.map(i => 3 * i)
    this.x0 = Float64Array.from(K.nodes.flat())
    this.c0 = Float64Array.from(K.controls.flat())
    this.xPose = this.x0.slice()
    this.cPose = this.c0.slice()
    this.kernel = null
    this.tets = Uint16Array.from(K.tets.flat().map(i => 3 * i))
    this.vol0 = Float64Array.from(K.tets, ([a, b, c, d]) => six(this.x0, a * 3, b * 3, c * 3, d * 3))
    this.controlInfo = this.prepare(K.controls, K.controlJoints, K.controlWeights)
    this.nodeInfo = this.prepare(K.nodes, K.nodeJoints, K.nodeWeights)
    this.skins = {
      cage: new Skin(this.controlInfo, this.legs),
      nodes: new Skin(this.nodeInfo, this.legs),
      hocks: new Skin(this.controlInfo, this.legs, this.hindSamples)
    }
    this.matrices = K.bones.map(() => new M())
    const adj = Array.from(K.controls, () => new Set())
    for (const q of K.quads)
      for (let j = 0; j < 4; j++) {
        const a = q[j],
          b = q[(j + 1) % 4]
        adj[a].add(b)
        adj[b].add(a)
      }
    const joints = []
    for (let i = 0; i < adj.length; i++) {
      const { y, z } = this.controlInfo[i]
      const w = 0.72 * height(y, 0.019, 0.093) * (1 - height(y, 0.34, 0.65)) * height(z, -1.14, -0.91)
      if (w > 0) joints.push([3 * i, w, [...adj[i]].map(j => j * 3)])
    }
    this.jointLinks = new Links(joints)
    this.diff = this.c0.slice()
    this.work = this.c0.slice()
    this.rigid = this.c0.slice()
    this.unit = new TailUnit(this)
    this.art = new Articulation(this)
    this.pose(defaults)
  }
  prepare(points, joints, weights) {
    return points.map(([x, y, z], i) => {
      const j = joints[i],
        w = weights[i]
      const leg = (z > -0.313 ? 0 : 2) + (x < 0 ? 1 : 0),
        { index } = this.legs[leg]
      let lw = 0
      for (let k = 0; k < 4; k++) if (j[k] === index || j[k] === index + 1) lw += w[k]
      return { x, y, z, j, w, leg, lw }
    })
  }
  compute(p, packetOnly = false) {
    const val = (id, k) => p[id + '.' + k],
      rot = (id, f = 1) => angles(val(id, 'pitch') * f, val(id, 'yaw') * f, val(id, 'roll') * f)
    const tr = id => new V(val(id, 'x'), val(id, 'y'), val(id, 'z'))
    const root = transform(this.rootPoint, rot('root'), this.rootPoint.clone().add(tr('root')))
    const depth = p['body.depth'],
      squash = p['body.squash'] / 100
    const chestCenter = new V(0, 0.525, 0.005),
      hipsCenter = new V(0, 0.54, -0.665)
    const local = (id, o, scale) =>
      transform(
        o,
        rot(id),
        o
          .clone()
          .add(tr(id))
          .add(new V(0, -depth * scale + squash * 0.18, 0))
      )
    const chest = local('chest', chestCenter, 1.04),
      hips = local('hips', hipsCenter, 0.94)
    const headBase = v(this.K.bones[3].head),
      neckBase = new V(0, 0.71, -0.25)
    // Roll around a point closer to the throat when the jaw opens.
    // This avoids lengthening the front of the neck with each upward nod.
    const shift = (p['neck.balance'] || 0) * 0.00162
    headBase.z += shift
    neckBase.z += shift
    const share = p['neck.share'] / 100
    const neck = chest
      .clone()
      .multiply(
        transform(
          neckBase,
          rot('neck').multiply(rot('head', share)),
          neckBase.clone().add(new V(0, p['head.lift'] + 0.37 * squash, p['head.reach']))
        )
      )
    const head = neck.clone().multiply(transform(headBase, rot('head', share).invert().multiply(rot('head'))))
    const skin = [new M(), hips, chest, head]
    for (let i = 0; i < 2; i++) {
      const id = i ? 'earR' : 'earL',
        s = i ? -1 : 1
      const q = angles(-val(id, 'tilt'), s * val(id, 'turn'), s * val(id, 'fold'))
      skin.push(head.clone().multiply(transform(v(this.K.bones[i + 4].head), q)))
    }
    skin.push(...this.tail.chain(p, hips, angles))
    // 尝试协调总控与锁定支撑。只投影超过臂展的部分，保留控制曲线原值。
    const correction = new V()
    for (let pass = 0; pass < 5; pass++) {
      for (const { id, a, sole, c, l1, l2 } of this.legs) {
        if (!p[id + '.lock'] || p[id + '.fk'] || p[id + '.weight'] < 99 || p[id + '.y'] > 0.001) continue
        const pivot = moved(moved(a, id[0] === 'F' ? chest : hips), root).add(correction)
        const goal = sole
          .clone()
          .add(new V(p[id + '.x'], p[id + '.y'], p[id + '.z']))
          .applyMatrix4(reference(p, id))
        goal.y = Math.max(0, goal.y) + c.y
        const q = goal.sub(pivot)
        if (q.length() > l1 + l2 + 0.36) continue
        const err = q.length() - (l1 + l2 - 0.0002)
        if (err > 0) correction.addScaledVector(q, (err * 0.8) / q.length())
      }
    }
    root.setPosition(new V().setFromMatrixPosition(root).add(correction))
    const world = skin.map(m => root.clone().multiply(m))
    const states = this.legs.map(leg => solve(leg, world[leg.id[0] === 'F' ? 2 : 1], root, p))
    for (const l of states) {
      world[l.index] = l.boneA
      world[l.index + 1] = l.boneB
    }
    this.root = root
    this.correction = correction
    this.states = states
    if (packetOnly) this.handles = null
    else {
      const point = (a, i) => moved(a, world[i])
      this.handles = {
        tail: point(v(this.K.bones[8].tail), 8),
        root: point(new V(0, 0.045, -0.31), 0),
        chest: point(new V(0, 0.48, 0.22), 2),
        hips: point(new V(0, 0.54, -0.79), 1),
        spine: point(new V(p['spine.side'], 0.66 + p['spine.arch'], -0.41), 1),
        body: point(new V(0, 0.365, -0.295), 2),
        head: point(new V(0, 1.94, 0.696), 3),
        neck: moved(moved(neckBase, neck), root)
      }
      for (let j = 4; j <= 8; j++)
        this.handles[['earL', 'earR', 'tail1', 'tail2', 'tail3'][j - 4]] = point(v(this.K.bones[j].tail), j)
      for (const l of states) this.handles[l.id] = l.tip.clone()
    }
    // 每个世界矩阵由 GLB 逆绑定推回真实静止轴向，骨架本身只作目标，显示使用普通 Mesh。
    for (let i = 0; i < world.length; i++) {
      const boneWorld = world[i].clone().multiply(this.bind[i])
      if (this.skeleton) {
        const b = this.skeleton.bones[i]
        b.matrixAutoUpdate = false
        if (b.parent?.isBone) b.matrix.copy(b.parent.matrixWorld).invert().multiply(boneWorld)
        else b.matrix.copy(boneWorld)
        b.matrixWorld.copy(boneWorld)
      }
      this.matrices[i].multiplyMatrices(boneWorld, this.inverses[i])
    }
    this.skeleton?.update()
    this.p = p
  }

  // In pelvis space, estimate the rear silhouette of each hock near every
  // tail point. A quadratic lateral penalty replaces a discontinuous box test.
  // This is an anticipatory pose constraint, not a dynamic contact response.
  tailGap() {
    this.skins.hocks.apply(this, this.cPose)
    const p = this.cPose,
      e = this.matrices[1].elements,
      legs = this.hindSamples,
      tail = this.tailSamples
    let gap = 0.03
    for (let k = 0; k < tail.length; k++) {
      const a = tail[k],
        x = p[a],
        y = p[a + 1],
        z = p[a + 2]
      for (let n = 0; n < legs.length; n++) {
        const b = 3 * legs[n],
          dx = p[b] - x,
          dy = p[b + 1] - y,
          dz = p[b + 2] - z
        const away = dx * e[8] + dy * e[9] + dz * e[10]
        if (away > gap) continue
        gap = Math.min(gap, away + 4 * (dx * dx + dy * dy + dz * dz - away * away))
      }
    }
    return gap
  }
  // Hand the projection of the whole body to a kernel from volume-kernel.mjs.
  // xPose moves into its memory. The poses stay the same to the last bit, and
  // without a kernel, or with one for another body, nothing changes.
  attach(kernel) {
    if (kernel?.cells !== this.tets || kernel.points.length !== this.xPose.length) return this
    kernel.points.set(this.xPose)
    this.xPose = kernel.points
    this.kernel = kernel
    kernel.attach?.(this)
    return this
  }
  project(limit, passes, art) {
    const { kernel, xPose, tets, vol0 } = this
    return kernel
      ? kernel.project(xPose, limit, passes, art)
      : projectCells(xPose, tets, vol0, limit, passes, art)
  }
  volume(x = this.xPose) {
    let min = Infinity,
      total = 0,
      v0 = 0,
      weak = 0,
      flipped = 0
    for (let i = 0, k = 0; i < this.vol0.length; i++, k += 4) {
      const t = this.tets,
        v = six(x, t[k], t[k + 1], t[k + 2], t[k + 3]),
        ratio = v / this.vol0[i]
      if (ratio < min) {
        min = ratio
        weak = i
      }
      if (v <= 0) flipped++
      total += v
      v0 += this.vol0[i]
    }
    return { ratio: total / v0, min, flipped, weak }
  }
  // Packet consumers need the pad centres and pelvis, but no editor handles.
  pose(p, { packetOnly = false } = {}) {
    const q = { ...p }
    const supporting = feet.find(id => p[id + '.lock'] && !p[id + '.fk'] && p[id + '.weight'] > 0)
    const depth = p['body.depth']
    if (supporting) {
      // Root corrections take place in model space. Released feet may travel with the root.
      const basis = {
        x: p[supporting + '.pinX'],
        z: p[supporting + '.pinZ'],
        yaw: p[supporting + '.pinYaw'],
        pitch: 0,
        roll: 0
      }
      const dx = q['root.x'] - basis.x,
        dz = q['root.z'] - basis.z,
        yaw = ((q['root.yaw'] - basis.yaw + 900) % 360) - 180
      const budget = Math.max(
        1,
        Math.hypot(dx / 0.16, dz / 0.16, yaw / 17, q['root.pitch'] / 8, q['root.roll'] / 9)
      )
      for (const axis of ['x', 'z', 'yaw', 'pitch', 'roll']) {
        const delta = axis === 'yaw' ? yaw : q['root.' + axis] - basis[axis]
        q['root.' + axis] = basis[axis] + delta / budget
      }
      const baseY = p[supporting + '.pinY']
      q['root.y'] = clamp(p['root.y'], baseY - 0.207 + depth, baseY + 0.12 + depth)
    } else
      q['root.y'] = Math.max(
        -0.205 + depth + Math.hypot(0.014 * q['root.pitch'], 0.01 * q['root.roll']),
        p['root.y']
      )
    for (const id of ['hips', 'chest']) {
      const low =
        -0.23 +
        depth * (id === 'hips' ? 0.94 : 1.04) -
        Math.min(0, q['body.squash'] * 0.0018) -
        Math.min(0, q['root.y'])
      q[id + '.y'] = Math.max(low, p[id + '.y'])
    }
    for (const id of feet) {
      const offset = Math.hypot(q[id + '.x'], q[id + '.z'])
      if (offset > 0.245) {
        q[id + '.x'] *= 0.245 / offset
        q[id + '.z'] *= 0.245 / offset
      }
      q[id + '.pitch'] = clamp(q[id + '.pitch'], -26, 28)
    }
    q['tail1.side'] = Math.max(-26, p['tail1.side'])
    q['tail1.up'] = Math.max(
      p['tail1.up'],
      q['hips.pitch'] * 1.2 +
        q['root.pitch'] * 2.45 +
        (depth * 0.94 - q['hips.y'] - q['root.y'] - 0.115) * 118 -
        0.52 * q['tail2.up'] -
        0.18 * q['tail3.up']
    )
    // Avoid closing the root fold while also rolling the hanging tail.
    const drop = (q['tail.drape'] || 0) * 0.01
    const fold = Math.max(0, Math.abs(q['tail1.curl']) - 7) + Math.max(0, Math.abs(q['tail1.side']) - 17)
    q['tail1.up'] = Math.max(q['tail1.up'], -this.tail.hanging[0][0] * (drop - 1) + 0.5 * fold)
    if (p['tail.flow'] > 0) q['tail1.up'] += (p['tail1.up'] - q['tail1.up']) * p['tail.flow'] * 0.01
    if (p['tail.unit']) this.unit.park(q)
    const wanted = q['tail1.up']
    for (let pass = 0; pass < 6; pass++) {
      this.compute(q, packetOnly)
      this.tail.update(this.matrices, -q['tail.arc'] * 0.01)
      if (p['tail.unit']) break
      this.tail.apply(this.c0, this.cPose, this.tail.controls)
      let low = Infinity
      for (const i of this.K.regions.tail) low = Math.min(low, this.cPose[i * 3 + 1])
      const gap = this.tailGap()
      if ((low >= 0.00995 && gap >= 0.02495) || pass === 5) break
      // Correct the root angle in the pose, never clip the final vertices.
      q['tail1.up'] += clamp(Math.max((0.01 - low) * 145, (0.025 - gap) * 185), 0, 14)
    }
    this.autoTailLift = q['tail1.up'] - wanted
    this.applied = q
    // An independent tail recomputes the limit after restoring the tail keys.
    if (!p['tail.unit'])
      this.limited =
        this.states.some(l => l.err > 0.001) ||
        this.correction.length() > 0.003 ||
        Object.keys(q).some(k => Math.abs(q[k] - p[k]) > 0.0001)
    this.skins.nodes.apply(this, this.xPose)
    this.tail.apply(this.x0, this.xPose, this.tail.nodes)
    this.projections = this.project()
    this.skins.cage.apply(this, this.cPose)
    // Fair only the low-frequency displacement around a folded joint. Rest detail is retained.
    let a = this.diff,
      b = this.work
    this.rigid.set(this.c0)
    if (this.art.body) this.art.body.reference()
    else {
      move(this.root, this.rigid)
      for (let i = 0; i < a.length; i++) a[i] = b[i] = this.cPose[i] - this.rigid[i]
    }
    for (let pass = 0; pass < 4; pass++) {
      this.jointLinks.smooth(a, b)
      const tmp = a
      a = b
      b = tmp
    }
    const { ids, count } = this.jointLinks
    for (let k = 0; k < count; k++)
      for (let j = ids[k]; j <= ids[k] + 2; j++) this.cPose[j] = this.rigid[j] + a[j]
    this.tail.apply(this.c0, this.cPose, this.tail.controls)
    this.p = p
    this.active18 =
      p['action.bow'] ||
      p['action.curl'] ||
      p['touch.ear'] ||
      p['action.sacrum'] ||
      p['action.loaf'] ||
      p['head.pinna'] ||
      p['stride.hug'] ||
      p['stride.cuddle'] ||
      p['stride.offset'] ||
      p['earL.stand'] ||
      p['earR.stand'] ||
      p['action.perch'] ||
      p['action.upright'] ||
      p['FL.wind'] ||
      p['FR.wind'] ||
      p['action.sit'] ||
      feet.some(id => p[id + '.swing'] || p[id + '.hook'] || p[id + '.raise'] || p[id + '.stride']) ||
      p['FL.stance'] ||
      p['FR.stance'] ||
      p['HL.stance'] ||
      p['HR.stance'] ||
      p['head.nod'] ||
      p['head.turn'] ||
      p['head.cant'] ||
      p['earL.flop'] ||
      p['earR.flop'] ||
      p['touch.body'] > 0 ||
      p['action.belly'] ||
      p['action.lean'] ||
      p['action.long'] ||
      p['action.squash'] ||
      p['action.chin'] ||
      p['action.reach'] ||
      p['action.chest'] ||
      p['action.rump'] ||
      p['stride.front'] ||
      p['stride.rear'] ||
      p['stride.legs'] ||
      p['stride.arms'] ||
      p['stride.liftF'] ||
      p['stride.liftH'] ||
      p['travel.pitch'] ||
      p['travel.bank'] ||
      p['travel.axis'] ||
      p['travel.yaw'] ||
      p['travel.height'] ||
      p['travel.com'] ||
      p['travel.forward'] ||
      p['travel.side'] ||
      p['touch.pad']
    if (this.active18) this.art.apply(p)
    if (p['tail.unit']) this.unit.pose()
    return this
  }
  match(id, event, value) {
    const s = this.states.find(x => x.id === id),
      p = this.p
    const result = { [id + '.' + event]: value }
    // Match the last valid pose even when a locked root was beyond leg reach.
    if (event === 'lock' && !value) {
      const o = moved(this.rootPoint, this.root).sub(this.rootPoint)
      for (const axis of ['x', 'y', 'z'])
        if (Math.abs(o[axis] - p['root.' + axis]) > 1e-6) result['root.' + axis] = o[axis]
      for (const angle of ['yaw', 'pitch', 'roll'])
        if (Math.abs(this.applied['root.' + angle] - p['root.' + angle]) > 1e-6)
          result['root.' + angle] = this.applied['root.' + angle]
    }
    if (event === 'fk' && value) {
      Object.assign(result, { [id + '.upper']: s.upper, [id + '.bend']: s.bend, [id + '.side']: s.side })
    } else {
      // Convert the current sole to the next reference space without moving it.
      const lock = event === 'lock' ? value : p[id + '.lock'],
        w = lock * p[id + '.weight'] * 0.01
      if (event === 'lock' && value) {
        const o = moved(this.rootPoint, this.root).sub(this.rootPoint)
        for (const key of ['x', 'y', 'z']) result[id + '.pin' + key.toUpperCase()] = o[key]
        result[id + '.pinYaw'] = this.applied['root.yaw']
      }
      const anchor = reference({ ...p, ...result }, id)
      const e = this.root.elements,
        a = new M().copy(this.root)
      for (let j = 0; j < 16; j++) a.elements[j] = e[j] * (1 - w) + anchor.elements[j] * w
      const offset = moved(s.center, a.invert()).sub(s.sole)
      for (const axis of ['x', 'y', 'z']) result[id + '.' + axis] = offset[axis]
      const rootYaw = this.applied['root.yaw']
      const before = rootYaw * (1 - s.weight) + p[id + '.pinYaw'] * s.weight
      const after = rootYaw * (1 - w) + (result[id + '.pinYaw'] ?? p[id + '.pinYaw']) * w
      result[id + '.yaw'] = p[id + '.yaw'] + before - after
    }
    return result
  }
}
