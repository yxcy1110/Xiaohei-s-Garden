// What a leaf or a fruit can come to rest on: meadow, slabs, tiles, water.
// Rig units (16 cm) in and out, the site plan itself is in drawing units.
import { K, stageDiscs } from '#game/world/terrain/units.mjs'
import { height, water, radial, blocks } from '#game/world/terrain/terrain.mjs'
import { paving, kitchen, lane } from '#game/world/terrain/valley.mjs'
import { roofAt } from '#game/world/courtyard/eaves.mjs'
import { X0, X1, FRONT, BACK, WX, WE, WZ } from '#game/world/courtyard/house-plan.mjs'
import { hullDiscs } from '#game/world/water/hull-profile.mjs'
export { height, water, K }

const under = 0.9 // closer than this below the tiles still counts as on them
export function support(x, z, y = Infinity) {
  const roof = roofAt(x * K, z * K)
  if (roof > -Infinity && y * K > roof - under) return roof / K
  return Math.max(height(x, z, y), water)
}
export const onRoof = (x, z, y) => {
  const roof = roofAt(x * K, z * K)
  return roof > -Infinity && y * K > roof - under
}
// Inside the walls. Nothing drifts in through the plaster.
export function indoors(x, z, y) {
  const X = x * K,
    Z = z * K
  if (!((X > X0 && X < X1 && Z > BACK && Z < FRONT) || (X > WX && X < WE && Z >= FRONT && Z < WZ)))
    return false
  return y * K < roofAt(X, Z) - under
}
// Blades carry a leaf a little above the soil; slabs and beds do not.
export function cushion(x, z) {
  const X = x * K,
    Z = z * K
  if (paving(X, Z) > 0.5 || kitchen(X, Z) < 1.04 || lane(X, Z) < 1.1) return 0.02
  return blocks(x, z) === -Infinity && height(x, z) > water + 0.09 ? 0.27 : 0.02
}
export const overRim = (x, z) => radial(x, z) > 0.972

// Outline of the moored boat, and the height of its side above the water.
const hull = stageDiscs(hullDiscs(false))
const hullX = hull.reduce((s, d) => s + d[0], 0) / hull.length,
  hullZ = hull.reduce((s, d) => s + d[1], 0) / hull.length
export const gunwale = water + 2.7 / K
// Deepest overlap with the hull as [depth, nx, nz], or null.
const found = [0, 0, 0]
export function boatAt(x, z, r) {
  if (Math.abs(x - hullX) > 5.2 || Math.abs(z - hullZ) > 2.6) return null
  let deep = 0
  for (const [a, b, R] of hull) {
    const dx = x - a,
      dz = z - b,
      d = Math.sqrt(dx * dx + dz * dz),
      over = R + r - d
    if (over <= deep) continue
    deep = over
    found[1] = d > 1e-6 ? dx / d : 0
    found[2] = d > 1e-6 ? dz / d : 1
  }
  if (!deep) return null
  found[0] = deep
  return found
}
// A fixed dice for things that are numbered, no state and no order of calls.
export function hash(i, k = 0) {
  let t = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(k + 7, 0x85ebca6b)
  t = Math.imul(t ^ (t >>> 15), 0x2c1b3c6d)
  t = Math.imul(t ^ (t >>> 12), 0x297a2d39)
  return ((t ^ (t >>> 15)) >>> 0) / 4294967296
}
export function roll(q) {
  q.seed = (Math.imul(1664525, q.seed) + 1013904223) >>> 0
  return q.seed / 4294967296
}
