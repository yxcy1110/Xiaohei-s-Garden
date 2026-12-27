// Wash day: two lengths of printed cotton and a shirt on a line between poles.
// Cloth hangs from its pegs; skin.y keeps the length below the line and tone.a
// how freely that point moves. cloth-wind.mjs turns both into motion.
import { K } from './courtyard-kit.mjs'
import { awning } from './awning.mjs'
import { overLine } from './awning-plan.mjs'
import { W } from './courtyard-props.mjs'
import { poles, lineLength as L } from './cloth-wind.mjs'
const S = Math.sin,
  C = Math.cos
const [[x0, z0], [x1, z1]] = poles
export function laundry(b, y, h, closed = 0) {
  const gather = u => u + closed * (L - 0.48 - (L - u) * 0.238 - u)
  const turn = -Math.atan2(z1 - z0, x1 - x0),
    sag = u => h - 1.1 - 1.0 * (1 - ((2 * u) / L - 1) ** 2)
  // A panel hung at u: width and offset may change with the drop below the line.
  const cloth = (
    u,
    w,
    l,
    c,
    seed,
    { kind = K.print, shape = () => [0, 1], from = 0, nu = 14, nv = 12 } = {}
  ) => {
    const k = b.size,
      old = b.seed
    b.seed = seed
    b.as(kind, () =>
      b.sheet(
        nu,
        nv,
        (i, j) => {
          const s = i / nu - 0.5,
            t = j / nv,
            d = from + t * (l - from),
            [o, f] = shape(t, s),
            fold = 0.2 * S(s * 13 + seed * 9) * (0.22 + 0.78 * t) + 0.09 * S(s * 27 + t * 2) * t
          return [
            gather(u + o + s * w * f * (1 - 0.05 * t)),
            sag(gather(u + o + s * w * f)) - d - 0.1 * C(s * Math.PI * 6) * t * (from ? 0 : 1),
            fold + 0.05 + closed * 0.154 * S(s * 32 + seed * 3),
            c,
            0.92 + 0.13 * C(s * 13 + seed * 9 + 0.6) + (t > 0.94 ? -0.06 : 0),
            s * w * f + o + 4,
            d
          ]
        },
        { toward: [0, 0, 1], two: true }
      )
    )
    for (let q = k; q < b.size; q++)
      b.t[q * 4 + 3] = (0.95 - 0.78 * closed) * Math.min(1, b.s[q * 4 + 1] / 6.4) ** 1.25
    b.seed = old
  }
  const pegs = (u, w) =>
    b.as(K.wood, () => {
      for (const e of [-0.42, 0.42])
        b.box(W.pale, gather(u + e * w), sag(gather(u + e * w)) - 0.05, 0.05, 0.16, 0.62, 0.22, { b: 0.04 })
    })
  b.within(x0, y, z0, turn, () => {
    b.as(K.wood, () => {
      for (const [x, k] of [
        [0, 1],
        [L, 0.97]
      ]) {
        b.tube(
          k === 1 ? W.warm : W.pale,
          [
            [x, -0.9, 0],
            [x + 0.1, h * 0.35, 0.05],
            [x - 0.06, h * 0.7, -0.04],
            [x, h * k + 0.6, 0]
          ],
          0.32,
          { seg: 10, taper: 0.76 }
        )
        b.rod(W.warm, [x - 0.1, h * k - 1.0, -1.9], [x + 0.05, h * k - 0.85, 1.9], 0.21, 0.19, {
          seg: 9,
          end: { kind: K.grain, color: 0xd9b27c }
        })
        b.as(K.weave, () =>
          b.rod(0xb58d4c, [x, h * k - 1.25, 0], [x, h * k - 0.55, 0], 0.36, 0.35, { seg: 10 })
        )
      }
    })
    b.as(K.weave, () =>
      b.tube(
        0xc9ae7c,
        Array.from({ length: 17 }, (_, i) => [(i / 16) * L, sag((i / 16) * L), 0]),
        0.055,
        { seg: 5 }
      )
    )
    cloth(L * 0.19, 2.7, 6.1, 0xeaf1f4, 0.03)
    pegs(L * 0.19, 2.7)
    // The shirt hangs by its hem, so the sleeves point down and out.
    const u = L * 0.475,
      blue = 0xa9c3d6
    cloth(u, 2.5, 4.5, blue, 0.41, { kind: K.cloth, shape: t => [0, 1 + 0.1 * t ** 3] })
    for (const e of [-1, 1])
      cloth(u, 1.0, 5.5, blue, 0.41 + e * 0.05, {
        kind: K.cloth,
        from: 2.7,
        nu: 5,
        nv: 7,
        shape: t => [e * (1.1 + 0.72 * t), 1.02 - 0.12 * t]
      })
    cloth(u, 1.15, 4.72, 0xe9eef0, 0.44, { kind: K.cloth, from: 4.28, nu: 6, nv: 2 })
    pegs(u, 2.5)
    cloth(L * 0.77, 3.2, 7.4, 0xe6eef4, 0.19)
    pegs(L * 0.77, 3.2)
  })
  awning(b, overLine, closed)
}
