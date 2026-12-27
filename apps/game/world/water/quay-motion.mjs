// How the moored boat rides and how the two koi swim. No DOM, no WebGL and
// no clock of its own, so it runs, records and restores headlessly.
//
//  boatPose(air)                      pure: weather state -> pose of the boat
//  const koi=koiSpawn()               two flat objects of plain numbers
//  koiSwim(koi,air,{x,y,z,speed},1/60)    one fixed step; the cat as in tick()
//  koiWake(koi[0])                    pure: where and how hard the tail stirs
//  koiStir(koi,impulse)               feeds impulse(x,z,r,amount,foam)
//  koiDrift(t)                        pure stand-in when nobody drives them
//
// structuredClone(koi) is a complete save. The same steps with the same cat
// give the same fish; drawing more or fewer frames changes nothing.
const S = Math.sin,
  C = Math.cos,
  tau = Math.PI * 2
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
  mix = (a, b, t) => a + (b - a) * t
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const wrap = a => Math.atan2(S(a), C(a)),
  dist = Math.hypot
export const surface = -0.28
// Middle of the boat on the water. The bow looks to +x and a little to +z.
export const mooring = { x: -66.4, z: -2.3, yaw: -0.066 }
export const posts = [
  { x: -54.9, z: -12.1, r: 0.82, top: 4.7, ring: 3.25 },
  { x: -53.45, z: -10.25, r: 0.64, top: 2.95, ring: 1.85 }
]

// Wind and ripples only. `waves` may be (x,z)=>height of the water field: a
// swimming kitten then rocks the boat too. Same inputs, same pose.
const probes = [
  [-9, 2.2],
  [-9, -2.2],
  [0, 3],
  [0, -3],
  [9, 1.8],
  [9, -1.8]
]
export function boatPose(air, waves = null, out = {}) {
  const t = air.elapsed,
    w = Math.min(1.7, air.wind),
    k = 0.5 + 0.5 * w + 0.3 * air.rain
  out.x = mooring.x + k * (0.11 * S(t * 0.41 + 0.6) + 0.05 * S(t * 0.73)) + 0.11 * w * air.windX
  out.z = mooring.z + k * (0.12 * S(t * 0.33 + 2.1) + 0.04 * S(t * 0.87 + 0.5)) + 0.11 * w * air.windZ
  out.y = surface + k * (0.036 * S(t * 1.17) + 0.02 * S(t * 1.83 + 1.1))
  out.yaw = mooring.yaw + k * (0.0095 * S(t * 0.29 + 0.8) + 0.004 * S(t * 0.61))
  out.roll = k * (0.0155 * S(t * 1.43 + 0.4) + 0.0085 * S(t * 2.21 + 2)) + 0.01 * w * air.windZ
  out.pitch = k * (0.0062 * S(t * 1.01 + 1.9) + 0.0028 * S(t * 1.67))
  if (waves) {
    const c = C(out.yaw),
      s = S(out.yaw)
    let lift = 0,
      tip = 0,
      list = 0
    for (const [a, b] of probes) {
      const h = waves(out.x + a * c + b * s, out.z - a * s + b * c) || 0
      lift += h / 6
      tip += (h * a) / 486
      list += (h * b) / 75
    }
    out.y += lift * 0.8
    out.pitch += clamp(tip * 0.8, -0.02, 0.02)
    out.roll -= clamp(list * 0.7, -0.05, 0.05)
  }
  return out
}

export const modes = { cruise: 0, rest: 1, watch: 2, flee: 3, hide: 4 }
export const koiHome = { x: -65, z: 14.5, rx: 17.4, rz: 9 }
// Under the lily pads and under the boat. y is the middle of the fish.
export const shelters = [
  { x: -54.7, z: 18.9, y: -1.7 },
  { x: mooring.x, z: mooring.z, y: -2.3 }
]
const sizes = [7.1, 6.6],
  cruising = -1.36
const inHome = (x, z) =>
  Math.abs((x - koiHome.x) / koiHome.rx) ** 3 + Math.abs((z - koiHome.z) / koiHome.rz) ** 3
// The deep water they never leave, not even in flight: the bed climbs along
// the southern bank and lies almost dry on the shelf to the south-west.
const west0 = -83.5,
  east0 = -43,
  north0 = -6.5,
  southOf = x => 23.8 - 3 * smooth(-76, -83.5, x)
// Places along a fish, in body lengths from its middle; the snout is first.
const spine = [0.36, 0.18, 0, -0.2, -0.42]
const nobody = { x: 0, y: 999, z: 9999, speed: 0 }
// Each fish spends its own dice.
const roll = s => (s.seed = (Math.imul(1664525, s.seed) + 1013904223) >>> 0) / 4294967296
export function koiSpawn() {
  // As in the picture: side by side, both looking to the lower left.
  return [
    [-65.8, 18.7, -1.88],
    [-74.0, 22.3, -1.8]
  ].map(([x, z, yaw], i) => ({
    breed: i,
    size: sizes[i],
    x,
    y: cruising - 0.04 * i,
    z,
    yaw,
    pitch: 0,
    roll: 0,
    vx: 1.4 * S(yaw),
    vy: 0,
    vz: 1.4 * C(yaw),
    speed: 1.4,
    spin: 0,
    bend: 0,
    beat: 0.9 + i * 2.3,
    power: 0.2,
    fins: 0.55,
    scull: i * 1.7,
    mode: 0,
    clock: 0,
    hold: 9,
    gx: x + 9 * S(yaw),
    gy: cruising,
    gz: z + 9 * C(yaw) - 3 * i,
    fear: 0,
    bored: 0,
    shelter: -1,
    startle: 0,
    side: 1,
    age: i * 3.7,
    seed: (Math.imul(i + 5, 0x9e3779b1) ^ 0x3c6ef372) >>> 0
  }))
}
function enter(s, mode, hold) {
  s.mode = mode
  s.clock = 0
  s.hold = hold
}
function wander(s, o, cat, air) {
  let best = -99
  for (let i = 0; i < 6; i++) {
    const a = roll(s) * tau,
      r = Math.sqrt(roll(s)) * 0.95,
      x = koiHome.x + S(a) * r * koiHome.rx * 0.94,
      z = koiHome.z + C(a) * r * koiHome.rz * 0.94
    const d = dist(x - s.x, z - s.z),
      turn = Math.abs(wrap(Math.atan2(x - s.x, z - s.z) - s.yaw))
    const v =
      roll(s) * 0.9 -
      0.5 * turn -
      0.055 * Math.abs(d - 10) -
      0.05 * dist(x - o.gx, z - o.gz) -
      0.45 * Math.max(0, 4.5 - dist(x - o.x, z - o.z)) -
      0.3 * Math.max(0, 13 - dist(x - cat.x, z - cat.z))
    if (v > best) {
      best = v
      s.gx = x
      s.gz = z
    }
  }
  s.gy = cruising - 0.5 * roll(s) * roll(s) - 0.45 * air.snow
  enter(s, modes.cruise, 9 + 5 * roll(s))
}
function bolt(s, cat) {
  let best = -99
  // Two shelters, or open water when the kitten sits on both.
  for (let i = 0; i < 3; i++) {
    const away = Math.atan2(s.x - cat.x, s.z - cat.z),
      q = shelters[i] || {
        x: clamp(s.x + 11 * S(away), koiHome.x - 15, koiHome.x + 15),
        z: clamp(s.z + 11 * C(away), koiHome.z - 8, koiHome.z + 8),
        y: -1.7
      }
    const ux = q.x - s.x,
      uz = q.z - s.z,
      l = Math.max(0.01, ux * ux + uz * uz),
      t = clamp(((cat.x - s.x) * ux + (cat.z - s.z) * uz) / l)
    const pass = dist(s.x + ux * t - cat.x, s.z + uz * t - cat.z),
      v =
        Math.min(16, dist(q.x - cat.x, q.z - cat.z)) -
        0.32 * Math.sqrt(l) -
        (pass < 5 ? 2 * (5 - pass) : 0) -
        (i === 2 ? 4.5 : 0) -
        (s.mode === modes.hide && i === s.shelter ? 5 : 0)
    if (v > best) {
      best = v
      s.shelter = i
      s.gx = q.x + (s.breed ? -1 : 1) * (i === 1 ? 4.6 : i ? 2.5 : 2.9)
      s.gz = q.z + (s.breed ? -1 : 1) * (i === 1 ? -0.4 : 2.1)
      s.gy = q.y
    }
  }
  s.side = wrap(Math.atan2(s.gx - s.x, s.gz - s.z) - s.yaw) < 0 ? -1 : 1
  s.startle = 1
  s.power = 1
  enter(s, modes.flee, 5.5)
}
function step(s, o, air, cat, dt) {
  const ease = k => 1 - Math.exp(-k * dt),
    far = dist(s.x - cat.x, s.z - cat.z),
    wet = cat.y < surface + 0.3 ? 1 : 0
  // Everything is in units of the set, where the kitten stands eight tall
  // and strolls at six a second. Its middle is what the distance is to.
  const reach = Math.min(17, 9.6 + 3 * wet + 0.34 * Math.min(16, cat.speed)),
    calm = 1 - 0.5 * air.snow
  s.age += dt
  s.clock += dt
  s.bored = Math.max(0, s.bored - dt)
  s.startle *= Math.exp(-dt * 5.2)
  if (s.startle < 0.001) s.startle = 0
  // Fear needs a moment to build, so they look before they bolt.
  s.fear = clamp(
    s.fear + dt * (far < reach ? 0.5 + 2.4 * (1 - far / reach) + 0.08 * Math.min(14, cat.speed) : -0.3)
  )
  if (
    (s.fear > 0.6 || far < reach * (0.5 + 0.02 * Math.min(14, cat.speed))) &&
    far < reach &&
    (s.mode < modes.flee ||
      (s.mode === modes.hide && s.clock > 0.3 && far < 4.6 + 0.8 * Math.min(6, cat.speed)))
  )
    bolt(s, cat)
  let aim = 0,
    gain = 1.45
  const gap = dist(s.gx - s.x, s.gz - s.z)
  if (s.mode === modes.cruise) {
    aim = 1.55 * calm
    if (far < reach + 7 && s.bored <= 0 && far > reach) enter(s, modes.watch, 5 + 4 * roll(s))
    else if (gap < 2.5 || s.clock > s.hold) {
      if (roll(s) < 0.24) enter(s, modes.rest, 2.5 + 3.5 * roll(s))
      else wander(s, o, cat, air)
    }
  } else if (s.mode === modes.rest) {
    aim = 0.24 * calm
    if (s.clock > s.hold) wander(s, o, cat, air)
  } else if (s.mode === modes.watch) {
    // Turn to the kitten, drift a little closer, keep the distance.
    s.gx = cat.x
    s.gz = cat.z
    gain = 0.9
    aim = far > reach + 3.4 && inHome(s.x + 3 * S(s.yaw), s.z + 3 * C(s.yaw)) < 0.95 ? 0.75 : 0.12
    if (s.clock > s.hold || far > reach + 8.5) {
      s.bored = 9 + 7 * roll(s)
      wander(s, o, cat, air)
    }
  } else if (s.mode === modes.flee) {
    aim = s.clock < 1.1 || far < 9.5 ? 8.4 : Math.min(4.6, 1.2 + gap * 0.8)
    gain = 3.6
    if ((gap < 1.5 && far > 5) || (s.clock > s.hold && far > 8)) enter(s, modes.hide, 3 + 4.5 * roll(s))
  } else {
    aim = Math.min(0.9, gap * 0.5)
    if (far < reach + 2.5) s.clock = Math.min(s.clock, 1)
    if (s.clock > s.hold) {
      s.shelter = -1
      s.fear = 0
      s.bored = 6
      wander(s, o, cat, air)
    }
  }
  let e = wrap(Math.atan2(s.gx - s.x, s.gz - s.z) - s.yaw)
  if (s.mode === modes.rest) e = 0.16 * S(s.age * 0.5)
  else if (s.mode === modes.hide) e *= smooth(0.6, 2.2, gap)
  // Give way to the other fish.
  // Look a few seconds ahead: who would pass too close turns off early, the
  // smaller one slows and dips, so two backs never slide through each other.
  const px = o.x - s.x,
    pz = o.z - s.z,
    ux = o.vx - s.vx,
    uz = o.vz - s.vz,
    near = dist(px, pz),
    when = clamp(-(px * ux + pz * uz) / Math.max(0.05, ux * ux + uz * uz), 0, 4.5)
  const mx = px + ux * when,
    mz = pz + uz * when,
    miss = dist(mx, mz),
    press =
      Math.max(clamp(1.25 - miss / 3.6) * (1 - when / 7), clamp(1.3 - near / 4)) *
      (s.mode === modes.flee ? 0.45 : s.mode === modes.hide && gap < 2.4 ? 0.15 : 1)
  if (press > 0) {
    // Beside each other: away from the flank. Nose to nose: both to the right.
    const lateral = (near < 4 ? px : mx) * C(s.yaw) - (near < 4 ? pz : mz) * S(s.yaw),
      ahead = px * S(s.yaw) + pz * C(s.yaw)
    e = mix(e, (Math.abs(lateral) < 0.35 ? -1 : -Math.sign(lateral)) * 1.5, clamp(press * 1.7))
    aim *= s.breed ? 1 - 0.62 * press * (ahead > -1 ? 1 : -0.5) : 1 + 0.25 * press * (ahead > 0 ? -1 : 1)
  }
  // The snout never runs into the other's flank or tail: turn off and brake.
  // Bodies that still come close slide apart on the water between them.
  const fleeing = s.mode === modes.flee
  let slipX = 0,
    slipZ = 0
  if (near < 8) {
    let tip = 99,
      flank = 0,
      tight = 99
    for (const u of spine)
      for (const v of spine) {
        const qx = o.x + S(o.yaw) * v * o.size - s.x - S(s.yaw) * u * s.size,
          qz = o.z + C(o.yaw) * v * o.size - s.z - C(s.yaw) * u * s.size,
          d = dist(qx, qz),
          slack = d + 0.5 * (Math.abs(u) + Math.abs(v))
        if (u === spine[0] && d < tip) {
          tip = d
          flank = qx * C(s.yaw) - qz * S(s.yaw)
        }
        if (slack < tight) {
          tight = slack
          const k = ((fleeing ? 4.6 : 2.6) * clamp((2.1 - slack) / 1.1)) / Math.max(0.05, d)
          slipX = -qx * k
          slipZ = -qz * k
        }
      }
    const shy = clamp(1.35 - tip / 2.6) * (fleeing ? 0.5 : s.mode === modes.hide && gap < 2.4 ? 0.3 : 1)
    if (shy > 0) {
      e = mix(e, flank < 0 ? 1.6 : -1.6, clamp(shy * 1.2))
      aim *= 1 - 0.7 * shy
    }
  }
  // Near the edge of their water they turn in, whoever else is there.
  if (!fleeing && s.mode !== modes.hide) {
    const edge = smooth(0.62, 1.15, inHome(s.x + 3.2 * S(s.yaw), s.z + 3.2 * C(s.yaw)))
    if (edge > 0) e = mix(e, wrap(Math.atan2(koiHome.x - s.x, koiHome.z - s.z) - s.yaw), edge)
  }
  // No way leads through the kitten: pass wide of it, or be pushed aside.
  if (far < 16) {
    const cx = cat.x - s.x,
      cz = cat.z - s.z,
      ahead = cx * S(s.yaw) + cz * C(s.yaw),
      beside = cx * C(s.yaw) - cz * S(s.yaw)
    const block =
      smooth(-1.5, 1.5, ahead) *
      smooth(8.5, 5, Math.abs(beside)) *
      smooth(16, 9, far) *
      (s.mode === modes.watch ? 0 : 1)
    if (block > 0) e = mix(e, (beside < 0 ? 1 : -1) * (fleeing ? 1.9 : 1.3), block)
    const k = (5 * clamp((6.2 - far) / 3)) / Math.max(0.05, far)
    slipX -= cx * k
    slipZ -= cz * k
  }
  // With the kitten at their tail they think of nothing but away. Against a
  // bank, and in a corner above all, away is round it, to the open water: once
  // begun, the turn only grows clearer, so they never hang there undecided.
  if (s.mode >= modes.flee) {
    const west = smooth(7, 1, s.x - west0),
      east = smooth(7, 1, east0 - s.x),
      south = smooth(7, 1, southOf(s.x) - s.z),
      north = smooth(7, 1, s.z - north0),
      bank = Math.max(west, east, south, north)
    const urge = Math.max(smooth(9.5, 6, far), 0.9 * bank * smooth(16, 10, far))
    if (urge > 0) {
      const nx = west - east,
        nz = north - south,
        ax = (s.x - cat.x) / Math.max(0.05, far),
        az = (s.z - cat.z) / Math.max(0.05, far),
        pinned = clamp(-1.3 * (ax * nx + az * nz)),
        turn = (koiHome.x - s.x) * -az + (9 - s.z) * ax < 0 ? -1 : 1
      e = mix(
        e,
        wrap(
          Math.atan2(
            ax * (1 - pinned) - az * turn * pinned * 1.3 + 0.5 * nx,
            az * (1 - pinned) + ax * turn * pinned * 1.3 + 0.5 * nz
          ) - s.yaw
        ),
        urge
      )
    }
  }
  const dip = s.breed ? -0.95 * smooth(6, 2.6, near) : 0.05 * smooth(6, 3, near)
  const limit = fleeing
    ? 2.2 + 0.34 * s.speed + 3.6 * (1 - smooth(0.35, 0.75, s.clock))
    : 0.3 + 0.27 * s.speed
  s.spin +=
    (clamp(e * gain, -limit, limit) + s.startle * s.side * (fleeing ? 1.7 : 0) - s.spin) *
    ease(fleeing ? 11 : 2.5)
  s.yaw = wrap(s.yaw + s.spin * dt)
  // A startled fish first whips round and only then shoots off.
  const facing = fleeing ? smooth(-0.2, 0.8, C(e)) : 1
  aim *= fleeing ? 0.25 + 0.75 * facing : 1 - 0.42 * Math.min(1, Math.abs(e) / 1.7)
  // Beat and glide: thrust comes in strokes, water takes it back.
  s.power += (clamp((aim - s.speed) * 0.75 + 0.122 * aim, 0.02, 1) - s.power) * ease(fleeing ? 16 : 3)
  const hz = 0.4 + 0.36 * s.speed + 0.85 * s.power
  s.beat = (s.beat + dt * tau * hz) % (tau * 64)
  s.speed = Math.max(
    0,
    s.speed +
      dt * (s.power * 6.6 * (0.5 + S(s.beat) ** 2) + s.startle * 15 * (fleeing ? facing : 0) - s.speed * 0.8)
  )
  s.bend +=
    (clamp(s.spin / Math.max(1.15, s.speed), -0.17, 0.17) + 0.12 * s.startle * s.side - s.bend) *
    ease(fleeing ? 15 : 4.2)
  const goal =
    Math.max(mix(-2.3, -1.7, smooth(20, 23.4, s.z)), s.gy + dip) +
    0.06 * S(s.age * 0.63) +
    0.03 * S(s.age * 1.31)
  s.vy += (clamp((goal - s.y) * 1.1, -1.6, 0.9) - s.vy) * ease(3.2)
  s.vx = S(s.yaw) * s.speed
  s.vz = C(s.yaw) * s.speed
  s.x = clamp(s.x + (s.vx + slipX) * dt, west0, east0)
  s.z = clamp(s.z + (s.vz + slipZ) * dt, north0, southOf(s.x))
  s.y = Math.min(surface - 0.98, s.y + s.vy * dt)
  s.pitch += (clamp(s.vy / Math.max(1.4, s.speed), -0.32, 0.24) - s.pitch) * ease(3)
  s.roll += (clamp(-0.13 * s.spin, -0.24, 0.24) - s.roll) * ease(4)
  s.fins += (1 - 0.86 * smooth(0.5, 3.2, s.speed) - s.fins) * ease(3.4)
  s.scull = (s.scull + dt * (2.1 + 2.1 * s.fins)) % (tau * 64)
}
export function koiSwim(koi, air, cat = null, dt = 1 / 60) {
  for (let i = 0; i < koi.length; i++) step(koi[i], koi[(i + 1) % koi.length], air, cat || nobody, dt)
}
// The tail, not the body, moves the water. push is signed with the beat;
// startle is 1 on the step a fish bolts and fades within half a second.
export function koiWake(s, out = {}) {
  const back = 0.55 * s.size,
    side = 0.075 * s.size * (0.3 + 0.7 * smooth(0, 0.5, s.power)) * S(s.beat - 5.2)
  out.x = s.x - S(s.yaw) * back + C(s.yaw) * side
  out.z = s.z - C(s.yaw) * back - S(s.yaw) * side
  out.nose = [s.x + S(s.yaw) * 0.38 * s.size, s.z + C(s.yaw) * 0.38 * s.size]
  out.y = s.y
  out.vx = s.vx
  out.vy = s.vy
  out.vz = s.vz
  out.speed = s.speed
  out.depth = surface - (s.y + 0.1 * s.size)
  out.radius = 0.12 * s.size
  out.near = 1 - smooth(0.25, 1.5, out.depth)
  out.push = C(s.beat - 5.2) * s.power * out.near
  out.startle = s.startle
  return out
}
const w = {}
export function koiStir(koi, impulse) {
  for (const s of koi) {
    koiWake(s, w)
    if (w.near <= 0.02) continue
    if (s.startle > 0.9) impulse(w.x, w.z, 1.05, -0.95 * w.near, 0.3)
    else if (Math.abs(w.push) > 0.03) impulse(w.x, w.z, 0.62, 0.42 * w.push, 0)
  }
}
// A closed loop through the same water, for pictures and for a page that
// does not simulate. Every value follows from t alone.
const track = (i, t, o) => {
  const a = 1.72 + i * 0.62 + t * (0.118 + 0.004 * i)
  o[0] = -64.4 + (12.6 - i * 0.4) * C(a) + 1.6 * C(2 * a + 0.7 + i)
  o[1] = 14.6 + (6.5 + i * 0.8) * S(a) + 1.0 * S(2 * a - 0.6 + i * 1.4)
  return o
}
const A = [0, 0],
  B = [0, 0],
  D = [0, 0]
export function koiDrift(t, out = koiSpawn()) {
  out.forEach((s, i) => {
    const h = 0.05
    track(i, t - h, A)
    track(i, t, B)
    track(i, t + h, D)
    const y0 = Math.atan2(B[0] - A[0], B[1] - A[1]),
      y1 = Math.atan2(D[0] - B[0], D[1] - B[1])
    s.x = B[0]
    s.z = B[1]
    s.y = cruising + 0.07 * S(t * 0.5 + i * 2)
    s.speed = dist(D[0] - A[0], D[1] - A[1]) / (2 * h)
    s.yaw = Math.atan2(D[0] - A[0], D[1] - A[1])
    s.spin = wrap(y1 - y0) / h
    s.vx = (D[0] - A[0]) / (2 * h)
    s.vz = (D[1] - A[1]) / (2 * h)
    s.vy = 0.035 * C(t * 0.5 + i * 2)
    s.bend = clamp(s.spin / Math.max(1.15, s.speed), -0.17, 0.17)
    s.beat = 0.9 + i * 2.3 + t * 6.6
    s.power = 0.2
    s.fins = 0.62
    s.scull = i * 1.7 + t * 3.4
    s.pitch = 0
    s.roll = -0.1 * s.spin
    s.startle = 0
  })
  return out
}
