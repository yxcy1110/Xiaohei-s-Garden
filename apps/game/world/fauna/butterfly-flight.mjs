// Butterfly minds and flight. No DOM, no WebGL, no clocks of its own: every
// butterfly is a flat object of numbers, so {...state} is a complete save.
//
//  const states=hatch()
//  advance(states,weather,{x,y,z,speed},1/60)   // cat soles, units per second
//
// Height is never keyed. A downstroke pushes the body up, spread wings only
// slow the fall, and the pilot merely chooses when to beat and when to glide.
// The rise and dip of the path is therefore the wing beat you see.
import {
  height,
  water,
  start,
  clamp,
  mix,
  smooth,
  dist,
  radial,
  unit as K
} from '#game/world/terrain/terrain.mjs'
import { windAt, Weather } from '#game/world/systems/weather.mjs'
import { flowers, thickets } from './butterfly-perches.mjs'
const S = Math.sin,
  C = Math.cos,
  tau = Math.PI * 2
const wrap = a => Math.atan2(S(a), C(a))
export const breeds = ['鹅黄粉蝶', '奶油粉蝶', '蓝凤蝶']
// x, z, range, breed, wingspan. The kitten stands 2.56 tall.
export const homes = [
  [-13, 91, 3.58, 0, 0.469],
  [-35, 57, 4.2, 1, 0.391],
  [-68, 88, 3.35, 0, 0.497],
  [-63, 66, 3.84, 1, 0.423],
  [34, 35, 3.46, 2, 0.572],
  [60, 43, 3.92, 0, 0.427],
  [-26, 32, 3.71, 0, 0.406],
  [-80, 36, 3.74, 2, 0.526],
  [-76, 74, 3.54, 1, 0.398],
  [-15, 57, 3.62, 0, 0.451]
].map(([x, z, ...r]) => [x / K, z / K, ...r])
export const modes = { wander: 0, visit: 1, seek: 2, rest: 3, flee: 4 }
// Beats per second, cruising speed, how readily it glides.
const habits = [
  [5.1, 1.75, 0.86],
  [4.7, 1.6, 0.8],
  [3.7, 2.0, 0.97]
]
const G = 7.4,
  drag = 2.2
const near = homes.map((_, i) => flowers.filter(f => f[0] === i))
const shrubs = homes.map((_, i) => thickets.filter(f => f[0] === i))
const nowhere = { x: 0, y: -999, z: 9999, speed: 0 }

// Each butterfly spends its own dice; neighbours never shift its luck.
function roll(s) {
  return (s.seed = (Math.imul(1664525, s.seed) + 1013904223) >>> 0) / 4294967296
}
export const ground = (x, z) => Math.max(height(x, z), water)
function floor(s, x, z) {
  let y = ground(x, z)
  for (const [, a, b, r, h] of shrubs[s.home]) {
    if (h > 4) continue
    const d = dist(x - a, z - b)
    if (d < r + 0.7) y = Math.max(y, ground(a, b) + h * smooth(r + 0.7, r * 0.7, d))
  }
  return y
}
// Head of a real flower, swayed exactly as flora-kit.mjs bends its stem.
export function blossom(row, air, out = {}) {
  const [, x, z, rx, ry, rz, phase, flex, gx, gz, px, py, pz] = row,
    run = air.run
  // The iris and hydrangea data retain their stem anchor in art units.
  // A butterfly takes off before either paws or whiskers touch that stem.
  if (row.length > 13) {
    const [ax, ay, az, H] = row.slice(13)
    const a = 0.046 + 0.032 * S(run * 1.55 + ax * 0.21 + az * 0.17),
      b = 0.02 * S(run * 2.1 + ax * 0.33 - az * 0.27)
    const g = H * windAt(air, ax, az),
      m = g * (air.windX * a - air.windZ * b),
      n = g * (air.windZ * a + air.windX * b)
    const L = Math.max(H, 1.2),
      l = 1 / Math.sqrt(1 + (m * m + n * n) / (L * L * 0.8)),
      u = m * l,
      v = n * l
    const drop = Math.sqrt(Math.max(0.04, L * L - u * u - v * v)) - L - 0.24 * air.rain - 0.4 * air.snow
    const oy = (height(x, z) + ry) * K - ay
    out.x = x + rx + (u + (u / L) * oy) / K
    out.z = z + rz + (v + (v / L) * oy) / K
    out.y = height(x, z) + ry + (drop - (u * (x * K + rx * K - ax) + v * (z * K + rz * K - az)) / L) / K
    return out
  }
  const y = Math.max(ry, 0),
    g = windAt(air, (x + rx * 0.4) * K, (z + rz * 0.4) * K),
    k = flex * Math.pow(y, 1.4) * g
  const along = k * (0.2 + 0.05 * S(run * 3.1 + phase + y * 1.3)),
    across = k * 0.055 * S(run * 2.3 + phase * 1.7)
  let u = air.windX * along - air.windZ * across,
    w = air.windZ * along + air.windX * across
  const len = y * y,
    lim = len * 0.72,
    all = u * u + w * w
  if (all > lim) {
    const q = Math.sqrt(lim / all)
    u *= q
    w *= q
  }
  const X = rx + u,
    Z = rz + w,
    Y =
      height(x, z) +
      Math.sqrt(len - Math.min(lim, all)) +
      (X * gx + Z * gz) * mix(1, 0.3, smooth(0.2, 1.1, y))
  // The face of the blossom nods about the stem's end.
  const bob = g * 0.09 * S(run * 4.3 + phase * 2.1),
    sway = g * 0.06 * S(run * 3.7 + phase),
    sun = 1 - 0.5 * air.snow
  const hx = (u / Math.max(y, 0.1)) * 1.05 - 0.231 * sun + air.windX * bob - air.windZ * sway,
    hz = (w / Math.max(y, 0.1)) * 1.05 + 0.192 * sun + air.windZ * bob + air.windX * sway
  const a = dist(hx, hz) || 1e-6,
    ex = hz / a,
    ez = -hx / a,
    c = C(a),
    s = S(a),
    k0 = (ex * px + ez * pz) * (1 - c)
  out.x = x + X + px * c - ez * py * s + ex * k0
  out.y = Y + py * c + (ez * px - ex * pz) * s
  out.z = z + Z + pz * c + ex * py * s + ez * k0
  return out
}
const seat = { x: 0, y: 0, z: 0 }
const sole = s => 0.082 * s.size
// In bad weather it clings to the foot of the same plant, inside the grass.
function perch(s, air) {
  const row = near[s.home][s.perch]
  if (!row) return null
  if (!s.cover) {
    blossom(row, air, seat)
    seat.y += 0.004 + sole(s)
    return seat
  }
  const a = row[6] * 2.1 + s.home,
    x = row[1] + S(a) * 0.17,
    z = row[2] + C(a) * 0.17,
    sway = 0.018 * S(air.run * 2.6 + row[6]) * Math.min(1.6, air.wind)
  seat.x = x + air.windX * sway
  seat.z = z + air.windZ * sway
  seat.y = ground(x, z) + 0.215 + sole(s)
  return seat
}
// Neighbouring homes may share a flower, never at the same time.
const taken = (states, s, x, z) =>
  states.some(o => {
    const f = o !== s && near[o.home][o.perch]
    return f && f[1] === x && f[2] === z
  })
function choose(s, states, cat) {
  const list = near[s.home]
  let best = -1,
    score = -99
  for (let i = 0; i < list.length; i++) {
    const [, x, z] = list[i],
      d = dist(x - cat.x, z - cat.z)
    if (d < 3.1 || (i === s.last && list.length > 1) || taken(states, s, x, z)) continue
    const v = roll(s) * 3 - 0.22 * dist(x - s.x, z - s.z) - (d < 4.4 ? 1.2 : 0)
    if (v > score) {
      score = v
      best = i
    }
  }
  return best
}
function enter(s, mode, hold) {
  s.mode = mode
  s.clock = 0
  s.hold = hold
}
function stroll(s, cat) {
  const [x, z, range] = homes[s.home]
  let best = -99
  for (let i = 0; i < 3; i++) {
    const a = roll(s) * tau,
      r = Math.sqrt(roll(s)) * range * 0.92,
      u = x + S(a) * r,
      w = z + C(a) * r,
      h = 0.95 + 1.75 * roll(s) ** 1.3
    const turn = Math.abs(wrap(Math.atan2(u - s.x, w - s.z) - s.yaw)),
      d = dist(u - cat.x, w - cat.z)
    const v = -0.5 * turn - (d < 3 ? 3 - d : 0) * 1.6 - (dist(u - s.x, w - s.z) < 1.6 ? 1.4 : 0) + roll(s)
    if (v > best) {
      best = v
      s.gx = u
      s.gz = w
      s.gy = h
    }
  }
  enter(s, modes.wander, 2.6 + 2.2 * roll(s))
}
function seek(s, states, cat) {
  s.perch = choose(s, states, cat)
  if (s.perch < 0) {
    s.legs = 1
    stroll(s, cat)
  } else enter(s, modes.seek, 11)
}
function next(s, states, cat, far) {
  if (s.cover) {
    seek(s, states, cat)
    return
  }
  if (s.calm > 1.1 && s.shy <= 0 && far < 8.5 && far > 1.7 && roll(s) < 0.62) {
    s.arc = Math.atan2(s.x - cat.x, s.z - cat.z)
    s.swing = roll(s) * tau
    enter(s, modes.visit, 6.5 + 5 * roll(s))
    return
  }
  if (s.legs-- <= 0) seek(s, states, cat)
  else stroll(s, cat)
}
// Off and up, away from the paws but still over its own meadow.
function startle(s, cat) {
  const away = Math.atan2(s.x - cat.x, s.z - cat.z),
    [hx, hz, range] = homes[s.home]
  let best = -99
  for (let k = -3; k <= 3; k++) {
    const a = away + k * 0.4 + (roll(s) - 0.5) * 0.34,
      l = 4.1 + 1.7 * roll(s),
      x = s.x + S(a) * l,
      z = s.z + C(a) * l
    const v =
      -0.17 * Math.abs(k) -
      0.36 * Math.max(0, dist(x - hx, z - hz) - range) +
      0.3 * roll(s) -
      (ground(x, z) <= water && s.cover ? 1 : 0)
    if (v > best) {
      best = v
      s.gx = x
      s.gz = z
    }
  }
  s.gy = s.cover ? 0.75 : 2.1 + 1.3 * roll(s)
  if (s.mode === modes.rest) {
    // Legs and one deep stroke throw it clear of the flower.
    s.vy = 1.5
    s.vx = 1.1 * S(away)
    s.vz = 1.1 * C(away)
    s.beat = 0.15
    s.power = 0.8
    s.speed = 1.2
  }
  s.glide = 0
  s.burst = 9
  s.last = s.perch
  s.perch = -1
  s.legs = 1 + Math.floor(roll(s) * 2)
  s.shy = 9 + 9 * roll(s)
  enter(s, modes.flee, 1.05 + 0.8 * roll(s))
}
export function hatch(air = new Weather()) {
  const states = []
  homes.forEach(([x, z, range, breed, size], home) => {
    const s = {
      x,
      y: 0,
      z,
      visible: 1,
      home,
      breed,
      size,
      yaw: 0,
      pitch: 0.15,
      roll: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      spin: 0,
      speed: 1.2,
      beat: 0,
      power: 1,
      rest: 0,
      open: 0,
      fan: 0,
      mode: 0,
      clock: 0,
      hold: 0,
      gx: x,
      gy: 1.6,
      gz: z,
      arc: 0,
      swing: 0,
      perch: -1,
      last: -1,
      legs: 2,
      burst: 4,
      glide: 0,
      gain: 1,
      bias: 0,
      fear: 0,
      calm: 0,
      shy: 0,
      cover: 0,
      dry: 0,
      chill: 0,
      pose: 0,
      face: 0,
      ox: 0,
      oy: 0,
      oz: 0,
      age: 0,
      seed: (Math.imul(home + 3, 0x9e3779b1) ^ 0x51ed270b) >>> 0
    }
    for (let i = 0; i < 4; i++) roll(s)
    if (home === 0) {
      // The first morning: one yellow butterfly is already playing in front
      // of the kitten when the picture opens, now beside the face, now
      // crossing it: yellow reads best against black fur.
      const a = start.yaw - 0.12,
        r = 2.9
      s.x = start.x + S(a) * r
      s.z = start.z + C(a) * r
      s.y = ground(start.x, start.z) + 2.32
      s.yaw = a + 2.1
      s.arc = a
      s.swing = 0.4
      s.calm = 2
      s.vx = S(s.yaw)
      s.vz = C(s.yaw)
      enter(s, modes.visit, 11)
    } else {
      const list = near[home]
      if (list.length && home % 3 !== 2) {
        let i = Math.floor(roll(s) * list.length),
          go = list.length
        while (--go && taken(states, s, list[i][1], list[i][2])) i = (i + 1) % list.length
        s.perch = i
        const f = perch(s, air)
        s.x = f.x
        s.z = f.z
        s.y = f.y
        s.rest = 1
        s.power = 0
        s.speed = 0
        s.yaw = s.face = roll(s) * tau
        s.open = 0.3
        enter(s, modes.rest, 3 + 7 * roll(s))
      } else {
        s.gx = x + (roll(s) - 0.5) * range
        s.gz = z + (roll(s) - 0.5) * range
        s.y = ground(x, z) + 1.7
        s.yaw = roll(s) * tau
        enter(s, modes.wander, 3)
      }
    }
    states.push(s)
  })
  return states
}
function step(s, states, air, cat, leap, dt) {
  const [hx, hz, range] = homes[s.home],
    [beats, cruise, lazy] = habits[s.breed]
  const damp = k => 1 - Math.exp(-k * dt)
  const dx = s.x - cat.x,
    dz = s.z - cat.z,
    far = dist(dx, dz),
    rise = s.y - cat.y - 1.3,
    reach = Math.hypot(far, rise * 0.8)
  s.clock += dt
  // Weather. Snowfall or a hard rain sends everyone down into the grass.
  const storm = air.rain > 0.3 || air.snow > 0.1
  if (s.age === 0 && storm && near[s.home].length) {
    s.cover = 1
    if (s.perch < 0) s.perch = Math.floor(roll(s) * near[s.home].length)
    const p = perch(s, air)
    s.x = p.x
    s.y = p.y
    s.z = p.z
    s.rest = 1
    s.power = 0
    s.speed = 0
    s.open = 0
    enter(s, modes.rest, 3)
    if (air.snow > 0.1) {
      s.visible = 0
      s.chill = 9
    }
  }
  s.age += dt
  if (storm) {
    if (!s.cover) {
      if (s.mode === modes.rest) enter(s, modes.wander, 0)
      s.cover = 1
      s.perch = -1
      s.legs = 0
      s.glide = 0
      if (s.mode !== modes.flee) seek(s, states, cat)
    }
    s.dry = 2 + ((s.home * 1.7) % 4.3)
  } else if (s.cover && air.rain < 0.16 && air.snow < 0.05) {
    s.dry -= dt
    if (s.dry <= 0 && s.visible > 0.97 && s.mode === modes.rest) {
      // Climb out of the grass first; bask on a flower a little later.
      s.cover = 0
      s.last = -1
      s.perch = -1
      s.legs = 0
      s.vy = 1.1
      s.glide = 0
      s.burst = 7
      stroll(s, cat)
    } else if (s.dry <= 0 && s.mode !== modes.rest) s.cover = 0
  }
  s.chill = air.snow > 0.1 ? s.chill + dt : 0
  const gone = s.chill > 0 && ((s.mode === modes.rest && s.clock > 0.8) || s.chill > 4)
  s.visible = clamp(s.visible + dt * (gone ? -0.8 : air.snow < 0.06 ? 0.55 : 0), 0, 1)
  // Fear grows with the paws' speed and their nearness, and fades slowly.
  s.calm = cat.speed < 0.22 && leap < 0.1 ? Math.min(9, s.calm + dt) : 0
  s.shy = Math.max(0, s.shy - dt)
  const alert = 1.5 + 0.98 * Math.min(4.6, cat.speed) + 1.2 * leap
  const alarm = s.visible < 0.4 ? 0 : smooth(alert, alert * 0.5, reach)
  s.fear = Math.max(alarm, s.fear - dt * 0.55)
  if (alarm > 0.26 && (s.mode !== modes.flee || (s.clock > 0.7 && alarm > 0.6))) startle(s, cat)

  if (s.mode === modes.rest) {
    const p = perch(s, air)
    if (!p) {
      stroll(s, cat)
      return
    }
    // The offset from the flower settles like a spring; the sway itself is
    // followed exactly, so the feet do not skate.
    const w = 8.5,
      ox = s.ox,
      oy = s.oy,
      oz = s.oz
    s.vx += (-w * w * ox - 2 * w * s.vx) * dt
    s.vy += (-w * w * oy - 2 * w * s.vy) * dt
    s.vz += (-w * w * oz - 2 * w * s.vz) * dt
    s.ox += s.vx * dt
    s.oy += s.vy * dt
    s.oz += s.vz * dt
    const off = Math.hypot(s.ox, s.oy, s.oz)
    if (off < 0.0004 && s.clock > 1) {
      s.ox = s.oy = s.oz = s.vx = s.vy = s.vz = 0
    }
    s.x = p.x + s.ox
    s.y = p.y + s.oy
    s.z = p.z + s.oz
    s.beat = (s.beat + tau * beats * 1.1 * dt) % tau
    s.power = mix(s.power, off > 0.1 ? 0.7 : 0, damp(off > 0.1 ? 9 : 7))
    s.rest = mix(s.rest, off < 0.13 ? 1 : 0, damp(6.5))
    s.pose -= dt
    if (s.pose <= 0) {
      // Open to the sun, close again, sometimes shuffle round the flower.
      const calm = air.wind < 1.5 && !s.cover
      s.fan = !calm ? 0.02 + 0.04 * roll(s) : s.fan > 0.4 ? 0.03 + 0.12 * roll(s) : 0.55 + 0.42 * roll(s)
      s.pose = s.fan > 0.4 ? 0.8 + 1.9 * roll(s) : 0.7 + 1.5 * roll(s)
      if (roll(s) < 0.3) s.face += (roll(s) - 0.5) * 1.3
    }
    s.open = mix(s.open, s.fan, damp(s.cover ? 5 : 2.9))
    s.yaw += wrap(s.face - s.yaw) * damp(2.6)
    s.pitch = mix(s.pitch, s.cover ? 0.62 : 0.16, damp(5))
    s.roll = mix(s.roll, 0, damp(5))
    s.spin = 0
    s.speed = 0
    if (!s.cover && s.clock > s.hold && s.visible > 0.97) {
      s.last = s.perch
      s.perch = -1
      s.vy = 1.05
      s.vx = 0.4 * S(s.yaw)
      s.vz = 0.4 * C(s.yaw)
      s.speed = 0.7
      s.beat = 0.1
      s.power = 0.7
      s.glide = 0
      s.burst = 6
      s.legs = 1 + Math.floor(roll(s) * 3)
      stroll(s, cat)
    }
    return
  }
  // Where to
  const flee = s.mode === modes.flee,
    land = s.mode === modes.seek
  let gx = s.gx,
    gz = s.gz,
    gy = 0,
    pace = cruise,
    agile = 2.7
  const here = floor(s, s.x, s.z)
  const ahead = Math.max(
    here,
    floor(s, s.x + s.vx * 0.4, s.z + s.vz * 0.4),
    floor(s, s.x + s.vx * 0.9, s.z + s.vz * 0.9)
  )
  if (s.mode === modes.visit) {
    // A loose figure in front of a quiet kitten, about eye height.
    const t = s.clock,
      a = s.arc + 0.52 * S(t * 0.62 + s.swing) - 0.52 * S(s.swing),
      r = 2.8 + 0.5 * S(t * 1.04 + 1.1)
    gx = cat.x + S(a) * r
    gz = cat.z + C(a) * r
    gy = Math.max(ahead + 0.8, cat.y + 2.5 + 0.5 * S(t * 0.83 + 0.2))
    pace = clamp(0.75 + 0.62 * dist(gx - s.x, gz - s.z), 0.8, 1.6)
    agile = 3.4
    if (t > s.hold || cat.speed > 0.9 || far > 10) {
      s.shy = 11 + 14 * roll(s)
      s.legs = Math.floor(roll(s) * 2)
      next(s, states, cat, far)
      return
    }
  } else if (land) {
    const p = perch(s, air)
    if (!p || s.clock > s.hold || (dist(p.x - cat.x, p.z - cat.z) < 2.5 && s.visible > 0.4)) {
      s.perch = -1
      s.legs = 1
      stroll(s, cat)
      return
    }
    const d = dist(p.x - s.x, p.z - s.z)
    gx = p.x
    gz = p.z
    gy = Math.max(p.y + clamp(d * 0.42 - 0.1, 0.07, 1.1), d > 1.2 ? ahead + 0.5 : 0)
    pace = clamp(d * 1.35, 0.34, cruise * (s.cover ? 1.35 : 1))
    agile = mix(5.4, 2.9, smooth(0.5, 2.5, d))
    if (d < 0.34 && Math.abs(s.y - p.y) < 0.34) {
      s.ox = s.x - p.x
      s.oy = s.y - p.y
      s.oz = s.z - p.z
      s.face = s.yaw
      s.pose = 0.9 + roll(s)
      s.fan = 0.05
      s.open = 0.25
      enter(s, modes.rest, (4.5 + 7.5 * roll(s)) * (1 + 0.5 * smooth(1.1, 2, air.wind)))
      return
    }
  } else if (flee) {
    gy = ahead + s.gy
    pace = mix(3.6, 5.5, s.fear)
    agile = 6.5
    if (s.clock > s.hold && alarm < 0.12) {
      s.gy = 1.4
      if (s.cover) seek(s, states, cat)
      else stroll(s, cat)
      return
    }
  } else {
    gy = ahead + s.gy
    if (dist(gx - s.x, gz - s.z) < 0.8 || s.clock > s.hold) {
      next(s, states, cat, far)
      return
    }
  }
  // Trunks stand taller than any cruise: steer round them.
  let ux = gx - s.x,
    uz = gz - s.z
  const ul = dist(ux, uz) || 1
  ux /= ul
  uz /= ul
  for (const [, a, b, r, h] of shrubs[s.home])
    if (h > 4) {
      const x = s.x - a,
        z = s.z - b,
        d = dist(x, z) || 1,
        k = land ? 1.6 * smooth(r + 0.64, r + 0.14, d) : 2.4 * smooth(r + 2.8, r + 0.86, d)
      ux += (x / d) * k
      uz += (z / d) * k
    }
  // A quiet cat is a landmark to fly around, not through.
  if (!flee && far < 3.4) {
    const k = 1.5 * smooth(2.5, 1.7, far) * smooth(4.4, 3.2, s.y - cat.y)
    ux += (dx / (far || 1)) * k
    uz += (dz / (far || 1)) * k
  }
  for (const o of states)
    if (o !== s) {
      const x = s.x - o.x,
        z = s.z - o.z,
        d = Math.hypot(x, s.y - o.y, z)
      if (d < 0.9 && d > 0.001) {
        const k = 1.1 * (1 - d / 0.9)
        ux += (x / d) * k
        uz += (z / d) * k
      }
    }
  const rim = smooth(0.788, 0.911, radial(s.x, s.z))
  const strays = smooth(range + 1.5, range + 4, dist(s.x - hx, s.z - hz)) + rim * (land ? 0.014 : 3.1)
  ux += ((hx - s.x) / range) * strays
  uz += ((hz - s.z) / range) * strays

  const turn = wrap(Math.atan2(ux, uz) - s.yaw)
  const rate = clamp(turn * 2.5, -agile, agile) + s.bias * (flee ? 2.5 : land ? 0.35 : 1)
  s.spin = mix(s.spin, rate, damp(flee ? 12 : 6.5))
  s.yaw = wrap(s.yaw + s.spin * dt)
  s.speed = mix(s.speed, pace * (1 + 0.1 * (1 - s.power)), damp(flee ? 6 : 2.4))
  // Climb or sink. `err` is how far the body hangs below its wish.
  const top = here + 4.5,
    err = Math.min(gy, top) - s.y - s.vy * 0.24
  const thrust = clamp(1 + err * 1.15, 0.32, flee ? 2.3 : 1.95) * s.gain
  if (s.glide > 0) {
    s.glide -= dt
    if (s.glide <= 0 || err > 0.3 || flee) {
      s.glide = 0
      s.burst = 2 + Math.floor(roll(s) * 4)
      if (s.power < 0.12) s.beat = 5.9
    }
  }
  const freq = beats * (0.92 + 0.14 * Math.min(2, thrust)) * (flee ? 1.42 : 1) * (land ? 1.12 : 1)
  const before = s.beat
  s.beat = (s.beat + tau * freq * dt) % tau
  if (s.beat < before) {
    // Every beat is a little different; that is what makes the path flutter.
    s.gain = 0.9 + 0.2 * roll(s)
    s.bias = (roll(s) - 0.5) * 2.3
    if (--s.burst <= 0 && s.glide <= 0) {
      if (!flee && !land && err < 0.16 && roll(s) < lazy) s.glide = 0.42 + 0.78 * roll(s)
      else s.burst = 1 + Math.floor(roll(s) * 3)
    }
  }
  s.power = mix(s.power, s.glide > 0 ? 0 : clamp(0.62 + 0.34 * thrust, 0.6, 1), damp(s.glide > 0 ? 10 : 15))
  const push = 0.1 + 0.9 * Math.PI * Math.max(0, S(s.beat))
  const lift = mix(
    clamp(0.945 + err * 0.2, 0.86, 0.985),
    thrust * push,
    s.power / Math.max(0.001, clamp(0.62 + 0.34 * thrust, 0.6, 1))
  )
  s.vy += (G * (lift - 1) - drag * s.vy) * dt
  // The air itself moves, less so near the ground and among the stems.
  const drift =
    windAt(air, s.x * K, s.z * K) * 0.44 * (0.3 + 0.7 * smooth(0.3, 2.8, s.y - here)) * (land ? 0.45 : 1)
  const k = damp(flee ? 6.5 : 3.3)
  s.vx = mix(s.vx, S(s.yaw) * s.speed + air.windX * drift, k)
  s.vz = mix(s.vz, C(s.yaw) * s.speed + air.windZ * drift, k)
  // Bank back into the garden against a crosswind. Only absorb the
  // outward velocity, allowing travel along the curved bank.
  if (rim > 0) {
    const len = dist(s.x, s.z),
      nx = s.x / len,
      nz = s.z / len
    const outward = Math.max(0, s.vx * nx + s.vz * nz)
    const ease = rim * (1 - Math.exp(-17 * dt)) * (land ? 0.004 : 1)
    s.vx -= nx * ease * (outward + 1.69 * rim)
    s.vz -= nz * ease * (outward + 1.69 * rim)
  }
  // When a fleeing butterfly banks into a moving kitten, keep the
  // tangential part of its flight. Remove the approach along the body
  // normal as contact nears so it does not push back in each tick.
  const a = 1.36 + s.size * 0.5,
    b = 1.62 + s.size * 0.35
  if (reach < 2.8 && s.visible > 0.4) {
    const q = Math.hypot(far / a, rise / b)
    const nx = dx / (a * a),
      ny = Math.max(0, rise) / (b * b),
      nz = dz / (a * a)
    const inward = -(s.vx * nx + s.vy * ny + s.vz * nz)
    if (inward > 0 && q < 1.23) {
      const impulse = (inward * smooth(1.23, 1.025, q)) / Math.max(0.001, nx * nx + ny * ny + nz * nz)
      s.vx += nx * impulse
      s.vy += ny * impulse
      s.vz += nz * impulse
    }
  }
  s.x += s.vx * dt
  s.y += s.vy * dt
  s.z += s.vz * dt
  // Last resorts, normally never reached: turf below and the cat's body.
  const low = floor(s, s.x, s.z) + (land ? 0.12 : 0.24)
  if (s.y < low) {
    s.y += Math.min(6 * dt, (low - s.y) * damp(14))
    s.vy = Math.max(s.vy, 0.5)
    s.glide = 0
  }
  const px = s.x - cat.x,
    pz = s.z - cat.z,
    ph = dist(px, pz) || 0.001,
    q = Math.hypot(ph / a, (s.y - cat.y - 1.3) / b)
  if (q < 1 && s.visible > 0.4) {
    // Resolve residual overlap in scaled body space. At the crown the
    // normal points upwards. A sideways shove there would flip direction
    // as soon as the butterfly crossed the centre line.
    const cap = Math.min(7.8, 5.1 + cat.speed * 0.6) * dt
    const py = Math.max(0, s.y - cat.y - 1.3)
    const gain = Math.min(1 / Math.max(q, 0.001) - 1, cap / Math.max(0.001, Math.hypot(ph, py)))
    s.x += px * gain
    s.y += py * gain
    s.z += pz * gain
  }
  s.rest = mix(s.rest, 0, damp(9))
  s.pitch = mix(
    s.pitch,
    0.1 + 0.26 * smooth(1.3, 0.4, s.speed) + clamp(s.vy * 0.17, -0.26, 0.34) - (s.glide > 0 ? 0.07 : 0),
    damp(6)
  )
  s.roll = mix(s.roll, clamp(-s.spin * (0.14 + 0.12 * s.speed), -0.85, 0.85), damp(7))
}
export function advance(states, air, cat, dt = 1 / 60) {
  cat = cat || nowhere
  const leap = cat === nowhere ? 0 : smooth(0.25, 1.1, cat.y - ground(cat.x, cat.z))
  for (const s of states) step(s, states, air, cat, leap, dt)
  return states
}
