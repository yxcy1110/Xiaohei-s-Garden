// Where lips and nose really are at the contact of a clip, measured on the
// displayed mesh with soft physics. `ahead` and `side` run from the middle of the
// four paws, side is the kitten's left, `up` is over level ground and `chin` how
// much lower the lower jaw hangs. A new clip needs its own row, see 自主与感知.md.
import { wrap } from '#core/math.mjs'
import { clamp } from '#game/world/terrain/terrain.mjs'
import { biteReach } from './ball-room.mjs'
import { biteAt } from './offers.mjs'
import { gap, heading, point } from './targets.mjs'

export const lips = {
  进食: { ahead: 1.317, side: 0, up: 0.155, chin: 0.022 },
  闻闻: { ahead: 1.535, side: 0.079, up: 0.25, chin: 0.068 },
  叼起: { ahead: 1.368, side: 0.008, up: 0.316, chin: 0.04 }
}
// A stride rarely ends on the spot. The neck makes up for the rest: how far one
// degree of head.turn and one unit of head.reach carry the lips, and how much
// either may add before it looks strained.
const perDegree = { 进食: 0.0105, 闻闻: 0.0124, 叼起: 0.0105 },
  forward = 0.95,
  most = { turn: 18, far: 0.1, near: -0.07 }

// How much higher than on level ground the lips of a bite can be, see fitContact.
const highest = 0.2

// The bite closes a little behind the end that it leaves.
const inside = 0.02
const halfFish = 0.5
// Two bites for a fish. Fruit, and what is left of a fish, is one mouthful.
export const bitesFor = g => (g.kind === '鱼干' && g.source !== 'tree' && (g.left ?? 1) >= 0.75 ? 2 : 1)
// The end of the fish after the first bite. Lips that rest there have the head of
// the fish in the mouth at the first bite and the open end at the second.
const biteLine = g => (bitesFor(g) === 1 ? g.left : halfFish)
// Only seen, never smelled: which way it points.
const pointed = g => g.kind === '鱼干' && g.source !== 'tree' && Number.isFinite(g.yaw)
export function mouthful(g) {
  if (!pointed(g)) return { x: g.x, z: g.z }
  const p = biteAt(g, biteLine(g))
  return { x: p.x - inside * Math.cos(g.yaw), z: p.z + inside * Math.sin(g.yaw) }
}
// Nose first at the head of a fish, where most of the scent is.
const scented = g => (pointed(g) ? biteAt(g, g.left) : g)
// Straight on from the head end, or up to an hour to either side of it. From the
// tail the body of the fish would lie under the chin.
const askew = 1
const straight = g => Math.atan2(-Math.cos(g.yaw), Math.sin(g.yaw))
// How far beyond that a heading would be, for the choice between free places.
export const crooked = (g, yaw) => (pointed(g) ? Math.max(0, Math.abs(wrap(yaw - straight(g))) - askew) : 0)
export function approachYaw(g, natural) {
  if (!pointed(g)) return natural
  return wrap(straight(g) + clamp(wrap(natural - straight(g)), -askew, askew))
}

// The height at which the lips meet it, over the ground it lies on, and how far
// in front of its middle they stop. A flat thing is sniffed from above, a round
// one from the side.
function meeting(clip, g) {
  const base = g.lift || 0,
    r = g.r || 0.1,
    { up, chin } = lips[clip]
  const flat = r < 0.12,
    bite = clip === '进食'
  if (flat) return { up: base + Math.max(chin + 0.03, 2 * r + (bite ? -0.055 : 0.03)), short: 0 }
  // The chin only comes up so far in a bite. A fruit that stands higher is taken
  // from the front, at the height the lips do reach, not through its top.
  const h = clamp(bite ? up + highest - base : up, r, 1.7 * r),
    rim = Math.sqrt(Math.max(0, r * r - (h - r) ** 2))
  // The upper lip comes first and lies against it.
  return { up: base + h, short: rim + (bite ? 0.02 : 0.012) }
}
// Where to stand for this clip, and the point the lips go to, coming from `d`.
export function stand(clip, g, d) {
  const at = clip === '进食' ? mouthful(g) : scented(g),
    { ahead, side } = lips[clip]
  return {
    at: { ...point(at.x, at.z, g.y + 0.3), y: g.y },
    reach: ahead + meeting(clip, g).short,
    // The lips of 闻闻 end up to the left. Turn that much further right.
    turn: -Math.atan2(side, ahead),
    yaw: approachYaw(g, heading(d, at))
  }
}
// The point itself, fixed when the clip begins.
export function meet(clip, g, d) {
  const at = clip === '进食' ? mouthful(g) : scented(g),
    { up, short } = meeting(clip, g),
    r = gap(d, at) || 1
  return { x: at.x + ((d.x - at.x) * short) / r, z: at.z + ((d.z - at.z) * short) / r, up }
}
// Where the lips close on a ball that lies at `ball`, for a body at the right
// distance from it. Its height is looked after in fitContact.
export function woolEnd(ball, body) {
  const r = gap(body, ball) || 1,
    short = biteReach - lips.叼起.ahead
  return { x: ball.x + ((body.x - ball.x) * short) / r, z: ball.z + ((body.z - ball.z) * short) / r }
}
// What the neck has to add so that the lips of a body standing here touch it, and
// how far they still miss.
export function neck(clip, body, yaw, to) {
  const { ahead, side } = lips[clip],
    s = Math.sin(yaw),
    c = Math.cos(yaw),
    dx = to.x - body.x,
    dz = to.z - body.z
  const along = dx * s + dz * c - ahead,
    aside = dx * c - dz * s - side
  const turn = clamp(aside / perDegree[clip], -most.turn, most.turn),
    reach = clamp(along, most.near, most.far)
  return { turn, reach: reach / forward, miss: Math.hypot(along - reach, aside - turn * perDegree[clip]) }
}
