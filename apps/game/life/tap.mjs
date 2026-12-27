// 探爪, a careful touch with the right forepaw: a tap, a look, a longer tap. The
// pad really reaches the thing and the thing really gives way. The kitten does it
// at a find of its own, the player may ask for it anywhere. Both use what follows,
// so there is one contact and one effect.
import { Vector3 } from '#three/three.module.js'
import { channel } from '#animation/motion.mjs'
import { clamp, height, smooth } from '#game/world/terrain/terrain.mjs'
import { hub } from '#game/movement/origin.mjs'
import { phaseAt } from './cues.mjs'
import { deed } from './deeds.mjs'
import { offerSpecs } from './offer-kinds.mjs'
import { ownOffer } from './offers.mjs'
import { giftOf, present } from './senses.mjs'
import { gap } from './targets.mjs'

export const tapClip = '探爪'
// Reference frames of the two touches: when the paw sets out, arrives, leaves and
// is back at the chest. `roll` is how far a thing gives way on level ground. After
// the first touch it still lies within reach of the second.
export const taps = [
  { from: 16, at: 22, until: 25, back: 28, roll: 0.04 },
  { from: 32, at: 38, until: 43, back: 47, roll: 0.13 }
]
// Where the front of a round thing meets the pad at either touch, measured on the
// soft mesh. Rig coordinates, x is the kitten's left. A higher or lower middle, or
// one off to the side, is met by the curve of the paw a little later.
const side = -0.3
const front = (x, y, r) => 0.568 + r - 0.88 * (y - 0.34) ** 2 - 0.9 * (x - side) ** 2
// A little fur gives way, and so does crumpled paper.
const press = 0.012
// One unit of FR.stride carries the pad this far. It makes up for a stride that
// ended short of or past the mark, without a visibly longer leg.
const perStride = 0.0046,
  shortest = -26,
  longest = 24

// Where to stand: how far off the middle of the thing, and how far to its left the
// body faces.
export function tapStand(r) {
  const ahead = front(side, r, r) + hub - press
  return { reach: Math.hypot(ahead, side), turn: Math.atan2(-side, ahead) }
}
// How far the thing is from where the pad would meet it. Zero within the stretch
// of the leg. `body` is a pose on display or the driver itself.
function tapMiss(body, g) {
  const yaw = body.yaw ?? body.a,
    base = body.basis ?? body.y,
    s = Math.sin(yaw),
    c = Math.cos(yaw),
    dx = g.x - body.x,
    dz = g.z - body.z,
    r = g.r ?? 0.2
  const along = dx * s + dz * c,
    aside = dx * c - dz * s
  // The body leans with the ground below its paws. On a slope that falls off to
  // the side, a thing at the height of the paws may lie far below the pad.
  const floor = (u, v) => height(body.x + u * s + v * c, body.z + u * c - v * s, base)
  const plane =
      (along * (floor(0.45, 0) - floor(-0.45, 0))) / 0.9 + (aside * (floor(0, 0.3) - floor(0, -0.3))) / 0.6,
    up = g.y + (g.lift || 0) - base - plane
  const off = along - hub - front(side, r + up, r),
    stretch = off - clamp(off, shortest * perStride, longest * perStride)
  return Math.hypot(stretch, Math.max(0, Math.abs(aside - side) - 0.15), Math.max(0, Math.abs(up) - 0.2))
}
export const inTap = (body, g) => present(g) && !g.wet && (g.lift || 0) < 0.12 && tapMiss(body, g) < 0.03

// Something light and round that a paw can move. Food and coins have their own
// ways, and fruit belongs to the orchard.
export const canTap = g => ownOffer(g) && offerSpecs[g.kind].nudge
export function tapTarget(q, d) {
  let best = null
  for (const g of q.gifts)
    if (canTap(g) && g.settled && !g.ball?.carried && inTap(d, g) && (!best || gap(d, g) < gap(d, best)))
      best = g
  return best
}

// ---- the pose --------------------------------------------------------------
// `a` is the job of a kitten that found something, or q.paw when the player asked
// for the touch, see asked.mjs. Both keep the contact and go along with a save.
const centre = new Vector3()
function fit(k, g) {
  const r = g.r ?? 0.2,
    c = k.g.toLocal(centre.set(g.x, g.y + (g.lift || 0) + r, g.z))
  const off = c.z - front(c.x, c.y, r)
  return {
    stride: clamp((off + press) / perStride, shortest, longest),
    // Uphill the thing stands higher than the paws do.
    raise: clamp(0.5 * (c.y - r), 0, 0.09)
  }
}
// Worked out once as the paw sets out and kept until it is back. The thing rolls
// off at the touch, and a paw that went after it would look like a magnet.
export function fitTap(k, q, t, p) {
  const a = q.task?.clip === tapClip ? q.task : q.paw,
    g = a && giftOf(q, a.gift)
  if (!g || !k.g.toLocal) return
  const f = phaseAt(a.knots, t)
  for (let i = 0; i < taps.length; i++) {
    const { from, at, until, back } = taps[i]
    const w = smooth(from, at, f) * smooth(back, until, f)
    if (!w) continue
    a.taps ??= [null, null]
    const r = (a.taps[i] ??= inTap(k.d, g) ? fit(k, g) : { stride: 0, raise: 0 })
    for (const key of ['stride', 'raise']) {
      const id = 'FR.' + key
      p[id] = channel(id, p[id] + w * r[key])
    }
  }
}

// ---- the touch -------------------------------------------------------------
// On the very pose on display. A paw that finds nothing there has no effect.
export function presentTap(q, a, pose, hands) {
  if (a?.gift == null || a.issued == null || pose.id !== tapClip || pose.time < a.issued) return
  const f = phaseAt(a.knots, pose.t)
  while (a.marker < taps.length && f >= taps[a.marker].at) {
    const { roll } = taps[a.marker++],
      g = giftOf(q, a.gift)
    if (!inTap(pose, g)) continue
    const push = Math.sqrt(2 * offerSpecs[g.kind].drag * roll)
    if (!hands.nudgeOffer(q, g.id, { x: push * Math.sin(pose.yaw), z: push * Math.cos(pose.yaw) })) continue
    a.contact++
    deed(q, '碰一碰', g)
  }
}
// Between the touches the paw is up. If the thing has gone by then, or before the
// first one, there is no point in tapping the grass.
export function tapInVain(q, a, d) {
  if (d.id !== tapClip) return false
  const f = phaseAt(a.knots, d.t),
    free = f < taps[0].at - 2 || (f > taps[0].back && f < taps[1].at - 2)
  return free && !inTap(d, giftOf(q, a.gift))
}
