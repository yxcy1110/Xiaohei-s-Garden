// A touch or a knead that the player asks for by its button. There is no job for
// it and no reward, only a small record in q.paw that lives as long as it takes.
// Whatever the player does next ends it at once.
import { DT } from '#core/time.mjs'
import { wrap } from '#core/math.mjs'
import { free, rest } from '#game/movement/actions.mjs'
import { face } from './activities.mjs'
import { effectClock } from './cues.mjs'
import { standBy } from './curiosity.mjs'
import { kneadClip, paddling } from './knead.mjs'
import { giftOf, present } from './senses.mjs'
import { canTap, inTap, tapClip, tapInVain, tapStand, tapTarget } from './tap.mjs'
import { gap, heading, point } from './targets.mjs'

// Nobody can park a kitten to the centimetre. A thing that lies before it, a step
// or two away, is worth that step. Anything else is left alone and the paw dabs
// at the air, as it does in the motion file.
const near = 2.1,
  before = 1.3,
  patience = 4

const own = id => id === tapClip || id === kneadClip
const yawTo = (d, g) => heading(d, g) + tapStand(g.r).turn
const handy = (d, g) =>
  canTap(g) &&
  present(g) &&
  g.settled &&
  !g.wet &&
  !g.held &&
  Math.abs(g.y - d.basis) < 0.4 &&
  gap(d, g) < near &&
  Math.abs(wrap(heading(d, g) - d.a)) < before

function stepUp(q, d, g) {
  const spot = standBy(d, { at: point(g.x, g.z, g.y + 0.3), ...tapStand(g.r) }, g)
  if (!spot) return false
  q.paw.tries++
  q.paw.turns = 0
  // A few millimetres are no walk. The paw makes up for them.
  if (gap(d, spot) > 0.05) d.navigate(spot.x, spot.z, false, spot.y)
  return true
}
function seek(q, d, hands) {
  if (tapTarget(q, d)) return
  const g = q.gifts.filter(g => handy(d, g)).sort((a, b) => gap(d, a) - gap(d, b))[0]
  if (!g) return
  q.paw = { gift: g.id, age: 0, tries: 0, turns: 0 }
  // Its own steps must not kick the thing away meanwhile.
  hands.holdOffer(q, g.id, true)
  d.pending = rest[d.id] ? '站立' : ''
}
// Something else is wanted. The paws come down at once.
export function breakOff(d) {
  if (own(d.id)) d.start('站立', 0.176)
}
// The steps before the touch are over, for whatever reason.
export function forget(q, d, hands) {
  if (!q.paw) return
  if (q.paw.issued == null) {
    hands.holdOffer(q, q.paw.gift, false)
    d.destination = null
  }
  q.paw = null
}
function comeCloser(q, d, hands) {
  const a = q.paw,
    g = giftOf(q, a.gift)
  if (!present(g)) return forget(q, d, hands)
  // Still getting up, or halfway through a turn.
  if (!free(d.id)) return
  if (!a.tries && !stepUp(q, d, g)) {
    // No room to stand there. Then it is only a gesture.
    forget(q, d, hands)
    d.pending = tapClip
    return
  }
  a.age += DT
  if (a.age < patience) {
    if (d.destination || d.id !== '站立' || d.speed > 0.11 || !face(a, d, yawTo(d, g), 0.1)) return
    if (!inTap(d, g) && a.tries < 3 && stepUp(q, d, g)) return
  }
  const there = inTap(d, g)
  forget(q, d, hands)
  if (!there) return '这里够不着，换个地方试试'
  d.pending = tapClip
}

// Once per step while there is no job. Returns a word for the player, if any.
export function asked(q, k, led, hands) {
  const { d } = k,
    // A motion file on trial is played as it is, wherever the kitten stands.
    wish = d.demo ? '' : d.pending
  if (wish === kneadClip && d.id !== kneadClip && paddling(d, k.environment.air)) {
    d.pending = ''
    return '到干一点的地方再踩'
  }
  if (own(d.id)) {
    // The same button once more neither starts over nor queues a second round.
    if (d.pending === d.id) d.pending = ''
    if (led || d.pending || d.destination) breakOff(d)
    else if (q.paw?.gift != null && tapInVain(q, q.paw, d)) d.start('站立', 0.22)
  }
  if (wish === tapClip && d.pending) seek(q, d, hands)
  if (q.paw && q.paw.issued == null) return comeCloser(q, d, hands)
  if (d.id !== tapClip) {
    if (q.paw?.issued != null) q.paw = null
    return
  }
  // The clip runs. From here on it has a clock and counts its touches.
  if (q.paw && d.t >= q.paw.t) q.paw.t = d.t
  else
    q.paw = {
      gift: tapTarget(q, d)?.id ?? null,
      t: d.t,
      issued: d.time,
      knots: effectClock(tapClip, d.lib[tapClip]),
      marker: 0,
      contact: 0
    }
}
