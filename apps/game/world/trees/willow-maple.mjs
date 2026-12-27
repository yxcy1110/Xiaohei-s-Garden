// The low red maple in the foreground: a leaning stem and tiers of large,
// drooping, nine-lobed leaves in three clear reds.
import * as T from '#three/three.module.js'
import { mobile } from '#game/mobile.mjs'
import { foldable } from './grain.mjs'
import {
  Wood,
  Leaves,
  blade,
  dice,
  placer,
  project,
  instanced,
  mesh,
  leafPaint,
  holds,
  ramp,
  around,
  v,
  tau
} from './willow-kit.mjs'
import { snowRidges, leafPads } from './snow-kit.mjs'
import { snowFall } from './snow-fall.mjs'
const hue = ramp(['#8a2c22', '#ad3a29', '#d04b32', '#ee6139', '#fc7f50', '#ffa26c'])
const fall = ramp(['#5a1a14', '#93301a', '#c8481f', '#ea6a26', '#fb9238', '#ffbd62'])
// Young leaves are small and coral; a quarter dries russet and stays on.
const bud = ramp(['#94392b', '#bf4f39', '#de6c48', '#f28f5e', '#fab27b', '#ffd6a3'])
const dry = ramp(['#3d1d17', '#612d20', '#8b432c', '#ae5d3b', '#c87f57', '#dca785'])
const stays = 0.25,
  young = 0.74
// Lobe angle in degrees and length; the leaf unit is its longest lobe.
const lobes = [
  [0, 1],
  [37, 0.95],
  [-37, 0.97],
  [75, 0.86],
  [-75, 0.83],
  [113, 0.67],
  [-114, 0.7],
  [153, 0.45],
  [-152, 0.47]
]
const outline = [
    [0, 0],
    [0.26, 0.112],
    [0.45, 0.152],
    [0.62, 0.186],
    [0.82, 0.108],
    [1, 0]
  ],
  // On a phone: a leaf on the tree, and one that lies curled on the ground.
  plain = [
    [0, 0],
    [0.3, 0.128],
    [0.64, 0.188],
    [1, 0]
  ],
  fallen = [
    [0, 0],
    [0.6, 0.2],
    [1, 0]
  ],
  // Where its leaves turn coarse and the crown thins, see grain.mjs.
  cut = [9.5, 6, 9.5]
export function palmate(shape = outline, skin = blade) {
  return skin(
    lobes.map(([deg, long], i) => {
      const a = (deg * Math.PI) / 180,
        s = Math.sin(a),
        c = Math.cos(a),
        rows = []
      for (const [t, w] of shape)
        rows.push(
          [-1, 0, 1].map(u => {
            const k = t * long,
              x = u * w * (0.62 + 0.38 * long),
              bow = 0.045 * Math.sin(t * 3) * (i % 2 ? 1 : -1)
            // Each lobe is folded along its rib and hangs at the tip.
            return [
              s * k + c * (x + bow),
              c * k - s * (x + bow),
              0.055 * Math.sin(Math.PI * t) * (1 - Math.abs(u) * 1.15) - 0.17 * k * k,
              u,
              t,
              i
            ]
          })
        )
      return rows
    })
  )
}
export function redMaple(u, ground) {
  const X = -24,
    Z = 94,
    Y = ground(X, Z),
    r = dice(90217),
    wood = new Wood(),
    leaves = new Leaves(),
    { pixel, local } = placer(X, Z, Y),
    base = [X, Y, Z, 25]
  const c = (x, y, h = 0) => pixel(895 + x / 5, 615 + y / 5, h)
  wood.tube(
    [local(1, -0.9), c(1136, 880), c(1118, 790, 0.4), c(1052, 710, 0.6), c(980, 655, 0.4), c(957, 585, 0)],
    [2.75, 2.2, 1.78, 1.5, 1.2, 0.9],
    { segs: 26, rows: 34, plates: 12, ridge: 0.085, flare: 0.62, lobes: 4, phase: 1.1, tone: 0.47 }
  )
  wood.roots(
    v(X, 0, Z),
    ground,
    [
      [0.75, 8.6, 0.86, 1.1],
      [1.75, 7.0, 0.74, -0.9],
      [2.9, 6.2, 0.68, 0.7],
      [4.1, 6.4, 0.7, -0.8],
      [5.45, 7.4, 0.78, 0.8]
    ],
    0.46
  )
  const limb = (points, radii, o = {}) => {
    wood.tube(points, radii, { segs: 9, rows: 14, plates: 6, ridge: 0.05, tone: 0.36, phase: r() * 6, ...o })
    return points[points.length - 1]
  }
  const left = limb(
    [c(985, 650, 0.3), c(900, 625, 1), c(800, 640, 1.5), c(735, 600, 1.5)],
    [1.02, 0.86, 0.62, 0.5]
  )
  const low = limb([left, c(640, 632, 2), c(520, 600, 2.5), c(380, 585, 2)], [0.46, 0.36, 0.26, 0.14])
  const mid = limb([c(890, 626, 1), c(840, 560, 2), c(800, 500, 3)], [0.5, 0.36, 0.2])
  const top = limb(
    [c(960, 590, 0), c(982, 500, -1), c(940, 455, -2), c(850, 410, -2)],
    [0.88, 0.7, 0.52, 0.3]
  )
  const high = limb([c(975, 495, -1), c(945, 390, -3), c(985, 250, -5)], [0.5, 0.38, 0.18])
  const right = limb(
    [c(965, 560, 0), c(1040, 515, -1), c(1085, 475, -2), c(1150, 470, -2)],
    [0.74, 0.58, 0.42, 0.24]
  )
  const back = limb([c(965, 570, 0), c(1000, 500, -5), c(960, 430, -11)], [0.62, 0.44, 0.22])
  const up = v(0, 1, 0),
    crown = local(-10, 12, -3)
  // One cluster: a bright leaf on top and shaded ones spreading under it.
  function cluster(p, from, size, tone, under = 6) {
    const out = p.clone().sub(crown).setY(0),
      k = Math.min(1, out.length() / 16)
    out.normalize()
    const axis = up
        .clone()
        .addScaledVector(out, 0.42 * k)
        .add(v(-0.1, 0, 0.1))
        .normalize(),
      turn = r() * tau
    const knot = p.clone().addScaledVector(axis, -0.55)
    const mean = from
      .clone()
      .lerp(knot, 0.5)
      .add(v(0, 0.35, 0))
    wood.tube([from, mean, knot], [0.27, 0.18, 0.08], {
      segs: 5,
      rows: 6,
      plates: 4,
      ridge: 0.02,
      tone: 0.32,
      phase: r() * 6
    })
    leaves.add(p, around(axis, turn, -0.04), axis, size * 1.14, tone + r(-0.04, 0.05), r())
    under -= 1
    for (let i = 0; i < under; i++) {
      const a = turn + ((i + 0.5 + r(-0.22, 0.22)) / under) * tau,
        tier = i % 2,
        d = around(axis, a, tier ? -0.34 : -0.12)
      const n = axis
          .clone()
          .addScaledVector(d, tier ? 0.5 : 0.3)
          .normalize(),
        q = p
          .clone()
          .addScaledVector(around(axis, a, 0), size * r(0.42, 0.72))
          .addScaledVector(axis, -0.45 - tier * 0.8)
      leaves.add(q, d, n, size * r(0.74, 0.93), tone - (tier ? 0.5 : 0.31) + r(-0.06, 0.06), r())
    }
  }
  // Centres from the painting: x, y in the enlarged cut-out, depth, branch.
  for (const [x, y, h, from, size, tone, n] of [
    [1000, 135, -10, high, 4.5, 0.83, 7],
    [865, 205, -4, high, 4.0, 0.73, 6],
    [1010, 300, 1, high, 4.5, 0.86, 7],
    [1215, 232, -7, right, 4.0, 0.74, 6],
    [735, 268, -3, top, 3.8, 0.72, 6],
    [785, 352, 4, mid, 4.1, 0.84, 6],
    [1205, 392, -1, right, 4.1, 0.72, 7],
    [520, 338, -2, left, 3.8, 0.69, 6],
    [495, 488, 5, low, 4.1, 0.83, 6],
    [700, 498, 6, left, 4.3, 0.86, 6],
    [265, 455, 0, low, 3.8, 0.65, 6],
    [305, 618, 5, low, 3.8, 0.61, 5],
    [150, 640, 2, low, 3.4, 0.47, 5],
    [560, 612, 1, low, 3.4, 0.44, 5]
  ])
    cluster(c(x, y, h), from, size, tone, n)
  // The depth of the crown: behind, and a few in front that keep the stem free.
  for (const [a, y, h, from, size, tone, n] of [
    [-3, 18.6, -13, back, 4.2, 0.75, 6],
    [4, 15.6, -14, back, 3.9, 0.7, 6],
    [-10, 16.2, -14, back, 4.1, 0.74, 6],
    [-1, 13.6, -18, back, 3.8, 0.6, 6],
    [-17, 13.4, -11, top, 4, 0.7, 6],
    [-24, 10.6, -7, low, 3.8, 0.64, 6],
    [-12, 11.8, -18, back, 3.7, 0.58, 5],
    [-19, 15.2, -5, top, 3.8, 0.7, 5],
    [-14, 19.6, 7, mid, 4.0, 0.8, 6],
    [-22, 15.2, 8, low, 3.8, 0.7, 5],
    [-5, 21.6, 4, high, 4.0, 0.82, 5]
  ])
    cluster(local(a, y, h), from, size, tone, n)
  // Dark leaves fill the middle of each tier.
  for (let i = 0; i < 46; i++) {
    const a = r() * tau,
      k = Math.sqrt(r()),
      x = -10 + k * 17 * Math.cos(a),
      h = -4 + k * 11 * Math.sin(a)
    const p = local(x, 15.4 + 0.17 * x - k * k * 2.4 + r(-1.6, 1.6), h),
      d = around(up, a, r(-0.55, -0.15)),
      [su, sv] = project(p)
    // The fork stays open, as painted.
    if (su > 1052 && sv > 688) continue
    leaves.add(p, d, up.clone().addScaledVector(d, 0.5).normalize(), r(2.8, 3.7), r(0.16, 0.42), r())
  }
  const centre = local(-10, 13, -3),
    ball = () => new T.Sphere(centre.clone(), 29),
    { template, index } = palmate(mobile ? fallen : outline),
    leaf = mobile ? palmate(plain, strips => foldable(blade, strips, 0.62)) : { template, index },
    // Snow bends over the leaf. Cut any coarser than the leaf below, its
    // chords would sink into the hanging lobes and leave bare stripes.
    pad = mobile ? palmate() : { template, index }
  const bark = wood.mesh(u, base, '红枫 · 树干', ball(), undefined, true),
    rows = leaves.rows(r)
  rows.hold = [4, holds(rows.seat[1], 4)]
  const crownMesh = mesh(
    instanced(leaf.template, leaf.index, rows),
    leafPaint(u, base, { hue, fall, bud, dry }, true, {
      spring: young,
      keep: stays,
      boughs: true,
      ...(mobile && { cut, shade: 1.15 })
    }),
    '红枫 · 叶',
    ball(),
    0.8,
    { ranges: leaf.ranges, cut }
  )
  const link = { lead: bark, boughs: true },
    snow = [
      snowRidges(u, base, wood, '红枫 · 枝雪', ball(), link),
      leafPads(u, base, pad.template, pad.index, rows, '红枫 · 叶雪', ball(), {
        spring: young,
        keep: stays,
        ...link
      })
    ]
  const debris = snowFall(u, base)
  return {
    debris,
    litter: { template, index, colours: { hue, fall, bud, dry }, star: true },
    meshes: [bark, crownMesh, ...snow, ...debris.meshes],
    foliage: [[crownMesh, stays]],
    snow,
    trunk: { mesh: bark, x: X, y: Y, z: Z, h: 9, r: 2.2 },
    crown: [{ mesh: crownMesh, x: centre.x, y: Y, z: centre.z, h: 24, r: 19 }],
    solid: [[X, Z, 2.7]]
  }
}
