// How loud each bed of the valley should be from where the ear is, and when a
// bird or a drop speaks up. Reads the weather and the site plan, eight times a
// second. Scene units. Fields that other branches add to the sky are optional.
import { K } from '#game/world/terrain/units.mjs'
import { inArch } from '#game/world/terrain/terrain.mjs'
import { farShore, nearShore } from '#game/world/terrain/valley.mjs'
import { eaveDrips } from '#game/world/courtyard/eaves.mjs'
import { arrive } from './hearing.mjs'
const { exp, max, min, sqrt } = Math
const smooth = (a, b, x) => ((x = min(1, max(0, (x - a) / (b - a)))), x * x * (3 - 2 * x))

const falls = [
  [98.96, 6, -59.72],
  [88.28, 0, -54.11]
]
const bamboo = [66, 12, -82]
const crowns = [
  [45, 17, 42],
  [-31.5, 18, 79]
]
const perches = [
  [-27.5, 27, 88.5],
  [45, 22, 42],
  [66, 17, -82],
  [18, 31, -84]
]
// Running water belongs to its bank: clear beside it, a hint a few leaps
// away, gone on the slope and behind the house.
const shore = (d, near, fade) => exp(-max(0, d - near) / fade)
export const beds = ['溪流', '跌水', '竹风', '柳风', '雨幕', '瓦雨', '夜虫']

export class Surroundings {
  constructor(chance = Math.random) {
    this.chance = chance
    this.levels = beds.map(id => ({ id, gain: 0, pan: 0, tone: 15000 }))
    this.echo = 0
    this.wait = 0
    this.bird = 4
    this.drop = 0.5
    this.stem = 5
    this.drips = eaveDrips().filter(p => p.eave !== '正屋后檐')
    const middle = this.drips.reduce((a, p) => [a[0] + p.x, a[1] + p.z], [0, 0])
    this.roof = [middle[0] / this.drips.length, 22, middle[1] / this.drips.length]
    this.at = { gain: 0, pan: 0, tone: 0 }
  }
  put(i, ear, x, y, z, near, reach, level) {
    const a = this.levels[i]
    arrive(ear, x, y, z, near, reach, a)
    a.gain *= level
  }
  // say receives scene units here.
  update(delta, ear, env, cat, say) {
    this.chatter(delta, ear, env, say)
    if ((this.wait -= delta) > 0) return false
    this.wait = 0.125
    const { air } = env,
      { levels } = this,
      night = air.night ?? 0,
      frost = air.winter ?? 0,
      hush = 1 - 0.3 * air.snowPack,
      under = inArch(cat.x, cat.z, cat.y) ? 1 : 0,
      back = 1 - 0.3 * ear.wide,
      blow = smooth(0.12, 1.5, air.wind * (0.62 + 0.55 * air.gust))
    this.echo += (under - this.echo) * 0.35

    // Mostly the kitten's own distance, so turning the camera does not turn
    // the brook up. From above the whole tray keeps a trace of it.
    const px = cat.x + (ear.x - cat.x) * 0.35,
      py = cat.y + (ear.y - cat.y) * 0.35,
      pz = cat.z + (ear.z - cat.z) * 0.35
    const x = min(94, max(-104, px)),
      z = min(nearShore(x), max(farShore(x), pz)),
      far = sqrt((px - x) ** 2 + (py + 0.28) ** 2 + (pz - z) ** 2)
    this.put(0, ear, x, -0.28, z, 1e4, 1, hush * (1 - 0.55 * frost))
    levels[0].gain *= shore(far, 5, 7.5) * (1 - ear.wide) + 0.12 * ear.wide
    const fx = (falls[0][0] + falls[1][0]) / 2,
      fz = (falls[0][2] + falls[1][2]) / 2
    this.put(1, ear, fx, 3, fz, 1e4, 1, 1 - 0.55 * frost)
    levels[1].gain *= shore(sqrt((px - fx) ** 2 + (pz - fz) ** 2), 11, 16) * (1 - ear.wide) + 0.08 * ear.wide
    this.put(2, ear, bamboo[0], bamboo[1], bamboo[2], 20, 44, back * blow * hush)
    // One bed for the soft-leaved trees. It leans to the nearer crown.
    let sum = 0,
      u = 0,
      v = 0
    for (const [p, , q] of crowns) {
      const w = 1 / (60 + (p - ear.x) ** 2 + (q - ear.z) ** 2)
      sum += w
      u += w * p
      v += w * q
    }
    this.put(3, ear, u / sum, 17, v / sum, 18, 42, back * blow * hush * (1 - 0.85 * frost))

    const wet = air.rain ** 0.7
    levels[4].gain = back * wet * (1 - 0.5 * this.echo)
    levels[4].pan = 0
    levels[4].tone = 9000 * (1 - 0.72 * this.echo) * (1 - 0.35 * ear.wide)
    this.put(5, ear, this.roof[0], this.roof[1], this.roof[2], 26, 34, back * wet)

    // Crickets need a warm, dry evening and somebody quiet nearby.
    const dusk = max(night, 0.5 * (air.sunset ?? 0)),
      warm = (1 - frost) * (1 - 0.6 * (air.spring ?? 0))
    levels[6].gain = back * dusk * warm * (1 - min(1, air.rain * 1.7)) * (0.6 + 0.4 * smooth(10, 50, ear.z))
    levels[6].pan = 0
    levels[6].tone = 7000
    for (let i = 0; i < 4; i++) levels[i].tone *= 1 - 0.45 * air.snowPack
    return true
  }
  chatter(delta, ear, env, say) {
    const { air } = env,
      r = this.chance,
      day = (1 - (air.night ?? 0)) * max(0, 1 - 1.5 * air.rain) * (1 - 0.6 * air.snow) * (1 - 0.35 * air.mist)
    this.bird -= delta * day * (1 + 0.8 * (air.dawn ?? 0))
    if (this.bird <= 0) {
      this.bird = 9 + 17 * r()
      const p = perches[Math.floor(r() * perches.length)],
        u = r()
      say(
        air.winter > 0.4 || u < 0.45 ? '麻雀' : u < 0.75 ? '山雀' : '画眉',
        p[0],
        p[1],
        p[2],
        0.6 + 0.4 * r()
      )
    }
    // Drops keep falling from the tiles for a while after the rain.
    const runoff = max(0.9 * air.rain, 0.7 * smooth(0.12, 0.7, air.wetness)) * (1 - air.snow)
    if (runoff > 0.03 && (this.drop -= delta * runoff) <= 0) {
      this.drop = 0.16 + 0.5 * r()
      let best = null,
        d = 2600
      for (let i = 0; i < 3; i++) {
        const p = this.drips[Math.floor(r() * this.drips.length)],
          q = (p.x - ear.x) ** 2 + (p.z - ear.z) ** 2
        if (q < d) {
          d = q
          best = p
        }
      }
      if (best) say('檐滴', best.x, best.land, best.z, 0.45 + 0.55 * r())
    }
    const push = air.wind * air.gust
    if (push > 0.7 && (this.stem -= delta * push) <= 0) {
      this.stem = 5 + 11 * r()
      say('竹碰', bamboo[0], bamboo[1], bamboo[2], 0.5 + 0.5 * r())
    }
  }
}
export const catAt = (o, out) => {
  out.x = o.x * K
  out.y = o.y * K
  out.z = o.z * K
  return out
}
