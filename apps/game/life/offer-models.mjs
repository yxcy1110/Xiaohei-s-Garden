// The small things themselves. Each is one mesh with painted vertices, so nine
// of them on the ground cost nine draws. They use lit standard materials like
// the yarn and the wand. The sun, the sky, fog and any lamp added to the scene
// colour them together with the yard, and they cast into the same shadow map.
import * as T from '#three/three.module.js'
import { mergeGeometries } from '#three/BufferGeometryUtils.js'
import { ballRadius } from './toys.mjs'
import { biteEdge, bites } from './offer-kinds.mjs'

const S = Math.sin,
  C = Math.cos,
  tau = Math.PI * 2
const v = (x, y, z) => new T.Vector3(x, y, z)
const tmp = new T.Color(),
  other = new T.Color()
const mixed = (a, b, t) => tmp.set(a).lerp(other.set(b), Math.max(0, Math.min(1, t)))
// A cheap repeatable wobble, without a table and without Math.random.
const noise = (x, y, z) =>
  (S(x * 12.7 + z * 4.1) * C(y * 9.3 - x * 3.7) +
    S(y * 17.1 + z * 13.3 + 1.7) * 0.6 +
    S(z * 23.9 - x * 7.7)) /
  2.6

// Every part arrives as a plain geometry with one colour or a painter.
function paint(geo, colour) {
  const g = geo.index ? geo.toNonIndexed() : geo
  const p = g.attributes.position,
    rgb = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const c = typeof colour === 'function' ? colour(p.getX(i), p.getY(i), p.getZ(i)) : tmp.set(colour)
    rgb.set([c.r, c.g, c.b], i * 3)
  }
  g.setAttribute('color', new T.BufferAttribute(rgb, 3))
  for (const key of Object.keys(g.attributes))
    if (!['position', 'normal', 'color'].includes(key)) g.deleteAttribute(key)
  return g
}
const tube = (points, r, n = 14, seg = 5) =>
  new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p => v(...p))), n, r, seg)
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1, n = 12) =>
  new T.SphereGeometry(r, n, Math.max(6, n - 4)).scale(sx, sy, sz).translate(x, y, z)

const outline = [
  // along, half height, half width, middle line
  [-0.36, 0.034, 0.022, 0.004],
  [-0.27, 0.052, 0.034, 0.002],
  [-0.13, 0.093, 0.055, 0],
  [0.04, 0.122, 0.07, 0.001],
  [0.2, 0.121, 0.072, 0.006],
  [0.33, 0.098, 0.064, 0.008],
  [0.43, 0.058, 0.044, 0.004],
  [0.485, 0.019, 0.018, -0.004]
]
// A dried river fish, a hand long. All of it can be eaten, so nothing is tied
// to it.
function fish() {
  const parts = []
  // Lying on its side: the height of the body runs along z, its width up. The
  // vertices carry the pattern, so there are enough of them for the scales.
  const n = 26,
    pos = [],
    ids = [],
    rows = [],
    fine = 5
  const between = (a, b, c, d, t) =>
    b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
  for (let i = 0; i < outline.length - 1; i++)
    for (let j = 0; j < fine; j++) {
      const near = [i - 1, i, i + 1, i + 2].map(k => outline[Math.max(0, Math.min(outline.length - 1, k))])
      rows.push([0, 1, 2, 3].map(k => between(...near.map(p => p[k]), j / fine)))
    }
  rows.push(outline.at(-1))
  for (const [x, h, w, m] of rows)
    for (let j = 0; j < n; j++) {
      const a = (tau * j) / n
      pos.push(x, w * S(a) * (1 + 0.1 * S(3 * a)) + 0.012 * S(x * 5), m + h * C(a))
    }
  for (let i = 0; i < rows.length - 1; i++)
    for (let j = 0; j < n; j++) {
      const a = i * n + j,
        b = i * n + ((j + 1) % n)
      ids.push(a, a + n, b, b, a + n, b + n)
    }
  const last = (rows.length - 1) * n
  for (let j = 1; j < n - 1; j++) ids.push(last, last + j + 1, last + j, 0, j, j + 1)
  const hull = new T.BufferGeometry()
  hull.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  hull.setIndex(ids)
  hull.computeVertexNormals()
  // Dark back, honeyed flank with rows of scales, pale belly, a gill line.
  parts.push(
    paint(hull, (x, y, z) => {
      const across = z / 0.12
      const c = mixed(0xf3cf86, 0xd07f24, 0.62 + 0.7 * across)
      if (across > 0.3) c.lerp(other.set(0x54351d), Math.min(0.92, (across - 0.3) * 1.9))
      const scale = Math.abs(S(x * 58 + z * 44) * S(x * 58 - z * 44))
      if (x < 0.23 && x > -0.32) c.multiplyScalar(0.7 + 0.46 * scale)
      if (Math.abs(x - 0.25 + 2.2 * z * z) < 0.017) c.multiplyScalar(0.45)
      if (x > 0.27) c.lerp(other.set(0xd98f35), 0.4)
      return c
    })
  )
  const fan = (at, spread, colour, thick = 0.012) => {
    const shape = new T.Shape()
    shape.moveTo(0, 0)
    for (const p of spread) shape.lineTo(...p)
    shape.closePath()
    const g = new T.ExtrudeGeometry(shape, {
      depth: thick,
      bevelEnabled: true,
      bevelSize: 0.006,
      bevelThickness: 0.004,
      bevelSegments: 1
    })
    // The shape lies in x,z like the fish does.
    g.rotateX(Math.PI / 2).translate(at[0], at[1] + thick / 2, at[2])
    parts.push(
      paint(g, (x, y, z) => mixed(colour, 0x7b4f28, 0.32 + 0.5 * Math.abs(S((x + z * 1.3) * 60)) - 0.2))
    )
  }
  fan(
    [-0.34, 0.004, 0.004],
    [
      [-0.07, 0.05],
      [-0.2, 0.145],
      [-0.155, 0.004],
      [-0.205, -0.135],
      [-0.07, -0.046]
    ],
    0xd99a46
  )
  fan(
    [0.12, 0.005, 0.1],
    [
      [-0.05, 0.07],
      [-0.17, 0.075],
      [-0.2, -0.004]
    ],
    0xbc7d3a
  )
  fan(
    [0.17, 0.052, -0.02],
    [
      [-0.09, 0.035],
      [-0.15, -0.012],
      [-0.075, -0.045]
    ],
    0xe0a451
  )
  for (const side of [1, -1]) {
    parts.push(paint(ball(0.026, 0.352, 0.056 * side, 0.026, 1, 0.55, 1, 10), 0xfff4d3))
    parts.push(paint(ball(0.0155, 0.357, 0.068 * side, 0.026, 1, 0.5, 1, 8), 0x241c18))
  }
  return parts
}

// What is left after a few bites, from the head on. Everything in front of the
// bite is pressed onto its surface, which shows the pale inside. The tail goes
// last. Each stage is made once.
function biteOff(whole, left) {
  const g = whole.clone(),
    { position: p, normal: n, color: c } = g.attributes
  const edge = biteEdge(left)
  const i = Math.max(
      1,
      outline.findIndex(row => row[0] >= edge)
    ),
    [a, b] = [outline[i - 1], outline[i]],
    t = Math.max(0, (edge - a[0]) / (b[0] - a[0]))
  const [, tall, wide, middle] = a.map((k, j) => k + (b[j] - k) * t)
  for (let j = 0; j < p.count; j++) {
    // Inside the section of the body at this place.
    let u = p.getY(j) / wide,
      w = (p.getZ(j) - middle) / tall
    const r = Math.hypot(u, w)
    if (r > 1) {
      u /= r
      w /= r
    }
    const cut = edge - 0.4 * tall * (1 - w * w) + 0.007 * S(w * 11)
    if (p.getX(j) <= cut) continue
    p.setXYZ(j, cut, u * wide, middle + w * tall)
    n.setXYZ(j, 1, 0, 0)
    const inside = mixed(0xf8e6bd, 0xb9793a, (u * u + w * w - 0.55) * 1.6)
    c.setXYZ(j, inside.r, inside.g, inside.b)
  }
  return g
}

// Rice paper, crumpled by hand. The folds are real facets, a stroke of ink
// from the letter it used to be still shows here and there.
function paper() {
  const geo = new T.IcosahedronGeometry(0.19, 3),
    p = geo.attributes.position
  const a = v(0, 0, 0)
  for (let i = 0; i < p.count; i++) {
    a.fromBufferAttribute(p, i).normalize()
    const fold = Math.abs(S(a.x * 6.1 + a.y * 2.7 + 0.6)) + Math.abs(S(a.y * 5.3 - a.z * 4.4 + 1.9))
    const ridge = Math.abs(S(a.z * 7.7 + a.x * 3.1 - 0.8))
    a.multiplyScalar(0.158 + 0.03 * fold + 0.023 * ridge + 0.012 * noise(a.x * 2, a.y * 2, a.z * 2))
    p.setXYZ(i, a.x, a.y, a.z)
  }
  geo.computeVertexNormals()
  const parts = [
    paint(geo, (x, y, z) => {
      const r = Math.hypot(x, y, z)
      const c = mixed(0xd9ccb0, 0xfffaeb, (r - 0.168) / 0.05)
      const stroke = Math.abs(S(x * 13 + y * 21 + 0.5)) < 0.13 && S(z * 19 + x * 7) > 0.15
      return stroke ? c.lerp(other.set(0x4b5a5c), 0.62) : c
    })
  ]
  // A corner of the sheet that sticks out.
  const flap = new T.BufferGeometry()
  const rim = [
    [0.05, 0.16, 0.05],
    [0.17, 0.2, 0.0],
    [0.13, 0.13, 0.14],
    [0.06, 0.13, 0.12]
  ]
  const both = [0, 1, 2, 0, 2, 3, 2, 1, 0, 3, 2, 0]
  flap.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      both.flatMap(i => rim[i]),
      3
    )
  )
  flap.computeVertexNormals()
  parts.push(paint(flap, 0xfdf5df))
  return parts
}

// A hollow wooden bean with a slit, dry beans inside and a red cord.
function bean() {
  const parts = []
  const geo = new T.SphereGeometry(1, 26, 18),
    p = geo.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    // Bent along its length, a little fuller at one end.
    const k = 1 + 0.1 * x
    p.setXYZ(i, 0.235 * x, 0.158 * y * k, 0.158 * z * k - 0.05 * (1 - x * x) + 0.022)
  }
  geo.computeVertexNormals()
  parts.push(
    paint(geo, (x, y, z) => {
      const grain = S(z * 88 + 5 * S(x * 9) + y * 31)
      const c = mixed(0xa85f2a, 0xdc9a4c, 0.55 + 0.28 * grain + 1.3 * y)
      // The slit runs along the outer edge, burnt dark like a carved bell.
      const slit = Math.abs(y - 0.012) < 0.021 && z > 0.05 && Math.abs(x) < 0.17
      if (slit) return c.set(0x3a2113)
      if (Math.abs(y - 0.012) < 0.034 && z > 0.045 && Math.abs(x) < 0.185) return c.multiplyScalar(0.72)
      return c
    })
  )
  for (const [x, y, z] of [
    [-0.075, 0.01, 0.112],
    [0.052, 0.013, 0.112]
  ])
    parts.push(paint(ball(0.024, x, y, z, 1.25, 0.9, 0.8, 8), 0xf0d9a0))
  const cord = 0xd8452b
  parts.push(
    paint(
      tube(
        [
          [-0.2, 0.05, -0.04],
          [-0.265, 0.1, -0.05],
          [-0.33, 0.07, -0.03],
          [-0.3, 0.0, -0.01],
          [-0.222, 0.005, -0.02]
        ],
        0.0165,
        20
      ),
      cord
    ),
    paint(ball(0.034, -0.232, 0.03, -0.03, 1, 1, 1, 9), 0xb93420)
  )
  for (const s of [-1, 1])
    parts.push(
      paint(
        tube(
          [
            [-0.24, 0.02, -0.03],
            [-0.3, -0.05, -0.03 + 0.05 * s],
            [-0.37, -0.1, -0.02 + 0.09 * s]
          ],
          0.013,
          10
        ),
        cord
      )
    )
  return parts
}

// The same coin as in the trick, large enough to be found in the grass.
function coin() {
  const shape = new T.Shape()
  shape.absarc(0, 0, 0.215, 0, tau, false)
  const hole = new T.Path(),
    h = 0.064
  hole.moveTo(-h, -h)
  hole.lineTo(-h, h)
  hole.lineTo(h, h)
  hole.lineTo(h, -h)
  hole.closePath()
  shape.holes.push(hole)
  const disc = new T.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelSegments: 2,
    bevelSize: 0.012,
    bevelThickness: 0.009,
    curveSegments: 30
  })
  disc.translate(0, 0, -0.011).rotateX(-Math.PI / 2)
  const dark = (x, y, z) =>
    mixed(0xe7a63c, 0x9a6a2c, 0.28 + 0.4 * noise(x * 3, y, z * 3) + (Math.hypot(x, z) < 0.18 ? 0.16 : -0.2))
  const parts = [paint(disc, dark)]
  for (const y of [0.0185, -0.0185]) {
    parts.push(
      paint(new T.TorusGeometry(0.203, 0.0125, 6, 34).rotateX(Math.PI / 2).translate(0, y, 0), 0xffcf6b)
    )
    for (let i = 0; i < 4; i++) {
      const a = (tau * i) / 4
      parts.push(
        paint(new T.BoxGeometry(0.014, 0.01, 0.142).translate(0.071, y, 0).rotateY(a), 0xf3bd55),
        // Four small signs, one to each side of the hole.
        paint(new T.BoxGeometry(0.066, 0.009, 0.012).translate(0, y, 0.121).rotateY(a), 0xffd880),
        paint(new T.BoxGeometry(0.012, 0.009, 0.062).translate(0.004, y, 0.127).rotateY(a), 0xffd880),
        paint(new T.BoxGeometry(0.044, 0.009, 0.011).translate(0.006, y, 0.146).rotateY(a), 0xffd880)
      )
    }
  }
  return parts
}

// Three bundles of short crossings, and an end of wool that has come loose.
const wools = {
  '': [0xe75424, 0xffbf60, 0xf78a34],
  松: [0x2c7a62, 0xf2e3a8, 0x4fa37f]
}
export function yarnGeometry(tint = '') {
  const [deep, pale, warm] = wools[tint] ?? wools['']
  const r = ballRadius,
    parts = [paint(new T.SphereGeometry(0.96 * r, 30, 18), deep)]
  const turn = new T.Euler(),
    m = new T.Matrix4()
  for (let i = 0; i < 3; i++)
    for (let j = -1; j <= 1; j++) {
      const strand = new T.TorusGeometry(0.96 * r, 0.012, 5, 45, tau * 0.9)
      strand.scale(...Array(3).fill(1 - 0.015 * Math.abs(j))).translate(0, 0, j * 0.026)
      turn.set(0.46 + i * 2.25, 0.64 * i, 0.29 + i * 1.73)
      parts.push(paint(strand.applyMatrix4(m.makeRotationFromEuler(turn)), j === 0 ? pale : warm))
    }
  parts.push(
    paint(
      tube(
        [
          [0, 0.19, 0],
          [0.067, 0.2, 0.005],
          [0.148, 0.152, 0.019],
          [0.211, 0.05, 0.043],
          [0.254, 0.041, 0.022],
          [0.265, 0.08, 0.035]
        ],
        0.014,
        18
      ),
      pale
    )
  )
  return mergeGeometries(parts)
}
const makers = {
  鱼干: [fish, { roughness: 0.62 }],
  纸团: [paper, { roughness: 0.95 }],
  响豆: [bean, { roughness: 0.55 }],
  铜钱: [coin, { roughness: 0.34, metalness: 0.42 }],
  传球: [() => [yarnGeometry('')], { roughness: 0.78 }],
  衔回: [() => [yarnGeometry('松')], { roughness: 0.78 }]
}

export function offerModels() {
  const shelf = {}
  for (const [kind, [make, look]] of Object.entries(makers)) {
    const material = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0, ...look })
    // The hook for the lighting of the yard: every lit prop carries this mark.
    material.userData.offer = kind
    shelf[kind] = { geometry: mergeGeometries(make()), material }
  }
  const eaten = []
  return {
    shelf,
    // The fish with a share of it left.
    bitten(left) {
      const { geometry } = shelf.鱼干,
        stage = Math.max(1, Math.ceil(left * bites - 1e-6))
      return stage >= bites ? geometry : (eaten[stage] ??= biteOff(geometry, stage / bites))
    },
    make(kind) {
      const mesh = new T.Mesh(shelf[kind].geometry, shelf[kind].material)
      mesh.name = '投放 · ' + kind
      mesh.castShadow = mesh.receiveShadow = true
      return mesh
    }
  }
}
