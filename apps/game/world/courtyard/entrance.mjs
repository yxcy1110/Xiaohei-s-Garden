import { K, H, mix } from './courtyard-kit.mjs'
import * as P from './courtyard-props.mjs'
import { W } from './courtyard-props.mjs'
import { bowls, folded, radio } from './yard-wares.mjs'
import { floor, FRONT, CUT, ground, stone, door, front, west, east } from './house-plan.mjs'
import { hallLamp } from '#game/world/lighting/lamps.mjs'

// Doorway, the eight painted characters and the interior seen through the open doors.
const glyph = {
  平: [
    [
      [2, 1.6],
      [8, 1.4]
    ],
    [
      [3, 3],
      [3.9, 4.6]
    ],
    [
      [7, 2.8],
      [6, 4.6]
    ],
    [
      [0.8, 5.6],
      [9.2, 5.4]
    ],
    [
      [5, 1.6],
      [5, 9.6]
    ]
  ],
  安: [
    [
      [5, 0.2],
      [5.3, 1.4]
    ],
    [
      [1.4, 1.8],
      [1.1, 3.4]
    ],
    [
      [1.4, 2],
      [8.8, 1.8],
      [8.2, 3.1]
    ],
    [
      [4.6, 3],
      [3.2, 6.2],
      [7.8, 9.4]
    ],
    [
      [7, 4.4],
      [5.6, 7.4],
      [1.8, 9.6]
    ],
    [
      [0.8, 5.2],
      [9.2, 5]
    ]
  ],
  人: [
    [
      [5, 0.8],
      [4.3, 4.8],
      [1, 9.4]
    ],
    [
      [4.7, 4],
      [6.6, 7.2],
      [9.3, 9.3]
    ]
  ],
  家: [
    [
      [5, 0.1],
      [5.3, 1.1]
    ],
    [
      [1.3, 1.6],
      [1, 3]
    ],
    [
      [1.3, 1.7],
      [8.9, 1.5],
      [8.3, 2.8]
    ],
    [
      [2.4, 3.4],
      [7.6, 3.2]
    ],
    [
      [5, 3.4],
      [3.6, 5],
      [1.2, 6.3]
    ],
    [
      [4.2, 4.5],
      [5.7, 6.6],
      [5.3, 9.4],
      [4.2, 8.9]
    ],
    [
      [4.9, 5.7],
      [3.4, 7.1],
      [1.2, 8]
    ],
    [
      [5.4, 7],
      [3.6, 8.6],
      [1.2, 9.6]
    ],
    [
      [8, 4],
      [5.8, 5.6]
    ],
    [
      [5.8, 5.4],
      [7.2, 7.6],
      [9.4, 8.9]
    ]
  ],
  山: [
    [
      [5, 0.8],
      [5, 8.6]
    ],
    [
      [1.5, 3.6],
      [1.5, 8.7],
      [8.6, 8.5]
    ],
    [
      [8.6, 3.4],
      [8.6, 9.2]
    ]
  ],
  水: [
    [
      [5, 0.6],
      [5, 9.2],
      [3.9, 8.6]
    ],
    [
      [1.2, 3.2],
      [3.9, 3],
      [3.2, 5.8],
      [1, 8]
    ],
    [
      [8.4, 2.2],
      [5.6, 4.6]
    ],
    [
      [5.4, 3.8],
      [6.8, 6.4],
      [9.4, 8.2]
    ]
  ],
  天: [
    [
      [2, 1.6],
      [8, 1.4]
    ],
    [
      [1, 4.6],
      [9, 4.4]
    ],
    [
      [5, 1.6],
      [4.5, 5.2],
      [1, 9.4]
    ],
    [
      [5, 4.8],
      [6.6, 7.4],
      [9.4, 9.2]
    ]
  ],
  光: [
    [
      [5, 0.4],
      [5, 4]
    ],
    [
      [2, 1.4],
      [3, 3.2]
    ],
    [
      [8, 1.2],
      [7, 3.2]
    ],
    [
      [0.8, 4.4],
      [9.2, 4.2]
    ],
    [
      [3.8, 4.6],
      [3.2, 7.4],
      [1, 9.4]
    ],
    [
      [6.2, 4.6],
      [6.2, 8.8],
      [9, 8.8],
      [9.2, 7.4]
    ]
  ]
}
function couplet(b, x, text) {
  const w = 1.72,
    h = 9.2,
    y = 16.9
  b.as(K.paper, () =>
    b.sheet(
      3,
      10,
      (i, j) => {
        const s = i / 3 - 0.5,
          t = j / 10
        return [
          x + s * w,
          y - h * t,
          0.055 + 0.05 * Math.abs(s) * (t > 0.9 ? 2.4 : 0.5) + 0.02 * Math.sin(t * 9),
          0xc4281e,
          1
        ]
      },
      { toward: [0, 0, 1] }
    )
  )
  ;[...text].forEach((c, i) =>
    b.within(x, y - 1.35 - i * 2.16, 0.1, 0, () => b.brush(0x241612, glyph[c], 0.138))
  )
}
function doorway(b) {
  const [x0, , x1, y1] = door,
    w = x1 - x0,
    cx = (x0 + x1) / 2,
    sill = floor,
    t = 1.15
  front(b, FRONT, () => {
    b.as(K.wood, () => {
      for (const e of [-1, 1]) {
        b.box(W.beam, cx + e * (w / 2 - t / 2 + 0.18), (sill + y1) / 2, -0.3, t, y1 - sill, 1.55, {
          b: 0.14,
          foot: 0.78
        })
        b.box(W.warm, cx + e * (w / 2 - t - 0.02), (sill + y1) / 2, -0.62, 0.34, y1 - sill, 0.62, {
          b: 0.06,
          foot: 0.8
        })
      }
      b.box(W.beam, cx, y1 - 0.35, -0.26, w + 1.5, 1.35, 1.7, { b: 0.15 })
      b.box(W.warm, cx, y1 - 1.28, -0.62, w - t * 2, 0.42, 0.62, { b: 0.07 })
      for (const e of [-1, 1]) {
        b.within(cx + e * 2.4, y1 - 0.32, 0.56, [H, 0, 0], () =>
          b.lathe(
            W.pale,
            0,
            0,
            0,
            [
              [0.44, 0],
              [0.46, 0.28],
              [0.34, 0.42],
              [0, 0.46]
            ],
            { seg: 12, shade: [0.7, 1, 1.15, 1.1] }
          )
        )
      }
      // The raised timber threshold every village door has.
      b.box(W.warm, cx, sill + 0.42, -0.72, w - t * 2 + 0.3, 1.0, 0.62, { b: 0.12, foot: 0.7 })
    })
    b.as(K.stone, () => {
      b.box(stone[1], cx - w * 0.27, sill - 0.62, 0.1, w * 0.52, 1.2, 1.75, { b: 0.14, foot: 0.7 })
      b.box(stone[3], cx + w * 0.26, sill - 0.6, 0.08, w * 0.5, 1.2, 1.75, { b: 0.14, foot: 0.7 })
      for (const e of [-1, 1])
        b.box(stone[0], cx + e * (w / 2 + 0.42), sill + 0.2, 0.3, 1.7, 2.5, 1.5, { b: 0.22, foot: 0.7 })
    })
    // Low stepping slabs, only a paw thick above the paving.
    b.as(K.stone, () => {
      const q = [
        [14.7, 19.8],
        [19.9, 25.6],
        [25.7, 31.2]
      ]
      q.forEach(([a, e], i) =>
        b.box(stone[(i * 2 + 1) % 6], (a + e) / 2, ground - 0.35, 2.4 + 0.06 * i, e - a, 1.12, 2.7, {
          b: 0.13,
          foot: 0.6
        })
      )
    })
    // Two leaves folded into the hall; the right one shows its face.
    for (const e of [-1, 1])
      b.within(cx + e * (w / 2 - t - 0.1), sill + 0.05, -1.25, [0, e > 0 ? 1.16 : 1.92, 0], () => {
        const lw = 4.9,
          lh = y1 - 1.55 - sill
        b.as(K.wood, () => {
          b.within(e > 0 ? lw : 0, 0, 0, e > 0 ? Math.PI : 0, () => {
            P.panel(b, lw, lh * 0.42, W.warm, { t: 0.6 })
            b.within(0, lh * 0.42, 0, 0, () => P.panel(b, lw, lh * 0.16, W.warm, { t: 0.42 }))
            b.within(0, lh * 0.58, 0, 0, () => P.panel(b, lw, lh * 0.42, W.warm, { t: 0.6 }))
          })
          b.box(W.beam, lw / 2, lh / 2, e * 0.22, lw, lh, 0.12, { f: 0.8 })
        })
        b.as(K.metal, () => {
          for (const s of [-1, 1]) {
            b.within(lw - 0.75, lh * 0.5, s > 0 ? 0.2 : -0.3, [s * H, 0, 0], () =>
              b.lathe(
                0xb58a42,
                0,
                0,
                0,
                [
                  [0.42, 0],
                  [0.4, 0.06],
                  [0.16, 0.1],
                  [0.12, 0.2],
                  [0, 0.22]
                ],
                { seg: 14 }
              )
            )
            b.ring(0xcba04e, lw - 0.75, lh * 0.5 - 0.34, s > 0 ? 0.38 : -0.48, 0.3, 0.05, {
              seg: 18,
              tube: 5
            })
          }
        })
      })
    couplet(b, 14.25, '山水天光')
    couplet(b, 30.62, '平安人家')
  })
}
// Bedding below, a radio at ear height, crockery and one good jar above.
function shelfGoods(b) {
  folded(b, -1.9, 0.95, 0, [
    [0x5d7fa3, K.cloth],
    [0xd9c9a4, K.cloth],
    [0xb4574a, K.cloth],
    [0x8ba7b8, K.cloth]
  ])
  P.basket(b, 1.9, 0.95, 0, 0.95, 1.5)
  radio(b, -1.5, 3.75, 0.1, 1.05)
  folded(
    b,
    1.7,
    3.75,
    0,
    [
      [0xe6dfca, K.paper],
      [0x476a86, K.paper],
      [0xc9b98f, K.paper]
    ],
    { w: 1.5, d: 1.2 }
  )
  bowls(b, -2.2, 6.55, 0.1, 5)
  bowls(b, -0.7, 6.55, -0.1, 3)
  P.jar(b, 2.0, 6.55, 0, 0.85, 0xa56b3c)
  P.teapot(b, 1.6, 9.25, 0, 0.72, { c: 0xb06a45 })
}
// Real depth behind the door: floor, walls, ceiling beams and a lit altar.
function hall(b) {
  const a = CUT + 0.55,
    e = 31.4,
    z0 = -93.3,
    z1 = FRONT - 1.7,
    top = 21.6
  b.as(K.pave, () =>
    b.quad(0x9a7450, [a, floor, z1 + 1.6], [e, floor, z1 + 1.6], [e, floor, z0], [a, floor, z0], {
      toward: [0, 1, 0]
    })
  )
  front(b, z0, () =>
    b.as(K.lime, () =>
      b.facade(0xa98a62, e, top, { from: a, y0: floor, holes: [[12.6, 9.6, 16.4, 15.4, 0.11]] })
    )
  )
  east(b, a, () => b.as(K.lime, () => b.facade(0xa08058, -z0, top, { from: -z1, y0: floor })))
  west(b, e, () => b.as(K.lime, () => b.facade(0xa08058, z1, top, { from: z0, y0: floor })))
  // The garden window stays wholly in front of the outer glass at z -93.46
  // and inside its opening, so neither side shows through the other.
  b.as(K.lamp, () =>
    b.quad(
      0x8fae72,
      [12.6, 9.6, z0 - 0.09],
      [16.4, 9.6, z0 - 0.09],
      [16.4, 15.4, z0 - 0.09],
      [12.6, 15.4, z0 - 0.09],
      { toward: [0, 0, 1], f: [0.22, 0.24, 0.5, 0.44] }
    )
  )
  b.as(K.wood, () => {
    for (let i = 0; i <= 4; i++) b.box(W.dark, 12.6 + i * 0.95, 12.5, z0, 0.22, 5.8, 0.16)
    b.box(W.dark, 14.5, 12.5, z0, 3.8, 0.22, 0.14)
    for (const s of [-1, 1]) {
      b.box(W.beam, 14.5 + s * 2.1, 12.5, z0 + 0.08, 0.5, 6.6, 0.4, { b: 0.07 })
      b.box(W.beam, 14.5, 12.5 + s * 3.1, z0 + 0.08, 4.7, 0.5, 0.4, { b: 0.07 })
    }
    b.sheet(
      8,
      8,
      (i, j) => {
        const x = mix(a, e, i / 8),
          z = mix(z0, z1 + 1.2, j / 8)
        return [x, top, z, 0x9a6a3e, 0.8, z, x]
      },
      { toward: [0, -1, 0] }
    )
    for (const z of [-77, -83.5, -90])
      b.rod(W.warm, [a, top - 0.8, z], [e, top - 0.8, z], 0.62, 0.6, { seg: 12, caps: 0 })
    for (const x of [a + 0.5, e - 0.5])
      for (const z of [-77, -90])
        b.rod(W.warm, [x, floor, z], [x, top - 0.6, z], 0.62, 0.58, { seg: 12, caps: 0 })
    b.box(W.dark, (a + e) / 2, floor + 0.35, z0 + 0.12, e - a, 0.7, 0.22, { b: 0.05 })
  })
  P.altar(b, 22.6, floor, -91.4)
  P.scroll(b, 22.6, 18.6, z0 + 0.12)
  P.scroll(b, 27.9, 17.2, z0 + 0.12, 2.6, 6.4)
  P.hallTable(b, 21.8, floor, -84.2)
  P.shelf(b, 29.8, floor, -83.5, -H, shelfGoods)
  // Off by day. After dark it lights the room and, through the door, the yard.
  P.enamelLamp(b, hallLamp)
}

export { doorway, hall }
