// Small signal units shared by every sound of the garden. Plain arrays of
// samples and a seeded dice, so a recipe gives the same wave in a worker, on
// the page and in a Node test. Nothing here knows about Web Audio.
export const RATE = 32000
const { PI, sin, cos, exp, sqrt, min, max, floor, abs, fround } = Math
const tau = PI * 2

export const seconds = t => Math.round(t * RATE)
export const blank = t => new Float32Array(seconds(t))
export const ease = (a, b, x) => {
  const t = min(1, max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// A long recipe can pause between parts on the page. Its ordinary call
// still returns the entire wave synchronously for the worker and the tests.
export function inParts(parts) {
  const make = (...args) => {
    const job = parts(...args)
    let step = job.next()
    while (!step.done) step = job.next()
    return step.value
  }
  make.parts = parts
  return make
}

// dice() 0..1, dice(a) 0..a, dice(a,b) a..b
// The state is an array of one and lies open for the noises below. A captured
// number would be boxed anew at every sample and keep the collector busy.
export function dice(seed) {
  const state = Uint32Array.of(seed)
  const r = (a = 1, b) => (b === undefined ? a * toss(state) : a + (b - a) * toss(state))
  r.state = state
  return r
}
function toss(state) {
  state[0] = Math.imul(1664525, state[0]) + 1013904223
  return state[0] / 4294967296
}

// A curve through [time, value] rows with soft corners. Times rise.
export function curve(rows) {
  const at = Float64Array.from(rows, row => row[0]),
    v = Float64Array.from(rows, row => row[1])
  let i = 1
  return t => {
    while (i > 1 && t < at[i - 1]) i--
    while (i < at.length - 1 && t > at[i]) i++
    return v[i - 1] + (v[i] - v[i - 1]) * ease(at[i - 1], at[i], t)
  }
}

// State-variable filter, stable while its tuning moves. After run(x) the
// three outputs are low, band (unity at the centre) and high.
export class Filter {
  constructor(f, q = 0.707) {
    this.a = this.b = this.low = this.band = this.high = 0
    this.tune(f, q)
  }
  tune(f, q = this.q) {
    const g = Math.tan((PI * min(max(f, 5), RATE * 0.47)) / RATE)
    this.q = q
    this.k = 1 / q
    this.g1 = 1 / (1 + g * (g + this.k))
    this.g2 = g * this.g1
    this.g3 = g * this.g2
  }
  run(x) {
    const v = x - this.b,
      band = this.g1 * this.a + this.g2 * v,
      low = this.b + this.g2 * this.a + this.g3 * v
    this.a = 2 * band - this.a
    this.b = 2 * low - this.b
    this.low = low
    this.band = band * this.k
    this.high = x - this.band - low
    return this.band
  }
}

// Noise that thins out towards the top, like air and water do.
export class Pink {
  constructor(r) {
    this.state = r.state
    this.a = this.b = this.c = 0
  }
  run() {
    const w = toss(this.state) * 2 - 1
    this.a = 0.99765 * this.a + w * 0.099046
    this.b = 0.963 * this.b + w * 0.2965164
    this.c = 0.57 * this.c + w * 1.0526913
    return (this.a + this.b + this.c + w * 0.1848) * 0.21
  }
}
// A slow aimless value around zero, roughly -1..1. hz is its pace.
export class Drift {
  constructor(r, hz) {
    this.state = r.state
    this.k = 1 - exp((-tau * hz) / RATE)
    this.gain = 1.1 / sqrt(this.k)
    this.a = this.b = 0
  }
  run() {
    this.a += this.k * (toss(this.state) * 2 - 1 - this.a)
    this.b += this.k * (this.a - this.b)
    return this.b * this.gain
  }
}

// One struck or popping mode. rise lifts the pitch per second, as a bubble
// does on its way up. The wave starts at zero, so it never clicks.
//   out += amp * sin(phase) * exp(-t / decay) * min(1, t / attack)
// Millions of samples pass here, so the fading sine is turned on from one
// sample to the next and set right again every `hold` samples. In between it
// strays by less than `doubt` of its envelope: within a hold the running phase
// rounds by up to 3e-11, the turning of a gliding pitch by up to 1.2e-10.
// Where that much could tip a 32-bit sample, the formula itself decides, so
// the wave is the same to the last bit.
const hold = 32,
  doubt = 2.5e-10
export function ring(out, at, f, decay, amp, { rise = 0, attack = 0.0006 } = {}) {
  const from = seconds(at),
    n = min(out.length - from, seconds(decay * 7 + attack)),
    step = t => (tau * min(f * (1 + rise * t), RATE * 0.45)) / RATE,
    steady = step(0),
    fade = exp(-1 / (RATE * decay)),
    held = exp(-hold / (RATE * decay)),
    ramp = attack * RATE,
    glide = (tau * f * rise) / RATE / RATE,
    c = cos(glide),
    s = sin(glide)
  let phase = 0,
    p = fade * cos(step(1 / RATE)),
    q = fade * sin(step(1 / RATE)),
    x = 0,
    y = 0,
    // A pitch that runs into the ceiling no longer glides evenly.
    slack = max(f, f * (1 + (rise * n) / RATE)) < RATE * 0.45 ? abs(amp) * doubt : Infinity,
    envelope = amp
  for (let i = 0; i < n; i++) {
    const old = out[from + i]
    phase += rise ? step(i / RATE) : steady
    if (i % hold === 0) {
      if (i) {
        envelope *= held
        slack *= held
      }
      x = envelope * sin(phase)
      y = envelope * cos(phase)
    }
    const sum = old + (i < ramp ? (x * i) / ramp : x),
      low = fround(sum - slack)
    out[from + i] =
      low === fround(sum + slack)
        ? low
        : old + amp * sin(phase) * exp(-(i / RATE) / decay) * min(1, i / RATE / attack)
    const turned = x * p + y * q
    y = y * p - x * q
    x = turned
    if (rise) {
      const ahead = p * c - q * s
      q = q * c + p * s
      p = ahead
    }
  }
}
// Radius in millimetres. Minnaert's resonance with the thermal and radiation
// losses given by van den Doel. Small bubbles are high and short.
export function bubble(out, at, radius, amp, lift = 0.06) {
  const m = radius / 1000,
    f = 3.26 / m,
    loss = 0.13 / m + 0.0072 * m ** -1.5
  ring(out, at, f, 1 / loss, amp, { rise: lift * loss, attack: 0.0012 })
}
// A puff of filtered noise with a soft shoulder. skew < 1 strikes early.
//   up: sin(PI / 2 * (u / skew)), down: cos(PI / 2 * (u - skew) / (1 - skew)) ** 2
// Turned on and checked like a ring. Over the longest grain, ten thousand
// samples, the shoulder strays by less than 1e-11.
export function grain(out, r, at, length, f, q, amp, skew = 0.3) {
  const from = seconds(at),
    n = min(out.length - from, seconds(length)),
    band = new Filter(f, q),
    down = u => (PI / 2) * ((u - skew) / (1 - skew))
  let up = true,
    x = 0,
    y = 1,
    c = cos(PI / 2 / (skew * n)),
    s = sin(PI / 2 / (skew * n))
  for (let i = 0; i < n; i++) {
    const u = i / n
    if (up && u >= skew) {
      up = false
      x = sin(down(u))
      y = cos(down(u))
      c = cos(PI / 2 / ((1 - skew) * n))
      s = sin(PI / 2 / ((1 - skew) * n))
    }
    const puff = band.run(r() * 2 - 1),
      old = out[from + i],
      sum = old + puff * (up ? x : y * y) * amp,
      slack = abs(puff * amp) * 1e-11,
      low = fround(sum - slack)
    out[from + i] =
      low === fround(sum + slack)
        ? low
        : old + puff * (up ? sin((PI / 2) * (u / skew)) : cos(down(u)) ** 2) * amp
    const turned = x * c + y * s
    y = y * c - x * s
    x = turned
  }
}
// Filtered noise whose centre, width and level follow curves in seconds. The
// samples run in a plain function: engines leave the loop of a generator slow.
export const breath = inParts(function* (out, r, at, length, { centre, q = 1.1, level, air = 0 }) {
  const from = seconds(at),
    n = min(out.length - from, seconds(length)),
    band = new Filter(1000, q),
    source = new Pink(r)
  for (let i = 0; i < n; i += 32768) {
    if (i) yield
    blow(out, from, i, min(n, i + 32768), band, source, centre, level, air)
  }
})
function blow(out, from, i, end, band, source, centre, level, air) {
  for (; i < end; i++) {
    const t = i / RATE
    if (i % 24 === 0) band.tune(centre(t))
    band.run(source.run())
    out[from + i] += (band.band + air * band.high) * level(t)
  }
}

// ---- finishing -----------------------------------------------------------
export function lowpass(out, f, q = 0.6) {
  const a = new Filter(f, q)
  for (let i = 0; i < out.length; i++) {
    a.run(out[i])
    out[i] = a.low
  }
  return out
}
export function highpass(out, f, q = 0.6) {
  const a = new Filter(f, q)
  for (let i = 0; i < out.length; i++) {
    a.run(out[i])
    out[i] = a.high
  }
  return out
}
// A few late, dull returns from walls and trees. Mixed under the dry sound.
export function yard(out, amount, dull = 2600) {
  const wet = Float32Array.from(out),
    tone = new Filter(dull, 0.5)
  for (let i = 0; i < wet.length; i++) {
    tone.run(out[i])
    wet[i] = tone.low
  }
  for (const [t, g] of [
    [0.031, 0.42],
    [0.047, 0.35],
    [0.079, 0.26],
    [0.113, 0.19],
    [0.161, 0.12],
    [0.227, 0.07]
  ])
    reflect(out, wet, seconds(t), g, amount)
  return out
}
function reflect(out, wet, late, g, amount) {
  for (let i = late; i < out.length; i++) out[i] += wet[i - late] * g * amount
}
export function peakOf(out) {
  let p = 0
  for (let i = 0; i < out.length; i++) p = max(p, abs(out[i]))
  return p
}
// Loudest stretch of 40 ms. A short tap and a long bed can then share a scale.
export function loudness(out, window = 0.04) {
  const n = min(out.length, seconds(window)),
    hop = max(1, floor(n / 2))
  let best = 0
  for (let from = 0; from + n <= out.length; from += hop) best = max(best, energy(out, from, from + n) / n)
  return sqrt(best)
}
function energy(out, from, to) {
  let sum = 0
  for (let i = from; i < to; i++) sum += out[i] * out[i]
  return sum
}
const reference = 0.12,
  ceiling = 0.92
function level(out, target) {
  const gain = min(target / (loudness(out) || 1), ceiling / (peakOf(out) || 1))
  for (let i = 0; i < out.length; i++) out[i] *= gain
  return out
}
// One-shot: no rumble, no edge at either end, no silent rest, common level.
export function finish(out, { cut = 45, tail = 0.03, head = 0.0015 } = {}) {
  highpass(out, cut)
  const quiet = peakOf(out) * 0.0022
  let last = out.length - 1
  while (last > 0 && abs(out[last]) < quiet) last--
  out = out.slice(0, min(out.length, last + 1 + seconds(tail)))
  const a = max(1, seconds(head)),
    b = min(out.length, seconds(tail)),
    n = out.length
  for (let i = 0; i < a; i++) out[i] *= i / a
  for (let i = 0; i < b; i++) out[n - 1 - i] *= ease(0, b, i)
  return level(out, reference)
}
// Loop: the part rendered past the end returns under the beginning. Both are
// uncorrelated, so equal power keeps the level steady across the seam.
export function seam(out, length, { cut = 45 } = {}) {
  highpass(out, cut)
  const n = seconds(length),
    over = out.length - n,
    loop = out.slice(0, n)
  for (let i = 0; i < over; i++) {
    const u = ((i + 0.5) / over) * (PI / 2)
    loop[i] = out[i] * sin(u) + out[n + i] * cos(u)
  }
  return level(loop, reference)
}
