// The surface query is shared by locomotion, footprints, navigation,
// camera and picking. Y is an optional support height: below the arch
// there are TWO usable surfaces at the same world x and z.
import { zones, lawn, valleyBounds, nearZone, lane, pond, ridge, courtY, quayLine } from './valley.mjs'
import { bankRise } from './shore-gradient.mjs'
import { metric } from './pot-line.mjs'
import { clamp, mix } from '#core/math.mjs'
export { clamp, mix }
export const sat = x => clamp(x, 0, 1)
export const smooth = (a, b, t) => ((t = sat((t - a) / (b - a))), t * t * (3 - 2 * t))
export const dist = (x, z) => Math.sqrt(x * x + z * z)
export const water = -0.28
export const start = lawn
import { bridgeX, bridgeHalf, length, bridgeZ, deckY, stairs, deck, dock } from './passage.mjs'
export { bridgeX, bridgeHalf, length, bridgeZ, deckY, stairs, deck, dock }
export const bounds = valleyBounds,
  locales = zones
export const bank = pond,
  radial = metric
export const earth = (x, z) => surface(x, z, false)
// Waves need only the depth. On dry ground a height at water level is enough.
export const waveBed = (x, z) => surface(x, z, true)
function surface(x, z, bedOnly) {
  let slipway = 0
  if (x >= -78.21 && x <= 59.96 && z > -43 && z < -9.8) {
    if (x <= -55.41) {
      if (z <= stairs.top - 0.01) return courtY
      if (z <= stairs.z) return dock(z) - 0.18 * smooth(stairs.z, stairs.z - 1.05, z)
      // Blend the submerged toe of the last step into the bed. A vertical
      // discontinuity here cannot be sampled by the rolling contact grid.
      slipway = smooth(stairs.z + 1.46, stairs.z, z)
    } else if (z < quayLine(x) - 0.46) return courtY
  }
  const s = pond(x, z)
  const soft = smooth(-33, -9, z) * smooth(87, 63, x) * smooth(-122, -106, x)
  if (s > 11 && !soft) return bedOnly ? water : ridge(x, z)
  // When the inner slope has zero weight, s is negative and the wider
  // shore below also has zero weight, regardless of the hill's height.
  const inner = smooth(-0.63, 1.98, s)
  const h = inner ? ridge(x, z) : 0
  const width = 7.6 + soft * (3.88 + 1.61 * smooth(2.8, 5.36, h))
  const land = s > 0 && soft ? mix(s, bankRise(x, z) * smooth(0, 1.38, s), soft) : s
  if (land > Math.max(11, width)) return h
  const shore = smooth(0, width, land)
  const shelf = smooth(-42, -71, x) * smooth(19, 29, z)
  const deep = smooth(-1 - shelf * 4.7, -8 - shelf * 6.5, s)
  const texture = 0.083 * Math.cos(x * 0.72 + z * 0.58) + 0.045 * Math.sin(z * 1.15 - 0.862 * x)
  const floor =
    water -
    0.026 -
    (0.225 + 0.029 * texture) * smooth(0.25, -1.3, s) -
    deep * (3.13 + texture + 0.362 * Math.cos(x * 0.098 - z * 0.179))
  const high = smooth(-24, -28, z) * smooth(-31, -23, x) * smooth(65, 52, x)
  const field = mix(floor, h, mix(shore, inner, high))
  // A stone quay and limestone abutments follow the rear bank. Return
  // the ground below the masonry here, the actual top from blocks().
  const apron =
    smooth(-80, -77, x) * smooth(-57, -56, x) * smooth(60, 56, x) * smooth(1.52, 3.3, s) * smooth(-9, -11, z)
  const left = smooth(-28, -30, z),
    right = smooth(32, 37, z),
    side = smooth(16.8, 11.2, Math.abs(x - bridgeX))
  const bank = mix(field, courtY, Math.max(apron, Math.max(left * high, right * smooth(44, 38, z)) * side))
  return slipway ? mix(bank, dock(stairs.z), slipway) : bank
}
export const inArch = (x, z, h) =>
  h < 4.68 && Math.abs(z - bridgeZ) < 21.86 && Math.abs(x - bridgeX) < bridgeHalf + 3.9
export function deckHeight(x, z, h = Infinity) {
  if (Math.abs(z - bridgeZ) > length || Math.abs(x - bridgeX) > bridgeHalf || inArch(x, z, h))
    return -Infinity
  return deck(z)
}
function slab(x, z) {
  const a = stairs
  if (Math.abs(x - a.x) > a.w * 0.5 || z < a.top || z > a.z) return -Infinity
  return dock(z)
}
// A broken outcrop on the meadow is a natural line of small jumps.
// The main path stones stay flush and are walked on like the flagstones.
export const stones = [
  [-48.11, 103.79, 3.701, 1.244],
  [-39.487, 106.73, 4.038, 2.13],
  [-30.918, 106.18, 3.606, 1.306]
]
for (const s of stones) s[3] += earth(s[0], s[1])
const lowX = Math.min(...stones.map(([x, , r]) => x - r)),
  highX = Math.max(...stones.map(([x, , r]) => x + r))
const lowZ = Math.min(...stones.map(([, z, r]) => z - r)),
  highZ = Math.max(...stones.map(([, z, r]) => z + r))
export const nearStones = (x, z, d = 0) => x >= lowX - d && x <= highX + d && z >= lowZ - d && z <= highZ + d
export function blocks(x, z, hint = Infinity) {
  let h = deckHeight(x, z, hint)
  if (z < -13 && z > -40 && x > -56 && x <= 60 && z < quayLine(x) && z > quayLine(x) - 1)
    h = Math.max(h, courtY)
  if (z < -13 && z > -23 && x < -55 && x > -78) h = Math.max(h, slab(x, z))
  if (nearStones(x, z))
    for (const s of stones) {
      const dx = x - s[0],
        dz = z - s[1]
      if (dx * dx + dz * dz <= s[2] * s[2]) h = Math.max(h, s[3])
    }
  return h
}
export const height = (x, z, y = Infinity) => Math.max(earth(x, z), blocks(x, z, y))
export const place = nearZone,
  paths = lane
export function random(seed = 19) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
}
