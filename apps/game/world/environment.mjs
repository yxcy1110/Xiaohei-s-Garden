import { freshMotion, stepMotion } from '#game/world/systems/contact-motion.mjs'
import { Life } from '#game/life/life.mjs'
import { swatOffers } from '#game/life/offers.mjs'
import { kneadClip } from '#game/life/knead.mjs'
import { HZ } from '#core/time.mjs'
import { seedBuddy, stepBuddy } from '#game/world/fauna/buddy.mjs'
import { koiSpawn, koiStir, koiSwim } from '#game/world/water/quay-motion.mjs'
// 120 Hz contacts, 60 Hz local turf and water integration. These modules
// have no WebGL dependency and may be run, recorded and restored headlessly.
import { Vector3 } from '#three/three.module.js'
import { height, water, dist, clamp, smooth, bank, blocks } from '#game/world/terrain/terrain.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { advance, hatch } from '#game/world/fauna/butterfly-flight.mjs'
import { Weather } from '#game/world/systems/weather.mjs'
import { MistField } from '#game/world/systems/mist-field.mjs'
import { TurfField } from '#game/world/systems/turf-field.mjs'
import { WaveField } from '#game/world/systems/wave-field.mjs'
import { Canopy } from '#game/world/trees/canopy.mjs'
const temp = new Vector3()
const fingers = ['FL', 'FR', 'HL', 'HR']
// Butterflies sleep in the grass at night, where they also sit out the rain.
const roost = {}
function abed(air) {
  if (!(air.night > 0)) return air
  Object.assign(roost, air).rain = Math.max(air.rain, 0.7 * air.night)
  return roost
}
function fresh() {
  return { n: 0, last: null, strike: 0, rain: 0, pads: [null, null, null, null], events: [], seed: 12361 }
}
export class Environment {
  constructor() {
    this.air = new Weather()
    this.life = new Life()
    this.turf = new TurfField()
    this.waves = new WaveField()
    this.disturb = this.waves.impact.bind(this.waves)
    this.mist = new MistField()
    this.canopy = new Canopy()
    this.reset()
  }
  reset() {
    this.life.reset(this.life.start())
    this.koi = koiSpawn()
    this.butterflies = hatch(this.air)
    this.buddy = seedBuddy(this.buddy?.mode)
    this.sights = [...this.butterflies, this.buddy]
    this.grain?.reset()
    this.turf.reset()
    this.waves.reset()
    this.mist.reset()
    this.canopy.reset(this.air)
    this.memo = fresh()
    this.motion = freshMotion()
  }
  save() {
    return {
      life: this.life.save(),
      motion: structuredClone(this.motion),
      buddy: structuredClone(this.buddy),
      koi: structuredClone(this.koi),
      butterflies: structuredClone(this.butterflies),
      grain: this.grain?.save(),
      air: this.air.save(),
      turf: this.turf.save(),
      waves: this.waves.save(),
      mist: this.mist.save(),
      canopy: this.canopy.save(),
      memo: structuredClone(this.memo)
    }
  }
  restore(data) {
    this.life.restore(data.life)
    this.motion = structuredClone(data.motion || freshMotion())
    this.koi = structuredClone(data.koi || koiSpawn())
    this.butterflies = structuredClone(data.butterflies || hatch())
    this.buddy = structuredClone(data.buddy || seedBuddy())
    this.sights = [...this.butterflies, this.buddy]
    this.grain?.restore(data.grain)
    this.air.restore(data.air)
    this.turf.restore(data.turf)
    this.waves.restore(data.waves)
    this.mist.restore(data.mist)
    this.canopy.restore(data.canopy, this.air)
    this.memo = structuredClone(data.memo)
  }
  seed() {
    const q = this.memo
    return (q.seed = (Math.imul(1664525, q.seed) + 1013904223) >>> 0) / 4294967296
  }
  tick(k, st) {
    const { g, s } = k,
      { air, turf, waves, memo: q } = this
    air.update()
    if (st.id === '连环拍') swatOffers(this.life.q, k, st)
    stepBuddy(this.buddy, k, st)
    stepMotion(this.motion, g.o.x, g.o.y + s.body.h + (st.p['travel.height'] || 0), g.o.z, this.disturb)
    if (++q.n % 2) return
    const x = g.o.x,
      z = g.o.z,
      b = s.body,
      y = g.o.y + b.h
    const h = height(x, z, g.o.y),
      shore = bank(x, z),
      near = shore < 10.6,
      wet = h < water - 0.009
    turf.center(x, z)
    const { last } = q
    const vx = last ? clamp((x - last.x) * 60, -7, 7) : 0
    const vz = last ? clamp((z - last.z) * 60, -7, 7) : 0
    const high = y
    const vy = last ? clamp((high - last.high) * 60, -8, 8) : 0
    const speed = dist(vx, vz),
      press = smooth(0.87, 0.31, high - h)
    const cat = { x: x * K, y: y * K, z: z * K, speed: speed * K }
    advance(this.butterflies, abed(air), { x, y, z, speed })
    koiSwim(this.koi, air, cat)
    this.grain?.tick(cat, q.n / HZ)
    const moving = st.id === '游泳',
      inWater = wet && high < water + 0.069
    const dx = vx * 0.159,
      dz = vz * 0.159
    if (near) {
      waves.center(x, z)
      koiStir(this.koi, (a, b, r, f, h) => waves.impact(a / K, b / K, Math.max(0.26, r / K), f / K, h))
      const t = air.elapsed
      if (dist(x - 88.28 / K, z + 54.11 / K) < 9.1) {
        for (let i = 0; i < 3; i++)
          waves.impact(
            (86.6 + i * 1.62 + 0.3 * Math.sin(t * 8.52 + i)) / K,
            (-54.8 + i * 0.81 + 0.32 * Math.cos(t * 4 + i)) / K,
            0.508,
            -0.109 - 0.16 * Math.sin(t * 5.39 + i),
            0.096
          )
      }
    } else if (shore < 17) waves.approach(x, z)
    const impulse = (u, v, r, amount, foam, emit = false) => {
      waves.impact(u, v, r, amount, foam)
      if (emit) {
        q.events.push({ tick: q.n, x: u, z: v, foam, vy: Math.abs(amount) })
        if (q.events.length > 16) q.events.shift()
      }
    }
    if (!wet && press && blocks(x, z) === -Infinity) {
      const a = st.yaw,
        down = smooth(0.33, -0.19, high - h + (st.p['action.chest'] || 0))
      const swift = smooth(1.6, 7.2, speed)
      const torso = 0.98 + 0.176 * down + 0.187 * swift
      turf.stamp(x, z, torso, press * (0.42 + 0.411 * down + 0.158 * swift), dx, dz)
      if (down > 0.1) {
        const u = x + Math.sin(a) * 0.413,
          v = z + Math.cos(a) * 0.413
        turf.stamp(u, v, 1.024 + 0.124 * down, 0.77 * down * press, dx, dz)
      }
      if (st.id === kneadClip) {
        // A bed is trodden in front of the chest, wider and flatter with every push.
        // The blades that hid the paws at first have given way by the second round.
        const trodden = smooth(6, 44, st.t)
        turf.stamp(
          x + Math.sin(a) * 0.72,
          z + Math.cos(a) * 0.72,
          0.72 + 0.4 * trodden,
          press * (0.5 + 0.46 * trodden),
          0,
          0
        )
      }
    }
    if (near && inWater) {
      const entry = last && !last.inWater
      if (entry || st.splash > q.strike + 0.119) {
        const impact = Math.min(2.43, 0.81 + 0.33 * Math.max(0, -vy) + speed * 0.12 + 0.46 * st.splash)
        impulse(x, z, 1.06, -impact, 0.86, true)
      }
      if (moving && b.h < 0.33) {
        const a = st.yaw,
          ux = Math.sin(a),
          uz = Math.cos(a)
        // A bow wave and two different pressure maxima behind the flanks.
        const w = Math.min(0.42, 0.029 + speed * 0.165)
        impulse(x + ux * 0.65, z + uz * 0.65, 0.773, w, 0.003 * speed)
        for (const s of [-1, 1]) {
          const u = x - ux * 0.39 + s * 0.537 * uz,
            v = z - uz * 0.39 - s * 0.537 * ux
          impulse(u, v, 0.72, -w * 1.18, 0.006 * speed)
        }
      }
    }
    q.strike = st.splash || 0
    // Fog parts at the chest and the paws. Nothing is worked out without any.
    const mist = air.haze > 0.015 ? this.mist : null
    if (mist) {
      const deep = smooth(2.3, 0.75, high - Math.max(h, water))
      mist.center(x, z)
      mist.stir(x + 0.34 * Math.sin(st.yaw), z + 0.34 * Math.cos(st.yaw), 1.02, vx, vz, deep, true)
      mist.stir(x - 0.42 * Math.sin(st.yaw), z - 0.42 * Math.cos(st.yaw), 0.86, vx, vz, 0.85 * deep, true)
    } else if (this.mist.live) this.mist.reset()
    for (let j = 0; j < 4; j++) {
      const f = b.footStats[j]
      if (!f) continue
      const p = g.toWorld(temp.set(f.x, f.y, f.z)),
        u = p.x,
        v = p.z,
        Y = p.y
      const prev = q.pads[j],
        step = prev ? clamp((Y - prev.y) * 60, -5, 5) : 0
      const local = height(u, v, g.o.y),
        load = st.p[fingers[j] + '.stance'] * 0.01
      const wt = smooth(0.452, -0.017, Y - local)
      if (mist && prev)
        mist.stir(
          u,
          v,
          0.27,
          clamp((u - prev.x) * 60, -7, 7),
          clamp((v - prev.z) * 60, -7, 7),
          0.6 * smooth(1.2, 0.2, Y - Math.max(local, water)),
          true
        )
      if (wt && local > water - 0.032 && (air.snow > 0.001 || blocks(u, v) === -Infinity)) {
        const hit = air.snow * load * smooth(0.113, 0.002, Y - local)
        turf.stamp(u, v, 0.391 + 0.081 * load, wt * (0.74 + 0.26 * load), dx, dz, hit)
      }
      if (near && local < water && Y < water + 0.064 && prev) {
        const surface = prev.y >= water && Y < water
        const pull = moving && step < -0.08 && prev.step >= -0.08
        const enter = !moving && load > 0.71 && prev.load < 0.71
        if (surface || pull || enter) {
          const force = clamp(0.91 - step * 0.41 + speed * 0.153, 0.48, 2.23)
          // Project the arm's outward stroke to the free surface. A paw
          // can still be submerged while its displaced water climbs the side.
          const gain = moving && j < 2 ? 1.38 : 1
          impulse(x + (u - x) * gain, z + (v - z) * gain, 0.593, -force, 0.417, j < 2 || surface)
        } else if (step > 0 && moving && j < 2) {
          impulse(u, v, 0.34, 0.074 * step, 0.006)
        }
      }
      q.pads[j] = { x: u, y: Y, z: v, step, load }
    }
    // Read three low samples on the detached tail, including the tip.
    const src = g.tail.active ? g.tail.best : k.r.cPose,
      offset = g.tail.active ? 0 : 3146
    for (let i = 109; i < 256; i += 61) {
      const t = g.toWorld(temp.fromArray(src, 3 * (offset + i)))
      const y = height(t.x, t.z, g.o.y)
      if (y > water - 0.01 && t.y < y + 0.615)
        turf.stamp(t.x, t.z, 0.271, smooth(0.615, 0.15, t.y - y) * 0.72, dx, dz)
      else if (near && i >= 221 && y < water && t.y < water + 0.138 && speed > 0.1)
        impulse(t.x, t.z, 0.323, -0.046 * speed, 0.008)
    }
    if (near && air.rain > 0.004) {
      q.rain += air.rain * 5.85
      while (q.rain > 1) {
        const u = x + 16 * (this.seed() - 0.5),
          v = z + 16 * (this.seed() - 0.5)
        q.rain--
        if (height(u, v) < water - 0.014) impulse(u, v, 0.304, -0.262, 0.105)
      }
    }
    const { task, toy } = this.life.q
    // Contact imprints share the same bounded, recovering field as the paws.
    if (toy && !toy.carried && toy.kind === '球') {
      const floor = height(toy.x, toy.z, toy.y)
      turf.stamp(toy.x, toy.z, 0.55, smooth(0.65, 0.22, toy.y - floor), 0, 0)
    }
    if (task?.id === '穿梭' && task.frame > 0) {
      for (const p of [task.home, task.target]) {
        const s = smooth(0, 5, task.frame) * smooth(32, 23, task.frame)
        turf.stamp(p.x, p.z, 2.27, s, 0, 0)
      }
    }
    const buddy = this.buddy
    if (buddy.visible && !buddy.flight && buddy.state !== '头顶' && dist(buddy.x - x, buddy.z - z) < 8) {
      if (buddy.wet) {
        if (near && buddy.land > 0.84) waves.impact(buddy.x, buddy.z, 0.33, -0.423, 0.06)
        else if (near) waves.impact(buddy.x, buddy.z, 0.412, -0.029 * Math.cos(buddy.lived * 5.91), 0)
      } else
        turf.stamp(
          buddy.x,
          buddy.z,
          0.674 + 0.113 * buddy.doze,
          0.894 + buddy.land * 0.106,
          0,
          0,
          0.42 * air.snow
        )
    }
    if (mist) {
      const { last: was } = buddy
      if (buddy.visible && was && dist(buddy.x - x, buddy.z - z) < 8)
        mist.stir(
          buddy.x,
          buddy.z,
          0.42,
          clamp((buddy.x - was.x) * 120, -7, 7),
          clamp((buddy.z - was.z) * 120, -7, 7),
          0.8 * smooth(1.6, 0.5, buddy.y - Math.max(height(buddy.x, buddy.z, buddy.y), water)),
          true
        )
      // Either way what was stirred above is drawn now.
      if (q.n % 4 === 0) mist.advance(air)
      else mist.show()
    }
    // Snow from the maple dents the meadow where it lands.
    this.canopy.tick(k, air)
    for (const d of this.canopy.touchdowns())
      turf.stamp(d.x, d.z, 0.2 + 0.22 * d.amount, 0.4 * d.amount, 0, 0, 0.5 * d.amount * air.snowPack)
    turf.advance(x, z, air.snow)
    if (waves.live) waves.advance()
    q.last = { x, z, y, high, inWater }
  }
}
