// Geometry primitives shared by the house and its furnishings. The finished
// tile profiles, light volume and plaster shader live in courtyard-kit.mjs.
import * as T from '#three/three.module.js'
export const tau = Math.PI * 2,
  H = Math.PI / 2
const S = Math.sin,
  C = Math.cos
export const K = {
  plain: 0,
  lime: 1,
  brick: 2,
  stone: 3,
  wood: 4,
  tile: 5,
  glass: 6,
  metal: 7,
  weave: 8,
  leaf: 9,
  cloth: 10,
  earth: 11,
  glaze: 12,
  bark: 13,
  grain: 14,
  cement: 15,
  crop: 16,
  pave: 17
}
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const mix = (a, b, t) => a + (b - a) * t
export function random(seed) {
  let a = (seed * 2654435761) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const known = new Map()
export const hue = c => {
  if (c.isColor) return c
  if (!known.has(c)) known.set(c, new T.Color(c))
  return known.get(c)
}
export const blend = (a, b, w) => new T.Color().copy(hue(a)).lerp(hue(b), w)
const mt = new T.Matrix4(),
  eu = new T.Euler(),
  qu = new T.Quaternion(),
  pp = new T.Vector3(),
  ss = new T.Vector3()
// Yaw is applied last, so [pitch,yaw,roll] reads like handling an object.
function frame(x, y, z, r, s = 1) {
  eu.set(r[0], r[1], r[2], 'YXZ')
  const e = mt.compose(pp.set(x, y, z), qu.setFromEuler(eu), ss.set(s, s, s)).elements
  return [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14], s]
}
const turnOf = r => (typeof r === 'number' ? [0, r, 0] : r)
// Six flat faces whose rims share vertices with their neighbours. The edge
// strips interpolate two face normals and read as a soft, worn arris.
const CUBE = (() => {
  const at = (a, s, p, q) => a * 8 + (s > 0 ? 4 : 0) + (p > 0 ? 2 : 0) + (q > 0 ? 1 : 0),
    pos = [],
    tri = []
  const spot = (a, s, p, q) => {
    const v = [0, 0, 0]
    v[a] = s
    v[(a + 1) % 3] = p * 0.8
    v[(a + 2) % 3] = q * 0.8
    return v
  }
  for (let a = 0; a < 3; a++)
    for (const s of [-1, 1])
      for (const p of [-1, 1]) for (const q of [-1, 1]) pos[at(a, s, p, q)] = spot(a, s, p, q)
  const face = (i, j, k) => {
    const [a, b, c] = [pos[i], pos[j], pos[k]],
      u = b.map((v, n) => v - a[n]),
      w = c.map((v, n) => v - a[n])
    const d =
      (u[1] * w[2] - u[2] * w[1]) * (a[0] + b[0] + c[0]) +
      (u[2] * w[0] - u[0] * w[2]) * (a[1] + b[1] + c[1]) +
      (u[0] * w[1] - u[1] * w[0]) * (a[2] + b[2] + c[2])
    tri.push(...(d > 0 ? [i, j, k] : [i, k, j]))
  }
  for (let a = 0; a < 3; a++)
    for (const s of [-1, 1]) {
      face(at(a, s, -1, -1), at(a, s, 1, -1), at(a, s, 1, 1))
      face(at(a, s, -1, -1), at(a, s, 1, 1), at(a, s, -1, 1))
    }
  const plain = tri.length
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3
    for (const s of [-1, 1])
      for (const t of [-1, 1]) {
        // Face a (its first other axis is b) meets face b (its second is a).
        const i = at(a, s, t, -1),
          j = at(a, s, t, 1),
          k = at(b, t, -1, s),
          l = at(b, t, 1, s)
        face(i, j, l)
        face(i, l, k)
      }
  }
  for (const x of [-1, 1])
    for (const y of [-1, 1]) for (const z of [-1, 1]) face(at(0, x, y, z), at(1, y, z, x), at(2, z, x, y))
  return { tri, plain }
})()
export class Craft {
  constructor(seed = 1) {
    this.p = []
    this.n = []
    this.t = []
    this.s = []
    this.i = []
    this.f = frame(0, 0, 0, [0, 0, 0])
    this.kind = 0
    this.seed = 0
    this.flex = 0
    this.marks = []
    this.r = random(seed)
  }
  get size() {
    return this.p.length / 3
  }
  // Everything built from here on is one object to the camera, up to the next
  // call. A pot belongs to the cabinet it stands on.
  piece(number) {
    this.marks.push([this.size, number])
    return this
  }
  vert(x, y, z, nx, ny, nz, c, f = 1, u = 0, v = 0) {
    const e = this.f,
      g = e[12],
      k = this.p.length / 3
    this.p.push(
      e[0] * x + e[1] * y + e[2] * z + e[3],
      e[4] * x + e[5] * y + e[6] * z + e[7],
      e[8] * x + e[9] * y + e[10] * z + e[11]
    )
    this.n.push(
      (e[0] * nx + e[1] * ny + e[2] * nz) / g,
      (e[4] * nx + e[5] * ny + e[6] * nz) / g,
      (e[8] * nx + e[9] * ny + e[10] * nz) / g
    )
    this.t.push(c.r * f, c.g * f, c.b * f, this.flex)
    this.s.push(u, v, this.kind, this.seed)
    return k
  }
  as(kind, fn) {
    const old = this.kind
    this.kind = kind
    fn(this)
    this.kind = old
    return this
  }
  within(x, y, z, turn, fn, scale = 1) {
    const o = this.f,
      b = frame(x, y, z, turnOf(turn), scale),
      m = []
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 4; j++)
        m[i * 4 + j] =
          o[i * 4] * b[j] + o[i * 4 + 1] * b[4 + j] + o[i * 4 + 2] * b[8 + j] + (j === 3 ? o[i * 4 + 3] : 0)
    }
    m[12] = o[12] * b[12]
    this.f = m
    fn(this)
    this.f = o
    return this
  }
  // Anticlockwise from outside; `toward` may name the outside instead.
  quad(c, a, b, d, e, { f = [1, 1, 1, 1], uv = null, toward = null, two = false } = {}) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      w = [e[0] - a[0], e[1] - a[1], e[2] - a[2]]
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    const l = Math.hypot(...n) || 1,
      col = hue(c),
      flip = toward && n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0
    n = n.map(v => (v / l) * (flip ? -1 : 1))
    const lu = Math.hypot(...u),
      lw = Math.hypot(...w),
      st = uv || [
        [0, 0],
        [lu, 0],
        [lu, lw],
        [0, lw]
      ]
    const k = [a, b, d, e].map((p, i) => this.vert(...p, ...n, col, f[i], ...st[i]))
    if (!flip || two) this.i.push(k[0], k[1], k[2], k[0], k[2], k[3])
    if (flip || two) this.i.push(k[0], k[2], k[1], k[0], k[3], k[2])
    return this
  }
  box(c, x, y, z, w, h, d, { r = null, b = 0, f = 1, foot = 1 } = {}) {
    if (r) return this.within(x, y, z, r, () => this.box(c, 0, 0, 0, w, h, d, { b, f, foot }))
    const half = [w / 2, h / 2, d / 2],
      o = [x, y, z],
      k = this.size,
      col = hue(c),
      L = w >= h && w >= d ? 0 : h >= d ? 1 : 2
    b = Math.min(b, 0.45 * w, 0.45 * h, 0.45 * d)
    const old = this.seed,
      shift = this.kind === K.glass ? 0 : this.r()
    if (!this.seed) this.seed = shift
    for (let a = 0; a < 3; a++)
      for (const s of [-1, 1])
        for (const p of [-1, 1])
          for (const q of [-1, 1]) {
            const v = [0, 0, 0],
              n = [0, 0, 0],
              j = (a + 1) % 3,
              m = (a + 2) % 3
            v[a] = s * half[a]
            v[j] = p * (half[j] - b)
            v[m] = q * (half[m] - b)
            n[a] = s
            const cross = a === L ? [v[j], v[m]] : [v[L], v[3 - a - L] + a * 0.37]
            this.vert(
              v[0] + o[0],
              v[1] + o[1],
              v[2] + o[2],
              ...n,
              col,
              f * (v[1] < 0 ? foot : 1),
              cross[0] + shift * 41,
              cross[1]
            )
          }
    const n = b > 0 ? CUBE.tri.length : CUBE.plain
    for (let i = 0; i < n; i++) this.i.push(k + CUBE.tri[i])
    this.seed = old
    return this
  }
  // A round bar between two points. caps: 1 start, 2 end.
  rod(c, a, b, r0, r1 = r0, { seg = 8, caps = 3, f = 1, end = null } = {}) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      l = Math.hypot(...d) || 1e-6
    d.forEach((v, i) => (d[i] = v / l))
    const g = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
    let u = [d[1] * g[2] - d[2] * g[1], d[2] * g[0] - d[0] * g[2], d[0] * g[1] - d[1] * g[0]]
    const m = Math.hypot(...u)
    u = u.map(v => v / m)
    const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]]
    const col = hue(c),
      k = this.size,
      shift = this.r() * 37,
      slope = (r0 - r1) / l,
      q = Math.hypot(1, slope),
      old = this.seed
    if (!this.seed) this.seed = this.r()
    for (let e = 0; e < 2; e++)
      for (let i = 0; i <= seg; i++) {
        const t = (i / seg) * tau,
          p = C(t),
          s = S(t),
          r = e ? r1 : r0,
          o = e ? b : a,
          x = u[0] * p + w[0] * s,
          y = u[1] * p + w[1] * s,
          z = u[2] * p + w[2] * s
        this.vert(
          o[0] + x * r,
          o[1] + y * r,
          o[2] + z * r,
          (x + d[0] * slope) / q,
          (y + d[1] * slope) / q,
          (z + d[2] * slope) / q,
          col,
          f,
          shift + e * l,
          (i / seg) * tau * Math.max(r0, r1)
        )
      }
    for (let i = 0; i < seg; i++) {
      const j = k + i
      this.i.push(j, j + 1, j + seg + 2, j, j + seg + 2, j + seg + 1)
    }
    const kind = this.kind
    for (const e of [0, 1])
      if (caps & (e + 1)) {
        const o = e ? b : a,
          r = e ? r1 : r0,
          s = e ? 1 : -1
        if (r < 1e-4) continue
        if (end) {
          this.kind = end.kind
          c = end.color
        }
        const cc = hue(c),
          h = this.vert(...o, d[0] * s, d[1] * s, d[2] * s, cc, f, 0, 0)
        for (let i = 0; i <= seg; i++) {
          const t = (i / seg) * tau,
            p = C(t),
            n = S(t)
          this.vert(
            o[0] + (u[0] * p + w[0] * n) * r,
            o[1] + (u[1] * p + w[1] * n) * r,
            o[2] + (u[2] * p + w[2] * n) * r,
            d[0] * s,
            d[1] * s,
            d[2] * s,
            cc,
            f * 0.94,
            p,
            n
          )
          if (i) this.i.push(h, ...(e ? [h + i, h + i + 1] : [h + i + 1, h + i]))
        }
        this.kind = kind
      }
    this.seed = old
    return this
  }
  // A bent tube through points. Rings follow the local direction.
  tube(c, pts, r, { seg = 7, loop = false, taper = 1, f = 1, caps = true } = {}) {
    const n = pts.length,
      k = this.size,
      col = hue(c),
      V = T.Vector3,
      P = pts.map(p => new V(...p)),
      d = new V(),
      u = new V(),
      w = new V(),
      q = new V(),
      old = this.seed
    if (!this.seed) this.seed = this.r()
    let run = 0
    const rows = loop ? n + 1 : n
    for (let j = 0; j < rows; j++) {
      const p = P[j % n]
      d.subVectors(
        P[loop ? (j + 1) % n : Math.min(n - 1, j + 1)],
        P[loop ? (j - 1 + n) % n : Math.max(0, j - 1)]
      ).normalize()
      if (!j) u.set(Math.abs(d.y) < 0.9 ? 0 : 1, Math.abs(d.y) < 0.9 ? 1 : 0, 0)
      u.addScaledVector(d, -u.dot(d)).normalize()
      w.crossVectors(d, u)
      if (j) run += p.distanceTo(P[j - 1])
      const R = r * mix(1, taper, j / (rows - 1))
      for (let i = 0; i <= seg; i++) {
        const t = (i / seg) * tau
        q.copy(u).multiplyScalar(C(t)).addScaledVector(w, S(t))
        this.vert(
          p.x + q.x * R,
          p.y + q.y * R,
          p.z + q.z * R,
          q.x,
          q.y,
          q.z,
          col,
          f,
          run,
          (i / seg) * tau * r
        )
        if (i && j) {
          const e = k + j * (seg + 1) + i,
            m = seg + 1
          this.i.push(e - m - 1, e - m, e, e - m - 1, e, e - 1)
        }
      }
    }
    if (!loop && caps)
      for (const e of [0, 1]) {
        const j = e ? n - 1 : 0,
          p = P[j]
        d.subVectors(P[e ? n - 1 : 0], P[e ? n - 2 : 1]).normalize()
        const h = this.vert(p.x, p.y, p.z, d.x, d.y, d.z, col, f),
          base = k + j * (seg + 1),
          R = r * (e ? taper : 1)
        for (let i = 0; i <= seg; i++) {
          const o = (base + i) * 3
          const v = this.size
          this.p.push(this.p[o], this.p[o + 1], this.p[o + 2])
          this.n.push(this.n[h * 3], this.n[h * 3 + 1], this.n[h * 3 + 2])
          this.t.push(col.r * f, col.g * f, col.b * f, this.flex)
          this.s.push(R, 0, this.kind, this.seed)
          if (i) this.i.push(h, ...(e ? [v - 1, v] : [v, v - 1]))
        }
      }
    this.seed = old
    return this
  }
  ring(c, x, y, z, R, r, { turn = 0, seg = 20, tube = 6, f = 1 } = {}) {
    return this.within(x, y, z, turn, () =>
      this.tube(
        c,
        Array.from({ length: seg }, (_, i) => [C((i / seg) * tau) * R, S((i / seg) * tau) * R, 0]),
        r,
        { seg: tube, loop: true, f }
      )
    )
  }
  // Turned work around y. A repeated point keeps a crisp edge.
  lathe(c, x, y, z, pts, { seg = 16, shade = null, colors = null } = {}) {
    const k = this.size,
      m = pts.length,
      w = seg + 1
    let run = 0
    for (let j = 0; j < m; j++) {
      const same = (a, b) => a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-5
      let a = pts[j - 1],
        b = pts[j + 1]
      if (!a || same(a, pts[j])) a = pts[j]
      if (!b || same(b, pts[j])) b = pts[j]
      let nr = b[1] - a[1],
        ny = a[0] - b[0]
      const l = Math.hypot(nr, ny) || 1
      nr /= l
      ny /= l
      if (j) run += Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1])
      const col = hue(colors ? colors[j] : c)
      for (let i = 0; i < w; i++) {
        const t = (i / seg) * tau,
          [r, h] = pts[j]
        this.vert(
          x + r * S(t),
          y + h,
          z + r * C(t),
          nr * S(t),
          ny,
          nr * C(t),
          col,
          shade ? shade[j] : 1,
          t * Math.max(...pts.map(p => p[0])),
          run
        )
        if (i && j && !same(pts[j], pts[j - 1])) {
          const e = k + j * w + i
          this.i.push(e - w - 1, e - w, e, e - w - 1, e, e - 1)
        }
      }
    }
    return this
  }
  ball(c, x, y, z, a, b = a, d = a, { seg = 9, r = null, f = 1, gain = 0.14 } = {}) {
    if (r) return this.within(x, y, z, r, () => this.ball(c, 0, 0, 0, a, b, d, { seg, f, gain }))
    const rows = Math.max(4, Math.ceil(seg * 0.62)),
      k = this.size,
      col = hue(c),
      w = seg + 1
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i < w; i++) {
        const p = (j / rows) * Math.PI,
          t = (i / seg) * tau,
          nx = S(p) * C(t),
          ny = C(p),
          nz = S(p) * S(t)
        let l = Math.hypot(nx / a, ny / b, nz / d) || 1
        this.vert(
          x + nx * a,
          y + ny * b,
          z + nz * d,
          nx / a / l,
          ny / b / l,
          nz / d / l,
          col,
          f * (1 + gain * ny),
          i / seg,
          j / rows
        )
        if (i && j) {
          const e = k + j * w + i
          if (j > 1) this.i.push(e - w - 1, e - w, e)
          if (j < rows) this.i.push(e - w - 1, e, e - 1)
        }
      }
    return this
  }
  // A grid surface. `toward` picks the visible side; `two` shows both.
  sheet(nu, nv, at, { toward = null, two = false, wrap = false } = {}) {
    const w = nu + 1,
      k = this.size,
      pts = []
    for (let j = 0; j <= nv; j++) for (let i = 0; i < w; i++) pts.push(at(i, j))
    const nor = (i, j) => {
      const a = pts[j * w + (i ? i - 1 : wrap ? nu - 1 : 0)],
        b = pts[j * w + (i < nu ? i + 1 : wrap ? 1 : nu)],
        c = pts[Math.max(0, j - 1) * w + i],
        d = pts[Math.min(nv, j + 1) * w + i]
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]]
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
        l = Math.hypot(...n)
      // A pole has no width of its own; borrow the row beside it.
      if (l < 1e-9) return j === 0 && nv > 0 ? nor(i, 1) : j === nv && nv > 1 ? nor(i, nv - 1) : [0, 1, 0]
      return n.map(q => q / l)
    }
    let sign = 1
    if (toward) {
      const n = nor(nu >> 1, nv >> 1)
      if (n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0) sign = -1
    }
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i < w; i++) {
        const p = pts[j * w + i],
          n = nor(i, j)
        this.vert(
          p[0],
          p[1],
          p[2],
          n[0] * sign,
          n[1] * sign,
          n[2] * sign,
          hue(p[3]),
          p[4] ?? 1,
          p[5] ?? i / nu,
          p[6] ?? j / nv
        )
        if (i && j) {
          const e = k + j * w + i
          if (sign > 0 || two) this.i.push(e - w - 1, e - w, e, e - w - 1, e, e - 1)
          if (sign < 0 || two) this.i.push(e - w - 1, e, e - w, e - w - 1, e - 1, e)
        }
      }
    return this
  }
  // Leaves carry the light of the whole bush and show from either side.
  leaf(c, p, d, n, len, wide, { lobed = false, flex = 0.3, fold = 0.16, base = 0.72 } = {}) {
    const l = Math.hypot(...d) || 1
    d = d.map(v => v / l)
    let s = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]]
    let m = Math.hypot(...s)
    if (m < 1e-4) {
      s = [d[2], 0, -d[0]]
      m = Math.hypot(...s) || 1
    }
    s = s.map(v => v / m)
    const u = [s[1] * d[2] - s[2] * d[1], s[2] * d[0] - s[0] * d[2], s[0] * d[1] - s[1] * d[0]],
      col = hue(c),
      k = this.size,
      old = this.seed,
      oldFlex = this.flex
    this.seed = this.r()
    this.flex = flex
    const put = (t, w, h, f) => {
      const q = [0, 1, 2].map(i => p[i] + d[i] * t * len + s[i] * w * wide + u[i] * h * wide),
        N = [0, 1, 2].map(i => n[i] * 0.9 + u[i] * 0.3 - s[i] * w * 0.5),
        L = Math.hypot(...N) || 1
      return this.vert(...q, N[0] / L, N[1] / L, N[2] / L, col, f, w + 0.5, t)
    }
    const rim = lobed
      ? [
          [-0.12, 0.26],
          [0.12, 0.52],
          [0.36, 0.34],
          [0.56, 0.47],
          [0.7, 0.17],
          [1, 0],
          [0.7, -0.17],
          [0.56, -0.47],
          [0.36, -0.34],
          [0.12, -0.52],
          [-0.12, -0.26],
          [0, 0]
        ]
      : [
          [0.24, 0.4],
          [0.55, 0.44],
          [0.82, 0.24],
          [1, 0],
          [0.82, -0.24],
          [0.55, -0.44],
          [0.24, -0.4],
          [0, 0]
        ]
    put(0.38, 0, -fold, 0.9)
    for (const [t, w] of rim)
      put(
        t,
        w,
        t === 1 ? -0.2 : t === 0 ? -0.04 : fold * Math.abs(w) * 1.2 - (lobed && t > 0.4 ? 0.06 : 0),
        t < 0.05 ? base : 0.9 + 0.2 * t
      )
    for (let i = 0; i < rim.length; i++) {
      const a = k + 1 + i,
        b = k + 1 + ((i + 1) % rim.length)
      this.i.push(k, a, b, k, b, a)
    }
    this.seed = old
    this.flex = oldFlex
    return this
  }
  // A wall in its own plane, facing +z. Openings [x0,y0,x1,y1,depth] are
  // lined; top(u) replaces the straight upper edge.
  facade(c, w, h, { holes = [], top = null, us = [], from = 0, y0 = 0, step = 2.6 } = {}) {
    const lines = (lo, hi, cuts) => {
      const q = [...new Set([lo, hi, ...cuts].filter(v => v >= lo && v <= hi).map(v => +v.toFixed(3)))].sort(
          (a, b) => a - b
        ),
        out = []
      q.forEach((v, i) => {
        if (i) {
          const a = q[i - 1],
            n = Math.ceil((v - a) / step)
          for (let k = 1; k < n; k++) out.push(a + ((v - a) * k) / n)
        }
        out.push(v)
      })
      return out
    }
    const U = lines(from, w, [...us, ...holes.flatMap(o => [o[0], o[2]])]),
      V = lines(
        y0,
        top ? Math.max(...U.map(top)) : h,
        holes.flatMap(o => [o[1], o[3]])
      ),
      seen = new Map(),
      col = hue(c)
    const node = (x, y) => {
      if (top) y = Math.min(y, top(x))
      const key = x.toFixed(3) + ' ' + y.toFixed(3)
      if (!seen.has(key)) seen.set(key, this.vert(x, y, 0, 0, 0, 1, col, 1, x, y))
      return seen.get(key)
    }
    const cell = (a, b, x, y) => {
      if (b !== x) this.i.push(a, b, x)
      if (a !== y) this.i.push(a, x, y)
    }
    for (let i = 1; i < U.length; i++) {
      const a = U[i - 1],
        b = U[i]
      for (let j = 1; j < V.length; j++) {
        const x = (a + b) / 2,
          y = (V[j] + V[j - 1]) / 2
        if (!holes.some(o => x > o[0] && x < o[2] && y > o[1] && y < o[3]))
          cell(node(a, V[j - 1]), node(b, V[j - 1]), node(b, V[j]), node(a, V[j]))
      }
    }
    for (const [a, b, x, y, d] of holes) {
      this.quad(c, [a, b, 0], [a, b, -d], [a, y, -d], [a, y, 0], { f: [0.95, 0.8, 0.74, 0.9] })
      this.quad(c, [x, b, -d], [x, b, 0], [x, y, 0], [x, y, -d], { f: [0.8, 0.95, 0.9, 0.74] })
      this.quad(c, [a, b, 0], [x, b, 0], [x, b, -d], [a, b, -d], { f: [1, 1, 0.85, 0.85] })
      this.quad(c, [a, y, -d], [x, y, -d], [x, y, 0], [a, y, 0], { f: [0.7, 0.7, 0.85, 0.85] })
    }
    return this
  }
  // Sweep a rectangle along a line in the wall plane: string courses,
  // corbels and painted bands that follow a sagging roof edge.
  band(c, pts, h, out, { z = 0, f = 1, ends = true, back = false } = {}) {
    const m = pts.length,
      col = hue(c),
      faces = [
        [[0, 0, 1], [out, -h], [out, 0], f],
        [[0, -1, 0], [0, -h], [out, -h], f * 0.8],
        [[0, 1, 0], [out, 0], [0, 0], f * 1.03]
      ]
    if (back) faces.push([[0, 0, -1], [0, 0], [0, -h], f * 0.9])
    let run = 0
    const len = pts.map((p, i) => (i ? (run += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1])) : 0)),
      s = pts[m - 1][0] > pts[0][0] ? 1 : -1
    for (const [n, a, b, q] of faces) {
      const k = this.size
      for (let i = 0; i < m; i++) {
        const u = pts[Math.max(0, i - 1)],
          w = pts[Math.min(m - 1, i + 1)],
          l = Math.hypot(w[0] - u[0], w[1] - u[1]) || 1,
          tx = ((w[0] - u[0]) / l) * s,
          ty = ((w[1] - u[1]) / l) * s
        const N = n[2] ? n : [-ty * n[1], tx * n[1], 0]
        for (const e of [a, b])
          this.vert(pts[i][0], pts[i][1] + e[1], z + e[0], ...N, col, q, len[i], e[1] + e[0])
        if (i) {
          const j = k + i * 2
          if (s > 0) this.i.push(j - 2, j, j + 1, j - 2, j + 1, j - 1)
          else this.i.push(j - 2, j + 1, j, j - 2, j - 1, j + 1)
        }
      }
    }
    if (ends)
      for (const e of [0, m - 1]) {
        const [x, y] = pts[e],
          d = (e ? 1 : -1) * s
        this.quad(c, [x, y - h, z], [x, y - h, z + out], [x, y, z + out], [x, y, z], {
          toward: [d, 0, 0],
          f: [f * 0.85, f * 0.85, f * 0.95, f * 0.95]
        })
      }
    return this
  }
  geometry() {
    const g = new T.BufferGeometry(),
      n = this.size
    const N = new Int8Array(n * 4),
      A = new Uint8Array(n * 4)
    for (let i = 0; i < n; i++) {
      const l = Math.hypot(this.n[i * 3], this.n[i * 3 + 1], this.n[i * 3 + 2]) || 1
      for (let k = 0; k < 3; k++) {
        N[i * 4 + k] = Math.round((127 * this.n[i * 3 + k]) / l)
        A[i * 4 + k] = Math.round(255 * Math.sqrt(clamp(this.t[i * 4 + k] / 1.4)))
      }
      A[i * 4 + 3] = Math.round(255 * clamp(this.t[i * 4 + 3]))
    }
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new T.BufferAttribute(N, 4, true))
    g.setAttribute('tone', new T.BufferAttribute(A, 4, true))
    g.setAttribute('skin', new T.Float32BufferAttribute(this.s, 4))
    if (this.marks.length) {
      // All foreground passes read one float. Four identical bytes cost
      // the same but the first fading group can stall ANGLE on conversion.
      const piece = new Float32Array(n)
      this.marks.forEach(([from, k], i) => piece.fill(k, from, this.marks[i + 1]?.[0] ?? n))
      g.setAttribute('piece', new T.BufferAttribute(piece, 1))
    }
    g.setIndex(new T.BufferAttribute(n > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1))
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}
