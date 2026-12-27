// Preserve each signed coefficient for material points picked on a rendered
// triangle. A geodesic patch on the quad mesh distributes some of the load.
// The patch fades at the surface boundary and cannot jump the leg/tail gap.
import { Vector3 as V } from '#three/three.module.js'
import { clamp } from '#animation/motion.mjs'
const sq = x => x * x
export function triangleBinding(hit, pos) {
  const { a, b, c } = hit.face,
    q = hit.point
  const u = new V().fromArray(pos, 3 * a),
    v = new V().fromArray(pos, 3 * b).sub(u),
    w = new V().fromArray(pos, 3 * c).sub(u)
  const x = q.clone().sub(u),
    vv = v.dot(v),
    vw = v.dot(w),
    ww = w.dot(w),
    xv = x.dot(v),
    xw = x.dot(w)
  const det = vv * ww - vw * vw
  const s = det > 1e-20 ? (xv * ww - xw * vw) / det : 0,
    t = det > 1e-20 ? (xw * vv - xv * vw) / det : 0
  return { face: hit.faceIndex, tri: [a, b, c], bary: [1 - s - t, s, t] }
}
export function nearestVertex(rest, point) {
  let best = Infinity,
    id = 0
  for (let i = 0; i < rest.length; i += 3) {
    const d = sq(rest[i] - point[0]) + sq(rest[i + 1] - point[1]) + sq(rest[i + 2] - point[2])
    if (d < best) {
      best = d
      id = i / 3
    }
  }
  return { face: -1, tri: [id, id, id], bary: [1, 0, 0] }
}
export function materialPoint(K, { face, tri, bary }) {
  const controls = new Map(),
    nodes = new Map()
  for (let k = 0; k < 3; k++) {
    const v = tri[k],
      b = bary[k]
    for (let j = K.renderOffsets[v]; j < K.renderOffsets[v + 1]; j++) {
      const i = K.renderColumns[j]
      controls.set(i, (controls.get(i) || 0) + b * K.renderWeights[j])
    }
  }
  for (const [c, w] of controls)
    for (let i = 0; i < K.bindIds[c].length; i++) {
      const id = K.bindIds[c][i]
      nodes.set(id, (nodes.get(id) || 0) + w * K.bindW[c][i])
    }
  let seed = 0,
    best = -Infinity
  for (const [id, w] of controls)
    if (w > best) {
      seed = id
      best = w
    }
  const region = Object.keys(K.regions).find(k => K.regions[k].includes(seed))
  const kind = ['body', 'head', 'ear.L', 'ear.R', 'tail', 'fore.L', 'fore.R', 'hind.L', 'hind.R'].indexOf(
    region
  )
  const q = { face, tri, bary, controls: [...controls], nodes: [...nodes], seed, kind, region }
  q.eval = (base, offset, p = new V()) => {
    let x = 0,
      y = 0,
      z = 0
    for (const [id, w] of q.controls) {
      const j = id * 3
      x += w * base[j]
      y += w * base[j + 1]
      z += w * base[j + 2]
    }
    if (offset)
      for (const [id, w] of q.nodes) {
        const j = id * 3
        x += w * offset[j]
        y += w * offset[j + 1]
        z += w * offset[j + 2]
      }
    return p.set(x, y, z)
  }
  return q
}
export class Grip {
  constructor(sim) {
    const K = sim.K
    this.s = sim
    const adj = K.controls.map(() => new Map())
    for (const row of K.quads)
      for (let i = 0; i < 4; i++) {
        const a = row[i],
          b = row[(i + 1) % 4],
          p = K.controls[a],
          q = K.controls[b]
        const d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])
        adj[a].set(b, d)
        adj[b].set(a, d)
      }
    this.adj = adj.map(m => [...m])
    this.dist = new Float64Array(K.controls.length)
    this.weight = new Float64Array(sim.n)
    this.mass = new Float64Array(sim.n)
    // Kernel normalisation only. Material evaluation above keeps all signs.
    K.bindIds.forEach((row, i) => row.forEach((id, k) => (this.mass[id] += Math.abs(K.bindW[i][k]))))
    this.current = new V()
    this.local = new V()
    this.pointer = new V()
    this.stroke = [0, 0, 0]
  }
  attach(binding, whole) {
    const s = this.s,
      K = s.K
    const a = (this.a = materialPoint(K, binding))
    const r = [0.46, 0.54, 0.32, 0.32, 0.3, 0.285, 0.285, 0.3, 0.3][a.kind] * (whole ? 1.12 : 1)
    const max = r * 1.6
    this.pointer.setScalar(0)
    this.whole = whole
    const dist = this.dist,
      queue = [a.seed]
    dist.fill(Infinity)
    dist[a.seed] = 0
    for (let n = 0; n < queue.length; n++) {
      const i = queue[n],
        d = dist[i]
      for (const [j, l] of this.adj[i]) {
        const t = d + l
        if (t < max && t < dist[j]) {
          dist[j] = t
          queue.push(j)
        }
      }
    }
    this.weight.fill(0)
    for (let i = 0; i < dist.length; i++) {
      if (dist[i] === Infinity) continue
      const f = Math.exp(-2.25 * sq(dist[i] / r))
      for (let j = 0; j < 24; j++) this.weight[K.bindIds[i][j]] += f * Math.abs(K.bindW[i][j])
    }
    let peak = 0,
      id = 0
    for (let i = 0; i < s.n; i++) {
      if (s.detached?.nodes[i] && a.kind !== 4) {
        this.weight[i] = 0
        continue
      }
      const foreign = s.kind[i] !== a.kind
      const q =
        (this.weight[i] / Math.max(this.mass[i], 0.0001)) * (foreign ? (a.kind === 0 ? 0.48 : 0.16) : 1)
      if (q > peak) {
        id = i
        peak = q
      }
      this.weight[i] = q
    }
    if (!peak) throw Error('抓取区域为空')
    this.source = id
    this.denom = a.nodes.reduce((v, [j, w]) => v + s.mass[j] * w * w, 0)
    a.eval(s.rig.cPose, s.detached && a.kind === 4 ? null : s.off, this.current)
    this.filtered = new V()
    this.start = this.current.clone()
    this.localStart = this.current.clone().sub(a.eval(s.rig.cPose, null))
    this.startOffset = s.off.slice()
    this.desired = this.current.clone()
    this.parts = []
    for (let i = 0; i < s.n; i++) {
      const w = this.weight[i] / peak
      this.weight[i] = w > 0.008 ? w : 0
      if (this.weight[i]) this.parts.push(i)
    }
    return this
  }
  position() {
    return this.a.eval(
      this.s.rig.cPose,
      this.s.detached && this.a.kind === 4 ? null : this.s.off,
      this.current
    )
  }
  prepare(F) {
    const s = this.s
    if (this.whole) {
      const soft = 0.45 + 0.75 * s.soft
      const firm = s.authored.active18 && this.a.kind === 1 ? s.authored.p['head.firm'] * 0.01 : 0
      const nape = this.a.kind === 1 && s.x0[3 * this.source + 2] < -0.325
      const max =
        [0.167, 0.159, 0.16, 0.16, 0.145, 0.145, 0.145, 0.152, 0.152][this.a.kind] *
        soft *
        (1 - 0.38 * firm) *
        (nape ? 1 - 0.26 * s.authored.p['head.module'] * 0.01 : 1)
      // A causal load filter keeps the spring and the deformable patch from
      // alternately overshooting the target on consecutive physical steps.
      const pull = this.filtered.lerp(
        this.local
          .copy(F)
          .multiplyScalar(0.0036 * soft)
          .clampLength(0, max),
        0.18
      )
      s.start.set(s.goal)
      s.delta[0] = pull.x
      s.delta[1] = pull.y
      s.delta[2] = pull.z
      this.a.eval(s.rig.cPose, null, this.desired).add(pull)
    } else {
      const d = this.local.fromArray(s.delta)
      if (s.authored.active18) {
        // Treat the pointer as a compliant local pin. Limit inward stroke at
        // the shoulder when it is folded up under the jaw. Outward strokes
        // and the rest of the body retain room to yield.
        const p = s.authored.p,
          k = this.a.kind
        const w = clamp((p['stride.front'] - 36) / 51, 0, 1)
        const reach = w * w * (3 - 2 * w)
        const max = [0.293, 0.206, 0.226, 0.226, 0.4, 0.22, 0.22, 0.232, 0.232][k]
        const up = Math.max(0, d.y) / (d.length() + 1e-8)
        const near =
          k === 0 ? 0.152 + 0.063 * up : k === 5 || k === 6 ? 0.072 + 0.079 * up : k === 1 ? 0.061 : 0.033
        const lim = max - reach * near
        const a = d.length() / lim
        if (a > 0.04) d.multiplyScalar(Math.tanh(a) / a)
        this.pointer.lerp(d, 0.34)
        d.copy(this.pointer)
        s.delta = d.toArray(this.stroke)
      }
      if (s.authored?.p['touch.body']) {
        for (let k = 0; k < s.start.length; k++) s.start[k] = s.goal[k] + this.startOffset[k]
        this.a.eval(s.rig.cPose, null, this.desired).add(this.localStart).add(d)
      } else this.desired.copy(this.start).add(d)
    }
  }
  project(x, g, invMass) {
    const target = this.desired,
      rows = this.a.nodes
    let px = 0,
      py = 0,
      pz = 0
    for (const [id, w] of this.a.controls) {
      const j = id * 3,
        c = this.s.rig.cPose
      px += w * c[j]
      py += w * c[j + 1]
      pz += w * c[j + 2]
    }
    for (const [id, w] of rows) {
      const j = id * 3
      px += w * (x[j] - g[j])
      py += w * (x[j + 1] - g[j + 1])
      pz += w * (x[j + 2] - g[j + 2])
    }
    const dx = target.x - px,
      dy = target.y - py,
      dz = target.z - pz
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz)
    const w = ((this.whole ? 0.078 : 0.067) * Math.min(1, 0.07 / (l + 1e-10))) / (0.03 + this.denom)
    for (const [id, b] of rows) {
      const j = id * 3,
        q = b * invMass[id] * w
      x[j] += q * dx
      x[j + 1] += q * dy
      x[j + 2] += q * dz
    }
  }
}
