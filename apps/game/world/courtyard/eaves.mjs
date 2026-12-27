// Where rain leaves the roof. Each pan ends in a drip tile; its tip is computed
// from the same slope functions and column layout that build the tiles, so these
// points stay true when the roof changes. Drawing units, y up.
import { table } from './furnishings.mjs'
import { earth } from '#game/world/terrain/land.mjs'
import { MID, RIDGE, EAVE, WEAVE, ground, tiles, mainY, wingY, skipMain, skipWing } from './house-plan.mjs'

const west = tiles.west.u0,
  east = tiles.hall.u1,
  gable = tiles.wing.u1
// Tile surface above a point, -Infinity in the open yard.
export function roofAt(x, z) {
  let y = -Infinity
  if (x >= west && x <= east && Math.abs(z - MID) <= EAVE && !skipMain(x, z)) y = mainY(x, z)
  if (Math.abs(x - RIDGE) <= WEAVE && z <= gable && z >= tiles.wing.u0 && !skipWing(x, z))
    y = Math.max(y, wingY(x, z))
  // The stack is the only thing that stands on the tiles.
  if (Math.abs(x - 24) < 2.7 && Math.abs(z + 85.6) < 2.5) y = 43
  return y
}
// From the end of the slope to the tip of a drip tile, see House.barrels.
const drop = 0.84,
  out = 0.17
const columns = ({ u0, u1, cols }) =>
  Array.from({ length: cols }, (_, i) => u0 + ((i + 0.5) * (u1 - u0)) / cols)

// {x,y,z} tip, {nx,nz} away from the wall, `land` height of the yard or bank
// below, `eave` which edge, `order` counts along it.
export function eaveDrips() {
  const list = []
  const put = (eave, x, y, z, nx, nz) =>
    list.push({
      eave,
      order: list.filter(p => p.eave === eave).length,
      x,
      y,
      z,
      nx,
      nz,
      land: z > -94 && z < -40 && x > -13 && x < 60 ? ground : earth(x, z)
    })
  for (const bay of [tiles.west, tiles.hall])
    for (const x of columns(bay)) {
      if (!skipMain(x, MID + EAVE - 0.4))
        put('正屋前檐', x, mainY(x, MID + EAVE) - drop, MID + EAVE + out, 0, 1)
      put('正屋后檐', x, mainY(x, MID - EAVE) - drop, MID - EAVE - out, 0, -1)
    }
  for (const z of columns(tiles.wing))
    for (const [eave, side] of [
      ['厢房西檐', -1],
      ['厢房东檐', 1]
    ])
      if (!skipWing(RIDGE + side * (WEAVE - 0.4), z))
        put(eave, RIDGE + side * (WEAVE + out), wingY(RIDGE + side * WEAVE, z) - drop, z, side, 0)
  for (const p of list) {
    if (Math.max(Math.abs(p.x - table.x), Math.abs(p.z - table.z)) < table.half) p.land = table.y
  }
  return list.filter(p => roofAt(p.x, p.z) < p.y)
}
