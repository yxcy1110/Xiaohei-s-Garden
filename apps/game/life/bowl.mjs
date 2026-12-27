// The food in the dish by the door. `q.bowl` is what is in it, `q.helping` is
// the level on screen and only follows. A bite takes food and stills hunger in
// the same step, so a meal broken off keeps exactly what was eaten and leaves
// exactly the rest. Time is counted down in fixed steps of the garden: a pause
// stops it, and neither a reset nor another place starts it over.
//
// Takes from before 0.6 carry no seed. Their dish fills by itself as it did.
import { DT } from '#core/time.mjs'
import { clamp } from '#game/world/terrain/terrain.mjs'

// Seconds from the last bite until somebody sees to the dish, and for filling it.
export const bowlPause = 180
const filling = 6
// Hunger after a whole bowl. The smallest bite, as a share of a bowl.
const sated = 0.04,
  least = 0.25
export const bareBowl = '小碗空了，晚点再来'

export const freshBowl = () => ({ left: 1, cool: 0 })
// From a file. Anything odd in it means an ordinary full bowl.
export function unpackBowl(data) {
  if (!Number.isFinite(data?.left) || !Number.isFinite(data.cool)) return freshBowl()
  return { left: clamp(data.left, 0, 1), cool: clamp(data.cool, 0, bowlPause) }
}

// Worth the walk? A rest left over is, until the dish is seen to. While it is
// being filled the kitten waits for the whole bowl.
export const served = ({ seed, bowl }) => seed == null || bowl.left === 1 || (bowl.left > 0 && bowl.cool > 0)

// A fish or a fruit is eaten with the same clip, but not out of the dish.
export const dining = a => a?.id === '进食' && a.gift == null

// Once per step. Nobody reaches into the dish while the kitten is at it or on
// its way, or a rest would turn into a full bowl under its nose.
export function tendBowl(q) {
  const { bowl } = q
  if (bowl.cool > 0) bowl.cool = Math.max(0, bowl.cool - DT)
  else if (bowl.left < 1 && !dining(q.task)) bowl.left = Math.min(1, bowl.left + DT / filling)
  if (q.helping !== bowl.left) q.helping += clamp(bowl.left - q.helping, -2 * DT, DT / 2)
}

// The two dips of the head share what was there at the start. Hunger falls by
// the same share of the appetite that the kitten came with.
export function bite(q, a) {
  const { bowl, needs } = q
  a.dip ??= Math.max(least, bowl.left / 2)
  a.appetite ??= Math.max(0, needs.hunger - sated)
  const share = Math.min(a.dip, bowl.left)
  if (!share) return
  bowl.left -= share
  bowl.cool = bowlPause
  needs.hunger = Math.max(0, needs.hunger - share * a.appetite)
  q.recent.进食 = q.seconds
  a.eaten = (a.eaten || 0) + share
}
