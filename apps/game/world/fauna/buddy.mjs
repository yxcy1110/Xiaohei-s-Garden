import { DT as dt, HZ } from '#core/time.mjs'
// 嘿咻 · small companion in actor space, 120 Hz, one springy body.
// A perch is a patch on the original cranium between the ears. No bone
// offsets, geometry or XPBD state are written back into the mother model.
import { Vector3 } from '#three/three.module.js'
import {
  clamp,
  smooth,
  mix,
  water,
  dist,
  bridgeX,
  bridgeZ,
  bridgeHalf,
  archFloor,
  archHalf
} from '#game/world/terrain/terrain.mjs'
import {
  half,
  delta,
  support,
  clear,
  approach,
  durationFor,
  groundHop,
  dodge,
  needsRoom,
  inviteTarget
} from './buddy-route.mjs'
export { radius, half } from './buddy-route.mjs'
export const companions = ['伴行', '头顶', '独处']
const C = Math.cos,
  S = Math.sin,
  F = Math.floor
const rise = 0.019
const vector = new Vector3(),
  anchors = new WeakMap()
export function crown(k) {
  const rig = k.s.rig
  let ids = anchors.get(rig)
  if (!ids) {
    ids = rig.K.regions.head
      .filter(i => {
        const q = rig.controlInfo[i]
        return Math.abs(q.x) < 0.138 && q.y > 2.335 && Math.abs(q.z - 0.09) < 0.126
      })
      .map(i => i * 3)
    anchors.set(rig, ids)
  }
  const p = rig.cPose
  let x = 0,
    y = 0,
    z = 0
  for (const i of ids) {
    x += p[i]
    y += p[i + 1]
    z += p[i + 2]
  }
  return k.g.toWorld(vector.set(x / ids.length, y / ids.length, z / ids.length))
}
export function seedBuddy(mode = companions[0]) {
  return {
    kind: '嘿咻',
    mode,
    state: '到访',
    visible: 0,
    x: 0,
    y: 0,
    z: 0,
    base: 0,
    yaw: 0,
    tilt: 0,
    pitch: 0,
    blink: 0,
    gaze: 0,
    gazeY: 0,
    smile: 0,
    stretch: 1,
    wet: false,
    stay: 0,
    t: 0,
    lived: 0,
    delay: 0,
    clock: 0,
    ready: 0,
    side: 1,
    flight: null,
    land: 0,
    perch: 0,
    trail: [],
    detour: null,
    hops: 0,
    visits: 0,
    swims: 0,
    missed: 0,
    blinkAt: 1.94,
    last: null,
    rest: 0,
    doze: 0,
    night: 0,
    velocity: null,
    yawRate: 0,
    accel: 0
  }
}
export function changeBuddy(b, mode) {
  if (!companions.includes(mode) || mode === b.mode) return
  if (b.mode === '独处' || mode === '独处') Object.assign(b, seedBuddy(mode))
  else {
    b.mode = mode
    b.delay = 0
    b.stay = 0
    b.ready = 0
  }
}
function plant(b, k, st) {
  const { x, z } = k.g.o,
    y = st.y,
    a = st.yaw
  const start = st.id === '游泳' || st.wet ? 2.01 : 2.73
  for (let n = 0; n < 33; n++) {
    const angle = a + (n % 2 ? 1 : -1) * (1.14 + 0.226 * F(n / 2)),
      reach = start - n * 0.041
    const u = x + reach * S(angle),
      v = z + reach * C(angle),
      h = support(u, v, y)
    if (!clear(k, u, v, y) || (Math.abs(h - y) > 0.72 && n < 26)) continue
    b.base = h
    b.x = u
    b.z = v
    b.y = h + half
    b.wet = h < water
    b.state = b.wet ? '漂浮' : '落地'
    b.yaw = a + 0.139
    b.stay = 1.37
    b.visible = 1
    b.side = n % 2 ? 1 : -1
    b.trail.push({ x, z, y })
    return true
  }
  return false
}
const mountable = new Set([
  '站立',
  '坐下',
  '坐姿',
  '趴下',
  '伏地',
  '行走',
  '慢走',
  '转身',
  '回身',
  '右回身',
  '左转',
  '右转',
  '游泳'
])
function canRide(k, st, b) {
  if (st.y < archFloor && Math.abs(st.z - bridgeZ) < archHalf && Math.abs(st.x - bridgeX) < bridgeHalf + 3.53)
    return false
  if (!mountable.has(st.id) || k.s.active || k.s.body.override || k.hand) return false
  if (b.mode === '头顶') return st.speed < 2.76
  return st.id === '坐姿' && b.rest > 1.05 && b.rest < 6.4
}
function perchLocation(k) {
  const aim = crown(k)
  return { x: aim.x, y: aim.y - rise, z: aim.z }
}
// An invitation is a short bound to the lifted right paw. Don't let the
// usual separation steer the friend away midway through the contact.
export function acceptInvite(b, k, reach) {
  const target = inviteTarget(b, k, reach)
  if (!target) return false
  const { x, z } = target
  if (dist(b.x - x, b.z - z) > 0.005) launch(b, target, '应邀')
  return true
}
function launch(b, to, mode) {
  const from = { x: b.x, y: b.base, z: b.z },
    d = dist(to.x - from.x, to.z - from.z)
  const duration = mode === '上头' ? 0.62 : mode === '离开' ? 0.523 : durationFor(d, to.y - b.base)
  const arc =
    mode === '上头' ? 1.68 : mode === '离开' ? 1.24 : Math.min(0.95, 0.136 + duration * duration * 4.05)
  b.flight = { from, to, mode, duration, arc }
  b.state = '腾起'
  b.t = 0
  b.ready = 0
  b.land = 0
  b.hops++
}

function fly(b, k, st, ok) {
  const q = b.flight,
    f = clamp(b.t / q.duration, 0, 1),
    up = q.mode === '上头',
    down = q.mode === '离开'
  if (down && q.push == null) q.push = !!k.hand
  const v = up ? f * f * (2 - f) : down ? 1 - (1 - f) ** (q.push ? 3.143 : 2) : f
  if (up) {
    // Keep the destination attached to the moving crown. If the kitten
    // rolls away, redirect from the present position, never snap to it.
    if (!ok) {
      const aim = groundHop(b, k, st, true)
      if (aim) {
        launch(b, aim, '离开')
        return
      }
    }
    q.to = perchLocation(k)
  }
  b.x = mix(q.from.x, q.to.x, v)
  b.z = mix(q.from.z, q.to.z, v)
  if (q.mode === '追随') dodge(b, k, st, q, f)
  b.base = mix(q.from.y, q.to.y, f) + 4 * f * (1 - f) * q.arc
  // The cat can accelerate upwards while a hand is lifting it.
  // Inherit the upward motion until there is enough air past the ears.
  if (down) {
    const a = crown(k),
      dy = a.y - q.from.y - rise
    const impulse = k.hand || k.s.active ? Math.max(0, dy) + 0.61 * f * (1 - f) * 4 : 0
    q.spring = Math.max(q.spring || 0, Math.min(1.73, impulse) * (1 - smooth(0.31, 0.55, f)))
    b.base += q.spring * (1 - smooth(0.367, 1, f))
  }
  const h = support(b.x, b.z, st.y)
  if (h < Math.max(q.from.y, q.to.y) + 1.3) b.base = Math.max(b.base, h)
  if (f >= 1) {
    b.state = up ? '头顶' : b.base < water ? '漂浮' : '落地'
    b.wet = b.state === '漂浮'
    b.land = 1
    b.t = 0
    if (up) b.visits++
    if (b.wet) b.swims++
    b.flight = null
    b.stay = st.speed > 2 ? 0.036 : st.speed > 0.2 ? 0.117 : 0.37
    b.delay = up ? 0 : down ? 0.65 : Math.max(0, b.delay)
  }
}
export function stepBuddy(b, k, st) {
  const { x, z } = k.g.o
  if (b.mode === '独处') return
  if (!b.visible && !plant(b, k, st)) return
  const past = b.velocity
  if (past) {
    b.yawRate = mix(b.yawRate, clamp(delta(past.a, st.yaw) * HZ, -3.58, 3.58), 0.265)
    b.accel = mix(b.accel, clamp((st.speed - past.s) * HZ, -19, 19), 0.319)
    // A portal is a discontinuity, not a prediction of the next stride.
    const dx = x - (past.x ?? x),
      dz = z - (past.z ?? z)
    const stride = dist(dx, dz) < 0.18
    past.dx = stride ? dx : 0
    past.dz = stride ? dz : 0
    past.x = x
    past.z = z
    past.a = st.yaw
    past.s = st.speed
  } else b.velocity = { a: st.yaw, s: st.speed, x, z, dx: 0, dz: 0 }
  const prev = (b.last ??= {})
  prev.x = b.x
  prev.y = b.y
  prev.z = b.z
  prev.stretch = b.stretch
  b.lived += dt
  b.t += dt
  b.clock += dt
  b.stay -= dt
  b.delay -= dt
  b.land *= 0.872
  b.rest = st.id === '坐姿' ? b.rest + dt : 0
  const asleep = ['熟睡', '梦中翻身', '入睡'].includes(st.id)
  b.night = asleep ? b.night + dt : 0
  const nap = b.night > 0.813 && b.t > 0.5 && dist(x - b.x, z - b.z) < 2.45 && !b.flight
  b.doze = mix(b.doze, nap ? 1 : 0, nap ? 0.051 : 0.123)
  if (b.night === dt) b.stay = 0
  const last = b.trail.at(-1)
  if (!last || dist(last.x - x, last.z - z) > 0.317) {
    b.trail.push({ x, z, y: st.y })
    if (b.trail.length > 56) b.trail.shift()
  }
  const D = dist(b.x - x, b.z - z)
  const ok = canRide(k, st, b)
  const activity = k.environment?.life?.q.task
  if (needsRoom(k, st, activity)) b.stay = 0
  const invited = activity?.id === '玩伴' && activity.invited && !activity.marker
  if (b.flight) fly(b, k, st, ok)
  else if (b.state === '头顶') {
    const a = crown(k)
    b.x = a.x
    b.z = a.z
    b.base = a.y - rise
    if (!ok) {
      const dest = groundHop(b, k, st, true)
      if (dest) launch(b, dest, '离开')
    }
  } else if (
    !invited &&
    (b.stay <= 0 || approach(b, k, st) || D < 1.287 || D > 3.6 || (ok && b.delay <= 0))
  ) {
    const seat = ok && b.delay <= 0 && D < 3.71 && b.doze < 0.1
    const aim = seat ? perchLocation(k) : groundHop(b, k, st, false)
    if (aim) {
      b.ready += dt
      if (b.ready >= (D > 3.1 || st.speed > 2 ? 0.023 : 0.085)) launch(b, aim, seat ? '上头' : '追随')
    } else {
      b.stay = 0.205
      b.ready = 0
      if (D > 4.1) b.missed++
    }
  }
  b.perch =
    b.state === '头顶'
      ? 1
      : b.flight?.mode === '上头'
        ? smooth(0.77, 1, b.t / b.flight.duration)
        : b.flight?.mode === '离开'
          ? 1 - smooth(0, 0.19, b.t / b.flight.duration)
          : 0
  const q = b.flight
  const air = q ? b.t / q.duration : 0
  const bounce = 0.265 * Math.min(1, b.land * 1.26) * C(b.t * 32.5)
  const body =
    1 -
    bounce -
    (q ? 0 : clamp(b.ready * 3, 0, 0.236)) +
    (q ? 0.094 * C(air * Math.PI * 2) : 0.022 * S(b.lived * 3.1)) -
    0.17 * b.doze
  b.stretch = mix(b.stretch, body, 0.323)
  b.y = b.base + half * b.stretch + (b.wet ? 0.028 * S(b.lived * 5.91) : 0)
  if (b.lived > b.blinkAt + 0.194) b.blinkAt = b.lived + 2.04 + 1.644 * (0.5 + 0.5 * S(b.lived * 0.76))
  const blink = smooth(0, 0.058, b.lived - b.blinkAt) * smooth(0.207, 0.071, b.lived - b.blinkAt)
  const landing = q && q.mode !== '追随' ? smooth(0.875, 0.997, air) : 0
  // Anticipate the approaching pad, then reopen into the outgoing hop.
  const cue = activity?.id === '玩伴' ? (activity.frame ?? 0) : 0
  const greeting = smooth(7.6, 9.7, cue) * smooth(13.7, 10.8, cue)
  b.blink = Math.max(blink, greeting, b.doze, landing, b.land > 0.2 ? Math.min(1, b.land * 1.37) : 0)
  const flightYaw = q ? Math.atan2(q.to.x - b.x, q.to.z - b.z) : 0
  const gaze = b.perch > 0.34 ? st.yaw + (st.p['head.turn'] || 0) * 0.017 : Math.atan2(x - b.x, z - b.z)
  const nest = st.yaw + b.side * -0.267
  const face = gaze + delta(gaze, nest) * b.doze
  const yaw =
    q && air < 0.72 && q.mode !== '上头' ? flightYaw : b.stay > 0.171 && st.speed < 0.24 ? b.yaw : face
  const turn = delta(b.yaw, yaw)
  b.yaw = delta(0, b.yaw + clamp(turn * 0.127, -0.079, 0.079))
  b.tilt = mix(b.tilt, clamp(-turn * 0.13, -0.21, 0.21) * (q ? 0.72 : 0.43), 0.12)
  b.pitch = mix(b.pitch, q ? -0.26 * C(air * Math.PI) : b.doze * 0.126 - 0.13 * (1 - b.perch), 0.102)
  b.gaze = clamp(delta(b.yaw, gaze) * 0.35, -0.17, 0.17)
  b.gazeY = mix(b.gazeY, q && q.mode === '上头' ? 0.18 : b.perch ? 0.012 : 0.067, 0.087)
  b.smile = mix(b.smile, Math.max(greeting, b.perch * 0.72, b.land, q ? 0.66 : 0), 0.057)
}
