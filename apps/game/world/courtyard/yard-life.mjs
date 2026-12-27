// Where daily life happens in the yard. Five small scenes, each with a job:
// the cabinet by the window, today's basket, trays in the sun, bamboo work,
// and tea at the door. Positions, footprints and the points
// other modules need are kept together here. Drawing units, yard at y=1.65.
import { rack } from './awning-plan.mjs'
import { table } from './furnishings.mjs'
export { table }
import * as P from './courtyard-props.mjs'
import { ground, FRONT } from './house-plan.mjs'
import { eaveLamp } from '#game/world/lighting/lamps.mjs'
import * as wares from './yard-wares.mjs'
import * as harvest from './yard-harvest.mjs'
import { weaving } from './yard-craft.mjs'

const S = Math.sin,
  C = Math.cos
const cabinetTop = ground + 6.7,
  tableTop = table.y
// Discs strung along the local x axis of something that stands turned.
const row = ({ x, z, turn = 0 }, at) =>
  at.map(([u, r, v = 0]) => [
    +(x + C(turn) * u + S(turn) * v).toFixed(3),
    +(z - S(turn) * u + C(turn) * v).toFixed(3),
    r
  ])
const craft = { x: 43.6, z: -42.6, turn: -0.1 },
  basket = { x: -6.7, z: -66.4 },
  seat = { x: 27.0, z: -49.4 },
  boots = { x: 12.6, z: -67.9 },
  broom = { x: 34.9, z: -45.6 }

// ---- the scenes ----------------------------------------------------------
// piece() numbers the objects within a scene. The camera fades one as a
// whole, together with all that stands on it.
export function nearDoor(b) {
  b.piece(0)
  P.cabinet(b, 3.4, ground, -67.9)
  P.teapot(b, 6.3, cabinetTop, -67.7, 1.18, { turn: 0.35 })
  wares.thermos(b, -0.7, cabinetTop, -68.4, 1.16, 0.5)
  wares.mug(b, 0.9, cabinetTop, -67.1, 1.12, -0.7)
  harvest.tray(b, 3.3, cabinetTop, -67.6, 1.2)
  b.piece(1)
  harvest.harvestBasket(b, basket.x, ground, basket.z, 0.5)
  harvest.pumpkin(b, basket.x + 2.7, ground, basket.z + 0.55, 0.92)
  b.piece(2)
  harvest.hoe(b, -9.3, ground, -68.1, { roll: 0.06 })
  b.piece(3)
  wares.boots(b, boots.x, ground, boots.z, 0.25)
}
// These two hang on the front wall and leave the picture together with it.
export function onWall(b) {
  harvest.cornBraid(b, -10.4, ground + 15.2, FRONT + 0.62)
  // A peg between window and couplet holds the hat.
  b.within(11.35, ground + 11.9, FRONT + 0.12, [Math.PI / 2, 0.0, 0.0], () => wares.strawHat(b))
  P.enamelLamp(b, eaveLamp)
}
export function tea(b) {
  b.piece(0)
  P.teaTable(b, table.x, ground, table.z, 0.04)
  P.teaSet(b, 25.4, tableTop, -56.2)
  wares.seeds(b, 28.5, tableTop, -54.0, 1.05)
  b.piece(1)
  wares.stool(b, seat.x, ground, seat.z, 0.4)
  wares.palmFan(b, seat.x, ground + 2.37, seat.z - 0.2, 0.7, 0.94)
}
export const drying = (b, closed = 0) => harvest.dryingRack(b, rack.x, ground, rack.z, rack.turn, closed)
export function craftwork(b) {
  weaving(b, craft.x, ground, craft.z, craft.turn)
  // The broom waits by the shutter for the shavings.
  b.piece(3)
  wares.broom(b, broom.x, ground, broom.z, { pitch: -0.13, roll: 0.04 })
}

export const solid = [
  ...[-0.6, 2, 4.6, 7.4].map(x => [x, -68.1, 2.45]), // cabinet
  [basket.x, basket.z, 1.8],
  [basket.x + 2.7, basket.z + 0.5, 0.8],
  [broom.x, broom.z - 0.2, 0.9],
  [boots.x, boots.z, 0.85],
  ...[23.9, 28.3].flatMap(x => [-57.8, -53.4].map(z => [x, z, 2.0])), // table
  [table.x, table.z, 3.2],
  [seat.x, seat.z, 1.0],
  ...row(rack, [
    [-4.1, 2.0],
    [-1.4, 2.3],
    [1.4, 2.3],
    [4.1, 2.0]
  ]),
  ...row(craft, [
    [0, 1.9],
    [3.5, 1.0, -0.55],
    [-0.8, 0.45, 2.55],
    [1.3, 0.45, 2.55],
    [3.4, 0.45, 2.55]
  ])
]
