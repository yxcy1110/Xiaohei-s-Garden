// Furniture and small belongings of the courtyard house. One unit is 16 cm;
// every piece stands on y=0 of its own frame and faces +z.
import { K, H, tau, blend, mix, bend } from './courtyard-kit.mjs'
const S = Math.sin,
  C = Math.cos,
  PI = Math.PI
export const W = {
  post: 0x9d7046,
  beam: 0x8b6039,
  dark: 0x573b25,
  warm: 0xaa7b4b,
  pale: 0xc59a63,
  cane: 0xcca460,
  bamboo: 0xd8b573,
  red: 0x7e4a2e
}
const leaves = [0x4f8f34, 0x6cab3c, 0x3e7c37, 0x8abf49, 0x5d9d38]
// ---- crockery ------------------------------------------------------------
// Thrown clay: the profile past the flat foot runs as one smooth curve.
// The third coordinate carries the shade along the same curve.
function thrown(b, c, pts, shade, { seg = 26, n = 2 } = {}) {
  const q = bend(
    pts.slice(1).map((p, i) => [p[0], p[1], shade[i + 1]]),
    n
  )
  return b.lathe(c, 0, 0, 0, [pts[0], ...q.map(p => [p[0], p[1]])], {
    seg,
    shade: [shade[0], ...q.map(p => p[2])]
  })
}
export function jar(b, x, y, z, r, c = 0xb8844e, n = 2) {
  const seg = n > 2 ? 36 : 26
  b.within(
    x,
    y,
    z,
    0.4,
    () => {
      b.as(K.glaze, () =>
        thrown(
          b,
          c,
          [
            [0, 0],
            [0.62, 0],
            [0.7, 0.06],
            [0.96, 0.55],
            [1.04, 1.02],
            [0.96, 1.42],
            [0.72, 1.68],
            [0.7, 1.76],
            [0.86, 1.84],
            [0.88, 1.96],
            [0.76, 2.0],
            [0.62, 1.9],
            [0.58, 1.6]
          ],
          [0.5, 0.55, 0.62, 0.86, 1.04, 1.1, 0.86, 0.72, 1.14, 1.28, 1.2, 0.7, 0.35],
          { seg, n }
        )
      )
      b.as(K.plain, () =>
        b.lathe(
          0x2a1a10,
          0,
          0,
          0,
          [
            [0.6, 1.7],
            [0, 1.7]
          ],
          { seg: 16 }
        )
      )
      b.as(K.glaze, () => {
        for (const h of [0.86, 1.18])
          b.ring(blend(c, 0x5c3a1e, 0.5), 0, h, 0, 1.02, 0.025, { turn: [H, 0, 0], seg, tube: 4 })
      })
    },
    r
  )
}
export function teapot(b, x, y, z, s = 1, { c = 0x7fa9cf, kind = K.glaze, turn = 0 } = {}) {
  b.within(
    x,
    y,
    z,
    turn,
    () => {
      b.seed = 0.21 + b.r() * 0.5
      b.as(kind, () => {
        thrown(
          b,
          c,
          [
            [0, 0],
            [0.52, 0],
            [0.56, 0.08],
            [0.92, 0.42],
            [1.02, 0.8],
            [0.9, 1.16],
            [0.6, 1.36],
            [0.52, 1.38]
          ],
          [0.5, 0.55, 0.66, 0.86, 1.05, 1.12, 1.08, 0.8],
          { seg: 36, n: 4 }
        )
      })
      // Printed flowers would smear over the lid and the thin parts.
      b.as(K.glaze, () => {
        const blue = kind === K.porcelain
        b.lathe(
          c,
          0,
          0,
          0,
          [
            [0.6, 1.37],
            [0.6, 1.43],
            [0.5, 1.52],
            [0.3, 1.61],
            [0.1, 1.66]
          ],
          { seg: 36, shade: [0.8, 1.14, 1.18, 1.16, 1.08] }
        )
        b.ball(blue ? 0x5f86bd : c, 0, 1.77, 0, 0.15, 0.15, 0.15, { seg: 14 })
        b.tube(
          c,
          bend([
            [0.8, 0.6, 0],
            [1.2, 0.72, 0],
            [1.46, 1.04, 0],
            [1.66, 1.38, 0]
          ]),
          0.25,
          { seg: 14, taper: 0.48 }
        )
        b.tube(
          blue ? 0xc79a58 : c,
          bend([
            [-0.62, 1.28, 0],
            [-0.88, 1.72, 0],
            [-0.62, 2.22, 0],
            [0, 2.42, 0],
            [0.62, 2.22, 0],
            [0.86, 1.72, 0],
            [0.62, 1.28, 0]
          ]),
          0.085,
          { seg: 9 }
        )
      })
      b.as(K.plain, () =>
        b.within(1.645, 1.37, 0, [0, 0, -0.9], () =>
          b.lathe(
            0x2b221c,
            0,
            0,
            0,
            [
              [0.09, 0.005],
              [0, 0.005]
            ],
            { seg: 8 }
          )
        )
      )
      b.seed = 0
    },
    s
  )
}
export function cup(b, x, y, z, s = 1) {
  b.within(
    x,
    y,
    z,
    b.r() * 6,
    () => {
      b.as(K.porcelain, () =>
        b.lathe(
          0xf3f4ee,
          0,
          0,
          0,
          [
            [0, 0.04],
            [0.2, 0.04],
            [0.22, 0],
            [0.26, 0.05],
            [0.42, 0.34],
            [0.47, 0.56],
            [0.48, 0.58],
            [0.45, 0.58],
            [0.38, 0.34],
            [0.33, 0.3]
          ],
          { seg: 18, shade: [0.6, 0.6, 0.7, 0.8, 1.05, 1.12, 1.15, 1.1, 0.8, 0.75] }
        )
      )
      b.as(K.glaze, () =>
        b.lathe(
          0x9a5a26,
          0,
          0,
          0,
          [
            [0.43, 0.44],
            [0, 0.44]
          ],
          { seg: 14 }
        )
      )
    },
    s
  )
}
export function basket(b, x, y, z, r = 1.7, h = 3.7) {
  b.within(x, y, z, 0.3, () => {
    b.as(K.weave, () =>
      b.lathe(
        0xb98548,
        0,
        0,
        0,
        [
          [0, 0.06],
          [r * 0.8, 0.06],
          [r * 0.84, 0],
          [r * 0.98, h * 0.36],
          [r * 1.06, h * 0.74],
          [r * 1.05, h],
          [r * 0.96, h],
          [r * 0.96, h * 0.7],
          [r * 0.88, h * 0.3],
          [0, h * 0.24]
        ],
        { seg: 28, shade: [0.5, 0.5, 0.6, 0.9, 1.06, 1.12, 0.9, 0.55, 0.36, 0.3] }
      )
    )
    b.as(K.wood, () => {
      for (const [k, t, q] of [
        [1, 1.03, 0.15],
        [0.52, 1.05, 0.1],
        [0.05, 0.87, 0.11]
      ])
        b.ring(k === 1 ? W.cane : W.red, 0, h * k, 0, r * t, q, { turn: [H, 0, 0], seg: 28, tube: 6 })
      for (const e of [-1, 1])
        b.tube(
          W.cane,
          bend([
            [e * r * 1.05, h * 0.8, -0.42],
            [e * r * 1.12, h * 1.08, -0.36],
            [e * r * 1.13, h * 1.18, 0],
            [e * r * 1.12, h * 1.08, 0.36],
            [e * r * 1.05, h * 0.8, 0.42]
          ]),
          0.095,
          { seg: 8 }
        )
    })
  })
}
// ---- joinery -------------------------------------------------------------
// A framed panel with a raised field, w by h, lower left corner at 0,0.
export function panel(b, w, h, c, { t = 0.42, deep = 0.2, z = 0 } = {}) {
  const d = blend(c, W.dark, 0.3)
  for (const e of [0, 1]) {
    b.box(c, t / 2 + e * (w - t), h / 2, z, t, h, 0.34, { b: 0.06 })
    b.box(c, w / 2, t / 2 + e * (h - t), z, w - t * 2 + 0.04, t, 0.32, { b: 0.06 })
  }
  b.box(d, w / 2, h / 2, z - deep * 0.6, w - t * 2 + 0.1, h - t * 2 + 0.1, 0.1)
  b.box(c, w / 2, h / 2, z - deep * 0.25, w - t * 2 - 0.34, h - t * 2 - 0.34, 0.18, { b: 0.09 })
}
export function cabinet(b, x, y, z, turn = 0, { w = 11.4, d = 4.3, h = 6.7 } = {}) {
  const c = W.beam,
    t = 0.62
  b.within(x, y, z, turn, () =>
    b.as(K.wood, () => {
      for (const e of [-1, 1])
        for (const q of [-1, 1])
          b.box(c, e * (w / 2 - t / 2), h * 0.47, q * (d / 2 - t / 2), t, h * 0.94, t, {
            b: 0.08,
            foot: 0.62
          })
      // Three top boards with a visible joint and a slightly proud edge.
      for (let i = 0; i < 3; i++)
        b.box(
          blend(W.warm, W.pale, 0.25 * b.r()),
          0,
          h - 0.22 + 0.02 * b.r(),
          ((i - 1) * (d + 0.7)) / 3,
          w + 1,
          0.44,
          (d + 0.7) / 3 - 0.03,
          { b: 0.08 }
        )
      b.box(W.dark, 0, h * 0.53, -0.06, w - t, h * 0.82, d - t * 1.2, { f: 0.62 })
      for (const q of [1, -1]) {
        b.box(c, 0, h * 0.875, q * (d / 2 - t / 2), w - t * 2, 0.4, t * 0.8, { b: 0.06 })
        b.box(c, 0, h * 0.665, q * (d / 2 - t / 2), w - t * 2, 0.34, t * 0.8, { b: 0.06 })
        b.box(c, 0, h * 0.155, q * (d / 2 - t / 2), w - t * 2, 0.62, t * 0.8, { b: 0.07, f: 0.86 })
      }
      const inner = w - t * 2,
        z0 = d / 2 - t / 2 + 0.1
      for (let i = 0; i < 3; i++) {
        const l = inner / 3
        b.within(-inner / 2 + l * i + 0.05, h * 0.69, z0, 0, () =>
          panel(b, l - 0.1, h * 0.165, W.warm, { t: 0.16 })
        )
      }
      for (let i = 0; i < 2; i++) {
        const l = inner / 2
        b.within(-inner / 2 + l * i + 0.05, h * 0.21, z0, 0, () =>
          panel(b, l - 0.1, h * 0.435, W.warm, { t: 0.46 })
        )
      }
      for (const e of [-1, 1])
        b.within(e * (w / 2 - 0.22), 0, 0, e * H, () =>
          b.within(-d / 2 + t, h * 0.21, 0, 0, () => panel(b, d - t * 2, h * 0.68, c, { t: 0.4 }))
        )
      b.as(K.metal, () => {
        for (let i = 0; i < 3; i++) {
          const X = ((i - 1) * inner) / 3
          b.ball(0xc79a4a, X, h * 0.785, z0 + 0.24, 0.11, 0.11, 0.09, { seg: 8 })
          b.ring(0xd2a856, X, h * 0.755, z0 + 0.27, 0.15, 0.032, { seg: 14, tube: 5 })
        }
        for (const e of [-1, 1]) {
          b.box(0xc09344, e * 0.36, h * 0.43, z0 + 0.19, 0.3, 0.72, 0.05, { b: 0.02 })
          b.ring(0xd2a856, e * 0.36, h * 0.4, z0 + 0.26, 0.15, 0.034, { seg: 14, tube: 5 })
        }
      })
    })
  )
}
export function teaTable(b, x, y, z, turn = 0, { w = 8, d = 8, h = 5.1 } = {}) {
  b.within(x, y, z, turn, () =>
    b.as(K.wood, () => {
      const n = 5
      for (let i = 0; i < n; i++)
        b.box(
          blend(W.warm, W.pale, 0.1 + 0.5 * b.r()),
          0,
          h - 0.2 + 0.02 * b.r(),
          ((i - (n - 1) / 2) * (d - 0.9)) / n,
          w - 0.9,
          0.4,
          (d - 0.9) / n - 0.035,
          { b: 0.05 }
        )
      for (const e of [-1, 1]) {
        b.box(W.warm, e * (w / 2 - 0.23), h - 0.2, 0, 0.46, 0.44, d, { b: 0.08 })
        b.box(W.warm, 0, h - 0.2, e * (d / 2 - 0.23), w - 0.92, 0.44, 0.46, { b: 0.08 })
      }
      for (const e of [-1, 1])
        for (const q of [-1, 1])
          b.box(W.beam, e * (w / 2 - 0.75), h * 0.46, q * (d / 2 - 0.75), 0.68, h * 0.92, 0.68, {
            b: 0.09,
            foot: 0.6
          })
      for (const e of [-1, 1]) {
        b.box(W.beam, 0, h - 0.85, e * (d / 2 - 0.75), w - 2.1, 0.8, 0.26, { b: 0.06, f: 0.92 })
        b.box(W.beam, e * (w / 2 - 0.75), h - 0.85, 0, 0.26, 0.8, d - 2.1, { b: 0.06, f: 0.92 })
        b.box(W.beam, 0, 1.15, e * (d / 2 - 0.75), w - 2.1, 0.34, 0.32, { b: 0.05, f: 0.8 })
        b.box(W.beam, e * (w / 2 - 0.75), 1.5, 0, 0.32, 0.34, d - 2.1, { b: 0.05, f: 0.8 })
      }
    })
  )
}
export function teaSet(b, x, y, z) {
  b.within(x, y, z, 0.15, () => {
    b.as(K.wood, () => {
      b.box(W.dark, 0, 0.09, 0, 4.5, 0.14, 3.0, { b: 0.04 })
      for (const e of [-1, 1]) {
        b.box(W.red, e * 2.2, 0.2, 0, 0.14, 0.26, 3.0, { b: 0.04 })
        b.box(W.red, 0, 0.2, e * 1.45, 4.4, 0.26, 0.14, { b: 0.04 })
      }
    })
    teapot(b, -0.95, 0.16, -0.25, 0.92, { c: 0xf1f3ee, kind: K.porcelain, turn: 0.5 })
    cup(b, 0.75, 0.16, 0.55, 0.95)
    cup(b, 1.55, 0.16, -0.45, 0.95)
    cup(b, 0.45, 0.16, -0.85, 0.9)
  })
  cup(b, x + 2.9, y, z + 1.9, 0.95)
}
// ---- green things --------------------------------------------------------
export function potted(
  b,
  x,
  y,
  z,
  r,
  { c = 0xb5653c, h = r * 1.55, n = 46, size = 0.95, tall = 1.5, flower = null } = {}
) {
  b.within(x, y, z, b.r() * tau, () => {
    b.as(K.cement, () =>
      b.lathe(
        c,
        0,
        0,
        0,
        [
          [0, 0.02],
          [r * 0.66, 0.02],
          [r * 0.7, 0],
          [r * 0.94, h * 0.78],
          [r * 0.94, h * 0.78],
          [r * 1.12, h * 0.8],
          [r * 1.14, h],
          [r * 1.0, h],
          [r * 0.92, h * 0.86]
        ],
        { seg: 20, shade: [0.5, 0.55, 0.66, 1, 0.7, 1.08, 1.2, 1.05, 0.5] }
      )
    )
    b.as(K.bark, () =>
      b.lathe(
        0x4e3828,
        0,
        0,
        0,
        [
          [r * 0.94, h * 0.88],
          [0, h * 0.93]
        ],
        { seg: 12 }
      )
    )
    b.as(K.leaf, () => {
      for (let i = 0; i < n; i++) {
        const a = i * 2.39996,
          t = (i + 0.5) / n,
          q = r * (0.15 + 1.25 * Math.sqrt(t)),
          e = h * 0.9 + tall * (1.05 - 0.95 * t) * (0.75 + 0.4 * b.r()),
          s = size * (0.75 + 0.5 * b.r())
        b.leaf(
          blend(b.pick(leaves), t < 0.5 ? 0xb5d85c : 0x2c6a34, 0.4 * b.r()),
          [C(a) * q * 0.55, e, S(a) * q * 0.55],
          [C(a) * (0.35 + 0.8 * t), 0.62 - 0.55 * t, S(a) * (0.35 + 0.8 * t)],
          [C(a) * 0.35, 0.9, S(a) * 0.35],
          s,
          s * 0.62,
          { flex: 0.12, base: 0.5 }
        )
      }
    })
    if (flower)
      b.as(K.plain, () => {
        for (let i = 0; i < 6; i++) {
          const a = i * 2.4,
            q = r * (0.3 + 0.13 * i),
            e = h * 0.9 + tall * (1.28 - 0.1 * i)
          for (let k = 0; k < 5; k++) {
            const g = (k * tau) / 5 + i
            b.ball(
              blend(flower, 0xffffff, 0.2 * b.r()),
              C(a) * q + C(g) * 0.15,
              e,
              S(a) * q + S(g) * 0.15,
              0.14,
              0.08,
              0.14,
              { seg: 6, gain: 0.25 }
            )
          }
          b.ball(0xffd45e, C(a) * q, e + 0.06, S(a) * q, 0.07, 0.06, 0.07, { seg: 6 })
        }
      })
  })
}
// Climber on the corner post; it reaches the eave and feels along the beam.
export function climber(b, x, y, z, r, h) {
  const at = (a, v, k) => [x + S(a) * k, y + v, z + C(a) * k]
  b.as(K.bark, () => {
    for (let s = 0; s < 4; s++)
      b.tube(
        s % 2 ? 0x7c7a3c : 0x6b5a34,
        Array.from({ length: 27 }, (_, i) => {
          const t = i / 26
          return at(
            s * 1.7 + t * (4.5 + s * 0.7) * (s % 2 ? -1 : 1),
            t * h * (0.98 - 0.13 * s) - 0.2,
            r + 0.09 + 0.04 * S(i + s)
          )
        }),
        0.105,
        { seg: 6, taper: 0.4 }
      )
  })
  b.as(K.leaf, () => {
    for (let i = 0; i < 128; i++) {
      const v = b.r() ** 1.05,
        a = b.r() * tau,
        k = r + 0.16 + 0.5 * b.r() * (1 - 0.3 * v),
        p = at(a, 0.4 + v * h * 0.98, k),
        s = (0.72 + 0.48 * b.r()) * (1.12 - 0.3 * v)
      b.leaf(
        blend(b.pick(leaves), v > 0.55 ? 0xb4d95a : 0x2d6b35, 0.45 * b.r()),
        p,
        [S(a) * 0.55 + (b.r() - 0.5) * 0.7, -0.62 + 0.4 * b.r(), C(a) * 0.55 + (b.r() - 0.5) * 0.7],
        [S(a) * 0.8, 0.55, C(a) * 0.8],
        s,
        s * (i % 3 ? 1.05 : 0.94),
        { lobed: i % 3 === 0, flex: 0.1 + 0.18 * b.r(), base: 0.52, fold: 0.14 }
      )
    }
    for (let i = 0; i < 40; i++) {
      const t = b.r(),
        west = b.r() < 0.6,
        o = 0.25 + 0.6 * b.r(),
        p = west
          ? [x - 0.5 - o, y + h + 0.35 - 1.5 * t * b.r(), z - t * 6.5]
          : [x + t * 5, y + h + 0.2 - 1.4 * b.r() * t, z + 0.5 + o],
        s = 0.65 + 0.45 * b.r()
      b.leaf(
        blend(b.pick(leaves), 0xb4d95a, 0.4 * b.r()),
        p,
        [west ? -0.5 : b.r() - 0.5, -0.7, west ? b.r() - 0.5 : 0.5],
        [west ? -0.8 : 0.1, 0.55, west ? 0.1 : 0.8],
        s,
        s * 0.9,
        { lobed: true, flex: 0.22, base: 0.6 }
      )
    }
  })
  // Open five-petalled flowers, each facing away from the post.
  for (let i = 0; i < 11; i++) {
    const a = mix(-2.4, 1.2, b.r()),
      p = at(a, h * (0.25 + 0.7 * b.r()), r + 0.74),
      o = [S(a), 0.25, C(a)],
      s = [C(a), 0, -S(a)]
    b.as(K.plain, () => {
      for (let k = 0; k < 5; k++) {
        const g = (k * tau) / 5 + i
        b.leaf(0xf6cf52, p, [s[0] * C(g) + o[0] * 0.35, S(g), s[2] * C(g) + o[2] * 0.35], o, 0.36, 0.36, {
          flex: 0.1,
          base: 0.8
        })
      }
      b.ball(0xd98a2c, p[0] + o[0] * 0.05, p[1] + 0.02, p[2] + o[2] * 0.05, 0.07, 0.07, 0.07, { seg: 7 })
    })
  }
}
export function chillies(b, x, y, z, n = 36, len = 5.4) {
  const flex = b.flex
  b.as(K.metal, () =>
    b.rod(0x5a4a3c, [x, y + 0.5, z - 0.45], [x, y + 0.55, z + 0.05], 0.07, 0.07, { seg: 6 })
  )
  b.as(K.wood, () => b.rod(0xb89358, [x, y + 0.55, z], [x, y - len * 0.86, z], 0.05, 0.05, { seg: 5 }))
  b.flex = 0.1
  for (let i = 0; i < n; i++) {
    const t = i / n,
      a = i * 2.4,
      e = y - t * len * 0.86,
      q = 0.2 + 0.3 * S(PI * Math.min(1, 0.25 + t)),
      l = 0.95 + 0.35 * b.r(),
      p = [x + C(a) * q * 0.4, e, z + S(a) * q * 0.4 + 0.05],
      m = [x + C(a) * q * 1.25, e - l * 0.45, z + S(a) * q * 0.9 + 0.12],
      o = [x + C(a) * q * 1.35, e - l, z + S(a) * q * 0.8 + 0.1]
    b.as(K.crop, () =>
      b.tube(b.pick([0xd8321f, 0xc3241b, 0xe64a28, 0xb31d1a]), [p, m, o], 0.155, { seg: 7, taper: 0.22 })
    )
    b.as(K.leaf, () => b.rod(0x6f8d38, [x, e + 0.1, z], p, 0.045, 0.07, { seg: 5, caps: 0 }))
  }
  b.flex = flex
}
// ---- inside the hall -----------------------------------------------------
export function altar(b, x, y, z) {
  b.within(x, y, z, 0, () => {
    b.as(K.wood, () => {
      b.box(W.red, 0, 6.35, 0, 12.4, 0.42, 2.5, { b: 0.09 })
      for (const e of [-1, 1]) {
        b.box(W.red, e * 6.0, 6.75, 0, 0.5, 0.5, 2.4, { b: 0.12 })
        for (const q of [-1, 1]) b.box(W.red, e * 5.2, 3.1, q * 0.85, 0.52, 6.2, 0.52, { b: 0.07 })
        b.box(W.red, e * 5.2, 1.0, 0, 0.4, 0.4, 1.5, { b: 0.05 })
      }
      b.box(W.red, 0, 5.65, 1.0, 9.9, 0.85, 0.24, { b: 0.07 })
      for (let i = 0; i < 4; i++) b.box(W.warm, -3.7 + i * 2.47, 5.65, 1.16, 2.0, 0.5, 0.1, { b: 0.05 })
    })
    b.as(K.porcelain, () => {
      for (const e of [-1, 1]) {
        b.seed = 0.3 + e * 0.1
        b.within(e * 4.5, 6.56, 0, 0, () =>
          thrown(
            b,
            0xf0f1ea,
            [
              [0, 0],
              [0.42, 0],
              [0.46, 0.05],
              [0.78, 0.95],
              [0.82, 1.35],
              [0.56, 1.95],
              [0.34, 2.25],
              [0.34, 2.6],
              [0.52, 2.85],
              [0.44, 2.85]
            ],
            [0.6, 0.6, 0.7, 0.95, 1.05, 1.05, 0.9, 0.95, 1.15, 0.8],
            { seg: 24 }
          )
        )
      }
      b.seed = 0
    })
    b.as(K.metal, () => {
      b.lathe(
        0xb98a45,
        0,
        6.56,
        0.1,
        [
          [0, 0],
          [0.5, 0],
          [0.54, 0.08],
          [0.24, 0.22],
          [0.18, 0.95],
          [0.42, 1.12],
          [0.42, 1.2],
          [0, 1.2]
        ],
        { seg: 16, shade: [0.6, 0.6, 0.8, 0.9, 0.95, 1.1, 1.2, 1] }
      )
    })
    b.as(K.lamp, () => b.ball(0xffb45c, 0, 8.02, 0.1, 0.17, 0.34, 0.17, { seg: 10 }))
  })
}
export function scroll(b, x, y, z, w = 4.6, h = 8.2) {
  b.within(x, y, z, 0, () => {
    b.as(K.cloth, () => b.box(0xb99a63, 0, -h / 2, 0, w, h, 0.05))
    b.as(K.paper, () => b.box(0xeadcb4, 0, -h * 0.48, 0.04, w * 0.8, h * 0.74, 0.03))
    b.as(K.wood, () => {
      b.rod(W.dark, [-w / 2 - 0.3, 0, 0.02], [w / 2 + 0.3, 0, 0.02], 0.14, 0.14, { seg: 9 })
      b.rod(W.dark, [-w / 2 - 0.45, -h, 0.05], [w / 2 + 0.45, -h, 0.05], 0.19, 0.19, { seg: 9 })
    })
    // Two ink hills, a mist gap and a small red seal.
    b.as(K.plain, () => {
      for (const [o, e, m, c] of [
        [-0.5, -5.0, 1.5, 0x7b8274],
        [0.55, -5.3, 2.3, 0x545d54]
      ])
        b.sheet(
          16,
          1,
          (i, j) => {
            const s = (i / 16) * 2 - 1
            return [
              ((o + s * 1.05) * w) / 4.6,
              ((e + (j ? 0 : m * Math.exp(-s * s * 5) + 0.1 * (1 - s * s) * S(s * 9 + o * 4))) * h) / 8.2,
              0.065 + 0.004 * m,
              c,
              j ? 1.9 : 1
            ]
          },
          { toward: [0, 0, 1] }
        )
      b.box(0xb23a28, w * 0.27, -h * 0.775, 0.07, 0.32, 0.32, 0.02)
    })
  })
}
export function hallTable(b, x, y, z) {
  b.within(x, y, z, 0, () =>
    b.as(K.wood, () => {
      b.box(W.red, 0, 5.0, 0, 5.9, 0.42, 5.9, { b: 0.09 })
      for (const e of [-1, 1]) {
        for (const q of [-1, 1]) b.box(W.red, e * 2.5, 2.45, q * 2.5, 0.52, 4.9, 0.52, { b: 0.07 })
        b.box(W.red, 0, 4.4, e * 2.5, 4.6, 0.72, 0.24, { b: 0.06 })
        b.box(W.red, e * 2.5, 4.4, 0, 0.24, 0.72, 4.6, { b: 0.06 })
      }
    })
  )
  for (const e of [-1, 1])
    b.within(x + e * 5.1, y, z, -e * H, () =>
      b.as(K.wood, () => {
        b.box(W.red, 0, 2.75, 0, 3.1, 0.3, 2.8, { b: 0.07 })
        for (const q of [-1, 1]) {
          b.box(W.red, q * 1.3, 1.35, 1.15, 0.34, 2.7, 0.34, { b: 0.05 })
          b.box(W.red, q * 1.3, 3.5, -1.2, 0.34, 7.0, 0.34, { b: 0.05, r: [-0.04, 0, 0] })
        }
        b.box(W.red, 0, 6.7, -1.32, 3.4, 0.6, 0.28, { b: 0.1 })
        b.box(W.red, 0, 4.75, -1.25, 0.95, 3.5, 0.18, { b: 0.05 })
        b.box(W.red, 0, 0.9, 1.15, 2.4, 0.26, 0.24, { b: 0.04 })
      })
    )
  teapot(b, x - 0.6, y + 5.21, z + 0.3, 0.72, { c: 0xf1f3ee, kind: K.porcelain, turn: 2.4 })
  cup(b, x + 1.2, y + 5.21, z + 0.9, 0.8)
}
// A dark green enamel shade on its flex, hung from the beam. The lamp kind
// glows by itself once the evening lights it.
export function enamelLamp(b, { x, y, z, hook }) {
  const old = b.seed
  b.seed = 0.4
  b.within(x, y, z, 0, () => {
    const h = hook - y
    b.as(K.porcelain, () =>
      b.lathe(
        0xe9e6da,
        0,
        h - 0.26,
        0,
        [
          [0, 0],
          [0.2, 0],
          [0.26, 0.08],
          [0.2, 0.26],
          [0, 0.26]
        ],
        { seg: 12 }
      )
    )
    b.as(K.plain, () => b.rod(0x2a2522, [0, 0.98, 0], [0, h - 0.24, 0], 0.045, 0.045, { seg: 6 }))
    b.as(K.glaze, () =>
      b.lathe(
        0x2f6350,
        0,
        0,
        0,
        [
          [1.12, -0.02],
          [1.1, 0.06],
          [0.86, 0.36],
          [0.42, 0.62],
          [0.22, 0.7],
          [0.2, 0.96],
          [0.12, 1.02],
          [0, 1.02]
        ],
        { seg: 28, shade: [0.8, 1.05, 1.1, 1, 0.8, 0.9, 1.1, 1] }
      )
    )
    b.as(K.lamp, () => {
      b.lathe(
        0x8f7a56,
        0,
        0,
        0,
        [
          [0.2, 0.6],
          [0.42, 0.56],
          [0.84, 0.3],
          [1.07, 0.03],
          [1.12, -0.02]
        ],
        { seg: 28, shade: [1.2, 1.05, 0.8, 0.6, 0.5] }
      )
      b.ball(0xffe2ae, 0, 0.16, 0, 0.24, 0.32, 0.24, { seg: 12 })
    })
  })
  b.seed = old
}
export function shelf(b, x, y, z, turn, fill) {
  b.within(x, y, z, turn, () => {
    b.as(K.wood, () => {
      for (const e of [-1, 1])
        for (const q of [-1, 1]) b.box(W.beam, e * 3.6, 5.6, q * 1.0, 0.46, 11.2, 0.46, { b: 0.06 })
      b.box(W.dark, 0, 5.6, -1.05, 7.2, 11, 0.12, { f: 0.7 })
      for (const h of [0.8, 3.6, 6.4, 9.1, 11.1]) b.box(W.beam, 0, h, 0, 7.5, 0.3, 2.3, { b: 0.05 })
    })
    fill?.(b)
  })
}
