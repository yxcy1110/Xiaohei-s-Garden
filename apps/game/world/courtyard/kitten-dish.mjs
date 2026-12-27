// The kitten's dish by the door: a shallow enamel bowl, low enough to eat from
// with all four paws on the ground. Shape, place, where to stand and how much
// is left are kept together for whoever animates the meal. Drawing units.
import { Matrix4 } from '#three/three.module.js'
import { K, tau, blend } from './courtyard-kit.mjs'
import { dish, dishShape } from './furnishings.mjs'
export { dish, dishShape, dishSolid, dishStand } from './furnishings.mjs'
import { enamelled } from './yard-wares.mjs'
const S = Math.sin,
  C = Math.cos

// 1 is a full helping, 0 an empty dish. Food sinks and draws in a little. The
// last of it shrinks to a pinch in the middle, and new food spreads from there.
const pinch = 0.18
export function helping(share, out = new Matrix4()) {
  const t = Math.min(1, Math.max(0, share)),
    spread = t < pinch ? 1 - (1 - t / pinch) ** 2 : 1,
    wide = (0.8 + 0.2 * t) * spread,
    high = 0.18 + 0.82 * t
  return out
    .makeScale(wide, high, wide)
    .setPosition(dish.x * (1 - wide), (dish.y + dishShape.well) * (1 - high), dish.z * (1 - wide))
}

// ---- geometry -----------------------------------------------------------
function enamelDish(b) {
  enamelled(
    b,
    [
      [0, 0.05],
      [0.76, 0.05],
      [0.8, 0],
      [0.88, 0.03],
      [1.18, 0.27],
      [1.33, 0.48],
      [1.33, 0.48],
      [1.45, 0.54],
      [1.46, 0.59],
      [1.4, 0.62],
      [1.28, 0.55],
      [1.08, 0.3],
      [0.74, 0.15],
      [0, 0.14]
    ],
    [6, 7, 8, 9],
    { seg: 40, shade: [0.5, 0.5, 0.6, 0.74, 0.92, 1.02, 1, 1.1, 1.16, 1.1, 0.98, 0.9, 0.86, 0.84] }
  )
  // Two old chips show the iron.
  b.as(K.metal, () => {
    for (const [a, s] of [
      [0.7, 0.07],
      [3.9, 0.05]
    ])
      b.ball(0x3a3733, S(a) * 1.445, 0.585, C(a) * 1.445, s, s * 0.6, s, { seg: 6 })
  })
}
// Rice with pumpkin from the plot and three dried fish from the stream.
function supper(b) {
  const r = b.r
  const level = d => dishShape.food + 0.1 - 0.34 * (d / 1.1) ** 2
  b.as(K.crop, () => {
    b.lathe(
      0xf3e3bd,
      0,
      0,
      0,
      [1.12, 1.0, 0.8, 0.5, 0.2, 0].map(d => [d, level(d) - 0.03]),
      { seg: 26, shade: [0.82, 0.92, 1, 1.05, 1.08, 1.08] }
    )
    for (let i = 0; i < 84; i++) {
      const d = 1.0 * Math.sqrt((i + 0.5) / 84),
        a = i * 2.39996
      b.ball(blend(0xfffaea, 0xf0dfb4, r()), S(a) * d, level(d), C(a) * d, 0.125, 0.055, 0.06, {
        seg: 6,
        f: 1.1,
        r: [0.5 * (r() - 0.5), r() * tau, 0.6 * (r() - 0.5)]
      })
    }
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4 + 0.3,
        d = 0.5 + 0.34 * r()
      b.box(blend(0xf08a1e, 0xf6a832, r()), S(a) * d, level(d) + 0.08, C(a) * d, 0.27, 0.2, 0.23, {
        b: 0.05,
        r: [r() * 0.5, r() * 3, r() * 0.5]
      })
    }
    // Backs darker than bellies, tails up: small, but plainly fish.
    for (const [x, z, a, lift] of [
      [-0.16, 0.34, 0.35, 0.12],
      [0.12, -0.02, 0.12, 0.17],
      [0.2, -0.42, -0.3, 0.12]
    ])
      b.within(x, dishShape.food + lift, z, [0, a, 0.1], () => {
        b.ball(0xd9d2bd, 0, 0, 0, 0.56, 0.1, 0.15, { seg: 12, gain: 0.1 })
        b.ball(0x7d8c92, -0.02, 0.035, 0, 0.53, 0.09, 0.12, { seg: 12, gain: 0.25 })
        b.ball(0x1f2022, 0.38, 0.07, 0.085, 0.035, 0.03, 0.03, { seg: 6 })
        for (const e of [-1, 1])
          b.leaf(0x8d9a9c, [-0.5, 0.02, 0], [-1, 0.25, e * 0.6], [0, 1, 0], 0.32, 0.17, {
            flex: 0,
            fold: 0.05
          })
      })
  })
}
const placed = fill => b => b.within(dish.x, dish.y, dish.z, dish.yaw, () => fill(b))
export const dishes = placed(enamelDish),
  meal = placed(supper)
