// From noticing to touching: look, walk up, sniff or tilt the head, then eat,
// bat, chase or keep away. It works on the traces in senses.mjs and touches an
// object only when muzzle or paw has really arrived. Every step is stored on
// the task, so a checkpoint in the middle of a bite resumes with that bite.
import { DT } from '#core/time.mjs'
import { wrap } from '#core/math.mjs'
import { free, rest } from '#game/movement/actions.mjs'
import { bridgeX, bridgeZ, dist, sat, smooth, water } from '#game/world/terrain/terrain.mjs'
import { chance } from './chance.mjs'
import { bites, phaseAt } from './cues.mjs'
import { clip, face, heel, moveTo, stage, walk } from './activities.mjs'
import { bankOf } from './places.mjs'
import { giftOf, inView, kinds, present, tire, traceOf, used } from './senses.mjs'
import { ahead, faceSpot, gap, heading, point, reachSpot, safeLanding } from './targets.mjs'
import { bitesFor, crooked, meet, neck, stand } from './muzzle.mjs'
import { planGame } from './ball-room.mjs'
import { coinInWorld, coinLead, flatCoin } from './coin-acts.mjs'
import { deed } from './deeds.mjs'
import { canTap, inTap, presentTap, tapClip, tapInVain, tapStand } from './tap.mjs'

// The pad of a swat, measured like the lips in muzzle.mjs.
const paw = 1.051,
  pawAngle = 0.333
const has = (d, id) => Object.hasOwn(d.lib, id)
export const sniffClip = d => (has(d, '闻闻') ? '闻闻' : '叼起')
const roll = (q, a, n) => chance(q.seed ?? 0, q.turn, 700 + 40 * (a.salt % 997) + n)

// Everything below touches an object through `hands`, see hands.mjs. Fruit from
// the trees is moved and cleared by the orchard alone.
function consume(q, hands, g, share = 0) {
  if (g.source !== 'tree') hands.consumeOffer(q, g.id, share)
  else if (share <= 0) g.consumed = true
}
// While it is dealt with, an object does not expire, roll off under the
// kitten's own steps, or change hands.
function hold(q, hands) {
  const a = q.task,
    g = giftOf(q, a.gift)
  if (a.holding || !present(g) || g.source === 'tree') return
  hands.holdOffer(q, g.id, true)
  a.holding = true
}
export function letGo(q, hands, k = null) {
  const a = q.task
  if (a?.gift == null) return
  if (a.lead) giveBack(q, a, hands, k)
  if (!a.holding) return
  hands.holdOffer(q, a.gift, false)
  a.holding = false
}
// A trick broken off in the middle. The coin that came from the ground drops
// from where it is on screen. The poses still under way must not show it again.
const midair = {}
function giveBack(q, a, hands, k) {
  const { lead } = a,
    st = k?.st
  a.lead = null
  let place = null
  if (st?.id === a.clip) {
    coinInWorld(a.coin, a.coinEnd, lead.i, a.frame, st, lead, midair)
    place = { x: midair.x, y: midair.y - flatCoin, z: midair.z }
  }
  if (!hands.returnOffer(q, a.gift, place)) return
  a.holding = false
  q.coinBack = { i: lead.i, time: k?.d.time ?? 0 }
  deed(q, '铜钱落回', giftOf(q, a.gift))
}

// ---- is it worth it ------------------------------------------------------
const full = q => q.needs.hunger < 0.11
// Down at the water, unless it can be seen to lie in the shallows of the bank.
const sunk = (q, t) => t.y < water + 0.03 && giftOf(q, t.id)?.wet !== false
export function lure(q, d, air, t) {
  const n = q.needs,
    trait = kinds[t.kind]
  if (t.done || t.tries > 2 || q.seconds < t.again || t.known < 0.5) return 0
  // Sniffed at and left for later: later means hungry again.
  if (sunk(q, t) || (t.sated && full(q))) return 0
  let v = 0
  if (trait.food) v = 0.42 + 0.85 * n.hunger + (t.kind === '鱼干' ? 0.16 : 0.1 * n.play)
  else if (trait.play) v = 0.24 + trait.play * n.play * smooth(0.16, 0.45, n.energy)
  else if (trait.ball) v = 0.42 + 0.62 * n.play * smooth(0.14, 0.42, n.energy)
  else if (t.kind === '铜钱') v = 0.56 + 0.2 * n.play
  else if (trait.fright) v = 0.3 + 0.3 * n.play
  const far = dist(t.x - d.x, t.z - d.z)
  // Across the creek means a walk over the bridge.
  const road =
    bankOf(d) === bankOf(t) ? far : far + dist(d.x - bridgeX, d.z - bridgeZ) * 0.6 + 4 * (1 - n.energy)
  v -= 0.017 * road + 0.15 * used(q, t.kind) + 0.12 * t.tries
  // Of two alike, the one that needs no turning round.
  v -= 0.05 * smooth(1.1, 2.6, Math.abs(wrap(heading(d, t) - d.a)))
  v -= 0.2 * Math.max(air.rain, air.snow || 0) * (1 - n.hunger)
  return sat(v)
}
// Which jobs may be left half done. A thing the player asked for never is, nor
// a game, a trick or a drink in progress.
function yields(a, t, value) {
  if (!a) return true
  if (!a.chosen || a.gift != null) return false
  if (a.id === '散步') return a.stage !== '动作' && !a.trip?.fled
  if (a.id === '追蝶') return a.stage === '追逐' && value > 0.55
  if (a.id === '玩伴') return a.stage === '招手' && !a.invited && value > 0.55
  if (a.id === '进食') return a.stage === '靠近' && !!kinds[t.kind].food
  return a.id === '喝水' && a.stage === '靠近' && value > 0.8 && !a.swayed
}
function drop(q, d) {
  q.task = null
  q.lead = null
  d.destination = null
}
function open(q, d, t, act = '察觉') {
  drop(q, d)
  if (rest[d.id]) d.pending = '站立'
  q.task = {
    id: '探物',
    stage: '察觉',
    age: 0,
    time: 0,
    target: null,
    chosen: true,
    gift: t.id,
    kind: t.kind,
    salt: t.salt,
    turns: 0,
    trips: 0,
    holding: false
  }
  deed(q, act, t)
  return q.task
}

// Called on a beat of the senses. At most one new reaction per call.
export function wonder(q, k, hands) {
  const { d, environment: env } = k,
    s = q.sense,
    now = q.seconds
  // Safety first. It may break off a bite, but not a game, a hand-given order
  // or a flight that is still going on, and not again within a few seconds.
  if (now >= s.brave && !d.held && d.id !== '游泳') {
    const loud = s.traces.find(t => now - t.bang < 0.45 && kinds[t.kind].fright)
    if (loud && (!q.task || q.task.chosen) && !q.mode && !q.toy && !['引金', '穿梭'].includes(q.task?.id)) {
      const known = used(q, loud.kind)
      s.brave = now + 5 + 3 * known
      tire(q, loud.kind)
      // The third pop in a row only turns an ear.
      if (known < 2.2) {
        startle(q, d, loud, known, hands)
        return
      }
      loud.done = true
    }
  }
  if (now < s.calm || q.mode || q.toy || d.held || ['入睡', '熟睡'].includes(d.id)) return
  let best = null,
    score = 0.4
  for (const t of s.traces) {
    if (!q.task) adrift(q, t)
    if (now - t.since < 0.32 + 0.3 * chance(q.seed ?? 0, q.turn, 600 + t.salt)) continue
    const v = lure(q, d, env.air, t)
    if (v > score) {
      best = t
      score = v
    }
  }
  if (!best || !yields(q.task, best, score)) return
  if (q.task) q.task.swayed = true
  if (kinds[best.kind].ball && !best.gone) {
    const g = giftOf(q, best.id)
    if (g?.ball && relay(q, d, best, g, hands)) return
    // No room for a game where it fell. Wait for it to lie still, then at
    // least go and sniff at it.
    if (g?.settled === false) return
  }
  open(q, d, best)
}

// ---- balls ---------------------------------------------------------------
// The object already in the air becomes the toy of the ordinary games: the
// same record with the same age. It is never thrown a second time.
function relay(q, d, t, g, hands) {
  const { ball } = g
  if (ball.carried) return false
  // Run to where it is going to lie, bounces and walls included.
  const end = hands.restOf(g, d.solid)
  if (end.wet || t.cramped === end.x) return false
  // A sitting kitten gets up first. The ball is not forgotten meanwhile.
  if (!free(d.id)) {
    if (rest[d.id] && !d.pending) d.pending = '站立'
    return true
  }
  const target = point(end.x, end.z, end.y + 0.3),
    plan = planGame(d, t.kind, target, ball.from)
  if (!plan) {
    // The same place again would give the same answer.
    t.cramped = end.x
    return false
  }
  if (!hands.takeBall(q, t.id)) return false
  drop(q, d)
  q.turn++
  t.done = true
  deed(q, '接球', { id: t.id, kind: plan.id, x: ball.x, z: ball.z })
  tire(q, t.kind)
  q.task = {
    id: plan.id,
    stage: '盯住',
    age: 0,
    time: 0,
    target,
    chosen: true,
    ball: t.id,
    home: plan.home,
    next: plan.next,
    // Off at once, or crouched for a moment first.
    wait: 0.1 + 0.3 * chance(q.seed ?? 0, q.turn, 640 + t.salt)
  }
  return true
}
const outOfReach = kind => (kinds[kind].ball ? '球漂在水上，够不着' : '掉到水里了，够不着')
// Whatever fell into the creek is out of reach. Look after it and let it be.
function adrift(q, t) {
  const g = giftOf(q, t.id)
  if (t.done || t.known < 0.5 || !g?.wet || g.lift > 0.1 || !(t.y < water + 0.03)) return
  t.done = true
  t.look = q.seconds + 2.4
  q.message = outOfReach(t.kind)
  q.until = q.seconds + 2.6
}

// ---- a fright ------------------------------------------------------------
function startle(q, d, t, known, hands) {
  letGo(q, hands)
  if (!free(d.id) && !rest[d.id] && d.id !== '跳跃') d.start('站立', 0.15)
  d.pending = ''
  const a = open(q, d, t, '受惊')
  a.note = '吓了一跳'
  a.fled = true
  // A clip of its own moves the ears by itself.
  a.flinch = has(d, '受惊') ? 0 : 1 / (1 + known)
  stage(a, '受惊')
}
// Away from the noise, on dry level ground with a clear line, beside rather
// than through the companion. A narrow spot gives no run at all.
function haven(q, d, a, t, buddy) {
  const origin = point(d.x, d.z, d.basis),
    away = heading(t, d)
  let best = null,
    score = -Infinity
  for (const reach of [4.6, 3.3, 2.2])
    for (let i = 0; i < 9; i++) {
      const off = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.32
      const p = ahead(d, away + off, reach)
      if (!safeLanding(d, p, 0.14) || !d.trail.line(origin, p, 0.05, true)) continue
      let v = reach * 0.4 - Math.abs(off) + 0.35 * roll(q, a, 10 + i)
      if (buddy?.visible && buddy.perch < 0.05) {
        const side = Math.abs(wrap(heading(d, buddy) - heading(d, p)))
        if (gap(d, buddy) < reach + 1) v -= 1.6 * smooth(0.75, 0.2, side)
      }
      if (v > score) {
        score = v
        best = p
      }
    }
  return best
}

// ---- walking up ----------------------------------------------------------
// A stand in front of the object. Straight ahead from afar. For a thing that
// dropped between the paws, the place with the least shuffling.
export function standBy(d, { at, reach, turn = 0, yaw = heading(d, at) }, g) {
  if (gap(d, at) > reach + 0.5) {
    const s = reachSpot(d, at, reach, yaw)
    if (!s) return null
    if (Math.abs(wrap(s.yaw - heading(d, at))) > 1.3) {
      // Only the far side has room, or the right end. Go round, not over it.
      const flanks = [1, -1].map(side => ahead(at, s.yaw + Math.PI - side * 1.5, reach + 0.55))
      flanks.sort((a, b) => gap(d, a) - gap(d, b))
      s.bypass = flanks.find(p => safeLanding(d, p, 0.04) && d.trail.line(p, s, 0.014, true))
    }
    s.yaw = wrap(s.yaw + turn)
    return s
  }
  let best = null,
    cost = Infinity
  for (let i = -1; i < 12; i++) {
    const s = faceSpot(d, at, reach, i < 0 ? heading(d, at) : d.a + (i * Math.PI) / 6)
    if (!s) continue
    const v = gap(d, s) + 0.5 * Math.abs(wrap(s.yaw - d.a)) + 2 * crooked(g, s.yaw)
    if (v < cost) {
      cost = v
      best = s
    }
  }
  if (best) best.yaw = wrap(best.yaw + turn)
  return best
}
const clipFor = (a, d) =>
  a.act === '拨' ? (a.probe ? tapClip : '拨球') : a.act === '吃' ? '进食' : sniffClip(d)
// Something new is touched with care before it is batted about. How soon it is new
// again follows the same memory as every other interest, about two minutes.
const probes = (q, a, d, t) =>
  a.act === '拨' &&
  q.skills > 0 &&
  has(d, tapClip) &&
  !t.probed &&
  used(q, t.kind) < 0.35 &&
  canTap(giftOf(q, t.id))
// The object as the kitten knows it. Its place comes from the trace. Which way
// it points and how high it stands takes a look at it.
function lookAt(q, t) {
  const g = giftOf(q, t.id),
    seen = present(g) && q.seconds - t.seen < 2
  return {
    kind: t.kind,
    source: g?.source,
    x: t.x,
    y: t.y,
    z: t.z,
    yaw: seen ? g.yaw : undefined,
    left: g?.left ?? 1,
    r: g?.r,
    lift: seen ? g.lift : 0
  }
}
const swat = { reach: paw, turn: pawAngle }
const place = (a, d, g) =>
  a.act === '拨'
    ? { at: point(g.x, g.z, g.y + 0.3), ...(a.probe ? tapStand(g.r ?? 0.2) : swat) }
    : stand(clipFor(a, d), g, d)
// How far lips or pad would still be off, from here.
function misses(a, d, g) {
  if (a.probe) return inTap(d, g) ? 0 : 1
  if (a.act === '拨') return Math.abs(gap(d, g) - paw) - 0.06
  const clip = clipFor(a, d)
  return neck(clip, d, d.a, meet(clip, g, d)).miss
}
function goTo(q, a, d, t) {
  const g = lookAt(q, t),
    spot = standBy(d, place(a, d, g), g)
  if (!spot) return false
  a.aim = { x: t.x, z: t.z }
  a.trips++
  walk(a, d, spot, !a.wary && gap(d, t) > 4.6 && q.needs.energy > 0.25)
  return true
}
// The object may still roll, or turn out to lie elsewhere than it sounded.
function follow(q, a, d, t) {
  if (gap(t, a.aim) < 0.3) return
  if (a.trips > 7) return '它总是滚开，算了'
  if (a.time - (a.steered ?? -1) < 0.4) return
  const { trips } = a
  if (!goTo(q, a, d, t)) return '那里没有能站稳的地方'
  a.trips = trips + (gap(d, t) < 2.4 ? 1 : 0.35)
  a.steered = 0
}

function intentOf(q, a, t) {
  if (kinds[t.kind].food) return full(q) ? '闻' : '吃'
  if (t.kind === '纸团') return '拨'
  return '闻'
}
const intro = {
  鱼干: '咦，是小鱼干',
  落果: '地上有颗果子',
  纸团: '那团纸在动吗',
  铜钱: '亮闪闪的，去看看',
  响豆: '小心翼翼地回去看看'
}

// Finish a gift task. Positive when something came of it.
export function endGift(q, a, result) {
  const t = traceOf(q, a.gift),
    s = q.sense
  if (t) {
    t.look = Math.min(t.look, q.seconds + 0.3)
    if (result === true) t.done = !a.later
    else t.tries++
    if (!t.done) t.again = q.seconds + (a.later ? 24 : 9 * (t.tries + 1))
  }
  if (result === true && !a.fled) tire(q, a.kind)
  // A breather, so ten things on the lawn are not cleared in one sweep.
  s.calm = q.seconds + 1.4 + 2.2 * roll(q, a, 30)
}

export function explore(q, k, hands) {
  const a = q.task,
    { d } = k
  a.time += DT
  a.age += DT
  const t = traceOf(q, a.gift)
  if (!t || (a.age > 45 && a.stage !== '动作')) return '兴趣过去了'
  switch (a.stage) {
    case '察觉': {
      // Eyes and ears are on it already. Body language follows, then legs.
      a.pause ??= 0.24 + 0.3 * roll(q, a, 1)
      if (rest[d.id] && !d.pending) d.pending = '站立'
      if (a.time < a.pause || !free(d.id) || d.pending || (d.speed > 0.16 && a.time < 1.2)) return
      a.act = intentOf(q, a, t)
      a.probe = probes(q, a, d, t)
      // In the water there is no sitting back to look. Head for the bank.
      if (d.id === '游泳') return approach(q, a, d, t, hands)
      stage(a, '张望')
      return
    }
    case '张望': {
      const off = wrap(heading(d, t) - d.a)
      if (d.speed > 0.11 && a.time < 0.9) return
      if (d.id === '站立' && Math.abs(off) > 1.05 && a.turns < 2 && !face(a, d, heading(d, t))) return
      if (d.id !== '站立') return
      if (a.looked == null) {
        a.looked = a.time
        a.note = a.fled ? intro.响豆 : intro[t.kind]
        a.tilt = (roll(q, a, 2) < 0.5 ? -1 : 1) * (t.kind === '纸团' || roll(q, a, 3) < 0.55 ? 1 : 0)
        if (a.act === '吃') d.mood.twinkle = 1.14
        const glad = a.act === '吃' && has(d, '雀跃') && used(q, t.kind) < 1.2 && gap(d, t) > 1.9
        const act = glad ? '雀跃' : a.tilt && has(d, '歪头') ? '歪头' : ''
        if (act) {
          a.then = '走近'
          clip(a, d, act)
          return
        }
      }
      if (a.time - a.looked < 0.5 + 0.45 * roll(q, a, 4)) return
      return approach(q, a, d, t, hands)
    }
    case '靠近': {
      if (t.gone && inView(d, t)) return lost(q, a, d)
      const problem = follow(q, a, d, t) || moveTo(a, d)
      if (!problem) heel(a, d, k.environment.buddy)
      return problem
    }
    case '对准': {
      if (t.gone) return lost(q, a, d)
      if (a.time > 4.2) return '这里站不稳'
      const g = giftOf(q, t.id)
      if (!present(g)) return lost(q, a, d)
      if (g.settled === false) {
        // Never bite at a rolling thing. Watch it come to rest.
        if (a.time > 2.4) stage(a, '张望')
        return
      }
      const seen = lookAt(q, t),
        { at, turn } = place(a, d, seen),
        id = clipFor(a, d)
      if (!face(a, d, heading(d, at) + turn, 0.1) || d.id !== '站立') return
      if (misses(a, d, seen) > 0.09 && (a.trips < 6 || a.probe)) {
        a.turns = 0
        // On uneven ground, or after some steps to and fro, a plain swat has to do.
        if (a.trips > 3) a.probe = false
        return goTo(q, a, d, t) ? undefined : '那里没有能站稳的地方'
      }
      a.contact = 0
      a.swat = a.taps = null
      a.spot.target = { x: at.x, y: t.y, z: at.z }
      a.meet = a.act === '拨' ? null : meet(id, seen, d)
      // The room for the lowered head is the same as at the bowl.
      if (a.act === '吃') a.id = '进食'
      a.mouthfuls = bitesFor(seen)
      clip(a, d, id)
      return
    }
    case '动作':
      if (a.clip === tapClip && tapInVain(q, a, d)) {
        // Taken away or thrown again under the raised paw. Put it down and look.
        d.start('站立', 0.22)
        a.probe = false
        if (!present(giftOf(q, t.id))) return lost(q, a, d)
        stage(a, '等它停下')
        return
      }
      if (!a.seen || (k.st ?? d).id === a.clip) return
      return after(q, a, k, t, hands)
    case '等它停下': {
      if (t.gone) return true
      if (d.id !== '站立' || a.time < 0.45) return
      if (a.time < 2.6 && giftOf(q, t.id)?.settled === false) return
      a.turns = 0
      return approach(q, a, d, t, hands)
    }
    case '受惊':
      if (a.time > 0.1 && has(d, '受惊') && !a.jumped && free(d.id)) {
        a.jumped = true
        a.then = '躲开'
        clip(a, d, '受惊')
        return
      }
      if (rest[d.id] && !d.pending) d.pending = '站立'
      if (a.time < 0.17 || (!free(d.id) && a.time < 2)) return
      return flee(q, a, k, t)
    case '躲开':
      if (d.destination && a.time < 2.8) return
      if (d.destination) d.destination = null
      stage(a, '回看')
      return
    case '回看': {
      if (d.speed > 0.11 || d.id !== '站立') return a.time > 5 ? '远远地看着' : undefined
      // Let the companion land first. The head sweeps a wide arc in a turn.
      if (!a.turns && a.time < 1.1 && (a.time < 0.3 || k.environment.buddy?.flight)) return
      if (!face(a, d, heading(d, t))) return
      a.looked ??= a.time
      a.tilt ??= roll(q, a, 5) < 0.5 ? -1 : 1
      a.note = '回头看看是什么'
      if (a.time - a.looked < 1.1 + 0.9 * roll(q, a, 6)) return
      // Curiosity wins more often than not, once the noise is over.
      if (t.gone || used(q, t.kind) > 1.6 || roll(q, a, 7) > 0.45 + 0.4 * q.needs.play) {
        a.ending = '远远地看了一会儿'
        // Nothing happened, nobody saw it.
        if (has(d, '舔爪') && roll(q, a, 9) < 0.6) a.after = '舔爪'
        return true
      }
      a.act = '闻'
      a.wary = true
      a.turns = 0
      a.note = intro.响豆
      return approach(q, a, d, t, hands)
    }
    case '找一找':
      // It was here a moment ago.
      if (a.time < 1.5) return
      return a.fled ? true : '咦，不见了'
  }
}
function approach(q, a, d, t, hands) {
  if (sunk(q, t)) return outOfReach(t.kind)
  if (!goTo(q, a, d, t)) return '那里没有能站稳的地方'
  hold(q, hands)
  a.turns = 0
}
function lost(q, a, d) {
  d.destination = null
  a.tilt = roll(q, a, 8) < 0.5 ? -1 : 1
  a.ending = '咦，不见了'
  stage(a, '找一找')
}
function flee(q, a, k, t) {
  const { d } = k,
    p = haven(q, d, a, t, k.environment.buddy)
  a.turns = 0
  if (p) {
    d.navigate(p.x, p.z, true, p.y)
    stage(a, '躲开')
  } else stage(a, '回看')
}

// A clip has come to its end.
function after(q, a, k, t, hands) {
  const { d } = k
  if (a.then) {
    const next = a.then
    a.then = ''
    a.turns = 0
    if (next === '躲开') return flee(q, a, k, t)
    return approach(q, a, d, t, hands)
  }
  if (a.clip === tapClip) {
    // It doesn't bite. Now for a proper swat.
    a.probe = false
    if (!present(giftOf(q, t.id))) return lost(q, a, d)
    if (a.contact) t.probed = true
    stage(a, '等它停下')
    return
  }
  if (!a.contact) {
    // The paw or the muzzle closed on air. Try once more from a better stand.
    if (a.missed || t.gone) return '没够着'
    a.missed = true
    return approach(q, a, d, t, hands)
  }
  if (a.act === '吃') {
    a.ending = t.kind === '鱼干' ? '小鱼干真香' : '果子又甜又脆'
    // Disturbed after the first bite: the rest is still worth coming back for.
    if (present(giftOf(q, t.id))) a.later = true
    else if (has(d, '舔爪') && roll(q, a, 9) < 0.5) a.after = '舔爪'
    return true
  }
  if (a.act === '拨') {
    // Bat it about while it is there and the mood lasts.
    a.bats = (a.bats || 0) + 1
    a.ending = '拨了拨纸团'
    if (t.gone || a.bats > 1 + 2.4 * roll(q, a, 20) * q.needs.play) return true
    stage(a, '等它停下')
    return
  }
  if (t.kind === '铜钱' && !a.coin) {
    a.coin = hands.coinAct(q, d.lib)
    a.id = '引金'
    a.ending = '铜钱归位'
    a.contact = 0
    a.meet = null
    a.coinEnd = d.lib[a.coin].end
    clip(a, d, a.coin)
    return
  }
  if (a.coin) {
    // Put away with the other six. Only now is it gone from the yard.
    a.lead = null
    a.holding = false
    if (hands.closeOffer(q, a.gift)) deed(q, '铜钱归位', { id: a.gift, kind: t.kind, x: d.x, z: d.z })
    return true
  }
  if (kinds[t.kind].food) {
    t.sated = true
    a.later = true
    a.ending = '闻了闻，先留着'
  } else a.ending ??= kinds[t.kind].ball ? '闻了闻毛线球' : '原来是颗响豆'
  return true
}

// ---- contact -------------------------------------------------------------
// Runs on the pose on display, like presentActivity, and asks where the
// muzzle or the pad is in it. No contact, no effect.
const slack = 0.12
function touches(pose, g, id) {
  if (g.settled === false || Math.abs(pose.y - g.y) > 0.42) return false
  if (id === '拨球') return gap(ahead(pose, pose.yaw - pawAngle, paw), g) < (g.r ?? 0.2) + 0.06
  return neck(id, pose, pose.yaw, meet(id, g, pose)).miss < slack
}
export function presentGift(q, k, pose, hands) {
  const a = q.task
  if (a.stage !== '动作' || pose.id !== a.clip || pose.time < a.issued) return
  a.seen = true
  if (pose.coin) a.coinEnd = pose.coin.end
  const t = phaseAt(pose.coin ? pose.coin.knots : a.knots, pose.t),
    g = giftOf(q, a.gift)
  if (a.coin || a.clip !== '拨球') a.frame = t
  if (!present(g) || a.then) return
  if (a.clip === tapClip) presentTap(q, a, pose, hands)
  else if (a.clip === '进食') {
    while (a.marker < 2 && t >= bites[a.marker]) {
      a.marker++
      // The head goes down twice. A single mouthful is nuzzled first and taken
      // with the second dip, or the kitten would bite into empty grass.
      if (a.marker <= 2 - a.mouthfuls) continue
      // A snap at thin air has no effect. The other bite may still land.
      if (!touches(pose, g, '进食')) continue
      a.contact = (a.contact || 0) + 1
      const left = g.left ?? 1,
        last = bitesFor(g) === 1
      deed(q, last ? '吃完' : '咬一口', g)
      if (last) letGo(q, hands)
      consume(q, hands, g, last ? 0 : 0.5)
      q.needs.hunger = sat(q.needs.hunger - kinds[a.kind].food * (last ? left : left - 0.5))
      q.needs.joy = sat(q.needs.joy + 0.05)
    }
  } else if (a.clip === '拨球') {
    if (t < 11 || a.marker) return
    a.marker = 1
    if (!touches(pose, g, '拨球')) return
    a.contact = 1
    deed(q, '拨开', g)
    letGo(q, hands)
    const speed = 2.2 + 1.6 * roll(q, a, 21 + (a.bats || 0)),
      yaw = pose.yaw + 0.5 * (roll(q, a, 24 + (a.bats || 0)) - 0.5)
    hands.pushOffer(q, g.id, { x: speed * Math.sin(yaw), y: 0.9, z: speed * Math.cos(yaw) })
    q.needs.play = sat(q.needs.play - 0.1)
    q.needs.joy = sat(q.needs.joy + 0.04)
  } else if (a.coin) {
    // One of the seven is the coin from the ground. It lies there up to the frame
    // in which it joins the others, and stays theirs until the trick is over.
    const lead = coinLead(a.coin, a.coinEnd, pose.yaw)
    if (t < lead.at || a.marker) return
    a.marker = 1
    const { x, y, z, yaw } = g,
      from = { x, y: y + (g.lift || 0) + flatCoin, z, yaw }
    if (!hands.lendOffer(q, g.id)) return
    a.contact = 1
    a.lead = { ...lead, ...from }
    deed(q, '铜钱入场', g)
    q.needs.joy = sat(q.needs.joy + 0.06)
  } else {
    // The lowest point of the nose. A clip of its own may mark it.
    const at = a.clip === '叼起' ? 20 : (a.touchFrame ??= sniffFrame(k.d.lib[a.clip]))
    if (t < at || a.marker) return
    a.marker = 1
    if (!touches(pose, g, a.clip)) return
    // Everything stays where it is after a sniff, a popped bean as well.
    a.contact = 1
    deed(q, '闻到跟前', g)
  }
}
// Between the two sniffs of 闻闻 the head draws back. The touch belongs to the
// second one, in the middle of its hold. A single marked contact still counts.
export function sniffFrame(motion) {
  const at = name => motion.markers?.find(m => m[1] === name)?.[0]
  const close = at('细嗅')
  if (close == null) return at('闻到') ?? motion.end * 0.45
  return close + 0.6 * ((at('琢磨') ?? close + 15) - close)
}
