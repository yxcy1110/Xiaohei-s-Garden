// Every plant of the kitchen garden, set where the painting shows it:
// broad greens, climbing beans, the pumpkin that spills over the fence,
// yellow flowers, seedlings and grass at the foot of the pegs.
import {
  G,
  L,
  M,
  add,
  mul,
  sub,
  norm,
  dot,
  cross,
  lerp,
  mix,
  clamp,
  smooth,
  dice,
  tau,
  view,
  metric
} from './kitchen-kit.mjs'
import { frame } from './kitchen-fence.mjs'
const S = Math.sin,
  C = Math.cos,
  PI = Math.PI,
  UP = [0, 1, 0]
const curve = (pts, n) => {
  // Catmull-Rom through a few hand-placed points.
  const out = [],
    m = pts.length - 1,
    p = i => pts[clamp(i, 0, m)]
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
const flat = (d, n) => norm(sub(d, mul(n, dot(d, n))))
// [x, z, size, brightness]
export const greens = [
  [-48.3, -45.3, 1.2, 0.02],
  [-41.3, -44.8, 1.12, 0.03],
  [-64.4, -63.8, 0.98, -0.05],
  [-64.2, -56.9, 1.1, -0.01],
  [-67.6, -51.6, 0.78, -0.04],
  [-36.6, -58.3, 0.92, 0],
  [-55.2, -66.5, 0.66, -0.07]
]
export function plant(leaves, rise) {
  const contacts = []
  greens.forEach(([x, z, s, light], no) => {
    const r = dice(907 + no * 131),
      y = G + rise(x, z) - 0.06,
      turn = r(tau)
    contacts.push([x, z, 3.5 * s, 0.46])
    // Three whorls: spread, arching and upright, as in the drawn rosettes.
    for (const [count, len, wid, pitch, bend, tone, occ, start] of [
      [7, 5.1, 3.0, 0.52, 1.25, 0.47, 0.62, 0],
      [6, 5.0, 3.1, 0.9, 1.62, 0.58, 0.82, 0.45],
      [4, 4.3, 2.7, 1.18, 1.3, 0.69, 1, 0.2],
      [2, 2.4, 1.3, 1.38, 0.5, 0.76, 1, 0.9]
    ])
      for (let i = 0; i < count; i++) {
        const a = turn + start + (i / count) * tau + r(-0.2, 0.2),
          p = pitch + r(-0.12, 0.12),
          k = s * r(0.88, 1.1),
          d = [C(p) * C(a), S(p), C(p) * S(a)],
          n = [-S(p) * C(a), C(p), -S(p) * S(a)]
        leaves.sheet({
          at: [x + C(a) * 0.22 * s, y, z + S(a) * 0.22 * s],
          dir: d,
          up: n,
          len: len * k,
          wid: wid * k * r(0.92, 1.08),
          bend: bend * r(0.85, 1.2),
          twist: r(-0.35, 0.35),
          side: r(-0.25, 0.25),
          fold: r(0.1, 0.24),
          cup: r(0.1, 0.22),
          ripple: r(0.05, 0.13),
          waves: r(1.5, 2.6),
          shape: 'spoon',
          n: 14,
          m: 8,
          kind: L.green,
          tone: tone + light + r(-0.05, 0.05),
          occ,
          loose: 1,
          give: 0.62 * s,
          seed: r()
        })
      }
  })
  return contacts
}
export function beans(leaves, solid, { canes }) {
  const r = dice(2203),
    { z: Z, top, half, at } = frame,
    x0 = at[0] - 1.7,
    x1 = at[2] + 1.8,
    mid = (x0 + x1) / 2,
    span = (x1 - x0) / 2
  const limit = x => 0.9 - 0.34 * Math.abs((x - mid) / span) ** 2.4,
    face = q => Math.min(2.35, half * (1 - q) * 0.86 - 0.8)
  // Stems wind round every cane, thinning towards the ridge.
  for (const { a, b, r: k } of canes) {
    const n = 44,
      end = clamp(limit(a[0]) + 0.05, 0.5, 0.92),
      D = norm(sub(b, a)),
      X = norm(cross(D, [0, 0, 1])),
      Y = cross(D, X),
      ph = r(tau)
    const path = Array.from({ length: n + 1 }, (_, i) => {
      const t = 0.03 + ((end - 0.03) * i) / n,
        q = ph + t * 30
      return add(add(lerp(a, b, t), X, C(q) * (k + 0.09)), Y, S(q) * (k + 0.09))
    })
    leaves.stem(path, 0.1, 0.05, { segs: 4, tone: r(0.38, 0.52), loose: 0, give: 0, seed: r() })
  }
  const cluster = (p, N, down, big, tone, occ, count, seed) => {
    // Two or three heart leaves on their stalks share one joint.
    const X = norm(cross(UP, N)),
      hub = add(add(p, N, 0.35), UP, 0.12)
    leaves.stem(curve([add(p, N, -0.7), p, hub], 4), 0.07, 0.055, {
      segs: 4,
      tone: 0.5,
      occ,
      loose: 0.8,
      give: 0.5,
      seed
    })
    for (let i = 0; i < count; i++) {
      const w = count === 1 ? r(-0.4, 0.4) : ((i / (count - 1)) * 2 - 1) * r(0.62, 0.95),
        len = big * (count === 3 && i === 1 ? 1.1 : r(0.82, 1.02))
      const d = norm(add(add(add(mul(N, r(0.28, 0.52)), down, r(0.6, 1.05)), X, w), UP, r(-0.05, 0.12))),
        n = norm(add(add(mul(N, r(0.65, 1.0)), UP, r(0.45, 0.8)), X, w * 0.45 + r(-0.25, 0.25)))
      leaves.sheet({
        at: add(hub, d, 0.12),
        dir: d,
        up: n,
        len,
        wid: len * r(0.8, 0.93),
        bend: r(0.45, 1.05),
        twist: r(-0.35, 0.35),
        side: r(-0.22, 0.22),
        fold: r(0.1, 0.3),
        cup: r(0.14, 0.3),
        ripple: r(0.02, 0.09),
        shape: 'heart',
        n: 9,
        m: 6,
        kind: L.bean,
        tone: tone + r(-0.07, 0.07),
        occ,
        loose: 0.85,
        give: 0.55,
        seed: r()
      })
    }
  }
  for (const e of [1, -1]) {
    const down = norm([0, -top, e * half]),
      N = norm([0, half, e * top])
    // The foliage hangs inside the frame, so the crossed poles stand clear in
    // front of it from ridge to soil. Hubs also keep off the pole lines.
    for (let j = 0; j < 7; j++) {
      const q0 = 0.19 + j * 0.113
      for (let x = x0 + (j % 2) * 1.25; x < x1 + 0.2; x += 2.5) {
        let X = x + r(-0.45, 0.45)
        const q = q0 + r(-0.035, 0.035)
        if (q > limit(X) - 0.02) continue
        for (const f of at) if (Math.abs(X - f) < 1.2) X = f + (X < f ? -1.2 : 1.2)
        const p = [X, G + top * q, Z + e * (face(q) + r(-0.5, 0.2))]
        // Every third joint sits in the shade, so single leaves read apart.
        cluster(
          p,
          norm(add(N, [r(-0.3, 0.3) + (X - mid) * 0.035, 0, 0])),
          down,
          mix(3.4, 2.9, q) * r(0.9, 1.12),
          mix(0.6, 0.78, q) + r(-0.05, 0.07) - (r() < 0.36 ? 0.17 : 0),
          mix(0.8, 1, smooth(0.02, 0.4, q)),
          r() < 0.3 ? 3 : 2,
          r()
        )
      }
    }
  }
  // The two open ends of the frame, low and broad on the west side.
  for (const [x, e] of [
    [x0 + 1.5, -1],
    [x1 - 1.5, 1]
  ])
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4 - j; i++) {
        const q = 0.12 + j * 0.15 + r(-0.03, 0.03),
          w = half * (1 - q) * 0.58,
          z = Z + (4 - j === 1 ? 0 : mix(-w, w, i / (3 - j || 1))) + r(-0.3, 0.3)
        cluster(
          [x - e * q * 2.4, G + top * q, z],
          norm([e, 0.35, r(-0.3, 0.3)]),
          [0, -1, 0],
          r(2.7, 3.4),
          0.48 + q * 0.2,
          0.72,
          2,
          r()
        )
      }
  // Large quiet leaves fill the inside, so the mass reads as one volume.
  for (let i = 0; i < 78; i++) {
    const x = mix(x0 + 0.6, x1 - 0.6, (i * 0.618034) % 1),
      q = mix(0.05, limit(x) - 0.1, r()),
      e = i % 2 ? 1 : -1,
      z = Z + e * half * (1 - q) * r(0.1, 0.36),
      d = norm([r(-0.7, 0.7), -0.8, e * r(0.2, 0.6)])
    const len = r(3.1, 4.2)
    leaves.sheet({
      at: [x, G + top * q + 0.9, z],
      dir: d,
      up: norm([r(-0.3, 0.3), 0.6, e * 0.9]),
      len,
      wid: len * 0.98,
      bend: 0.6,
      cup: 0.2,
      shape: 'heart',
      n: 5,
      m: 4,
      kind: L.bean,
      tone: 0.27 + r(-0.05, 0.08),
      occ: 0.66,
      loose: 0.4,
      give: 0.35,
      seed: r()
    })
  }
  // Beans, three short gourds and little blossoms hang below the leaves.
  for (let i = 0; i < 15; i++) {
    const e = i % 3 === 2 ? -1 : 1,
      x = mix(x0 + 1.2, x1 - 1.2, (i * 0.618 + 0.13) % 1),
      q = r(0.26, 0.6),
      z = Z + e * (face(q) + r(0.9, 1.35)),
      y = G + top * q,
      len = r(1.5, 2.5),
      big = i % 5 === 1,
      b = r(-0.3, 0.3)
    const path = curve(
        [
          [x, y + 0.5, z - e * 0.3],
          [x, y, z],
          [x + b * 0.5, y - len * 0.5, z + e * 0.12],
          [x + b * 1.4, y - len, z + e * 0.02]
        ],
        8
      ),
      k = big ? 0.34 : 0.12
    solid.rings(
      path,
      path.map((_, j) => (j < 2 ? 0.05 : k * S(PI * Math.min(1, 0.12 + ((j - 1) / 7.4) * 0.9)) ** 0.45)),
      big ? 9 : 6,
      (a, run) => ({ g: [a * (big ? 3 : 1), run, M.pod, i / 15], t: [big ? 0.4 : 0.52, 1, 0, 0] })
    )
  }
  for (let i = 0; i < 9; i++) {
    const e = i % 3 === 2 ? -1 : 1,
      x = mix(x0 + 1, x1 - 1, (i * 0.618 + 0.4) % 1),
      q = r(0.3, limit(x) - 0.12),
      p = [x, G + top * q, Z + e * (face(q) + 1.25)]
    leaves.stem(curve([[x, p[1] - 0.5, p[2] - e * 1.5], [x, p[1] - 0.1, p[2] - e * 0.7], p], 5), 0.06, 0.05, {
      segs: 4,
      tone: 0.52,
      loose: 0.8,
      give: 0.5,
      seed: r()
    })
    bloom(leaves, p, norm([r(-0.5, 0.3), 0.45, e]), 0.46, 0.42, 5, L.daisy, r, {
      shape: 'petal',
      open: 0.35,
      loose: 0.8,
      give: 0.5
    })
  }
  return [
    [mid - 6, Z, 4.6, 0.5],
    [mid - 2, Z, 4.8, 0.5],
    [mid + 2, Z, 4.8, 0.5],
    [mid + 6, Z, 4.6, 0.5]
  ]
}
// A flower head: petals round an axis, then its seeded centre.
function bloom(
  leaves,
  p,
  axis,
  len,
  wid,
  count,
  kind,
  r,
  { shape = 'star', open = 0.18, bend = 0.35, loose = 1, give = 0.8, n = 4, m = 4, fold = 0.16 } = {}
) {
  const a = norm(axis),
    x = norm(cross(a, [0.31, 0.2, 1])),
    y = cross(a, x),
    turn = r(tau)
  for (let i = 0; i < count; i++) {
    const q = turn + (i / count) * tau + r(-0.07, 0.07),
      o = add(mul(x, C(q)), y, S(q)),
      k = len * r(0.92, 1.08)
    leaves.sheet({
      at: add(p, o, len * 0.1),
      dir: norm(add(o, a, open)),
      up: norm(add(a, o, -open)),
      len: k,
      wid: wid * r(0.93, 1.08),
      bend,
      cup: 0.12,
      fold,
      shape,
      n,
      m,
      kind,
      tone: 0.6,
      occ: 1,
      loose: loose * 0.34,
      give: give * 0.34,
      seed: r()
    })
  }
  leaves.disc(add(p, a, len * 0.04), a, len * 0.17, r(), give, loose)
}
export function flowers(leaves, rise) {
  const r = dice(5521),
    contacts = []
  // Painted heads first: x, z, height, size. Big ones make the back row.
  const heads = [
    [-54.4, -35.7, 2.35, 1.18],
    [-50.7, -36.1, 2.75, 1.34],
    [-46.3, -36.4, 2.95, 1.36],
    [-42.2, -36.5, 2.9, 1.26],
    [-38.0, -37.0, 2.8, 1.06],
    [-36.6, -36.2, 3.2, 0.92],
    [-50.9, -33.2, 1.95, 0.92],
    [-46.2, -33.5, 2.35, 1.1],
    [-42.6, -33.9, 2.25, 0.86],
    [-39.7, -34.2, 2.5, 0.92],
    [-37.1, -34.0, 2.2, 0.78],
    [-53.5, -33.2, 1.55, 0.74],
    [-48.3, -34.6, 2.2, 0.78],
    [-44.3, -32.5, 1.7, 0.78],
    [-40.9, -32.7, 1.65, 0.66],
    [-35.2, -35.2, 2.0, 0.72]
  ]
  for (const [x, z, h, k] of heads) {
    const y = G + rise(x, z),
      p = [x + r(-0.3, 0.3), y + h, z + r(-0.3, 0.3)],
      a = norm(add(add(mul(view.near, 0.62), UP, 0.62), [r(-0.32, 0.32), 0, r(-0.32, 0.32)]))
    leaves.stem(
      curve([[x, y - 0.1, z], [x + r(-0.2, 0.2), y + h * 0.55, z + r(-0.2, 0.2)], add(p, a, -0.06)], 5),
      0.075,
      0.05,
      { segs: 4, tone: 0.42, loose: 1, give: 0.8, seed: r() }
    )
    bloom(leaves, p, a, k * 1.06, k * 0.62, r() < 0.4 ? 7 : 6, L.daisy, r, {
      bend: 0.42,
      give: 0.8,
      open: 0.12,
      fold: 0.22
    })
  }
  // Half-open little ones sink into the green between them.
  for (let i = 0; i < 13; i++) {
    const x = mix(-55, -35.6, (i * 0.618 + 0.2) % 1),
      z = mix(-36.6, -32.4, (i * 0.382 + 0.1) % 1)
    if (metric(x, z) > 0.93) continue
    const y = G + rise(x, z),
      h = r(1.5, 2.3),
      a = norm(add(add(mul(view.near, 0.5), UP, 0.7), [r(-0.6, 0.6), 0, r(-0.6, 0.6)]))
    leaves.stem(
      [
        [x, y, z],
        [x + r(-0.2, 0.2), y + h * 0.6, z],
        [x, y + h, z]
      ],
      0.06,
      0.04,
      { segs: 3, tone: 0.46, loose: 1, give: 0.7, seed: r() }
    )
    bloom(leaves, [x, y + h, z], a, r(0.42, 0.58), r(0.26, 0.34), 5, L.daisy, r, {
      bend: 0.2,
      give: 0.7,
      open: 0.5,
      n: 3,
      m: 2
    })
  }
  // A soft, feathery bank of small leaves underneath.
  for (let i = 0; i < 30; i++) {
    const x = mix(-56.2, -34.6, (i + 0.5) / 30) + r(-0.5, 0.5),
      z = mix(-36.4, -32.6, (i * 0.618) % 1) + r(-0.3, 0.3)
    if (metric(x, z) > 0.955) continue
    const y = G + rise(x, z) - 0.08,
      tall = r(1.5, 2.3)
    if (i % 2 === 0) contacts.push([x, z, 1.9, 0.34])
    for (let j = 0; j < 25; j++) {
      const a = r(tau),
        p = r(0.3, 1.3),
        d = [C(p) * C(a), S(p), C(p) * S(a)],
        up = [-S(p) * C(a), C(p), -S(p) * S(a)],
        h = j > 8 ? r(0.15, 0.62) * tall : 0
      leaves.sheet({
        at: [x + C(a) * r(0.9), y + h, z + S(a) * r(0.9)],
        dir: d,
        up,
        len: tall * r(0.45, 0.85),
        wid: r(0.5, 0.86),
        bend: r(0.5, 1.2),
        fold: 0.18,
        cup: 0.1,
        shape: 'lance',
        n: 4,
        m: 2,
        kind: L.small,
        tone: r(0.5, 0.76),
        occ: 0.84,
        loose: 1,
        give: 0.6,
        seed: r()
      })
    }
  }
  return contacts
}
// Pumpkin places: a to the right of the overview, o towards it, h above
// ground, from a point on the fence near its lowest corner.
const root = [-73.2, -36],
  at = (a, o) => [root[0] + 0.669 * a - 0.743 * o, root[1] + 0.743 * a + 0.669 * o]
export const fruits = [
  { at: at(-0.2, 2.75), R: 2.35, H: 1.82, axis: [-0.1, 1, 0.12] },
  { at: at(3.85, 1.95), R: 1.45, H: 1.18, axis: [0.22, 1, 0.1] }
]
export function pumpkin(leaves, solid, rise, ground) {
  const r = dice(7741),
    y0 = (x, z) => (metric(x, z) < 1 ? G + rise(x, z) : ground(x, z)),
    p3 = (a, o, h) => {
      const [x, z] = at(a, o)
      return [x, y0(x, z) + h, z]
    }
  fruits.forEach(({ at: [x, z], R, H, axis }, i) =>
    solid.gourd([x, ground(x, z) + H * 0.86, z], R, H, axis, i ? 9 : 10, 0.21 + i * 0.4)
  )
  const hub = [-67.2, G + rise(-67.2, -43) + 0.2, -43],
    hubs = [hub, p3(-1.6, 1.1, 0.2), p3(-6.2, 0.4, 0.2), p3(3.2, 1.0, 0.2), p3(3.4, -3.6, 0.3)]
  // Ropy runners climb the fence once and creep to the fruit outside.
  const runners = [
    [
      hub,
      p3(-2.4, -3.2, 2.6),
      p3(-1.9, -0.6, 4.95),
      p3(-1.7, 0.75, 3.2),
      hubs[1],
      p3(-0.4, 1.6, 0.25),
      p3(-0.25, 2.2, 2.6)
    ],
    [hub, p3(-7.2, -3.4, 2.2), p3(-6.6, -1.0, 4.9), p3(-6.4, 0.1, 2.6), hubs[2], p3(-7.4, 1.3, 0.15)],
    [hub, p3(1.8, -3.7, 2.4), p3(3.1, -0.9, 4.8), p3(3.2, 0.5, 2.7), hubs[3], p3(3.7, 1.7, 1.9)],
    [hub, p3(1.6, -4.6, 0.5), hubs[4], p3(6.0, -3.9, 0.2)]
  ]
  for (const [i, q] of runners.entries())
    leaves.stem(curve(q, 26), 0.17, i === 3 ? 0.07 : 0.1, {
      segs: 6,
      tone: 0.46,
      loose: 0.12,
      give: 0.05,
      seed: r()
    })
  const petiole = (leaf, seed, tone = 0.52) => {
    let h = hubs[0],
      best = 1e9
    for (const q of hubs) {
      const d = Math.hypot(q[0] - leaf[0], q[2] - leaf[2]) + 0.25 * Math.abs(q[1] - leaf[1])
      if (d < best) {
        best = d
        h = q
      }
    }
    const m = lerp(h, leaf, 0.45)
    m[1] = Math.max(m[1], mix(h[1], leaf[1], 0.72))
    leaves.stem(curve([h, m, leaf], 8), 0.115, 0.075, { segs: 5, tone, loose: 0.7, give: 0.4, seed })
  }
  // a, o, h of the leaf centre, length, drawn direction, brightness.
  const drawn = [
    [-7.4, 0.9, 1.9, 5.3, -105, 0.6],
    [-4.5, 1.4, 2.3, 4.4, 24, 0.56],
    [-9.2, -0.6, 3.6, 5.0, -168, 0.58],
    [-5.4, -0.4, 4.7, 3.9, -8, 0.62],
    [-11.4, -1.6, 3.0, 3.9, -150, 0.52],
    [3.0, 1.1, 3.7, 4.7, -72, 0.6],
    [1.3, 0.8, 4.3, 2.7, 168, 0.54],
    [3.9, -1.5, 6.5, 4.8, -14, 0.7],
    [0.4, -2.2, 6.9, 4.7, 82, 0.6],
    [-2.5, -1.8, 5.9, 4.6, 196, 0.46],
    [5.6, -1.4, 5.0, 4.3, 160, 0.66],
    [8.7, -1.2, 4.7, 4.7, -30, 0.66],
    [0.5, 4.5, 0.95, 4.9, -88, 0.4],
    [5.9, 1.4, 1.5, 3.5, -58, 0.58],
    [2.6, 3.7, 1.0, 3.3, -48, 0.7],
    [-2.8, 1.5, 3.3, 3.5, 12, 0.46],
    [8.8, 0.6, 2.6, 3.5, -38, 0.56],
    [-3.3, -0.5, 5.2, 3.1, 178, 0.56],
    [-9.9, 0.3, 1.0, 3.3, -122, 0.56],
    [-0.9, 0.5, 3.9, 3.8, -92, 0.34],
    [-2.6, 3.1, 0.9, 3.9, -118, 0.36],
    [-4.8, 2.5, 0.9, 3.6, -60, 0.44],
    [6.6, -2.9, 3.4, 3.9, 30, 0.48],
    [-7.6, -2.6, 5.0, 4.3, 120, 0.5],
    [-12.2, -3.4, 2.3, 3.6, -172, 0.44]
  ]
  for (const [a, o, h, len, turn, tone] of drawn) {
    const n = norm(add(add(mul(view.near, 0.62), UP, 0.72), [r(-0.16, 0.16), 0, r(-0.16, 0.16)])),
      q = (turn * PI) / 180,
      d = flat(add(mul(view.right, C(q)), view.up, S(q)), n)
    const c = p3(a, o, 0)
    c[1] = Math.max(c[1], G) + h
    const base = add(add(c, d, -len * 0.42), n, 0.25)
    base[1] = Math.max(base[1], G + 0.35)
    const seed = r()
    petiole(add(base, d, 0.1), seed)
    leaves.sheet({
      at: base,
      dir: norm(add(d, n, 0.18)),
      up: n,
      len,
      wid: len * r(0.9, 1.02),
      bend: r(0.55, 0.85),
      twist: r(-0.22, 0.22),
      side: r(-0.15, 0.15),
      fold: r(0.1, 0.22),
      cup: r(0.12, 0.24),
      ripple: r(0.05, 0.12),
      waves: r(1.8, 2.8),
      shape: 'broad',
      n: 14,
      m: 10,
      kind: L.vine,
      tone: tone - 0.07 + r(-0.06, 0.05),
      occ: tone < 0.42 ? 0.72 : 0.96,
      loose: 0.6,
      give: 0.42,
      seed
    })
  }
  // The hill behind the fence, seen when walking through the garden.
  for (let i = 0; i < 17; i++) {
    const a = i * 2.39996,
      k = r(1.6, 5.2),
      x = hub[0] + C(a) * k * 0.9,
      z = hub[2] + S(a) * k * 1.05
    if (metric(x, z) > 0.9) continue
    const h = r(1.6, 4.1) - k * 0.18,
      d = norm([C(a), r(0.05, 0.35), S(a)]),
      n = norm([-C(a) * 0.2 + r(-0.25, 0.1), 1, -S(a) * 0.2 + r(-0.1, 0.25)]),
      len = r(3.3, 4.6),
      p = [x, G + rise(x, z) + h, z],
      seed = r()
    petiole(p, seed, 0.48)
    leaves.sheet({
      at: p,
      dir: d,
      up: n,
      len,
      wid: len * r(0.9, 1.02),
      bend: r(0.7, 1.05),
      twist: r(-0.25, 0.25),
      fold: r(0.1, 0.22),
      cup: 0.16,
      ripple: r(0.05, 0.11),
      shape: 'broad',
      n: 10,
      m: 8,
      kind: L.vine,
      tone: r(0.44, 0.62),
      occ: 0.84,
      loose: 0.8,
      give: 0.45,
      seed
    })
  }
  // One big open trumpet above the fence, one younger inside, two buds.
  for (const [a, o, h, k, look] of [
    [-0.75, 0.1, 6.15, 1.95, 1],
    [2.6, -5.2, 3.5, 1.25, 0.5]
  ]) {
    const p = p3(a, o, 0)
    p[1] = G + h
    const n = norm(add(mul(view.near, look), UP, 0.55))
    leaves.stem(
      curve([h > 5 ? p3(-1.2, -1.6, 2.8) : hub, add(add(p, n, -1.6), UP, -0.7), add(p, n, -0.5)], 7),
      0.13,
      0.11,
      { segs: 6, tone: 0.52, loose: 0.7, give: 0.4, seed: r() }
    )
    leaves.stem([add(p, n, -0.62), add(p, n, -0.35), add(p, n, -0.02)], 0.12, 0.42, {
      segs: 8,
      tone: 0.6,
      from: 1,
      loose: 0.7,
      give: 0.4,
      seed: r()
    })
    bloom(leaves, p, n, k * 1.05, k * 0.8, 6, L.trumpet, r, {
      shape: 'petal',
      open: 0.34,
      bend: 0.62,
      n: 7,
      m: 6,
      fold: 0.16,
      loose: 0.7,
      give: 0.4
    })
  }
  // Tendrils curl where the runners meet the bamboo.
  for (const [a, o, h, turn] of [
    [-3.3, 0.6, 4.5, 1],
    [2.2, 1.0, 4.3, -1],
    [-8.4, 0.2, 2.7, 1],
    [6.4, -0.2, 3.3, -1]
  ]) {
    const c = p3(a, o, h),
      path = Array.from({ length: 23 }, (_, i) => {
        const t = i / 22,
          q = turn * t * 15,
          k = 0.36 * (1 - t * 0.55)
        return add(c, [C(q) * k + t * 0.7 * turn, t * -0.95, S(q) * k + t * 0.4])
      })
    leaves.stem(path, 0.05, 0.025, { segs: 4, tone: 0.6, loose: 0.6, give: 0.4, seed: r() })
  }
  return [
    [-67.2, -43, 4.6, 0.48],
    [...fruits[0].at, 2.6, 0.5],
    [...fruits[1].at, 1.8, 0.5]
  ]
}
export function understory(leaves, solid, rise, { path }, ground) {
  const r = dice(3319)
  // Seedlings keep the lines of the beds between the large plants.
  const rows = [
    [-52.6, -41.4, -38.6, -41.0, 6],
    [-61.0, -66.0, -60.8, -53.4, 5],
    [-40.2, -60.6, -33.8, -61.6, 3],
    [-62.2, -49.0, -61.9, -40.8, 4]
  ]
  for (const [a, b, c, d, n] of rows)
    for (let i = 0; i < n; i++) {
      const x = mix(a, c, (i + 0.5) / n) + r(-0.45, 0.45),
        z = mix(b, d, (i + 0.5) / n) + r(-0.35, 0.35),
        y = G + rise(x, z) - 0.04,
        k = r(0.55, 1.15),
        t = r(tau)
      for (let j = 0; j < (k > 0.8 ? 6 : 4); j++) {
        const q = t + j * 2.4,
          p = r(0.55, 1.1)
        leaves.sheet({
          at: [x, y, z],
          dir: [C(p) * C(q), S(p), C(p) * S(q)],
          up: [-S(p) * C(q), C(p), -S(p) * S(q)],
          len: k * r(0.85, 1.2),
          wid: k * 0.55,
          bend: r(0.6, 1.2),
          fold: 0.2,
          cup: 0.1,
          shape: 'spoon',
          n: 5,
          m: 4,
          kind: L.green,
          tone: r(0.55, 0.72),
          occ: 0.85,
          loose: 1,
          give: 0.3,
          seed: r()
        })
      }
    }
  // Low weeds by the back of the fence, as drawn beside the west pegs.
  for (const [x, z, k] of [
    [-69.4, -62.2, 1.15],
    [-68.2, -65.0, 0.95],
    [-71.6, -57.4, 0.9],
    [-45.2, -67.0, 0.95],
    [-38.6, -66.0, 1.05],
    [-33.6, -63.0, 0.95],
    [-32.9, -45.6, 0.9],
    [-32.7, -41.2, 1],
    [-72.4, -47.6, 0.85],
    [-61.2, -31.9, 0.9]
  ])
    for (let j = 0; j < 20; j++) {
      const a = r(tau),
        p = r(0.3, 1.3),
        h = r(0.05, 0.8) * k
      leaves.sheet({
        at: [x + C(a) * r(0.8) * k, G + rise(x, z) + h - 0.05, z + S(a) * r(0.8) * k],
        dir: [C(p) * C(a), S(p), C(p) * S(a)],
        up: [-S(p) * C(a), C(p), -S(p) * S(a)],
        len: k * r(0.7, 1.2),
        wid: k * r(0.45, 0.7),
        bend: r(0.5, 1.1),
        fold: 0.2,
        cup: 0.15,
        shape: 'heart',
        n: 4,
        m: 2,
        kind: L.small,
        tone: r(0.4, 0.62),
        occ: 0.7,
        loose: 1,
        give: 0.5,
        seed: r()
      })
    }
  // Grass on both sides of the pegs, thin near the gateway.
  for (let i = 0; i < 430; i++) {
    const s = ((i + r()) / 430) * path.length,
      q = path.at(s),
      out = r() < 0.6,
      o = out ? r(0.35, 1.25) : -r(0.3, 1.1),
      x = q.x + q.nx * o,
      z = q.z + q.nz * o
    if (Math.min(s, path.length - s) < 1.6 || Math.hypot(x - fruits[0].at[0], z - fruits[0].at[1]) < 2)
      continue
    const y = out ? ground(x, z) : G + rise(x, z),
      k = r(0.75, 1.6) * (out ? 1.1 : 0.85),
      light = r(0.34, 0.58)
    for (let j = 0; j < (out ? 7 : 5); j++) {
      const a = r(tau),
        p = r(0.85, 1.45)
      leaves.blade(
        [x + C(a) * 0.16, y - 0.06, z + S(a) * 0.16],
        [C(p) * C(a), S(p), C(p) * S(a)],
        k * r(0.7, 1.2),
        r(0.1, 0.18),
        r(0.5, 1.35),
        light + r(-0.06, 0.08),
        r(),
        0.6
      )
    }
  }
  // Clods gather along the beds; pebbles stay flat on the path.
  for (let i = 0; i < 210; i++) {
    const x = -53.4 + r(-21, 21),
      z = -49.65 + r(-18.4, 18.4)
    if (metric(x, z) > 0.93) continue
    const y = rise(x, z),
      bed = y > 0.1,
      path = Math.abs(z + 50.6) < 2.4 && x > -60
    const stone = r() < 0.36,
      k = (bed ? r(0.12, 0.34) : r(0.07, 0.17)) * (path ? 0.6 : 1)
    solid.lump(
      [x, G + y, z],
      k,
      stone ? r(0.5, 0.8) : r(0.55, 0.95),
      stone ? M.stone : M.clod,
      stone ? r(0.42, 0.62) : r(0.36, 0.6),
      r(),
      r
    )
  }
}
