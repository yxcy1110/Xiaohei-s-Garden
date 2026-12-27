// A bamboo rocking chair. The runners are arcs of one circle, so a tilt is a
// roll without slipping: turn round the centre of that circle and move the
// centre along by the same arc. The pose is a pure function of its angle, no
// state is kept here, and a replay that sets the same angle gets the same chair.
import { Matrix4, Vector3 } from '#three/three.module.js'
import { K, blend, mix, bend, clamp, smooth } from './courtyard-kit.mjs'
import { W } from './courtyard-props.mjs'
import { rocker, facing } from './furnishings.mjs'
export { rocker, rockerSolid } from './furnishings.mjs'
const S = Math.sin,
  C = Math.cos

// The swing left `t` seconds after a push of `kick` radians.
export const rockAfter = (kick, t) => (t < 0 ? 0 : kick * Math.exp(-rocker.settle * t) * C(rocker.rate * t))
// What the wind does to an empty chair. The clock runs at a fixed rate and
// only the reach follows the wind.
export const rockIdle = (time, wind) =>
  (0.004 + 0.02 * smooth(0.45, 1.9, wind)) * S(rocker.rate * time) * (0.7 + 0.3 * S(0.31 * time))
const axis = new Vector3(facing[1], 0, -facing[0]),
  back = new Matrix4(),
  hub = new Vector3(rocker.x, rocker.y + rocker.radius, rocker.z)
export function rockPose(angle, out = new Matrix4()) {
  const a = clamp(angle, -rocker.limit, rocker.limit),
    roll = rocker.radius * a
  out.makeRotationAxis(axis, a)
  out.setPosition(hub.x + facing[0] * roll, hub.y, hub.z + facing[1] * roll)
  return out.multiply(back.makeTranslation(-hub.x, -hub.y, -hub.z))
}

// Seat and back in one line, from the front lip to the headrest: [z, y].
const line = [
  [3.3, 2.72],
  [3.12, 3.12],
  [2.4, 3.3],
  [1.0, 2.96],
  [-0.5, 2.74],
  [-1.62, 3.2],
  [-2.42, 4.6],
  [-3.2, 6.55],
  [-4.0, 8.45],
  [-4.42, 9.12],
  [-4.86, 9.34]
]
export function rockingChair(b) {
  const R = rocker.radius,
    t = 0.19,
    cane = () => b.pick([W.cane, W.bamboo, W.pale]),
    runner = a => [(R - t) * S(a), R - (R - t) * C(a)],
    foot = z => R - Math.sqrt((R - t) ** 2 - z * z),
    curve = bend(
      line.map(([z, y]) => [0, y, z]),
      7
    )
  const bar = (p, q, r = 0.13) => b.rod(cane(), p, q, r, r * 0.96, { seg: 10 })
  b.within(rocker.x, rocker.y, rocker.z, rocker.yaw, () => {
    b.as(K.wood, () => {
      for (const e of [-1, 1]) {
        const x = e * 2.12
        b.tube(
          W.cane,
          Array.from({ length: 25 }, (_, i) => {
            const [z, y] = runner(mix(-0.57, 0.5, i / 24))
            return [x, y, z]
          }),
          t,
          { seg: 11 }
        )
        b.tube(
          W.bamboo,
          curve.map(([, y, z]) => [e * 1.92, y - 0.12, z]),
          0.16,
          { seg: 9 }
        )
        bar([x, foot(2.55), 2.55], [x, 4.66, 2.72], 0.17)
        bar([x, foot(-2.3), -2.3], [x, 4.95, -2.5], 0.17)
        bar([x, foot(-0.1) + 0.06, -0.1], [x, 2.75, 2.6], 0.1)
        bar([x, foot(0.1) + 0.06, 0.1], [x, 2.9, -2.4], 0.1)
        // One bent culm makes the arm: down from the back, over, and curled.
        b.tube(
          W.cane,
          bend(
            [
              [x * 0.93, 6.0, -3.05],
              [x * 1.02, 5.25, -2.5],
              [x * 1.07, 4.98, -1.2],
              [x * 1.09, 4.86, 1.0],
              [x * 1.08, 4.78, 2.7],
              [x * 1.07, 4.5, 3.3],
              [x * 1.06, 4.08, 3.24],
              [x * 1.05, 3.98, 2.9]
            ],
            5
          ),
          0.19,
          { seg: 11, taper: 0.86 }
        )
      }
      for (const [z, y, r] of [
        [4.05, runner(0.455)[1] + 0.05, 0.12],
        [-4.55, runner(-0.52)[1] + 0.05, 0.12],
        [2.6, 2.72, 0.13],
        [-2.42, 2.9, 0.13],
        [2.56, 1.25, 0.1],
        [-2.32, 1.25, 0.1]
      ])
        bar([-2.12, y, z], [2.12, y, z], r)
      bar([-2.05, 9.28, -4.8], [2.05, 9.28, -4.8], 0.17)
      // Split slats follow the line, polished lighter where one sits.
      let run = 0,
        next = 0.12
      for (let i = 1; i < curve.length; i++) {
        const [, y0, z0] = curve[i - 1],
          [, y1, z1] = curve[i],
          l = Math.hypot(y1 - y0, z1 - z0)
        while (next < run + l) {
          const f = (next - run) / l
          b.box(blend(cane(), 0xefd9a4, 0.35 * b.r()), 0, mix(y0, y1, f), mix(z0, z1, f), 3.82, 0.085, 0.25, {
            b: 0.03,
            r: [-Math.atan2(y1 - y0, z1 - z0), 0, 0],
            f: 0.92 + 0.16 * b.r()
          })
          next += 0.31
        }
        run += l
      }
    })
    b.as(K.weave, () => {
      for (const x of [-1.15, 0, 1.15])
        b.tube(
          0x9b6b35,
          curve.map(([, y, z]) => [x, y - 0.075, z]),
          0.05,
          { seg: 5 }
        )
      for (const e of [-1, 1])
        for (const [y, z] of [
          [4.62, 2.71],
          [4.85, -2.48],
          [0.66, 2.55],
          [0.6, -2.31]
        ])
          b.rod(0xa87c3e, [e * 2.13, y - 0.17, z], [e * 2.13, y + 0.17, z], 0.235, 0.235, { seg: 11 })
    })
    // Indigo cushion and a small printed roll for the neck.
    b.as(K.cloth, () => {
      b.ball(0x7899b4, 0, 3.12, 0.62, 1.62, 0.25, 1.4, { seg: 22, r: [0.12, 0, 0], gain: 0.2 })
      for (const e of [-1, 1]) b.ball(0x58809f, e * 1.42, 8.22, -3.6, 0.09, 0.3, 0.3, { seg: 10 })
    })
    const old = b.seed
    b.seed = 0.07
    b.as(K.print, () => b.ball(0xeef2ef, 0, 8.22, -3.6, 1.45, 0.4, 0.4, { seg: 18, gain: 0.18 }))
    b.seed = old
  })
}
