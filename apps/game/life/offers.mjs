// Things the player hands over, from the moment they leave the hand until they
// are eaten, tidied up or thrown again. Everything lives in q.gifts as plain
// data. The kitten decides what it notices and touches, see the calls below
// `stepOffers`. The screen only reads.
//
//   addOffer(q, k, payload)      -> gift or null      from Life.offer
//   stepOffers(q, k)                                  once per tick in Life.step
//   planOffer(k, payload, path)  -> plan or null      the same throw, not yet made
//   findOffer / biteAt / consumeOffer / holdOffer / takeBall / clearOffers
//   pushOffer / nudgeOffer                        a pat that sends it off, a light touch
//   lendOffer / returnOffer / closeOffer          a thing that joins a trick
//   packOffers / unpackOffers / relinkOffers      a yard in a take or a file
//
// The list is shared. Fruit from the tree is published there by the season,
// with source 'tree' and a text for an id. Nothing here moves, counts, tidies
// up or draws it.
import { Vector3 } from '#three/three.module.js'
import { DT } from '#core/time.mjs'
import { clamp, water } from '#game/world/terrain/terrain.mjs'
import { biteEdge, maxOffers, offerKinds, offerSpecs } from './offer-kinds.mjs'
import { bedAt, bodyGap, body as trunk, fitSpot, floorAt, isLow, openAt, wetAt } from './offer-ground.mjs'
import { forecast, launch, newBody, stepBody } from './offer-motion.mjs'
import { ballRadius, looseBall, playToy, rollBall, settleBall, woolOf } from './toys.mjs'

// Seconds for a bite to vanish, and for something forgotten to fade away.
const eaten = 0.34,
  fading = 0.9
export const offerRest = 0.12
const near = (v, limit) => Number.isFinite(v) && Math.abs(v) <= limit
const spot = p => p && near(p.x, 64) && near(p.y, 16) && near(p.z, 64)
const tidy = v => Math.round(v * 1e4) / 1e4
const point = p => ({ x: tidy(p.x), y: tidy(p.y), z: tidy(p.z) })

// The only form that is accepted, recorded and replayed: finite numbers inside
// the garden and names from the list. Returns a clean copy or null.
export function checkOffer(p) {
  if (!p || !offerKinds.includes(p.kind) || !spot(p)) return null
  if ((p.source ?? 'player') !== 'player') return null
  if (p.power != null && !(near(p.power, 1) && p.power >= 0)) return null
  if (p.from != null && !spot(p.from)) return null
  if (p.id != null && !(Number.isInteger(p.id) && p.id > 0 && p.id < 1e9)) return null
  if (p.back != null && (p.back !== true || p.id == null)) return null
  if (p.yaw != null && !near(p.yaw, 7)) return null
  const clean = { kind: p.kind, ...point(p), power: tidy(p.power ?? 0.2), source: 'player' }
  if (p.yaw != null) clean.yaw = tidy(p.yaw)
  if (p.from) clean.from = point(p.from)
  if (p.id != null) clean.id = p.id
  if (p.back) clean.back = true
  return clean
}

const yardOf = (k, eye = null) => ({ solid: k.d.solid, trail: k.d.trail, cat: catOf(k), eye })
// The kitten as it is on screen. The driver runs a few poses ahead of it.
const catOf = k => (Number.isFinite(k.st?.yaw) ? k.st : { x: k.d.x, y: k.d.basis, z: k.d.z, yaw: k.d.a })
export const ownOffer = g => g.source !== 'tree' && g.kind in offerSpecs
export const findOffer = (q, id) => q.gifts?.find(g => g.id === id && ownOffer(g)) ?? null
const gone = g => g.consumed || g.leave > 0
const busy = (q, g) =>
  !!g.held || !!g.taken || !!g.ball?.carried || (!!g.ball && g.ball === q.toy && !!q.task)

// Works out where it can lie and how it gets there. `path` is filled with the
// flight when given. Nothing is changed, so the preview may ask every frame.
export function planOffer(k, payload, { path = null, eye = null } = {}) {
  const p = checkOffer(payload)
  if (!p) return null
  const spec = offerSpecs[p.kind],
    { solid } = k.d
  const place = fitSpot(yardOf(k, eye), p.kind, p)
  if (!place) return null
  // Nothing is thrown out of a wall. It then comes down where it was meant.
  const hand = p.from && (openAt(solid, p.from, 0) || p.id != null) ? p.from : null
  const from = hand ?? { x: place.x, y: place.y + spec.drop, z: place.z }
  const far = Math.hypot(from.x - place.x, from.z - place.z)
  let start
  if (far < 0.2) {
    start = newBody(from)
    start.low = place.low
    // Tapped or put back where it already lies: a small hop.
    if (from.y < place.y + 0.3) start.vy = 2.1 + 1.6 * p.power
  } else start = launch(p.kind, from, place, p.power, solid)
  const { land, rest, bumped } = path ? forecast(start, spec, solid, { path }) : {}
  return { payload: { ...p, ...point(place) }, place, start, from, land, rest, bumped, toss: far >= 0.2 }
}

// One place for what a gift looks like. x and z are its position, y the ground
// under it and `lift` its height above that.
function dress(g, b) {
  g.x = b.x
  g.z = b.z
  g.wet = b.wet
  const floor = b.wet ? water : b.roof ? b.y : bedAt(b.x, b.z, b.low)
  g.y = floor
  g.lift = b.y - floor
  g.low = b.low
}
function followBall(g) {
  const b = g.ball
  g.x = b.x
  g.z = b.z
  if (b.body) return dress(g, b.body)
  const base = b.y - ballRadius,
    low = isLow(b.x, b.z, base)
  g.low = low
  g.wet = wetAt(b.x, b.z, low)
  g.y = Math.max(water, bedAt(b.x, b.z, low))
  g.lift = base - g.y
}
function make(q, p) {
  q.giftNo = (q.giftNo ?? 0) + 1
  return {
    id: q.giftNo,
    kind: p.kind,
    x: p.x,
    y: p.y,
    z: p.z,
    age: 0,
    settled: false,
    consumed: false,
    r: offerSpecs[p.kind].size,
    lift: 0,
    low: false,
    wet: false,
    // As it was held, or a turn of its own from its number, not from chance.
    yaw: p.yaw ?? ((q.giftNo * 2.39996 + 0.6) % 6.2832) - Math.PI,
    q: null,
    power: p.power,
    source: p.source,
    held: false,
    // Part of a trick right now, neither on the ground nor drawn from here.
    taken: false,
    left: 1,
    leave: 0,
    idle: 0,
    knock: { n: 0, v: 0, on: '', at: 0 },
    body: null,
    ball: null
  }
}
const tintOf = kind => (kind === '衔回' ? '松' : '')
// JSON separates the two references to the same orientation. While moving,
// the body has the pose on screen, even in a save with a stale resting pose.
function startBody(g, body) {
  body.q = g.body?.q ?? g.q ?? body.q
  g.body = body
  g.q = body.q
}
function throwIt(g, plan) {
  const { start } = plan
  g.settled = false
  g.idle = 0
  g.age = 0
  g.leave = 0
  g.yaw = plan.payload.yaw ?? g.yaw
  g.power = plan.payload.power
  if (offerSpecs[g.kind].ball) {
    if (g.ball) {
      if (g.ball.body || g.ball.wool) start.q = woolOf(g.ball)
      for (const key of Object.keys(g.ball)) delete g.ball[key]
      Object.assign(g.ball, looseBall(start, tintOf(g.kind)))
    } else g.ball = looseBall(start, tintOf(g.kind))
    // Written into the ball, so that a file read back finds the pair again.
    g.ball.gift = g.id
    followBall(g)
  } else {
    startBody(g, start)
    dress(g, start)
  }
}

// Takes the oldest one away when the yard is full. Never the one the kitten is
// busy with, so a hasty player can't pull a treat out of its mouth.
function makeRoom(q, kind) {
  const old = oldest(q, kind)
  if (old) fade(old)
  return old !== false
}
// null while there is room, false if everything that could go is in use.
function oldest(q, kind) {
  const staying = q.gifts?.filter(g => ownOffer(g) && !gone(g)) ?? []
  const same = staying.filter(g => g.kind === kind)
  const list = same.length >= offerSpecs[kind].cap ? same : staying.length >= maxOffers ? staying : null
  return list ? (list.find(g => !busy(q, g)) ?? false) : null
}
export const roomFor = (q, kind) => oldest(q, kind) !== false
function fade(g, seconds = fading) {
  g.leave = seconds
  g.settled = false
}

export function addOffer(q, k, payload) {
  const p = checkOffer(payload)
  if (!p) return null
  q.gifts ??= []
  // One hand can't let go of two things at once.
  if (q.seconds - (q.giftAt ?? -1) < offerRest) return null
  let g = null
  if (p.id != null) {
    g = findOffer(q, p.id)
    if (!g || g.kind !== p.kind || gone(g) || busy(q, g)) return null
    if (p.back) {
      fade(g, 0.3)
      if (g.ball && g.ball === q.toy) q.toy = null
      q.giftAt = q.seconds
      return g
    }
  }
  const plan = planOffer(k, p)
  if (!plan) return null
  if (!g) {
    if (!makeRoom(q, p.kind)) return null
    g = make(q, plan.payload)
    q.gifts.push(g)
  }
  throwIt(g, plan)
  // Thrown again right after a game: it is no longer the toy of that game.
  if (g.ball && g.ball === q.toy) q.toy = null
  q.giftAt = q.seconds
  return g
}

function struck(q, k, g, hit) {
  g.knock = { n: g.knock.n + 1, v: tidy(hit.v), on: hit.on, at: q.seconds }
  if (hit.on === '水' && k.environment?.waves) {
    const s = clamp(hit.v * 0.14, 0.12, 0.62)
    k.environment.waves.impact(g.x, g.z, 0.42 + 0.3 * s, -s, 0.3 * s)
  }
}
// A small thing in the way is brushed aside by the visible body. It comes to
// rest a little further on. What the kitten is playing with stays in place.
function brush(g, spec, cat) {
  if (!spec.nudge || !(cat.speed > 0.35) || Math.abs(g.y + g.lift - cat.y) > trunk.tall) return
  const { d, nx, nz } = bodyGap(cat, g.x, g.z)
  if (d > trunk.radius + spec.size) return
  const v = Math.min(2.6, 0.7 + cat.speed * 0.42)
  move(g, { x: nx * v, y: 0.9, z: nz * v })
}

// Only the paw on the screen may hit a toy. On an accelerating swing the
// controller can be a whole forearm ahead of the last displayed pose.
const strikes = [
  { at: 17, leg: 0, speed: 4.25 },
  { at: 34, leg: 1, speed: 5.2 },
  { at: 49, leg: 0, speed: 1.6 }
]
const centre = new Vector3()
export function swatOffers(q, k, st) {
  const { d, g: support } = k
  if (!q.gifts?.length || d.demo || d.held || !d.stock(st.id)) return
  const beat = strikes.find(s => st.t >= s.at - 9 && st.t <= s.at + 0.2)
  if (!beat) return
  const { leg } = beat
  const wind = st.t < beat.at - 3.5
  const speed = wind ? 1.2 : beat.speed
  const pad = support.centres[leg]
  const pose = support.r.cPose
  for (const g of q.gifts) {
    if (g.wet || !ownOffer(g) || busy(q, g) || gone(g)) continue
    // A fast swing can catch the same toy on the next tick. A throw or
    // another push replaces the body and immediately ends this contact.
    const moving = g.ball?.body ?? g.body
    if (g.settled ? g.idle <= DT : moving?.swat !== beat.at || moving.age > 0.1) continue
    const spec = offerSpecs[g.kind]
    if (!spec.nudge) continue
    const point = support.toLocal(centre.set(g.x, g.y + g.lift + spec.middle, g.z))
    if (point.distanceToSquared(pad) > 0.65 ** 2) continue
    let dist = Infinity
    for (const i of support.pads[leg]) {
      const x = pose[i * 3] - point.x,
        y = pose[i * 3 + 1] - point.y,
        z = pose[i * 3 + 2] - point.z
      dist = Math.min(dist, x * x + y * y + z * z)
    }
    if (dist > spec.size * spec.size) continue
    point.sub(pad)
    point.y = 0
    if (!wind) point.z = Math.max(0.08, point.z)
    point.normalize().applyQuaternion(support.q)
    // Clear the approaching paw during impact. The terrain solver still
    // handles walls and edges. Only the slower roll survives this step.
    const correction = (spec.size - Math.sqrt(dist)) / DT
    const initial = Math.min(14, speed + correction)
    move(g, { x: point.x * initial, y: 0, z: point.z * initial })
    const body = g.ball?.body ?? g.body
    body.swat = beat.at
    const hit = g.ball ? rollBall(g.ball, spec, d.solid) : stepBody(body, spec, d.solid)
    if (hit) struck(q, k, g, hit)
    body.vx *= speed / initial
    body.vz *= speed / initial
    if (g.ball) followBall(g)
    else dress(g, body)
  }
}

function move(g, v) {
  const b = newBody({ x: g.x, y: g.y + g.lift, z: g.z }, [v.x, v.y, v.z])
  b.low = g.low
  if (g.ball) {
    if (g.ball.body || g.ball.wool) b.q = woolOf(g.ball)
    const { tint } = g.ball
    Object.assign(g.ball, looseBall(b, tint))
    delete g.ball.rest
  } else startBody(g, b)
  g.settled = false
  g.idle = 0
}

// `stepped` is the toy that playToy has moved in this very tick. A ball that is
// handed over or let go in the middle of a tick then moves once, not twice and
// not at all.
export function stepOffers(q, k, stepped = q.toy) {
  const list = q.gifts
  if (!list?.length) return
  const { solid } = k.d,
    env = k.environment,
    cat = catOf(k)
  let end = 0
  for (let i = 0; i < list.length; i++) {
    const g = list[i]
    if (!ownOffer(g)) {
      list[end++] = g
      continue
    }
    const spec = offerSpecs[g.kind],
      b = g.ball
    g.age += DT
    // Setting `consumed` is enough, for a fish as for a fruit.
    if (g.consumed && !g.leave) fade(g, eaten)
    if (g.leave > 0) {
      g.leave -= DT
      if (g.leave <= 0) {
        if (b && b === q.toy && !q.task) q.toy = null
        continue
      }
    }
    list[end++] = g
    if (g.taken) continue
    if (b) {
      if (b.carried && b !== q.toy) letFall(g, cat)
      if (b.body) {
        const hit = rollBall(b, spec, solid)
        if (hit) struck(q, k, g, hit)
      } else if (!b.carried && b !== stepped && b.hit < 3) playToy({ toy: b })
      followBall(g)
      if (b.carried) {
        g.settled = false
        g.idle = 0
        continue
      }
      g.settled = b.hit === 3 && !g.leave
    } else if (g.body) {
      const hit = stepBody(g.body, spec, solid)
      if (hit) struck(q, k, g, hit)
      dress(g, g.body)
      g.q = g.body.q
      if (g.body.still) {
        g.body = null
        g.settled = !gone(g)
      }
    }
    if (!gone(g)) {
      if (busy(q, g)) g.idle = 0
      else {
        if (g.settled || b?.body || g.body) brush(g, spec, cat)
        if (g.settled && (g.idle += DT) > spec.life) fade(g)
      }
    }
    // The blades around it lie flat, as they do around a paw. Without this
    // nest a fish would be lost in the meadow the moment it lands.
    if (env?.turf && env.memo && env.memo.n % 2 && g.lift < 0.3 && !g.wet)
      env.turf.stamp(g.x, g.z, spec.nest, 1.12 * (g.leave ? g.leave / fading : 1) * (1 - g.lift / 0.3), 0, 0)
  }
  list.length = end
}
// The kitten was called away with a ball in its mouth. It drops from there.
function letFall(g, cat) {
  followBall(g)
  move(g, { x: 0.5 * Math.sin(cat.yaw), y: 0, z: 0.5 * Math.cos(cat.yaw) })
}
// Paw and mouth move the toy after the step of this tick. The thing that the
// player threw goes along at once, so nobody ever finds the two apart.
export function followToy(q) {
  const g = q.toy?.gift == null ? null : findOffer(q, q.toy.gift)
  if (g && g.ball === q.toy && !g.ball.body) followBall(g)
}

// Calls for the side that reacts. All of them ignore an unknown number.
// `share` is what is left after a bite. At zero it is gone within a moment.
export function consumeOffer(q, id, share = 0) {
  const g = findOffer(q, id)
  if (!g || gone(g) || !offerSpecs[g.kind].food) return false
  g.left = clamp(share, 0, g.left)
  if (g.left < 0.02) {
    g.left = 0
    g.consumed = true
    fade(g, eaten)
  }
  return true
}
// Where the mouth meets it: the head of a fish, and after each bite the place
// where it ends now. The middle for everything else. Pass another share to ask
// where it would end then.
export function biteAt(g, left = g.left) {
  const along = offerSpecs[g.kind].food ? biteEdge(left) : 0
  return {
    x: g.x + along * Math.cos(g.yaw),
    y: g.y + g.lift + offerSpecs[g.kind].middle,
    z: g.z - along * Math.sin(g.yaw)
  }
}
// While it is held nobody tidies it up, moves it or bumps it.
export function holdOffer(q, id, on = true) {
  const g = findOffer(q, id)
  if (!g || (on && gone(g))) return false
  if (g.body) g.q = g.body.q
  g.held = !!on
  return true
}
// A pat with the paw, in units per second.
export function pushOffer(q, id, v) {
  const g = findOffer(q, id)
  if (!g || gone(g) || g.ball?.carried || !v || !near(v.x, 14) || !near(v.z, 14)) return false
  move(g, { x: v.x, y: clamp(v.y ?? 0.8, 0, 6), z: v.z })
  return true
}
// A careful touch: it gives way along the ground and does not hop. The kitten
// may keep its hold meanwhile, for it is about to touch it once more.
export function nudgeOffer(q, id, v) {
  const g = findOffer(q, id)
  if (!g || gone(g) || g.taken || g.ball?.carried || !offerSpecs[g.kind].nudge) return false
  if (!v || !near(v.x, 3) || !near(v.z, 3)) return false
  move(g, { x: v.x, y: 0, z: v.z })
  return true
}
// What is no food can still leave the ground: a coin joins the trick it called
// up. While it is lent it stays in the list, out of sight and out of reach. The
// trick then either closes it, or gives it back where the coin was in the air.
export function lendOffer(q, id) {
  const g = findOffer(q, id)
  if (!g || gone(g) || g.taken || g.ball) return false
  g.taken = true
  g.settled = false
  g.body = null
  return true
}
export function returnOffer(q, id, place = null) {
  const g = findOffer(q, id)
  if (!g?.taken) return false
  const at = place ?? { x: g.x, y: g.y + g.lift, z: g.z }
  g.taken = g.held = false
  Object.assign(g, { x: at.x, z: at.z, low: isLow(at.x, at.z, at.y) })
  g.y = floorAt(at.x, at.z, g.low)
  g.lift = Math.max(0, at.y - g.y)
  move(g, { x: 0, y: 0, z: 0 })
  return true
}
export function closeOffer(q, id) {
  const g = findOffer(q, id)
  if (!g?.taken) return false
  g.consumed = true
  // Not drawn any more, so there is nothing to fade. The next tick drops it.
  g.leave = DT / 2
  return true
}
// The very place where something that is still under way will lie. The flight
// is a closed computation, so the answer holds until the next push.
const ends = new WeakMap()
export function restOf(g, solid) {
  const b = g.ball,
    body = b ? b.body : g.body
  if (body) {
    let end = ends.get(body)
    if (!end) {
      const { rest } = forecast(body, offerSpecs[g.kind], solid)
      ends.set(body, (end = { x: rest.x, y: rest.y, z: rest.z, wet: rest.wet }))
    }
    return end
  }
  if (b && b.hit < 3 && b.to) return { x: b.to.x, y: b.to.y, z: b.to.z, wet: false }
  return { x: g.x, y: g.y + g.lift, z: g.z, wet: g.wet }
}
// Gives the ball to the existing games. They find the very same object.
export function takeBall(q, id) {
  const g = findOffer(q, id)
  if (!g?.ball || gone(g)) return null
  return (q.toy = g.ball)
}
export function clearOffers(q) {
  for (const g of q.gifts ?? []) if (ownOffer(g) && !gone(g)) fade(g)
}

// ---- keeping -------------------------------------------------------------
// A copy inside the page keeps q.toy and gift.ball one object. A file does not.
export function relinkOffers(q) {
  for (const g of q.gifts) {
    if (!ownOffer(g)) continue
    if (g.ball && q.toy && g.ball !== q.toy && q.toy.gift === g.id) g.ball = q.toy
    if (g.body && !g.ball) g.q = g.body.q
  }
}
// The yard as a take begins: what lies there and what is still falling, without
// the kitten's part in it. Small enough for a file and checked on the way in.
export function packOffers(q) {
  const row = g => {
    const at = { id: g.id, kind: g.kind, ...point({ x: g.x, y: g.y + g.lift, z: g.z }), yaw: tidy(g.yaw) }
    if (g.low) at.low = true
    if (g.left < 1) at.left = tidy(g.left)
    if (!g.settled) at.loose = true
    return at
  }
  return (q.gifts ?? []).filter(g => ownOffer(g) && !gone(g)).map(row)
}
export function checkPacked(list, last) {
  if (!Array.isArray(list) || list.length > 2 * maxOffers) return false
  const ids = new Set()
  return list.every(p => {
    if (!p || !offerKinds.includes(p.kind) || !spot(p) || !near(p.yaw, 7)) return false
    if (!(Number.isInteger(p.id) && p.id > 0 && p.id <= last && last < 1e9) || ids.has(p.id)) return false
    if (p.left != null && !(near(p.left, 1) && p.left >= 0.02)) return false
    ids.add(p.id)
    return [p.low, p.loose].every(v => v === undefined || v === true)
  })
}
export function unpackOffers(q, list, last) {
  q.gifts = []
  if (!checkPacked(list, last)) return
  for (const p of list) {
    q.giftNo = p.id - 1
    const g = make(q, { ...p, power: 0.2, source: 'player' }),
      b = newBody(p)
    b.low = !!p.low
    g.left = p.left ?? 1
    if (offerSpecs[p.kind].ball) {
      g.ball = looseBall(b, tintOf(p.kind))
      g.ball.gift = g.id
      if (!p.loose) settleBall(g.ball)
      followBall(g)
    } else {
      startBody(g, b)
      dress(g, b)
      if (!p.loose) g.body = null
    }
    g.settled = !p.loose
    q.gifts.push(g)
  }
  q.giftNo = last
}
