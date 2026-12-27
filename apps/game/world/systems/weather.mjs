import { DT } from '#core/time.mjs'
// All motion uses the same fixed clock. An unwrapped gust travel
// coordinate avoids discontinuities when the user turns the wind dial.
import { mix, smooth } from '#game/world/terrain/land.mjs'
import {
  dawnAt,
  flow,
  hazeFor,
  hourFor,
  lampsFor,
  nightAt,
  passHour,
  sunsetFor,
  timeFor,
  times,
  turnHour,
  waitsAtDusk
} from './daypart.mjs'
export { flow, times }
export const skies = {
  晴夏: [0.22, 0, 0, 0, 0.09, 0],
  云涌: [0.71, 0, 0, 0, 0.24, 0],
  山雨: [0.96, 0.87, 0, 0, 0.62, 0],
  夕照: [0.285, 0, 0, 0, 0.24, 1],
  金秋: [0.31, 0, 0, 1, 0.15, 0.19],
  初雪: [0.64, 0, 1, 0, 0.44, 0.05],
  晨雾: [0.56, 0, 0, 0, 0.87, 0.12]
}
const props = ['cover', 'rain', 'snow', 'autumn', 'mist', 'sunset']
export const seasons = ['随天气', '春', '夏', '秋', '冬']
// Two skies bring a season of their own, whatever is chosen beside them.
export const ownSeason = { 初雪: '冬', 金秋: '秋' }
// The flow of the year is a ring as well, from summer 0 to spring 3. A season
// takes this many seconds and shares its first and last tenth with its
// neighbours. The weather takes 119 s and a day 105 s. No two of the three keep
// step, so it rains at noon as well as at night, and every season sees it all.
const year = ['夏', '秋', '冬', '春'],
  fade = 0.1
export const seasonLength = 126
export function seasonFor(preset, season = '随天气', at = 0) {
  if (ownSeason[preset]) return ownSeason[preset]
  if (season === flow) return year[Math.floor(at)]
  return season === '随天气' ? '夏' : season
}
// Where a season is complete for the first time.
const seasonStart = season => year.indexOf(season) + fade
// How much of it there is. Two neighbours always add up to one.
function shareAt(at, season) {
  const t = (at - seasonStart(season) + 2 * fade + 4) % 4
  return smooth(0, 2 * fade, t) * smooth(1 + 2 * fade, 1, t)
}
function ease(value, target, rate) {
  if (rate === 1 || Math.abs(value - target) < 0.00004) return target
  return mix(value, target, rate)
}
function surfaceWater(air, dt, hard) {
  const melt = air.snowPack * (1 - air.winter)
  const wet = Math.min(1, air.rain * 1.17 + 0.86 * melt)
  const cover = Math.min(1, air.snow * 1.16) * air.winter
  const settle = wet > air.wetness ? 1.07 : 0.073 + 0.037 * air.wind
  // Snow persists on cold days. A thaw wets the ground before it dries.
  const flake = cover > air.snowPack ? 0.55 : 0.026 + 0.28 * (1 - air.winter) + 0.19 * air.rain
  air.wetness = hard ? Math.min(1, air.rain * 1.17) : ease(air.wetness, wet, 1 - Math.exp(-dt * settle))
  air.snowPack = hard ? cover : ease(air.snowPack, cover, 1 - Math.exp(-dt * flake))
}
// Bounded advection, shared with rain inclination and the shelter lookup.
const limit = 1.24,
  halfPower = 1.58
export const airPace = wind => (limit * wind) / (halfPower + wind)
export const airPaceGLSL =
  'vec2 airPace(){return groundWind.xy*(' + limit + '*groundWind.z/(' + halfPower + '+groundWind.z));}'
// What an Environment by itself starts with, and what a file means that leaves
// an entry out. Old takes depend on it.
export const windDefault = {
  preset: '晴夏',
  power: 0.86,
  direction: 23,
  cycle: false,
  season: '随天气',
  time: '随天气'
}
// What the page opens with: weather, year and day all flow, each for itself,
// from a clear summer noon on.
export const openingClimate = { ...windDefault, cycle: true, season: flow, time: flow }
export function isClimate(c) {
  return (
    c &&
    Object.hasOwn(skies, c.preset) &&
    (c.season === undefined || c.season === flow || seasons.includes(c.season)) &&
    (c.time === undefined || c.time === flow || times.includes(c.time)) &&
    Number.isFinite(c.power) &&
    c.power >= 0 &&
    c.power <= 2.2 &&
    Number.isFinite(c.direction) &&
    Math.abs(c.direction) <= 360 &&
    typeof c.cycle === 'boolean'
  )
}
export class Weather {
  constructor(o = windDefault) {
    this.reset(o)
  }
  reset(o = this.options) {
    this.elapsed = 0
    this.run = 0
    this.driftX = 0
    this.driftZ = 0
    this.wind = 0
    this.vector = 0
    // Where the flows begin. The first update moves both to a chosen place.
    this.year = seasonStart('夏')
    this.hour = hourFor(windDefault.preset, flow)
    this.options = { ...windDefault }
    this.wetness = 0
    this.snowPack = 0
    this.change(o, true)
  }
  change(args, immediate = false) {
    const next = { ...this.options, ...args }
    if (!isClimate(next)) return false
    if (immediate || !next.cycle || !this.options?.cycle) {
      this.mark = this.elapsed
      this.preset = next.preset
    }
    this.options = next
    if (immediate) this.update(0, true)
    return true
  }
  update(dt = DT, hard = false) {
    const o = this.options
    this.elapsed += dt
    const t = this.elapsed
    // A short weather front of its own. Year and day don't follow it.
    if (o.cycle) {
      const loop = (t - this.mark) % 119
      const seq = ['晴夏', '云涌', '山雨', '晨雾', '晴夏', '夕照']
      this.preset = seq[loop < 23 ? 0 : loop < 41 ? 1 : loop < 63 ? 2 : loop < 76 ? 3 : loop < 101 ? 4 : 5]
    }
    const values = skies[this.preset]
    // The year waits while a sky with a season of its own is out. Both places
    // are only moved here and never in change(), so several choices between two
    // steps come to the same as the last of them, live and in a replay.
    const flows = o.season === flow && !ownSeason[this.preset]
    if (flows) this.year = (this.year + dt / seasonLength) % 4
    this.season = seasonFor(this.preset, o.season, this.year)
    // A chosen season is complete at once, and that is where the flow goes on.
    if (!flows && shareAt(this.year, this.season) < 1) this.year = seasonStart(this.season)
    if (o.time === flow && !waitsAtDusk(o)) this.hour = passHour(this.hour, dt)
    else {
      const hour = hourFor(this.preset, o.time)
      this.hour = hard ? hour : turnHour(this.hour, hour, dt)
    }
    this.time = timeFor(this.preset, o.time, this.hour)
    const rate = hard ? 1 : 1 - Math.exp(-dt * (o.cycle ? 0.376 : 1.62))
    for (let i = 0; i < props.length; i++) {
      const key = props[i]
      const target =
        key === 'autumn'
          ? this.share('秋', flows)
          : key === 'sunset'
            ? sunsetFor(values, this.hour, o.time)
            : values[i]
      const factor = key === 'rain' || key === 'snow' ? rate * 0.779 : rate
      this[key] = hard ? target : ease(this[key], target, factor)
    }
    this.winter = ease(this.winter, this.share('冬', flows), rate)
    this.spring = ease(this.spring, this.share('春', flows), rate)
    const dir = (o.direction * Math.PI) / 180,
      a = dir - this.vector
    this.vector += Math.atan2(Math.sin(a), Math.cos(a)) * (hard ? 1 : 1 - Math.exp(-dt * 3.6))
    const angle = this.vector + 0.038 * Math.sin(t * 0.49) + 0.05 * Math.sin(t * 0.205 + 1.34)
    this.windX = Math.cos(angle)
    this.windZ = Math.sin(angle)
    const push = smooth(
      -0.45,
      0.91,
      0.59 * Math.sin(t * 1.57 + 0.6 * Math.sin(t * 0.38)) + 0.41 * Math.cos(t * 0.644)
    )
    this.gust = push
    const target = Math.min(2.2, o.power * (0.74 + 0.44 * push + 0.4 * this.rain + 0.12 * this.snow))
    this.wind = hard ? target : mix(this.wind, target, 1 - Math.exp(-dt * 5.2))
    if (this.wind < 0.001) this.wind = 0
    // Integrated transport, common to petals, shrubs, ground and cloth.
    // Bound advection speed even when rain boosts an already strong gust.
    const travel = dt * airPace(this.wind)
    this.run += dt * this.wind * 0.79
    this.driftX += this.windX * travel
    this.driftZ += this.windZ * travel
    surfaceWater(this, dt, hard)
    this.daylight(dt, hard)
    this.sun = Math.max(
      0.09,
      1 - this.rain * 0.57 - this.snow * 0.3 - 0.055 * this.winter - this.mist * 0.38 - this.cover * 0.17
    )
    return this
  }
  // A chosen season is there as a whole, the flowing year fades between two.
  share(season, flows) {
    return flows ? shareAt(this.year, season) : +(this.season === season)
  }
  // Hour, lamps and ground fog. None of them feeds back into the weather.
  daylight(dt, hard) {
    this.dawn = dawnAt(this.hour)
    this.night = nightAt(this.hour)
    this.glow = ease(this.glow, lampsFor(this), hard ? 1 : 1 - Math.exp(-dt * 0.9))
    this.haze = ease(this.haze, hazeFor(this), hard ? 1 : 1 - Math.exp(-dt * 0.7))
  }
  save() {
    return structuredClone({ ...this })
  }
  restore(state) {
    Object.assign(this, structuredClone(state))
    // A state from before the year flowed doesn't take over the one of this visit.
    if (state.year === undefined) this.year = seasonStart(seasonFor(this.preset, this.options.season))
    // A state from before the hours: the lamps stand where they would by now.
    if (state.hour === undefined) {
      this.time = timeFor(this.preset, this.options.time)
      this.hour = hourFor(this.preset, this.options.time)
      this.daylight(0, true)
    }
  }
}
export function windAt(env, x, z) {
  const u = x - env.driftX * 5.6,
    v = z - env.driftZ * 5.6
  const a =
    0.48 * Math.sin(u * 0.403 + v * 0.166) +
    0.33 * Math.sin(v * 0.49 - u * 0.136) +
    0.19 * Math.sin(0.762 * u + 0.678 * v)
  return env.wind * (0.57 + 0.79 * smooth(-0.83, 0.91, a))
}
export const directionName = a =>
  ['东', '东南', '南', '西南', '西', '西北', '北', '东北'][(Math.round(a / 45) + 8) % 8]
export const renderLooks = ['澄光', '夏日手绘', '赛璐璐', '水彩', '绘本']
export const gustGLSL = `
 uniform vec4 groundWind; // velocity direction, amplitude, wind time
 uniform vec4 weatherPass; // cloud cover, rain, snow, autumn
 uniform vec4 climateState; // wet surfaces, snow cover, spring, winter
 uniform vec4 renderBudget; // vegetation detail, light, particle density, reflections
 uniform vec4 airDrift; // planar wind travel, seconds, sunset
 float windStrength(vec2 x){
  vec2 a=x-airDrift.xy*5.6;
  float f=.48*sin(dot(a,vec2(.403,.166)))+.33*sin(dot(a,vec2(-.136,.49)))+.19*sin(dot(a,vec2(.762,.678)));
  return groundWind.z*(.57+.79*smoothstep(-.83,.91,f));
 }
 float cloudField(vec2 x){
  vec2 a=x-airDrift.xy*2.66;
  float v=.49*sin(dot(a,vec2(.117,.062)))+.28*cos(dot(a,vec2(-.079,.116)))+.175*sin(dot(a,vec2(.213,.167)))+.068*sin(dot(a,vec2(.321,-.153)));
  return smoothstep(.49-weatherPass.x*.718,.936-weatherPass.x*.697,v);
 }
 float flutter(vec2 x){
  vec2 p=x-airDrift.xy*5.6;
  return .62*sin(dot(p,vec2(.71,-.624)))+.38*sin(dot(p,vec2(.41,.89))+.58*sin(x.x+x.y));
 }
 vec3 summerLight(vec3 c,vec2 x){
  float cloudy=cloudField(x);
  c*=mix(vec3(1.),vec3(.398,.559,.774),cloudy*(.23+.77*smoothstep(.2,.69,weatherPass.x))*(1.-.68*weatherPass.y));
  c*=mix(vec3(1.),vec3(.82,.88,.945),weatherPass.y);
  return c;
 }
`
export function weatherUniforms(T) {
  const a = {
    climateState: { value: new T.Vector4() },
    renderBudget: { value: new T.Vector4(1, 1, 1, 1) },
    groundWind: { value: new T.Vector4() },
    weatherPass: { value: new T.Vector4() },
    airDrift: { value: new T.Vector4() }
  }
  const sync = env => {
    a.climateState.value.set(env.wetness, env.snowPack, env.spring, env.winter)
    a.groundWind.value.set(env.windX, env.windZ, env.wind, env.run)
    a.weatherPass.value.set(env.cover, env.rain, env.snow, env.autumn)
    a.airDrift.value.set(env.driftX, env.driftZ, env.elapsed, env.sunset)
  }
  return { a, sync }
}
