// What lies under a paw. Rig units. Steps sound by it, and a kitten looks for a
// soft place by it.
import { K } from './units.mjs'
import { bank, blocks, height, inArch, water } from './terrain.mjs'
import { kitchen, lane, paving } from './valley.mjs'

export function groundAt(x, y, z, air) {
  if (height(x, z, y) < water - 0.004) return '水'
  if (air.snowPack > 0.4 && !inArch(x, z, y)) return '雪'
  const u = x * K,
    v = z * K
  if (blocks(x, z, y) > -Infinity || lane(u, v) < 1) return '石'
  if (kitchen(u, v) < 1) return '土'
  if (paving(u, v)) return '石'
  return bank(x, z) * K < 2.4 ? '沙' : '草'
}
