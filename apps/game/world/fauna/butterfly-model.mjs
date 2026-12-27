// Butterfly anatomy as real surfaces. One model unit is the spread wingspan.
// +z is the head, +y the back. Wings are stored flat, relative to the hinge,
// and folded in the vertex shader.
//
// Each wing is tiled cell by cell between its veins, so a vein is always a
// mesh edge. `web` carries distances to the nearest vein and to the margin:
// markings stay crisp however close the lens gets, without any texture.
import * as T from '#three/three.module.js'
import { dice, mix, smooth, sat, tau, ink, ramp } from '#game/world/plants/flora-kit.mjs'
const S = Math.sin,
  C = Math.cos,
  PI = Math.PI
export const part = { body: 0, fore: 1, hind: 2, antenna: 3, leg: 4, abdomen: 5, eye: 6, hair: 7 }
// From the thorax to the soles of the standing legs.
export const feet = 0.082
export const hinges = { fore: [0.024, 0.017, 0.04], hind: [0.021, 0.009, 0.004] }
const lerp2 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)]
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

// Vein: cell end x,z, margin end x,z, sideways bow. Listed from the leading
// edge round to the inner margin. scallop: margin bulge of each cell.
const pierid = {
  fore: {
    veins: [
      [0.004, 0.007, 0.3, 0.2, 0.03],
      [0.118, 0.062, 0.372, 0.229, 0.012],
      [0.186, 0.09, 0.424, 0.222, 0.004],
      [0.226, 0.097, 0.446, 0.18, 0],
      [0.231, 0.07, 0.441, 0.121, -0.004],
      [0.226, 0.042, 0.421, 0.062, -0.006],
      [0.2, 0.016, 0.392, 0.008, -0.006],
      [0.14, 0.002, 0.352, -0.037, -0.004],
      [0.05, -0.004, 0.292, -0.058, -0.004],
      [0.004, -0.006, 0.2, -0.05, -0.01]
    ],
    scallop: [0.004, 0.005, 0.006, 0.002, 0.001, 0.001, 0.002, 0.003, 0.002]
  },
  hind: {
    veins: [
      [0.004, 0.008, 0.236, 0.06, 0.022],
      [0.096, 0.03, 0.312, 0.02, 0.01],
      [0.16, 0.018, 0.351, -0.05, 0.006],
      [0.186, -0.012, 0.358, -0.122, 0.002],
      [0.183, -0.044, 0.336, -0.19, -0.002],
      [0.163, -0.07, 0.292, -0.245, -0.004],
      [0.124, -0.08, 0.232, -0.283, -0.004],
      [0.072, -0.07, 0.162, -0.299, -0.004],
      [0.026, -0.04, 0.096, -0.288, -0.008],
      [0.004, -0.01, 0.038, -0.24, -0.012]
    ],
    scallop: [0.005, 0.005, 0.005, 0.005, 0.005, 0.005, 0.005, 0.004, 0.004]
  }
}
const papilio = {
  fore: {
    veins: [
      [0.004, 0.007, 0.318, 0.222, 0.034],
      [0.122, 0.068, 0.398, 0.252, 0.014],
      [0.194, 0.099, 0.446, 0.243, 0.004],
      [0.234, 0.107, 0.466, 0.199, 0],
      [0.24, 0.078, 0.45, 0.133, -0.004],
      [0.234, 0.048, 0.422, 0.073, -0.007],
      [0.206, 0.019, 0.391, 0.016, -0.008],
      [0.142, 0.003, 0.356, -0.032, -0.006],
      [0.05, -0.004, 0.306, -0.06, -0.004],
      [0.004, -0.006, 0.206, -0.052, -0.01]
    ],
    scallop: [0.004, 0.004, 0.006, -0.003, -0.005, -0.005, -0.005, -0.004, 0]
  },
  hind: {
    veins: [
      [0.004, 0.008, 0.214, 0.066, 0.02],
      [0.09, 0.034, 0.288, 0.026, 0.012],
      [0.15, 0.018, 0.328, -0.052, 0.006],
      [0.174, -0.018, 0.334, -0.134, 0.002],
      [0.17, -0.058, 0.312, -0.216, 0],
      [0.15, -0.092, 0.268, -0.294, 0],
      [0.112, -0.106, 0.196, -0.327, -0.002],
      [0.066, -0.092, 0.134, -0.324, -0.004],
      [0.024, -0.05, 0.082, -0.292, -0.008],
      [0.004, -0.01, 0.04, -0.218, -0.014]
    ],
    scallop: [0.004, -0.003, -0.012, -0.014, -0.015, -0.01, -0.012, -0.009, -0.003],
    tail: { from: [0.256, -0.268], to: [0.318, -0.486], bow: 0.022 }
  }
}
const sulphur = structuredClone(pierid)
// The yellow one has a blunter tip and a rounder hindwing.
for (const [i, x, z] of [
  [1, 0.362, 0.222],
  [2, 0.41, 0.214],
  [3, 0.434, 0.174],
  [4, 0.432, 0.118]
])
  [sulphur.fore.veins[i][2], sulphur.fore.veins[i][3]] = [x, z]
export const plans = [sulphur, pierid, papilio]

const coats = [
  {
    back: ['#8d7a3c', '#c9ac4e', '#f4dc84'],
    belly: '#fff0b0',
    hair: ['#b79a48', '#ffeeae'],
    leg: '#a98a4a',
    rod: ['#8a6a3a', '#e9c98a'],
    club: '#6b4a2c',
    eye: '#2c2a1e'
  },
  {
    back: ['#6f6c63', '#9d978a', '#e2dcc8'],
    belly: '#fffaf0',
    hair: ['#96907f', '#fffdf2'],
    leg: '#8d8570',
    rod: ['#54504a', '#f0eadb'],
    club: '#4a443c',
    eye: '#26302a'
  },
  {
    back: ['#141a30', '#1f2946', '#33426a'],
    belly: '#8f9bb8',
    hair: ['#1d2744', '#6f86b8'],
    leg: '#1b2136',
    rod: ['#141a2c', '#27304c'],
    club: '#10131f',
    eye: '#120f1c'
  }
]

class Skin {
  constructor() {
    this.p = []
    this.n = []
    this.r = []
    this.w = []
    this.u = []
    this.c = []
    this.i = []
  }
  put(p, n, rig, web, plan, tone) {
    const l = Math.hypot(...n) || 1
    this.p.push(...p)
    this.n.push(n[0] / l, n[1] / l, n[2] / l)
    this.r.push(...rig)
    this.w.push(...web)
    this.u.push(...plan)
    this.c.push(...tone)
    return this.p.length / 3 - 1
  }
  // Counter-clockwise seen from above on the right side, mirrored on the left.
  face(a, b, c, side = 1) {
    side > 0 ? this.i.push(a, b, c) : this.i.push(a, c, b)
  }
  get triangles() {
    return this.i.length / 3
  }
}
// Shallow arch and ripples of a wing, shared by all its cells.
function relief(x, z, hind) {
  const r = Math.hypot(x, z) / 0.47,
    axis = hind ? -0.62 * x : 0.36 * x
  return (
    0.034 * S(2.5 * Math.min(1.15, r)) -
    (hind ? 0.1 : 0.19) * (z - axis) ** 2 +
    0.0032 * S(31 * z + 13 * x) * smooth(0.12, 0.6, r)
  )
}
function wing(g, kind, side, plan, lod) {
  const hind = kind === part.hind,
    { veins, scallop, tail } = plan,
    m = veins.length - 1
  const cols = lod ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1],
    rows = lod ? [0, 0.45, 0.86, 1] : [0, 0.1, 0.25, 0.43, 0.61, 0.78, 0.91, 1]
  const root = i => veins[i].slice(0, 2),
    tip = i => veins[Math.min(m, Math.max(0, i))].slice(2, 4)
  const vein = (i, t) => {
    const [a, b, c, d, bow] = veins[i],
      l = Math.hypot(c - a, d - b),
      k = 4 * t * (1 - t) * bow
    return [mix(a, c, t) - ((d - b) / l) * k, mix(b, d, t) + ((c - a) / l) * k]
  }
  // The margin is one smooth curve through all vein ends, plus the scallops.
  const rim = (i, s) => {
    const a = tip(i - 1),
      b = tip(i),
      c = tip(i + 1),
      d = tip(i + 2)
    const f = k =>
      0.5 *
      (2 * b[k] +
        (c[k] - a[k]) * s +
        (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * s * s +
        (3 * b[k] - a[k] - 3 * c[k] + d[k]) * s ** 3)
    const l = gap(b, c) || 1,
      o = scallop[i] * 4 * s * (1 - s)
    return [f(0) + ((b[1] - c[1]) / l) * o, f(1) + ((c[0] - b[0]) / l) * o]
  }
  const at = (i, t, s) => {
    const q = lerp2(vein(i, t), vein(i + 1, t), s),
      e = rim(i, s),
      f = lerp2(tip(i), tip(i + 1), s),
      k = t * t
    return [q[0] + (e[0] - f[0]) * k, q[1] + (e[1] - f[1]) * k]
  }
  const put = ([x, z], dv, dm, s, cell) => {
    const h = 0.004,
      nx = (relief(x - h, z, hind) - relief(x + h, z, hind)) / (2 * h),
      nz = (relief(x, z - h, hind) - relief(x, z + h, hind)) / (2 * h)
    const chord = sat(((hind ? 0.12 : 0.5) * x - z + 0.01) / (hind ? 0.36 : 0.27))
    return g.put(
      [x, relief(x, z, hind), z],
      [nx, 1, nz],
      [kind, side, Math.min(1.1, Math.hypot(x, z) / 0.47), chord],
      [dv, dm, s, cell],
      [x, z],
      [1, 1, 1]
    )
  }
  for (let i = 0; i < m; i++) {
    let last = null
    for (const t of rows) {
      const wide = gap(vein(i, t), vein(i + 1, t)),
        row = cols.map(s => {
          const q = at(i, t, s),
            inner = gap(q, lerp2(root(i), root(i + 1), s))
          return put(
            q,
            Math.min((0.5 - Math.abs(s - 0.5)) * wide, inner),
            t === 1 ? 0 : gap(q, rim(i, s)),
            s * 2 - 1,
            i
          )
        })
      if (last)
        for (let k = 0; k < row.length - 1; k++) {
          g.face(last[k], row[k], row[k + 1], side)
          g.face(last[k], row[k + 1], last[k + 1], side)
        }
      last = row
    }
  }
  // Discal cell: rings shrinking from the same border to its middle.
  const loop = []
  for (let i = 0; i < m; i++) for (const s of cols.slice(0, -1)) loop.push(lerp2(root(i), root(i + 1), s))
  loop.push(root(m))
  const mid = [
    loop.reduce((a, q) => a + q[0], 0) / loop.length,
    loop.reduce((a, q) => a + q[1], 0) / loop.length
  ]
  const near = q => {
    let d = 9
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i],
        b = loop[(i + 1) % loop.length],
        l = gap(a, b) ** 2 || 1,
        t = sat(((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / l)
      d = Math.min(d, gap(q, lerp2(a, b, t)))
    }
    return d
  }
  let last = null
  for (const k of lod ? [1, 0.45] : [1, 0.8, 0.52, 0.25]) {
    const row = loop.map(q => {
      const o = lerp2(mid, q, k)
      return put(o, k === 1 ? 0 : near(o), 0.2, 0, 20)
    })
    if (last)
      for (let j = 0; j < row.length; j++) {
        const e = (j + 1) % row.length
        g.face(last[j], last[e], row[e], side)
        g.face(last[j], row[e], row[j], side)
      }
    last = row
  }
  const heart = put(mid, near(mid), 0.2, 0, 20)
  for (let j = 0; j < last.length; j++) g.face(last[j], last[(j + 1) % last.length], heart, side)
  if (tail) {
    // A narrow neck that opens into a spoon.
    const [a, b] = [tail.from, tail.to],
      l = gap(a, b),
      nx = (b[1] - a[1]) / l,
      nz = -(b[0] - a[0]) / l,
      n = lod ? 6 : 18
    let old = null
    for (let i = 0; i <= n; i++) {
      const t = S(((i / n) * PI) / 2),
        c = lerp2(a, b, t),
        o = 4 * t * (1 - t) * tail.bow
      const w =
        (0.0088 + 0.0125 * Math.exp(-(((t - 0.83) / 0.15) ** 2)) + 0.014 * Math.exp(-((t / 0.13) ** 2))) *
        Math.sqrt(Math.max(0.0004, 1 - (Math.max(0, t - 0.84) / 0.16) ** 2))
      const row = [-1, 0, 1].map(s =>
        put([c[0] + nx * (o + s * w), c[1] + nz * (o + s * w)], Math.abs(s) * w, (1 - Math.abs(s)) * w, s, 21)
      )
      if (old)
        for (let k = 0; k < 2; k++) {
          g.face(old[k], row[k], row[k + 1], side)
          g.face(old[k], row[k + 1], old[k + 1], side)
        }
      old = row
    }
  }
}
// Rings around a spine that runs along +z. list: [z,y,rx,ry]
function hull(g, list, sides, kind, paint, along = () => 0, slices = 2) {
  const rows = []
  for (let i = 0; i < list.length - 1; i++)
    for (let j = 0; j < slices; j++)
      rows.push(
        list[i].map((v, k) => {
          const a = list[Math.max(0, i - 1)][k],
            c = list[i + 1][k],
            d = list[Math.min(list.length - 1, i + 2)][k],
            t = j / slices
          const f =
            0.5 *
            (2 * v + (c - a) * t + (2 * a - 5 * v + 4 * c - d) * t * t + (3 * v - a - 3 * c + d) * t ** 3)
          return k > 1 ? Math.max(0.0002, f) : f
        })
      )
  rows.push(list.at(-1))
  let last = null
  rows.forEach((q, i) => {
    const a = rows[Math.max(0, i - 1)],
      b = rows[Math.min(rows.length - 1, i + 1)],
      dz = b[0] - a[0] || 1e-4,
      slope = ((b[2] - a[2] + (b[3] - a[3])) * 0.5) / dz
    const row = []
    for (let k = 0; k < sides; k++) {
      const e = (k / sides) * tau,
        x = S(e),
        y = C(e)
      row.push(
        g.put(
          [x * q[2], q[1] + y * q[3], q[0]],
          [x, y, -slope],
          [kind, 0, along(q[0]), 0],
          [0, 0, e / PI - 1, 0],
          [x, q[0]],
          paint(q[0], y, x)
        )
      )
    }
    if (last)
      for (let k = 0; k < sides; k++) {
        const e = (k + 1) % sides
        g.i.push(last[k], row[k], row[e], last[k], row[e], last[e])
      }
    last = row
  })
}
function ball(g, at, r, sides, rings, kind, tone) {
  let last = null
  for (let j = 0; j <= rings; j++) {
    const a = (j / rings) * PI,
      row = []
    for (let k = 0; k < sides; k++) {
      const e = (k / sides) * tau,
        n = [S(a) * S(e), C(a), S(a) * C(e)]
      row.push(
        g.put(
          [at[0] + n[0] * r[0], at[1] + n[1] * r[1], at[2] + n[2] * r[2]],
          [n[0] / r[0], n[1] / r[1], n[2] / r[2]],
          [kind, 0, 0, 0],
          [0, 0, 0, 0],
          [(k / sides) * 2 - 1, (j / rings) * 2 - 1],
          tone
        )
      )
    }
    if (last)
      for (let k = 0; k < sides; k++) {
        const e = (k + 1) % sides
        g.i.push(last[k], row[k], row[e], last[k], row[e], last[e])
      }
    last = row
  }
}
const X = new T.Vector3(),
  Y = new T.Vector3(),
  D = new T.Vector3()
function tube(g, list, radius, sides, kind, side, paint) {
  let last = null
  list.forEach((q, i) => {
    const t = i / (list.length - 1),
      a = list[Math.max(0, i - 1)],
      b = list[Math.min(list.length - 1, i + 1)],
      r = radius(t),
      row = []
    D.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
    X.set(0, 1, 0)
    if (Math.abs(D.y) > 0.9) X.set(1, 0, 0)
    X.cross(D).normalize()
    Y.crossVectors(D, X)
    for (let k = 0; k < sides; k++) {
      const e = (k / sides) * tau,
        n = [X.x * C(e) + Y.x * S(e), X.y * C(e) + Y.y * S(e), X.z * C(e) + Y.z * S(e)]
      row.push(
        g.put(
          [q[0] + n[0] * r, q[1] + n[1] * r, q[2] + n[2] * r],
          n,
          [kind, side, t, 0],
          [0, 0, 0, 0],
          [0, t],
          paint(t, i)
        )
      )
    }
    if (last)
      for (let k = 0; k < sides; k++) {
        const e = (k + 1) % sides
        g.i.push(last[k], last[e], row[e], last[k], row[e], row[k])
      }
    last = row
  })
}
const curve = (list, n) =>
  new T.CatmullRomCurve3(list.map(q => new T.Vector3(...q))).getPoints(n).map(q => q.toArray())
function body(g, breed, lod) {
  const o = coats[breed],
    back = o.back.map(ink),
    belly = ink(o.belly),
    sides = lod ? 7 : 16,
    slices = lod ? 1 : 3
  const shade = (y, k) => {
    const c = ramp(back, k)
    return c.map((v, i) => mix(v, belly[i], smooth(0.05, -0.75, y) * 0.85))
  }
  // Ten abdominal segments, each with a soft crease.
  const tail = [
    [-0.272, -0.018, 0.0008, 0.0008],
    [-0.262, -0.016, 0.01, 0.0098],
    [-0.236, -0.011, 0.0172, 0.0168],
    [-0.2, -0.006, 0.0212, 0.0208],
    [-0.156, -0.002, 0.0236, 0.0232],
    [-0.112, 0.001, 0.0236, 0.0234],
    [-0.072, 0.003, 0.0212, 0.0216],
    [-0.04, 0.004, 0.0196, 0.0205],
    [-0.022, 0.004, 0.0215, 0.022]
  ]
  hull(
    g,
    tail,
    sides,
    part.abdomen,
    (z, y) => {
      const f = ((-0.03 - z) / 0.0245) % 1
      return shade(y, 0.42 + 0.36 * Math.abs(f - 0.5) - 0.16 * y).map(
        v => v * (1 - 0.24 * smooth(0.62, 1, Math.abs(f * 2 - 1)))
      )
    },
    z => sat((-0.03 - z) / 0.24),
    slices + (lod ? 0 : 1)
  )
  hull(
    g,
    [
      [-0.046, 0.004, 0.015, 0.016],
      [-0.03, 0.005, 0.0262, 0.0268],
      [-0.004, 0.006, 0.0338, 0.0348],
      [0.026, 0.007, 0.0368, 0.0378],
      [0.054, 0.006, 0.0338, 0.0342],
      [0.076, 0.004, 0.024, 0.0246],
      [0.092, 0.003, 0.015, 0.016]
    ],
    sides,
    part.body,
    (z, y) => shade(y, 0.5 + 0.3 * y),
    undefined,
    slices
  )
  ball(g, [0, 0.004, 0.104], [0.0208, 0.0198, 0.0186], lod ? 7 : 14, lod ? 4 : 9, part.body, shade(0.3, 0.62))
  const eye = ink(o.eye)
  for (const s of [-1, 1]) {
    ball(g, [s * 0.0152, 0.0065, 0.1095], [0.0112, 0.0136, 0.0126], lod ? 6 : 16, lod ? 4 : 10, part.eye, eye)
    const line = curve(
      [
        [s * 0.006, 0.018, 0.114],
        [s * 0.016, 0.038, 0.142],
        [s * 0.04, 0.062, 0.196],
        [s * 0.073, 0.077, 0.248],
        [s * 0.089, 0.08, 0.268]
      ],
      lod ? 4 : 22
    )
    const rod = o.rod.map(ink),
      club = ink(o.club)
    tube(
      g,
      line,
      t =>
        (lod ? 0.0032 : 0.00205) * (1 - 0.3 * t) +
        0.0049 * smooth(0.8, 0.93, t) * (1 - 0.55 * smooth(0.965, 1, t)),
      lod ? 3 : 7,
      part.antenna,
      s,
      (t, i) => (t > 0.83 ? (t > 0.985 ? rod[1] : club) : lod ? rod[0] : rod[i % 2])
    )
    if (lod) continue
    tube(
      g,
      curve(
        [
          [s * 0.0055, -0.008, 0.117],
          [s * 0.0065, -0.006, 0.131],
          [s * 0.005, 0.002, 0.146]
        ],
        5
      ),
      t => 0.004 * (1 - 0.75 * t * t),
      6,
      part.hair,
      s,
      () => back[2]
    )
    const joint = [
      [0.056, 0.075, 0.083],
      [0.024, 0.03, 0.024],
      [-0.006, -0.024, -0.047]
    ]
    joint.forEach(([z, knee, toe], k) => {
      const low = -feet + 0.0016
      tube(
        g,
        [
          [s * 0.013, -0.02, z],
          [s * 0.03, -0.031, mix(z, knee, 0.5)],
          [s * 0.049, -0.024, knee],
          [s * 0.055, -0.046, mix(knee, toe, 0.42)],
          [s * 0.061, low + 0.005, mix(knee, toe, 0.86)],
          [s * 0.068, low, toe],
          [s * 0.076, low, toe + (k === 2 ? -0.01 : 0.009)]
        ],
        t => 0.0031 * (1 - 0.55 * t),
        5,
        part.leg,
        s,
        () => ink(o.leg)
      )
    })
  }
  if (lod) return
  // The coiled tongue, tucked under the face.
  tube(
    g,
    Array.from({ length: 30 }, (_, i) => {
      const t = i / 29,
        a = -1.2 - t * tau * 1.9,
        r = 0.0098 * (1 - 0.72 * t)
      return [0, -0.0165 + S(a) * r, 0.1235 + C(a) * r]
    }),
    t => 0.0017 * (1 - 0.4 * t),
    5,
    part.leg,
    0,
    () => ink(o.club)
  )
  // Downy scales over thorax, head and the first segments.
  const r = dice(breed * 41 + 7),
    fur = o.hair.map(ink)
  for (let i = 0; i < 760; i++) {
    const u = (i + 0.5) / 760,
      z = mix(-0.092, 0.114, u),
      e = i * 2.39996,
      x = S(e),
      y = C(e),
      swell = z > -0.02 ? 0.036 * Math.sqrt(sat(1 - ((z - 0.024) / 0.088) ** 2)) : 0.0208
    if (y < -0.85 || swell < 0.008) continue
    // Combed back over the shoulders; only a short ruff lifts at the neck.
    const head = z > 0.09,
      ruff = smooth(0.04, 0.075, z) * (1 - +head),
      R = head ? 0.0188 : swell,
      long = (head ? 0.0085 : 0.0125 + 0.0085 * sat(1 - Math.abs(z - 0.01) / 0.08)) * (0.7 + 0.6 * r())
    const p = [x * R * 0.95, 0.005 + y * R * 0.95, z],
      lean = head ? -0.5 : 1.9 + 0.9 * r() - 1.1 * ruff,
      d = [x + (r() - 0.5) * 0.4, y + 0.1 + (r() - 0.5) * 0.3, -lean],
      l = Math.hypot(...d)
    const q = d.map((v, k) => p[k] + (v / l) * long),
      w = 0.00125 + 0.0007 * r(),
      sx = [C(e) * w, -S(e) * w, 0],
      tone = fur[0].map((v, k) => mix(v, fur[1][k], 0.35 + 0.5 * r())),
      tip = fur[1].map(v => v * (0.92 + 0.16 * r()))
    const n = [x, y + 0.25, -0.25],
      a = g.put(
        p.map((v, k) => v + sx[k]),
        n,
        [part.hair, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0],
        tone
      ),
      b = g.put(
        p.map((v, k) => v - sx[k]),
        n,
        [part.hair, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0],
        tone
      ),
      c = g.put(q, n, [part.hair, 0, 1, 0], [0, 0, 0, 0], [0, 1], tip)
    g.i.push(a, b, c)
  }
}
export function anatomy(breed, lod = 0) {
  const g = new Skin(),
    plan = plans[breed]
  for (const side of [1, -1]) {
    wing(g, part.hind, side, plan.hind, lod)
    wing(g, part.fore, side, plan.fore, lod)
  }
  body(g, breed, lod)
  return g
}
export function geometry(breed, lod) {
  const s = anatomy(breed, lod),
    g = new T.InstancedBufferGeometry()
  for (const [k, a, n] of [
    ['position', s.p, 3],
    ['normal', s.n, 3],
    ['rig', s.r, 4],
    ['web', s.w, 4],
    ['plan', s.u, 2],
    ['tone', s.c, 3]
  ])
    g.setAttribute(k, new T.Float32BufferAttribute(a, n))
  g.setIndex(s.i)
  g.instanceCount = 0
  return g
}
