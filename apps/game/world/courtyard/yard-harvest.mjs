// What came in from the plot and the trees: trays drying in the sun, corn and
// garlic on the wall, a basket still to be sorted and the hoe that dug it.
import { K, H, tau, blend, bend } from './courtyard-kit.mjs'
import { awning } from './awning.mjs'
import { overFood, rackSize } from './awning-plan.mjs'
export { rackSize }
import { W } from './courtyard-props.mjs'
const S = Math.sin,
  C = Math.cos

// ---- drying --------------------------------------------------------------
// A round plaited tray; goods(b,h) lays things on its bottom at height h.
function sieve(b, x, y, z, turn, r, goods) {
  b.within(x, y, z, turn, () => {
    b.as(K.weave, () =>
      b.lathe(
        0xd3a964,
        0,
        0,
        0,
        [
          [0, 0.02],
          [r * 0.95, 0.02],
          [r * 1.01, 0.12],
          [r * 1.03, 0.44],
          [r * 0.98, 0.44],
          [r * 0.94, 0.14],
          [0, 0.1]
        ],
        { seg: 38, shade: [0.5, 0.55, 0.85, 1.05, 1.1, 0.82, 0.98] }
      )
    )
    b.as(K.wood, () => {
      b.ring(W.pale, 0, 0.44, 0, r * 1.02, 0.085, { turn: [H, 0, 0], seg: 38, tube: 6 })
      b.ring(W.cane, 0, 0.14, 0, r * 1.02, 0.06, { turn: [H, 0, 0], seg: 38, tube: 5 })
    })
    goods(b, 0.12, r * 0.88)
  })
}
// Pressed persimmons in rings, each a little different in age.
function persimmons(b, h, r) {
  const ring = 0.6,
    n = Math.floor(r / ring)
  for (let i = 0; i <= n; i++) {
    const m = i ? Math.floor((tau * i * ring) / 0.64) : 1
    for (let k = 0; k < m; k++) {
      const a = (k / m) * tau + i * 0.7,
        d = i * ring + 0.05 * (b.r() - 0.5),
        s = 0.25 + 0.03 * b.r(),
        x = S(a) * d,
        z = C(a) * d,
        c = blend(0xe07a24, 0xb8511c, b.r())
      b.as(K.crop, () => b.ball(c, x, h + 0.12, z, s, 0.14, s, { seg: 9, gain: 0.22 }))
      b.as(K.plain, () => b.ball(0x8a7a42, x, h + 0.245, z, 0.1, 0.03, 0.1, { seg: 5 }))
    }
  }
}
function redPeppers(b, h, r) {
  b.as(K.crop, () => {
    for (let i = 0; i < 74; i++) {
      const d = r * Math.sqrt((i + 0.5) / 74),
        a = i * 2.39996,
        t = b.r() * tau,
        l = 0.34 + 0.16 * b.r(),
        q = 0.12 * (b.r() - 0.5),
        x = S(a) * d,
        z = C(a) * d,
        y = h + 0.09 + 0.07 * b.r()
      b.tube(
        b.pick([0xd8321f, 0xc3241b, 0xe64a28, 0xa81c18]),
        [
          [x - S(t) * l, y, z - C(t) * l],
          [x + C(t) * q, y + 0.04, z - S(t) * q],
          [x + S(t) * l, y - 0.03, z + C(t) * l]
        ],
        0.105,
        { seg: 6, taper: 0.25 }
      )
    }
  })
}
// A small tray of fresh fruit from the tree by the wall.
export function tray(b, x, y, z, r) {
  sieve(b, x, y, z, 0.8, r, (b, h) => {
    for (let i = 0; i < 8; i++) {
      const a = i ? i * 0.898 : 0,
        d = i ? r * 0.56 : 0,
        X = S(a) * d,
        Z = C(a) * d,
        Y = h + (i ? 0.27 : 0.5)
      b.as(K.crop, () =>
        b.ball(blend(0xf19a2c, 0xe57a1e, b.r()), X, Y, Z, 0.32, 0.28, 0.32, { seg: 12, gain: 0.2 })
      )
      b.as(K.plain, () => {
        for (let k = 0; k < 4; k++)
          b.leaf(0x7c8c3e, [X, Y + 0.27, Z], [S(k * H + a), 0.05, C(k * H + a)], [0, 1, 0], 0.17, 0.13, {
            flex: 0
          })
      })
    }
  })
}
// Two trays on bamboo trestles, tipped a little towards the sun.
export function dryingRack(b, x, y, z, turn, closed = 0) {
  const h = rackSize.height
  b.within(x, y, z, turn, () => {
    b.as(K.wood, () => {
      const cane = () => b.pick([W.bamboo, W.cane, W.pale])
      for (const e of [-1, 1])
        for (const s of [-1, 1])
          b.rod(cane(), [e * 4.5, 0, -1.75 * s], [e * 4.4, h + 0.35, 1.62 * s], 0.17, 0.14, { seg: 9 })
      for (const s of [-1, 1]) b.rod(cane(), [-5.6, h, s * 1.42], [5.6, h, s * 1.42], 0.16, 0.14, { seg: 9 })
      b.rod(cane(), [-4.9, h * 0.44, 0], [4.9, h * 0.44, 0], 0.13, 0.12, { seg: 8 })
    })
    b.as(K.weave, () => {
      for (const e of [-1, 1]) {
        b.rod(0x9b6b35, [e * 4.45 - 0.26, h * 0.48, 0], [e * 4.45 + 0.26, h * 0.48, 0], 0.27, 0.27, {
          seg: 9
        })
        for (const s of [-1, 1])
          b.rod(
            0x9b6b35,
            [e * 4.4 - 0.15, h + 0.02, s * 1.46],
            [e * 4.4 + 0.15, h + 0.02, s * 1.46],
            0.24,
            0.24,
            {
              seg: 9
            }
          )
      }
    })
    sieve(b, -2.72, h + 0.16, 0.04, [0.07, 0.4, 0], 2.55, persimmons)
    sieve(b, 2.76, h + 0.16, -0.04, [0.05, 1.7, 0.02], 2.42, redPeppers)
  })
  awning(b, overFood, closed)
}
const grain = 3.4,
  cob = [
    [0.01, -1.26],
    [0.09, -1.2],
    [0.17, -1.0],
    [0.22, -0.72],
    [0.235, -0.44],
    [0.21, -0.2],
    [0.12, -0.06]
  ]
// Cobs tied by their husks around one cord, from y downwards.
export function cornBraid(b, x, y, z, { len = 5.2, n = 17 } = {}) {
  const flex = b.flex
  b.as(K.metal, () => b.rod(0x5a4a3c, [x, y + 0.3, z - 0.5], [x, y + 0.36, z + 0.06], 0.06, 0.06, { seg: 6 }))
  b.as(K.weave, () => b.rod(0xb89358, [x, y + 0.4, z], [x, y - len * 0.8, z], 0.09, 0.07, { seg: 6 }))
  b.flex = 0.05
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1),
      a = i * 2.39996,
      out = S(a) * 0.62,
      fwd = 0.16 + 0.3 * Math.abs(C(a)),
      top = y - 0.15 - t * len * 0.76,
      c = b.pick([0xf0a828, 0xe89a1e, 0xf2ba3c])
    b.within(x + out * 0.35, top, z + 0.05, [-0.2 - fwd * 0.5, 0, out * 0.55], () => {
      // Drawn larger and scaled down: the plait shrinks to rows of kernels.
      b.within(
        0,
        0,
        0,
        a,
        () =>
          b.as(K.weave, () =>
            b.lathe(
              c,
              0,
              0,
              0,
              cob.map(([r, h]) => [r * grain, h * grain]),
              { seg: 11, shade: [0.8, 0.95, 1.1, 1.12, 1.08, 1, 0.8] }
            )
          ),
        1 / grain
      )
      b.as(K.plain, () => {
        for (let k = 0; k < 3; k++) {
          const g = k * 2.1 + i
          b.leaf(0xdcc890, [0, -0.1, 0], [S(g) * 0.55, 0.6, C(g) * 0.55], [S(g), 0.3, C(g)], 0.78, 0.3, {
            flex: 0.05
          })
        }
      })
    })
  }
  b.flex = flex
}
export function garlicBraid(b, x, y, z, { len = 4.2, n = 9 } = {}) {
  const flex = b.flex
  b.as(K.metal, () => b.rod(0x5a4a3c, [x, y + 0.3, z - 0.5], [x, y + 0.36, z + 0.06], 0.06, 0.06, { seg: 6 }))
  b.flex = 0.05
  b.as(K.weave, () => {
    for (const p of [0, 2.1, 4.2])
      b.tube(
        blend(0xd6c596, 0xb8a26c, p / 5),
        Array.from({ length: 15 }, (_, i) => {
          const t = i / 14
          return [x + 0.13 * S(t * 17 + p), y + 0.35 - t * len * 0.86, z + 0.09 * C(t * 17 + p)]
        }),
        0.08,
        { seg: 5 }
      )
  })
  b.as(K.crop, () => {
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1),
        e = i % 2 ? 1 : -1,
        X = x + e * 0.3 * (1 - 0.35 * t),
        Y = y - 0.35 - t * len * 0.8
      b.lathe(
        blend(0xf4ecdf, 0xe3cfd2, b.r()),
        X,
        Y - 0.3,
        z + 0.2,
        [
          [0, 0],
          [0.1, 0.02],
          [0.3, 0.16],
          [0.32, 0.3],
          [0.18, 0.46],
          [0.07, 0.62]
        ],
        { seg: 11, shade: [0.7, 0.8, 1, 1.08, 1.05, 0.9] }
      )
    }
  })
  b.flex = flex
}
// ---- the basket by the wall ----------------------------------------------
function greens(b, x, y, z, turn, n, len, wide, low, high) {
  b.within(x, y, z, turn, () =>
    b.as(K.plain, () => {
      for (let i = 0; i < n; i++) {
        const t = i / n,
          a = i * 2.39996,
          o = 0.25 + 0.75 * t
        b.leaf(
          blend(low, high, 0.25 + 0.75 * b.r()),
          [S(a) * 0.1 * o, 0, C(a) * 0.1 * o],
          [S(a) * o * 0.75, 1, C(a) * o * 0.75],
          [S(a) * 0.7, 0.6, C(a) * 0.7],
          len * (0.8 + 0.3 * b.r()),
          wide,
          { flex: 0, fold: 0.22, base: 0.75 }
        )
      }
    })
  )
}
function radish(b, x, y, z, turn, s = 1) {
  b.within(
    x,
    y,
    z,
    turn,
    () => {
      b.as(K.crop, () =>
        b.lathe(
          0xf3efe2,
          0,
          0,
          0,
          [
            [0.015, -2.0],
            [0.05, -1.72],
            [0.14, -1.5],
            [0.25, -1.24],
            [0.32, -0.9],
            [0.36, -0.45],
            [0.36, -0.1],
            [0.29, 0.1],
            [0.15, 0.18],
            [0, 0.19]
          ],
          {
            seg: 16,
            colors: [
              0xe9dfc8, 0xe9dfc8, 0xefe6d2, 0xf5f1e6, 0xf5f1e6, 0xf3f0e0, 0xdfe4bd, 0xbccf86, 0xa9c071,
              0xa9c071
            ]
          }
        )
      )
      greens(b, 0, 0.1, 0, 0, 8, 1.25, 0.42, 0x3f7f33, 0x86b549)
    },
    s
  )
}
// Chinese cabbage: a tall pale heart in loose green leaves.
function cabbage(b, x, y, z, turn, s = 1) {
  b.within(
    x,
    y,
    z,
    turn,
    () => {
      b.as(K.crop, () => b.ball(0xc9d68c, 0, 0.72, 0, 0.5, 0.95, 0.5, { seg: 11, gain: 0.3 }))
      b.as(K.plain, () => {
        for (let i = 0; i < 20; i++) {
          const a = i * 2.39996,
            t = i / 20,
            o = 0.12 + 0.42 * t * t
          b.leaf(
            blend(0xdfe8ae, 0x79a944, 0.2 + 0.75 * t),
            [S(a) * (0.24 + 0.2 * t), 0.02, C(a) * (0.24 + 0.2 * t)],
            [S(a) * o, 1, C(a) * o],
            [S(a), 0.25, C(a)],
            2.05 - 0.4 * t,
            1.0,
            { flex: 0, fold: -0.24, base: 1.2 }
          )
        }
      })
    },
    s
  )
}
export function pumpkin(b, x, y, z, r = 0.95) {
  b.within(x, y, z, 0.6, () => {
    b.as(K.crop, () => {
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * tau
        b.ball(
          blend(0xe8912c, 0xd2701d, b.r()),
          S(a) * r * 0.5,
          r * 0.68,
          C(a) * r * 0.5,
          r * 0.5,
          r * 0.68,
          r * 0.5,
          {
            seg: 11,
            gain: 0.2
          }
        )
      }
    })
    b.as(K.wood, () =>
      b.tube(
        0x6f7a3a,
        [
          [0, r * 1.2, 0],
          [0.04, r * 1.45, 0.03],
          [0.16, r * 1.7, 0.05]
        ],
        0.11,
        { seg: 7, taper: 0.7 }
      )
    )
  })
}
// A low split-bamboo basket with an arched handle and today's vegetables.
export function harvestBasket(b, x, y, z, turn = 0) {
  const r = 1.75,
    h = 1.75
  b.within(x, y, z, turn, () => {
    b.as(K.weave, () =>
      b.lathe(
        0xb98548,
        0,
        0,
        0,
        [
          [0, 0.05],
          [r * 0.72, 0.05],
          [r * 0.76, 0],
          [r * 0.95, h * 0.45],
          [r * 1.05, h],
          [r * 0.98, h],
          [r * 0.86, h * 0.45],
          [0, h * 0.4]
        ],
        { seg: 30, shade: [0.5, 0.5, 0.62, 0.95, 1.1, 0.95, 0.5, 0.35] }
      )
    )
    b.as(K.wood, () => {
      b.ring(W.cane, 0, h, 0, r * 1.03, 0.13, { turn: [H, 0, 0], seg: 30, tube: 7 })
      b.ring(W.red, 0, 0.08, 0, r * 0.77, 0.09, { turn: [H, 0, 0], seg: 26, tube: 5 })
      for (const s of [-0.09, 0.09])
        b.tube(
          W.cane,
          bend([
            [-r * 1.04, h * 0.6, s],
            [-r * 1.06, h * 1.35, s],
            [-r * 0.72, h * 2.2, s],
            [0, h * 2.52, s],
            [r * 0.72, h * 2.2, s],
            [r * 1.06, h * 1.35, s],
            [r * 1.04, h * 0.6, s]
          ]),
          0.085,
          { seg: 7 }
        )
    })
    cabbage(b, -0.68, h * 0.5, 0.1, [0.3, 0.4, 0.32], 1.06)
    // Radishes lie across the rim with their tops tucked in.
    radish(b, 0.35, h * 1.12, 0.72, [-1.2, 0.35, 0], 1.02)
    radish(b, 0.95, h * 1.14, 0.42, [-1.24, 0.75, 0], 0.92)
    greens(b, 0.5, h * 0.75, -0.7, [-0.3, 0, -0.3], 12, 1.55, 0.46, 0x3a7a34, 0x9cc454)
  })
}
// Iron blade up, foot on the ground, leaning back against the wall.
export function hoe(b, x, y, z, { pitch = -0.17, turn = 0, roll = 0.05 } = {}) {
  b.within(x, y, z, [pitch, turn, roll], () => {
    b.as(K.wood, () =>
      b.tube(
        W.warm,
        [
          [0, 0, 0],
          [0.04, 3.4, 0.03],
          [-0.03, 6.8, 0],
          [0, 9.7, 0]
        ],
        0.17,
        { seg: 9, taper: 0.85 }
      )
    )
    b.as(K.metal, () => {
      b.rod(0x4b4b49, [0, 9.15, -0.05], [0, 9.7, -0.05], 0.24, 0.22, { seg: 9 })
      b.box(0x5a5b58, 0, 9.0, 0.88, 1.15, 0.09, 1.75, { b: 0.03, r: [0.36, 0, 0] })
      b.box(0xb9bab2, 0, 8.67, 1.7, 1.17, 0.07, 0.2, { b: 0.02, r: [0.36, 0, 0] })
    })
  })
}
