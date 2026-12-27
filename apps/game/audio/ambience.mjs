// The valley around the kitten. Water flickers in many narrow bands, leaves
// and rain are crowds of small touches. Nothing here is a flat wall of noise,
// so a long stay does not turn into hiss.
import {
  RATE,
  Drift,
  Filter,
  Pink,
  blank,
  breath,
  bubble,
  dice,
  ease,
  finish,
  grain,
  inParts,
  lowpass,
  ring,
  seam,
  yard
} from './dsp.mjs'

const { PI, sin, log, max, min } = Math
const over = 0.6
// Gaps of a Poisson crowd whose density may breathe.
function* crowd(r, long, rate, each) {
  let t = 0,
    count = 0
  while ((t -= log(max(1e-6, r())) / rate) < long) {
    each(t)
    if (++count % 32 === 0) yield
  }
  yield
}
// Slow swell that meets itself at the end of the loop.
const swell = (r, long, depth) => {
  const a = r(PI * 2),
    b = r(PI * 2)
  return t => 1 + depth * (0.62 * sin((2 * PI * 2 * t) / long + a) + 0.38 * sin((2 * PI * 5 * t) / long + b))
}

// Water running over pebbles: neighbouring bands, each flickering at a pace
// of its own. Rows are centre Hz, sharpness, flicker per second, strength.
function* riffle(out, r, rows, level) {
  // All bands share one swell.
  const swelling = new Float64Array(out.length)
  for (let i = 0; i < out.length; i++) swelling[i] = level(i / RATE)
  yield
  for (const [centre, q, pace, strength] of rows) {
    const band = new Filter(centre, q),
      source = new Pink(r),
      flicker = new Drift(r, pace),
      slow = new Drift(r, pace / 8)
    for (let i = 0; i < out.length; i += 16384) {
      pour(out, i, min(out.length, i + 16384), band, source, flicker, slow, strength, swelling)
      yield
    }
  }
}
function pour(out, i, end, band, source, flicker, slow, strength, swelling) {
  for (; i < end; i++) {
    const open = max(0, 0.46 + 0.5 * flicker.run() + 0.28 * slow.run())
    out[i] += band.run(source.run()) * strength * open * swelling[i]
  }
}
// Drops: how many per second, radius from and to in millimetres, strength.
// Large round bubbles are rare and hardly glide, or the brook turns into a
// bath tub.
function* droplets(out, r, long, rows, level) {
  for (const [rate, small, big, strength] of rows)
    yield* crowd(r, long, rate, t =>
      bubble(out, t, small + (big - small) * r() ** 1.6, strength * r(0.15, 1) ** 2 * level(t), 0.025)
    )
}
function* stream(seed) {
  const r = dice(seed),
    long = 7,
    out = blank(long + over),
    flow = swell(r, long, 0.24)
  yield* riffle(
    out,
    r,
    [
      [540, 0.9, 5, 0.42],
      [960, 1.1, 9, 0.66],
      [1650, 1.2, 14, 0.95],
      [2700, 1.2, 21, 1.05],
      [4300, 1.1, 29, 0.8]
    ],
    flow
  )
  yield* droplets(
    out,
    r,
    long + over - 0.1,
    [
      [130, 0.5, 1.2, 0.34],
      [11, 1.2, 2.2, 0.24],
      [0.9, 2.8, 4, 0.12]
    ],
    flow
  )
  return seam(out, long, { cut: 220 })
}
function* cascade(seed) {
  const r = dice(seed),
    long = 5,
    out = blank(long + over),
    flow = swell(r, long, 0.12)
  yield* riffle(
    out,
    r,
    [
      [300, 0.8, 3, 0.55],
      [640, 0.9, 7, 0.75],
      [1150, 1, 12, 0.95],
      [2000, 1, 18, 1],
      [3400, 1, 26, 0.75]
    ],
    flow
  )
  yield* droplets(
    out,
    r,
    long + over - 0.1,
    [
      [170, 0.5, 1.4, 0.3],
      [16, 1.5, 3, 0.2]
    ],
    flow
  )
  return seam(out, long, { cut: 120 })
}
// Bamboo: many thin dry blades. Willow: fewer, longer and darker strokes.
function* leaves(seed, { long, rate, tones, size, q, bed, bedLevel, dull }) {
  const r = dice(seed),
    out = blank(long + over),
    gust = swell(r, long, 0.55)
  yield* crowd(r, long + over - 0.1, rate, t => {
    const g = max(0, gust(t))
    if (r() < 0.55 * g) grain(out, r, t, r(...size), r(...tones), q, 0.3 * r(0.2, 1) * g, 0.4)
  })
  yield* breath.parts(out, r, 0, long + over, {
    centre: t => bed * (0.84 + 0.16 * gust(t)),
    q: 0.6,
    level: t => bedLevel * max(0.1, gust(t)) ** 1.5
  })
  yield
  return seam(lowpass(out, dull), long, { cut: 220 })
}
function* rain(seed) {
  const r = dice(seed),
    long = 5.5,
    out = blank(long + over),
    veil = swell(r, long, 0.14)
  yield* crowd(r, long + over - 0.1, 420, t =>
    grain(out, r, t, r(0.002, 0.008), r(1300, 5600), 1.1, 0.34 * r() ** 2 * veil(t), 0.15)
  )
  yield* crowd(r, long + over - 0.1, 26, t => bubble(out, t, r(1.1, 2.7), 0.13 * r(0.2, 1), 0.1))
  yield* breath.parts(out, r, 0, long + over, { centre: () => 1500, q: 0.45, level: t => 0.07 * veil(t) })
  yield
  return seam(lowpass(out, 3900), long, { cut: 260 })
}
// Fired clay answers with a short dull knock, cloth with a lower pat.
function* roofRain(seed) {
  const r = dice(seed),
    long = 5,
    out = blank(long + over),
    veil = swell(r, long, 0.2)
  yield* crowd(r, long + over - 0.1, 78, t => {
    const g = r() ** 1.8 * veil(t),
      f = r(820, 1500)
    ring(out, t, f, 0.007, 0.34 * g)
    ring(out, t, f * r(2.1, 2.5), 0.004, 0.16 * g)
    grain(out, r, t, 0.005, r(2100, 3900), 1.1, 0.3 * g, 0.12)
  })
  yield* crowd(r, long + over - 0.1, 30, t => grain(out, r, t, 0.02, r(330, 560), 0.9, 0.3 * r(), 0.12))
  return seam(out, long, { cut: 200 })
}
// A few crickets in the grass, far apart. Each wing stroke is a scrape with
// its own strength; the loop holds long gaps.
function* crickets(seed) {
  const r = dice(seed),
    long = 9,
    out = blank(long + over)
  for (const [f, every, strokes, g] of [
    [3650, 0.94, 3, 1],
    [4180, 1.37, 4, 0.6],
    [3080, 2.3, 7, 0.34]
  ]) {
    let t = r(0.7)
    while (t < long + over - 0.4) {
      const rest = r() < 0.16 ? r(1.1, 2) : 0
      for (let k = 0; k < strokes; k++) {
        const at = t + k * r(0.037, 0.043),
          n = Math.round(0.021 * RATE),
          from = Math.round(at * RATE),
          comb = new Filter(f * r(0.99, 1.01), 13),
          scrape = g * r(0.65, 1) * (0.6 + (0.4 * k) / strokes)
        for (let i = 0; i < n + 160 && from + i < out.length; i++) {
          const u = min(1, i / n)
          out[from + i] += comb.run((r() * 2 - 1) * sin(PI * u) ** 1.2) * scrape
        }
      }
      t += every * r(0.94, 1.08) + rest
      yield
    }
  }
  yard(out, 0.7, 3600)
  yield
  return seam(out, long, { cut: 1200 })
}

// ---- now and then ---------------------------------------------------------
// Bird phrases: [start, length, from Hz, over Hz, to Hz, strength].
const songs = {
  // Two falling notes, unhurried.
  山雀: r => {
    const f = r(3500, 3900)
    return [0, 1].flatMap(i => [
      [i * 0.44, 0.12, f * 1.18, f * 1.24, f * 1.13, 0.85],
      [i * 0.44 + 0.17, 0.17, f * 0.95, f * 0.97, f * 0.9, 1]
    ])
  },
  // A handful of quick, uneven chips.
  麻雀: r =>
    Array.from({ length: 3 + Math.floor(r(3)) }, (_, i) => {
      const f = r(3100, 3900)
      return [i * r(0.15, 0.2), r(0.04, 0.06), f * 0.86, f * 1.24, f * 0.78, r(0.6, 1)]
    }),
  // A low, round phrase that climbs and lets go.
  画眉: r => {
    const f = r(1850, 2250)
    return [
      [0, 0.15, f, f * 1.12, f * 1.02, 0.7],
      [0.21, 0.1, f * 1.3, f * 1.5, f * 1.36, 0.8],
      [0.35, 0.24, f * 1.2, f * 1.68, f * 1.04, 1],
      [0.68, 0.13, f * 0.96, f * 1.05, f * 0.88, 0.6]
    ]
  }
}
function whistle(out, r, [at, long, a, b, c, g]) {
  const from = Math.round(at * RATE),
    n = Math.round(long * RATE),
    tremble = new Drift(r, 28),
    throat = new Pink(r)
  let phase = 0
  for (let i = 0; i < n; i++) {
    const u = i / n,
      f =
        (u < 0.45 ? a + (b - a) * ease(0, 0.45, u) : b + (c - b) * ease(0.45, 1, u)) *
        (1 + 0.011 * tremble.run())
    phase += (2 * PI * f) / RATE
    const shape = sin(PI * u ** 0.8) ** 1.3 * (1 + 0.2 * tremble.run())
    out[from + i] += g * shape * (sin(phase) + 0.13 * sin(2 * phase + 0.4) + 0.16 * throat.run())
  }
}
const bird = (id, seed) => {
  const r = dice(seed),
    notes = songs[id](r),
    out = blank(max(...notes.map(n => n[0] + n[1])) + 0.5)
  for (const note of notes) whistle(out, r, note)
  yard(out, 1.5, 3300)
  return finish(out, { cut: 900, tail: 0.2, head: 0.004 })
}
const drip = seed => {
  const r = dice(seed),
    out = blank(0.24)
  grain(out, r, 0.002, 0.005, r(2100, 3400), 1.2, 0.5, 0.1)
  bubble(out, r(0.007, 0.014), r(1.6, 3), 0.7, 0.14)
  if (r() < 0.5) bubble(out, r(0.03, 0.06), r(1.1, 1.6), 0.25, 0.14)
  yard(out, 0.45, 2300)
  return finish(out, { cut: 260, tail: 0.08 })
}

export const loops = {
  溪流: inParts(stream),
  跌水: inParts(cascade),
  竹风: inParts(s =>
    leaves(s, {
      long: 7.5,
      rate: 190,
      tones: [1700, 4600],
      size: [0.008, 0.035],
      q: 1.5,
      bed: 1500,
      bedLevel: 0.09,
      dull: 3800
    })
  ),
  柳风: inParts(s =>
    leaves(s, {
      long: 8,
      rate: 95,
      tones: [900, 3000],
      size: [0.03, 0.11],
      q: 0.9,
      bed: 700,
      bedLevel: 0.14,
      dull: 2100
    })
  ),
  雨幕: inParts(rain),
  瓦雨: inParts(roofRain),
  夜虫: inParts(crickets)
}
export const chance = {
  山雀: [2, s => bird('山雀', s)],
  麻雀: [3, s => bird('麻雀', s)],
  画眉: [2, s => bird('画眉', s)],
  檐滴: [5, drip]
}
