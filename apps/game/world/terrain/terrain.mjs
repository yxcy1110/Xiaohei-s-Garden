// Physics-facing dimensions of the garden. Source of truth for actor
// coordinates including the vertical hint used to disambiguate the arch.
import * as land from './land.mjs'
import * as line from './pot-line.mjs'
import { stageDiscs, stagePoint, K } from './units.mjs'
export { clamp, smooth, mix, dist, sat, random } from './land.mjs'
export const unit = K,
  bounds = land.bounds.map(l => l / K),
  water = land.water / K
export const bridgeX = land.bridgeX / K,
  bridgeZ = land.bridgeZ / K,
  length = land.length / K
export const bridgeHalf = land.bridgeHalf / K,
  deckY = land.deckY / K,
  archFloor = 4.68 / K,
  archHalf = 21.86 / K
export const deck = z => land.deck(z * K) / K
export const stairs = Object.fromEntries(
  Object.entries(land.stairs).map(([k, v]) => [k, k === 'n' ? v : v / K])
)
export const nearStones = (x, z, d = 0) => land.nearStones(x * K, z * K, d * K)
export const stones = stageDiscs(land.stones)
export const start = stagePoint(land.start),
  locales = land.locales.map(stagePoint)
export const earth = (x, z) => land.earth(x * K, z * K) / K
export const waveBed = (x, z) => land.waveBed(x * K, z * K) / K
export const deckHeight = (x, z, h = Infinity) => land.deckHeight(x * K, z * K, h * K) / K
export const inArch = (x, z, y) => land.inArch(x * K, z * K, y * K)
export const blocks = (x, z, h = Infinity) => land.blocks(x * K, z * K, h * K) / K
export const height = (x, z, h = Infinity) => land.height(x * K, z * K, h * K) / K
export const bank = (x, z) => land.bank(x * K, z * K) / K
export const place = (x, z) => land.place(x * K, z * K)
export const radial = (x, z) => line.metric(x * K, z * K)
export const movable = (x, z) => line.movable(x * K, z * K)
export function bounded(x, z) {
  const [a, b] = line.bounded(x * K, z * K)
  return [a / K, b / K]
}
