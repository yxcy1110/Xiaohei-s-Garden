// Joinery for the boat landing: chamfered timbers swept along curves, turned
// shafts and laid rope. Every vertex knows its place along and across the
// grain and its distance to the nearest arris, so the brush can follow both.
import * as T from '#three/three.module.js'
export const tau = Math.PI * 2
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
  mix = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export function random(seed) {
  let a = (seed * 2654435761) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  sub = (a, b) => add(a, b, -1)
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const unit = a => {
    const l = Math.hypot(...a) || 1
    return [a[0] / l, a[1] / l, a[2] / l]
  },
  lerp = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
export const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
export const spline = (pts, n = 6) =>
  new T.CatmullRomCurve3(
    pts.map(p => new T.Vector3(...p)),
    false,
    'centripetal'
  )
    .getPoints((pts.length - 1) * n)
    .map(p => [p.x, p.y, p.z])
export const kinds = { wood: 0, grain: 1, rope: 2, iron: 3, bilge: 4 }
export const rect = [
  [0.5, -0.5],
  [0.5, 0.5],
  [-0.5, 0.5],
  [-0.5, -0.5]
]
export const octagon = range(8, i => {
  const a = Math.PI / 8 + (i * Math.PI) / 4,
    r = 0.5 / Math.cos(Math.PI / 8)
  return [r * Math.cos(a), r * Math.sin(a)]
})
const hues = new Map(),
  hue = c => {
    if (!hues.has(c)) hues.set(c, new T.Color(c))
    return hues.get(c)
  }
export class Joiner {
  constructor(seed = 1) {
    this.p = []
    this.n = []
    this.t = []
    this.s = []
    this.k = []
    this.i = []
    this.r = random(seed)
    this.shade = null
  }
  get size() {
    return this.p.length / 3
  }
  vert(p, n, c, f, sd, u, v, rim, ao, kind, u0, u1) {
    this.p.push(p[0], p[1], p[2])
    this.n.push(n[0], n[1], n[2])
    this.t.push(c.r * f, c.g * f, c.b * f, sd)
    this.s.push(u, v, rim, ao * (this.shade ? this.shade(p, n) : 1))
    this.k.push(kind, u0, u1)
    return this.p.length / 3 - 1
  }
  // frames: {p,a,b,w,h}; the outline spans w along a and h along b.
  sweep(
    c,
    frames,
    { poly = rect, bevel = 0.05, kind = 0, caps = 3, f = 1, ao = 1, slack = 0.012, end = null, seed } = {}
  ) {
    const r = this.r,
      n = frames.length,
      m = poly.length,
      col = hue(c),
      sd = seed ?? r(),
      shift = r() * 37,
      ph = r() * tau,
      tone = f * (0.95 + 0.1 * r())
    const tan = frames.map((q, j) =>
        unit(sub(frames[Math.min(n - 1, j + 1)].p, frames[Math.max(0, j - 1)].p))
      ),
      flip = dot(cross(frames[0].a, frames[0].b), tan[0]) < 0
    const run = [0]
    for (let j = 1; j < n; j++) run.push(run[j - 1] + Math.hypot(...sub(frames[j].p, frames[j - 1].p)))
    // The grain keeps one width along the whole piece; a taper cuts across it.
    const L = run[n - 1],
      W = m * 3 + 1,
      rows = [],
      W0 = Math.max(...frames.map(q => q.w)),
      H0 = Math.max(...frames.map(q => q.h)),
      face = poly.map((p, e) =>
        Math.hypot((poly[(e + 1) % m][0] - p[0]) * W0, (poly[(e + 1) % m][1] - p[1]) * H0)
      )
    // A skirt sits on the rim of a cap but keeps the grain of the sides, so no
    // chamfer has to blend two unrelated places in the wood.
    const ring = (j, out, cap, skirt = false) => {
      const q = frames[j],
        wob = cap === null ? 1 : 1 + slack * Math.sin(run[j] * 1.31 + ph),
        w = q.w * wob,
        h = q.h * (2 - wob),
        pts = poly.map(([x, y]) => [x * w, y * h]),
        base = this.size,
        t = tan[j],
        b = Math.min(
          bevel,
          0.3 *
            Math.min(...pts.map((p, e) => Math.hypot(pts[(e + 1) % m][0] - p[0], pts[(e + 1) % m][1] - p[1])))
        )
      let v = 0
      const o = add(q.p, t, out)
      const put = (e, g, rim, at) => {
        const A = pts[e],
          B = pts[(e + 1) % m],
          l = Math.hypot(B[0] - A[0], B[1] - A[1]),
          x = (B[0] - A[0]) / l,
          y = (B[1] - A[1]) / l,
          d = g === 0 ? b : g === 1 ? l / 2 : l - b,
          pull = cap ? b : 0
        const X = A[0] + x * d - y * pull,
          Y = A[1] + y * d + x * pull,
          P = add(add(o, q.a, X), q.b, Y),
          N = cap
            ? [t[0] * cap, t[1] * cap, t[2] * cap]
            : unit(add([q.a[0] * y, q.a[1] * y, q.a[2] * y], q.b, -x))
        if (cap && !skirt)
          this.vert(P, N, end ? hue(end) : col, tone, sd, X, Y, 0, ao * (q.ao ?? 1), kinds.grain, -99, 99)
        else
          this.vert(
            P,
            N,
            col,
            tone * (q.f ?? 1),
            sd,
            shift + run[j] + out,
            at + (d / l) * face[e],
            rim * (l / 2 - b),
            ao * (q.ao ?? 1),
            kind,
            shift,
            shift + L
          )
        return l
      }
      for (let e = 0; e < m; e++) {
        for (const g of [0, 1, 2]) put(e, g, g === 1 ? 1 : 0, v)
        v += face[e]
      }
      put(0, 0, 0, v)
      return base
    }
    const cap = (j, s) => {
      const base = ring(j, 0, s),
        q = frames[j],
        mid = this.vert(
          q.p,
          [tan[j][0] * s, tan[j][1] * s, tan[j][2] * s],
          end ? hue(end) : col,
          tone,
          sd,
          0,
          0,
          Math.min(q.w, q.h) * 0.4,
          ao * (q.ao ?? 1),
          kinds.grain,
          -99,
          99
        )
      // Only at a square corner do two insets meet in one point.
      for (let i = 0; i < W - 1; i++)
        if (i % 3 < 2 || m > 4)
          s > 0 !== flip ? this.i.push(mid, base + i, base + i + 1) : this.i.push(mid, base + i + 1, base + i)
      return ring(j, 0, s, true)
    }
    const b = Math.min(bevel, frames[0].w * 0.3, frames[0].h * 0.3)
    if (caps & 1) rows.push(cap(0, -1))
    for (let j = 0; j < n; j++)
      rows.push(ring(j, j === 0 && caps & 1 ? b : j === n - 1 && caps & 2 ? -b : 0, 0))
    if (caps & 2) rows.push(cap(n - 1, 1))
    for (let j = 1; j < rows.length; j++)
      for (let i = 0; i < W - 1; i++) {
        const A = rows[j - 1] + i,
          B = rows[j] + i
        flip ? this.i.push(A, B + 1, A + 1, A, B, B + 1) : this.i.push(A, A + 1, B + 1, A, B + 1, B)
      }
    return this
  }
  // A straight timber between two points; `up` names the direction of h.
  beam(c, p, q, w, h, up = [0, 1, 0], o = {}) {
    const t = unit(sub(q, p)),
      a = unit(cross(up, t)),
      b = cross(t, a),
      m = o.steps || 2
    return this.sweep(
      c,
      range(m, i => ({ p: lerp(p, q, i / (m - 1)), a, b, w, h })),
      o
    )
  }
  tube(c, pts, radius, { seg = 8, kind = 0, caps = 3, f = 1, ao = 1, seed } = {}) {
    const n = pts.length,
      R = typeof radius === 'function' ? radius : () => radius,
      sd = seed ?? this.r(),
      col = hue(c),
      shift = this.r() * 29,
      base = this.size
    let u = null,
      run = 0
    const total = pts.reduce((s, p, i) => (i ? s + Math.hypot(...sub(p, pts[i - 1])) : 0), 0),
      tan = pts.map((_, j) => unit(sub(pts[Math.min(n - 1, j + 1)], pts[Math.max(0, j - 1)])))
    for (let j = 0; j < n; j++) {
      const t = tan[j]
      u = u || (Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])
      u = unit(add(u, t, -dot(u, t)))
      const w = cross(t, u),
        r = R(j / (n - 1))
      if (j) run += Math.hypot(...sub(pts[j], pts[j - 1]))
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * tau,
          N = add([u[0] * Math.cos(a), u[1] * Math.cos(a), u[2] * Math.cos(a)], w, Math.sin(a))
        this.vert(
          add(pts[j], N, r),
          N,
          col,
          f,
          sd,
          shift + run,
          kind === kinds.rope ? i / seg : a * r,
          9,
          ao,
          kind,
          shift - (caps ? 0 : 9),
          shift + total + (caps ? 0 : 9)
        )
        if (i && j) {
          const e = base + j * (seg + 1) + i,
            q = seg + 1
          this.i.push(e - q - 1, e - q, e, e - q - 1, e, e - 1)
        }
      }
    }
    for (const e of [0, 1])
      if (caps & (e + 1)) {
        const j = e ? n - 1 : 0,
          t = tan[j],
          N = e ? t : [-t[0], -t[1], -t[2]],
          r = R(e),
          h = this.vert(
            add(pts[j], N, r * 0.22),
            N,
            col,
            f,
            sd,
            0,
            0,
            r,
            ao,
            kind === kinds.rope ? kind : kinds.grain,
            -99,
            99
          )
        for (let i = 0; i <= seg; i++) {
          const o = (base + j * (seg + 1) + i) * 3,
            P = [this.p[o], this.p[o + 1], this.p[o + 2]],
            q = unit(add(N, [this.n[o], this.n[o + 1], this.n[o + 2]], 0.5)),
            v = this.vert(
              P,
              q,
              col,
              f,
              sd,
              Math.cos((i / seg) * tau) * r,
              Math.sin((i / seg) * tau) * r,
              0,
              ao,
              kind === kinds.rope ? kind : kinds.grain,
              -99,
              99
            )
          if (i) e ? this.i.push(h, v - 1, v) : this.i.push(h, v, v - 1)
        }
      }
    return this
  }
  // Turns of rope around an upright post, lying close to one another.
  coil(c, x, y, z, r, thick, turns, { seg = 7, start = 0, pitch = 1.86, squash = 1, ...o } = {}) {
    const n = Math.ceil(turns * 18)
    return this.tube(
      c,
      range(n + 1, i => {
        const a = start + (i / n) * turns * tau,
          k = 1 + 0.012 * Math.sin(a * 2.3)
        return [
          x + Math.cos(a) * r * k,
          y + (i / n) * turns * thick * pitch + 0.02 * Math.sin(a * 1.7),
          z + Math.sin(a) * r * k * squash
        ]
      }),
      thick,
      { seg, kind: kinds.rope, ...o }
    )
  }
  // The low round head of a wooden peg or an iron nail.
  stud(c, p, n, r, { high = 0.45, kind = kinds.iron, f = 1, seg = 7 } = {}) {
    n = unit(n)
    const u = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
      w = cross(n, u),
      sd = this.r(),
      col = hue(c),
      rows = [
        [1, -0.25, 0.25],
        [0.86, 0.55 * high, 0.7]
      ],
      base = this.size
    for (const [k, h, t] of rows)
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * tau,
          q = add([u[0] * Math.cos(a), u[1] * Math.cos(a), u[2] * Math.cos(a)], w, Math.sin(a))
        this.vert(
          add(add(p, q, r * k), n, r * h),
          unit(add([q[0] * (1 - t), q[1] * (1 - t), q[2] * (1 - t)], n, t)),
          col,
          f,
          sd,
          Math.cos(a) * r,
          Math.sin(a) * r,
          0,
          1,
          kind,
          -99,
          99
        )
      }
    const top = this.vert(add(p, n, r * high), n, col, f * 1.08, sd, 0, 0, r, 1, kind, -99, 99),
      q = seg + 1
    for (let i = 1; i <= seg; i++) {
      this.i.push(
        base + i - 1,
        base + i,
        base + q + i,
        base + i - 1,
        base + q + i,
        base + q + i - 1,
        top,
        base + q + i - 1,
        base + q + i
      )
    }
    return this
  }
  geometry() {
    const g = new T.BufferGeometry(),
      n = this.size,
      N = new Int8Array(n * 4)
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++) N[i * 4 + k] = Math.round(127 * clamp(this.n[i * 3 + k], -1, 1))
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new T.BufferAttribute(N, 4, true))
    g.setAttribute('tone', new T.Float32BufferAttribute(this.t, 4))
    g.setAttribute('info', new T.Float32BufferAttribute(this.s, 4))
    g.setAttribute('piece', new T.Float32BufferAttribute(this.k, 3))
    g.setIndex(new T.BufferAttribute(n > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1))
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}
