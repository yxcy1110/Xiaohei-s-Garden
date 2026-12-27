// The fruit of the tree at the corner of the house: 小金果, a soft, stoneless
// fruit that grows in this garden only. This module owns every windfall from
// the twig to the last bite, on the 60 Hz clock and without WebGL.
//
// One fruit is one seat of fruit-seats.mjs. Falling moves that very fruit, so
// the crown has one less the moment there is one more in the air, and the
// tree draws both. A windfall is announced as a plain entry of the list of
// gifts (see publish); whoever eats it sets consumed=true and nothing else.
// Lengths are rig units (16 cm).
import { windAt } from '#game/world/systems/weather.mjs'
import { clamp, smooth } from '#game/world/terrain/terrain.mjs'
import { nearby } from '#game/movement/obstacles.mjs'
import { seats, hang, treeBase } from '#game/world/trees/fruit-seats.mjs'
import { roofAt } from '#game/world/courtyard/eaves.mjs'
import { MID, tiles } from '#game/world/courtyard/house-plan.mjs'
import { rack, rackSize } from '#game/world/courtyard/awning-plan.mjs'
import { K, water, height, support, onRoof, indoors, cushion, overRim, roll } from './surface.mjs'
const RATE = 60,
  dt = 1 / RATE,
  G = 21, // as in the kitten's jump
  S = Math.sin,
  C = Math.cos
export const kind = '落果'
export const mostLying = 4
// Those that would fall by winter anyway. The others keep their snow caps.
// Behind the ridge and the house a fruit would be lost over the rim, so
// only the courtyard side lets go before winter.
export const loose = seats.flatMap(([x, , z, , seed], i) =>
  seed >= hang && z > (roofAt(x, z) > -Infinity ? -80.9 : -89) ? [i] : []
)
const regrowAfter = 70,
  regrowFor = 24,
  keepsFor = 260
const trunk = { x: treeBase[0] / K, z: treeBase[2] / K, r: 2.6 / K, crown: 17 / K }

// The drying rack and fence leave a pocket behind the house that a kitten
// cannot enter. Let the bending twig give the fruit its sideways speed
// once, at release. Gravity, impacts and drag decide where it actually stops.
const edge = tiles.west.u0 / K + 0.34,
  halfRack = (rackSize.length * 0.5) / K,
  rackDepth = rackSize.depth / K
function release(f) {
  // A nearby slope already carries the fruit into the yard. Keep its first
  // contact just inside the tiles and on the courtyard side of the ridge.
  const tile = roofAt(Math.max(edge, f.x) * K, f.z * K) / K,
    fall = f.y - f.r - tile
  if (Number.isFinite(fall) && fall > 0) {
    const t = Math.sqrt((2 * fall) / G)
    if (edge - f.x < 2.7 * t) {
      f.vx = Math.max(f.vx, (edge - f.x) / t)
      f.vz = Math.max(f.vz, (MID / K + 0.4 * f.r - f.z) / t)
      return
    }
  }
  // Let outer branches shed past either end of the rack. The gap beside
  // the wall is narrower than the one beside the fence. Account for the
  // first two bounces (roughly 75% extra travel) and give the longer
  // outer twigs a little more spring so their fruit spreads out.
  const [x, , , , seed] = seats[f.seat],
    side = x < rack.x ? -1 : 1,
    dx = rack.x / K + side * C(rack.turn) * halfRack - f.x,
    dz = rack.z / K - side * S(rack.turn) * halfRack - f.z,
    margin = ((side < 0 ? -2 : 1) * rackDepth) / 3,
    run = rackDepth * (1 + seed - hang) + clamp(-side * dx, 0, rackDepth),
    t = Math.sqrt((2 * (f.y - f.r - height(f.x, f.z))) / G)
  if (dz <= 0 || !t) return
  f.vz = Math.min(7, 0.4 * f.vz + (dz + run) / (1.75 * t))
  f.vx = 0.16 * f.vx + ((dx + margin) * f.vz) / dz
}

// Ripe from summer on, plenty in autumn; blossom in spring, bare in winter.
export function ripeness(air) {
  const summer = clamp(1 - (air.spring || 0) - (air.winter || 0), 0, 1)
  return summer * (0.34 + 0.66 * (air.autumn || 0))
}
// The sway of a hanging fruit, term for term as in the shader of the tree.
export function hanging(i, air, out = {}) {
  const [x, y, z, , seed] = seats[i],
    [bx, by, bz, h] = treeBase,
    up = clamp((y - by) / h, 0, 1) ** 2 * windAt(air, bx, bz) * h,
    t = air.run,
    along = up * (0.009 + 0.008 * S(t * 0.92 + x * 0.031 + z * 0.022)),
    across = up * 0.005 * S(t * 1.31 + y * 0.083),
    g = windAt(air, x, z) * 0.07,
    q = seed * 6.28
  out.x = (x + air.windX * along - air.windZ * across + g * S(t * 1.9 + q)) / K
  out.y = (y - 0.08 * along) / K
  out.z = (z + air.windZ * along + air.windX * across + g * C(t * 1.6 + q)) / K
  return out
}
const spot = {},
  jog = {}
export class Orchard {
  constructor() {
    this.reset()
  }
  reset() {
    this.n = 0
    this.seed = 40213
    this.serial = 0
    this.due = 9
    this.next = -1 // seat that is about to let go
    this.shy = 0 // seconds until the trunk can be shaken again
    this.fruit = [] // off the twig: falling, rolling or lying
    this.empty = [] // [seat, seconds since it fell]
    this.sounds = [] // latest impacts, for the ear and for the grass
  }
  save() {
    return structuredClone({ ...this })
  }
  restore(data) {
    this.reset()
    if (data) Object.assign(this, structuredClone(data))
  }
  // Windfalls that would lie there already when this weather is entered.
  prime(air, solid) {
    this.reset()
    const ripe = ripeness(air),
      n = ripe > 0.8 ? 2 : ripe > 0.3 ? 1 : 0
    for (let k = 0; k < n; k++) {
      const f = this.drop(this.pick(), air)
      for (let i = 0; i < 60 * 9 && !f.settled; i++) this.roll(f, solid)
      f.age = 20 + 15 * k
    }
    this.sounds = []
    this.due = 7 + 9 * roll(this)
  }
  // How many still hang in the crown, unripe buds of regrowing ones aside.
  get onTree() {
    return seats.length - this.empty.length
  }
  pick() {
    const list = loose.filter(i => !this.empty.some(e => e[0] === i))
    return list.length ? list[Math.floor(roll(this) * list.length)] : -1
  }
  // The stalk gives: a short, growing shiver before the fall.
  shiver(out = {}) {
    const t = this.next < 0 ? 0 : clamp(1 - this.due / 0.5, 0, 1),
      a = 0.036 * t * S(this.n * 0.9)
    out.x = a
    out.y = -0.012 * t
    out.z = 0.7 * a
    return out
  }
  drop(i, air) {
    if (i < 0) return null
    hanging(i, air, spot)
    if (i === this.next) {
      const s = this.shiver(jog)
      spot.x += s.x
      spot.y += s.y
      spot.z += s.z
      this.next = -1
    }
    const r = seats[i][3] / K
    const f = {
      id: kind + '-' + ++this.serial,
      seat: i,
      x: spot.x,
      y: spot.y,
      z: spot.z,
      vx: (air.windX || 0) * (air.wind || 0) * 0.35,
      vy: 0,
      vz: (air.windZ || 0) * (air.wind || 0) * 0.35,
      q: [0, 0, 0, 1],
      r,
      age: 0,
      still: 0,
      settled: false,
      hits: 0,
      gone: 0
    }
    if (loose.includes(i)) release(f)
    this.fruit.push(f)
    this.empty.push([i, 0])
    return f
  }
  // The eaten one is gone in this very step, so it is never on the ground
  // and in the mouth in one picture. Its place on the tree grows again.
  take(id) {
    const n = this.fruit.length
    this.fruit = this.fruit.filter(f => f.id !== id)
    return this.fruit.length < n
  }
  // bitten: id of the fruit a mouth is on its way down to, if any.
  tick(air, cat, solid, bitten = null) {
    this.n++
    this.shy = Math.max(0, this.shy - dt)
    const ripe = ripeness(air)
    let grownUp = false,
      waiting = 0
    for (const e of this.empty) {
      if (!this.fruit.some(f => f.seat === e[0])) e[1] += dt
      if (e[1] >= regrowAfter + regrowFor) grownUp = true
    }
    if (grownUp) this.empty = this.empty.filter(e => e[1] < regrowAfter + regrowFor)
    for (const f of this.fruit) if (!f.gone) waiting++
    if (ripe > 0.3 && waiting < mostLying) {
      const wind = windAt(air, treeBase[0], treeBase[2])
      // About every forty seconds in an autumn breeze, sooner in gusts.
      let pull = ripe * ripe * (0.35 + 0.75 * wind * wind)
      if (cat) {
        const dx = cat.x - trunk.x,
          dz = cat.z - trunk.z,
          d = Math.hypot(dx, dz)
        if (d < trunk.crown) pull *= 1 + 2.4 * smooth(0.4, 3, cat.speed)
        // Bumping the stem shakes one loose at once.
        const into = -(cat.vx * dx + cat.vz * dz) / Math.max(0.1, d)
        if (d < trunk.r + 1.05 && into > 0.9 && !this.shy && ripe > 0.3) {
          this.shy = 7
          this.due = Math.min(this.due, 0.4)
        }
      }
      if (this.next >= 0) pull = 1
      this.due -= dt * pull
      if (this.due < 0.5 && this.next < 0) this.next = this.pick()
      if (this.due <= 0) {
        this.drop(this.next, air)
        this.due = 17 + 17 * roll(this)
      }
    } else this.next = -1
    for (const f of this.fruit) {
      f.age += dt
      // Old age waits for that one bite. The season and the rim do not.
      const old = f.age > keepsFor && f.id !== bitten
      if (ripe < 0.12 || old || f.gone > 0) f.gone += dt / 1.6
      if (!f.settled) this.roll(f, solid)
      else if (cat) this.nudge(f, cat)
    }
    if (this.fruit.some(f => f.gone >= 1)) this.fruit = this.fruit.filter(f => f.gone < 1)
  }
  // Brushed by a paw it rolls a little, a run kicks it further.
  nudge(f, cat) {
    const dx = f.x - cat.x,
      dz = f.z - cat.z,
      d = Math.hypot(dx, dz) || 0.001
    if (cat.speed < 1.1 || d > 0.66 + f.r || Math.abs(f.y - cat.y) > 1) return
    if (cat.vx * dx + cat.vz * dz <= 0) return
    const v = Math.min(3.2, cat.speed * 0.6)
    f.vx = (dx / d) * v
    f.vz = (dz / d) * v
    f.vy = 0.12 * v
    f.settled = false
    f.still = 0
  }
  roll(f, solid) {
    f.vy -= G * dt
    let x = f.x + f.vx * dt,
      z = f.z + f.vz * dt
    const y = f.y + f.vy * dt,
      low = f.y - f.r
    // Walls and the rise of a step send it back, posts and stems aside.
    if (indoors(x, z, f.y) || support(x, z, low) - low > 0.42) {
      const alongX = !indoors(x, f.z, f.y) && support(x, f.z, low) - low <= 0.42
      if (alongX) {
        z = f.z
        f.vz *= -0.4
      } else {
        x = f.x
        f.vx *= -0.4
        if (indoors(x, z, f.y) || support(x, z, low) - low > 0.42) {
          z = f.z
          f.vz *= -0.4
        }
      }
    }
    const base = support(x, z, low)
    if (solid && low - base < 1.2 && !onRoof(x, z, low))
      for (const [a, b, r] of nearby(solid, x, z)) {
        const dx = x - a,
          dz = z - b,
          d = Math.hypot(dx, dz),
          over = r + f.r - d
        if (over <= 0 || d < 1e-5) continue
        const nx = dx / d,
          nz = dz / d,
          into = f.vx * nx + f.vz * nz
        x += nx * Math.min(over, 0.09)
        z += nz * Math.min(over, 0.09)
        if (into < 0) {
          f.vx -= 1.4 * into * nx
          f.vz -= 1.4 * into * nz
        }
      }
    const wet = base <= water + 1e-6,
      roof = onRoof(x, z, low),
      floor = support(x, z, low) + (wet ? -0.35 * f.r : roof ? 0 : cushion(x, z) * 0.22)
    let contact = false
    if (y - f.r <= floor) {
      contact = true
      const e = 0.12,
        gx = clamp((support(x + e, z, low) - support(x - e, z, low)) / (2 * e), -0.9, 0.9),
        gz = clamp((support(x, z + e, low) - support(x, z - e, low)) / (2 * e), -0.9, 0.9),
        l = 1 / Math.hypot(gx, 1, gz),
        nx = -gx * l,
        nz = -gz * l,
        into = f.vx * nx + f.vy * l + f.vz * nz
      if (into < 0) {
        const hard = -into,
          bounce = hard > 0.95 ? (wet ? 0.1 : roof ? 0.26 : cushion(x, z) > 0.1 ? 0.34 : 0.44) : 0
        f.vx -= (1 + bounce) * into * nx
        f.vy -= (1 + bounce) * into * l
        f.vz -= (1 + bounce) * into * nz
        if (hard > 1.1) {
          f.hits++
          const keep = 0.8
          f.vx *= keep
          f.vz *= keep
          this.sounds.push({
            id: f.id,
            tick: this.n,
            x,
            y: floor,
            z,
            speed: hard,
            on: wet ? '水' : roof ? '瓦' : cushion(x, z) > 0.1 ? '草' : '石'
          })
          if (this.sounds.length > 8) this.sounds.shift()
        }
      }
      // Rolling drag: tiles rattle, grass holds, slabs let it run.
      const drag = wet ? 2.6 : roof ? 6.6 : cushion(x, z) > 0.1 ? 4.2 : 3.2,
        v = Math.hypot(f.vx, f.vz),
        slower = Math.max(0, v - drag * dt) / Math.max(v, 1e-6)
      f.vx *= slower
      f.vz *= slower
    }
    // It turns with the way it covers, in the air as well.
    const dx = x - f.x,
      dz = z - f.z,
      way = Math.hypot(dx, dz)
    if (way > 1e-6) spin(f.q, dz / way, -dx / way, way / f.r)
    f.x = x
    f.z = z
    f.y = contact ? floor + f.r : y
    const v = Math.hypot(f.vx, f.vz)
    f.still = contact && v < 0.09 && Math.abs(f.vy) < 0.6 ? f.still + dt : 0
    if (f.still > 0.12) {
      f.settled = true
      f.vx = f.vy = f.vz = 0
    }
    if (overRim(x, z) && !f.gone) f.gone = 1e-4
  }
  // Shares the windfalls with the list everybody reads. Entries carry the
  // stable id; only their place is refreshed, and only consumed is read.
  publish(list) {
    for (let i = list.length - 1; i >= 0; i--) {
      const g = list[i]
      if (g.source !== 'tree') continue
      const f = this.fruit.find(q => q.id === g.id)
      if (f && g.consumed) this.take(g.id)
      if (!f || f.gone || g.consumed) list.splice(i, 1)
    }
    for (const f of this.fruit) {
      if (f.gone) continue
      let g = list.find(q => q.id === f.id)
      if (!g) {
        g = { id: f.id, kind, source: 'tree', x: 0, y: 0, z: 0, age: 0, settled: false, consumed: false }
        list.push(g)
      }
      g.x = f.x
      g.z = f.z
      g.y = support(f.x, f.z, f.y)
      g.r = f.r
      g.lift = Math.max(0, f.y - f.r - g.y)
      g.age = f.age
      g.settled = f.settled
    }
  }
  // Share of its size a seat shows on the twig, 0 while its fruit is off.
  grown(i) {
    const e = this.empty.find(q => q[0] === i)
    return e ? smooth(regrowAfter, regrowAfter + regrowFor, e[1]) : 1
  }
}
// Multiply an orientation by a turn about a level axis (x, 0, z).
function spin(q, x, z, angle) {
  const s = S(angle / 2),
    c = C(angle / 2),
    a = x * s,
    b = z * s,
    [qx, qy, qz, qw] = q
  const X = c * qx + a * qw - b * qy,
    Y = c * qy + b * qx - a * qz,
    Z = c * qz + b * qw + a * qy,
    W = c * qw - a * qx - b * qz,
    l = 1 / Math.hypot(X, Y, Z, W)
  q[0] = X * l
  q[1] = Y * l
  q[2] = Z * l
  q[3] = W * l
}
