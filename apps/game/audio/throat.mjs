// The kitten's throat, mouth and nose as short pipes laid end to end. A wave
// of air walks through them and is partly thrown back wherever the width
// changes. Opening the lips therefore changes colour, loudness and damping
// together, the way a real mouth does, and nothing has to be faded by hand.
//
// Nine pieces of 5.5 mm make a tract of five centimetres. Measured on it: a
// shut mouth hums near 1.0 kHz through the nose, "u" rings near 1.2, "a" near
// 2.2 and the next resonance lies near 5. Kittens were measured at 2.1 to 2.6
// and 7 kHz, the first one over 1 kHz wide while they are calm.
import { RATE } from './dsp.mjs'
const { PI, exp, min } = Math

const pieces = 9,
  bridge = 5, // the nose branches off before this piece
  behind = 6, // pieces of the nose
  rate = RATE * 2,
  cheeks = 0.986, // what is left of a wave after one piece of the mouth
  lining = 0.962 // and of the narrower nose
// Radii in millimetres from the folds to the lips. Last: the way to the nose.
export const mouths = {
  m: [2.8, 3.1, 3.5, 3.9, 4.0, 3.8, 3.2, 1.9, 0.05, 2.4],
  i: [3.4, 4.0, 4.2, 3.8, 3.0, 2.3, 2.1, 2.5, 2.7, 0.9],
  e: [3.0, 3.4, 3.7, 3.9, 4.1, 4.3, 4.3, 4.0, 3.7, 0.5],
  a: [2.9, 3.1, 3.4, 3.9, 4.6, 5.1, 5.3, 5.2, 4.8, 0.3],
  o: [2.7, 3.0, 3.5, 4.3, 5.1, 5.4, 4.8, 3.5, 2.1, 0.6],
  u: [2.8, 3.2, 3.6, 4.1, 4.4, 4.2, 3.4, 2.1, 1.1, 1.2]
}
const nasal = [0, 2.6, 3.2, 3.2, 2.8, 2.1].map(r => r * r),
  nostrils = nasal[behind - 1] * 1.9,
  noseBend = nasal.map((a, i) => (i > 1 ? (nasal[i - 1] - a) / (nasal[i - 1] + a) : 0))

export class Tract {
  constructor() {
    // Waves towards the lips and back again, in the mouth and in the nose.
    this.out = new Float64Array(pieces)
    this.home = new Float64Array(pieces)
    this.noseOut = new Float64Array(behind)
    this.noseHome = new Float64Array(behind)
    // bend[i] is the share thrown back between piece i - 1 and i. The rest of
    // the row: entry, both sides of the nose, its door, lips, edge, first bend.
    this.now = new Float64Array(pieces + 7)
    this.goal = new Float64Array(pieces + 7)
    this.pace = new Float64Array(pieces + 7)
    this.folds = this.lips = this.air = this.last = 0
    this.fresh = true
  }
  // Glides to a new shape within so many samples. A jump would be heard as a
  // faint metallic comb.
  shape(radii, samples) {
    const { now, goal, pace } = this,
      area = i => radii[i] * radii[i]
    for (let i = 1; i < pieces; i++) goal[i] = (area(i - 1) - area(i)) / (area(i - 1) + area(i))
    goal[pieces] = 9 / area(0)
    goal[pieces + 1] = area(bridge - 1)
    goal[pieces + 2] = area(bridge)
    goal[pieces + 3] = area(pieces)
    goal[pieces + 4] = area(pieces - 1)
    // High waves leave a wide mouth, low ones turn back at its edge.
    goal[pieces + 5] = 1 - exp((-2 * PI * min(30000, 56000 / radii[pieces - 1])) / rate)
    goal[pieces + 6] = (area(pieces) - nasal[1]) / (area(pieces) + nasal[1])
    for (let i = 0; i < now.length; i++) {
      if (this.fresh) now[i] = goal[i]
      pace[i] = (goal[i] - now[i]) / samples
    }
    this.fresh = false
  }
  // flow: air passing the folds. shut: how much of a returning wave they send
  // back, 1 when closed. Gives the sound outside the mouth.
  run(flow, shut) {
    const { now, pace } = this,
      half = (this.air + flow) / 2
    for (let i = 1; i < now.length; i++) now[i] += pace[i]
    this.air = flow
    const both = this.step(half, shut) + this.step(flow, shut),
      heard = both - this.last
    this.last = both
    return heard
  }
  step(flow, shut) {
    const { out, home, noseOut, noseHome, now: bend } = this,
      end = pieces - 1,
      tip = behind - 1,
      a = bend[pieces + 1],
      b = bend[pieces + 2],
      c = bend[pieces + 3]
    // Soft tissue swallows the highest part of what comes back.
    this.folds += 0.5 * (home[0] - this.folds)
    this.lips += bend[pieces + 5] * (out[end] - this.lips)
    const mouthOut = out[end],
      mouthHome = -0.96 * this.lips,
      noseLeft = noseOut[tip],
      p = (2 * (a * out[bridge - 1] + b * home[bridge] + c * noseHome[0])) / (a + b + c)
    let enter = this.folds * shut + flow * bend[pieces]
    for (let i = 1; i <= end; i++) {
      const from = out[i - 1],
        back = home[i],
        w = bend[i] * (from - back)
      out[i - 1] = enter * cheeks
      if (i === bridge) {
        enter = p - back
        home[i - 1] = (p - from) * cheeks
      } else {
        enter = from + w
        home[i - 1] = (back + w) * cheeks
      }
    }
    out[end] = enter * cheeks
    home[end] = mouthHome * cheeks
    enter = p - noseHome[0]
    for (let i = 1; i <= tip; i++) {
      const from = noseOut[i - 1],
        back = noseHome[i],
        w = (i === 1 ? bend[pieces + 6] : noseBend[i]) * (from - back)
      noseOut[i - 1] = enter * lining
      noseHome[i - 1] = (back + w) * lining
      enter = from + w
    }
    noseOut[tip] = enter * lining
    noseHome[tip] = -0.9 * noseLeft * lining
    return bend[pieces + 4] * (mouthOut - mouthHome) + nostrils * noseLeft
  }
}
