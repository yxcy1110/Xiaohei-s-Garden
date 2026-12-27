// The rendered planks, navigation hull and impact response agree on the waterline.
import { mix } from '#core/math.mjs'
import { sat } from '#game/world/terrain/land.mjs'
import { mooring, posts } from './quay-motion.mjs'
const S = Math.sin,
  C = Math.cos,
  PI = Math.PI
const mid = 0.42,
  bell = s => (s < mid ? (mid - s) / mid : (s - mid) / (1 - mid))
const top = s => 1.76 + (s < mid ? 0.46 : 1.16) * Math.abs(bell(s)) ** 2
const half = s => 3.02 - (s < mid ? 0.46 : 1.28) * Math.abs(bell(s)) ** 2.1
const keel = s =>
  -0.64 + (s < 0.34 ? 0.6 * ((0.34 - s) / 0.34) ** 2 : 0) + (s > 0.5 ? 1.42 * ((s - 0.5) / 0.5) ** 2 : 0)
const foot = s => half(s) * (0.735 - 0.05 * s)
const X = (s, h) => mix(mix(-12.15, 11.0, s), mix(-13.1, 13.1, s), h)
// A point of the planking; side is +1 to starboard.
const hull = (s, h, side = 1, out = 0) => [
  X(s, h),
  mix(keel(s), top(s), h),
  side * (mix(foot(s), half(s), h) + 0.17 * S(PI * sat(h)) + out)
]
const level = (s, y) => sat((y - keel(s)) / (top(s) - keel(s)))
const station = (x, y) => {
  let s = 0.5
  for (let i = 0; i < 5; i++) {
    const h = level(s, y)
    s = (x - mix(-12.15, -13.1, h)) / mix(23.15, 26.2, h)
  }
  return s
}

export { top, half, keel, foot, X, hull, level, station }
// Outline of the hull as circles in the world: the game adds the kitten.
export function hullDiscs(includePosts = true) {
  const c = C(mooring.yaw),
    s = S(mooring.yaw),
    out = [],
    put = (x, z, r) => out.push([mooring.x + x * c + z * s, mooring.z - x * s + z * c, +r.toFixed(3)])
  const wide = x => half(sat(station(x, x > 0 ? 2.9 : 2.1))) + 0.6
  for (let x = -9.9; x <= 11.2; x += 1.35) put(x, 0, wide(x))
  for (const x of [-12.72, 12.72]) for (const k of [-1, -0.5, 0, 0.5, 1]) put(x, k * (wide(x) - 0.75), 0.75)
  for (const x of [-13.1, 13.1]) for (const k of [-1, 1]) put(x, k * (wide(x) - 0.34), 0.34)
  for (const x of [-11.2, 11.8]) for (const k of [-1, 1]) put(x, k * (wide(x) - 1.3), 1.3)
  if (includePosts) for (const q of posts) out.push([q.x, q.z, q.r * 1.08 + 0.04])
  return out
}
