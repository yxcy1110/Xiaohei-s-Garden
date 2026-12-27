import { faceRest } from '#animation/expressions.mjs'
import { channel } from '#animation/motion.mjs'
import { mix, smooth } from '#game/world/terrain/land.mjs'
import { focusState, attend } from './attention.mjs'
import { lidState, startBlink, stepLids } from './lids.mjs'
export const moods = {
  自然: null,
  开心: {
    'eyes.blink': 100,
    'eyes.arc': 53,
    'eyes.light': 94,
    'mouth.open': 23,
    'mouth.curve': 48,
    'mouth.tongue': 70,
    'mouth.wide': 128
  },
  星星眼: { 'accents.stars': 100, 'gaze.size': 111, 'mouth.open': 14, 'mouth.wide': 127, 'gaze.y': 7 },
  好奇: {
    'eyes.round': 100,
    'eyes.oval': 94,
    'eyes.spacing': 15,
    'gaze.size': 83,
    'mouth.open': 12,
    'mouth.wide': 83
  },
  眨眼: {
    'eyeR.blink': 100,
    'eyes.arc': 41,
    'eyes.light': 98,
    'gaze.x': 9,
    'mouth.open': 8,
    'mouth.wide': 114
  },
  犯困: { 'eyes.lid': 57, 'eyes.angle': 23, 'gaze.y': -12, 'gaze.size': 106, 'mouth.invert': 100 },
  委屈: {
    'eyeL.tear': 88,
    'eyeR.tear': 82,
    'eyes.squint': 22,
    'eyes.lid': 24,
    'eyes.angle': -78,
    'eyes.corners': 74,
    'eyes.level': 21,
    'eyes.spacing': 33,
    'gaze.size': 87,
    'mouth.invert': 100,
    'mouth.wide': 80,
    'mouth.lift': -54
  },
  惊讶: {
    'eyes.oval': 98,
    'eyes.round': 100,
    'eyes.spacing': 22,
    'gaze.size': 46,
    'gaze.wide': 96,
    'mouth.wide': 86,
    'mouth.open': 36,
    'mouth.stretch': 37,
    'mouth.lift': -38
  },
  发懵: {
    'eyes.blank': 100,
    'eyes.squint': 61,
    'eyes.spacing': 70,
    'eyes.level': 28,
    'eyes.spread': 21,
    'eyes.span': 6,
    'eyeL.tear': 100,
    'mouth.lift': -46
  },
  使劲: {
    'eyes.blink': 100,
    'eyes.tight': 100,
    'eyes.light': 100,
    'accents.height': -45,
    'mouth.open': 5,
    'mouth.wide': 88
  }
}
export const moodKeys = Object.keys(moods)
export const faceKeys = Object.keys(faceRest)
const preset = {
  ...faceRest,
  'mouth.lift': -27,
  'mouth.follow': 100,
  'eyes.independent': 100,
  'eyes.round': 96,
  'eyes.oval': 88,
  'eyes.level': 18,
  'eyes.spacing': 10,
  'eyes.spread': 3,
  'eyes.gap': 20,
  'gaze.size': 108,
  'gaze.wide': 107
}
// How far two open eyes differ in drawing. A large change happens behind a
// blink, because its in-between shapes belong to neither expression.
const redraw = { 'eyes.squint': 1, 'eyes.spacing': 1, 'eyes.level': 1, 'eyes.blank': 1, 'gaze.size': 0.5 }
redraw['accents.stars'] = 1
const differs = (a, b) =>
  a['eyes.blink'] < 30 &&
  b['eyes.blink'] < 30 &&
  Object.entries(redraw).reduce((sum, [k, w]) => sum + w * Math.abs(a[k] - b[k]), 0) > 45
export class Mood {
  constructor() {
    this.name = '自然'
    this.auto = true
    this.prev = { ...preset }
    this.pose = { ...preset }
    this.last = null
    this.values = {}
    this.time = 1
    this.fresh = false
    this.veiled = false
    this.look = [0, 0]
    this.reset()
  }
  reset() {
    this.focus = focusState()
    this.lids = lidState()
    this.intent = null
    this.squint = 0
    this.curious = 0
    this.blink = 0
    this.twinkle = 0
  }
  set(name) {
    if (!Object.hasOwn(moods, name)) return
    this.name = name
    // Start from the drawing without the live gaze and blink on top of it.
    this.prev = { ...this.pose }
    this.values = {}
    this.time = 0
    this.fresh = true
    this.twinkle = 0
  }
  custom(key, value) {
    if (!Object.hasOwn(faceRest, key) || !Number.isFinite(value)) return
    this.values[key] = channel(key, value)
  }
  // What an activity wants the cat to look at, in the coordinates of
  // d.sights. Call it from a fixed simulation step. `hold` in seconds ends it
  // by itself, null ends it now. Hands, jumps and hard turns come first.
  intend(target) {
    if (!target) this.intent = null
    else if (Number.isFinite(target.x) && Number.isFinite(target.z)) {
      const { kind = '目标', x, y = null, z, hold = null, lids = 0, size = 0 } = target
      this.intent = { kind, x, y, z, hold, lids, size }
    }
  }
  // Eyes swap while covered, the mouth follows, tears need time to well up.
  weight(key, rising) {
    const t = this.time
    if (key.endsWith('.tear')) return rising ? smooth(0.16, 0.85, t) : smooth(0, 0.12, t)
    if (key.startsWith('mouth.')) return smooth(0.02, 0.2, t)
    return this.veiled ? smooth(0.07, 0.12, t) : smooth(0, 0.17, t)
  }
  apply(p, state, dt, d, k) {
    this.time += dt
    this.twinkle = Math.max(0, this.twinkle - dt)
    if (this.intent && this.intent.hold != null && (this.intent.hold -= dt) <= 0) this.intent = null
    const bonus = this.name === '自然' && this.twinkle > 0 && state !== '熟睡'
    const sheet = moods[this.name]
    const target = {},
      out = {}
    for (const k of faceKeys) target[k] = this.values[k] ?? (sheet ? (sheet[k] ?? preset[k]) : p[k])
    if (this.fresh) {
      this.fresh = false
      this.veiled = differs(this.prev, target)
      if (this.veiled) startBlink(this.lids, '换神')
    }
    for (const k of faceKeys) {
      const w = this.time < 1 ? this.weight(k, target[k] > this.prev[k]) : 1
      out[k] = w < 1 ? mix(this.prev[k], target[k], w) : target[k]
    }
    Object.assign(this.pose, out)
    if (d) attend(this, d, k, p, out, dt)
    if (this.name === '委屈' && this.auto) this.sob(out)
    if (bonus) {
      const a = smooth(1.14, 1.02, this.twinkle) * smooth(0, 0.22, this.twinkle)
      for (const [name, value] of Object.entries(moods.星星眼)) {
        if (!Object.hasOwn(this.values, name)) out[name] = mix(out[name], value, a)
      }
      if (!Object.hasOwn(this.values, 'accents.turn'))
        out['accents.turn'] = 17 * Math.sin(this.twinkle * 9) * a
    }
    // The button works on every face. The rest leaves a hand-set lid alone.
    if (this.blink > 0) startBlink(this.lids, '手动')
    this.blink = 0
    const shut = stepLids(this.lids, dt)
    if (shut > 0 && (this.lids.kind === '手动' || !Object.hasOwn(this.values, 'eyes.blink'))) {
      out['eyes.blink'] = 100 - (100 - out['eyes.blink']) * (1 - shut)
      if (!Object.hasOwn(this.values, 'eyes.light'))
        out['eyes.light'] = mix(out['eyes.light'], 96, smooth(0.35, 0.9, shut))
    }
    this.last = out
    Object.assign(p, out)
  }
  // Tears swell and thin with a slow breath, the lip trembles at its end.
  sob(out) {
    const breath = Math.sin(this.time * 2.3),
      quiver = Math.max(0, breath) ** 3 * Math.sin(this.time * 31)
    for (const [key, by] of [
      ['eyeL.tear', 7 * breath],
      ['eyeR.tear', 6 * Math.sin(this.time * 2.3 - 0.7)],
      ['mouth.wide', 3.2 * quiver],
      ['mouth.lift', 1.6 * breath]
    ])
      if (!Object.hasOwn(this.values, key) && out[key])
        out[key] = channel(key, out[key] + by * smooth(0.5, 1.2, this.time))
  }
}
