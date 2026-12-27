// The round skull meets the neck at a very narrow, doubled-back strip.
// A valid volume ratio alone cannot keep that strip from folding through
// itself when the player pushes the rib cage. Test signed altitudes in
// the animated tangent frame. Project the impulse through the transpose
// of the original R*B stencils; never patch the visible vertices.
import { reserveMarks } from './marks.mjs'

const clamp = x => Math.min(1, Math.max(0, x))
const tables = new WeakMap()
const slot = (a, b, n) => Math.min(a, b) * n + Math.max(a, b)
export function neckTable(K) {
  if (tables.has(K)) return tables.get(K)
  const n = K.controls.length,
    Q = K.quads.length
  const region = new Set(K.regions.head)
  const member = v => {
    const [x, y, z] = K.controls[v]
    return region.has(v) && y > 0.753 && y < 1.26 && z < -0.342 && Math.abs(x) < 0.55
  }
  const keep = new Set()
  for (let i = 0; i < Q; i++) if (K.quads[i].some(member)) keep.add(i)
  const edges = new Set()
  for (const q of K.quads) for (let i = 0; i < 4; i++) edges.add(slot(q[i], q[(i + 1) % 4], n))
  // The neutral file numbers its edge rows in lexicographic order.
  const edge = new Map([...edges].sort((a, b) => a - b).map((v, i) => [v, i + n]))
  const ids = new Map(),
    tri = [],
    where = []
  function id(j) {
    if (!ids.has(j)) {
      ids.set(j, where.length)
      where.push(j)
    }
    return ids.get(j)
  }
  for (const j of keep) {
    const q = K.quads[j],
      f = id(n + edges.size + j)
    for (let i = 0; i < 4; i++) {
      const a = id(q[i]),
        b = id(q[(i + 1) % 4]),
        e = id(edge.get(slot(q[i], q[(i + 1) % 4], n)))
      tri.push(a, e, f, b, f, e)
    }
  }
  const result = { tri: new Uint16Array(tri), where: new Uint16Array(where), rows: new Array(where.length) }
  tables.set(K, result)
  return result
}
// The composition is built only for faces that actually get thin.
function row(K, T, i) {
  if (T.rows[i]) return T.rows[i]
  const v = T.where[i],
    a = new Map()
  for (let k = K.renderOffsets[v]; k < K.renderOffsets[v + 1]; k++) {
    const id = K.renderColumns[k],
      w = K.renderWeights[k]
    const u = K.bindIds[id],
      m = K.bindW[id]
    for (let j = 0; j < u.length; j++) a.set(u[j], (a.get(u[j]) || 0) + w * m[j])
  }
  return (T.rows[i] = { n: Uint16Array.from(a.keys()), w: Float64Array.from(a.values()) })
}
export class Nape {
  constructor(sim) {
    this.s = sim
    this.table = neckTable(sim.K)
    this.base = new Float64Array(this.table.where.length * 3)
    this.offset = new Float64Array(sim.n)
    this.list = new Uint16Array(sim.n)
    this.used = new Uint32Array(sim.n)
    this.token = 0
    this.ready = []
    this.count = 0
  }
  prepare() {
    const { s, base: P, table: T, ready } = this
    const c = s.rig.cPose,
      { renderOffsets: o, renderColumns: u, renderWeights: w } = s.K
    let count = 0
    for (let i = 0; i < T.where.length; i++) {
      const j = T.where[i]
      let x = 0,
        y = 0,
        z = 0
      for (let k = o[j]; k < o[j + 1]; k++) {
        const a = 3 * u[k],
          v = w[k]
        x += v * c[a]
        y += v * c[a + 1]
        z += v * c[a + 2]
      }
      P[i * 3] = x
      P[i * 3 + 1] = y
      P[i * 3 + 2] = z
    }
    const tri = T.tri
    for (let i = 0; i < tri.length; i += 3) {
      let a = 3 * tri[i],
        b = 3 * tri[i + 1],
        d = 3 * tri[i + 2]
      const x = P[b] - P[a],
        y = P[b + 1] - P[a + 1],
        z = P[b + 2] - P[a + 2]
      const u = P[d] - P[a],
        v = P[d + 1] - P[a + 1],
        w = P[d + 2] - P[a + 2]
      const ab = x * x + y * y + z * z,
        ad = u * u + v * v + w * w,
        bd = (x - u) ** 2 + (y - v) ** 2 + (z - w) ** 2
      if (ad >= ab && ad >= bd) {
        const k = d
        d = b
        b = k
      } else if (bd >= ab) {
        const k = d
        d = a
        a = k
      }
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2]
      const vx = P[d] - P[a],
        vy = P[d + 1] - P[a + 1],
        vz = P[d + 2] - P[a + 2]
      const t = clamp((ux * vx + uy * vy + uz * vz) / (ux * ux + uy * uy + uz * uz + 1e-18))
      const h = vx - ux * t,
        j = vy - uy * t,
        k = vz - uz * t
      const h2 = h * h + j * j + k * k
      if (h2 > 0.007 ** 2 || h2 < 1e-15) continue
      const r = ready[count] ?? (ready[count] = {})
      r.a = row(s.K, T, a / 3)
      r.b = row(s.K, T, b / 3)
      r.d = row(s.K, T, d / 3)
      r.t = t
      r.x = h
      r.y = j
      r.z = k
      r.area = h2
      count++
    }
    this.size = count
  }
  append(row, w, n) {
    for (let i = 0; i < row.n.length; i++) {
      const j = row.n[i]
      if (this.used[j] !== this.token) {
        this.used[j] = this.token
        this.list[n++] = j
        this.offset[j] = 0
      }
      this.offset[j] += w * row.w[i]
    }
    return n
  }
  solve(x, g, m) {
    const s = this.s
    if (!s.neckFollow || !s.authored.active18) return
    if (s.iter === 1) this.prepare()
    const { list, offset } = this
    for (let j = 0; j < this.size; j++) {
      const q = this.ready[j]
      this.token = reserveMarks(this.used, this.token) + 1
      let n = this.append(q.d, 1, 0)
      n = this.append(q.a, q.t - 1, n)
      n = this.append(q.b, -q.t, n)
      let h = 0.44 * q.area,
        inverse = 0
      for (let i = 0; i < n; i++) {
        const u = list[i],
          k = u * 3,
          w = offset[u]
        h += w * ((x[k] - g[k]) * q.x + (x[k + 1] - g[k + 1]) * q.y + (x[k + 2] - g[k + 2]) * q.z)
        inverse += w * w * m[u]
      }
      if (h >= 0 || inverse < 1e-16) continue
      const impulse = (-h * 0.81) / (inverse * q.area + 1e-17)
      for (let i = 0; i < n; i++) {
        const u = list[i],
          k = u * 3,
          v = offset[u] * m[u] * impulse
        x[k] += q.x * v
        x[k + 1] += q.y * v
        x[k + 2] += q.z * v
      }
      this.count++
    }
  }
}
