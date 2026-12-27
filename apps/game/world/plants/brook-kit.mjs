// Parts of the brook flowers: leaf and petal sheets, sword leaves, stems and
// the instanced florets of a hydrangea head, with one paint for each batch.
// The light, the colour ramps and the sight line are the kitchen garden's.
import * as T from '#three/three.module.js'
import { mobile } from '#game/mobile.mjs'
import { foldGLSL } from '#game/world/trees/willow-kit.mjs'
import { wash } from '#game/world/trees/wash.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { earth } from '#game/world/terrain/land.mjs'
import {
  painted,
  mix,
  smooth,
  tau,
  add,
  sub,
  mul,
  dot,
  cross,
  size,
  norm
} from '#game/world/garden/kitchen-kit.mjs'
const S = Math.sin,
  C = Math.cos,
  PI = Math.PI,
  rig = v => (v * K).toFixed(4)
export const kind = { leaf: 0, blade: 1, stem: 2, fall: 3, standard: 4, bud: 5, wood: 6, core: 7 }
export function curve(pts, n) {
  const out = [],
    m = pts.length - 1,
    p = i => pts[Math.max(0, Math.min(m, i))]
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * m,
      k = Math.min(m - 1, Math.floor(x)),
      t = x - k,
      [a, b, c, d] = [p(k - 1), p(k), p(k + 1), p(k + 2)]
    out.push(
      [0, 1, 2].map(
        q =>
          0.5 *
          (2 * b[q] +
            (c[q] - a[q]) * t +
            (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t +
            (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3)
      )
    )
  }
  return out
}
const end = (t, from, p, q) => (t < from ? 1 : Math.max(0, 1 - ((t - from) / (1 - from)) ** p) ** q)
const shapes = {
  ovate: t => (t < 0.42 ? 0.18 + 0.82 * S(((t / 0.42) ** 0.8 * PI) / 2) : end(t, 0.42, 1.7, 0.95)),
  fall: t =>
    (t < 0.3 ? 0.34 + 0.1 * smooth(0, 0.3, t) : 0.44 + 0.56 * smooth(0.3, 0.66, t)) * end(t, 0.66, 2.3, 0.52),
  standard: t => (0.24 + 0.76 * smooth(0, 0.55, t)) * end(t, 0.58, 2.3, 0.58),
  style: t => (0.55 + 0.45 * smooth(0, 0.5, t)) * end(t, 0.66, 2.6, 0.5),
  lance: t => 0.16 + 0.84 * S(PI * Math.min(1, t ** 0.72)) ** 0.9 * (1 - 0.1 * t) - 0.15 * t
}
// The rows 0..n of a skin that are laid. A phone takes `few` of them, always
// with both ends: its leaves run along the very same curves, and the points
// where a butterfly lands do not move.
const laid = (n, few) => {
  const k = mobile ? Math.min(n, few) : n,
    row = new Array(n + 1).fill(-1)
  for (let i = 0; i <= k; i++) row[Math.round((i * n) / k)] = i
  return row
}
// Every vertex knows the point its stem carries (anchor) and how much of that
// point's motion it takes, so a leaf, its stalk and the flower stay joined.
export class Bed {
  constructor() {
    this.p = []
    this.n = []
    this.g = []
    this.t = []
    this.a = []
    this.f = []
    this.i = []
  }
  get size() {
    return this.p.length / 3
  }
  vert(p, n, g, t, a) {
    this.p.push(...p)
    this.n.push(...n)
    this.g.push(...g)
    this.t.push(...t)
    this.a.push(...a)
    this.f.push(...(this.foot || p))
  }
  // A sheet curls away from the face `up`. Its halves keep separate normals,
  // so the crease stays a drawn line. Returns the midrib as [point, normal].
  sheet({
    at,
    dir,
    up,
    len,
    wid,
    bend = 0.6,
    twist = 0,
    side = 0,
    fold = 0.12,
    cup = 0.18,
    ripple = 0,
    waves = 2.2,
    teeth = 0,
    shape = 'ovate',
    n = 9,
    m = 4,
    kind: type = 0,
    tone = 0.5,
    occ = 1,
    seed = 0,
    anchor,
    hold = [1, 1],
    H = 4,
    flap = 0.6,
    floor = false
  }) {
    this.foot = at // winter folds a leaf back to where it grew
    if (mobile) {
      m = 2
      teeth = 0
      wid *= 1.04
    }
    const row = laid(n, n > 12 ? 5 : n > 8 ? 4 : 3)
    let A = norm(dir),
      F = norm(sub(up, mul(A, dot(up, A)))),
      W = cross(A, F),
      c = [...at],
      last = 0
    const half = m / 2,
      cols = m + 2,
      k = this.size,
      P = [],
      ts = [],
      mid = [],
      form = shapes[shape],
      ph = seed * 40
    for (let j = 0; j <= n; j++) {
      const x = j / n,
        t = mix(x, 0.5 - 0.5 * C(PI * x), teeth ? 0.3 : 0.65),
        d = t - last
      last = t
      ts.push(t)
      if (j) {
        const e = bend * d * (0.45 + 1.1 * t),
          q = twist * d,
          s = side * d
        ;[A, F] = [add(mul(A, C(e)), F, -S(e)), add(mul(F, C(e)), A, S(e))]
        ;[W, F] = [add(mul(W, C(q)), F, S(q)), add(mul(F, C(q)), W, -S(q))]
        ;[A, W] = [add(mul(A, C(s)), W, S(s)), add(mul(W, C(s)), A, -S(s))]
        c = add(c, A, len * d)
      }
      mid.push([c, F])
      const saw = teeth && t > 0.12 && t < 0.95 ? 1 + teeth * (j % 2 ? 1 : -1) : 1,
        w = (Math.max(0.014, form(t) * saw) * wid) / 2
      for (let i = 0; i < cols; i++) {
        const u = i <= half ? i / half - 1 : (i - half - 1) / half,
          a = Math.abs(u),
          X = u * w
        const z =
          -fold * Math.abs(X) -
          (cup * X * X) / (wid * 0.5) +
          ripple * w * S(ph + t * waves * tau + (u > 0 ? 1.7 : 0)) * a * a
        const q = add(add(c, W, X * (1 - 0.1 * Math.abs(fold) * a)), F, z)
        if (floor) q[1] = Math.max(q[1], earth(q[0], q[2]) + 0.05 + 0.05 * (1 - a))
        P.push(q)
      }
    }
    const hub = anchor || mid[Math.round(n * 0.5)][0]
    for (let j = 0; j <= n; j++)
      for (let i = 0; i < cols && row[j] >= 0; i++) {
        const lo = i <= half ? 0 : half + 1,
          hi = i <= half ? half : cols - 1,
          o = j * cols,
          t = ts[j]
        const du = sub(P[o + Math.min(hi, i + 1)], P[o + Math.max(lo, i - 1)]),
          dv = sub(P[Math.min(n, j + 1) * cols + i], P[Math.max(0, j - 1) * cols + i]),
          q = cross(du, dv)
        this.vert(
          P[o + i],
          size(q) > 1e-9 ? norm(q) : mid[j][1],
          [i <= half ? i / half - 1 : (i - half - 1) / half, t, type, seed],
          [tone, mix(occ * 0.55, 1, smooth(0, 0.7, t)) * mix(1, occ, 0.5), flap * t * t, H],
          [...hub, mix(hold[0], hold[1], t)]
        )
        if (j && i && i !== half + 1) {
          const v = k + row[j] * cols + i
          this.i.push(v - cols - 1, v - cols, v, v - cols - 1, v, v - 1)
        }
      }
    this.foot = null
    return mid
  }
  // Sword leaf of an iris: upright, a shallow gutter, arching near the tip;
  // `kink` lets a few old ones fold over.
  blade({ at, az, rise, len, wid, bend, kink = 0, twist = 0, tone = 0.5, occ = 1, seed = 0, n = 11 }) {
    const D = [C(az), 0, S(az)],
      X = [-D[2], 0, D[0]],
      rows = []
    let c = [...at]
    for (let j = 0; j <= n; j++) {
      const t = j / n,
        a = rise - bend * t ** 2.1 - kink * smooth(0.56, 0.7, t),
        A = [D[0] * C(a), S(a), D[2] * C(a)],
        N = [-D[0] * S(a), C(a), -D[2] * S(a)],
        q = twist * (1 - 0.4 * t)
      if (j) c = add(c, A, len / n)
      rows.push([
        [...c],
        add(mul(X, C(q)), N, S(q)),
        add(mul(N, C(q)), X, -S(q)),
        Math.max(0.012, wid * 0.5 * (0.6 + 0.4 * smooth(0, 0.3, t)) * (1 - t ** 3) ** 0.9)
      ])
    }
    const hub = rows[Math.round(n * 0.62)][0],
      k = this.size,
      row = laid(n, n > 8 ? 5 : 3)
    this.foot = at
    rows.forEach(([o, W, N, w], j) => {
      if (row[j] < 0) return
      const t = j / n
      for (const e of [-1, 0, 1]) {
        const p = add(add(o, W, e * w), N, e ? 0 : -w * 0.3)
        if (j) p[1] = Math.max(p[1], earth(p[0], p[2]) + 0.05)
        this.vert(
          p,
          norm(add(N, W, -e * 0.34)),
          [e, t, kind.blade, seed],
          [tone, mix(0.34, 1, smooth(0, 0.42, t)) * occ, 0.7 * t * t, len],
          [...hub, t ** 1.5]
        )
        if (j && e > -1) {
          const v = this.size - 1
          this.i.push(v - 4, v - 3, v, v - 4, v, v - 1)
        }
      }
    })
    this.foot = null
    return k
  }
  // Round skin along a path, for stalks, buds, spathes and rootstocks.
  tube(
    path,
    radii,
    {
      segs = 6,
      type = kind.stem,
      tone = 0.45,
      occ = 1,
      seed = 0,
      anchor,
      hold = [0, 1],
      power = 1.5,
      H = 4,
      span = [0, 1]
    } = {}
  ) {
    const k = this.size,
      m = path.length - 1,
      hub = anchor || path[m],
      row = laid(m, m > 7 ? 4 : 3)
    if (mobile) segs = segs > 7 ? 6 : 4
    let N = null
    for (let j = 0; j <= m; j++) {
      const a = path[Math.max(0, j - 1)],
        b = path[Math.min(m, j + 1)],
        D = norm(sub(b, a)),
        q = j / m
      if (!N) N = norm(cross(D, Math.abs(D[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0.2]))
      N = norm(sub(N, mul(D, dot(N, D))))
      if (row[j] < 0) continue
      // A stem in the way closes round its own middle, see greenBody.
      if (mobile) this.foot = path[j]
      const B = cross(D, N),
        slope = (radii[Math.min(m, j + 1)] - radii[Math.max(0, j - 1)]) / (size(sub(b, a)) || 1)
      for (let i = 0; i <= segs; i++) {
        const f = ((i % segs) / segs) * tau,
          o = add(mul(N, C(f)), B, S(f))
        this.vert(
          add(path[j], o, radii[j]),
          norm(add(o, D, -Math.max(-2, Math.min(2, slope)))),
          [i / segs, mix(...span, q), type, seed],
          [tone, occ, 0, H],
          [...hub, mix(...hold, q ** power)]
        )
        if (i && j) {
          const v = k + row[j] * (segs + 1) + i
          this.i.push(v - segs - 2, v - segs - 1, v, v - segs - 2, v, v - 1)
        }
      }
    }
    this.foot = null
  }
  // The dark heart of a flower head closes the gaps between its florets.
  ball(c, r, axis, o) {
    const a = norm(axis),
      n = 7,
      path = Array.from({ length: n }, (_, j) => add(c, a, -r * 0.86 * C((PI * j) / (n - 1))))
    this.tube(
      path,
      path.map((_, j) => Math.max(0.02, r * S((PI * j) / (n - 1)))),
      { segs: 9, type: kind.core, anchor: c, hold: [1, 1], ...o }
    )
  }
  geometry() {
    const g = new T.BufferGeometry(),
      f = (k, a, n) => g.setAttribute(k, new T.Float32BufferAttribute(a, n))
    f('position', this.p, 3)
    f('normal', this.n, 3)
    f('guide', this.g, 4)
    f('tint', this.t, 4)
    f('anchor', this.a, 4)
    f('foot', this.f, 3)
    g.setIndex(this.i)
    g.computeBoundingBox()
    g.computeBoundingSphere()
    return g
  }
}
// The same floret for a phone: sixteen triangles for the sepals and three for
// the eye, then once more in eight for a bush further off.
export const floretCuts = [
  [0, 19 * 3],
  [19 * 3, 8 * 3]
]
function plainFloret() {
  const p = [],
    n = [],
    q = [],
    idx = []
  const sepals = rows => {
    for (let s = 0; s < 4; s++) {
      const e = s % 2,
        c = C((s * PI) / 2),
        d = S((s * PI) / 2)
      rows.forEach(([t, w], j) => {
        for (const u of [-1, 1]) {
          const x = u * w * 0.54,
            y = 0.05 + 0.95 * t,
            z = 0.07 * e + 0.24 * t - 0.22 * t * t - 0.1 * t + 0.06 * u * t * (e ? 1 : -1)
          p.push(x * c - y * d, x * d + y * c, z)
          n.push(...norm([-0.1 * u * c, -0.1 * u * d, 1]))
          q.push(u, t, 0, s / 4)
          const v = p.length / 3 - 1
          if (j && u > 0) idx.push(v - 3, v - 2, v, v - 3, v, v - 1)
        }
      })
    }
  }
  sepals([
    [0, 0.24],
    [0.6, 1.04],
    [1, 0.36]
  ])
  const k = p.length / 3
  p.push(0, 0, 0.24)
  n.push(0, 0, 1)
  q.push(0, 1, 1, 0)
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * tau
    p.push(0.18 * C(a), 0.18 * S(a), 0.11)
    n.push(...norm([C(a), S(a), 0.6]))
    q.push(0, 0, 1, 0)
    idx.push(k, k + 1 + i, k + 1 + ((i + 1) % 3))
  }
  sepals([
    [0, 0.5],
    [1, 0.86]
  ])
  return [p, n, q, idx]
}
// One floret: four broad, overlapping sepals in two crossed pairs and an eye.
export class Florets {
  constructor() {
    this.seat = []
    this.face = []
    this.head = []
    this.look = []
  }
  get count() {
    return this.seat.length / 4
  }
  add(offset, scale, normal, seed, head, H, tone, hue, spin, occ) {
    this.seat.push(...offset, scale)
    this.face.push(...normal, seed)
    this.head.push(...head, H)
    this.look.push(tone, hue, spin, occ)
  }
  geometry() {
    if (mobile) return this.fill(plainFloret())
    const p = [],
      n = [],
      q = [],
      idx = [],
      ts = [0, 0.34, 0.66, 0.88, 1],
      wide = [0.2, 0.8, 1, 0.76, 0.32]
    for (let s = 0; s < 4; s++) {
      const e = s % 2,
        k = p.length / 3,
        c = C((s * PI) / 2),
        d = S((s * PI) / 2)
      const P = []
      for (let j = 0; j < 5; j++)
        for (const u of [-1, 0, 1]) {
          const t = ts[j],
            x = u * wide[j] * 0.54,
            y = 0.05 + 0.95 * t,
            z = 0.07 * e + 0.24 * t - 0.22 * t * t - 0.1 * u * u * t + 0.06 * u * t * (e ? 1 : -1)
          P.push([x * c - y * d, x * d + y * c, z])
        }
      P.forEach((o, i) => {
        const j = Math.floor(i / 3),
          u = i % 3,
          N = norm(
            cross(
              sub(P[j * 3 + Math.min(2, u + 1)], P[j * 3 + Math.max(0, u - 1)]),
              sub(P[Math.min(4, j + 1) * 3 + u], P[Math.max(0, j - 1) * 3 + u])
            )
          )
        p.push(...o)
        n.push(...N)
        q.push(u - 1, ts[j], 0, s / 4)
        if (j && u) {
          const v = k + i
          idx.push(v - 4, v - 3, v, v - 4, v, v - 1)
        }
      })
    }
    const k = p.length / 3
    p.push(0, 0, 0.24)
    n.push(0, 0, 1)
    q.push(0, 1, 1, 0)
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * tau
      p.push(0.15 * C(a), 0.15 * S(a), 0.11)
      n.push(...norm([C(a), S(a), 0.6]))
      q.push(0, 0, 1, 0)
      idx.push(k, k + 1 + i, k + 1 + ((i + 1) % 5))
    }
    return this.fill([p, n, q, idx])
  }
  fill([p, n, q, idx]) {
    const g = new T.InstancedBufferGeometry(),
      f = (name, a, m) => g.setAttribute(name, new T.Float32BufferAttribute(a, m))
    f('position', p, 3)
    f('normal', n, 3)
    f('guide', q, 4)
    g.setIndex(idx)
    for (const name of ['seat', 'face', 'head', 'look'])
      g.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(this[name]), 4))
    g.instanceCount = this.count
    const box = new T.Box3(),
      v = new T.Vector3()
    for (let i = 0; i < this.head.length; i += 4) box.expandByPoint(v.fromArray(this.head, i))
    g.boundingBox = box.expandByScalar(4)
    g.boundingSphere = box.getBoundingSphere(new T.Sphere())
    return g
  }
}

// ---- motion ----------------------------------------------------------
// The carried point leans with the gusts, gives way to the kitten and swings
// back on the turf springs. A stem keeps its length, so it dips as it leans.
const swayGLSL = `
 vec3 sway(vec3 a,float w,float H){
  float g=windStrength(a.xz),t=groundWind.w;vec2 d=groundWind.xy,o=vec2(-d.y,d.x);
  vec2 m=H*g*(d*(.046+.032*sin(t*1.55+a.x*.21+a.z*.17))+o*.020*sin(t*2.1+a.x*.33-a.z*.27));
  vec2 q=a.xz-focusAt.xz;float r=length(q),h=a.y-focusAt.y;
  float k=(1.-smoothstep(${rig(0.25)},${rig(1.55)},r))*(1.-smoothstep(${rig(2.4)},${rig(3.2)},h))*smoothstep(-2.4,-.3,h);
  vec4 mark=footprint(a.xz);
  m=(m+q/max(r,.08)*k*${rig(0.95)}+mark.xy*${rig(0.36)})*w;
  float L=max(H,1.2);m*=inversesqrt(1.+dot(m,m)/(L*L*.8));
  float dip=L-sqrt(max(.04,L*L-dot(m,m)));
  return vec3(m.x,-dip-w*(.16*H*mark.z+.24*weatherPass.y+.40*weatherPass.z),m.y);
 }
`
// The same lean on the processor, without the turf springs, for a butterfly
// that sits on a flower. u is the shared uniform table.
export function lean(u, wind, [x, y, z], H) {
  const { x: dx, y: dz, w: t } = u.groundWind.value,
    f = u.focusAt.value,
    W = u.weatherPass.value
  const a = 0.046 + 0.032 * S(t * 1.55 + x * 0.21 + z * 0.17),
    b = 0.02 * S(t * 2.1 + x * 0.33 - z * 0.27)
  const qx = x - f.x,
    qz = z - f.z,
    r = Math.hypot(qx, qz),
    h = y - f.y
  const k =
    ((1 - smooth(K * 0.25, K * 1.55, r)) *
      (1 - smooth(K * 2.4, K * 3.2, h)) *
      smooth(-2.4, -0.3, h) *
      K *
      0.95) /
    Math.max(r, 0.08)
  let mx = H * wind * (dx * a - dz * b) + qx * k,
    mz = H * wind * (dz * a + dx * b) + qz * k
  const L = Math.max(H, 1.2),
    s = 1 / Math.sqrt(1 + (mx * mx + mz * mz) / (L * L * 0.8))
  mx *= s
  mz *= s
  return [mx, Math.sqrt(Math.max(0.04, L * L - mx * mx - mz * mz)) - L - 0.24 * W.y - 0.4 * W.z, mz]
}

// ---- leaves, stems and iris flowers ----------------------------------
const greenRows = [
  ['#16381f', '#27592b', '#437d34', '#6fa340', '#a5c552', '#dbe487'],
  ['#1f4721', '#3a6d2b', '#639634', '#93bb42', '#c3d95d', '#eef09a'],
  ['#2a4a1f', '#4a7429', '#729a37', '#9cbc4b', '#c5d76c', '#e8eda2'],
  ['#3e2f86', '#5f4bb0', '#8871d2', '#ae9ae8', '#d1c3f6', '#f1eaff'],
  ['#8a4a08', '#c97a12', '#efa81e', '#fbc832', '#fde06a', '#fff3b4'],
  ['#5f3d10', '#96611a', '#c08c24', '#dcb033', '#eccb58', '#f7e79c'],
  ['#3b2716', '#604224', '#876238', '#ab8450', '#cda873', '#ead0a2'],
  ['#4b3a44', '#735c66', '#987d80', '#b99f98', '#d3c0ae', '#ece1cd']
]
// The kitchen garden's paint discards what is in the way. On a phone these
// plants fold it instead, each leaf as a whole, and stay solid.
const sight = mobile ? foldGLSL : '',
  clear = text => (mobile ? '' : text)
const greenBody =
  sight +
  swayGLSL +
  `
 attribute vec4 guide,tint,anchor;
 attribute vec3 foot;
 varying vec4 vGuide;varying vec3 vTint;
 void place(out vec3 p,out vec3 n){
  // Hydrangea leaves drop one by one before winter and come small in
  // spring; sword leaves collapse to a low tuft; a spent iris shrivels on
  // its stem and leaves the pod.
  float type=floor(guide.z+.5),late=fract(guide.w*7.13)*.6,cold=climateState.w,fresh=climateState.z;
  vec3 at=position;
  if(type<.5)at=mix(foot,at,(1.-smoothstep(late,late+.4,cold))*(1.-.22*fresh));
  else if(type<1.5){at=foot+(at-foot)*vec3(1.+.12*cold,1.-cold*(.52+.26*late),1.+.12*cold);}
  else if(type>2.5&&type<4.5)at=mix(anchor.xyz,at,(1.-smoothstep(.1,.8,cold))*(1.-.36*weatherPass.w));
  else if(type>4.5&&type<5.5)at=mix(anchor.xyz,at,1.-.35*cold);
  // Dead iris stems break off at about half their height.
  if(type>1.5&&type<5.5)at.y-=(.30+.26*fract(anchor.x*3.1))*cold*max(0.,at.y-anchor.y+tint.w);
  if(type>6.5)at=mix(anchor.xyz,at,1.-.50*cold-.30*fresh);${
    mobile
      ? `
  // Leaves are judged half way out, petals at their stem, stems ring by ring.
  // The heart of a flower head goes with its florets, see headBody.
  float leafy=step(guide.z,1.5),petal=step(2.5,guide.z)*step(guide.z,4.5);
  if(type>6.5)at=mix(anchor.xyz,at,spared(anchor.xyz,tint.w,1.6));
  else at=mix(foot,at,spared(mix(foot,anchor.xyz,max(petal,.5*leafy)),guide.w));`
      : ''
  }
  vec3 s=sway(anchor.xyz,anchor.w,tint.w),o=at-anchor.xyz;
  // Petals, buds and hearts turn with the top of their stem.
  float whole=step(2.5,guide.z)*step(guide.z,5.5)+step(6.5,guide.z);
  vec2 l=s.xz/max(tint.w,1.2)*whole;
  float beat=tint.z*windStrength(anchor.xz)*.12*sin(groundWind.w*4.3+guide.w*6.2832+anchor.x);
  p=at+s+vec3(l.x*o.y,-dot(l,o.xz),l.y*o.y)+vec3(groundWind.x*.5,1.,groundWind.y*.5)*beat;
  n=normal;vGuide=guide;vTint=tint.xyz;
 }`
// The garden's finish() whitens what is snowed on now; this keeps what is
// still lying once the clouds have gone.
const washed = paint => {
  wash(paint.mat)
  return paint
}
const restingGLSL = `
 vec3 resting(vec3 c,vec3 p,float up,float shadow,float cap){
  float k=max(0.,climateState.y-weatherPass.z)*cap*smoothstep(.12,.72,up);${mobile ? '\n  if(k<=0.)return c;' : ''}
  return mix(c,airlight(dayLight(mix(vec3(.60,.67,.75),vec3(.86,.88,.90),shadow),p.xz,mix(.76,1.,shadow)),p),k);
 }`
const greenFragment =
  restingGLSL +
  `
 varying vec4 vGuide;varying vec3 vTint;
 void main(){
  float type=floor(vGuide.z+.5),u=vGuide.x,t=vGuide.y,seed=vGuide.w,au=abs(u),open=vTint.y;
  ${clear('clearSight(vPos,vec2(u,t),seed);')}
  vec3 n=normalize(vNor),eye=eyeRay(vPos);float back=step(dot(n,eye),0.);n*=1.-2.*back;
  float sm=getShadowMask(),ndl=dot(n,sunVector),fw=max(fwidth(u),fwidth(t)*1.6),near=1.-smoothstep(.05,.40,fw),close=1.-smoothstep(.006,.035,fw);
  float wash=noise2d(vec2(u*1.5+seed*61.,t*2.4-seed*37.)),hair=noise2d(vec2(u*9.+seed*83.,t*2.1+seed*19.));
  // Three flat washes with wandering edges: shade, body colour and sun.
  float body=smoothstep(-.32,.22,ndl+.24*(wash-.5)),sunny=smoothstep(.45,.70,ndl*mix(.36,1.,sm)+.34*(wash-.5)+.12*(t-.5));
  float tone=vTint.x-.33+.17*body+.32*sunny*mix(.30,1.,sm)-.10*(1.-sm)-.36*(1.-open),cap=.74;
  float deep=tone-.17,edge=pow(1.-abs(dot(n,eye)),2.4);vec3 c,glow=vec3(.42,.52,.08);
  if(type<1.5)tone=.17+.5*(deep+sqrt(deep*deep+.008));
  if(type<.5){
   // Hydrangea leaf: quilted between sunken side veins, saw-edged, glossy.
   float lane=t*6.4-au*1.05+.10*(wash-.5),line=abs(fract(lane)-.5),w=fwidth(t)*6.4+fwidth(au);
   float vein=(1.-smoothstep(.01,.07+w,line))*smoothstep(.03,.14,au)*(1.-smoothstep(.76,.96,au));
   tone+=near*(.12*(wash-.5)+.10*(hair-.5))-.10*(1.-smoothstep(0.,.40,t));
   tone-=.075*smoothstep(-.01,.03+fw,u*sign(fract(seed*5.7)-.5))*(.45+1.1*wash)-.02;
   tone+=near*(.13*vein-.09*(1.-smoothstep(.02,.10,abs(line-.13)))*smoothstep(.05,.2,au)+.05*smoothstep(.2,.5,line));
   tone+=(1.-smoothstep(.02+.03*(1.-t),.05+.04*(1.-t)+fw,au))*(.15*near+.03)*(1.-.4*t);
   float tooth=abs(fract(t*17.+au*2.)-.5)*2.;
   tone+=near*smoothstep(.84,.95,au)*(.13-.16*tooth)-near*.07*smoothstep(.62,.84,au)*(1.-smoothstep(.84,.9,au));
   tone+=close*.12*(noise2d(vec2(lane*7.+seed*23.,au*3.2+step(0.,u)*9.))-.5);
   c=dye(0.,tone);
   c=mix(c,c*vec3(.92,1.02,.90)+vec3(.012,.022,.010),back*.7);
   c=mix(c,c*vec3(.84,1.02,1.08),(1.-body)*.5);
   c*=1.+.30*vec3(.62,.60,.05)*sunny*sm*wash;
   float drop=smoothstep(.55,.8,noise2d(vPos.xz*2.7+seed*30.))*climateState.x*(1.-climateState.y);
   c+=vec3(.19,.23,.19)*(pow(max(0.,dot(n,normalize(sunVector+eye))),30.)*.6*sm+.5*drop*pow(max(0.,n.y),3.)*near)*(1.-climateState.y)*open;
  }else if(type<1.5){
   // Sword leaf: fine parallel strokes, a dark gutter and a pale margin.
   float reed=noise2d(vec2(u*5.+seed*47.,t*1.6+seed*11.)),fibre=noise2d(vec2(u*15.+seed*29.,t*3.));
   tone+=near*(.16*(reed-.5)+.10*(fibre-.5))+.05*sign(u)*smoothstep(0.,.2,au)*sign(seed-.5);
   tone+=.10*smoothstep(.10,.75,t)-.05+near*(.11*smoothstep(.74,.92,au)-.10*(1.-smoothstep(.02,.12+fw,au)));
   c=dye(1.,tone);
   c=mix(c,dye(2.,tone+.16),(1.-smoothstep(.0,.16,t))*.7);
   c=mix(c,c*vec3(.86,1.03,1.05),(1.-body)*.45);
   c=mix(c,dye(5.,tone+.02),.75*smoothstep(.90,.99,t+.05*(wash-.5))*step(.45,fract(seed*9.7)));
   c+=vec3(.12,.14,.08)*climateState.x*(1.-climateState.y)*pow(max(0.,dot(n,normalize(sunVector+eye))),22.);
  }else if(type<2.5){
   tone=vTint.x-.14+.34*smoothstep(-.4,.9,ndl)*mix(.5,1.,sm)-.3*(1.-open)-.08*edge+.09*(noise2d(vec2(u*7.,t*4.+seed*9.))-.5);
   c=dye(2.,tone);
  }else if(type<4.5){
   // Iris petal: watercolour violet, darker veins fanning from the haft,
   // a pale rim, and on the falls a yellow signal with a white halo.
   float falls=1.-step(3.5,type);cap=.4;glow=vec3(.40,.28,.46);
   tone=vTint.x-.20+.22*smoothstep(-.45,.70,ndl)*mix(.60,1.,sm)+.12*sunny*sm+.12*smoothstep(.1,.8,t)-.18*(1.-smoothstep(0.,.30,t))-.05*back-.2*(1.-open);
   tone+=near*(.14*(wash-.5)+.11*(hair-.5)+.12*smoothstep(.74,.95,au));
   float ray=abs(fract(u*mix(3.4,2.4,t)+.5+.10*(wash-.5))-.5);
   tone-=near*mix(.10,.17,falls)*(1.-smoothstep(.02,.13+fw,ray))*(1.-smoothstep(.45,.92,t));
   tone-=.07*(1.-smoothstep(.02,.10+fw,au))*(1.-smoothstep(.5,.95,t));
   c=dye(3.,tone);
   float tongue=au*1.5+.18*(hair-.5),halo=(1.-smoothstep(.45,.85,tongue))*(1.-smoothstep(.46,.68,t)),sig=(1.-smoothstep(.22,.48,tongue))*(1.-smoothstep(.36,.54,t));
   c=mix(c,dye(3.,.80+.16*body),halo*falls*.72);c=mix(c,dye(4.,.36+.30*body+.16*(hair-.5)),sig*falls*(1.-back*.6));
   c=mix(c,dye(7.,tone+.02),weatherPass.w*.72);
  }else if(type<5.5){
   // A furled bud: green spathe below, twisted violet tip above.
   tone=vTint.x-.18+.34*smoothstep(-.4,.8,ndl)*mix(.55,1.,sm)-.09*edge;glow=vec3(.3,.3,.2);cap=.5;
   float coil=abs(fract(u*3.+t*1.7)-.5),sheath=1.-smoothstep(.36,.46,t+.10*abs(fract(u*2.)-.5));
   c=mix(dye(3.,tone-.03+near*.22*(coil-.22)+.12*t),dye(2.,tone+.05),sheath);
   c=mix(c,dye(7.,tone),weatherPass.w*.72*(1.-sheath));
  }else if(type<6.5){
   // Old wood at the foot, green towards the flower.
   tone=vTint.x-.16+.32*smoothstep(-.4,.9,ndl)*mix(.5,1.,sm)-.34*(1.-open)-.10*edge+.20*(noise2d(vec2(u*9.+seed*7.,t*3.+seed*21.))-.5);
   tone-=near*.12*smoothstep(.40,.5,abs(fract(t*9.+seed)-.5));
   c=mix(dye(6.,tone),dye(2.,tone),smoothstep(.34,.78,t));glow=vec3(0.);
  }else{
   c=mix(dye(3.,.05+.12*body),dye(0.,.10+.12*body),1.-smoothstep(.05,.45,t));glow=vec3(0.);
  }
  if(type<2.5){
   float turn=weatherPass.w*mix(.62,.80,step(.5,type))*smoothstep(.05,.6,fract(seed*7.31)+.35*t+.3*(wash-.5));
   c=mix(c,dye(5.,tone+.05),turn);
   // Straw and dead stems of winter; young growth is a shade lighter.
   c=mix(c,mix(dye(6.,tone+.10),dye(7.,tone+.12),.45*step(.5,type)*step(type,1.5)),climateState.w*.86);
   c=mix(c,c*vec3(1.10,1.14,.86),climateState.z*(1.-step(1.5,type)));
  }else if(type>4.5)c=mix(c,dye(6.,tone),climateState.w*.9);
  float through=isOrthographic?0.:pow(clamp(.5-.5*dot(eye,sunVector),0.,1.),3.);
  c*=1.+through*(.35+.65*sm)*lightLevel*glow;
  gl_FragColor=vec4(resting(finish(c,vPos,abs(n.y)-.10+.55*(wash-.5)-.25*smoothstep(.55,.95,au),sm,cap),vPos,abs(n.y)-.10+.55*(wash-.5),sm,cap),1.);
  #include <colorspace_fragment>
 }`
export const greenPaint = u => washed(painted(u, greenRows, greenBody, greenFragment))

// ---- hydrangea heads -------------------------------------------------
const headRows = [
  ['#33499a', '#4a69c2', '#6b90dd', '#8fb2ef', '#b8d1f9', '#e6f0ff'],
  ['#4b4d9f', '#6b70c7', '#9199e4', '#b4bcf4', '#d4d9fc', '#f3f4ff'],
  ['#503f93', '#735bba', '#987fd8', '#baa6ec', '#d8ccf8', '#f5effe'],
  ['#4d4a4c', '#766a74', '#9b8a92', '#bcaaa6', '#d6c9b5', '#eee5d1'],
  ['#5a6aa0', '#93a06a', '#c9c77a', '#e6df9a', '#f4efc0', '#fffbe4']
]
const headBody =
  sight +
  swayGLSL +
  `
 attribute vec4 guide,seat,face,head,look; // look: tone, hue 0..2, spin, openness
 varying vec4 vGuide,vLook;varying vec4 vBall;
 void place(out vec3 p,out vec3 n){
  vec3 N=normalize(face.xyz),A=normalize(cross(N,vec3(.31,.2,.93))),B=cross(N,A);
  float q=look.z+.05*windStrength(head.xz)*sin(groundWind.w*5.1+face.w*40.);
  // Tight green buds in spring, full in summer, a thin dry lace in winter.
  float cold=climateState.w,late=fract(face.w*5.3)*.5,small=(1.-.34*climateState.z)*(1.-.30*cold);
  float stays=${mobile ? 'spared(head.xyz,head.w,1.6)*(' : ''}1.-smoothstep(late,late+.4,cold)*step(fract(face.w*9.1),.42)${mobile ? ')' : ''};
  vec3 X=A*cos(q)+B*sin(q),Y=cross(N,X),o=seat.xyz*(1.-.24*climateState.z)*(1.-.40*cold)+(X*position.x+Y*position.y+N*position.z)*seat.w*small*stays;
  vec3 s=sway(head.xyz,1.,head.w);vec2 l=s.xz/max(head.w,1.2);
  p=head.xyz+s+o+vec3(l.x*o.y,-dot(l,o.xz),l.y*o.y);
  n=normalize(X*normal.x+Y*normal.y+N*normal.z);
  vGuide=guide;vLook=look;vBall=vec4(N,face.w);
 }`
const headFragment =
  restingGLSL +
  `
 varying vec4 vGuide,vLook;varying vec4 vBall;
 void main(){
  float u=vGuide.x,t=vGuide.y,au=abs(u),seed=fract(vBall.w+vGuide.w*.37),open=vLook.w;
  // The four sepals of one floret close together.
  ${clear('clearSight(vPos,vec2(u,t),vBall.w);')}
  vec3 eye=eyeRay(vPos),s=normalize(vNor),ball=normalize(vBall.xyz);s*=dot(s,eye)<0.?-1.:1.;
  // The whole head is lit as one ball, each sepal only tilts the light.
  vec3 n=normalize(mix(ball,s,.44));
  float sm=getShadowMask(),ndl=dot(n,sunVector),fw=max(fwidth(u),fwidth(t)*1.6),near=1.-smoothstep(.08,.55,fw);
  float wash=noise2d(vec2(u*1.3+seed*61.,t*2.1-seed*37.)),hair=noise2d(vec2(u*7.+seed*83.,t*1.9+seed*19.));
  float body=smoothstep(-.42,.32,ndl+.20*(wash-.5)),sunny=smoothstep(.42,.86,ndl*mix(.42,1.,sm)+.22*(wash-.5));
  float tone=vLook.x-.27+.23*body+.23*sunny*mix(.35,1.,sm)-.08*(1.-sm)-.32*(1.-open);
  tone+=.17*smoothstep(.12,.85,t)-.10-.15*(1.-smoothstep(.0,.30,t));
  tone+=near*(.11*(wash-.5)+.09*(hair-.5)+.08*smoothstep(.70,.94,au)-.07*(1.-smoothstep(.02,.12+fw,au))*(1.-smoothstep(.4,.95,t)));
  float ray=abs(fract(u*2.2+.5)-.5);tone-=near*near*.05*(1.-smoothstep(.02,.12+fw,ray))*(1.-smoothstep(.3,.9,t));
  float hueAt=clamp(vLook.y+.30*(wash-.5)+.12*(t-.5),0.,1.999),low=floor(hueAt);
  vec3 c=mix(dye(low,tone),dye(low+1.,tone),fract(hueAt));
  if(vGuide.z>.5)c=mix(dye(4.,.42+.30*body+.20*t),c,.25);
  c=mix(c,dye(3.,tone+.03),weatherPass.w*smoothstep(.0,.7,.45+.5*seed+.35*(wash-.5))*.80);
  // Heads open green at the rim first and dry to brown paper.
  c=mix(c,dye(4.,.30+.62*tone),climateState.z*smoothstep(.95,.35,.55*t+.45*seed)*.88);
  c=mix(c,mix(dye(3.,tone-.06),vec3(.50,.31,.15)*(.55+.95*clamp(tone,0.,1.)),.74),climateState.w*.96);
  float through=isOrthographic?0.:pow(clamp(.5-.5*dot(eye,sunVector),0.,1.),3.);
  c*=1.+through*(.35+.65*sm)*lightLevel*vec3(.26,.24,.34);
  c+=vec3(.10,.11,.13)*climateState.x*(1.-climateState.y)*pow(max(0.,dot(s,normalize(sunVector+eye))),24.)*near;
  float top=ball.y-.18+.5*(wash-.5);
  // What is left of a head in winter holds a cap of its own.
  float cap=climateState.w*climateState.y*smoothstep(.28,.52,ball.y+.22*(hair-.5));
  c=finish(c,vPos,top,sm,mix(.62,.2,climateState.w));
  c=mix(c,airlight(dayLight(mix(vec3(.62,.70,.80),vec3(.90,.92,.93),body*mix(.5,1.,sm)),vPos.xz,mix(.76,1.,sm)),vPos),cap);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
 }`
export const headPaint = u => washed(painted(u, headRows, headBody, headFragment))
