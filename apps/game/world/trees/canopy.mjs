// What the branches remember: how far each low bough of the red maple is
// bent, how much snow was knocked off it, and how far the leaves of the year
// have come. Integrated on the fixed clock, without WebGL and without any
// random state, so a take replays and restores exactly.
//   const canopy=new Canopy(air)
//   canopy.tick(k,air)                 // once per 60 Hz environment step
//   canopy.save() / canopy.restore(d)  // plain data
//   canopy.touchdowns()                // clumps that reach the ground now
//   canopy.seasons                     // fallen leaves, windfalls, shore ice
// Lengths here are rig units (16 cm); the plan below is in drawing units.
import { Vector3 } from '#three/three.module.js'
import { K } from '#game/world/terrain/units.mjs'
import { height } from '#game/world/terrain/terrain.mjs'
import { windAt } from '#game/world/systems/weather.mjs'
import { Seasons } from '#game/world/seasons/seasons.mjs'
const RATE = 60,
  dt = 1 / RATE
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const smooth = (a, b, x) => ((x = clamp((x - a) / (b - a), 0, 1)), x * x * (3 - 2 * x))

// ---- the boughs ------------------------------------------------------
// Knots of leaves the kitten can reach, standing or jumping: x, y, z of the
// knot, reach of its foliage, natural frequency in hertz. Same points as the
// clusters of willow-maple.mjs. The last one stands for the high crown,
// which only trembles along.
const plan = [
  ['低枝外梢', -45.4, 13.5, 73.2, 3.7, 1.75],
  ['低枝里梢', -34.9, 13.4, 71.5, 3.7, 1.85],
  ['低枝近侧', -36.3, 14.0, 81.8, 3.5, 2.05],
  ['低枝前梢', -44.5, 15.6, 78.7, 3.8, 1.9],
  ['后枝低梢', -18.7, 14.6, 73.0, 3.7, 1.8],
  ['中层后梢', -27.2, 16.2, 74.0, 3.8, 2.1],
  ['中层里侧', -33.0, 18.0, 76.5, 3.6, 2.3],
  ['中层外侧', -44.7, 18.0, 83.0, 3.6, 2.1],
  ['低枝上梢', -41.6, 18.8, 74.4, 3.7, 2.05],
  ['低枝中段', -40.6, 20.0, 83.0, 3.8, 2.4],
  ['后枝高梢', -14.5, 17.4, 80.0, 4.2, 2.2],
  ['树冠', -27.5, 24.0, 88.5, 11, 1.5]
]
export const crownBough = plan.length - 1
export const boughs = plan.map(([name, x, y, z, r, hz]) => {
  const p = { name, x: x / K, y: y / K, z: z / K, r: r / K, hz }
  p.clear = p.y - height(p.x, p.z) // free height under the knot
  return p
})
// Soft contact spheres of the low foliage. They never block the kitten.
export const lowBranches = boughs.filter((_, i) => i !== crownBough)
// Neighbouring knots hang on the same limbs and pass a shiver on.
const kin = []
for (let i = 0; i < crownBough; i++) {
  const a = boughs[i]
  for (let j = i + 1; j < crownBough; j++) {
    const b = boughs[j],
      d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
    if (d < 3.4) kin.push([i, j, 34 * (1 - d / 3.4)])
  }
  kin.push([i, crownBough, 3 + 1.1 * a.clear])
}
// Four boughs a point of the tree hangs on, packed for one vertex attribute:
// whole part the bough, fraction its share. Wood and leaves use the same
// function of the place, so a leaf never leaves its twig.
const packed = 0.96
export function holdAt(x, y, z) {
  const list = plan
    .map(([, a, b, c, r], i) => {
      const top = i === crownBough
      const d = Math.hypot(x - a, (y - b) * (top ? 1.5 : 1), z - c)
      return [i, top ? 0.72 * smooth(17, 5, d) * smooth(6, 14, y) : smooth(r * 2.35, r * 0.55, d)]
    })
    .filter(q => q[1] > 0.004)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
  const total = list.reduce((n, q) => n + q[1], 0),
    share = total > 1 ? 1 / total : 1
  while (list.length < 4) list.push([0, 0])
  return list.map(([i, w]) => i + w * share * packed)
}
export const holdGLSL = `
 // xyz how far the wood is bent here, w the share of snow still lying.
 vec4 tugged(vec4 hold){
  vec3 bend=vec3(0.);float left=0.,sum=0.;
  for(int i=0;i<4;i++){
   int k=int(hold[i]);float w=fract(hold[i])*${(1 / packed).toFixed(6)};
   bend+=boughShift[k].xyz*w;left+=boughShift[k].w*w;sum+=w;
  }
  return vec4(bend,left+max(0.,1.-sum));
 }`

// ---- the kitten as a few points --------------------------------------
const probes = [
  ['ear.L', 0, 1, 0],
  ['ear.R', 0, 1, 0],
  ['head', 0, 1, 0.1],
  ['head', 0, 0.2, 1],
  ['head', 1, 0.35, 0],
  ['head', -1, 0.35, 0],
  ['body', 0, 1, 0.35],
  ['body', 0, 1, -0.5],
  ['tail', 0, 0.3, -1]
]
const indices = new WeakMap(),
  point = new Vector3()
function touching(k) {
  const rig = k.s.rig
  let ids = indices.get(rig)
  if (!ids) {
    ids = probes.map(([name, x, y, z]) => {
      let best = -Infinity,
        id = 0
      for (const i of rig.K.regions[name]) {
        const q = rig.controlInfo[i],
          d = q.x * x + q.y * y + q.z * z
        if (d > best) {
          best = d
          id = i
        }
      }
      return id * 3
    })
    indices.set(rig, ids)
  }
  const out = []
  for (const i of ids) {
    k.g.toWorld(point.fromArray(rig.cPose, i))
    out.push(point.x, point.y, point.z)
  }
  return out
}
const middle = { x: -31.5 / K, z: 79 / K, r: 25 / K }

// ---- leaves of the year ----------------------------------------------
// leaf: 1 in full leaf, 0 bare. tender: 1 in spring. Pure function of the
// weather; the state below only walks towards it at the pace of a season.
export const foliage = air => ({ leaf: 1 - (air.winter || 0), tender: air.spring || 0 })
const pace = 1 / 4.6
const towards = (a, b, d) => a + clamp(b - a, -d, d)

// ---- debris ----------------------------------------------------------
export const eventRoom = 16
export const gravity = 21 // rig units per second squared, as in the kitten's jump
export const kinds = ['雪', '水']
// Where and when the bulk of a shaken-off heap meets the ground.
export function landing(e) {
  const floor = height(e.x, e.z, e.y),
    h = Math.max(0, e.y - floor),
    t = (e.vy + Math.sqrt(e.vy * e.vy + 2 * gravity * h)) / gravity
  return {
    tick: e.tick + Math.max(1, Math.round(t * RATE)),
    x: e.x + e.vx * t,
    y: floor,
    z: e.z + e.vz * t,
    amount: e.amount
  }
}
const count = boughs.length,
  reachMax = 0.5
export class Canopy {
  constructor(air) {
    this.seasons = new Seasons()
    this.reset(air)
  }
  reset(air) {
    this.seasons.reset()
    this.n = 0
    // Per bough: bend xyz, speed xyz, share knocked off, what hangs loose, last event.
    this.bend = new Array(count * 3).fill(0)
    this.speed = new Array(count * 3).fill(0)
    this.bare = new Array(count).fill(0)
    this.loose = new Array(count).fill(0)
    this.last = new Array(count).fill(-99)
    this.touch = 0
    this.serial = 0
    this.cat = null
    this.events = []
    this.year = { winter: 0, spring: 0, leaf: 1, tender: 0, falling: 0 }
    if (air) this.settle(air)
  }
  // Jump straight to the picture of the present weather.
  settle(air) {
    const now = foliage(air)
    this.year = { winter: air.winter, spring: air.spring, ...now, falling: 0 }
    for (let i = 0; i < count; i++) this.bend[i * 3 + 1] = -this.sag(i, air)
  }
  sag(i, air) {
    return (i === crownBough ? 0.035 : 0.17) * air.snowPack * (1 - this.bare[i])
  }
  // The leaves to draw. A weather that was switched by hand between two
  // steps is shown at once, as the sky and the ground are.
  leaves(air) {
    const y = this.year
    if (Math.abs(air.winter - y.winter) > 0.2 || Math.abs(air.spring - y.spring) > 0.2)
      return { ...foliage(air), falling: 0 }
    return y
  }
  tick(k, air) {
    this.n++
    this.season(air)
    const here = k.g.o,
      near = Math.hypot(here.x - middle.x, here.z - middle.z) < middle.r + 3
    const cat = near ? touching(k) : null,
      old = this.cat
    this.cat = cat
    this.sway(air, cat, old && cat ? old : cat)
    this.weather(air)
    this.seasons.tick(k, air)
  }
  season(air) {
    const y = this.year,
      jump = Math.abs(air.winter - y.winter) > 0.2 || Math.abs(air.spring - y.spring) > 0.2
    if (jump) {
      this.bare.fill(0)
      this.settle(air)
      return
    }
    const to = foliage(air)
    // Falling leaves drift down, new ones unfold where they grow.
    const falls = to.leaf < y.leaf - 1e-4 ? 1 : to.leaf > y.leaf + 1e-4 ? 0 : y.falling
    y.falling = towards(y.falling, falls, dt * 2.4)
    y.leaf = towards(y.leaf, to.leaf, dt * pace)
    y.tender = towards(y.tender, to.tender, dt * pace)
    y.winter = air.winter
    y.spring = air.spring
  }
  // Damped springs, pushed by soft contact with the kitten.
  sway(air, cat, old) {
    const { bend, speed } = this,
      force = new Array(count * 3).fill(0)
    for (const [i, j, s] of kin)
      for (let q = 0; q < 3; q++) {
        const f = s * (bend[j * 3 + q] - bend[i * 3 + q])
        force[i * 3 + q] += f
        force[j * 3 + q] -= f * (j === crownBough ? 0.2 : 1)
      }
    this.touch = 0
    for (let i = 0; i < count; i++) {
      const o = boughs[i],
        a = i * 3,
        w = o.hz * Math.PI * 2
      // Every point inside pushes by its depth. Weighing all of them keeps
      // the push continuous while the kitten breathes or turns its head.
      const hit = [0, 0, 0, 0, 0, 0]
      let press = 0,
        sum = 0
      if (cat && i !== crownBough) {
        const x = o.x + bend[a],
          y = o.y - 0.12 + bend[a + 1],
          z = o.z + bend[a + 2]
        for (let c = 0; c < cat.length; c += 3) {
          const dx = x - cat[c],
            dy = y - cat[c + 1],
            dz = z - cat[c + 2],
            d = Math.sqrt(dx * dx + dy * dy + dz * dz),
            deep = 1 - d / o.r
          if (deep <= 0) continue
          const l = 1 / Math.max(0.3, d),
            share = deep * deep
          let vx = (cat[c] - old[c]) * RATE,
            vy = (cat[c + 1] - old[c + 1]) * RATE,
            vz = (cat[c + 2] - old[c + 2]) * RATE
          // A teleport or a change of the support is not a blow.
          if (vx * vx + vy * vy + vz * vz > 260) vx = vy = vz = 0
          ;[dx * l, dy * l, dz * l, vx, vy, vz].forEach((q, n) => (hit[n] += q * share))
          press = Math.max(press, deep)
          sum += share
        }
        if (sum) for (let n = 0; n < 6; n++) hit[n] /= sum
      }
      const c = 0.23 * w,
        rest = -this.sag(i, air)
      for (let q = 0; q < 3; q++) {
        let f = force[a + q] - w * w * (bend[a + q] - (q === 1 ? rest : 0)) - c * speed[a + q]
        if (press) f += press * (170 * hit[q] + 26 * (hit[q + 3] - speed[a + q]))
        speed[a + q] += f * dt
      }
      if (press) {
        this.touch |= 1 << i
        // Brushed leaves lose what lies on them even when nothing swings.
        this.shed(i, air, press * Math.hypot(hit[3], hit[4], hit[5]) * 0.7)
      }
      for (let q = 0; q < 3; q++) bend[a + q] += speed[a + q] * dt
      const l = Math.hypot(bend[a], bend[a + 1], bend[a + 2])
      if (l > reachMax)
        for (let q = 0; q < 3; q++) {
          bend[a + q] *= reachMax / l
          speed[a + q] *= 0.72
        }
      const v = Math.hypot(speed[a], speed[a + 1], speed[a + 2])
      if (v < 1e-5 && l < 1e-6) for (let q = 0; q < 3; q++) speed[a + q] = 0
      this.shed(i, air, 4.2 * Math.max(0, v - 0.42))
    }
  }
  // rate: share of the lying snow (or of the drops) that lets go per second.
  shed(i, air, rate) {
    if (rate <= 0) return
    const go = (1 - this.bare[i]) * (1 - Math.exp(-rate * dt)),
      snow = air.snowPack > 0.06,
      load = snow ? air.snowPack : smooth(0.2, 0.7, air.wetness)
    this.bare[i] += go
    this.loose[i] += go * load
  }
  // Slow exchange with the weather, and loose snow that becomes an event.
  weather(air) {
    const snow = air.snowPack > 0.06,
      kind = snow ? 0 : 1
    for (let i = 0; i < count; i++) {
      const o = boughs[i]
      // Interception slows down as the bough fills, so the last tenth is the
      // slowest: about 40 s to nine tenths in the usual snowfall.
      const refill = snow ? air.snow / 17 : air.rain / 2.6 + (air.wetness < 0.12 ? 0.8 : 0)
      this.bare[i] *= Math.exp(-refill * dt)
      if (this.bare[i] < 1e-5) this.bare[i] = 0
      // Strong gusts dust the outer twigs; a thaw drips them clean.
      if (snow) {
        const gust = windAt(air, o.x * K, o.z * K)
        const thaw = 0.1 * (1 - air.winter)
        this.shed(i, air, 0.012 * gust * gust + 0.05 * Math.max(0, gust - 1.15) + thaw)
      }
      const ready = this.n - this.last[i]
      const still = Math.hypot(this.speed[i * 3], this.speed[i * 3 + 1], this.speed[i * 3 + 2]) < 0.42
      if (this.loose[i] > 0.16 ? ready < 7 : !(this.loose[i] > 0.035 && still && ready > 20)) continue
      this.emit(i, kind, this.loose[i])
      this.loose[i] = 0
    }
    // Autumn lets a leaf go where a bough is truly shaken.
    if (air.autumn > 0.5 && this.year.leaf > 0.9)
      for (let i = 0; i < crownBough; i++) {
        const v = Math.hypot(this.speed[i * 3], this.speed[i * 3 + 1], this.speed[i * 3 + 2])
        if (v < 0.8 || this.n - this.last[i] < 27) continue
        this.last[i] = this.n
        this.seasons.fall.shake(boughs[i], 0.35 * v, air)
      }
  }
  emit(i, kind, amount) {
    const o = boughs[i],
      a = i * 3,
      { bend, speed } = this
    this.last[i] = this.n
    this.events.push({
      id: this.serial++,
      tick: this.n,
      bough: i,
      kind,
      amount: Math.min(1, amount),
      x: o.x + bend[a],
      y: o.y + bend[a + 1],
      z: o.z + bend[a + 2],
      // Snow keeps part of the branch's own speed.
      vx: clamp(speed[a] * 0.55, -2.4, 2.4),
      vy: clamp(speed[a + 1] * 0.45, -1.2, 1.9),
      vz: clamp(speed[a + 2] * 0.55, -2.4, 2.4)
    })
    if (this.events.length > eventRoom) this.events.shift()
  }
  // Snow heaps that reach the ground in the present step, for the turf.
  touchdowns() {
    const out = []
    for (const e of this.events) {
      if (e.kind || this.n - e.tick > 90 || e.amount < 0.05) continue
      const l = landing(e)
      if (l.tick === this.n) out.push(l)
    }
    // A windfall dents the grass as well.
    const { orchard } = this.seasons
    for (const s of orchard.sounds)
      if (s.tick === orchard.n && s.on === '草')
        out.push({ x: s.x, z: s.z, amount: clamp(s.speed / 12, 0.2, 0.8) })
    return out
  }
  save() {
    const { seasons, ...own } = this
    return { ...structuredClone(own), seasons: seasons.save() }
  }
  restore(data, air) {
    this.reset(air)
    if (!data) return this.seasons.restore(null, air)
    const { seasons, ...own } = data
    Object.assign(this, structuredClone(own))
    this.seasons.restore(seasons, air)
  }
}
