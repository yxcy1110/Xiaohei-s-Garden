import { wrap } from '#core/math.mjs'
// Gaze is a deterministic part of the simulation, in the cat's head
// frame. Do not schedule it on render frames or against wall clock time.
// This is intentionally plain data: checkpoints, catches, replays and
// slow motion must all preserve the fixation in progress.
import { dist, clamp, smooth, mix, height } from '#game/world/terrain/terrain.mjs'
import { channel } from '#animation/motion.mjs'
import { landGait } from '#game/movement/steering.mjs'
import { turns } from '#game/movement/actions.mjs'
import { blinkDue, startBlink } from './lids.mjs'
const rad = Math.PI / 180
const damp = (v, t, hz, dt) => mix(v, t, 1 - Math.exp(-hz * dt))
export const focusState = () => ({
  // Displayed offset, and the point the eye currently rests on.
  x: 0,
  y: 0,
  aimX: 0,
  aimY: 0,
  // One saccade: start, end, elapsed (-1 when resting) and duration.
  fromX: 0,
  fromY: 0,
  toX: 0,
  toY: 0,
  leap: -1,
  span: 0,
  rest: 1,
  radius: 0,
  lids: 0,
  pant: 0,
  take: 0,
  mien: 0,
  cooldown: 0,
  fix: -1,
  dwell: 0,
  metre: 0,
  next: 2.07,
  side: -1,
  scan: 0,
  breath: 0,
  effort: 0,
  ear: 0,
  // Seconds on foot, seconds at rest, the look up after stopping.
  walked: 0,
  still: 0,
  settle: 0,
  beats: 0,
  echo: 0,
  authored: false,
  focus: '原动作'
})
const active = new Set(['站立', '坐姿', '趴下', '跳跃', '游泳', ...Object.keys(turns)])
// Manual faces keep their drawing. Only faces with open eyes look around and
// blink: share of the gaze, blink interval, resting glances as [秒, 左右, 上下].
const manners = {
  自然: { gaze: 1, pace: 1 },
  星星眼: { gaze: 0.4, pace: 1.5 },
  好奇: {
    gaze: 0.8,
    pace: 1.2,
    habit: [
      [1.9, 0, 0],
      [1.3, -20, 6],
      [1.7, 17, 9]
    ]
  },
  委屈: {
    gaze: 0.4,
    pace: 0.8,
    habit: [
      [2.7, 0, 9],
      [1.4, -11, -13],
      [2.3, 0, 7],
      [1.2, 10, -12]
    ]
  },
  惊讶: { gaze: 0.35, pace: 1.9 },
  犯困: { gaze: 0.3, pace: 0.8, blink: '困倦' }
}
// The seated and standing loops contain drawn glances. Lying down has none.
const lying = [
  [2.6, 0, 0],
  [1.7, -17, 3],
  [2.2, -4, -5],
  [1.8, 15, 5],
  [2.9, 0, -3]
]
function glance(rows, time) {
  let t = time % rows.reduce((sum, row) => sum + row[0], 0)
  for (const row of rows) if ((t -= row[0]) < 0) return row
  return rows[0]
}
function acquire(q, d, sin, cos) {
  if (q.fix >= 0 || q.cooldown > 0) return
  let best = 5.37
  for (let i = 0; i < d.sights.length; i++) {
    if (d.sights[i].visible < 0.63) continue
    const b = d.sights[i],
      x = b.x - d.x,
      z = b.z - d.z,
      r = dist(x, z),
      f = x * sin + z * cos
    if (r >= best || r < 1.16 || f < r * 0.55) continue
    best = r
    q.fix = i
    q.dwell = clamp(0.17 * r, 0.45, 0.9)
    q.cooldown = 3.9
  }
}
// Rest on a point, then leap to the next one. Duration grows with distance,
// a long leap lands a little short and the next short one corrects it. A
// chased target or a turning body is followed smoothly instead.
function fixate(q, x, y, chase, dt) {
  let leapt = 0
  const error = dist(x - q.aimX, y - q.aimY)
  q.rest += dt
  if (q.leap < 0) {
    if (q.rest > 0.06 && (error > (chase ? 15 : 6) || (!chase && error > 3 && q.rest > 0.14))) {
      const reach = error > 24 ? 0.93 : 1
      q.fromX = q.aimX
      q.fromY = q.aimY
      q.toX = mix(q.aimX, x, reach)
      q.toY = mix(q.aimY, y, reach)
      q.span = clamp(0.034 + 0.0011 * error, 0.038, 0.1)
      q.leap = 0
      leapt = error
    } else {
      q.aimX = damp(q.aimX, x, chase || 2.4, dt)
      q.aimY = damp(q.aimY, y, chase || 2.4, dt)
    }
  }
  if (q.leap >= 0) {
    q.leap += dt
    q.toX = damp(q.toX, x, 12, dt)
    q.toY = damp(q.toY, y, 12, dt)
    const w = smooth(0, q.span, q.leap)
    q.aimX = mix(q.fromX, q.toX, w)
    q.aimY = mix(q.fromY, q.toY, w)
    if (q.leap >= q.span) {
      q.leap = -1
      q.rest = 0
    }
  }
  return leapt
}
// Aim the eyes at a world point, after subtracting the head's own turn.
function aimAt(g, d, p, b) {
  const u = b.x - d.x,
    v = b.z - d.z,
    theta = wrap(Math.atan2(u, v) - d.a),
    eye = d.basis + d.clearance + 1.61,
    rise = b.y == null ? 0 : Math.atan2(b.y - eye, Math.max(0.67, dist(u, v) - 0.43))
  g.x = clamp(theta * 68, -58, 58)
  g.y = clamp(rise * 56, -26, 19)
  g.headX = -p['head.turn'] * rad * 68
  g.headY = -p['head.nod'] * rad * 56
  return theta
}
function travel(g, q, d, k, p, { jump, swim, gait, rise, intent, turning }) {
  // Rotate in the direction of travel before the neck catches up.
  // Compensate the small remaining head oscillation rather than
  // pasting the pupils to the face.
  g.x = intent * 47
  g.headX = -p['head.turn'] * 0.84
  g.y = jump ? 0 : swim ? 4 : 42 * rise - 2.2
  g.headY = jump ? 0 : -p['head.nod'] * (swim ? 0.39 : 0.82)
  g.size = -3.7 * Math.abs(intent) + 1.8 * d.motor.effort
  g.chase = turning ? 14 : 0
  g.why = jump ? '落点' : swim ? '水面' : turning ? '转向' : '前路'
  if (gait && Math.abs(rise) > 0.13 && !turning) g.why = '坡面'
  if (turning) g.ear = 4 * intent
  if (jump) {
    // Narrow for the spring, open in the air, brace just before contact.
    const t = d.t
    g.y += smooth(4, 10, t) * smooth(21, 16, t) * clamp(16 * rise - 5, -13, 4)
    g.lids = 9 * smooth(0.5, 3, t) * smooth(6.5, 5, t) + 7 * smooth(18.3, 22.2, t) * smooth(25.4, 22.3, t)
    g.size += 4 * smooth(26, 29, t) * smooth(33, 30, t) - 6 * d.air
    g.chase = 14
  } else if (swim) {
    g.size -= 3
    g.lids = 5 + 1.6 * Math.sin(Math.PI * d.phase * 4)
  } else {
    g.lids = 4 * q.effort
    if (!turning && q.scan > 0) {
      g.x += q.side * 14
      g.y -= 14 + 3 * d.motor.effort
      g.size -= 3.5
      g.lids += 3
      g.why = '看脚下'
    }
  }
}
function lookAround(q, m, d, k, p, dt) {
  const manner = manners[m.name],
    gait = landGait(d.id),
    jump = d.id === '跳跃',
    swim = d.id === '游泳',
    held = d.held,
    walking = (gait || swim) && !held,
    steer = walking || jump,
    speed = d.lastMove
  const sin = Math.sin(d.a),
    cos = Math.cos(d.a),
    forward = clamp(1.24 + speed * 0.42, 1.33, 3.15)
  const ground = height(d.x + sin * forward, d.z + cos * forward, d.basis)
  const rise = clamp((ground - d.basis) / forward, -0.65, 0.62)
  const curvature = d.motor.rate * 0.114 + clamp(k?.delta || 0, -1.12, 1.12) * 0.8
  const intent = steer && !held && k?.moving ? clamp(curvature, -1.09, 1.09) : 0
  const turning = Math.abs(intent) > 0.24
  q.cooldown = Math.max(0, q.cooldown - dt)
  q.dwell -= dt
  q.scan = Math.max(0, q.scan - dt)
  if (q.dwell <= 0 || !(d.sights[q.fix]?.visible > 0.33) || jump || held || turning) q.fix = -1
  if (!turning && !jump && !held && !swim && d.speed < 2.9 && !m.intent) acquire(q, d, sin, cos)
  // Look down at the next pair of footholds after travelling a stretch
  // of ground. The side comes from the new supporting paw. No random
  // glances while turning, landing, swimming or following a nearby butterfly.
  if (walking && speed > 0.12 && !swim) q.metre += Math.min(5, speed) * dt
  if (q.metre > q.next && !turning && walking && !swim && q.fix < 0) {
    q.side = p['FL.stance'] > p['FR.stance'] ? 1 : -1
    q.scan = d.id === '疾跑' ? 0.225 : 0.354
    q.next = clamp(2.76 + speed * 0.64 + rise, 2.5, 5.45)
    q.metre = 0
  }
  // Having walked, stop, look up and take the place in.
  if (walking) {
    q.walked = speed > 0.3 ? Math.min(4, q.walked + dt) : q.walked
    q.settle = 0
  } else {
    q.settle = q.walked > 0.5 && d.id === '站立' ? 0.95 : Math.max(0, q.settle - dt)
    q.walked = 0
  }
  q.still = steer || held || turns[d.id] ? 0 : q.still + dt

  const g = { x: 0, y: 0, headX: 0, headY: 0, size: 0, lids: 0, ear: 0, chase: 0, why: '原动作' }
  if (steer) travel(g, q, d, k, p, { jump, swim, gait, rise, intent, turning })
  else if (turns[d.id]) {
    // A turn on the spot: the eyes arrive first and wait for the body.
    const t = d.t / d.lib[d.id].end
    g.x = Math.sign(turns[d.id]) * 38 * smooth(0.72, 0.4, t)
    g.headX = -p['head.turn'] * 0.5
    g.why = '转向'
  } else if (q.settle > 0) {
    g.y = 11 * smooth(0, 0.25, q.settle)
    g.size = 3
    g.why = '停下'
  }
  g.x *= manner.gaze
  g.y *= manner.gaze
  const habit = manner.habit || (d.id === '趴下' && lying)
  if (habit && q.still > 0.6 && !q.settle) {
    const [, x, y] = glance(habit, q.still - 0.6)
    g.x += x
    g.y += y
  }
  if (!held && !jump) {
    g.lids += m.squint
    if (!steer && !m.intent) g.size += m.curious * 3.8
  }
  if (m.intent && !held && !jump && !turning) {
    aimAt(g, d, p, m.intent)
    g.lids += m.intent.lids
    g.size += m.intent.size
    g.chase = 14
    g.why = m.intent.kind
  } else if (q.fix >= 0) {
    const b = d.sights[q.fix],
      theta = aimAt(g, d, p, b)
    if (Math.abs(theta) < 1.29) {
      g.ear += theta * 4.7
      g.size -= 5.8
      g.chase = 14
      g.why = b.kind || '蝴蝶'
    } else q.fix = -1
  }
  if (held) Object.assign(g, { x: 0, y: 16, headX: 0, headY: 0, size: -5.5, lids: 4, why: '被抱起' })
  // A visible pointer only attracts a small glance during navigation.
  const hand = steer || m.intent ? 0.29 : 1
  g.headX += hand * m.look[0]
  g.headY += hand * m.look[1]
  const pointed = Math.hypot(...m.look) > 4
  if (!steer && pointed && q.fix < 0 && !m.intent) g.why = '指针'
  q.focus = g.why
  q.effort = damp(q.effort, walking ? smooth(1.81, 6.84, speed) : 0, walking ? 2.32 : 1.35, dt)
  q.breath += dt * (5.32 + 6.33 * q.effort)
  q.pant = damp(q.pant, !jump ? Math.max(0, q.effort - 0.12) * (10.2 + 5.7 * Math.sin(q.breath)) : 0, 12, dt)
  const leapt = fixate(q, g.x, g.y, g.chase, dt)
  q.x = clamp(q.aimX + g.headX, -48, 48)
  q.y = clamp(q.aimY + g.headY, -45, 45)
  q.radius = damp(q.radius, g.size, 8.2, dt)
  // The upper lid follows a lowered eye.
  q.lids = damp(q.lids, g.lids + 0.2 * Math.max(0, -q.aimY - 6), 14, dt)
  q.ear = damp(q.ear, g.ear, 12, dt)
  return { leapt, turning, jump, swim, held, walking, pointed }
}
// Drawn blinks come first. A blink then belongs to an event: a large gaze
// shift, a landing, coming to rest. Only a quiet stretch needs the timer.
function blinks(m, q, d, drawn, now, dt) {
  const s = m.lids,
    manner = manners[m.name],
    natural = m.name === '自然',
    shut = natural && drawn > 35
  if (shut && !q.authored) {
    // The resting loops blink like a clock. In an undisturbed rest every third
    // blink lingers, slow and content, and every fifth is a double one.
    q.beats++
    if (q.still > 6 && !now.pointed && !m.intent) {
      if (q.beats % 3 === 0) startBlink(s, '慢眨')
      else if (q.beats % 5 === 0) q.echo = 0.4
    }
  }
  q.authored = shut
  if (shut) s.since = 0
  if (q.echo > 0 && (q.echo -= dt) <= 0 && q.still > 0) startBlink(s, '自然')
  if (s.kind || shut) return
  if ((now.turning || turns[d.id]) && now.leapt > 26 && s.since > 1.5) startBlink(s, '转头')
  else if (now.jump) {
    if (!natural && d.t > 22 && d.t < 23 && s.since > 0.4) startBlink(s, '落地')
  } else if (q.settle > 0) {
    if (q.settle < 0.7 && q.settle > 0.55 && s.since > 1.1) startBlink(s, '停步')
  } else if (!now.turning && q.leap < 0 && q.fix < 0) quietBlink(s, q, manner, natural && !m.intent, now)
}
function quietBlink(s, q, manner, drawn, now) {
  const [least, spread] = now.swim
    ? [2.1, 1.7]
    : now.held
      ? [2.2, 1.6]
      : now.walking
        ? [2.5 + q.effort, 1.9]
        : drawn
          ? [4.3, 1.4]
          : [2.6, 2]
  if (blinkDue(s, least * manner.pace, spread * manner.pace)) startBlink(s, manner.blink || '自然')
}
export function attend(m, d, k, p, out, dt) {
  const q = m.focus,
    can = m.auto && !!manners[m.name] && (active.has(d.id) || landGait(d.id)),
    natural = can && m.name === '自然'
  if (can) blinks(m, q, d, p['eyes.blink'], lookAround(q, m, d, k, p, dt), dt)
  else {
    q.fix = -1
    q.still = q.walked = q.settle = q.echo = 0
    q.authored = false
    q.focus = '原动作'
  }
  q.take = damp(q.take, +can, can ? 16 : 23, dt)
  q.mien = damp(q.mien, +natural, natural ? 16 : 23, dt)
  if (!m.auto || q.take < 0.002) return
  const put = (key, val) => {
    if (!Object.hasOwn(m.values, key)) out[key] = channel(key, out[key] + val)
  }
  put('gaze.x', q.x * q.take)
  put('gaze.y', q.y * q.take)
  if (q.mien < 0.002) return
  put('gaze.size', q.radius * q.mien)
  put('eyes.lid', q.lids * q.mien)
  put('mouth.open', q.pant * q.mien)
  if (natural && Math.abs(q.ear) > 0.001) {
    for (const side of [1, -1]) {
      const key = side > 0 ? 'earL.tilt' : 'earR.tilt'
      p[key] = channel(key, p[key] + side * q.ear * q.take)
    }
  }
}
