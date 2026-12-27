import { gateSight } from '#game/world/camera/foliage.mjs'
// Shared parts of the kitchen garden: placement read off the painting,
// leaf sheets, bamboo and rope skins, and one gouache-like light for all.
// No textures, files or random clock; the wind is the game's own field.
import * as T from '#three/three.module.js'
import { fieldGLSL, shadowVert, shadowFrag, shaded } from '#game/world/lighting/landscape-shader.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { ramp as palette } from '#game/world/trees/colour-ramp.mjs'
// The set is drawn in art units; the kitten is K times its own rig units.
const rig = v => (v * K).toFixed(4)
const S = Math.sin,
  C = Math.cos,
  PI = Math.PI
export const tau = PI * 2,
  G = 1.65,
  plot = { x: -53.4, z: -49.65, a: 22.6, b: 19.8, n: 3.1 }
export const mix = (a, b, t) => a + (b - a) * t,
  clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  smooth = (a, b, t) => ((t = clamp((t - a) / (b - a), 0, 1)), t * t * (3 - 2 * t))
export function dice(seed) {
  let s = seed >>> 0
  return (a = 1, b) => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296
    return b === undefined ? r * a : a + (b - a) * r
  }
}
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  sub = (a, b) => add(a, b, -1),
  mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const size = a => Math.hypot(...a),
  norm = a => mul(a, 1 / (size(a) || 1)),
  lerp = (a, b, t) => add(mul(a, 1 - t), b, t)
// Axes of the calibrated overview: right, up and towards the camera.
export const view = { right: [0.669, 0, 0.743], up: [0.308, 0.91, -0.2775], near: [-0.676, 0.4147, 0.609] }
export const metric = (x, z) =>
  (Math.abs((x - plot.x) / plot.a) ** plot.n + Math.abs((z - plot.z) / plot.b) ** plot.n) ** (1 / plot.n)

// ---- leaf sheets -----------------------------------------------------
const tip = (s, p, q) => Math.max(0.014, Math.max(0, 1 - s ** p) ** q)
const shapes = {
  heart: {
    w: t => (t < 0.3 ? 0.4 + 0.6 * S(((t / 0.3) ** 0.62 * PI) / 2) : tip((t - 0.3) / 0.7, 1.6, 1.08)),
    y: (a, t) => (1 - t) ** 4 * (-0.21 * S(PI * a ** 0.8) - 0.05 * a ** 2)
  },
  broad: {
    w: t =>
      (t < 0.33 ? 0.34 + 0.66 * S(((t / 0.33) ** 0.58 * PI) / 2) : tip((t - 0.33) / 0.67, 2.25, 0.86)) *
      (1 + 0.03 * C(t * 19)),
    y: (a, t) => (1 - t) ** 4 * (-0.23 * S(PI * a ** 0.8) - 0.06 * a ** 2)
  },
  spoon: {
    w: t => (0.15 + 0.85 * smooth(0.08, 0.64, t)) * (t < 0.62 ? 1 : tip((t - 0.62) / 0.38, 2.3, 0.54))
  },
  petal: { w: t => (0.24 + 0.76 * smooth(0, 0.6, t)) * (t < 0.64 ? 1 : tip((t - 0.64) / 0.36, 2.4, 0.52)) },
  star: { w: t => (0.4 + 0.6 * smooth(0, 0.46, t)) * (t < 0.46 ? 1 : tip((t - 0.46) / 0.54, 1.9, 0.8)) },
  lance: { w: t => 0.14 + 0.86 * S(PI * Math.min(1, t ** 0.72)) ** 0.9 * (1 - 0.1 * t) - 0.13 * t }
}
// Leaf mesh kinds, read by the shader.
export const L = { green: 0, bean: 1, vine: 2, trumpet: 3, stem: 4, small: 5, daisy: 6, grass: 7, disc: 8 }
const joint = 0.34
class Skin {
  constructor() {
    this.p = []
    this.n = []
    this.g = []
    this.t = []
    this.i = []
  }
  get size() {
    return this.p.length / 3
  }
  vert(p, n, g, t) {
    this.p.push(...p)
    this.n.push(...n)
    this.g.push(...g)
    this.t.push(...t)
  }
  // Rings along a path with parallel transport; radii and marks per ring.
  rings(path, radii, segs, row) {
    const k = this.size,
      m = path.length
    let N = null,
      run = 0
    for (let j = 0; j < m; j++) {
      const a = path[Math.max(0, j - 1)],
        b = path[Math.min(m - 1, j + 1)],
        D = norm(sub(b, a))
      if (!N) N = norm(cross(D, Math.abs(D[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0.2]))
      N = norm(sub(N, mul(D, dot(N, D))))
      const B = cross(D, N)
      if (j) run += size(sub(path[j], path[j - 1]))
      const span = size(sub(b, a)) || 1,
        slope = (radii[Math.min(m - 1, j + 1)] - radii[Math.max(0, j - 1)]) / span
      for (let i = 0; i <= segs; i++) {
        const q = ((i % segs) / segs) * tau,
          o = add(mul(N, C(q)), B, S(q)),
          { g, t } = row(i / segs, run, j, j / (m - 1))
        this.vert(add(path[j], o, radii[j]), norm(add(o, D, -clamp(slope, -3, 3))), g, t)
        if (i && j) {
          const v = k + j * (segs + 1) + i
          this.i.push(v - segs - 2, v - segs - 1, v, v - segs - 2, v, v - 1)
        }
      }
    }
    return this
  }
  geometry() {
    const g = new T.BufferGeometry(),
      f = (k, a, n) => g.setAttribute(k, new T.Float32BufferAttribute(a, n))
    f('position', this.p, 3)
    f('normal', this.n, 3)
    f('guide', this.g, 4)
    f('tint', this.t, 4)
    g.setIndex(this.i)
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}
export class Leaves extends Skin {
  // One leaf: a curled midrib carrying folded, cupped and waved halves. The
  // halves keep separate normals, so the crease stays a drawn line.
  sheet({
    at,
    dir,
    up,
    len,
    wid,
    bend = 0.6,
    twist = 0,
    fold = 0.2,
    cup = 0.25,
    ripple = 0,
    waves = 2.4,
    shape = 'heart',
    n = 9,
    m = 6,
    kind = L.green,
    tone = 0.5,
    occ = 1,
    loose = 1,
    give = 0.6,
    seed = 0,
    side = 0
  }) {
    let A = norm(dir),
      F = norm(sub(up, mul(A, dot(up, A)))),
      W = cross(A, F),
      c = [...at],
      last = 0
    const half = m / 2,
      cols = m + 2,
      k = this.size,
      P = [],
      form = shapes[shape],
      ts = [],
      ph = seed * 40
    for (let j = 0; j <= n; j++) {
      const x = j / n,
        t = mix(x, 0.5 - 0.5 * C(PI * x), n > 8 ? 0.86 : 0.6),
        d = t - last
      last = t
      ts.push(t)
      if (j) {
        const e = bend * d * (shape === 'spoon' ? 0.22 + 2.34 * t * t : 0.45 + 1.1 * t),
          q = twist * d,
          s = side * d
        ;[A, F] = [add(mul(A, C(e)), F, -S(e)), add(mul(F, C(e)), A, S(e))]
        ;[W, F] = [add(mul(W, C(q)), F, S(q)), add(mul(F, C(q)), W, -S(q))]
        ;[A, W] = [add(mul(A, C(s)), W, S(s)), add(mul(W, C(s)), A, -S(s))]
        c = add(c, A, len * d)
      }
      const w = (form.w(t) * wid) / 2
      for (let i = 0; i < cols; i++) {
        const u = i <= half ? i / half - 1 : (i - half - 1) / half,
          a = Math.abs(u),
          X = u * w
        const z =
          -fold * Math.abs(X) -
          (cup * X * X) / (wid * 0.5) +
          ripple * w * S(ph + t * waves * tau + (u > 0 ? 1.7 : 0)) * a ** 2.2
        P.push(add(add(add(c, W, X * (1 - 0.1 * fold * a)), F, z), A, form.y ? form.y(a, t) * len : 0))
      }
    }
    for (let j = 0; j <= n; j++)
      for (let i = 0; i < cols; i++) {
        const lo = i <= half ? 0 : half + 1,
          hi = i <= half ? half : cols - 1,
          o = j * cols
        const du = sub(P[o + Math.min(hi, i + 1)], P[o + Math.max(lo, i - 1)]),
          dv = sub(P[Math.min(n, j + 1) * cols + i], P[Math.max(0, j - 1) * cols + i])
        const t = ts[j],
          u = i <= half ? i / half - 1 : (i - half - 1) / half,
          q = cross(du, dv),
          f = joint + (1 - joint) * t ** 1.2
        this.vert(
          P[o + i],
          size(q) > 1e-9 ? norm(q) : F,
          [u, t, kind, seed],
          [tone, mix(occ * 0.55, 1, smooth(0, 0.7, t)) * mix(1, occ, 0.5), loose * f, give * f]
        )
        if (j && i && i !== half + 1) {
          const v = k + o + i
          this.i.push(v - cols - 1, v - cols, v, v - cols - 1, v, v - 1)
        }
      }
    return this
  }
  stem(
    path,
    r0,
    r1,
    { segs = 5, tone = 0.45, occ = 1, loose = 1, give = 0.6, from = 0, seed = 0, kind = L.stem } = {}
  ) {
    const m = path.length
    return this.rings(
      path,
      path.map((_, j) => mix(r0, r1, j / (m - 1))),
      segs,
      (a, run, j, q) => ({
        g: [a, run, kind, seed],
        t: [tone, occ, loose * joint * mix(from, 1, q), give * joint * mix(from, 1, q)]
      })
    )
  }
  blade(at, dir, len, wid, bend, tone, seed, give = 1) {
    const k = this.size,
      flat = norm([dir[0], 0, dir[2]]),
      W = [-flat[2], 0, flat[0]],
      h = Math.atan2(dir[1], Math.hypot(dir[0], dir[2]))
    let c = [...at]
    for (let j = 0; j <= 3; j++) {
      const t = j / 3,
        a = h - bend * t,
        D = [flat[0] * C(a), S(a), flat[2] * C(a)],
        N = [-flat[0] * S(a), C(a), -flat[2] * S(a)],
        w = wid * 0.5 * (1 - t ** 1.7) + 0.004
      if (j) c = add(c, D, len / 3)
      for (const e of [-1, 1])
        this.vert(
          add(c, W, e * w),
          norm(add(N, W, e * 0.35)),
          [e, t, L.grass, seed],
          [tone, mix(0.45, 1, t), t * t, give * t * t]
        )
      if (j) {
        const v = k + j * 2
        this.i.push(v - 2, v - 1, v + 1, v - 2, v + 1, v)
      }
    }
  }
  // A small seeded dome in the middle of a flower.
  disc(at, axis, r, seed, give, loose) {
    const a = norm(axis),
      x = norm(cross(a, [0.3, 0.2, 1])),
      y = cross(a, x),
      k = this.size,
      f = [loose * joint, give * joint]
    this.vert(add(at, a, r * 0.75), a, [0, 1, L.disc, seed], [0.62, 1, ...f])
    for (const [q, h] of [
      [0.62, 0.55],
      [1, 0]
    ])
      for (let i = 0; i < 8; i++) {
        const o = add(mul(x, C((i / 8) * tau)), y, S((i / 8) * tau))
        this.vert(
          add(add(at, o, r * q), a, r * h),
          norm(add(o, a, 0.8)),
          [i / 8, 1 - q, L.disc, seed],
          [0.4 + 0.2 * (1 - q), 1, ...f]
        )
      }
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8
      this.i.push(k, k + 1 + i, k + 1 + j, k + 1 + i, k + 9 + i, k + 9 + j, k + 1 + i, k + 9 + j, k + 1 + j)
    }
  }
}

// ---- bamboo, rope, fruit and stones ----------------------------------
export const M = { peg: 0, bamboo: 1, rope: 2, gourd: 3, stone: 4, clod: 5, pod: 6 }
export class Solids extends Skin {
  // Bamboo along a dense path: swollen joints, waisted sections, round cuts.
  cane(
    path,
    r0,
    r1 = r0,
    {
      segs = 8,
      nodes = 1.9,
      first = 0.8,
      kind = M.bamboo,
      tone = 0.5,
      occ = 1,
      seed = 0,
      caps = [1, 1],
      dirt = 0
    } = {}
  ) {
    const at = [0]
    for (let j = 1; j < path.length; j++) at.push(at[j - 1] + size(sub(path[j], path[j - 1])))
    const all = at[at.length - 1],
      marks = at.map(s => [s, 1, 0]),
      knots = []
    for (let s = first; s < all - 0.25; s += nodes * (0.86 + 0.28 * Math.abs(S(s * 7.3 + seed * 50))))
      knots.push(s)
    for (const s of knots) {
      for (let q = marks.length; q--;)
        if (Math.abs(marks[q][0] - s) < 0.24 && marks[q][0] > 0 && marks[q][0] < all) marks.splice(q, 1)
      for (const [d, f, m] of r0 < 0.2
        ? [
            [-0.06, 1.03, 0],
            [0, 1.16, 1],
            [0.06, 1.02, 0.1]
          ]
        : [
            [-0.2, 1, 0],
            [-0.055, 1.13, 0.35],
            [0, 1.02, 1],
            [0.055, 1.1, 0.35],
            [0.2, 0.985, 0]
          ])
        if (s + d > 0 && s + d < all) marks.push([s + d, f, m])
    }
    marks.sort((a, b) => a[0] - b[0])
    const pos = s => {
      let j = 1
      while (j < at.length - 1 && at[j] < s) j++
      return lerp(path[j - 1], path[j], clamp((s - at[j - 1]) / (at[j] - at[j - 1] || 1), 0, 1))
    }
    const p = [],
      r = [],
      info = [],
      put = (q, rad, node, cut, s) => {
        p.push(q)
        r.push(rad)
        info.push([node, cut, s])
      }
    const D0 = norm(sub(path[1], path[0])),
      D1 = norm(sub(path[path.length - 1], path[path.length - 2]))
    const ends = [
      [0.3, 0.02],
      [0.24, 0.55],
      [0.12, 0.86]
    ]
    if (caps[0]) for (const [d, f] of ends) put(add(path[0], D0, -d * r0), r0 * f, 0, 1, 0)
    for (const [s, f, m] of marks) put(pos(s), mix(r0, r1, s / all) * f, m, 0, s)
    if (caps[1])
      for (const [d, f] of [...ends].reverse()) put(add(path[path.length - 1], D1, d * r1), r1 * f, 0, 1, all)
    return this.rings(p, r, segs, (a, run, j) => ({
      g: [a, info[j][2] + seed * 37, kind, seed],
      t: [tone, occ * (dirt ? mix(0.45, 1, smooth(0, dirt, info[j][2])) : 1), info[j][0], info[j][1]]
    }))
  }
  rod(a, b, r0, r1, o = {}) {
    const n = o.steps || 1,
      bow = o.bow || [0, 0, 0]
    return this.cane(
      Array.from({ length: n + 1 }, (_, i) => add(lerp(a, b, i / n), bow, S((PI * i) / n))),
      r0,
      r1,
      o
    )
  }
  cord(path, r, seed, tone = 0.5, segs = 4, occ = 1) {
    return this.rings(
      path,
      path.map(() => r),
      segs,
      (a, run) => ({ g: [a, run + seed * 9, M.rope, seed], t: [tone, occ, 0, 0] })
    )
  }
  // One turn of rope in the plane of two half axes.
  loop(c, x, y, r, seed, tone, n = 14) {
    return this.cord(
      Array.from({ length: n + 1 }, (_, i) => add(add(c, x, C((i / n) * tau)), y, S((i / n) * tau))),
      r,
      seed,
      tone,
      5
    )
  }
  // Ribbed pumpkin with a dimpled crown and its own dry stalk.
  gourd(c, R, H, axis, ribs, seed) {
    const a = norm(axis),
      x = norm(cross(a, [0.2, 0.1, 1])),
      z = cross(x, a),
      per = 6,
      cols = ribs * per,
      rows = 19,
      k = this.size,
      P = []
    const f = (i, j) => {
      const q = (i / cols) * tau,
        o = (j / rows) * PI,
        rib = Math.abs(S((i / per) * PI)),
        wob = 1 + 0.03 * S(Math.floor((i % cols) / per) * 2.4 + seed * 20) * rib
      const rad = R * wob * Math.max(0, S(o)) ** 0.72 * (0.87 + 0.13 * rib ** 0.6),
        y =
          H *
          (C(o) * (1 + 0.05 * rib) -
            0.34 * Math.exp(-((o / 0.42) ** 2)) +
            0.12 * Math.exp(-(((PI - o) / 0.5) ** 2)))
      return [add(add(add(c, x, rad * C(q)), z, rad * S(q)), a, y), rib]
    }
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) P.push(f(i, j))
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const w = cols + 1,
          g = (jj, ii) => P[jj * w + ((ii + cols) % cols)][0],
          [p, rib] = P[j * w + i]
        let q = cross(
          sub(g(Math.min(rows, j + 1), i), g(Math.max(0, j - 1), i)),
          sub(g(j, i + 1), g(j, i - 1))
        )
        if (size(q) < 1e-7) q = mul(a, j ? -1 : 1)
        q = norm(q)
        if (dot(q, sub(p, c)) < 0) q = mul(q, -1)
        this.vert(
          p,
          q,
          [i / per, j / rows, M.gourd, seed],
          [0.5, mix(1, 0.42, smooth(0.55, 1, j / rows)), rib, 0]
        )
        if (i && j) {
          const v = k + j * w + i
          this.i.push(v - w - 1, v, v - w, v - w - 1, v - 1, v)
        }
      }
    const top = add(c, a, H * 0.62),
      lean = norm(add(a, x, 0.5))
    const stalk = [
      top,
      add(top, a, H * 0.28),
      add(add(top, a, H * 0.52), lean, H * 0.08),
      add(add(top, a, H * 0.66), x, H * 0.24)
    ]
    return this.rings(stalk, [R * 0.17, R * 0.095, R * 0.085, R * 0.115], 7, (u, run, j) => ({
      g: [u * 3, run, M.pod, seed],
      t: [0.42 + 0.1 * j, 1, 0, 0]
    }))
  }
  // A squashed, slightly faceted lump: pebbles and clods.
  lump(c, r, flat, kind, tone, seed, rnd) {
    const k = this.size,
      rows = 4,
      cols = 7,
      w = cols + 1,
      P = [],
      turn = rnd(tau),
      bump = Array.from({ length: rows * cols + cols }, () => rnd(0.8, 1.16))
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const o = (j / rows) * PI * 0.62,
          q = ((i % cols) / cols) * tau + turn,
          b = j ? bump[j * cols + (i % cols)] : 1
        P.push(
          add(c, [
            r * S(o) * C(q) * b * 1.12,
            r * flat * (C(o) - 0.2) * (j ? mix(1, b, 0.5) : 1),
            r * S(o) * S(q) * b * 0.9
          ])
        )
      }
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const g = (a, b) => P[a * w + ((b + cols) % cols)]
        let q = j
          ? cross(sub(g(Math.min(rows, j + 1), i), g(j - 1, i)), sub(g(j, i + 1), g(j, i - 1)))
          : [0, 1, 0]
        if (q[1] < 0) q = mul(q, -1)
        if (size(q) < 1e-8) q = [0, 1, 0]
        this.vert(
          P[j * w + i],
          norm(q),
          [i / cols, j / rows, kind, seed],
          [tone, mix(1, 0.45, j / rows), 0, 0]
        )
        if (i && j) {
          const v = k + j * w + i
          this.i.push(v - w - 1, v, v - w, v - w - 1, v - 1, v)
        }
      }
  }
}

// ---- light -----------------------------------------------------------
export const ramp = rows => palette(rows.flat())
const motion = `
 // The kitten parts loose leaves, then the shared turf springs swing them
 // back. Everything follows the focus and the turf map, nothing is stored.
 vec3 nudge(vec3 p){
  vec2 d=p.xz-focusAt.xz;float r=length(d),h=p.y-focusAt.y;
  float k=(1.-smoothstep(${rig(0.3)},${rig(1.22)},r))*(1.-smoothstep(${rig(1)},${rig(1.7)},h))*smoothstep(-1.2,-.1,h);
  vec4 f=footprint(p.xz);float low=1.-smoothstep(1.6,5.4,p.y-${G});
  return vec3(d/max(r,.06)*k*${rig(0.5)}+f.xy*${rig(0.38)}*low,k*mix(-.75,.4,smoothstep(${rig(0.43)},${rig(1.05)},h))-f.z*${rig(0.12)}*low).xzy;
 }
 vec3 gustOn(vec3 p,float give,float flap,float seed){
  float g=windStrength(p.xz),t=groundWind.w;vec2 a=groundWind.xy;
  p.xz+=a*g*give*(.17+.17*sin(t*1.75+p.x*.33+p.z*.26))+vec2(-a.y,a.x)*g*give*.11*sin(t*2.4+p.x*.41-p.z*.3);
  p.y-=give*(g*.05+.20*climateState.y+.07*weatherPass.y*(1.+sin(airDrift.z*7.3+seed*50.)));
  // One direction for a whole leaf: its two halves must never part.
  return p+vec3(a.x*.4,1.,a.y*.4)*flap*give*g*.12*sin(t*4.7+seed*6.2832);
 }
`
export const paintGLSL = rows => `
 ${gateSight}
 uniform vec3 hue[${rows * 6}];
 vec3 dye(float row,float t){
  t=clamp(t,0.,.9999)*5.;int i=int(t),k=int(row+.5)*6+i;
  return mix(hue[k],hue[k+1],fract(t));
 }
 // Clears only the sight line to the kitten and whatever touches the lens.
 float sightCut(vec3 p){
  if(isOrthographic)return 0.;
  vec4 a=viewMatrix*vec4(p,1.),b=viewMatrix*vec4(focusAt+vec3(0.,${rig(1.25)},0.),1.);
  float t=a.z/min(-.01,b.z),d=length(a.xy-t*b.xy)/max(.2,t);
  // The margin in front of the kitten is a length. As a share of the lens
  // distance it grew to ten units and left whole trellises standing there.
  float cut=max(ringSight(a.xyz),smoothstep(${rig(0.18)},${rig(0.98)},a.z-b.z)*(1.-smoothstep(${rig(1.25)},${rig(2.2)},d)));
  float room=smoothstep(${rig(2)},${rig(8.25)},-b.z);
  // Clear an entire flower head at lens distance, retaining nearby plants
  // when the photographer deliberately moves in for a close-up.
  return max(cut,1.-smoothstep(.46+${rig(2.18)}*room,1.3+${rig(3.63)}*room,-a.z))*(1.-smoothstep(30.,90.,overlook));
 }
 void clearSight(vec3 p,vec2 leaf,float seed){if(drawnBack(sightCut(p),leaf,seed))discard;}
 // Canes and other solid parts wear away in patches of their own size.
 void clearSight(vec3 p){clearSight(p,vec2(0.,.2+.6*noise2d(p.xz*1.3+p.y*.9)),0.);}
 vec3 eyeRay(vec3 p){return isOrthographic?normalize(vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2])):normalize(cameraPosition-p);}
 vec3 finish(vec3 c,vec3 p,float up,float shadow,float snow){
  c*=1.-.17*climateState.x;
  float cap=smoothstep(.12,.72,up+.62*(noise2d(p.xz*1.7+p.y*.9)-.5))*snow;
  c=mix(c,mix(c,vec3(.33,.37,.33),.34),climateState.y);
  c=mix(c,mix(vec3(.47,.58,.72),vec3(.83,.87,.91),.35+.65*shadow),climateState.y*cap*.92);
  return airlight(dayLight(c,p.xz,mix(.66,1.,shadow)),p);
 }
`
const caster = `
 #include <common>
 #include <packing>
 void main(){gl_FragColor=packDepthToRGBA(gl_FragCoord.z);}`
// body defines void place(out vec3 p,out vec3 n) and fills its varyings.
export function painted(u, colours, body, fragment, side = T.DoubleSide) {
  const own = { ...u, hue: ramp(colours) },
    shared = fieldGLSL + motion
  const mat = shaded(
    own,
    shadowVert +
      shared +
      'varying vec3 vPos,vNor;\n' +
      body +
      `
 void main(){
  vec3 p,n;place(p,n);vPos=p;vNor=n;
  vec4 worldPosition=vec4(p,1.);
  vec3 transformedNormal=mat3(viewMatrix)*n;
  gl_Position=projectionMatrix*viewMatrix*worldPosition;
  // Thin sheets look up their shadow a little nearer to the sun.
  worldPosition.xyz+=sunVector*.13;
  #include <shadowmap_vertex>
 }`,
    shadowFrag + fieldGLSL + paintGLSL(colours.length) + 'varying vec3 vPos,vNor;\n' + fragment,
    { side }
  )
  mat.forceSinglePass = true
  const depth = new T.ShaderMaterial({
    uniforms: own,
    side,
    vertexShader:
      shared +
      'varying vec3 vPos,vNor;\n' +
      body +
      `
 void main(){vec3 p,n;place(p,n);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: caster
  })
  return { mat, depth }
}
export function mesh(parent, geometry, { mat, depth }, name, cast = true) {
  const m = new T.Mesh(geometry, mat)
  m.name = name
  m.castShadow = cast
  m.receiveShadow = true
  m.customDepthMaterial = depth
  m.matrixAutoUpdate = false
  geometry.boundingSphere.radius += 2
  parent.add(m)
  return m
}
const varyings = `varying vec4 vGuide,vTint;
`
const leafBody =
  'attribute vec4 guide,tint;\n' +
  varyings +
  `
 void place(out vec3 p,out vec3 n){
  float stem=step(3.5,guide.z)*step(guide.z,4.5);
  p=gustOn(position,tint.w,(1.-stem)*guide.y*guide.y,guide.w);
  p+=nudge(position)*tint.z;p.y=max(p.y,min(position.y,${G}+.06));
  n=normal;vGuide=guide;vTint=tint;}`
export const leafRows = [
  ['#17391f', '#2f5f2d', '#527f35', '#86a642', '#bcc951', '#e7e683'],
  ['#ad560c', '#d9830f', '#efa414', '#f8bd20', '#fbd03e', '#fdea92'],
  ['#2c481b', '#4c7225', '#739833', '#9cba48', '#c4d66a', '#e4ea9c'],
  ['#3a2509', '#76400c', '#b3650f', '#d98d18', '#f0b234', '#fbd670'],
  ['#5f3d10', '#96611a', '#c08c24', '#dcb033', '#eccb58', '#f7e79c']
]
const leafFragment =
  varyings +
  `
 void main(){
  float kind=floor(vGuide.z+.5),u=vGuide.x,t=vGuide.y,seed=vGuide.w,au=abs(u);
  clearSight(vPos,vec2(u,t),seed);
  vec3 n=normalize(vNor),eye=eyeRay(vPos);float back=step(dot(n,eye),0.);n*=1.-2.*back;
  float sm=getShadowMask(),ndl=dot(n,sunVector),fw=max(fwidth(u),fwidth(t)*1.6),near=1.-smoothstep(.05,.40,fw);
  float open=vTint.y,row=0.,tone;vec3 c;
  bool stem=kind==4.,petal=kind==3.||kind==6.,grass=kind==7.;
  float wash=noise2d(vec2(u*1.5+seed*61.,t*2.4-seed*37.)),hair=noise2d(vec2(u*9.+seed*83.,t*2.1+seed*19.));
  // Three flat washes with wandering edges: shade, body colour and sun.
  float body=smoothstep(-.32,.22,ndl+.24*(wash-.5)),sunny=smoothstep(.45,.70,ndl*mix(.36,1.,sm)+.34*(wash-.5)+.12*(t-.5));
  tone=vTint.x-.33+.17*body+.32*sunny*mix(.30,1.,sm)-.10*(1.-sm)-.36*(1.-open);
  if(stem){
   row=2.;tone=vTint.x-.16+.34*smoothstep(-.4,.9,ndl)*mix(.5,1.,sm)-.3*(1.-open)+.08*(noise2d(vec2(u*6.,t*2.+seed*9.))-.5);
   c=dye(row,tone);
  }else if(kind==8.){
   c=dye(3.,vTint.x+.25*ndl-.12*(1.-sm)+.3*(noise2d(vPos.xz*17.+vPos.y*13.)-.5)*near);
  }else if(petal){
   float trumpet=1.-step(4.5,kind);
   tone=.40+.30*smoothstep(-.35,.75,ndl)*mix(.55,1.,sm)+.20*smoothstep(.1,.8,t)-.30*(1.-smoothstep(0.,mix(.30,.42,trumpet),t));
   tone+=near*(.12*(hair-.5)+.10*(wash-.5)+.13*smoothstep(.78,.96,au))-.07*(1.-sm)-.1*back;
   float ray=abs(fract(u*2.5+.5)-.5);tone-=near*.13*(1.-smoothstep(.02,.11+fw,ray))*(1.-smoothstep(.35,.85,t));
   tone-=.10*(1.-smoothstep(.02,.10+fw,au))*(1.-smoothstep(.3,.9,t));
   c=dye(1.,tone);
  }else if(grass){
   tone=vTint.x-.24+.44*t+.10*body+.12*sunny-.10*(1.-sm)+.1*(seed-.5);
   c=dye(0.,tone);
  }else{
   float small=step(4.5,kind);
   // Lift the deepest shade first, so veins and strokes still land on top.
   float deep=tone-.19;tone=.19+.5*(deep+sqrt(deep*deep+.008))+.13*(fract(seed*17.3)-.5)*(1.-smoothstep(-.1,.12,deep));
   tone+=near*(.12*(wash-.5)+.11*(hair-.5))*(1.-.5*small)+.05*(seed-.5);
   tone-=.10*(1.-smoothstep(0.,.42,t));
   // The light half and the dark half of a creased leaf.
   float turned=sign(fract(seed*5.7)-.5);
   tone-=.085*(1.-small)*smoothstep(-.01,.03+fw,u*turned)*(.45+1.1*wash)-.02;
   // Pigment pools inside a pale, slightly thick margin.
   float rim=smoothstep(.885-fw*.4,.945,au);
   tone+=mix(.03,kind==1.?.10:.14,near)*rim*(1.-small)*(.45+.55*body)-near*.09*smoothstep(.60,.86,au)*(1.-rim)*(1.-small);
   float rib=1.-smoothstep(.022+.035*(1.-t),.05+.045*(1.-t)+fw,au);
   tone+=rib*(.15*near+.03)*(1.-.45*t)*(1.-.6*small);
   float count=kind==1.?4.6:kind==2.?4.2:6.,lean=kind==1.?1.15:kind==2.?1.5:.95;
   float line=abs(fract(t*count-au*lean+.12*(wash-.5)+.17*step(0.,u))-.5),w=fwidth(t)*count+fwidth(au)*lean;
   float vein=(1.-smoothstep(.008,.055+w,line))*smoothstep(.03,.16,au)*(1.-smoothstep(.72,.95,au))*(1.-small);
   tone+=near*near*vein*(kind==2.?.12:.045)*(.45+.9*hair);
   tone-=near*near*.05*(1.-smoothstep(.05,.17+w,abs(line-.11)))*(1.-small)*smoothstep(.05,.2,au);
   // Up close, dry brush marks follow the side veins out to the margin.
   float close=1.-smoothstep(.006,.035,fw),lane=t*count-au*lean;
   tone+=close*(.13*(noise2d(vec2(lane*7.+seed*23.,au*3.2+step(0.,u)*9.))-.5)+.08*(noise2d(vec2(lane*19.+seed*7.,au*7.))-.5));
   tone-=close*.10*smoothstep(.80,.90,noise2d(vec2(u*5.+seed*71.,t*9.+seed*13.)));
   c=dye(0.,tone);
   c=mix(c,c*vec3(.90,1.,.84)+vec3(.012,.022,.004),back*.7);
   // Cool deep shade, sap-yellow where light soaks through thin tissue.
   c=mix(c,c*vec3(.86,1.03,1.05),(1.-body)*.5);
   c*=1.+.42*vec3(.62,.60,.05)*sunny*sm*wash;
   float drop=smoothstep(.55,.8,noise2d(vPos.xz*2.7+seed*30.))*climateState.x;
   vec3 hv=normalize(sunVector+eye);
   c+=vec3(.20,.23,.17)*(pow(max(0.,dot(n,hv)),34.)*.55*sm+.5*drop*pow(max(0.,n.y),3.)*near)*(1.-climateState.y)*open;
  }
  if(!petal&&kind<7.5){
   float turn=weatherPass.w*(kind==0.?.42:.80)*smoothstep(.05,.6,fract(seed*7.31)+.35*(1.-t)+.3*(wash-.5));
   c=mix(c,dye(4.,tone+.08),turn);
  }
  float through=isOrthographic?0.:pow(clamp(.5-.5*dot(eye,sunVector),0.,1.),3.);
  c*=1.+through*(.35+.65*sm)*lightLevel*(petal?vec3(.45,.30,.06):vec3(.42,.52,.08))*step(.01,1.-float(stem));
  gl_FragColor=vec4(finish(c,vPos,abs(n.y)-.10+.55*(wash-.5)-.30*smoothstep(.55,.95,au),sm,petal?.35:.74),1.);
  #include <colorspace_fragment>
 }`
export const leafPaint = u => painted(u, leafRows, leafBody, leafFragment)
const solidBody =
  'attribute vec4 guide,tint;\n' +
  varyings +
  `
 void place(out vec3 p,out vec3 n){p=position;n=normal;vGuide=guide;vTint=tint;}`
export const solidRows = [
  ['#4a2e16', '#7b532c', '#a57440', '#c69458', '#e2b97a', '#f7deac'],
  ['#4f3218', '#83592e', '#ae7f45', '#cf9e5c', '#e7c17f', '#f9e4b2'],
  ['#54361a', '#855b2c', '#ae8343', '#cfa75f', '#e6c986', '#f6e6ba'],
  ['#8c4710', '#c57318', '#e79522', '#f5ad30', '#fdc651', '#ffe6a0'],
  ['#5a5146', '#827767', '#a69984', '#c5b79e', '#ddd1b8', '#f3ead6'],
  ['#4a3120', '#77502f', '#a37145', '#c49059', '#dbac73', '#edcb9c'],
  ['#38511c', '#5d7c28', '#88a437', '#b3c44c', '#d8db72', '#f1ecaa']
]
const solidFragment =
  varyings +
  `
 void main(){
  clearSight(vPos);
  float kind=floor(vGuide.z+.5),a=vGuide.x,run=vGuide.y,seed=vGuide.w,open=vTint.y,node=vTint.z,cut=vTint.w;
  vec3 n=normalize(vNor),eye=eyeRay(vPos);n*=dot(n,eye)<0.?-1.:1.;
  float sm=getShadowMask(),ndl=dot(n,sunVector),px=max(length(dFdx(vPos)),length(dFdy(vPos))),near=1.-smoothstep(.02,.16,px);
  float body=smoothstep(-.35,.45,ndl),tone=vTint.x-.27+.23*body+.24*smoothstep(.30,.72,ndl*mix(.35,1.,sm))-.09*(1.-sm)-.38*(1.-open);
  float edge=pow(1.-abs(dot(n,eye)),2.4);vec3 c;
  if(kind<1.5){
   // Long dry strokes, a burnt line under each joint, a pale bloom above.
   float ring=a*tau_,streak=noise2d(vec2(cos(ring)*2.3+seed*41.,run*.55+sin(ring)*2.3)),hair=noise2d(vec2(a*34.+seed*17.,run*1.3));
   tone+=.20*(streak-.5)+near*.17*(hair-.5)-.13*edge;
   float line=smoothstep(.55,.98,node);tone-=.26*line;tone+=.10*smoothstep(.12,.34,node)*(1.-smoothstep(.45,.7,node));
   float split=1.-smoothstep(.0,.045+px*.5,abs(fract(a+seed*3.)-.5+.035*(noise2d(vec2(run*1.3,seed*9.))-.5)));
   tone-=near*.26*split*step(.52,fract(seed*13.))*smoothstep(.35,.6,noise2d(vec2(run*.6,seed*31.)));
   float blot=smoothstep(.62,.80,noise2d(vPos.xz*1.9+vPos.y*1.4+seed*9.));tone-=.13*blot;
   if(cut>.5){tone=.60+.18*ndl*sm-.10*(1.-sm)+.10*(noise2d(vPos.xz*9.)-.5);}
   c=dye(kind,tone);
   c=mix(c,c*vec3(.80,.98,.74),.55*smoothstep(.55,.8,noise2d(vec2(run*.5+seed*13.,a*3.)))*(1.-cut));
   float moss=(1.-smoothstep(.25,1.7,vPos.y-${G}))*smoothstep(.42,.66,noise2d(vPos.xz*1.3+vPos.y));
   c=mix(c,vec3(.09,.155,.035)*(.6+1.3*body),moss*.55*step(kind,.5));
  }else if(kind<2.5){
   float twist=abs(fract(run*4.4+a*2.)-.5);tone+=.26*smoothstep(.06,.34,twist)-.17+.10*(noise2d(vec2(run*9.,a*7.))-.5)*near;
   c=dye(2.,tone);
  }else if(kind<3.5){
   // Brush strokes run from crown to base over every rib.
   float s=noise2d(vec2(a*9.+seed*13.,run*2.2)),f=noise2d(vec2(a*27.,run*3.6+seed*7.)),rib=node;
   tone=.30+.30*smoothstep(-.45,.75,ndl)*mix(.62,1.,sm)+.20*(rib-.55)+.15*(s-.5)+near*.09*(f-.5)-.30*(1.-open)-.09*edge;
   tone+=.17*smoothstep(.55,.75,ndl*sm+.35*(s-.5))*smoothstep(.55,.9,rib);
   tone-=.17*(1.-smoothstep(.0,.42,rib))+.12*(1.-smoothstep(.03,.17,run));
   c=dye(3.,tone);c=mix(c,vec3(.20,.24,.03),.42*(1.-smoothstep(.02,.15,run))*s);
   vec3 h=normalize(sunVector+eye);c+=vec3(.30,.24,.15)*pow(max(0.,dot(n,h)),30.)*sm*(.5+climateState.x)*(1.-climateState.y);
  }else if(kind<5.5){
   float p=noise2d(vPos.xz*5.+vPos.y*4.+seed*20.);tone+=.22*(p-.5)+near*.12*(noise2d(vPos.xz*19.+vPos.y*11.)-.5);
   c=dye(kind,tone);
  }else{
   tone+=.10+.16*(noise2d(vec2(a*8.+seed*9.,run*.8))-.5)-.10*edge;c=dye(6.,tone);
  }
  c*=1.-.30*climateState.x*step(kind,2.5);
  c+=vec3(.16,.17,.17)*climateState.x*pow(max(0.,dot(n,normalize(sunVector+eye))),18.);
  gl_FragColor=vec4(finish(c,vPos,n.y,sm,1.),1.);
  #include <colorspace_fragment>
 }`
export const solidPaint = u =>
  painted(u, solidRows, solidBody, 'const float tau_=6.2831853;\n' + solidFragment)
