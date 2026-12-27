import { swatPoint, inviteReach } from './paw-reach.mjs'
import { bites, effectClock, phaseAt, lapFrames } from './cues.mjs'
import { bareBowl, bite, served } from './bowl.mjs'
import { DT } from '#core/time.mjs'
import { nextCoinAct } from './coin-acts.mjs'
import { biteReach, spotFor, swatReach, wayBack } from './ball-room.mjs'
import { deed } from './deeds.mjs'
import { wrap } from '#core/math.mjs'
import { free, rest, turns } from '#game/movement/actions.mjs'
import { acceptInvite, changeBuddy } from '#game/world/fauna/buddy.mjs'
import { water, smooth, clamp } from '#game/world/terrain/terrain.mjs'
import { tease } from './tease.mjs'
import { gateTarget, playArea, playStart } from './play-area.mjs'
import { games, tricks } from './needs.mjs'
import {
  ahead,
  drinkSpot,
  shelteredRest,
  sipReach,
  mealSpot,
  nearestFly,
  overDish,
  point,
  walkingSpot,
  gap,
  heading,
  waypoints,
  faceSpot,
  safeLanding
} from './targets.mjs'
import { throwBall, returnBall, feather, flick, carryBall } from './toys.mjs'
import { chance } from './chance.mjs'
import { bedtime, kneadClip, pouring } from './knead.mjs'
import { missed, outing, pastime, placeOf, refuge, visited } from './places.mjs'
const hold = new Set(['喝水', '进食', '叼起', '放球'])
// The last ledge is a little stale, the others differ by a whim.
const sipTaste = q => i => 6.5 * chance(q.seed, q.turn, 40 + i) + (i === q.roam.sip ? 5 : 0)

export function stage(a, id) {
  a.stage = id
  a.time = 0
}
export function clip(a, d, id) {
  a.clip = id
  a.issued = d.time
  a.knots = effectClock(id, d.lib[id])
  if (id === '喝水') a.sips = lapFrames(d.lib[id])
  a.seen = false
  a.marker = 0
  // The frame belongs to the clip before. Sound and coins would read it.
  delete a.frame
  d.destination = null
  d.pending = id
  stage(a, '动作')
}
export function walk(a, d, spot, run = false) {
  if (!spot) return false
  a.spot = spot
  a.path = spot.bypass ? [spot.bypass, spot] : waypoints(d, spot)
  a.run = run
  a.retry = 0
  a.turns = 0
  d.destination = null
  stage(a, '靠近')
  return true
}
// A walk of its own accord has a place in mind and a few bends on the way.
function follow(a, d, trip) {
  a.trip = trip
  a.note = trip.fled ? '下雨了，找地方躲一躲' : trip.wet ? '去水里游一圈' : '去' + trip.place + '走走'
  a.spot = { ...trip.path.at(-1) }
  a.path = trip.path
  a.run = true
  a.retry = 0
  a.turns = 0
  d.destination = null
  stage(a, '靠近')
}
function arrive(q, a, d) {
  const { trip } = a
  visited(q, trip.place)
  if (trip.ashore) visited(q, trip.ashore)
  a.after = a.soaked && Object.hasOwn(d.lib, '甩头') ? '甩头' : pastime(q, d, trip.place)
  a.ending = trip.fled ? '这里淋不到雨' : trip.wet ? '游了一圈，甩甩水' : '逛到了' + trip.place
  return true
}
// Rain that starts on the way turns an open-air walk into a run for cover.
function caughtOut(q, a, d, air) {
  const { trip } = a
  if (air.rain < 0.35) trip.dry = true
  else if (trip.dry && !trip.fled && !(placeOf(trip.place).cover > 0.4)) {
    const next = refuge(q, d)
    if (next) follow(a, d, next)
  }
}

function findSpace(a, d, turn) {
  // No recursive retries, and never redirect a tap to a different floor.
  if (a.target || a.moved) return false
  const p = playStart(d, a.id, turn, games.includes(a.id))
  if (!p) return false
  a.moved = a.relocating = true
  return walk(a, d, p, gap(d, p) > 4.2)
}
export function begin(q, d, env, a) {
  const id = a.id
  a.home = point(d.x, d.z, d.basis)
  if (d.id === '游泳' && !['喝水', '进食', '散步'].includes(id))
    return findSpace(a, d, q.turn) ? null : '先回岸上吧'
  if (id === '喝水' || id === '进食') {
    // Only a take that was recorded with other rules gets this far.
    if (id === '进食' && !served(q)) return bareBowl
    const taste = a.chosen && q.seed != null ? sipTaste(q) : null
    const spot = id === '喝水' ? drinkSpot(d, taste) : mealSpot(d)
    if (!spot) return '附近没有能站稳的位置'
    if (spot.ledge != null) q.roam.sip = spot.ledge
    walk(a, d, spot, gap(spot, d) > 6)
  } else if (id === '散步') {
    const trip = a.chosen && q.seed != null ? outing(q, d, env) : null
    if (trip) follow(a, d, trip)
    else if (!walk(a, d, walkingSpot(d, q.turn))) return '换个开阔点的地方吧'
  } else if (id === '小憩') {
    const nook = a.chosen && Math.max(env.air.rain, env.air.snow) > 0.35 ? shelteredRest(d) : null
    if (nook) {
      a.cover = true
      walk(a, d, nook, gap(nook, d) > 6)
    } else if (d.basis < water + 0.02) {
      if (!walk(a, d, walkingSpot(d, q.turn), true)) return '先游到岸上再小憩'
    } else clip(a, d, bedtime(q, a, d, env))
  } else if (id === '追蝶') {
    a.index = nearestFly(d, env.butterflies)
    if (a.index < 0) return '蝴蝶在避雨雪，等天晴再试'
    stage(a, '追逐')
  } else if (id === '玩伴') {
    changeBuddy(env.buddy, '伴行')
    if (!safeLanding(d, a.home, 0.09) && findSpace(a, d, q.turn)) return null
    env.buddy.delay = 4.5
    stage(a, '招手')
  } else if (games.includes(id)) {
    const area = playArea(d, id, q.turn, a.target)
    if (!area) return findSpace(a, d, q.turn) ? null : '选附近开阔的草地或小院吧'
    const { target, near } = area
    const thrower = ahead(d, heading(d, target), 1.214)
    thrower.y += 0.472
    q.toy = id === '逗猫' ? feather(target, q.turn) : throwBall(thrower, target)
    if (id === '逗猫') q.toy.bearing = heading(d, target)
    a.target = target
    a.wait = id === '逗猫' ? 0.13 : 0.43
    a.next = near
    stage(a, '盯住')
  } else if (id === '穿梭') {
    const spot = gateTarget(d, a.target)
    if (!spot) {
      if (findSpace(a, d, q.turn)) return null
      return safeLanding(d, a.home, 1.41) ? '给两扇门留点距离，选一处平坦空地' : '先带小猫离开狭窄处'
    }
    a.target = spot
    clip(a, d, '穿梭')
  } else if (id === '引金') clip(a, d, nextCoinAct(q, d.lib))
  return null
}

// Trot over the distance and stroll the rest, by the length still to go.
function unhurried(a, d) {
  let left = 0,
    last = d
  for (const p of a.path) {
    left += gap(last, p)
    last = p
  }
  return left < a.trip.stroll || (d.id === '游泳' && !a.trip.fled)
}
export function moveTo(a, d) {
  let end = a.path[0]
  if (a.trip) {
    // The bends of an outing are passed in stride. Only its end is a stop.
    if (a.path.length > 1 && gap(end, d) < (d.speed > 3 ? 1.5 : 0.62) && Math.abs(d.basis - end.y) < 0.6) {
      a.path.shift()
      a.retry = 0
      d.destination = null
      end = a.path[0]
    }
    a.run = !unhurried(a, d)
    if (d.destination) d.destination.fast = a.run
    if (d.id === '游泳') a.soaked = true
    // A blocked bend is no reason to give up on the place behind it.
    if (a.retry > 1 && a.path.length > 1 && !d.destination) {
      a.path.shift()
      a.retry = 0
      return
    }
  }
  const reach = a.path.length === 1 ? 0.145 : 0.46
  if (gap(end, d) < reach && Math.abs(d.basis - end.y) < 0.47) {
    d.destination = null
    a.path.shift()
    a.retry = 0
    if (!a.path.length) stage(a, '对准')
    return
  }
  if (d.destination) {
    // Up to a ball that lies there at a walk. A run would carry the kitten past
    // its mark, and the mouth beyond the ball.
    if (a.ball != null && a.path.length === 1 && gap(end, d) < 1.7) d.destination.fast = false
    return
  }
  // Near enough, unless lips or paws are to meet a thing there that nobody is
  // going to move into place. Then take the last small step first.
  const exact = (a.gift != null || a.ball != null) && !a.retry
  if (!exact && gap(end, d) < 0.27 && Math.abs(d.basis - end.y) < 0.42) {
    a.path.shift()
    a.retry = 0
    if (!a.path.length) stage(a, '对准')
    return
  }
  if (a.retry > 1) return '到不了这里，换个位置吧'
  a.retry++
  d.navigate(end.x, end.z, a.run && gap(end, d) > 2.24, end.y)
}

// A kitten on its own errand does not run away from its friend. When the
// companion falls behind on steps or a narrow bank, drop to a walk until it is
// close again. A player's order keeps its pace.
export function heel(a, d, buddy) {
  if (!d.destination || d.id === '游泳') return
  const behind = buddy.visible && buddy.mode === '伴行' ? gap(buddy, d) : 0
  const slow = behind > (a.slow ? 3 : 4.3)
  if (slow) d.destination.fast = false
  else if (a.slow && !a.trip) d.destination.fast = a.run && gap(a.path[0], d) > 2.24
  a.slow = slow
}

// Turn with the actual paw-step clip. Tiny errors belong to the neck;
// a hard yaw assignment here would slide all four pads across the ground.
export function face(a, d, yaw, close = 0.146) {
  if (d.id !== '站立' || d.speed > 0.11) return false
  const angle = wrap(yaw - d.a)
  if (Math.abs(angle) < close || a.turns >= 2) return true
  const key = Math.abs(angle) > 2.24 ? (angle > 0 ? '回身' : '右回身') : angle > 0 ? '左转' : '右转'
  d.start(key, 0.095, angle / ((turns[key] * Math.PI) / 180))
  a.turns++
  return false
}

// A ball the player threw comes to rest in its own time, a little beside the
// place the kitten ran to. Wait for it, then step up to where it really lies. The
// kitten, too, stops a little off its mark: what counts is how far the ball is from
// where it stands. `slack` is a little more than moveTo leaves over, or a step up
// would end before it began. `stretch` is what the neck can still make up for.
// True when the ball is in reach, a text when the game is off.
const slack = 0.15,
  stretch = 0.26,
  steps = 4
function lying(q, a, d) {
  const b = q.toy
  if (!b) return '球不见了'
  if (a.returning) return true
  if (b.body || b.hit < 3) {
    a.time = 0
    a.lull = (a.lull ?? 0) + DT
    return a.lull > 5 ? '球还在滚，算了' : false
  }
  if (gap(b, a.spot.target) < 0.12) {
    // Still braking, or turning on the spot.
    if (d.id !== '站立' || d.speed > 0.11) return true
    const off = Math.abs(gap(d, b) - (a.id === '传球' ? swatReach : biteReach))
    // Two small steps are enough fuss, then a longer neck will do.
    if (off < ((a.steps ?? 0) < 2 ? slack : stretch)) return true
  }
  a.steps = (a.steps ?? 0) + 1
  const ball = point(b.x, b.z, b.y),
    next = spotFor(a.id, d, ball, a.home)
  if (!next || a.steps > steps) return '球滚到够不着的地方了'
  // One step to the side needs no way round the ball.
  if (gap(d, next) < 0.6) delete next.bypass
  a.target = ball
  walk(a, d, next)
  return false
}
// The way back has closed with the ball in the mouth. It is put down here, in
// front of the paws, and not dropped from the lips.
function putDown(a, d) {
  if (d.id !== '站立') return false
  const at = ahead(d, d.a, biteReach)
  if (at.y < water + 0.045 || Math.abs(at.y - d.basis) > 0.27) return false
  a.halfway = true
  a.spot = { ...point(d.x, d.z, d.basis), yaw: d.a, target: at }
  a.release = at
  clip(a, d, '放球')
  return true
}
function align(q, a, d, env) {
  const p = a.spot
  if (p.target && gap(d, p.target) > 0.1)
    p.yaw = heading(d, p.target) + (a.id === '传球' || a.id === '逗猫' ? 0.333 : 0)
  if (p.yaw != null && !face(a, d, p.yaw)) return
  if (d.id !== '站立') return
  if (a.relocating) {
    a.relocating = false
    a.spot = null
    stage(a, '准备')
    return
  }
  if (a.id === '散步') return true
  if (a.id === '小憩') {
    clip(a, d, bedtime(q, a, d, env))
    return
  }
  if (a.id === '衔回') {
    if (a.returning) {
      // A stopping stride rarely ends exactly on the mark. Release below
      // the chin, then let the yarn roll the last fraction to the player.
      const lip = ahead(d, d.a, 1.447),
        target = p.target
      a.release = gap(lip, target) < 0.42 && Math.abs(lip.y - target.y) < 0.11 ? lip : target
    }
    clip(a, d, a.returning ? '放球' : '叼起')
    return
  }
  if (a.id === '逗猫' || a.id === '传球') {
    clip(a, d, a.id === '传球' ? '拨球' : '扑蝶')
    return
  }
  if (a.id === '喝水') {
    // Resolve the actual stance after the final step, not the nominal
    // grid point. A small heading offset matters at tongue-tip distance.
    // Keep the camera anchor with the pads after a short or long last
    // stride. It must agree with both the lap position and the saved bank.
    Object.assign(p, { x: d.x, y: d.basis, z: d.z, yaw: d.a })
    const target = ahead(d, d.a, sipReach)
    if (target.y <= water + 0.01) p.target = { ...target, y: water }
  }
  if (d.id !== '游泳') clip(a, d, a.id)
}
// A butterfly over the creek is out of reach: nobody pounces while swimming.
// Go as far as the last dry step towards it and watch from there.
function brink(d, to) {
  const yaw = heading(d, to),
    n = gap(d, to)
  let last = null
  for (let r = 0.35; r < n; r += 0.35) {
    const p = ahead(d, yaw, r)
    if (p.y < water + 0.1) break
    last = p
  }
  return last && gap(d, last) > 0.6 ? last : null
}
function chase(q, a, d, env) {
  const b = env.butterflies[a.index]
  if (!b || b.visible < 0.19) return '蝴蝶躲进花丛啦'
  const r = gap(b, d)
  const facing = heading(d, b)
  if (
    (r < 2.55 || (a.time > 5.4 && r < 4.6)) &&
    free(d.id) &&
    d.id !== '游泳' &&
    Math.abs(wrap(facing - d.a)) < 0.86
  ) {
    clip(a, d, b.y > d.basis + 2.1 ? '跳跃' : '扑蝶')
    return
  }
  if (a.time > 11.5) return '蝴蝶飞远了'
  if (a.time >= (a.seek ?? 0)) {
    a.seek = a.time + 0.325
    const x = b.x + 0.16 * (b.vx ?? 0),
      z = b.z + 0.16 * (b.vz ?? 0)
    const candidate = point(x, z)
    const spot = faceSpot(d, candidate, 1.27, heading(d, candidate))
    a.ashore = q.seed != null && !spot && candidate.y < water + 0.045 && d.id !== '游泳'
    if (a.ashore) {
      const p = brink(d, candidate)
      if (p) d.navigate(p.x, p.z, r > 4.52, p.y)
      else d.destination = null
    } else if (spot && (!d.destination || gap(spot, d.destination) > 0.52))
      d.navigate(spot.x, spot.z, r > 4.52, spot.y)
    else if (!spot && !d.destination) d.navigate(x, z, r > 4.52, candidate.y)
    if (d.destination) a.turns = 0
  }
  if (a.ashore && !d.destination) face(a, d, facing)
}
function pal(a, k) {
  const { d, environment: env } = k
  const b = env.buddy
  if (b.mode !== '伴行') return '小伙伴离开了'
  if (!b.visible || b.perch > 0.05 || b.flight || a.time < 0.47 || d.id !== '站立') return
  if (gap(b, d) > 3.68) {
    b.stay = 0
    return
  }
  b.stay = Math.max(0.8, b.stay)
  a.turns ??= 0
  if (!a.invited) {
    if (!face(a, d, heading(d, b) + 0.3)) return
    if (!acceptInvite(b, k, inviteReach)) {
      b.stay = 0
      if (findSpace(a, d, env.life.q.turn)) return
      return '小伙伴前面有东西挡住了'
    }
    a.invited = true
    a.touchAt = a.time + 0.23
    return
  }
  if (a.time < a.touchAt) return
  b.stay = 0.52
  b.delay = 2
  clip(a, d, '拨球')
}

// Only for a ball of the player's. The kitten's own toys have no number.
function done(q, a, act) {
  if (a.ball != null) deed(q, act, { id: a.ball, kind: a.id, x: q.toy.x, z: q.toy.z })
}

// Trigger effects on the very pose selected for the world and the solver.
// The driver may be a full frame ahead. Replaying an unbuffered recording
// must not move the trigger one tick past the contact either.
export function presentActivity(q, k, pose) {
  const a = q.task
  if (a?.stage !== '动作' || pose.id !== a.clip || pose.time < a.issued) return
  a.seen = true
  if (pose.coin) a.coinEnd = pose.coin.end
  const t = phaseAt(pose.coin ? pose.coin.knots : a.knots, pose.t)
  const env = k.environment
  if ((a.id === '传球' || a.id === '逗猫') && !a.marker) {
    const d = k.d,
      ball = a.id === '传球'
    const spot = swatPoint(d, ball)
    const w = smooth(2, ball ? 10 : 14, t)
    const b = q.toy
    if (!ball || b.hit === 3) {
      b.x += w * (spot.x - b.x)
      b.z += w * (spot.z - b.z)
      b.y += w * (spot.y - b.y)
    }
  }
  if (a.clip === '喝水') {
    while (a.marker < a.sips.length && t >= a.sips[a.marker]) {
      const p = a.spot.target
      env.waves.impact(p.x, p.z, 0.345, 0.037, 0.053)
      q.ripples.push({ x: p.x, z: p.z, age: 0 })
      a.marker++
    }
  } else if (a.clip === '进食') {
    if (q.seed == null) q.helping = 1 - 0.34 * smooth(23, 29, t) - 0.48 * smooth(47, 54, t)
    else
      while (a.marker < bites.length && t >= bites[a.marker]) {
        a.marker++
        if (overDish(pose)) bite(q, a)
      }
  } else if (a.clip === '叼起' && t >= 20 && !a.marker) {
    // Nothing is lifted out of the air. The game then ends without a win.
    if (a.ball == null || gap(q.toy, ahead(pose, pose.yaw, 1.447)) < 0.3) {
      carryBall(q, true)
      done(q, a, '衔起')
    } else a.empty = true
    a.marker++
  } else if (a.clip === '放球' && t >= 19 && !a.marker) {
    carryBall(q, false, a.release, a.spot.target)
    done(q, a, '放下')
    a.marker++
  } else if (a.id === '传球' && t >= 11 && !a.marker) {
    q.toy = returnBall(q.toy, a.home)
    done(q, a, '拍回')
    a.marker++
  } else if (a.id === '逗猫' && t >= 14 && !a.marker) {
    flick(q.toy)
    a.marker++
  } else if (a.id === '玩伴' && t >= 10 && !a.marker) {
    const b = env.buddy
    b.stay = 0
    b.ready = 1
    b.side *= -1
    b.blinkAt = b.lived - 0.058
    b.delay = 3.2
    a.marker++
  } else if (a.id === '穿梭' && t >= 14 && !a.marker) {
    k.crossTo(a.target, pose)
    a.marker++
  }
  if (tricks.includes(a.id) || hold.has(a.clip) || a.id === '玩伴') a.frame = t
}

function performing(q, a, k) {
  const d = k.d
  if (a.clip === kneadClip && pouring(k.environment.air)) {
    // The place is spoilt. Get up and look for a dry one.
    d.pending = ''
    if (d.id === kneadClip) d.start('站立', 0.22)
    stage(a, '准备')
    return
  }
  if (!a.seen || (k.st ?? d).id === a.clip) return
  if (a.id === '小憩') {
    // Soft enough now. It lies down on the very same spot.
    if (a.clip === kneadClip) clip(a, d, '入睡')
    else stage(a, '休息')
    return
  }
  if (a.clip === '叼起') {
    if (a.empty) {
      // Something pushed the ball at the last moment. Go after it once.
      if (a.again) return '没够着球'
      a.again = true
      a.empty = false
      a.turns = 0
      stage(a, '对准')
      return
    }
    const back = a.ball == null ? faceSpot(d, a.home, 1.447) : wayBack(d, a.home)
    a.returning = true
    if (back) walk(a, d, back, true)
    else if (a.ball == null || !putDown(a, d)) return '来路变窄了，先放下球'
    return
  }
  if (a.halfway) return '路不好走，球先放在这里'
  if (a.id === '传球') {
    stage(a, '滚回')
    return
  }
  if (a.id === '玩伴') {
    stage(a, '等候')
    return
  }
  if (a.id === '进食' && q.seed != null) {
    if (!a.eaten) return '没够着小碗'
    if (q.bowl.left > 0) a.ending = '吃了几口，剩下的留着'
  }
  return true
}

// A result of true ends an activity. A string is a recoverable reason.
// All state needed by these transitions lives on the serializable task.
export function progress(q, k) {
  const a = q.task,
    d = k.d,
    env = k.environment
  a.time += DT
  a.age += DT
  if (a.age > (a.trip ? 90 : 56)) return '歇一会儿再试'
  if (a.trip && a.stage === '靠近') caughtOut(q, a, d, env.air)
  switch (a.stage) {
    case '准备':
      if (rest[d.id] && !d.pending) d.pending = '站立'
      if (!free(d.id) || d.pending) return
      if (d.speed > 0.16 && a.time < 0.62) return
      return begin(q, d, env, a)
    case '盯住':
      if (a.time >= a.wait) walk(a, d, a.next, true)
      break
    case '靠近': {
      const lost = moveTo(a, d)
      if (lost && a.trip) missed(q, a.trip.place)
      if (lost && a.returning && a.ball != null) {
        // Come to a stand first.
        if (d.speed > 0.11 || (d.id !== '站立' && d.id !== '游泳')) return
        if (putDown(a, d)) return
      }
      if (!lost && a.chosen && q.seed != null) heel(a, d, env.buddy)
      return lost
    }
    case '对准':
      if (a.ball != null) {
        const there = lying(q, a, d)
        if (there !== true) return there || undefined
      }
      if (a.time > 4.7) return '这里站不稳'
      return align(q, a, d, env) && (!a.trip || arrive(q, a, d))
    case '逗引': {
      const target = tease(q, d, a)
      if (typeof target === 'string') return target
      if (target) {
        q.lead = null
        walk(a, d, target, true)
      }
      break
    }
    case '追逐':
      return chase(q, a, d, env)
    case '招手':
      if (a.time > 6.4) return '等小伙伴走近再试'
      return pal(a, k)
    case '动作':
      return performing(q, a, k)
    case '滚回':
      if (q.toy.hit >= 3 && a.time > 0.55) return true
      break
    case '等候':
      if (a.time > 1.07) return true
      break
    case '休息':
      if (a.time > clamp(9 - 6 * q.needs.energy, 3, 9) && d.id === '熟睡') {
        d.pending = a.chosen && q.needs.energy > 0.8 && q.turn % 2 === 0 ? '睡醒伸腰' : '站立'
        stage(a, '睡醒')
      }
      break
    case '睡醒':
      if (d.id === '站立') return true
  }
}
