// Bamboo work left half done in front of the side wing: a basket whose stakes
// still stand open, split strips, a loose coil and the splitting knife.
import { K, H, tau, blend, bend } from './courtyard-kit.mjs'
import { W } from './courtyard-props.mjs'
import { stool } from './yard-wares.mjs'
const S = Math.sin,
  C = Math.cos
const split = [0xd9c07a, 0xc7b465, 0xe2cd90, 0xb9a758]

function openBasket(b, x, y, z) {
  const r = 1.55,
    done = 1.45,
    stakes = 26
  b.within(x, y, z, 0.2, () => {
    b.as(K.weave, () =>
      b.lathe(
        0xcfa65c,
        0,
        0,
        0,
        [
          [0, 0.04],
          [r * 0.8, 0.04],
          [r * 0.84, 0],
          [r * 0.98, done * 0.5],
          [r * 1.04, done],
          [r * 0.98, done],
          [r * 0.9, done * 0.5],
          [0, 0.1]
        ],
        { seg: 30, shade: [0.5, 0.55, 0.7, 0.98, 1.1, 0.95, 0.6, 0.5] }
      )
    )
    b.as(K.slat, () => {
      for (let i = 0; i < stakes; i++) {
        const a = (i / stakes) * tau,
          l = 2.0 + 0.8 * b.r(),
          o = 0.35 + 0.55 * b.r(),
          w = 0.35 * (b.r() - 0.5),
          at = (k, h) => [S(a + w * (k - 1)) * r * k, h, C(a + w * (k - 1)) * r * k]
        b.tube(
          b.pick(split),
          [at(1.0, done * 0.7), at(1.04, done + l * 0.4), at(1.04 + o, done + l)],
          0.055,
          {
            seg: 4,
            taper: 0.7
          }
        )
      }
      // The strip in hand: two rounds loosely laid in, then out over the floor.
      const pts = []
      for (let i = 0; i <= 40; i++) {
        const t = i / 40,
          a = t * tau * 1.55,
          out = Math.max(0, t - 0.72) / 0.28,
          k = r * (1.07 + 0.05 * S(a * 13)) + out * out * 3.1
        pts.push([S(a) * k, done + 0.12 + 0.34 * t - out * out * 1.78, C(a) * k])
      }
      b.tube(0xe6d294, pts, 0.06, { seg: 5 })
    })
  })
}
export const craftSize = { width: 8.4, depth: 4.4 }
export function weaving(b, x, y, z, turn = 0) {
  b.within(x, y, z, turn, () => {
    b.piece(0)
    openBasket(b, 0, 0, 0)
    b.piece(1)
    stool(b, 3.5, 0, -0.55, 0.3, { r: 1.02, h: 1.95 })
    b.piece(2)
    b.as(K.slat, () => {
      // A tied sheaf of strips on the flags, ends not quite even.
      for (let i = 0; i < 24; i++) {
        const u = (i % 8) / 7 - 0.5,
          layer = Math.floor(i / 8),
          l = 6.2 + 1.2 * b.r()
        b.box(
          b.pick(split),
          1.3 + 0.8 * (b.r() - 0.5),
          0.05 + layer * 0.055,
          2.55 + u * 0.72,
          l,
          0.045,
          0.1,
          {
            r: [0, 0.05 * (b.r() - 0.5) + u * 0.07, 0]
          }
        )
      }
      for (let i = 0; i < 4; i++)
        b.ring(b.pick(split), -2.85, 0.07 + i * 0.075, 0.95 + 0.04 * i, 1.0 - 0.05 * (i % 2), 0.045, {
          turn: [H + 0.05 * (b.r() - 0.5), 0, 0],
          seg: 30,
          tube: 4
        })
    })
    b.as(K.weave, () => {
      for (const o of [0.1, 2.9])
        b.rod(0x8d6433, [o - 0.12, 0.13, 2.55], [o + 0.12, 0.13, 2.55], 0.44, 0.44, { seg: 9 })
    })
    // The knife rests across the sheaf.
    b.within(2.1, 0.26, 2.3, [0, 0.75, 0], () => {
      b.as(K.wood, () =>
        b.rod(blend(W.red, W.warm, 0.3), [0, 0.05, 0.5], [0, 0.07, 1.6], 0.13, 0.15, { seg: 9 })
      )
      b.as(K.metal, () => {
        b.box(0x666a68, 0, 0.05, -0.62, 0.42, 0.07, 2.2, { b: 0.03 })
        b.box(0xc8cbc6, 0.2, 0.05, -0.62, 0.07, 0.05, 2.16, { b: 0.02 })
      })
    })
    // Curled shavings, only a few.
    b.as(K.slat, () => {
      for (let i = 0; i < 9; i++) {
        const X = 1.9 + 2.6 * (b.r() - 0.4),
          Z = 1.2 + 1.7 * b.r(),
          g = b.r() * tau,
          s = 0.16 + 0.12 * b.r()
        b.tube(
          0xe7d7a2,
          bend(
            [0, 1.3, 2.6, 3.9].map(t => [X + C(g + t) * s, 0.05 + 0.03 * t, Z + S(g + t) * s]),
            2
          ),
          0.03,
          { seg: 3, caps: false }
        )
      }
    })
  })
}
