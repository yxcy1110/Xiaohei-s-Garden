import { DT, HZ } from '#core/time.mjs'
// Stand-alone kinematic appendage. A socket is read from 20 existing pelvis
// points. The author edits angles. The entire chain, including the cap, uses
// original lengths and a single explicitly keyable radius profile. No new point or duplicate
// skin is introduced. All coupling is from the rump to the tail.
import { Vector3 as V, Quaternion as Q } from '#three/three.module.js'
import { clamp, smooth } from '#animation/motion.mjs'
import { six } from '#character/mesh/binding.mjs'
import { projectCells } from '#character/mesh/barrier.mjs'
const rad = Math.PI / 180,
  up = new V(0, 1, 0),
  back = new V(0, 0, -1)
const S = (x, a = 0, b = 1) => smooth(clamp((x - a) / (b - a), 0, 1))
const v = () => new V(),
  q = () => new Q()
function mean(c, ids, x) {
  x.set(0, 0, 0)
  for (const i of ids) {
    x.x += c[3 * i]
    x.y += c[3 * i + 1]
    x.z += c[3 * i + 2]
  }
  return x.multiplyScalar(1 / ids.length)
}
const a = v(),
  b = v(),
  z = v(),
  d = v(),
  tangent = v(),
  q0 = q()
function rimNormal(c, rim, center, out) {
  out.set(0, 0, 0)
  a.fromArray(c, 3 * rim.at(-1)).sub(center)
  for (const i of rim) {
    b.fromArray(c, 3 * i).sub(center)
    out.add(z.crossVectors(a, b))
    a.copy(b)
  }
  return out.normalize()
}
// Retain the numbering of every node for debug and reimport. The solver sees
// only a closed trunk. Oriented half faces not cancelled by a neighbour form
// the new pressure boundary, including a cap across the socket.
function detach(rig) {
  const { K } = rig,
    nodes = new Uint8Array(K.nodes.length),
    mask = new Uint8Array(K.controls.length)
  for (const { id } of rig.tail.nodes) nodes[id] = 1
  for (const id of K.regions.tail) mask[id] = 1
  const edge = Uint8Array.from(K.edges, ([a, b]) => nodes[a] | nodes[b])
  const tet = Uint8Array.from(K.tets, t => t.some(j => nodes[j]))
  const mass = new Float64Array(nodes.length),
    faces = new Map(),
    proxy = [],
    vol = []
  let total = 0
  const face = (a, b, c) => {
    const [i, j, k] = [a, b, c].sort((x, y) => x - y),
      tag = i * 1048576 + j * 1024 + k
    if (!faces.delete(tag)) faces.set(tag, [3 * a, 3 * b, 3 * c])
  }
  for (let l = 0; l < K.tets.length; l++) {
    const t = K.tets[l],
      v = rig.vol0[l]
    if (tet[l]) {
      for (const j of t) proxy.push(3 * j)
      vol.push(v)
      continue
    }
    total += v
    for (const j of t) mass[j] += v / 4
    const [a, b, c, d] = t
    face(a, c, b)
    face(a, b, d)
    face(b, c, d)
    face(c, a, d)
  }
  for (let i = 0; i < mass.length; i++) {
    mass[i] /= total
    if (!nodes[i] && mass[i] === 0) throw Error('躯干自由点悬空 ' + i)
  }
  const inv = Float32Array.from(mass, x => (x ? 1 / (x * (nodes.length - rig.tail.nodes.length)) : 0))
  const cage = []
  // Close the body side of the original socket using the oriented boundary.
  // The cap contributes only to the integral, never to the surface mesh.
  for (const face of K.quads) {
    const [a, b, c, d] = face
    if (!face.some(i => mask[i])) cage.push(a, b, c, a, c, d)
    else
      for (let j = 0; j < 4; j++) {
        const i = face[j],
          k = face[(j + 1) % 4]
        if (!mask[i] && !mask[k] && i !== 2806 && k !== 2806) cage.push(i, k, 2806)
      }
  }
  const render = new Uint8Array(K.renderOffsets.length - 1)
  for (let i = 0; i < render.length; i++)
    for (let j = K.renderOffsets[i]; j < K.renderOffsets[i + 1]; j++) render[i] |= mask[K.renderColumns[j]]
  return {
    nodes,
    mask,
    render,
    edge,
    tet,
    cage: Uint16Array.from(cage),
    mass,
    inv,
    total,
    tri: Uint16Array.from([...faces.values()].flat()),
    proxy: Uint16Array.from(proxy),
    vol: Float64Array.from(vol)
  }
}
export class TailUnit {
  constructor(rig) {
    this.rig = rig
    const K = rig.K,
      ids = K.regions.tail
    this.detached = detach(rig)
    const socket = (this.rim = ids.slice(0, 20).map(i =>
      K.quads
        .filter(f => f.includes(i))
        .flatMap(f => [f[(f.indexOf(i) + 1) % 4], f[(f.indexOf(i) + 3) % 4]])
        .find(k => !this.detached.mask[k])
    ))
    if (new Set(socket).size !== 20 || socket.some(i => !Number.isInteger(i))) throw Error('未知尾根接缝')
    this.legs = Uint16Array.from([...K.regions['hind.L'], ...K.regions['hind.R']], i => 3 * i)
    this.base = v()
    this.n = v()
    this.hip = q()
    this.upper = v()
    this.out = v()
    let old = mean(rig.c0, socket, v()),
      arc = 0,
      lastN = back
    this.links = rig.tail.rings.map(({ p, normal }, i) => {
      const length = old.distanceTo(p),
        offset = arc + length * 0.5
      old = p
      arc += length
      const backTurn = q().setFromUnitVectors(normal, lastN)
      lastN = normal
      return {
        i,
        length,
        offset,
        backTurn,
        old: p,
        turn: q(),
        p: v(),
        dir: v(),
        axis: v(),
        target: v(),
        radius: [0.176, 0.166, 0.163, 0.166, 0.17, 0.17, 0.174, 0.174, 0.171, 0.167, 0.135, 0.102][i]
      }
    })
    this.length = arc
    for (const l of this.links) {
      const s = (l.s = l.offset / arc)
      // Interpolate the three keyed lags along the actual arc. The shorter
      // rings at the cap shouldn't make the tip disproportionately floppy.
      l.middle = S(s, 0.12, 0.5)
      l.tip = S(s, 0.5, 0.9)
      l.flex = S(s, 0.035, 0.98)
      l.drag = 0.2 + 0.81 * S(s, -0.125, 0.86)
      l.relative = ids.slice(l.i * 20, l.i === 11 ? 256 : l.i * 20 + 20).map(id => ({
        id,
        local: v()
          .fromArray(rig.c0, id * 3)
          .sub(l.old)
      }))
    }
    this.nodes = rig.tail.nodes.map(({ id, lo, hi, t }) => {
      const point = new V(...K.nodes[id])
      return {
        id,
        lo,
        hi,
        t,
        x: point.clone().sub(this.links[lo].old),
        y: point.clone().sub(this.links[hi].old)
      }
    })
  }
  // A deterministic carrier for the temporary body calculation. Tail keys
  // cannot change the spine, foot anchors, normalisation gain, flight or COM.
  park(p) {
    for (let j = 1; j <= 3; j++) for (const k of ['up', 'side', 'curl']) p['tail' + j + '.' + k] = 0
    p['tail.flow'] = 100
    p['tail1.up'] = 39
    p['tail2.up'] = -6
    p['tail3.up'] = -8
    p['tail.arc'] = p['tail.drape'] = p['tail.tuck'] = 0
  }
  orient(c, m) {
    const { base, hip, n, out, upper } = this
    mean(c, this.rim, base)
    hip.setFromRotationMatrix(m).normalize()
    out.copy(back).applyQuaternion(hip)
    upper.copy(up).applyQuaternion(hip)
    rimNormal(c, this.rim, base, n)
    if (n.dot(out) < 0) n.negate()
  }
  aim(p, motion) {
    const { links, n, hip } = this
    // The deepest ordinary crouch reaches 49. Start the side sweep above
    // that, and ease into the final shape before the hips settle at 92.
    const hanging = p['tail.drape'] * 0.01,
      seated = hanging * S(Math.max(p['action.sit'], p['action.upright'] || 0), 50, 90)
    for (const l of links) {
      const s = l.s,
        A = S(s, 0.02, 0.74),
        B = S(s, 0.43, 1)
      // Taper immediately out of the socket. Retain a soft flare at the
      // base, then a plump tip. Sleeve and cap use one transported scale.
      l.scale =
        1 + ((p['tail.width'] ?? 100) * 0.01 - 1) * (0.53 + 0.62 * S(s, 0, 0.225) - 0.19 * S(s, 0.26, 0.78))
      // Stylised stretch on a raised tail, independently keyed. Preserve
      // approximate cross-section area times arc length. Ease away from the
      // fixed seam and rounded end so neither develops a collar.
      l.stretch = 1 + (p['tail.extend'] || 0) * 0.01 * S(s, 0.012, 0.236) * (1 - 0.62 * S(s, 0.74, 1))
      l.scale /= Math.sqrt(l.stretch)
      const fraction = 0.82 + 0.18 * S(s, 0.04, 0.35)
      const rest = -57 - 5 * S(s, 0, 0.33) + 62 * S(s, 0.413, 0.896)
      const raised = -24 - 2 * S(s, 0, 0.35) + 22 * S(s, 0.35, 0.95)
      const root = (p['tail.root'] || 0) * (1 - S(s, 0.055, 0.705))
      let drop = (rest - raised) * hanging,
        sweep = 0.88 * p['tail.arc'] * S(s, -0.07, 1.08)
      if (seated) {
        // With the haunches down, let the hanging tail clear the nearer
        // hock, sweep out beside it, then turn back a little at the tip.
        const low = -40 - 16 * S(s, 0.05, 0.41) + 51 * S(s, 0.47, 0.92)
        const side = 0.45 + 0.7 * S(s, 0.05, 0.66) - 0.55 * S(s, 0.65, 1)
        drop += seated * (low - rest)
        sweep += seated * (side * p['tail.arc'] - sweep)
      }
      const elevation =
        root +
        raised +
        drop +
        p['tail1.up'] * fraction +
        p['tail2.up'] * A +
        p['tail3.up'] * B +
        p['tail.tuck'] * S(s, 0.12, 0.97)
      const azimuth =
        sweep +
        p['tail1.side'] * fraction +
        p['tail2.side'] * A +
        p['tail3.side'] * B +
        0.4 * (p['tail1.curl'] * s + p['tail2.curl'] * A + p['tail3.curl'] * B)
      const theta = rad * elevation,
        phi = rad * azimuth,
        h = Math.cos(theta)
      const v = l.target.set(h * Math.sin(phi), Math.sin(theta), -h * Math.cos(phi)).applyQuaternion(hip)
      if (motion) {
        const j = 3 * l.i,
          g = motion.delta
        v.set(v.x + g[j], v.y + g[j + 1], v.z + g[j + 2]).normalize()
      }
      // First sections leave along the actual rumpline, then turn gently
      // towards the animator's local direction. A C1 transition avoids kinks.
      v.lerp(n, 0.73 * (1 - S(s, -0.08, 0.43))).normalize()
    }
  }
  layout(lift, floor) {
    const { base, links, upper, n } = this
    let prev = n,
      origin = base
    for (const l of links) {
      const s = l.s,
        dir = l.dir.copy(l.target)
      if (lift || floor) {
        const f = 0.38 + 0.62 * S(s, 0.04, 0.55)
        dir
          .addScaledVector(upper, f * lift)
          .addScaledVector(up, f * floor)
          .normalize()
      }
      // max curvature < inverse tube radius. The limit depends on link length
      // so the final, shorter cap intervals do not form a hook.
      const dot = prev.dot(dir),
        max = Math.min(0.231, l.length * 3.43)
      if (dot < Math.cos(max)) {
        dir
          .addScaledVector(prev, -dot)
          .normalize()
          .multiplyScalar(Math.sin(max))
          .addScaledVector(prev, Math.cos(max))
      }
      l.p.copy(origin).addScaledVector(dir, l.length * l.stretch)
      prev = dir
      origin = l.p
    }
  }
  frame() {
    const { links, n, hip } = this
    let prior = n,
      turn = q0.setFromUnitVectors(this.out, n).multiply(hip)
    for (const l of links) {
      const next = links[l.i + 1] || l
      const axis = l.axis.copy(l.dir).add(next.dir).normalize()
      if (!l.i) axis.lerp(n, 0.34).normalize()
      l.turn.setFromUnitVectors(prior, axis).multiply(turn).multiply(l.backTurn).normalize()
      prior = axis
      turn = l.turn
    }
  }
  // A bend crowds the inside of the socket. Redistribute the first two
  // bands along their tangents, leaving the rim, radii and bones intact.
  // Interpolate offsets about the centres so the curve itself isn't flattened.
  easeSocket(c, weight) {
    const [first, second, third] = this.links
    const l0 = first.length * first.stretch,
      l1 = second.length * second.stretch,
      l2 = third.length * third.stretch
    const t = l0 / (l0 + l1),
      u = l1 / (l1 + l2)
    tangent.copy(first.dir).add(second.dir).normalize()
    let low = Infinity
    for (let i = 0; i < this.rim.length; i++) {
      const j = 3 * first.relative[i].id,
        k = 3 * second.relative[i].id
      a.fromArray(c, 3 * this.rim[i]).sub(this.base)
      b.fromArray(c, j).sub(first.p)
      z.fromArray(c, k).sub(second.p)
      d.fromArray(c, 3 * third.relative[i].id).sub(third.p)
      // The wider root needs a smaller correction than the second band.
      const x = 0.75 * weight * tangent.dot(a.lerp(z, t).sub(b)),
        y = 1.3 * weight * second.axis.dot(b.lerp(d, u).sub(z))
      a.fromArray(c, j).addScaledVector(tangent, x).toArray(c, j)
      b.fromArray(c, k).addScaledVector(second.axis, y).toArray(c, k)
      low = Math.min(low, a.y, b.y)
    }
    return low
  }
  transfer(c, soften = 0) {
    let low = 10
    for (const l of this.links) {
      for (const { id, local } of l.relative) {
        a.copy(local).multiplyScalar(l.scale).applyQuaternion(l.turn).add(l.p)
        a.toArray(c, 3 * id)
        if (!soften || l.i >= 2) low = Math.min(low, a.y)
      }
    }
    return soften ? Math.min(low, this.easeSocket(c, soften)) : low
  }
  gap(c) {
    let needed = 0
    for (let j = 2; j < 12; j++) {
      const { radius, scale, p, offset } = this.links[j],
        limit = radius * scale + 0.03
      let best = limit * limit
      for (let k = 0; k < this.legs.length; k++) {
        const i = this.legs[k],
          x = p.x - c[i],
          y = p.y - c[i + 1],
          z = p.z - c[i + 2]
        const d = x * x + y * y + z * z
        if (d < best) best = d
      }
      if (best < limit * limit) needed = Math.max(needed, (limit - Math.sqrt(best)) / (offset * 0.74))
    }
    return needed
  }
  solve(c, p, m, motion) {
    this.orient(c, m)
    this.aim(p, motion)
    // Use only the bend saved in bookmarks. Zero bend preserves the exact
    // authored surface, including when the springs settle to rest.
    let energy = 0
    if (motion) for (const value of motion.delta) energy += value * value
    const soften = energy / (energy + 0.001)
    let lift = 0,
      floor = 0
    for (let pass = 0; pass <= 12; pass++) {
      this.layout(lift, floor)
      this.frame()
      this.low = this.transfer(c, soften)
      const gap = this.gap(c)
      // Curvature limits can absorb most of a small correction when the
      // hand presses a curled tail down. After the usual seven passes,
      // keep working only if the tail is still touching a hock or the floor.
      const margin = pass < 6 ? 0.0025 : 0.0001
      if (pass === 12 || (this.low > margin && gap < 0.0005)) break
      lift += Math.min(0.36, gap)
      floor += clamp((0.004 - this.low) * (pass < 4 ? 2.7 : 5), 0, 0.7)
    }
    this.clearance = lift
    this.floor = floor
  }
  proxies(x) {
    const { links } = this
    for (const { id, lo, hi, t, x: l, y: h } of this.nodes) {
      a.copy(l).applyQuaternion(links[lo].turn).add(links[lo].p)
      if (t) a.lerp(b.copy(h).applyQuaternion(links[hi].turn).add(links[hi].p), t)
      a.y = Math.max(0, a.y)
      a.toArray(x, id * 3)
    }
    this.guard(x)
  }
  guard(x) {
    const d = this.detached
    const n = projectCells(x, d.proxy, d.vol, 0.32, 22, true, d.nodes)
    // At the socket several old tetrahedra share a single mobile node.
    // Prioritise orientation over the upper-volume limit in a tight bend.
    // Only follower nodes move. No correction is fed back to the trunk.
    if (n) {
      const t = d.proxy
      for (let i = 0, j = 0; i < t.length; i += 4, j++) {
        if (six(x, t[i], t[i + 1], t[i + 2], t[i + 3]) < 0.261 * d.vol[j]) {
          return n + projectCells(x, t, d.vol, 0.285, 112, true, d.nodes, Infinity)
        }
      }
    }
    return n
  }
  pose() {
    const r = this.rig
    this.solve(r.cPose, r.p, r.active18 ? r.art.pelvis : r.matrices[1])
    this.proxies(r.xPose)
    for (const l of this.links) r.art.tailCenters[l.i].copy(l.p)
    if (r.handles)
      for (const [id, i] of [
        ['tail1', 3],
        ['tail2', 7],
        ['tail3', 11],
        ['tail', 11]
      ])
        r.handles[id].copy(this.links[i].p)
    r.autoTailLift = Math.atan(this.clearance + this.floor) / rad
    for (const k in r.p) if (k.startsWith('tail')) r.applied[k] = r.p[k]
    r.limited =
      r.autoTailLift > 0.1 ||
      r.states.some(l => l.err > 0.001) ||
      r.correction.length() > 0.003 ||
      Object.keys(r.applied).some(k => Math.abs(r.applied[k] - r.p[k]) > 0.0001)
  }
}

const bend = v(),
  velocity = v(),
  handPull = v(),
  impulse = v(),
  socketStep = v(),
  parent = v()
const maxStep = (4 * Math.PI) / HZ

// The socket drives the links in order. Tail bends and contacts never
// exchange XPBD impulses with the trunk. On a full grab the hand also
// owns the body's ordinary world constraint.
export class TailSwing {
  constructor(s) {
    this.sim = s
    this.unit = s.authored.unit
    for (const id of ['delta', 'speed', 'last']) this[id] = new Float64Array(36)
    this.cage = s.rig.cPose.slice()
    this.socket = v()
    this.reset()
  }
  reset() {
    this.delta.fill(0)
    this.speed.fill(0)
    this.socket.set(0, 0, 0)
    this.valid = false
    this.busy = false
  }
  // Interpolate arc length on the picked triangle. Pelvis controls contribute
  // zero, and the extra cap points belong to the last band.
  gripArc(point) {
    const { links, detached } = this.unit,
      first = links[0].relative
    let arc = 0
    for (const [id, w] of point.controls) {
      if (!detached.mask[id]) continue
      const i = Math.min(links.length - 1, Math.floor((id - first[0].id) / first.length))
      arc += w * links[i].s
    }
    return arc
  }
  restoreSocket(position) {
    if (!this.valid) return
    if (Array.isArray(position) && position.length === 3 && position.every(Number.isFinite)) {
      this.socket.fromArray(position)
    } else {
      // Older takes stored only the directions. Recover the previous
      // socket from the restored body and its soft displacements.
      this.readSocket()
      mean(this.cage, this.unit.rim, this.socket)
    }
  }
  // Sampling and posing are separate from integration so a checkpoint
  // can restore tail contact at the same tick without advancing inertia.
  readSocket() {
    const { sim: s, unit, cage } = this,
      r = s.rig
    cage.set(r.cPose)
    // Read only the deformed socket and obstacles. Their displacements never
    // receive an inverse Jacobian or a reaction impulse from this calculation.
    if (s.moving || s.strain) {
      for (const list of [unit.rim, unit.legs]) {
        for (const k of list) {
          const j = list === unit.rim ? 3 * k : k
          let x = 0,
            y = 0,
            z = 0
          for (let n = j * 8; n < j * 8 + 24; n++) {
            const h = s.ids[n] * 3,
              w = s.weights[n]
            x += w * s.off[h]
            y += w * s.off[h + 1]
            z += w * s.off[h + 2]
          }
          cage[j] += x * s.mix
          cage[j + 1] += y * s.mix
          cage[j + 2] += z * s.mix
        }
      }
    }
  }
  step() {
    const s = this.sim,
      r = s.rig,
      unit = this.unit
    if (!s.detached || !s.mix) {
      if (this.valid) this.reset()
      return
    }
    const { delta, speed, last, cage } = this,
      { links, base } = unit,
      p = r.p
    this.readSocket()
    unit.orient(cage, r.matrices[1])
    unit.aim(p, null)
    let contact = 1,
      local = 0
    if (s.tailPicked()) {
      // Keep room for spring overshoot. Pulling back against a unit
      // direction must not cancel it and flip the tail through the hock.
      if (s.grip.whole) handPull.copy(s.body.force).multiplyScalar(0.0042).clampLength(0, 0.27)
      else {
        contact = this.gripArc(s.grip.a)
        local = 1 - S(contact, 0.68, 0.9)
        handPull
          .fromArray(s.delta)
          .multiplyScalar(1.92)
          .clampLength(0, 0.62 - 0.12 * local)
      }
    } else handPull.set(0, 0, 0)

    // A cut larger than a quarter tail in one tick isn't a physical impulse.
    socketStep
      .copy(this.socket)
      .sub(base)
      .multiplyScalar(1 / unit.length)
    if (!this.valid || socketStep.lengthSq() > 0.25 ** 2) socketStep.set(0, 0, 0)
    this.socket.copy(base)
    parent.set(0, 0, 0)
    const root = p['tail1.lag'],
      mid = p['tail2.lag'],
      tip = p['tail3.lag']
    let peak = 0
    for (const l of links) {
      const j = l.i * 3,
        f = l.flex,
        lag = (root + (mid - root) * l.middle + (tip - mid) * l.tip) * 0.01
      const omega = 39 - 24 * f * lag,
        coupling = j ? 0.42 * lag : 0
      const pull = (omega * omega) / HZ,
        damp = Math.exp((-omega * (1.75 - 0.21 * f)) / HZ)
      bend.fromArray(delta, j)
      // The first link follows the rim directly. Only transverse motion
      // bends the rest, even when the animator's angles are held constant.
      if (j && this.valid) {
        impulse.fromArray(last, j).sub(l.target).add(socketStep)
        impulse.addScaledVector(l.target, -impulse.dot(l.target))
        const limit = Math.sqrt(1 + impulse.lengthSq() / (maxStep * maxStep))
        bend.addScaledVector(impulse, (l.drag * lag) / limit)
      }
      l.target.toArray(last, j)
      // A local stroke bends the nearby band most. The free section beyond
      // the finger follows through the spring coupling.
      let weight = f * 0.88 + 0.12
      if (local) {
        const near = 1 - S(Math.abs(l.s - contact), 0, 0.3)
        weight += local * (0.67 * near * (1 - weight) - 0.76 * weight * S(l.s, contact, contact + 0.38))
      }
      // Follow both the authored pose and the preceding link's deflection.
      // A change of load reaches the root first and decays towards the cap.
      velocity
        .fromArray(speed, j)
        .multiplyScalar(damp)
        .addScaledVector(handPull, pull * weight)
        .addScaledVector(parent, pull * coupling)
        .addScaledVector(bend, -pull * (1 + coupling))
      bend.addScaledVector(velocity, DT)
      bend.toArray(delta, j)
      velocity.toArray(speed, j)
      parent.copy(bend)
      peak = Math.max(peak, bend.lengthSq(), velocity.lengthSq() * 0.002)
    }
    this.valid = true
    this.busy = peak > 1e-7
    if (!this.busy) {
      delta.fill(0)
      speed.fill(0)
    }
    if (s.mix < 1) for (let i = 0; i < delta.length; i++) delta[i] *= s.mix
    this.writePose()
  }
  writePose() {
    const { sim: s, unit, cage } = this,
      r = s.rig
    unit.solve(cage, r.p, r.matrices[1], this)
    r.cPose.set(cage.subarray(3 * 3146, 3 * 3402), 3 * 3146)
    // One-way diagnostic positions for the old node overlay. Guarding mixed
    // cells may move the 56 follower nodes only. They remain zero residual.
    unit.proxies(s.p)
    for (const { id } of unit.nodes)
      for (let i = 3 * id; i < 3 * id + 3; i++) {
        r.xPose[i] = s.goal[i] = s.p[i]
        s.off[i] = s.vel[i] = 0
      }
  }
}
