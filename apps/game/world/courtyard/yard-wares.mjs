// Things a household leaves within reach: enamel, bamboo, rubber and straw.
// One unit is 16 cm; every piece stands on y=0 of its own frame.
import { K, H, tau, blend, bend } from './courtyard-kit.mjs'
import { W } from './courtyard-props.mjs'
const S = Math.sin,
  C = Math.cos
const enamel = 0xf4f1e4,
  navy = 0x2f5f9c

// ---- enamel --------------------------------------------------------------
// White ware dipped blue at the rim. `rim` lists the blue points.
export function enamelled(b, pts, rim, { seg = 28, shade = null } = {}) {
  b.as(K.glaze, () =>
    b.lathe(enamel, 0, 0, 0, pts, {
      seg,
      shade,
      colors: pts.map((_, i) => (rim.includes(i) ? navy : enamel))
    })
  )
}
export function mug(b, x, y, z, s = 1, turn = 0) {
  b.within(
    x,
    y,
    z,
    turn,
    () => {
      enamelled(
        b,
        [
          [0, 0.03],
          [0.36, 0.03],
          [0.38, 0],
          [0.42, 0.06],
          [0.43, 0.84],
          [0.43, 0.84],
          [0.46, 0.92],
          [0.43, 0.95],
          [0.39, 0.9],
          [0.38, 0.12],
          [0, 0.1]
        ],
        [5, 6, 7],
        { shade: [0.5, 0.55, 0.7, 0.95, 1.08, 1, 1.15, 1.1, 0.8, 0.55, 0.5] }
      )
      b.as(K.glaze, () =>
        b.tube(
          navy,
          bend([
            [0.41, 0.74, 0],
            [0.66, 0.72, 0],
            [0.74, 0.5, 0],
            [0.62, 0.28, 0],
            [0.41, 0.24, 0]
          ]),
          0.055,
          { seg: 7 }
        )
      )
    },
    s
  )
}
// ---- bamboo and straw ----------------------------------------------------
// A thermos in its plaited bamboo jacket.
export function thermos(b, x, y, z, s = 1, turn = 0) {
  b.within(
    x,
    y,
    z,
    turn,
    () => {
      b.as(K.weave, () =>
        b.lathe(
          0xc99a56,
          0,
          0,
          0,
          [
            [0, 0.04],
            [0.52, 0.04],
            [0.56, 0],
            [0.6, 0.3],
            [0.6, 1.55],
            [0.52, 1.95],
            [0.36, 2.2],
            [0.3, 2.24]
          ],
          { seg: 24, shade: [0.5, 0.55, 0.7, 0.95, 1.08, 1.05, 0.9, 0.7] }
        )
      )
      b.as(K.wood, () => {
        for (const [h, r] of [
          [0.08, 0.59],
          [1.0, 0.62],
          [1.66, 0.6]
        ])
          b.ring(W.pale, 0, h, 0, r, 0.045, { turn: [H, 0, 0], seg: 24, tube: 5 })
        b.tube(
          W.cane,
          bend([
            [0.58, 1.6, 0],
            [0.94, 1.55, 0],
            [1.0, 1.05, 0],
            [0.86, 0.6, 0],
            [0.6, 0.5, 0]
          ]),
          0.07,
          { seg: 7 }
        )
      })
      b.as(K.metal, () =>
        b.lathe(
          0xc9cbc6,
          0,
          0,
          0,
          [
            [0.32, 2.2],
            [0.33, 2.36],
            [0.33, 2.36],
            [0.35, 2.4],
            [0.33, 2.78],
            [0.26, 2.86],
            [0, 2.88]
          ],
          { seg: 20, shade: [0.7, 0.85, 1, 1.05, 1.15, 1.2, 1.2] }
        )
      )
    },
    s
  )
}
// Plaited straw. The crown points along +y, so a wall peg turns it forward.
// Drawn larger and scaled down, which makes the plait fine.
export function strawHat(b) {
  const q = 2.3,
    big = pts => pts.map(([r, h]) => [r * q, h * q])
  b.within(
    0,
    0,
    0,
    0,
    () => {
      b.as(K.weave, () =>
        b.lathe(
          0xecd6a0,
          0,
          0,
          0,
          big([
            [0.84, 0.02],
            [1.3, 0.02],
            [1.78, -0.12],
            [1.8, -0.08],
            [1.32, 0.08],
            [0.92, 0.12],
            [0.92, 0.12],
            [0.88, 0.5],
            [0.72, 0.76],
            [0.38, 0.88],
            [0, 0.9]
          ]),
          { seg: 40, shade: [0.45, 0.55, 0.75, 1.12, 1.08, 0.95, 0.92, 1, 1.06, 1.1, 1.1] }
        )
      )
      b.as(K.wood, () =>
        b.ring(0xd3b271, 0, -0.1 * q, 0, 1.79 * q, 0.05 * q, { turn: [H, 0, 0], seg: 40, tube: 5 })
      )
      b.as(K.cloth, () =>
        b.lathe(
          0x4a78a8,
          0,
          0,
          0,
          big([
            [0.95, 0.11],
            [0.94, 0.32],
            [0.9, 0.35]
          ]),
          { seg: 40, shade: [0.85, 1.05, 0.9] }
        )
      )
    },
    1 / q
  )
}
// A palm-leaf fan, lying flat with its handle towards +z.
export function palmFan(b, x, y, z, turn, s = 1) {
  b.within(
    x,
    y,
    z,
    turn,
    () => {
      const edge = u => 1.35 * (1 - 0.14 * Math.abs(u) ** 3),
        at = (u, t) => {
          const a = u * 2.0,
            r = 0.12 + (edge(u) - 0.12) * t
          return [S(a) * r * 1.02, 0.05 + 0.028 * t * C(u * 46) + 0.05 * t * t, -C(a) * r]
        }
      b.as(K.slat, () =>
        b.sheet(
          46,
          3,
          (i, j) => [
            ...at((i / 46) * 2 - 1, j / 3),
            0xdac389,
            0.86 + 0.12 * (i % 2) + 0.08 * (j / 3),
            j,
            i / 46
          ],
          { toward: [0, 1, 0], two: true }
        )
      )
      b.as(K.wood, () => {
        b.tube(
          0xb58a4a,
          Array.from({ length: 25 }, (_, i) => at((i / 24) * 2 - 1, 1)),
          0.035,
          { seg: 5 }
        )
        b.rod(W.cane, [0, 0.07, -0.25], [0, 0.05, 1.35], 0.075, 0.06, { seg: 7 })
      })
      b.as(K.weave, () => b.rod(0x9b6b35, [0, 0.07, -0.16], [0, 0.065, 0.2], 0.1, 0.09, { seg: 7 }))
    },
    s
  )
}
// Yard broom of bamboo twigs; leans with `pitch` against what is behind it.
export function broom(b, x, y, z, { pitch = -0.2, turn = 0, roll = 0 } = {}) {
  b.within(x, y, z, [pitch, turn, roll], () => {
    b.as(K.wood, () => {
      b.tube(
        W.bamboo,
        [
          [0, 2.4, 0],
          [0.03, 5, 0.02],
          [-0.04, 8, 0],
          [0, 10.6, 0]
        ],
        0.17,
        { seg: 9, taper: 0.8 }
      )
      for (let i = 0; i < 44; i++) {
        const a = i * 2.39996,
          q = Math.sqrt((i + 0.5) / 44),
          l = 2.9 + 0.9 * b.r()
        b.tube(
          blend(0xa07a3e, 0xd0ae68, b.r()),
          [
            [C(a) * 0.2 * q, 3.5, S(a) * 0.16 * q],
            [C(a) * 0.62 * q, 3.5 - l * 0.5, S(a) * 0.3 * q],
            [C(a) * 1.35 * q + 0.1 * (b.r() - 0.5), 3.55 - l, S(a) * 0.42 * q]
          ],
          0.045,
          { seg: 4, taper: 0.35, caps: false }
        )
      }
    })
    b.as(K.weave, () => {
      for (const h of [2.55, 3.05]) b.rod(0x8d6433, [0, h, 0], [0, h + 0.22, 0], 0.36, 0.33, { seg: 11 })
    })
  })
}
export function stool(b, x, y, z, turn = 0, { r = 1.12, h = 2.35 } = {}) {
  b.within(x, y, z, turn, () => {
    b.as(K.wood, () => {
      for (let i = 0; i < 4; i++) {
        const a = (i + 0.5) * H
        b.rod(
          b.pick([W.cane, W.bamboo]),
          [C(a) * r * 1.02, 0, S(a) * r * 1.02],
          [C(a) * r * 0.74, h - 0.1, S(a) * r * 0.74],
          0.14,
          0.14,
          { seg: 9 }
        )
      }
      b.ring(W.cane, 0, h * 0.4, 0, r * 0.9, 0.075, { turn: [H, 0, 0], seg: 24, tube: 6 })
      b.ring(W.bamboo, 0, h - 0.02, 0, r, 0.15, { turn: [H, 0, 0], seg: 28, tube: 8 })
    })
    b.as(K.weave, () =>
      b.lathe(
        0xd2a55e,
        0,
        0,
        0,
        [
          [r, h - 0.06],
          [r * 0.94, h + 0.05],
          [r * 0.5, h + 0.02],
          [0, h]
        ],
        { seg: 28, shade: [0.8, 1.02, 1.06, 1.04] }
      )
    )
  })
}
// ---- by the door and on the table ----------------------------------------
export function boots(b, x, y, z, turn = 0, c = 0x53704a) {
  for (const [e, a, lean] of [
    [-0.46, 0.1, 0],
    [0.5, -0.16, 0.05]
  ])
    b.within(x, y, z, turn, () =>
      b.within(e, 0, e * 0.24, [0, a, lean], () => {
        b.as(K.glaze, () => {
          b.tube(
            c,
            [
              [0, 0.3, -0.12],
              [0, 0.75, -0.1],
              [0, 1.3, -0.13],
              [0, 1.92, -0.15]
            ],
            0.34,
            { seg: 14, taper: 1.14, caps: false }
          )
          b.ball(c, 0, 0.3, 0.26, 0.37, 0.31, 0.66, { seg: 14 })
          b.ring(blend(c, 0xffffff, 0.3), 0, 1.92, -0.15, 0.385, 0.045, { turn: [H, 0, 0], seg: 16, tube: 5 })
        })
        b.as(K.plain, () => {
          b.lathe(
            0x1f2a1e,
            0,
            0,
            -0.14,
            [
              [0.38, 1.88],
              [0.3, 1.6],
              [0, 1.5]
            ],
            { seg: 14 }
          )
          // One rounded sole and a heel under the shaft.
          b.ball(0xc9bd97, 0, 0.075, 0.3, 0.39, 0.085, 0.7, { seg: 16 })
          b.rod(0xc9bd97, [0, 0, -0.14], [0, 0.17, -0.14], 0.36, 0.35, { seg: 14 })
        })
      })
    )
}
// A saucer of sunflower seeds, with a few husks beside it.
export function seeds(b, x, y, z, s = 1) {
  b.within(
    x,
    y,
    z,
    0,
    () => {
      b.as(K.porcelain, () =>
        b.lathe(
          0xf1f2ea,
          0,
          0,
          0,
          [
            [0, 0.03],
            [0.4, 0.03],
            [0.44, 0],
            [0.74, 0.15],
            [0.86, 0.2],
            [0.72, 0.18],
            [0.42, 0.07],
            [0, 0.06]
          ],
          { seg: 24, shade: [0.5, 0.55, 0.7, 1, 1.14, 1, 0.85, 0.8] }
        )
      )
      b.as(K.crop, () => {
        for (let i = 0; i < 42; i++) {
          const a = i * 2.39996,
            d = i < 36 ? 0.56 * Math.sqrt((i + 0.5) / 36) : 1.05 + 0.35 * b.r()
          b.ball(
            b.pick([0x3b342c, 0x4b4238, 0x6d6353]),
            S(a) * d,
            i < 36 ? 0.1 + 0.16 * (1 - d) : 0.03,
            C(a) * d,
            0.1,
            0.03,
            0.045,
            { seg: 5, r: [0, b.r() * tau, 0.4 * (b.r() - 0.5)] }
          )
        }
      })
    },
    s
  )
}
// ---- on the hall shelf ---------------------------------------------------
export function radio(b, x, y, z, s = 1) {
  b.within(
    x,
    y,
    z,
    0,
    () => {
      b.as(K.wood, () => b.box(0x9a5f35, 0, 0.62, 0, 2.1, 1.24, 0.75, { b: 0.1 }))
      b.as(K.cloth, () => b.box(0xcdb888, -0.42, 0.62, 0.36, 1.0, 0.86, 0.06))
      b.as(K.plain, () => b.box(0xf1e6c4, 0.56, 0.86, 0.37, 0.72, 0.34, 0.05))
      b.as(K.metal, () => {
        for (const e of [0.36, 0.78])
          b.rod(0xd9d2bf, [e, 0.38, 0.36], [e, 0.38, 0.5], 0.14, 0.13, { seg: 12 })
        b.rod(0xc9c9c4, [0.85, 1.22, -0.2], [1.5, 2.3, -0.25], 0.025, 0.02, { seg: 5 })
      })
    },
    s
  )
}
export function folded(b, x, y, z, colours, { w = 2.1, d = 1.5 } = {}) {
  let h = 0
  for (const [c, kind] of colours) {
    const t = 0.3 + 0.1 * b.r()
    b.as(kind, () =>
      b.box(c, x + 0.08 * (b.r() - 0.5), y + h + t / 2, z, w * (0.94 + 0.06 * b.r()), t, d, { b: 0.13 })
    )
    h += t
  }
}
export function bowls(b, x, y, z, n = 4) {
  for (let i = 0; i < n; i++)
    b.within(x, y + i * 0.17, z, i * 1.3, () =>
      b.as(K.porcelain, () =>
        b.lathe(
          0xf0f1ea,
          0,
          0,
          0,
          [
            [0.26, 0],
            [0.3, 0.06],
            [0.58, 0.34],
            [0.68, 0.5],
            [0.62, 0.5],
            [0.5, 0.34],
            [0, 0.2]
          ],
          { seg: 20, shade: [0.6, 0.75, 1, 1.12, 1.05, 0.8, 0.7] }
        )
      )
    )
}
