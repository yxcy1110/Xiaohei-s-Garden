// 踩奶, kneading with both forepaws in turn. A kitten does it where it is about to
// curl up, on something soft and dry, and sometimes it just lies down. Nobody
// kneads stone, a wet lawn or a slope.
import { groundAt } from '#game/world/terrain/ground.mjs'
import { chance } from './chance.mjs'
import { ahead } from './targets.mjs'

export const kneadClip = '踩奶'
const often = 0.7
// Rain that sends an outing home ends this as well.
export const pouring = air => Math.max(air.rain, air.snow || 0) > 0.35
const dry = air => Math.max(air.rain, air.snow || 0) < 0.1 && air.wetness < 0.2

// Grass below the forepaws, the belly and the tail, and all of it level.
const patch = [0.75, 0, -0.75]
export function softSpot(d, air) {
  return patch.every(r => {
    const p = ahead(d, d.a, r)
    return Math.abs(p.y - d.basis) < 0.14 && groundAt(p.x, d.basis, p.z, air) === '草'
  })
}
// How the nap begins, right here. The nap that a player asks for is a plain one.
export function bedtime(q, a, d, { air }) {
  const kneads =
    a.chosen &&
    q.skills > 0 &&
    Object.hasOwn(d.lib, kneadClip) &&
    dry(air) &&
    softSpot(d, air) &&
    chance(q.seed, q.turn, 660) < often
  return kneads ? kneadClip : '入睡'
}
// Asked for by the player there is no such choice of place, but paws that stand in
// the water don't knead.
export const paddling = (d, air) => groundAt(d.x, d.basis, d.z, air) === '水'
