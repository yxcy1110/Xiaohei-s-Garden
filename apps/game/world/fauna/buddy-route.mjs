// Footprint, shore and bridge clearance, short hops, and reaction to
// an approaching cat. No animation state advances in these queries.
import { DT as dt, HZ } from '#core/time.mjs'
import {
  clamp,
  smooth,
  mix,
  height,
  water,
  dist,
  movable,
  bridgeX,
  bridgeZ,
  bridgeHalf,
  archFloor,
  archHalf
} from '#game/world/terrain/terrain.mjs'
import { nearby } from '#game/movement/obstacles.mjs'
import { portal, curb, railX, railZ } from '#game/movement/collision.mjs'
export const radius = 0.313,
  half = 0.278
const C = Math.cos,
  S = Math.sin
const delta = (a, b) => Math.atan2(S(b - a), C(b - a))
const support = (x, z, y) => Math.max(water - 0.147, height(x, z, y))
// Both corridors pass the bridge. Follow the same deck or channel as
// the kitten, without pulling a swimmer up through the stone arch.
function clear(k, x, z, level) {
  if (!movable(x, z)) return false
  const u = Math.abs(x - bridgeX),
    v = Math.abs(z - bridgeZ)
  if (u < bridgeHalf + 0.58) {
    if (level < archFloor && v < archHalf) {
      if (v > portal - 0.056) return false
    } else if ((u - railX) ** 2 + Math.max(0, v - railZ) ** 2 < (curb - 0.35) ** 2) return false
  }
  const solid = k.d.solid
  for (const [a, b, r] of nearby(solid, x, z))
    if ((x - a) ** 2 + (z - b) ** 2 < (r + radius * 0.87) ** 2) return false
  return true
}
// A fast hop can skip a slender post between height samples.
// Check the nearest point on the segment against every nearby disc.
// A half-segment + radius fits the padding of the obstacle index.
function passage(k, x, z, u, v) {
  const dx = u - x,
    dz = v - z,
    dd = dx * dx + dz * dz
  if (dd < 1e-12) return true
  const steps = Math.ceil(Math.sqrt(dd) / 2)
  for (let i = 0; i < steps; i++) {
    const f = (i + 0.5) / steps
    for (const [a, b, r] of nearby(k.d.solid, x + f * dx, z + f * dz)) {
      const px = a - x,
        pz = b - z
      const t = clamp((dx * px + dz * pz) / dd, 0, 1)
      if ((px - t * dx) ** 2 + (pz - t * dz) ** 2 < (r + radius * 0.87) ** 2) return false
    }
  }
  return true
}
function leadPoint(k, b, st) {
  const { x, z } = k.g.o,
    a = st.yaw
  const u = S(a),
    v = C(a),
    speed = st.speed
  const f = speed < 0.21 ? 0.35 : -0.57
  const flank = 2.1
  const ahead = speed > 0.67 ? Math.min(1, speed * 0.176) : 0
  return { x: x + u * (f + ahead) + v * flank * b.side, z: z + v * (f + ahead) - u * flank * b.side, y: st.y }
}
// Look far enough ahead for one jump. The cat may move a full body
// length while a hop is in progress, especially in a narrow passage.
function approach(b, k, st) {
  if (st.speed < 0.29) return false
  const x = b.x - k.g.o.x,
    z = b.z - k.g.o.z,
    u = S(st.yaw),
    v = C(st.yaw)
  const along = x * u + z * v
  if (along > -0.1 && along < 1.67 + st.speed * 0.302 && Math.abs(v * x - u * z) < 1.414) return true
  // A turn sweeps the nose round in place. Leave on the look, not on the
  // first stride, or the gallop has already opened up when we take off.
  return staying(x, z, forecast(b, k, st, 0.36)) > 0.12
}
// Carry the present turn and acceleration through the time of one hop.
// The eyes settle on a new heading well before the paws come round, and
// the friend reads that look. Bound the turn by what the legs can do.
// Returns the displacement during the hop, then the vector along which
// the run goes on while the companion lands, settles and crouches again.
// The look is low-passed and trails a steady turn by a fifteenth of a
// second. Taken as is, it overshoots the exit and shifts the whole track.
const turnRate = 3.5,
  lag = 1 / 15,
  settle = 0.4,
  nose = 0.58
function forecast(b, k, st, travel) {
  const speed = st.speed,
    { a, motor } = k.d
  const most = turnRate * travel,
    look = delta(st.yaw, a + motor.lead - motor.rate * lag),
    turn = clamp(look, -most, most),
    heading = st.yaw + turn
  // The path bends on the way, so its chord lags the final heading.
  const course = st.yaw + turn * (1 - (0.42 * Math.abs(turn)) / most)
  // Paws gather through a sharp turn and open into a run as it ends. The
  // slow steps before it say nothing about the speed that follows.
  const burst = Math.max(b.accel, 14 * smooth(0.3, 0.9, Math.abs(look)))
  const stride = clamp(speed + 0.5 * travel * b.accel, 0.51 * speed, 7.21) * travel,
    reach = clamp(speed + travel * burst, 0.51 * speed, 7.21) * settle + nose
  return {
    turn,
    heading,
    x: stride * S(course),
    z: stride * C(course),
    u: reach * S(heading),
    v: reach * C(heading)
  }
}
const beside = (x, z, u, v) => {
  const t = clamp((x * u + z * v) / (u * u + v * v + 1e-9), 0, 1)
  return dist(x - t * u, z - t * v)
}
// A patch can be clear at touchdown and still lie on the runner's track.
// Follow the second leg too and see how closely it goes by.
const landing = (x, z, run) => Math.max(0, 1.54 - beside(x - run.x, z - run.z, run.u, run.v))
// The same measure for not moving at all, over both legs.
const staying = (x, z, run) =>
  Math.max(landing(x, z, run), x * run.x + z * run.z > 0 ? 1.54 - beside(x, z, run.x, run.z) : 0)
const durationFor = (d, h) => clamp(0.159 + 0.069 * d + 0.09 * Math.max(0, h), 0.219, 0.403)
// A floating companion can hop straight onto a low shore that requires a
// detour by a walking cat. Check its own footprint and heights first.
function openPath(k, b, st, D) {
  const n = Math.ceil(D / 0.16)
  let prev = b.base
  for (let i = 1; i <= n; i++) {
    const t = i / n,
      u = mix(b.x, k.g.o.x, t),
      v = mix(b.z, k.g.o.z, t)
    if (!clear(k, u, v, st.y)) return false
    const y = support(u, v, st.y)
    if (Math.abs(y - prev) > 0.735) return false
    prev = y
  }
  return Math.abs(prev - st.y) < 0.5
}
// A fence may leave two friends close in the drawing but a long way
// apart on the ground. Reuse the cat's route to the gate in that case.
// Store the waypoints with the companion, including during playback.
function nextGate(b, k, st, D) {
  const nav = k.d.trail
  if (!nav?.find) return null
  const { x, z } = k.g.o
  if (D < 3.21 || (D >= 3.61 && openPath(k, b, st, D))) {
    b.detour = null
    return null
  }
  let via = b.detour
  if (via && (dist(via.x - x, via.z - z) > 3.2 || Math.abs(via.y - st.y) > 1 || b.lived > via.until))
    via = b.detour = null
  if (!via) {
    if (D < 3.61 || nav.line({ x: b.x, z: b.z, y: b.base }, { x, z, y: st.y }, -0.19)) return null
    const path = nav.find(b.x, b.z, x, z, b.base, st.y)
    via = b.detour = { x, z, y: st.y, path, until: b.lived + (path.length ? 3.4 : 0.53) }
  }
  const path = via.path
  while (path.length && dist(path[0].x - b.x, path[0].z - b.z) < 0.36) path.shift()
  return path.length > 1 ? path[0] : null
}
const reachDown = new Set(['喝水', '进食', '叼起', '放球', '闻闻'])
// Start making space at the beginning of the paw turn, not when
// the nose is already on its way to the water or a ball.
function lowerTarget(k, st) {
  const a = k.environment?.life?.q.task
  if (
    a?.stage === '对准' &&
    !a.relocating &&
    a.spot &&
    (a.id === '喝水' || a.id === '进食' || a.id === '衔回' || a.act === '吃' || a.act === '闻')
  ) {
    return a.spot.yaw ?? st.yaw
  }
  return reachDown.has(st.id) ? st.yaw : null
}
// Reserve the space swept by the chin, ears and hindquarters through
// settling, rolling over and stretching. A single disk at the hips
// misses the muzzle when the kitten lowers its head. Compare each
// landing with staying put, including when the ideal flank is fenced in.
function restingHop(b, k, st, lower) {
  const { x, z } = k.g.o
  const yaw = lower ?? st.yaw
  const sleep = b.night > 0 || st.id === '睡醒伸腰' || st.id === '睡醒'
  const flank = sleep ? 1.559 : 2.07
  const fore = sleep ? 0.136 : lower === null ? 0.24 : -0.32
  const extent = lower === null ? 0.63 : 1.234
  const turning = k.environment?.life?.q.task?.stage === '对准'
  const u = S(yaw),
    v = C(yaw)
  const margin = (px, pz) => {
    const dx = px - x,
      dz = pz - z
    const f = u * dx + v * dz,
      l = v * dx - u * dz
    return Math.min(
      turning ? dist(l, f) - 1.94 : Infinity,
      dist(l, f - clamp(f, 0.63, extent)) - 1.537,
      dist(l, f + 0.19) - 1.332,
      dist(l, f + (sleep ? 0.85 : 1.12)) - (sleep ? 0.896 : 0.83)
    )
  }
  const room = margin(b.x, b.z)
  const quality = (px, pz, h) => {
    const dx = px - x,
      dz = pz - z
    const f = u * dx + v * dz,
      l = v * dx - u * dz
    return (
      dist(Math.abs(l) - flank, f - fore) +
      Math.abs(h - st.y) * 0.63 +
      (l * b.side < -0.32 ? 0.26 : 0) +
      (h < water ? 1.24 : 0)
    )
  }
  const current = quality(b.x, b.z, b.base)
  if (room >= 0 && current < (sleep ? 0.48 : 1.14)) return
  let score = room < 0 ? Infinity : current - 0.27
  let result
  const aim = Math.atan2(b.x - x - extent * u, b.z - z - extent * v)
  // First try to tuck in by the shoulder. If the cheek is moving
  // toward us, include a short outward hop through a narrow opening.
  for (let i = -1; i < 48; i++) {
    const a = aim + (Math.PI * (i % 24)) / 12
    const r = i < 24 ? 1.16 : 0.59
    const px = i < 0 ? x + v * flank * b.side + u * fore : b.x + r * S(a)
    const pz = i < 0 ? z - u * flank * b.side + v * fore : b.z + r * C(a)
    const d = dist(px - b.x, pz - b.z)
    if (d > 1.62 || d < 0.235 || margin(px, pz) < 0.015) continue
    const h = support(px, pz, st.y)
    if (Math.abs(h - b.base) > 0.8) continue
    const cost = quality(px, pz, h) + 0.09 * d
    if (cost >= score || !passage(k, b.x, b.z, px, pz)) continue
    let safe = true
    for (let j = 1; j <= 7; j++) {
      const t = j / 7,
        qx = mix(b.x, px, t),
        qz = mix(b.z, pz, t)
      if (
        !clear(k, qx, qz, st.y) ||
        margin(qx, qz) < Math.min(0, room) * (1 - t) - 0.037 ||
        support(qx, qz, st.y) > mix(b.base, h, t) + 0.14 + t * (1 - t) * 1.24
      ) {
        safe = false
        break
      }
    }
    if (!safe) continue
    score = cost
    result = { x: px, y: h, z: pz }
    if (i < 0) break
  }
  return result
}
// On a bank the outer ear reaches downhill past the skull. Project
// the upper head using the same filtered plane as the paws,
// including the gradual return of weight when leaving the water.
function bankHead(k, st) {
  const { leanX: x = 0, leanZ: z = 0 } = k.g
  const grade = dist(x, z)
  if (grade < 0.16) return
  const h = (1.938 * smooth(0.16, 0.31, grade)) / Math.hypot(1, grade)
  return { x: 0.36 * S(st.yaw) - x * h, z: 0.36 * C(st.yaw) - z * h }
}
function groundHop(b, k, st, dismount) {
  const { x, z } = k.g.o,
    D = dist(x - b.x, z - b.z),
    speed = st.speed
  // A half turn swaps the near and far flank. Stay on the physically
  // nearer side until there is enough room to pass around the cat.
  const lateral = C(st.yaw) * (b.x - x) - S(st.yaw) * (b.z - z)
  if (!dismount && lateral * b.side < -0.64) b.side = -b.side
  if (!dismount && speed < 0.35 && D <= 3.43) {
    const lower = lowerTarget(k, st)
    if (lower === null && Math.abs(b.yawRate) > 0.36 && D > 1.74) return
    return restingHop(b, k, st, lower)
  }
  const head = !dismount && bankHead(k, st)
  // How closely the runner passes if we simply stay here. In its path,
  // leave on the side of the coming heading. Rounding the nose to regain
  // the old flank would cross the whole track.
  const next = forecast(b, k, st, 0.36)
  const stay = dismount ? 0 : staying(b.x - x, b.z - z, next)
  const flank = C(next.heading) * (b.x - x - next.x) - S(next.heading) * (b.z - z - next.z)
  if (stay > 0 && flank * b.side < -0.12) b.side = -b.side
  const dest = leadPoint(k, b, st)
  // In tight passages the best move can be no move. A hop into the
  // runner's lane to get past a chair would trap us between the two.
  const canWait = !dismount && speed > 0.35 && D < 2.94 && Math.abs(lateral) > 1.52
  const { trail } = b
  // The latest reachable crumb takes priority over a straight shortcut
  // across the well, the courtyard wall or the side of a stair.
  const gate = !dismount && nextGate(b, k, st, D)
  const direct = gate || (D < 5.3 ? dest : { x, z, y: st.y })
  const beta = Math.atan2(direct.x - b.x, direct.z - b.z)
  const choices = [direct]
  if (D > 2.31)
    for (let j = trail.length - 1; j >= 0; j--) {
      const q = trail[j]
      if (dist(b.x - q.x, b.z - q.z) < 4.23 && (dist(x - q.x, z - q.z) > 1.4 || speed > 1.95)) choices.push(q)
    }
  const side = b.side
  for (let j = 1; j <= 13; j++) {
    const a = beta + (j % 2 ? side : -side) * Math.ceil(j * 0.5) * 0.398,
      d = dismount ? 2.38 : 1.56
    choices.push({ x: b.x + d * S(a), z: b.z + d * C(a), y: st.y })
  }
  // Under pressure a wall can block the usual stride. Fan out from the
  // coming heading, close enough to find the gap along a wall or a deck.
  // A side step may fit in front, a long bound outruns the first strides.
  if (stay > 0)
    for (const d of [0.86, 1.56, 2.35, 2.9])
      for (let j = 0; j < 24; j++) {
        const a = next.heading + (j * Math.PI) / 12
        choices.push({ x: b.x + d * S(a), z: b.z + d * C(a), y: st.y })
      }
  const max = dismount
    ? 2.86
    : Math.max(clamp(0.95 + speed * 0.275 + 0.365 * Math.max(0, D - 2.4), 1.04, 3.98), stay > 0.3 ? 2.9 : 0)
  let best = null,
    score = Infinity,
    danger = 0
  for (let j = 0; j < choices.length; j++) {
    const q = choices[j],
      d = dist(q.x - b.x, q.z - b.z)
    if (d < (dismount ? 1.31 : gate ? 0.32 : 0.53)) continue
    const t = Math.min(max / d, 1),
      u = mix(b.x, q.x, t),
      v = mix(b.z, q.z, t)
    if (dist(u - x, v - z) < 1.43) continue
    const h = support(u, v, q.y)
    if (!dismount && Math.abs(h - b.base) > 1.48) continue
    const travel = durationFor(d * t, h - b.base) + 0.083
    if (canWait) {
      const side = C(st.yaw) * (u - x) - S(st.yaw) * (v - z)
      const forward = S(st.yaw) * (u - x) + C(st.yaw) * (v - z)
      if (Math.abs(side) < 1.54 && forward > -0.55 && forward < 1.71 + travel * speed) continue
    }
    const run = forecast(b, k, st, travel),
      { x: sx, z: sz } = run
    let safe = true,
      cross = Infinity
    for (let i = 1; i <= 7; i++) {
      const f = i / 7,
        px = mix(b.x, u, f) - x,
        pz = mix(b.z, v, f) - z
      if (i < 7 && !dismount && D > 1.44 && dist(px, pz) < 1.31) {
        safe = false
        break
      }
      // The nose leads the hips by a head's length, as in the air below.
      const a = st.yaw + f * run.turn,
        gx = px - f * sx,
        gz = pz - f * sz
      cross = Math.min(cross, dist(gx, gz), dist(gx - nose * S(a), gz - nose * C(a)))
      if (head) cross = Math.min(cross, dist(gx - head.x, gz - head.z))
    }
    if (!safe) continue
    const risk = dismount ? 0 : Math.max(0, 1.54 - cross)
    const lane = dismount ? 0 : landing(u - x, v - z, run)
    const price =
      (8 + 10 * risk) * risk +
      5 * lane +
      dist(u - (gate || dest).x, v - (gate || dest).z) +
      Math.abs(h - q.y) * 0.47 +
      (j ? 0.15 : 0) +
      0.17 * Math.abs(delta(b.yaw, Math.atan2(u - b.x, v - b.z)))
    // The distances are cheap. Probe the ground only for a better hop.
    if (price >= score || !clear(k, u, v, q.y)) continue
    for (let i = 1; i < 7 && safe; i++) {
      const f = i / 7,
        px = mix(b.x, u, f),
        pz = mix(b.z, v, f)
      safe = clear(k, px, pz, q.y) && support(px, pz, q.y) <= mix(b.base, h, f) + 0.187 + f * (1 - f) * 2.35
    }
    if (!safe || !passage(k, b.x, b.z, u, v)) continue
    // Keep an open corridor to the kitten's predicted side of a
    // fence. Otherwise two close points can be a whole gate apart.
    let divided = false
    if (!dismount && !gate && speed > 0.35 && D < 4.2) {
      const n = Math.min(17, Math.ceil(dist(u - x - sx, v - z - sz) / 0.28))
      for (let j = 1; j < n; j++) {
        const a = j / n
        if (!clear(k, mix(u, x + sx, a), mix(v, z + sz, a), st.y)) {
          divided = true
          break
        }
      }
    }
    // While the cat is still coming round, its exit is open. Keep out of
    // the strip along a rail or wall, where the cheek and the hanging ear
    // sweep by and there is no step left to take on the far side.
    const away = 0.7 / (dist(u - x - sx, v - z - sz) + 1e-9)
    const pocket =
      !dismount &&
      Math.abs(next.turn) > 0.6 &&
      !clear(k, u + (u - x - sx) * away, v + (v - z - sz) * away, q.y)
    const cost = price + (divided ? 3.17 : 0) + (pocket ? 2.5 : 0)
    if (cost < score) {
      best = { x: u, z: v, y: h }
      score = cost
      danger = risk
    }
    if (j === 0 && !divided && !pocket && risk + lane < 0.01) break
  }
  // Beside the track, let the runner brush past if every way out goes
  // closer to it. In the way there is no such choice, always leave.
  if (stay > 0 && stay < 0.38 && danger > stay + 0.15) return null
  return best
}
// Redirect a following hop after a sudden change in the runner's
// velocity. Keep the landing time and arc, shift the remaining path
// sideways, and test the new support before accepting the correction.
function dodge(b, k, st, q, f) {
  const { x, z } = k.g.o
  const dx = b.x - x,
    dz = b.z - z
  const gap = dist(dx, dz)
  if (gap >= 2.93 || gap < 0.03 || k.s.active) return
  const vx = b.x - b.last.x - b.velocity.dx,
    vz = b.z - b.last.z - b.velocity.dz
  // Test the moving head as well as the hips. In a head-on run the
  // muzzle can be well into the hop while the two origins are still
  // past each other. Use relative velocity over the rest of this arc.
  const horizon = Math.min(20, q.duration * (1 - f) * HZ + 5)
  const speed2 = vx * vx + vz * vz + 0.000002
  const u = S(st.yaw),
    v = C(st.yaw)
  let risk = 0,
    t = 0,
    near = 0,
    ox = 0,
    oz = 0
  const predict = (offset, r, head) => {
    const x = dx - (head ? head.x : u * offset),
      z = dz - (head ? head.z : v * offset)
    const time = clamp(-(vx * x + vz * z) / speed2, 0, horizon)
    const ax = x + vx * time,
      az = z + vz * time
    const distance = dist(ax, az)
    const overlap = r - distance
    if (overlap <= risk || (!time && overlap < 0.075)) return
    risk = overlap
    t = time
    near = distance
    ox = ax
    oz = az
  }
  predict(0, 1.498)
  predict(reachDown.has(st.id) ? 1.15 : 0.58, 1.532)
  predict(-1.15, 0.906)
  const head = bankHead(k, st)
  if (head) predict(0, 1.54, head)
  if (k.environment?.life?.q.task?.stage === '对准') predict(0, 1.91)
  if (!risk) return
  const n = near > 0.24 ? Math.atan2(ox, oz) : Math.atan2(dx, dz) + b.side * 0.76
  const step = Math.min(head ? 0.034 : 0.07, risk / Math.max(t, 3))
  for (const side of [0, 0.52, -0.52, 1, -1]) {
    const a = n + side * b.side
    const ux = step * S(a),
      uz = step * C(a)
    const tx = q.to.x + ux,
      tz = q.to.z + uz
    if (!clear(k, b.x + ux, b.z + uz, st.y) || !clear(k, tx, tz, st.y)) continue
    if (!passage(k, b.x + ux, b.z + uz, tx, tz)) continue
    const floor = support(tx, tz, st.y)
    if (Math.abs(floor - q.to.y) > 0.093) continue
    q.from.x += ux
    q.from.z += uz
    q.to.x = tx
    q.to.z = tz
    q.to.y = floor
    b.x += ux
    b.z += uz
    break
  }
}

export function needsRoom(k, st, activity) {
  return (
    (reachDown.has(st.id) && st.t <= 0.201) ||
    (activity?.stage === '对准' && activity.time <= dt && lowerTarget(k, st) !== null)
  )
}
export function inviteTarget(b, k, reach) {
  const d = k.d
  const at = f => {
    const x = d.x + f * S(d.a) - 0.34 * C(d.a),
      z = d.z + f * C(d.a) + 0.34 * S(d.a)
    return { x, z, y: support(x, z, d.basis) }
  }
  const nominal = at(1.112)
  const f = reach(k, nominal)
  const { x, y, z } = f === 1.112 ? nominal : at(f)
  if (y < water || Math.abs(y - d.basis) > 0.26 || !passage(k, b.x, b.z, x, z)) return null
  for (let i = 1; i <= 8; i++) {
    const u = mix(b.x, x, i / 8),
      v = mix(b.z, z, i / 8)
    if (!clear(k, u, v, d.basis) || dist(d.x - u, d.z - v) < 1.02) return null
  }
  // A legal landing can be a dead end between furniture. Check the
  // outgoing arc as well, before the cat commits to this invitation.
  const guest = { x, z, base: y, side: -b.side, night: 0 }
  const st = { id: '拨球', yaw: d.a, y: d.basis }
  if (!restingHop(guest, k, st, null)) return null
  return { x, y, z }
}
export { delta, support, clear, approach, durationFor, groundHop, dodge }
