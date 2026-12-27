// The kitten's own voice: soft folds below, a small mouth and nose above. The
// folds let air through in rounded pulses, breath leaks with them, and both
// pass the pipes of throat.mjs. Edit the table, not the code, to change it.
//
// What keeps a call from sounding like a horn or a squeaky toy: the partials
// above the third only shine while the mouth is open, the mouth takes its time
// and closes more slowly than it opens, and the folds let go before the breath
// does. What keeps it from sounding like a whistle: the second and third
// partial take over from the first as "m" turns into "ia", and hand it back.
//
// Published figures used as limits: adult meows span about 221 to 1185 Hz and
// last 0.42 s on average, trills last about 0.32 s near 455 Hz, purrs beat at
// 25 to 30 Hz. Friendly calls mostly rise. A kitten sits in the upper half and
// its strongest partial is the first or the second.
import { RATE, Drift, blank, breath, curve, dice, ease, finish, grain, inParts, ring, seam } from './dsp.mjs'
import { Tract, mouths } from './throat.mjs'

const tau = Math.PI * 2
const { sin, cos, exp, min, max, round } = Math

// length: seconds of voice. pitch: [share of the length, Hz]. mouth: [share,
// shape from throat.mjs]. force: [share, 0..1], the breath behind the voice.
// firm: how tightly the folds close, 0 sighs and 1 calls. It rises and falls
// with the force. flutter: until which share the folds tremble as in "mrr",
// how often a second and how deep. air: breath that leaks with the voice.
// draw: [share, 0..1], breath without voice. sip: seconds of a small breath
// taken before. after: seconds of breath once the voice has ended. quiet: part
// of the common level that is left for a call that must not jump out. spread: how
// far a take may drift. takes: phrases with a shape of their own; each may
// replace any field.
export const cries = {
  开饭: {
    firm: 0.8,
    air: 0.18,
    after: 0.22,
    spread: 0.04,
    takes: [
      // m-ia-ou. Asks, opens slowly and closes twice as slowly.
      {
        length: 0.62,
        pitch: [
          [0, 570],
          [0.18, 660],
          [0.4, 880],
          [0.56, 895],
          [0.8, 740],
          [1, 570]
        ],
        mouth: [
          [0, 'm'],
          [0.12, 'm'],
          [0.24, 'i'],
          [0.44, 'a'],
          [0.68, 'o'],
          [0.86, 'u'],
          [1, 'm']
        ],
        force: [
          [0, 0],
          [0.11, 0.6],
          [0.22, 0.62],
          [0.42, 0.92],
          [0.7, 1],
          [1, 0]
        ]
      },
      // meu. Small and quick, lets go downwards.
      {
        length: 0.35,
        pitch: [
          [0, 670],
          [0.38, 810],
          [1, 600]
        ],
        mouth: [
          [0, 'm'],
          [0.14, 'm'],
          [0.42, 'e'],
          [0.7, 'o'],
          [1, 'u']
        ],
        force: [
          [0, 0],
          [0.18, 0.7],
          [0.42, 0.95],
          [0.66, 0.9],
          [1, 0]
        ]
      },
      // mrr-iau. The throat trembles before the mouth opens.
      {
        length: 0.7,
        pitch: [
          [0, 470],
          [0.3, 520],
          [0.52, 790],
          [0.72, 750],
          [1, 560]
        ],
        mouth: [
          [0, 'm'],
          [0.3, 'm'],
          [0.42, 'i'],
          [0.58, 'a'],
          [0.78, 'o'],
          [1, 'u']
        ],
        force: [
          [0, 0],
          [0.1, 0.68],
          [0.3, 0.7],
          [0.55, 0.95],
          [0.76, 0.95],
          [1, 0]
        ],
        flutter: [0.34, 25, 0.5]
      },
      // m-eh? A small breath first, then a question.
      {
        length: 0.5,
        sip: 0.09,
        pitch: [
          [0, 650],
          [0.25, 610],
          [0.7, 810],
          [1, 890]
        ],
        mouth: [
          [0, 'm'],
          [0.16, 'm'],
          [0.34, 'i'],
          [0.6, 'e'],
          [0.82, 'o'],
          [1, 'u']
        ],
        force: [
          [0, 0],
          [0.14, 0.62],
          [0.5, 0.9],
          [0.74, 1],
          [1, 0]
        ]
      }
    ]
  },
  好奇: {
    firm: 0.74,
    flutter: [0.8, 26, 0.5],
    air: 0.17,
    after: 0.16,
    spread: 0.05,
    takes: [
      // mrr? The lips part at the very end.
      {
        length: 0.37,
        pitch: [
          [0, 430],
          [0.55, 490],
          [1, 680]
        ],
        mouth: [
          [0, 'm'],
          [0.55, 'm'],
          [0.82, 'o'],
          [1, 'u']
        ],
        force: [
          [0, 0],
          [0.16, 0.8],
          [0.72, 1],
          [1, 0]
        ]
      },
      // prr. Short, lets go downwards.
      {
        length: 0.25,
        pitch: [
          [0, 520],
          [0.35, 560],
          [1, 460]
        ],
        mouth: [
          [0, 'm'],
          [0.48, 'u'],
          [1, 'm']
        ],
        force: [
          [0, 0],
          [0.25, 1],
          [0.6, 0.8],
          [1, 0]
        ]
      },
      // mrr-iu? The tremble melts into a small question.
      {
        length: 0.52,
        pitch: [
          [0, 480],
          [0.4, 460],
          [0.62, 560],
          [1, 770]
        ],
        mouth: [
          [0, 'm'],
          [0.46, 'm'],
          [0.68, 'i'],
          [0.84, 'o'],
          [1, 'u']
        ],
        force: [
          [0, 0],
          [0.14, 0.75],
          [0.42, 0.55],
          [0.72, 1],
          [1, 0]
        ],
        flutter: [0.46, 25, 0.45]
      },
      // hmm. Comes down, thinking.
      {
        length: 0.33,
        pitch: [
          [0, 600],
          [0.3, 570],
          [1, 440]
        ],
        mouth: [
          [0, 'u'],
          [0.4, 'm'],
          [1, 'm']
        ],
        force: [
          [0, 0],
          [0.24, 1],
          [0.7, 0.6],
          [1, 0]
        ],
        flutter: [1.2, 24, 0.4]
      }
    ]
  },
  应声: {
    firm: 0.72,
    air: 0.18,
    after: 0.18,
    spread: 0.06,
    takes: [
      // mew.
      {
        length: 0.3,
        pitch: [
          [0, 610],
          [0.42, 760],
          [1, 620]
        ],
        mouth: [
          [0, 'm'],
          [0.18, 'm'],
          [0.46, 'e'],
          [0.76, 'o'],
          [1, 'u']
        ],
        force: [
          [0, 0],
          [0.2, 0.68],
          [0.46, 0.95],
          [0.66, 0.9],
          [1, 0]
        ]
      },
      // mi. Hardly opens.
      {
        length: 0.24,
        pitch: [
          [0, 700],
          [0.4, 800],
          [1, 640]
        ],
        mouth: [
          [0, 'm'],
          [0.2, 'm'],
          [0.5, 'i'],
          [0.7, 'e'],
          [1, 'u']
        ],
        force: [
          [0, 0],
          [0.22, 0.72],
          [0.55, 1],
          [1, 0]
        ]
      },
      // mm-ah. Falls, content.
      {
        length: 0.34,
        pitch: [
          [0, 690],
          [0.35, 720],
          [1, 540]
        ],
        mouth: [
          [0, 'm'],
          [0.24, 'm'],
          [0.56, 'a'],
          [0.82, 'o'],
          [1, 'u']
        ],
        force: [
          [0, 0],
          [0.18, 0.8],
          [0.5, 0.95],
          [0.7, 0.85],
          [1, 0]
        ],
        firm: 0.6
      },
      // mh? Mostly through the nose.
      {
        length: 0.26,
        pitch: [
          [0, 560],
          [0.4, 600],
          [1, 740]
        ],
        mouth: [
          [0, 'm'],
          [0.36, 'm'],
          [0.7, 'o'],
          [1, 'u']
        ],
        force: [
          [0, 0],
          [0.25, 0.8],
          [0.66, 1],
          [1, 0]
        ]
      }
    ]
  },
  离地: {
    firm: 0.76,
    air: 0.19,
    after: 0.18,
    spread: 0.06,
    takes: [
      // mrr-eu! A little surprised.
      {
        length: 0.36,
        pitch: [
          [0, 500],
          [0.3, 570],
          [0.56, 760],
          [1, 620]
        ],
        mouth: [
          [0, 'm'],
          [0.28, 'm'],
          [0.54, 'e'],
          [0.78, 'o'],
          [1, 'u']
        ],
        force: [
          [0, 0],
          [0.14, 0.7],
          [0.56, 1],
          [1, 0]
        ],
        flutter: [0.36, 28, 0.5]
      },
      // mp. The air is squeezed out through the nose.
      {
        length: 0.22,
        pitch: [
          [0, 590],
          [0.35, 660],
          [1, 510]
        ],
        mouth: [
          [0, 'm'],
          [0.4, 'o'],
          [0.75, 'u'],
          [1, 'm']
        ],
        force: [
          [0, 0],
          [0.25, 1],
          [0.55, 0.7],
          [1, 0]
        ]
      },
      // hh, iu? Draws breath, then asks.
      {
        length: 0.3,
        sip: 0.08,
        pitch: [
          [0, 620],
          [0.5, 740],
          [1, 800]
        ],
        mouth: [
          [0, 'm'],
          [0.12, 'm'],
          [0.44, 'i'],
          [0.72, 'o'],
          [1, 'u']
        ],
        force: [
          [0, 0],
          [0.22, 0.6],
          [0.55, 1],
          [1, 0]
        ]
      }
    ]
  },
  受惊: {
    // The breath is drawn through a round mouth. Spread lips would hiss like a
    // sneeze, a long low tail would sound like a person.
    firm: 0.4,
    air: 0.26,
    after: 0.1,
    spread: 0.06,
    quiet: 0.7,
    takes: [
      // hh-mf. The breath catches, a little of it leaves through the nose.
      {
        length: 0.27,
        pitch: [
          [0, 800],
          [0.5, 840],
          [1, 730]
        ],
        mouth: [
          [0, 'm'],
          [0.18, 'u'],
          [0.42, 'u'],
          [0.56, 'm'],
          [1, 'u']
        ],
        force: [
          [0, 0],
          [0.46, 0],
          [0.6, 0.36],
          [0.86, 0.06],
          [1, 0]
        ],
        draw: [
          [0, 0],
          [0.17, 1.1],
          [0.4, 0.04],
          [0.62, 0.5],
          [1, 0]
        ]
      },
      // hh, hh. Two small draws with hardly any voice.
      {
        length: 0.28,
        pitch: [
          [0, 780],
          [0.5, 790],
          [1, 700]
        ],
        mouth: [
          [0, 'm'],
          [0.18, 'u'],
          [0.44, 'u'],
          [0.66, 'o'],
          [1, 'u']
        ],
        force: [
          [0, 0],
          [0.48, 0],
          [0.62, 0.22],
          [0.86, 0.04],
          [1, 0]
        ],
        draw: [
          [0, 0],
          [0.17, 0.8],
          [0.42, 0.05],
          [0.64, 0.5],
          [1, 0]
        ]
      },
      // hh-mr? Comes back curious.
      {
        length: 0.3,
        pitch: [
          [0, 620],
          [0.5, 640],
          [1, 790]
        ],
        mouth: [
          [0, 'm'],
          [0.16, 'u'],
          [0.36, 'm'],
          [0.6, 'm'],
          [0.84, 'u'],
          [1, 'm']
        ],
        force: [
          [0, 0],
          [0.38, 0],
          [0.54, 0.44],
          [0.72, 0.46],
          [0.94, 0],
          [1, 0]
        ],
        draw: [
          [0, 0],
          [0.16, 1],
          [0.34, 0.03],
          [0.6, 0.3],
          [1, 0]
        ],
        flutter: [1.2, 27, 0.4],
        firm: 0.55
      }
    ]
  },
  哈欠: {
    // The breath goes in, the mouth stands wide, the voice only squeaks along.
    length: 0.92,
    sip: 0.17,
    pitch: [
      [0, 600],
      [0.28, 720],
      [0.7, 520],
      [1, 370]
    ],
    mouth: [
      [0, 'e'],
      [0.3, 'a'],
      [0.62, 'a'],
      [0.84, 'o'],
      [1, 'm']
    ],
    force: [
      [0, 0],
      [0.28, 0.8],
      [0.55, 0.62],
      [1, 0]
    ],
    firm: 0.5,
    air: 0.36,
    after: 0.3,
    spread: 0.05,
    takes: [{}]
  }
}

const still = [
    [0, 0],
    [1, 0]
  ],
  calm = { sip: 0, flutter: [0, 26, 0], draw: still, quiet: 1 },
  sizes = mouths.m.length,
  // Lips a little apart, as for a breath taken before the call.
  parted = mouths.e.map((v, k) => (v + mouths.m[k]) / 2),
  block = 32

export function cry(id, seed, take = 0) {
  const { takes, ...base } = cries[id],
    c = { ...calm, ...base, ...takes[take % takes.length] },
    r = dice(seed),
    way = 1 + r(-c.spread, c.spread),
    length = c.length * (1 + r(-1, 1) * c.spread),
    out = blank(c.sip + length + c.after + 0.16),
    begin = round(c.sip * RATE),
    n = round(length * RATE),
    pitch = curve(c.pitch.map(([t, f], i) => [t, f * way * (1 + (i ? r(-0.025, 0.025) : 0))])),
    radii = mouths.m.map((_, k) => curve(c.mouth.map(([t, id]) => [t, mouths[id][k]]))),
    // Every call hands over the same kinds of values, whole numbers included.
    // Otherwise the engine compiles the loop below anew for each of them.
    traits = Float64Array.of(c.firm, c.air, c.after * 0.42, ...c.flutter)
  utter(out, r, { begin, n, length, pitch, force: curve(c.force), draw: curve(c.draw), radii }, traits)
  const wave = finish(out, { cut: 210, tail: 0.07, head: 0.006 })
  if (c.quiet < 1) for (let i = 0; i < wave.length; i++) wave[i] *= c.quiet
  return wave
}
function utter(out, r, { begin, n, length, pitch, force, draw, radii }, traits) {
  const [grasp, air, after, until, beat, depth] = traits,
    lips = new Float64Array(sizes),
    tract = new Tract(),
    wobble = new Drift(r, 7),
    shiver = new Drift(r, 28),
    gust = new Drift(r, 18)
  let phase = 0,
    odd = false,
    uneven = 1,
    push = 1,
    turn = 0,
    hurry = 1,
    grip = 1,
    edge = 0,
    voice = 0,
    hiss = 0,
    wind = 0
  for (let i = 0; i < out.length; i++) {
    const t = (i - begin) / RATE,
      u = min(1, t / length),
      sounding = t >= 0 && i < begin + n
    if (i % block === 0) {
      const ahead = t + block / RATE,
        still = ease(0, -0.03, ahead)
      for (let k = 0; k < sizes; k++) {
        const v = radii[k](min(1, max(0, ahead / length)))
        lips[k] = v + (parted[k] - v) * still
      }
      tract.shape(lips, block)
    }

    // "mrr" is the tremble of a purr laid over the voice. The folds loosen and
    // tighten again, so the tone breathes instead of being chopped.
    turn += (beat * hurry) / RATE
    if (turn >= 1) {
      turn -= 1
      hurry = r(0.88, 1.14)
      grip = r(0.7, 1.05)
    }
    const slack = depth
        ? depth * grip * ease(until + 0.12, until - 0.12, u) * (0.5 + 0.5 * cos(tau * turn))
        : 0,
      // The voice tires towards its end.
      worn = ease(0.6, 1, u),
      behind = sounding ? force(u) : 0,
      sway = wobble.run(),
      tremor = shiver.run()

    // No two beats of the folds are alike.
    if (sounding)
      phase +=
        (pitch(u) * uneven * (1 + 0.013 * (1 + worn) * sway + 0.007 * tremor) * (1 - 0.1 * slack)) / RATE
    if (phase >= 1) {
      phase -= 1
      odd = !odd
      uneven = 1 + 0.011 * (1 + worn) * (r() * 2 - 1)
      push = 1 - 0.1 * r() - (odd ? 0.12 * worn * r() : 0)
    }
    // Air wells up slowly and is cut off quickly. Firmer folds stay shut for
    // longer and cut with a sharper edge.
    const firm = grasp * (0.35 + 0.65 * behind) * (1 - 0.5 * slack) * (1 - 0.5 * worn),
      x = phase / (0.95 - 0.35 * firm),
      gap = sounding && x < 1 ? 6.75 * x * x * (1 - x) : 0
    if (i % block === 0) edge = 1 - exp((-tau * (600 + 5200 * firm * firm)) / RATE)
    voice += edge * (gap * push * behind * (1 - 0.8 * slack) * (1 + 0.1 * tremor) - voice)

    // Breath leaks while the folds stand open and is already flowing freely
    // when the voice gives way.
    const late = t - length,
      lull = ease(-0.3 * length, 0.01, late),
      free = lull ? 0.34 * lull * exp(-max(0, late) / after) : 0,
      taken = t < 0 ? 0.34 * sin((Math.PI * i) / begin) ** 2 : 0,
      leak = behind * (0.2 + 0.8 * gap) * (0.6 + worn + 0.4 * slack)
    hiss += 0.28 * (r() * 2 - 1 - hiss)
    wind += 0.34 * (hiss - wind)
    out[i] = tract.run(
      voice + air * wind * (leak + free + taken + (sounding ? draw(u) : 0)) * (1 + 0.3 * gust.run()),
      0.9 - 0.3 * (sounding ? gap : 1)
    )
  }
}

// Startled: the breath catches, then a little of it escapes. Never a scream.
export const gasp = (seed, take = 0) => cry('受惊', seed, take)
// Asleep or just settled: air through the nose.
export function sigh(seed) {
  const r = dice(seed),
    long = r(0.62, 0.8),
    out = blank(long + 0.1),
    shiver = new Drift(r, 9)
  breath(out, r, 0, long + 0.08, {
    centre: t => 1250 - 560 * ease(0, long, t),
    q: 1.3,
    level: t => ease(0, long * 0.28, t) * ease(long + 0.05, long * 0.34, t) * (1 + 0.16 * shiver.run()),
    air: 0.05
  })
  return finish(out, { cut: 240, tail: 0.12, head: 0.02 })
}
// Two or three quick draws at something new.
export function sniff(seed) {
  const r = dice(seed),
    out = blank(0.62)
  let at = 0
  for (let i = 0; i < 3; i++) {
    const long = r(0.045, 0.075)
    breath(out, r, at, long, {
      centre: t => r(2500, 2700) + 900 * ease(0, long, t),
      q: 1.2,
      level: t => r(0.94, 1) * (1 - i * 0.2) * sin((Math.PI * t) / long) ** 2,
      air: 0.1
    })
    at += long + r(0.07, 0.13)
  }
  return finish(out, { cut: 600 })
}
export function lick(seed) {
  const r = dice(seed),
    out = blank(0.2)
  for (let i = 0; i < 9; i++)
    grain(out, r, 0.01 + i * r(0.009, 0.012), 0.014, r(1900, 3100), 1.6, 0.5 - i * 0.035)
  return finish(out, { cut: 500 })
}

// Out and in. Each beat is a small knock in the chest with its own strength,
// never a steady hum. Whole breaths fill the loop.
export const purr = inParts(function* (seed) {
  const r = dice(seed),
    breaths = 2,
    length = 4.6,
    over = 0.25,
    out = blank(length + over),
    one = length / breaths,
    pace = new Drift(r, 3)
  let t = 0,
    pulses = 0
  while (t < length + over - 0.05) {
    const u = (t % one) / one,
      outward = u < 0.54,
      v = outward ? u / 0.54 : (u - 0.54) / 0.46,
      swell = sin(Math.PI * v) ** 0.55 * (outward ? 1 : 0.62)
    const hit = swell * r(0.72, 1.1)
    for (const [f, d, g] of outward
      ? [
          [96, 0.014, 0.8],
          [215, 0.009, 1],
          [430, 0.006, 0.6],
          [880, 0.0032, 0.32]
        ]
      : [
          [118, 0.012, 0.6],
          [260, 0.008, 1],
          [560, 0.005, 0.56],
          [1150, 0.003, 0.32]
        ])
      ring(out, t, f * r(0.95, 1.05), d, g * hit, { attack: 0.0022 })
    grain(out, r, t, 0.02, outward ? 760 : 1250, 0.8, 0.34 * hit, 0.25)
    t += 1 / ((outward ? 25.4 : 27.6) * (1 + 0.05 * pace.run()) * r(0.97, 1.03))
    if (++pulses % 8 === 0) yield
  }
  yield* breath.parts(out, r, 0, length + over, {
    centre: () => 900,
    q: 0.8,
    level: q => 0.05 + 0.12 * sin((Math.PI * (q % one)) / one) ** 2
  })
  yield
  return seam(out, length, { cut: 60 })
})

// 嘿咻 is a small ball of felt. Two soft puffs with hardly any voice.
export function heyho(seed) {
  const r = dice(seed),
    out = blank(0.46),
    base = r(610, 720)
  for (const [at, long, from, to, g] of [
    [0, 0.085, 0.92, 1.12, 0.72],
    [r(0.115, 0.14), 0.15, 1.3, 0.94, 1]
  ]) {
    const start = round(at * RATE),
      n = round(long * RATE),
      wob = new Drift(r, 16)
    let phase = 0
    for (let i = 0; i < n; i++) {
      const u = i / n,
        f = base * (from + (to - from) * ease(0, 1, u)) * (1 + 0.012 * wob.run())
      phase += (tau * f) / RATE
      out[start + i] +=
        0.34 * g * sin(Math.PI * u) ** 1.4 * (sin(phase) + 0.31 * sin(2 * phase) + 0.09 * sin(3 * phase))
    }
    breath(out, r, at, long + 0.07, {
      centre: t => 1500 - 500 * ease(0, long, t),
      q: 1.1,
      level: t => 1.05 * g * ease(0, 0.02, t) * ease(long + 0.07, long * 0.4, t)
    })
  }
  return finish(out, { cut: 260, tail: 0.08, head: 0.006 })
}
