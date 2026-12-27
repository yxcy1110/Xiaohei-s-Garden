// Fallen leaves of the three old trees: a fixed pool on the 60 Hz clock.
// No WebGL and no clock of its own; save() is plain data, so a take replays
// and seeks to the same leaf. Lengths are rig units (16 cm), y points up.
//
// In the air a leaf is a slowly pitching plate. Edge-on it drops fast and
// glides along its lower edge, broadside it stalls; that alone gives the
// swing of a broad leaf and the spin of a narrow one. A leaf at rest costs
// one distance test per step.
import { windAt } from '#game/world/systems/weather.mjs'
import { smooth, clamp } from '#game/world/terrain/terrain.mjs'
import { currentAt } from '#game/world/water/current.mjs'
import { nearShore, farShore } from '#game/world/terrain/valley.mjs'
import { seats } from '#game/world/trees/fruit-seats.mjs'
import {
  K,
  water,
  height,
  support,
  onRoof,
  indoors,
  cushion,
  overRim,
  boatAt,
  gunwale,
  hash,
  roll
} from './surface.mjs'
const RATE = 60,
  dt = 1 / RATE,
  tau = Math.PI * 2,
  S = Math.sin,
  C = Math.cos

// ---- the pool --------------------------------------------------------
// fall: broadside sinking speed, swing: pitch in radians, beat: swings per
// second, spin: turns about the long axis for a narrow blade. size: smallest
// and largest, drawing units; small ones are the most common.
export const species = [
  { id: '枫', count: 150, fall: 1.12, swing: 1.02, beat: 0.52, spin: 0, size: [1.15, 2.35] },
  { id: '柳', count: 110, fall: 0.86, swing: 0.34, beat: 0.7, spin: 1.15, size: [1.2, 2.15] },
  { id: '果', count: 36, fall: 1.34, swing: 0.86, beat: 0.6, spin: 0, size: [1.2, 2.3] }
]
export const leafCount = species.reduce((n, s) => n + s.count, 0)
export const kindOf = new Uint8Array(leafCount)
export const firstOf = species.map((_, k) => species.slice(0, k).reduce((n, s) => n + s.count, 0))
species.forEach((s, k) => kindOf.fill(k, firstOf[k], firstOf[k] + s.count))
// Order in which leaves belong to a thinner cover.
export const rankOf = Float32Array.from({ length: leafCount }, (_, i) => hash(i, 1))
export const modes = { off: 0, air: 1, ground: 2, water: 3, ice: 4, leaving: 5 }
// Fields of one leaf in the flat state.
export const F = {
  x: 0,
  y: 1,
  z: 2,
  vx: 3,
  vy: 4,
  vz: 5,
  yaw: 6,
  pitch: 7,
  roll: 8,
  self: 9,
  phase: 10, // of its swing; once it lies, the depth of grass below it
  restPitch: 11,
  restRoll: 12,
  age: 13,
  show: 14,
  calm: 15
}
export const stride = 16
const { air: AIR, ground: GROUND, water: WATER, ice: ICE, leaving: LEAVING, off: OFF } = modes

// ---- where they come from ---------------------------------------------
// Low knots of the maple, the skirt of the willow, the whorls of the fruit
// tree; drawing units, as in the tree builders.
const maple = [
  [-45.4, 13.5, 73.2],
  [-34.9, 13.4, 71.5],
  [-36.3, 14.0, 81.8],
  [-44.5, 15.6, 78.7],
  [-18.7, 14.6, 73.0],
  [-27.2, 16.2, 74.0],
  [-33.0, 18.0, 76.5],
  [-44.7, 18.0, 83.0],
  [-41.6, 18.8, 74.4],
  [-14.5, 17.4, 80.0],
  [-27.5, 24.0, 88.5]
]
const stems = [
  [-24, 94],
  [45, 42],
  [-16, -83]
]
export function twig(kind, a, b, c, out = [0, 0, 0]) {
  if (kind === 1) {
    const turn = a * tau,
      r = 8 + 13 * Math.sqrt(b)
    out[0] = 43 + C(turn) * r
    out[1] = 14 + 25 * c * (1 - ((r - 8) / 13) ** 2 * 0.45)
    out[2] = 40 + S(turn) * r
  } else {
    const list = kind ? seats : maple,
      p = list[Math.floor(a * list.length)],
      w = kind ? 2 : 3
    out[0] = p[0] + (b - 0.5) * 2 * w
    out[1] = p[1] - 0.6 - c * 1.4
    out[2] = p[2] + (fract(b * 7.31 + c * 3.17) - 0.5) * 2 * w
  }
  out[0] /= K
  out[1] /= K
  out[2] /= K
  return out
}
const fract = x => x - Math.floor(x)
// A place on the creek, x in drawing units, side 0 far bank .. 1 near bank.
const afloat = (x, side) => [x / K, (farShore(x) + side * (nearShore(x) - farShore(x))) / K]
// One in seven comes down the creek instead of off a tree in sight.
const drifter = i => hash(i, 9) < 0.15
const apart = 0.36 // closer than this two leaves on the ground pile up
const open = (x, z) => height(x, z, water) < water - 0.03
const near = (a, b) => a + Math.atan2(S(b - a), C(b - a))
// The flat side a turning blade comes to rest on.
const settleTurn = a => Math.round(a / Math.PI) * Math.PI

// How much of the pool the season shows, and whether trees still give.
export function cover(air) {
  const autumn = air.autumn || 0,
    winter = air.winter || 0
  return Math.max(smooth(0.25, 0.8, autumn), 0.24 * smooth(0.3, 0.8, winter))
}
// The weather changes its season within a second or two; the leaves on the
// ground take their time and go one by one.
const fading = 1 / 8
export const shedding = air => smooth(0.45, 0.9, air.autumn || 0)

const at = [0, 0, 0],
  most = 58 // in the air at once
export class LeafFall {
  constructor() {
    this.s = new Float32Array(leafCount * stride)
    this.mode = new Uint8Array(leafCount)
    this.reset()
  }
  reset() {
    this.s.fill(0)
    this.mode.fill(OFF)
    this.n = 0
    this.seed = 77041
    this.due = 0.2
    this.aloft = 0
    this.live = 0
    this.gusts = 0 // leaves a running kitten has thrown up, ever
    this.share = 0 // of the pool that may be about, follows cover()
  }
  save() {
    const { n, seed, due, aloft, live, gusts, share } = this
    const some = live > 0
    return {
      n,
      seed,
      due,
      aloft,
      live,
      gusts,
      share,
      s: some ? this.s.slice() : null,
      mode: some ? this.mode.slice() : null
    }
  }
  restore(data) {
    this.reset()
    if (!data) return
    for (const k of ['n', 'seed', 'due', 'aloft', 'live', 'gusts', 'share']) this[k] = data[k]
    if (data.s?.length === this.s.length) {
      this.s.set(data.s)
      this.mode.set(data.mode)
    }
  }
  // The garden as this weather would have left it, without playing the days
  // in between. Depends on the weather and the fixed dice only.
  prime(air, ice) {
    this.reset()
    const share = cover(air),
      give = shedding(air),
      s = this.s
    this.share = share
    if (share <= 0) return
    const wx = air.windX || 0,
      wz = air.windZ || 0
    for (let i = 0; i < leafCount; i++) {
      if (rankOf[i] >= share) continue
      const j = i * stride,
        kind = kindOf[i]
      let placed = false
      // A few are still on their way down.
      if (give > 0.5 && hash(i, 2) < 0.07) {
        this.launch(i, hash(i, 3), hash(i, 4), hash(i, 5))
        const down = hash(i, 6) * 0.8 * Math.max(0, s[j + 1] - support(s[j], s[j + 2], s[j + 1]))
        s[j + 1] -= down
        s[j + F.show] = 1
        continue
      }
      if (drifter(i)) {
        // Eddies gather them along both banks and round the pads.
        const side = hash(i, 17),
          [x, z] = afloat(-92 + 160 * hash(i, 18), side < 0.5 ? 0.07 + 0.5 * side : 0.93 - 0.5 * (side - 0.5))
        if (height(x, z, water) < water - 0.05 && !boatAt(x, z, 0.4)) {
          s.fill(0, j, j + stride)
          s[j] = x
          s[j + 1] = water
          s[j + 2] = z
          s[j + F.yaw] = hash(i, 14) * tau
          s[j + F.self] = hash(i, 15) * tau
          this.settle(i, ice)
          s[j + F.age] = 4 + 90 * hash(i, 16)
          s[j + F.show] = 1
          continue
        }
      }
      for (let k = 0; k < 7 && !placed; k++) {
        const [tx, tz] = stems[kind],
          turn = hash(i, 10 + k * 5) * tau,
          far = hash(i, 11 + k * 5)
        // Most lie below the crown, the rest in the lee of the wind.
        const r = (kind === 1 ? 2.2 : 1.1) + (kind === 1 ? 6.4 : 5.6) * far ** 0.8,
          lee = (hash(i, 12 + k * 5) ** 3 * 7.5 + 0.8) * 1.0
        const x = tx / K + C(turn) * r + wx * lee,
          z = tz / K + S(turn) * r + wz * lee
        if (overRim(x, z) || indoors(x, z, 1) || boatAt(x, z, 0.35)) continue
        const drift = hash(i, 13 + k * 5)
        s.fill(0, j, j + stride)
        s[j + F.x] = x
        s[j + F.z] = z
        s[j + F.y] = height(x, z)
        if (s[j + F.y] < water - 0.012 && drift < 0.45 && k < 5) continue
        if (k < 5 && this.under(i, x, z, apart) >= 0) continue
        s[j + F.yaw] = hash(i, 14 + k * 5) * tau
        s[j + F.self] = hash(i, 15) * tau
        this.settle(i, ice)
        s[j + F.pitch] = s[j + F.restPitch]
        s[j + F.roll] = s[j + F.restRoll]
        s[j + F.age] = 4 + 30 * hash(i, 16)
        s[j + F.show] = 1
        placed = true
      }
    }
    this.count()
  }
  // Another leaf that lies closer than r to a place, or -1.
  under(i, x, z, r) {
    for (let q = 0, j = 0; q < leafCount; q++, j += stride)
      if (q !== i && this.mode[q] === GROUND) {
        const dx = this.s[j] - x,
          dz = this.s[j + 2] - z
        if (dx * dx + dz * dz < r * r) return q
      }
    return -1
  }
  count() {
    this.live = this.aloft = 0
    for (let i = 0; i < leafCount; i++) {
      if (this.mode[i]) this.live++
      if (this.mode[i] === AIR) this.aloft++
    }
  }
  launch(i, a, b, c) {
    const s = this.s,
      j = i * stride
    twig(kindOf[i], a, b, c, at)
    s.fill(0, j, j + stride)
    s[j] = at[0]
    s[j + 1] = at[1]
    s[j + 2] = at[2]
    s[j + F.yaw] = a * 41 + b * 17
    s[j + F.self] = c * tau
    s[j + F.phase] = b * tau
    this.mode[i] = AIR
  }
  // Set afloat below the falls, where the foam hides its arrival.
  send(i, a, b) {
    const s = this.s,
      j = i * stride,
      [x, z] = afloat(72 + 9 * a, 0.3 + 0.4 * b)
    s.fill(0, j, j + stride)
    s[j] = x
    s[j + 1] = water
    s[j + 2] = z
    s[j + F.yaw] = a * 23
    s[j + F.self] = b * tau
    this.mode[i] = WATER
  }
  // Take a free leaf of a kind. When few are left, the one that has lain
  // longest, out of the way of the kitten, begins to fade where it is.
  claim(kind, share, cat) {
    let old = -1,
      free = -1,
      spare = 0,
      age = 26
    for (let i = firstOf[kind], end = i + species[kind].count; i < end; i++) {
      if (rankOf[i] >= share) continue
      const j = i * stride,
        m = this.mode[i]
      if (m === OFF || m === LEAVING) {
        spare++
        if (m === OFF) free = i
        continue
      }
      if (m !== GROUND && m !== WATER) continue
      if (this.s[j + F.age] <= age) continue
      if (cat && Math.hypot(this.s[j] - cat.x, this.s[j + 2] - cat.z) < 5) continue
      age = this.s[j + F.age]
      old = i
    }
    if (old >= 0 && spare < 5) {
      this.mode[old] = LEAVING
      this.s[old * stride + F.age] = 0
    }
    return free
  }
  // A shaken bough lets go of a few of its own: x, y, z of the bough.
  shake(p, amount, air) {
    if (shedding(air) < 0.5) return
    const n = 1 + Math.round(2 * clamp(amount, 0, 1))
    for (let q = 0; q < n && this.aloft < most; q++) {
      const i = this.claim(0, 1, null)
      if (i < 0) return
      this.launch(i, roll(this), roll(this), roll(this))
      const j = i * stride,
        s = this.s
      s[j] = p.x + (roll(this) - 0.5) * 1.3
      s[j + 1] = p.y - 0.25
      s[j + 2] = p.z + (roll(this) - 0.5) * 1.3
      this.aloft++
      this.live++
    }
  }
  tick(air, cat, waves, ice) {
    this.n++
    const goal = cover(air)
    this.share = goal > this.share ? goal : Math.max(goal, this.share - dt * fading)
    const share = this.share
    if (!share && !this.live) return
    const give = shedding(air)
    if (give > 0) {
      // Gusts pick them; the first days of autumn fill the garden faster.
      const lull = 0.35 + 0.95 * (air.gust ?? 0.5) * Math.min(1.5, air.wind || 0)
      const fresh = this.live < leafCount * share * 0.8 ? 5.6 : 3.3
      this.due -= dt * give * lull * fresh
      if (this.due <= 0) {
        this.due += 1
        const pick = roll(this),
          kind = pick < 0.5 ? 0 : pick < 0.88 ? 1 : 2
        const i = this.aloft < most ? this.claim(kind, share, cat) : -1
        if (i >= 0) {
          const a = roll(this),
            b = roll(this),
            c = roll(this)
          if (drifter(i)) this.send(i, a, b)
          else this.launch(i, a, b, c)
        }
      }
    }
    const s = this.s,
      wx = air.windX || 0,
      wz = air.windZ || 0
    let live = 0,
      aloft = 0
    for (let i = 0; i < leafCount; i++) {
      const m = this.mode[i]
      if (!m) continue
      live++
      const j = i * stride
      s[j + F.age] += dt
      if (s[j + F.calm] > 0) s[j + F.calm] = Math.max(0, s[j + F.calm] - dt)
      // What the season no longer keeps goes one by one.
      if (m === LEAVING || (rankOf[i] >= share && s[j + F.age] * 0.12 > hash(i, 8))) {
        s[j + F.show] -= dt / 0.9
        if (s[j + F.show] <= 0) {
          this.mode[i] = OFF
          continue
        }
      } else if (s[j + F.show] < 1) s[j + F.show] = Math.min(1, s[j + F.show] + dt / 0.3)
      if (m === AIR) {
        aloft++
        this.fly(i, j, air, wx, wz, cat, ice)
      } else if (m === GROUND) this.lie(i, j, air, wx, wz, cat)
      else if (m === WATER) this.float(i, j, air, wx, wz, cat, waves, ice)
      else if (m === ICE) this.freeze(i, j, ice)
      else {
        // Out over the rim it keeps falling while it fades.
        s[j] += s[j + F.vx] * dt
        s[j + 1] += s[j + F.vy] * dt
        s[j + 2] += s[j + F.vz] * dt
      }
    }
    this.live = live
    this.aloft = aloft
  }
  fly(i, j, air, wx, wz, cat, ice) {
    const s = this.s,
      kind = species[kindOf[i]],
      own = hash(i, 20),
      x = s[j],
      y = s[j + 1],
      z = s[j + 2]
    const floor = support(x, z, y),
      high = Math.max(0, y - floor)
    // Calmer near the ground, as over any lawn.
    const gust = windAt(air, x * K, z * K) * (0.42 + 0.58 * smooth(0, 2.4, high)) * 1.55
    s[j + F.phase] += dt * tau * kind.beat * (0.78 + 0.44 * own) * (1 + 0.25 * gust)
    s[j + F.yaw] += dt * (own < 0.5 ? -1 : 1) * (0.35 + 0.8 * hash(i, 21))
    const pitch = kind.swing * (0.72 + 0.5 * hash(i, 22)) * S(s[j + F.phase])
    const ease = Math.min(1, dt * 7)
    s[j + F.pitch] += (near(s[j + F.pitch], pitch) - s[j + F.pitch]) * ease
    // Some broad leaves turn right over; narrow ones always spin.
    const tumbles = kind.spin || (hash(i, 23) < 0.3 ? 0.42 : 0)
    if (tumbles) s[j + F.roll] += dt * tau * tumbles * (own < 0.5 ? -1 : 1) * (0.8 + 0.4 * own)
    const flat = Math.abs(C(s[j + F.pitch])) * (0.45 + 0.55 * Math.abs(C(s[j + F.roll])))
    const sink = kind.fall * (0.84 + 0.32 * hash(i, 24)) * (1.62 - 0.95 * flat),
      glide = kind.fall * 2.1 * S(s[j + F.pitch]) * C(s[j + F.pitch])
    const k = 1 - Math.exp(-dt * 4.3),
      vy = s[j + F.vy]
    s[j + F.vx] += (wx * gust + glide * S(s[j + F.yaw]) - s[j + F.vx]) * k
    s[j + F.vz] += (wz * gust + glide * C(s[j + F.yaw]) - s[j + F.vz]) * k
    // Thrown up it still has weight: the climb ends before the drag would.
    s[j + F.vy] += (-sink - vy) * k - (vy > 0 ? 3.2 * dt : 0)
    if (cat) {
      this.wake(i, j, cat, false)
      // The small companion parts them as well, wherever it sits or hops.
      const f = cat.friend
      if (f && Math.abs(y - f.y - 0.3) < 0.8) {
        const dx = x - f.x,
          dz = z - f.z,
          d = Math.hypot(dx, dz)
        if (d < 0.72 && d > 0.01) {
          const push = ((1 - d / 0.72) * dt * 34) / d
          s[j + F.vx] += dx * push
          s[j + F.vz] += dz * push
        }
      }
    }
    let nx = x + s[j + F.vx] * dt,
      nz = z + s[j + F.vz] * dt
    const ny = y + s[j + F.vy] * dt
    if (indoors(nx, nz, y) || support(nx, nz, y) - y > 0.34) {
      // Plaster, parapet or quay wall: slide down in front of it.
      nx = x
      nz = z
      s[j + F.vx] *= -0.2
      s[j + F.vz] *= -0.2
    }
    s[j] = nx
    s[j + 1] = ny
    s[j + 2] = nz
    if (overRim(nx, nz)) {
      if (this.mode[i] !== LEAVING) {
        this.mode[i] = LEAVING
        s[j + F.age] = 0
      }
      return
    }
    // Glances off the side of the boat instead of falling through it.
    if (ny < gunwale + 0.35) {
      const b = boatAt(nx, nz, 0.3)
      if (b) {
        s[j + F.vx] += b[1] * dt * 26
        s[j + F.vz] += b[2] * dt * 26
        if (ny < gunwale + 0.05) {
          s[j + 1] = gunwale + 0.05
          s[j + F.vy] = Math.max(0, s[j + F.vy])
        }
        return
      }
    }
    const land = support(nx, nz, ny)
    if (ny <= land + (land > water ? cushion(nx, nz) : 0.012) && s[j + F.vy] <= 0) this.settle(i, ice)
  }
  // Come to rest where it is: find the surface, its slope and the flat side.
  settle(i, ice) {
    const s = this.s,
      j = i * stride,
      x = s[j],
      z = s[j + 2],
      y = support(x, z, s[j + 1] + 0.3)
    s[j + F.age] = 0
    s[j + F.vy] = 0
    const jitter = hash(i, 30)
    if (y <= water && height(x, z, s[j + 1] + 0.3) < water - 0.004) {
      const frozen = ice && ice.at(x, z) > 0.2
      this.mode[i] = frozen ? ICE : WATER
      s[j + 1] = water
      s[j + F.restPitch] = settleTurn(s[j + F.pitch])
      s[j + F.restRoll] = settleTurn(s[j + F.roll])
      s[j + F.vx] *= 0.4
      s[j + F.vz] *= 0.4
      return
    }
    this.mode[i] = GROUND
    // Never two leaves in one plane, or they would flicker through each other.
    s[j + F.phase] = cushion(x, z)
    s[j + 1] = y + s[j + F.phase] + 0.02 + 0.085 * jitter
    s[j + F.vx] *= 0.35
    s[j + F.vz] *= 0.35
    // It slips off one that lies there already, so no heap builds up.
    const q = this.under(i, x, z, apart)
    if (q >= 0) {
      const dx = x - s[q * stride],
        dz = z - s[q * stride + 2],
        d = Math.hypot(dx, dz),
        away = d > 0.02 ? [dx / d, dz / d] : [S(jitter * tau), C(jitter * tau)],
        push = (apart - d) * 7.5
      s[j + F.vx] += away[0] * push
      s[j + F.vz] += away[1] * push
    }
    this.lean(i, j, y)
  }
  lean(i, j, y) {
    const s = this.s,
      e = 0.22,
      sn = S(s[j + F.yaw]),
      cs = C(s[j + F.yaw]),
      x = s[j],
      z = s[j + 2],
      h = y + 0.3
    const along = clamp(
        (support(x + sn * e, z + cs * e, h) - support(x - sn * e, z - cs * e, h)) / (2 * e),
        -1,
        1
      ),
      across = clamp(
        (support(x + cs * e, z - sn * e, h) - support(x - cs * e, z + sn * e, h)) / (2 * e),
        -1,
        1
      )
    const loose = onRoof(x, z, y) ? 0.08 : 0.2
    s[j + F.restPitch] = settleTurn(s[j + F.pitch]) - Math.atan(along) + loose * (hash(i, 31) - 0.5)
    // Lying on its face, left and right have changed places.
    const over = C(settleTurn(s[j + F.pitch]))
    s[j + F.restRoll] = settleTurn(s[j + F.roll]) + over * Math.atan(across) + loose * (hash(i, 32) - 0.5)
  }
  rest(j, rate) {
    const s = this.s,
      k = 1 - Math.exp(-dt * rate)
    s[j + F.pitch] += (s[j + F.restPitch] - s[j + F.pitch]) * k
    s[j + F.roll] += (s[j + F.restRoll] - s[j + F.roll]) * k
  }
  lie(i, j, air, wx, wz, cat) {
    const s = this.s
    if (s[j + F.age] < 1.2) this.rest(j, 11)
    if (cat && this.wake(i, j, cat, true)) return
    // A gust gets below a few of them. Each looks up twice a second.
    if ((this.n + i) % 32 === 0 && s[j + F.age] > 1.5) {
      const g = windAt(air, s[j] * K, s[j + 2] * K),
        dare = 1.02 + 0.95 * hash(i, 33) + 0.7 * (air.wetness || 0)
      if (g > dare && !(air.snowPack > 0.1)) {
        this.mode[i] = AIR
        s[j + F.vy] = 1.1 + 1.5 * (g - dare) + 0.7 * hash(i, this.n)
        s[j + F.vx] = wx * g * 1.5
        s[j + F.vz] = wz * g * 1.5
        s[j + F.phase] = hash(i, this.n + 1) * tau
        return
      }
    }
    const speed = Math.hypot(s[j + F.vx], s[j + F.vz])
    if (speed < 0.02) {
      s[j + F.vx] = s[j + F.vz] = 0
      return
    }
    const x = s[j] + s[j + F.vx] * dt,
      z = s[j + 2] + s[j + F.vz] * dt,
      old = support(s[j], s[j + 2], s[j + 1]),
      y = support(x, z, s[j + 1])
    const drag = Math.exp(-dt * 6.5)
    s[j + F.vx] *= drag
    s[j + F.vz] *= drag
    if (Math.abs(y - old) > 0.2 || indoors(x, z, y) || overRim(x, z)) {
      s[j + F.vx] = s[j + F.vz] = 0
      return
    }
    s[j] = x
    s[j + 2] = z
    s[j + F.self] += speed * dt * (hash(i, 34) - 0.5) * 3
    if (y <= water && height(x, z, s[j + 1]) < water - 0.012) {
      this.mode[i] = WATER
      s[j + 1] = water
      s[j + F.age] = 0
      s[j + F.restPitch] = settleTurn(s[j + F.pitch])
      s[j + F.restRoll] = settleTurn(s[j + F.roll])
      return
    }
    s[j + F.phase] = cushion(x, z)
    s[j + 1] = y + s[j + F.phase] + 0.02 + 0.085 * hash(i, 30)
    this.lean(i, j, y)
  }
  float(i, j, air, wx, wz, cat, waves, ice) {
    const s = this.s,
      x = s[j],
      z = s[j + 2]
    if (s[j + F.age] < 1.2) this.rest(j, 6)
    if (ice && (this.n + i) % 20 === 0 && ice.at(x, z) > 0.24) {
      this.mode[i] = ICE
      s[j + F.vx] = s[j + F.vz] = 0
      return
    }
    // Creek and breeze change slowly along its way: ask every sixth step.
    if ((this.n + i) % 6 === 0) {
      const flow = currentAt(x * K, z * K),
        g = windAt(air, x * K, z * K) * 0.34,
        k = 1 - Math.exp(-dt * 6 * 1.1)
      s[j + F.vx] += ((flow[0] / K) * 0.42 + wx * g - s[j + F.vx]) * k
      s[j + F.vz] += ((flow[1] / K) * 0.42 + wz * g - s[j + F.vz]) * k
    }
    // Rings run under a leaf and leave it a little further out.
    if (waves?.live) {
      const e = 0.26
      s[j + F.vx] -= (waves.read(x + e, z) - waves.read(x - e, z)) * dt * 34
      s[j + F.vz] -= (waves.read(x, z + e) - waves.read(x, z - e)) * dt * 34
    }
    if (cat) this.wake(i, j, cat, false)
    const b = boatAt(x, z, 0.34)
    if (b) {
      const into = s[j + F.vx] * b[1] + s[j + F.vz] * b[2]
      if (into < 0) {
        s[j + F.vx] -= into * b[1]
        s[j + F.vz] -= into * b[2]
      }
      s[j] += b[1] * Math.min(b[0], 0.02)
      s[j + 2] += b[2] * Math.min(b[0], 0.02)
    }
    const v = Math.hypot(s[j + F.vx], s[j + F.vz])
    if (v > 1.8) {
      s[j + F.vx] *= 1.8 / v
      s[j + F.vz] *= 1.8 / v
    }
    s[j + F.self] += dt * (0.1 + 0.35 * v) * (hash(i, 35) - 0.5) * 2
    // The shallows hold it: try along the bank, else stay for a while.
    const dx = s[j + F.vx] * dt,
      dz = s[j + F.vz] * dt
    if (open(s[j] + dx, s[j + 2] + dz)) {
      s[j] += dx
      s[j + 2] += dz
    } else if (open(s[j] + dx, s[j + 2])) s[j] += dx
    else if (open(s[j], s[j + 2] + dz)) s[j + 2] += dz
    // Waterlogged after a long trip, or carried out of the picture.
    if (overRim(s[j], s[j + 2]) || s[j + F.age] > 150 + 90 * hash(i, 36)) {
      this.mode[i] = LEAVING
      s[j + F.age] = 0
    }
  }
  freeze(i, j, ice) {
    this.rest(j, 5)
    if ((this.n + i) % 20 === 0 && !(ice && ice.at(this.s[j], this.s[j + 2]) > 0.12)) {
      this.mode[i] = WATER
      this.s[j + F.age] = 0
    }
  }
  // The kitten among the leaves. Only its movement counts: standing still
  // moves nothing, a stroll nudges, a run throws up the ones it passes.
  // Every leaf has its own reach, so no ring is swept clean around it.
  wake(i, j, cat, lying) {
    const s = this.s,
      dx = s[j] - cat.x,
      dz = s[j + 2] - cat.z
    if (Math.abs(dx) > 1.7 || Math.abs(dz) > 1.7) return false
    const up = s[j + 1] - cat.y,
      d = Math.hypot(dx, dz) || 0.001,
      ux = dx / d,
      uz = dz / d,
      run = smooth(2.9, 5.6, cat.speed)
    if (up < -0.5 || up > 2.9) return false
    if (this.mode[i] === AIR) {
      // Round the body, and along in the slipstream of a runner.
      const body = 1 - smooth(0.55, 1.05, d)
      if (body) {
        s[j + F.vx] += ux * body * dt * 30
        s[j + F.vz] += uz * body * dt * 30
      }
      if (run && up < 1.9) {
        const pull = run * (1 - smooth(0.7, 1.7, d)) * dt * 3.4
        s[j + F.vx] += cat.vx * pull * 0.6
        s[j + F.vz] += cat.vz * pull * 0.6
        s[j + F.vy] += pull * 2.6
      }
      return false
    }
    if (cat.speed < 0.35 || s[j + F.calm] > 0) return false
    const reach = 0.5 + 0.42 * hash(i, 40) + run * (0.28 + 0.56 * hash(i, 41))
    if (d > reach) return false
    if (this.mode[i] === WATER) {
      s[j + F.vx] += ux * cat.speed * 0.36
      s[j + F.vz] += uz * cat.speed * 0.36
      s[j + F.calm] = 0.3
      return false
    }
    if (!lying || up > 0.9) return false
    if (hash(i, this.n) < 0.25 + run * 0.9 && run > 0.12) {
      const lift = hash(i, this.n + 3),
        side = hash(i, this.n + 5) - 0.5
      this.mode[i] = AIR
      this.gusts++
      s[j + F.age] = 0
      s[j + F.calm] = 0.9
      // It starts from between the blades its feet have bent down.
      s[j + 1] -= s[j + F.phase] * (1 - smooth(0.55, 1.05, d))
      s[j + F.vy] = (3.7 + 4.4 * lift) * (0.45 + 0.55 * run)
      s[j + F.vx] = cat.vx * (0.3 + 0.35 * lift) + ux * 1.3 - cat.vz * side * 0.3
      s[j + F.vz] = cat.vz * (0.3 + 0.35 * lift) + uz * 1.3 + cat.vx * side * 0.3
      s[j + F.phase] = lift * tau
      return true
    }
    // Paws push them aside without a jump.
    const push = Math.min(2, cat.speed)
    s[j + F.vx] += cat.vx * 0.22 + ux * push * 0.42
    s[j + F.vz] += cat.vz * 0.22 + uz * push * 0.42
    s[j + F.calm] = 0.45
    s[j + F.age] = Math.min(s[j + F.age], 0.4)
    return false
  }
}
