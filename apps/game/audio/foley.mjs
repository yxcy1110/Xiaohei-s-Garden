// Small contacts: pads on grass and stone, wool, water, food, twigs, bronze.
// Every recipe stacks a few short physical parts. A pad is soft, so the low
// knock is always quieter than the material it touches.
import { Drift, blank, breath, bubble, dice, ease, finish, grain, inParts, lowpass, ring } from './dsp.mjs'

const { PI, sin, exp, max } = Math
const spray = (out, r, from, long, count, tones, size, q, amp) => {
  for (let i = 0; i < count; i++) {
    const u = r() ** 1.5
    grain(out, r, from + u * long, r(...size), r(...tones), q, amp * r(0.35, 1) * (1 - 0.8 * u))
  }
}

// ---- paws on the ground --------------------------------------------------
const pads = {
  草: (out, r, at, g) => {
    ring(out, at, r(120, 150), 0.013, 0.3 * g, { attack: 0.004 })
    spray(out, r, at, 0.085, 10, [2300, 6200], [0.005, 0.018], 1.3, 0.55 * g)
    grain(out, r, at, 0.1, 1700, 0.8, 0.2 * g, 0.35)
  },
  石: (out, r, at, g) => {
    ring(out, at, r(165, 205), 0.008, 0.3 * g, { attack: 0.002 })
    grain(out, r, at, 0.024, r(900, 1250), 1.1, 0.95 * g, 0.15)
    grain(out, r, at + 0.003, 0.012, r(2500, 3300), 1.5, 0.3 * g, 0.2)
    if (r() < 0.45) grain(out, r, at + r(0.014, 0.024), 0.004, r(4300, 5600), 3, 0.24 * g, 0.2)
  },
  土: (out, r, at, g) => {
    ring(out, at, r(95, 118), 0.017, 0.55 * g, { attack: 0.004 })
    grain(out, r, at, 0.05, 620, 0.8, 0.6 * g, 0.2)
    spray(out, r, at + 0.01, 0.07, 7, [900, 2100], [0.003, 0.009], 1.6, 0.42 * g)
  },
  沙: (out, r, at, g) => {
    ring(out, at, r(105, 130), 0.012, 0.28 * g, { attack: 0.005 })
    spray(out, r, at, 0.1, 42, [1700, 5200], [0.002, 0.007], 1.7, 0.42 * g)
  },
  雪: (out, r, at, g) => {
    ring(out, at, r(90, 110), 0.018, 0.34 * g, { attack: 0.008 })
    const f = r(1150, 1500)
    for (let i = 0; i < 26; i++) {
      const u = i / 26
      grain(
        out,
        r,
        at + u * 0.12 + r(0.004),
        r(0.005, 0.013),
        f * (1 + 0.75 * u) * r(0.8, 1.25),
        1.9,
        0.5 * g * (1 - 0.65 * u)
      )
    }
  },
  水: (out, r, at, g) => {
    grain(out, r, at, 0.09, r(1100, 1600), 0.8, 0.5 * g, 0.2)
    for (let i = 0; i < 9; i++) {
      const u = r() ** 1.4
      bubble(out, at + 0.008 + 0.13 * u, r(1.7, 5.2 - 2.4 * u), 0.4 * g * r(0.3, 1) * (1 - 0.8 * u), 0.08)
    }
  }
}
const step = (id, seed) => {
  const r = dice(seed),
    out = blank(0.24)
  pads[id](out, r, 0.004, 1)
  return finish(out, { cut: 70 })
}
// Forepaws, hindpaws, then the weight behind them.
const landing = (id, seed) => {
  const r = dice(seed),
    out = blank(0.36),
    gap = r(0.022, 0.036)
  for (const [at, g] of [
    [0.004, 0.8],
    [0.004 + r(0.005, 0.01), 0.66],
    [0.004 + gap, 1],
    [0.004 + gap + r(0.004, 0.012), 0.75]
  ])
    pads[id](out, r, at, g)
  ring(out, 0.004 + gap, r(74, 88), 0.034, id === '雪' ? 0.5 : 0.42, { attack: 0.007 })
  return finish(out, { cut: 48 })
}

// ---- toys ----------------------------------------------------------------
const wool = (seed, hard) => {
  const r = dice(seed),
    out = blank(0.2)
  ring(out, 0.003, r(150, 185), 0.016, 0.62, { attack: 0.003 })
  ring(out, 0.003, r(330, 390), 0.008, 0.3 * hard, { attack: 0.002 })
  grain(out, r, 0.002, 0.05, r(760, 1050), 0.8, 0.5, 0.2)
  spray(out, r, 0.004, 0.06, 8, [1700, 3600], [0.004, 0.01], 1.4, 0.16 * hard)
  return finish(out, { cut: 80 })
}
const feather = seed => {
  const r = dice(seed),
    long = r(0.17, 0.25),
    out = blank(long + 0.06),
    flutter = new Drift(r, 38)
  breath(out, r, 0, long, {
    centre: t => 1500 + 2300 * sin((PI * t) / long),
    q: 0.9,
    level: t => sin((PI * t) / long) ** 1.6 * (1 + 0.5 * flutter.run()),
    air: 0.15
  })
  return finish(out, { cut: 500 })
}
const paper = seed => {
  const r = dice(seed),
    out = blank(0.34)
  let at = 0.004
  for (let i = 0; i < 24 && at < 0.27; i++) {
    const hit = r() ** 2
    grain(out, r, at, r(0.002, 0.007), r(1500, 6800), 2.2, 0.25 + hit)
    if (hit > 0.5) ring(out, at, r(900, 1900), 0.005, 0.3 * hit)
    at += r(0.002, 0.021)
  }
  return finish(out, { cut: 420 })
}
// Dry beans in a small gourd.
const beans = seed => {
  const r = dice(seed),
    out = blank(0.4)
  for (let i = 0; i < 19; i++) {
    const u = r() ** 1.5,
      at = 0.004 + u * 0.27,
      g = (1 - u) * r(0.4, 1)
    ring(out, at, r(980, 1240), 0.008, 0.36 * g)
    ring(out, at, r(2050, 2800), 0.005, 0.3 * g)
    grain(out, r, at, 0.005, r(3000, 5200), 1.6, 0.42 * g)
  }
  return finish(out, { cut: 300 })
}
const driedFish = seed => {
  const r = dice(seed),
    out = blank(0.24)
  for (const [at, g] of [
    [0.004, 1],
    [r(0.055, 0.08), 0.45],
    [r(0.1, 0.12), 0.2]
  ]) {
    ring(out, at, r(520, 680), 0.007, 0.5 * g)
    grain(out, r, at, 0.018, r(1500, 2300), 1.1, 0.8 * g, 0.15)
  }
  return finish(out, { cut: 180 })
}

// ---- eating, drinking, water ---------------------------------------------
const crunch = seed => {
  const r = dice(seed),
    out = blank(0.42)
  for (const [from, g] of [
    [0.004, 1],
    [r(0.13, 0.17), 0.7],
    [r(0.26, 0.29), 0.4]
  ])
    for (let i = 0; i < 9; i++) {
      const at = from + r(0.055)
      grain(out, r, at, r(0.003, 0.009), r(1100, 3300), 1.7, g * r(0.3, 1))
      if (i % 3 === 0) ring(out, at, r(380, 640), 0.006, 0.28 * g)
    }
  return finish(out, { cut: 220 })
}
const lap = seed => {
  const r = dice(seed),
    out = blank(0.19)
  grain(out, r, 0.003, 0.022, r(1500, 2100), 1.3, 0.42, 0.2)
  bubble(out, 0.012, r(3.1, 4.4), 0.8, 0.16)
  bubble(out, r(0.04, 0.062), r(1.9, 2.7), 0.42, 0.16)
  if (r() < 0.6) bubble(out, r(0.07, 0.1), r(1.3, 1.9), 0.25, 0.12)
  return finish(out, { cut: 200 })
}
const splash = (seed, size) => {
  const r = dice(seed),
    long = 0.32 + 0.5 * size,
    out = blank(long + 0.25)
  breath(out, r, 0, long, {
    centre: t => 700 + 1500 * ease(0, 0.09, t) - 900 * ease(0.1, long, t),
    q: 0.7,
    level: t => ease(0, 0.012, t) * exp(-t / (0.06 + 0.09 * size)),
    air: 0.12
  })
  const n = Math.round(14 + 42 * size)
  for (let i = 0; i < n; i++) {
    const u = r() ** 1.7
    bubble(out, 0.02 + u * long, r(1.5, 3.4 + 6 * size * (1 - u)), 0.42 * r(0.25, 1) * (1 - 0.86 * u), 0.08)
  }
  return finish(out, { cut: 90, tail: 0.1 })
}

// ---- trees, snow, leaves -------------------------------------------------
const rustle = seed => {
  const r = dice(seed),
    out = blank(0.72),
    a = r(0.1, 0.16),
    b = r(0.34, 0.42)
  for (let i = 0; i < 95; i++) {
    const at = r(0.62),
      g = exp(-(((at - a) / 0.075) ** 2)) + 0.62 * exp(-(((at - b) / 0.11) ** 2))
    grain(out, r, at, r(0.006, 0.026), r(1500, 5600), 1.2, g * r(0.3, 1))
  }
  ring(out, r(0.03, 0.06), r(230, 300), 0.012, 0.16)
  return finish(out, { cut: 260, tail: 0.12 })
}
const snowfall = seed => {
  const r = dice(seed),
    out = blank(0.42)
  ring(out, 0.004, r(84, 102), 0.03, 0.5, { attack: 0.01 })
  grain(out, r, 0, 0.13, 460, 0.7, 0.9, 0.22)
  spray(out, r, 0.03, 0.28, 30, [900, 2700], [0.004, 0.012], 1.4, 0.2)
  return finish(out, { cut: 55, tail: 0.1 })
}
const shaken = seed => {
  const r = dice(seed),
    out = blank(0.55)
  for (let i = 0; i < 17; i++) {
    const at = 0.004 + r() ** 1.3 * 0.42,
      g = r(0.3, 1)
    grain(out, r, at, 0.006, r(2300, 4700), 1.3, 0.5 * g, 0.2)
    if (i % 3 === 0) bubble(out, at + 0.004, r(1.5, 2.8), 0.34 * g, 0.12)
  }
  return finish(out, { cut: 300, tail: 0.08 })
}
const dryLeaves = seed => {
  const r = dice(seed),
    out = blank(0.4)
  for (let i = 0; i < 36; i++) {
    const u = r()
    grain(
      out,
      r,
      0.004 + u * 0.31,
      r(0.002, 0.009),
      r(1900, 6400),
      1.9,
      r() ** 2 * sin(PI * (0.12 + 0.86 * u))
    )
  }
  grain(out, r, 0.01, 0.3, 2300, 0.8, 0.08, 0.4)
  return finish(out, { cut: 420 })
}

// ---- bronze coins --------------------------------------------------------
// A cast coin with a square hole. Its modes are not a chord, each is split in
// two, and the hand-worn metal dies quickly.
const coin = (out, r, at, g, ringing, f) => {
  for (const [k, d, a] of [
    [1, 0.075, 0.5],
    [1.71, 0.052, 0.42],
    [2.43, 0.034, 0.26],
    [3.17, 0.02, 0.17]
  ]) {
    const split = r(0.006, 0.013)
    ring(out, at, f * k, d * ringing * r(0.7, 1.2), 0.6 * a * g)
    ring(out, at, f * k * (1 + split), d * ringing * r(0.6, 1), 0.4 * a * g)
  }
  grain(out, r, at, 0.007, r(3600, 5600), 1.2, 0.5 * g, 0.12)
  ring(out, at, r(620, 820), 0.005, 0.16 * g)
}
function* coins(seed, count, long, gather = false) {
  const r = dice(seed),
    out = blank(long + 0.34)
  for (let i = 0; i < count; i++) {
    const u = (i + r(0.8)) / count
    let at = 0.004 + u * long,
      g = r(0.45, 1) * (gather ? 0.5 + 0.5 * u : 1 - 0.55 * u),
      gap = r(0.05, 0.085)
    const f = r(2150, 3500)
    coin(out, r, at, g, gather ? 0.42 : 1, f)
    if (!gather)
      for (let k = 0; k < 2; k++) {
        at += gap
        g *= 0.42
        gap *= 0.6
        if (at < long + 0.12) coin(out, r, at, g, 0.7, f)
      }
    yield
  }
  return finish(lowpass(out, gather ? 3400 : 5600, 0.5), { cut: 380, tail: 0.16 })
}

// ---- the ink gate --------------------------------------------------------
// Air drawn into a hollow, then let go. No tone and no sparkle.
const gate = (seed, out1) => {
  const r = dice(seed),
    long = out1 ? 0.55 : 0.62,
    out = blank(long + 0.12),
    curl = new Drift(r, 13)
  breath(out, r, 0, long + 0.1, {
    centre: out1 ? t => 1250 - 830 * ease(0, long * 0.8, t) : t => 340 + 1150 * ease(0, long, t) ** 1.4,
    q: 1.3,
    level: out1
      ? t => ease(0, 0.05, t) * exp(-t / 0.17) * (1 + 0.2 * curl.run())
      : t => ease(0, long * 0.82, t) ** 1.5 * ease(long + 0.08, long * 0.86, t) * (1 + 0.2 * curl.run()),
    air: 0.04
  })
  for (let i = 0; i < 4; i++) bubble(out, (out1 ? 0.04 : long * 0.55) + r(0.16), r(6, 11), 0.07, 0.2)
  return finish(out, { cut: 110, tail: 0.12, head: 0.01 })
}

// ---- wood, ice, fruit, small friend --------------------------------------
const wood = (seed, f) => {
  const r = dice(seed),
    out = blank(0.36)
  for (const [k, d, g] of [
    [1, 0.045, 1],
    [2.32, 0.022, 0.42],
    [3.9, 0.012, 0.2]
  ])
    ring(out, 0.003, f * k * r(0.95, 1.05), d, 0.6 * g, { attack: 0.002 })
  grain(out, r, 0.002, 0.02, f * 5, 0.9, 0.35, 0.15)
  return finish(out, { cut: 60 })
}
// Stick and slip in a dry joint. Uneven, so it never becomes a note.
const creak = seed => {
  const r = dice(seed),
    out = blank(0.6)
  let at = 0.01,
    gap = r(0.022, 0.028)
  for (let i = 0; i < 26 && at < 0.5; i++) {
    const g = sin((PI * at) / 0.52) * r(0.4, 1)
    ring(out, at, r(480, 540), 0.007, 0.4 * g)
    ring(out, at, r(1080, 1290), 0.004, 0.3 * g)
    grain(out, r, at, 0.004, 1900, 1.4, 0.3 * g)
    gap *= r(0.9, 1.07)
    at += max(0.007, gap)
  }
  return finish(out, { cut: 240, tail: 0.1 })
}
const iceCrack = seed => {
  const r = dice(seed),
    out = blank(0.5)
  for (let i = 0; i < 7; i++) {
    const at = 0.004 + r() ** 2 * 0.24,
      g = r(0.3, 1)
    grain(out, r, at, 0.004, r(2600, 6200), 1.4, g, 0.1)
    ring(out, at, r(740, 1900), r(0.008, 0.024), 0.24 * g, { rise: -2.2 })
  }
  return finish(out, { cut: 260, tail: 0.1 })
}
const fruit = (seed, id) => {
  const r = dice(seed)
  if (id === '水') return splash(seed, 0.12)
  const out = blank(0.26)
  ring(out, 0.003, r(190, 240), 0.018, 0.6, { attack: 0.002 })
  ring(out, 0.003, r(430, 540), 0.009, 0.36)
  if (id === '草') spray(out, r, 0.003, 0.07, 8, [2200, 5200], [0.004, 0.012], 1.4, 0.3)
  if (id === '石') grain(out, r, 0.002, 0.012, 1700, 1, 0.8, 0.12)
  if (id === '瓦') {
    ring(out, 0.003, r(980, 1150), 0.026, 0.5)
    ring(out, 0.003, r(2250, 2600), 0.013, 0.32)
    grain(out, r, 0.002, 0.012, 3100, 1.1, 0.5, 0.12)
  }
  return finish(out, { cut: 90 })
}
const felt = seed => {
  const r = dice(seed),
    out = blank(0.16)
  ring(out, 0.003, r(210, 260), 0.012, 0.6, { attack: 0.004 })
  grain(out, r, 0.002, 0.05, r(620, 900), 0.8, 0.5, 0.25)
  return finish(out, { cut: 110 })
}
const pawHit = seed => {
  const r = dice(seed),
    out = blank(0.14)
  ring(out, 0.003, r(170, 210), 0.01, 0.4, { attack: 0.003 })
  grain(out, r, 0.002, 0.045, r(1200, 1700), 0.8, 0.55, 0.25)
  return finish(out, { cut: 120 })
}

// name: [variants, recipe]
export const foley = {
  步草: [5, s => step('草', s)],
  步石: [5, s => step('石', s)],
  步土: [4, s => step('土', s)],
  步沙: [4, s => step('沙', s)],
  步雪: [4, s => step('雪', s)],
  步水: [4, s => step('水', s)],
  落草: [3, s => landing('草', s)],
  落石: [3, s => landing('石', s)],
  落土: [2, s => landing('土', s)],
  落沙: [2, s => landing('沙', s)],
  落雪: [2, s => landing('雪', s)],
  落水: [2, s => splash(s, 0.45)],
  拨球: [3, s => wool(s, 1)],
  弹球: [3, s => wool(s, 0.35)],
  羽毛: [3, feather],
  纸团: [3, paper],
  响豆: [3, beans],
  鱼干: [2, driedFish],
  咀嚼: [4, crunch],
  舔水: [5, lap],
  入水: [3, s => splash(s, 1)],
  划水: [4, s => splash(s, 0.2)],
  摇枝: [4, rustle],
  落雪团: [3, snowfall],
  抖水: [3, shaken],
  踏叶: [4, dryLeaves],
  铜钱: [4, inParts(s => coins(s, 1, 0.01))],
  铜钱散: [2, inParts(s => coins(s, 11, 0.62))],
  铜钱翻: [3, inParts(s => coins(s, 6, 0.2))],
  铜钱叠: [2, inParts(s => coins(s, 8, 0.42, true))],
  入洞: [2, s => gate(s, false)],
  出洞: [2, s => gate(s, true)],
  船碰: [3, s => wood(s, 148)],
  竹碰: [4, s => wood(s, 415)],
  椅响: [3, creak],
  冰裂: [3, iceCrack],
  果草: [2, s => fruit(s, '草')],
  果石: [2, s => fruit(s, '石')],
  果瓦: [2, s => fruit(s, '瓦')],
  果水: [2, s => fruit(s, '水')],
  小跳: [4, felt],
  轻拍: [3, pawHit]
}
