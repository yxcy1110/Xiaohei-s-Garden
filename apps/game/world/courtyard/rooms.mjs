import { slope, verge, ridge, edgeTiles } from './roof.mjs'
import { plinth, frameWindow, shutter, eaveBeam, column, sill, blind } from './joinery.mjs'
import { doorway, hall } from './entrance.mjs'
import { K, H, blend, mix } from './courtyard-kit.mjs'
import * as P from './courtyard-props.mjs'
import { W } from './courtyard-props.mjs'
import { garlicBraid } from './yard-harvest.mjs'
import {
  floor,
  X0,
  X1,
  FRONT,
  BACK,
  MID,
  WX,
  WE,
  WZ,
  RIDGE,
  EAVE,
  WEAVE,
  CUT,
  ground,
  lime,
  stone,
  seal,
  door,
  lattice,
  mainY,
  wingY,
  cleft,
  tiles,
  skipMain,
  skipWing,
  front,
  rear,
  west,
  east
} from './house-plan.mjs'

// The same columns on a slope that is seen from the other side.
const mirror = ({ u0, u1, cols }) => ({ u0: -u1, u1: -u0, cols })
// ---- the three regions ---------------------------------------------------
function westBay(b) {
  front(b, FRONT, () => {
    b.as(K.lime, () =>
      b.facade(lime, CUT, 27, { from: X0, y0: 0, holes: [lattice], top: u => mainY(u, FRONT) - 0.45 })
    )
    frameWindow(b, lattice, { bars: 10, seed: 1.63, surround: 0.95 })
    plinth(b, X0 - 0.22, CUT)
  })
  west(b, X0, () => {
    const w = [-85.4, 10, -79.4, 16.2, 0.9]
    b.as(K.lime, () =>
      b.facade(lime, FRONT, 31, {
        from: BACK,
        y0: 0,
        holes: [w],
        top: u => mainY(X0, u) - 0.55,
        us: [MID, -86.5, -75.5]
      })
    )
    frameWindow(b, w, { bars: 5, seed: 1.41 })
    plinth(b, BACK - 0.22, FRONT + 0.22)
  })
  rear(b, BACK, () => {
    const w = [-4, 10.4, 5, 16.4, 0.9]
    b.as(K.lime, () => b.facade(lime, -X0, 25.1, { from: -CUT, y0: -1.4, holes: [w] }))
    frameWindow(b, w, { glass: true, seed: 0.34 })
    plinth(b, -CUT, -X0 + 0.22, -1.4, 6)
  })
  east(b, CUT - 0.04, () =>
    b.as(K.lime, () =>
      b.facade(0xe2d2b0, -BACK, 31, { from: -FRONT, y0: ground, top: u => mainY(CUT, -u) - 0.6, us: [-MID] })
    )
  )
  b.as(K.pave, () =>
    b.quad(
      0xa98662,
      [X0, floor, FRONT - 0.9],
      [CUT, floor, FRONT - 0.9],
      [CUT, floor, BACK],
      [X0, floor, BACK],
      { toward: [0, 1, 0] }
    )
  )
  slope(b, {
    at: [0, MID],
    turn: 0,
    ...tiles.west,
    y: (u, d) => mainY(u, MID + d),
    last: false,
    wall: 10.4,
    flat: 22.42,
    cast: 14
  })
  slope(b, {
    at: [0, MID],
    turn: Math.PI,
    ...mirror(tiles.west),
    y: (u, d) => mainY(-u, MID - d),
    first: false,
    wall: 13
  })
  const edge = u => mainY(-15, MID + u)
  verge(b, [-15, MID], -H, edge, -EAVE, EAVE, { purlins: [-13, -6.6, 0, 6.6, 12.6] })
  edgeTiles(b, [-15, MID], -H, edge, 0, EAVE)
  edgeTiles(b, [-15, MID], -H, edge, 0, -EAVE)
  ridge(b, -15.1, CUT, mainY, 'x', { end: false })
  column(b, -12, -68, 20.2)
  eaveBeam(b, -14.4, CUT, -68, 1)
  b.as(K.wood, () => {
    b.box(W.beam, -12, 21.0, -69.5, 0.95, 1.3, 3.2, { b: 0.12 })
    b.box(W.beam, -14.5, 21.0, -68, 0.36, 1.1, 0.86, { b: 0.12 })
    // A cut bracket steadies the post under the beam.
    for (const [w, h, y] of [
      [3.1, 0.5, 19.6],
      [2.2, 0.5, 19.12],
      [1.3, 0.5, 18.64]
    ])
      b.box(W.warm, -11.1 + w / 2, y, -68, w, h, 0.62, { b: 0.1 })
  })
}
function chimney(b, x, z) {
  const w = 4.7,
    d = 4.3,
    y0 = 28.4,
    y1 = 41.2
  b.as(K.cement, () => b.box(0x8b8374, x, (y0 + y1) / 2, z, w - 0.1, y1 - y0, d - 0.1, { f: 0.7 }))
  for (const [t, o, l] of [
    [0, d / 2, w],
    [Math.PI, d / 2, w],
    [H, w / 2, d],
    [-H, w / 2, d]
  ])
    b.within(x, 0, z, t, () =>
      b.blocks(
        [0xb7b3a6, 0xa7a79d, 0xc6bfae, 0x9b9d96, 0xb1a998],
        -l / 2 - 0.16,
        l / 2 + 0.16,
        y0,
        y1,
        o - 0.05,
        { rows: 11, long: 2.3, joint: 0.13, bevel: 0.11, proud: 0.2, bed: 0x8a8171, wander: 0.12 }
      )
    )
  b.as(K.stone, () => {
    b.box(stone[1], x, y1 + 0.28, z, w + 0.75, 0.62, d + 0.75, { b: 0.13 })
    b.box(stone[3], x, y1 + 0.84, z, w + 1.45, 0.6, d + 1.45, { b: 0.15 })
    b.box(stone[0], x, y1 + 1.42, z, w + 0.35, 0.66, d + 0.35, { b: 0.13 })
    for (const e of [-1, 1]) {
      b.box(stone[4], x + e * 0.95, y1 + 2.05, z, 0.62, 0.84, 2.1, { b: 0.1 })
      b.box(stone[1], x, y1 + 2.05, z + e * 0.85, 1.4, 0.84, 0.5, { b: 0.1 })
    }
  })
  b.as(K.plain, () =>
    b.quad(
      0x1d1814,
      [x - 0.8, y1 + 2.25, z - 0.7],
      [x - 0.8, y1 + 2.25, z + 0.7],
      [x + 0.8, y1 + 2.25, z + 0.7],
      [x + 0.8, y1 + 2.25, z - 0.7],
      { toward: [0, 1, 0] }
    )
  )
  // Lime flaunching where the stack leaves the tiles.
  b.as(K.cement, () => {
    const Y = mainY(x, z + d / 2)
    b.box(seal, x, Y + 0.42, z + d / 2 + 0.34, w + 0.9, 0.62, 0.9, { b: 0.22, r: [0.5, 0, 0] })
    for (const e of [-1, 1])
      b.box(seal, x + e * (w / 2 + 0.28), mainY(x, z) + 0.35, z, 0.62, 0.6, d + 0.9, {
        b: 0.2,
        r: [-0.58, 0, 0]
      })
    b.box(seal, x, mainY(x, z - d / 2) + 0.4, z - d / 2 - 0.3, w + 0.9, 0.6, 0.7, { b: 0.2 })
  })
}
function hallBay(b) {
  front(b, FRONT, () => {
    b.as(K.lime, () =>
      b.facade(lime, X1, 27, { from: CUT, y0: 0, holes: [door], top: u => mainY(u, FRONT) - 0.45 })
    )
    plinth(b, CUT, door[0] - 0.62)
    plinth(b, door[2] + 1.05, WX)
  })
  doorway(b)
  hall(b)
  chimney(b, 24, -85.6)
  east(b, X1, () => {
    const w = [78.4, 10.4, 84.4, 16.6, 0.9]
    b.as(K.lime, () =>
      b.facade(lime, -BACK, 31, {
        from: -FRONT,
        y0: -1.4,
        holes: [w],
        top: u => mainY(X1, -u) - 0.55,
        us: [-MID, 75.5, 86.5]
      })
    )
    frameWindow(b, w, { glass: true, seed: 0.72 })
    plinth(b, -FRONT, -BACK + 0.22, -1.4, 6)
  })
  rear(b, BACK, () => {
    const w = [-18.4, 9.3, -11.6, 15.8, 0.56],
      d = [-42, 1.2, -36, 15.2, 0.8]
    b.as(K.lime, () => b.facade(lime, -CUT, 25.1, { from: -X1, y0: -1.4, holes: [w, d] }))
    frameWindow(b, w, { glass: true, seed: 0.52 })
    plinth(b, -X1 - 0.22, d[0] - 0.5, -1.4, 6)
    plinth(b, d[2] + 0.5, -CUT, -1.4, 6)
    b.as(K.wood, () => {
      for (const e of [0, 1]) b.box(W.beam, e ? d[2] + 0.1 : d[0] - 0.1, 8.2, -0.1, 0.8, 14, 1, { b: 0.12 })
      b.box(W.beam, -39, 15.4, -0.05, 8, 0.95, 1.1, { b: 0.12 })
      for (let i = 0; i < 4; i++)
        b.box(blend(W.warm, W.pale, 0.6 * b.r()), d[0] + 0.95 + i * 1.38, 8.4, -0.52, 1.32, 13.8, 0.26, {
          b: 0.05
        })
      for (const y of [4.6, 12.4]) b.box(W.beam, -39, y, -0.32, 5.4, 0.7, 0.2, { b: 0.06 })
    })
    b.as(K.stone, () => b.box(stone[2], -39, 1.6, 0.6, 7.2, 1.5, 2.0, { b: 0.15, foot: 0.7 }))
  })
  west(b, CUT + 0.04, () =>
    b.as(K.lime, () =>
      b.facade(0xe2d2b0, FRONT - 0.2, 31, {
        from: BACK,
        y0: ground,
        top: u => mainY(CUT, u) - 0.6,
        us: [MID]
      })
    )
  )
  slope(b, {
    at: [0, MID],
    turn: 0,
    ...tiles.hall,
    y: (u, d) => mainY(u, MID + d),
    skip: (u, d) => skipMain(u, MID + d),
    wall: 10.4,
    flat: 22.42,
    cast: 14,
    span: [CUT, 36.2],
    to: u => (u < 30 ? EAVE : Math.min(EAVE, cleft(u) + 0.9))
  })
  slope(b, {
    at: [0, MID],
    turn: Math.PI,
    ...mirror(tiles.hall),
    y: (u, d) => mainY(-u, MID - d),
    wall: 13
  })
  const edge = u => mainY(48, MID - u),
    stop = -cleft(48) - 0.4
  verge(b, [48, MID], H, edge, stop, EAVE, { purlins: [0, 6.6, 13] })
  edgeTiles(b, [48, MID], H, edge, 0, EAVE)
  edgeTiles(b, [48, MID], H, edge, 0, stop)
  ridge(b, CUT, 48.1, mainY, 'x', { start: false })
  eaveBeam(b, CUT, WX + 0.3, -68)
}
function wing(b) {
  west(b, WX, () => {
    const w = [-63.8, 8.6, -54.6, 16.8, 0.95]
    b.as(K.lime, () => b.facade(lime, WZ, 22.05, { from: FRONT, y0: 0, holes: [w] }))
    frameWindow(b, w, { glass: true, seed: 0.27 })
    plinth(b, FRONT + 0.2, WZ + 0.2)
    b.as(K.wood, () => {
      b.box(W.beam, (FRONT + WZ) / 2, 20.35, 0.3, -FRONT + WZ + 0.6, 1.35, 0.95, { b: 0.13 })
      b.box(W.warm, (FRONT + WZ) / 2, 19.52, 0.22, -FRONT + WZ, 0.32, 0.66, { b: 0.06 })
    })
    blind(b, -64.7, -53.9, 19.1, 0.95)
  })
  front(b, WZ, () => {
    const w = [41.0, 8.9, 51.8, 16.7, 1.1]
    b.as(K.lime, () =>
      b.facade(lime, WE, 27, { from: WX, y0: 0, holes: [w], top: u => wingY(u, WZ) - 0.55, us: [RIDGE] })
    )
    frameWindow(b, w, { glass: true, seed: 0.83, cols: 2, surround: 0.85 })
    plinth(b, WX - 0.2, WE + 0.24)
    sill(b, w)
    b.within(w[0] - 0.55, w[1] + 0.05, 0.42, [0, Math.PI + 0.3, 0], () =>
      b.within(0, 0, 0, 0, () => shutter(b, 4.7, w[3] - w[1] - 0.1))
    )
    b.within(w[2] + 0.55, w[1] + 0.05, 0.42, [0, -0.3, 0], () => shutter(b, 4.7, w[3] - w[1] - 0.1))
    P.chillies(b, 58.4, 15.6, 0.62)
    garlicBraid(b, 60.0, 15.4, 0.5)
  })
  east(b, WE, () => {
    const w = [56, 9.4, 63, 16.4, 0.9]
    b.as(K.lime, () => b.facade(lime, -FRONT, 22.05, { from: -WZ, y0: -2.4, holes: [w] }))
    frameWindow(b, w, { glass: true, seed: 0.44 })
    plinth(b, -WZ - 0.24, -FRONT + 0.24, -2.4, 7)
    b.as(K.wood, () =>
      b.box(W.beam, (-FRONT - WZ) / 2, 20.35, 0.26, -FRONT + WZ + 0.4, 1.3, 0.8, { b: 0.13 })
    )
  })
  // The rear gable of the wing is only free east of the hall.
  rear(b, FRONT, () => {
    b.as(K.lime, () =>
      b.facade(lime, -WX, 27, { from: -WE, y0: -1.4, top: u => wingY(-u, FRONT) - 0.55, us: [-RIDGE] })
    )
    plinth(b, -WE - 0.24, -X1, -1.4, 6)
  })
  b.as(K.pave, () =>
    b.quad(0xa98662, [WX, floor, WZ - 1], [WE, floor, WZ - 1], [WE, floor, FRONT], [WX, floor, FRONT], {
      toward: [0, 1, 0]
    })
  )
  // Underlay and shadow sheet of the wing stop where the hall roof begins.
  for (const s of [-1, 1])
    b.within(RIDGE, 0, 0, s * H, () =>
      b.as(K.plain, () => {
        for (const [k, up] of [
          [0.13, 1],
          [0.3, -1]
        ])
          b.sheet(
            8,
            10,
            (i, j) => {
              const d = (WEAVE * i) / 8,
                x = RIDGE + s * d,
                z = mix(x < 48 ? MID + cleft(x) - (x < 38 ? 2.2 : 0.8) : -72.5, -44.5, j / 10)
              return [-s * z, wingY(x, z) - k, d, 0x33403f, 0.7]
            },
            { toward: [0, up, 0] }
          )
      })
    )
  const common = { wall: 14.5, eave: WEAVE, cast: 0, heavy: 4.0, offset: 1.9 }
  slope(b, {
    ...common,
    ...tiles.wing,
    at: [RIDGE, 0],
    turn: -H,
    y: (u, d) => wingY(RIDGE - d, u),
    skip: (u, d) => skipWing(RIDGE - d, u),
    span: [-66.4, -44.6]
  })
  slope(b, {
    ...common,
    ...mirror(tiles.wing),
    at: [RIDGE, 0],
    turn: H,
    y: (u, d) => wingY(RIDGE + d, -u),
    skip: (u, d) => skipWing(RIDGE + d, -u),
    span: [44.6, 72.4]
  })
  const f = u => wingY(RIDGE + u, -44.4),
    r = u => wingY(RIDGE - u, -72.6)
  verge(b, [RIDGE, -44.4], 0, f, -WEAVE, WEAVE, { purlins: [-12.4, -6.4, 0, 6.4, 12.4], deep: 2.6 })
  edgeTiles(b, [RIDGE, -44.4], 0, f, 0, WEAVE)
  edgeTiles(b, [RIDGE, -44.4], 0, f, 0, -WEAVE)
  verge(b, [RIDGE, -72.6], Math.PI, r, -WEAVE, 0.3, { purlins: [-12.4, -6.4] })
  edgeTiles(b, [RIDGE, -72.6], Math.PI, r, -1.2, -WEAVE)
  ridge(b, MID + cleft(RIDGE) - 0.4, -44.5, wingY, 'z', { start: false })
  column(b, 31.5, -46.4, 20.2, 0.92, { drum: 1.72 })
  b.as(K.wood, () => {
    b.box(W.beam, 31.5, 20.4, -46.0, 1.0, 1.3, 2.4, { b: 0.12 })
    b.box(W.beam, 33.2, 19.55, -46.45, 3.2, 0.8, 0.7, { b: 0.12 })
  })
  P.climber(b, 31.5, ground, -46.4, 0.96, 18.1)
}

export { westBay, hallBay, wing }
