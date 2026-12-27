// Ten wild plants. Each builder first rolls a plan (stems, heads, tilts) and
// then models it for one level: 0 close, 1 middle distance, 2 far. The plan
// spends the same random numbers on every level, so nothing jumps on a swap.
// One unit is 16 cm; most blossoms open between .48 and 1.19 units.
import * as T from '#three/three.module.js'
import {
  Sprig,
  skin,
  dice,
  grain,
  ink,
  blend,
  ramp,
  mix,
  smooth,
  vec,
  bezier,
  slope,
  aim,
  tau
} from './flora-kit.mjs'
const S = Math.sin,
  C = Math.cos,
  PI = Math.PI
const list = (...hex) => hex.map(ink)
const greens = {
  fresh: list('#35804f', '#62ae4a', '#b0db60'),
  deep: list('#2a7150', '#4b9a4e', '#98cd62'),
  blue: list('#3a7a59', '#66a460', '#aed382'),
  lime: list('#3f8546', '#7dbb45', '#cbe569'),
  stalk: list('#3b7f4d', '#8dbb59'),
  wine: list('#4d7a4b', '#8f9a58')
}
// Outlines: half width 0..1 along the length 0..1.
const kite = t => (t < 0.01 || t > 0.99 ? 0 : 1)
const fan = t => (t < 0.01 ? 0 : 1)
const round = (t, from, len) => (t < from ? 1 : Math.sqrt(Math.max(0, 1 - ((t - from) / len) ** 2)))
const shapes = {
  daisy: t => (0.4 + 0.6 * smooth(0, 0.6, t)) * (1 - 0.52 * smooth(0.8, 1, t)),
  aster: t => (0.42 + 0.58 * smooth(0, 0.5, t)) * (1 - 0.74 * smooth(0.62, 1, t)),
  cup: t => (0.24 + 0.76 * smooth(0, 0.6, t)) * round(t, 0.6, 0.435),
  poppy: t => (0.24 + 0.76 * smooth(0, 0.62, t)) * round(t, 0.6, 0.43),
  lip: t => (t > 0.995 ? 0 : (0.3 + 0.7 * smooth(0, 0.5, t)) * round(t, 0.5, 0.53)),
  strap: t => (0.55 + 0.45 * smooth(0, 0.5, t)) * (1 - 0.45 * smooth(0.8, 1, t)),
  lance: t => (t > 0.995 ? 0 : (0.22 + 0.78 * smooth(0, 0.36, t)) * (1 - smooth(0.34, 1.12, t) * 1.0)),
  spoon: t => (t > 0.995 ? 0 : (0.16 + 0.84 * smooth(0.18, 0.66, t)) * Math.sqrt(1 - smooth(0.68, 1.08, t))),
  broad: t =>
    t < 0.005 || t > 0.995 ? 0 : Math.pow(S(PI * Math.pow(t, 0.7)), 0.8) * (1 - 0.3 * smooth(0.6, 0.95, t)),
  heart: t =>
    t > 0.995
      ? 0
      : t < 0.005
        ? 0.34
        : Math.pow(S(PI * Math.pow(0.13 + 0.87 * t, 0.86)), 0.62) * (1 + 0.12 * S(t * 21) * t),
  saw: t =>
    t < 0.005 || t > 0.995
      ? 0
      : (0.18 + 0.82 * smooth(0, 0.72, t)) * (1 - smooth(0.72, 1.08, t)) * (1 + 0.34 * S(t * 31))
}
const pick = (lod, ...v) => v[lod]

function stalk(r, k, n, h, out, { turn = 0, lean = 0.3, root = 0.05 } = {}) {
  const a = ((k + r() * 0.62) / n) * tau + turn,
    b = a + (r() - 0.5) * 0.8
  return [
    vec(S(a) * root * r(), 0, C(a) * root * r()),
    vec(S(b) * out * lean, h * (0.56 + 0.14 * r()), C(b) * out * lean),
    vec(S(a) * out, h, C(a) * out)
  ]
}
const samples = (q, n, a = 0, b = 1) => Array.from({ length: n + 1 }, (_, i) => bezier(q, mix(a, b, i / n)))
function shaft(b, lod, q, r, colors = greens.stalk, end = 0.72) {
  if (lod === 2) b.stem([q[0], bezier(q, 0.55), q[2]], r * 1.25, 0, 3, colors[0], colors[1])
  else b.stem(samples(q, pick(lod, 5, 2)), r, r * end, pick(lod, 5, 3), colors[0], colors[1])
}
// Flower axis: along the stem, partly straightened toward the sky.
function facing(q, r, open = 0.5, jitter = 0.34) {
  const d = slope(q, 1)
  d.x = d.x * (1 - open) + (r() - 0.5) * jitter
  d.z = d.z * (1 - open) + (r() - 0.5) * jitter
  d.y = Math.max(0.2, d.y) + open
  return d.normalize()
}
function leafy(
  b,
  lod,
  {
    at,
    yaw,
    len,
    wid,
    pitch = 0.6,
    bend = -0.9,
    shape = shapes.lance,
    colors = greens.fresh,
    kind = skin.leaf,
    cup = 0.12,
    fold = 0.26,
    wave = 0,
    waves = 3,
    twist = 0,
    sway = 1,
    fine = 0,
    seed = 0
  }
) {
  const f = grain(seed, 3, 1)
  b.blade({
    at,
    yaw,
    len,
    wid,
    pitch,
    bend,
    shape: lod === 2 ? kite : shape,
    kind,
    cup,
    fold,
    wave: lod ? 0 : wave,
    waves,
    twist,
    sway,
    seed: f,
    soft: 0.12,
    rows: pick(
      lod,
      fine ? [0, 0.05, 0.16, 0.3, 0.46, 0.62, 0.77, 0.89, 0.96, 1] : [0, 0.18, 0.42, 0.68, 0.88, 1],
      fine ? [0, 0.16, 0.48, 0.8, 1] : [0, 0.42, 1],
      [0, 0.46, 1]
    ),
    cols: pick(lod, fine ? [-1, -0.55, 0, 0.55, 1] : [-1, 0, 1], [-1, 0, 1], [-1, 1]),
    paint: (t, s) => {
      const c = ramp(colors, t * 0.86 + 0.05)
      return blend(c, colors[2], 0.24 * Math.abs(s) + (f - 0.5) * 0.12)
    }
  })
}
function dome(b, lod, r, h, colors, y = 0, kind = skin.disc) {
  b.lathe(
    pick(
      lod,
      [
        [r, y],
        [r * 0.86, y + h * 0.55],
        [r * 0.48, y + h * 0.92],
        [0, y + h]
      ],
      [
        [r, y],
        [r * 0.6, y + h * 0.8],
        [0, y + h]
      ],
      [
        [r, y],
        [0, y + h]
      ]
    ),
    pick(lod, 10, 6, 4),
    colors,
    kind
  )
}
// A ring of petals around the current head frame.
function rays(
  b,
  lod,
  {
    n,
    core,
    len,
    wid,
    shape = shapes.daisy,
    pitch = 0.1,
    bend = -0.3,
    colors,
    seed,
    cup = -0.3,
    layers = 2,
    soft = 0.35,
    count = [n, Math.ceil(n * 0.65), 8],
    loose = 0.2,
    y = 0,
    near = [0, 0.36, 0.78, 1]
  }
) {
  const m = pick(lod, ...count)
  for (let i = 0; i < m; i++) {
    const g = grain(seed, i, 1),
      h = grain(seed, i, 2),
      a = ((i + (g - 0.5) * 0.4) / m) * tau,
      over = layers > 1 ? i % layers : 0
    b.blade({
      at: [S(a) * core, y + over * 0.006, C(a) * core],
      yaw: a + (h - 0.5) * 0.12,
      pitch: pitch + (g - 0.5) * loose + over * 0.09,
      bend: bend * (0.7 + 0.6 * h),
      len: len * (0.88 + 0.17 * h) * (over ? 0.94 : 1),
      wid: wid * Math.pow(n / m, 0.92) * (lod === 2 ? 0.92 : 1),
      shape: pick(lod, shape, kite, fan),
      rows: pick(lod, near, [0, 0.72, 1], [0, 1]),
      cup: lod === 2 ? 0 : cup,
      twist: (h - 0.5) * 0.35,
      soft,
      kind: skin.petal,
      sway: 0.16,
      paint: t => blend(ramp(colors, t), colors[colors.length - 1], (g - 0.5) * 0.12)
    })
  }
}
function sepals(b, lod, n, len, wid, pitch = -0.1, colors = greens.fresh, bend = 0.9) {
  if (!lod)
    for (let i = 0; i < n; i++)
      b.blade({
        yaw: (i / n) * tau + 0.3,
        pitch,
        bend,
        len,
        wid,
        shape: shapes.lance,
        rows: [0, 0.5, 1],
        kind: skin.stem,
        paint: t => ramp(colors, t * 0.7)
      })
}

const daisyInk = { petal: list('#c3cfae', '#dfe1d8', '#ebeae3'), core: list('#d98a16', '#f7bd29', '#ffe068') }
function daisy(b, r, lod, v) {
  const n = 3 + (v % 2),
    plan = []
  for (let k = 0; k < n; k++) {
    const q = stalk(r, k, n, 0.47 + 0.36 * r() + (k === 0 ? 0.13 : 0), 0.12 + 0.2 * r())
    plan.push([q, facing(q, r, 0.45, 0.5), 0.106 + 0.036 * r(), r() * tau, r()])
  }
  const L = 6 + v,
    turn = r() * tau
  for (let i = 0; i < pick(lod, L, 5, 2); i++) {
    const g = grain(v, i, 4)
    leafy(b, lod, {
      at: [0, 0.02, 0],
      yaw: turn + i * 2.4,
      len: 0.26 + 0.16 * g,
      wid: 0.052 + 0.018 * g,
      pitch: 1.05 - 0.3 * g,
      bend: -0.8,
      shape: shapes.spoon,
      seed: i + v * 9
    })
  }
  plan.forEach(([q, axis, R, spin, open], k) => {
    b.free()
    shaft(b, lod, q, 0.0135)
    if (!lod)
      leafy(b, 1, { at: bezier(q, 0.42).toArray(), yaw: spin, len: 0.15, wid: 0.026, pitch: 0.75, seed: k })
    b.frame(q[2], aim(axis, spin), 1)
    const shut = k === n - 1 && open > 0.55
    sepals(b, lod, 7, 0.05, 0.015)
    rays(b, lod, {
      n: 16,
      core: 0.034,
      len: shut ? R * 0.85 : R,
      wid: 0.0215,
      pitch: shut ? 0.9 : 0.12 + 0.2 * open,
      bend: shut ? -0.2 : -0.5,
      colors: daisyInk.petal,
      seed: v * 7 + k
    })
    dome(b, lod, 0.044, 0.034, daisyInk.core, 0.003)
  })
}
const asterInk = { petal: list('#6a5fd0', '#8579e8', '#b3a8fb'), core: list('#c97a18', '#f4b62c', '#ffdc62') }
function aster(b, r, lod, v) {
  const H = 0.74 + 0.2 * r(),
    main = stalk(r, 0, 1, H, 0.12, { turn: r() * tau }),
    heads = []
  const n = 5 + v
  for (let k = 0; k < n; k++) {
    const t = 0.52 + 0.44 * (k / n),
      a = k * 2.4 + r(),
      o = bezier(main, t),
      out = 0.15 + 0.13 * r(),
      h = 0.16 + 0.17 * r()
    const q = k
      ? [
          o,
          vec(o.x + S(a) * out * 0.75, o.y + h * 0.38, o.z + C(a) * out * 0.75),
          vec(o.x + S(a) * out, Math.min(H + 0.12, o.y + h), o.z + C(a) * out)
        ]
      : main
    heads.push([q, facing(q, r, 0.45, 0.4), 0.112 + 0.034 * r(), r() * tau])
  }
  shaft(b, lod, main, 0.0165, greens.wine)
  for (let i = 0; i < pick(lod, 9, 5, 2); i++) {
    const t = 0.06 + 0.075 * i * pick(lod, 1, 1.7, 3),
      o = bezier(main, Math.min(0.8, t)),
      g = grain(v, i, 8)
    leafy(b, lod, {
      at: o.toArray(),
      yaw: i * 2.4 + v,
      len: 0.29 - 0.012 * i + 0.05 * g,
      wid: 0.036,
      pitch: 0.75,
      bend: -1.05,
      colors: greens.blue,
      seed: i + 20
    })
  }
  heads.forEach(([q, axis, R, spin], k) => {
    b.free()
    if (k && lod < 2) b.stem(samples(q, pick(lod, 3, 1)), 0.0095, 0.0075, 3, greens.wine[1], greens.stalk[1])
    b.frame(q[2], aim(axis, spin), 1)
    sepals(b, lod, 6, 0.055, 0.018, 0.1)
    rays(b, lod, {
      n: 19,
      core: 0.036,
      len: R,
      wid: 0.0185,
      shape: shapes.aster,
      pitch: 0.2,
      bend: -0.42,
      colors: asterInk.petal,
      seed: v * 11 + k,
      count: [19, 11, 7],
      loose: 0.26
    })
    dome(b, lod, 0.047, 0.034, asterInk.core, 0.004)
  })
}
const spireInk = list('#4448ba', '#6a6be0', '#a69bf5'),
  spireBud = list('#5f7fa0', '#7a86cf', '#8f8fe0')
function salvia(b, r, lod, v) {
  const n = 2 + (v % 2),
    plan = []
  for (let k = 0; k < n; k++)
    plan.push([stalk(r, k, n, k ? 0.78 + 0.2 * r() : 1.02 + 0.17 * r(), 0.07 + 0.13 * r()), r() * tau])
  for (let i = 0; i < pick(lod, 9, 6, 2); i++) {
    const g = grain(v, i, 5)
    leafy(b, lod, {
      at: [0, 0.03 + 0.05 * g, 0],
      yaw: i * 2.4 + v,
      len: 0.33 + 0.17 * g,
      wid: 0.066,
      pitch: 1.05 - 0.35 * g,
      bend: -1.1,
      wave: 0.14,
      colors: greens.blue,
      seed: i + 40
    })
  }
  plan.forEach(([q, spin], k) => {
    b.free()
    shaft(b, lod, q, 0.0165, [greens.stalk[0], ink('#6673a8')], 0.4)
    const m = pick(lod, 30, 17, 8)
    for (let i = 0; i < m; i++) {
      const f = i / (m - 1),
        t = mix(0.42, 0.99, f),
        o = bezier(q, t),
        g = grain(v * 3 + k, i, 6),
        a = spin + i * 2.4 + g * 0.5,
        young = smooth(0.66, 1, f)
      const size = mix(0.112, 0.034, smooth(0.1, 1, f)) * (0.86 + 0.28 * g),
        c = young > 0.6 ? spireBud : spireInk
      const at = [o.x + S(a) * 0.012, o.y, o.z + C(a) * 0.012]
      if (lod === 0) {
        b.blade({
          at,
          yaw: a,
          pitch: 0.95 - young * 0.1,
          bend: -0.9,
          len: size * 0.95,
          wid: size * 0.33,
          shape: shapes.lip,
          rows: [0, 0.45, 0.82, 1],
          cup: -0.6,
          soft: 0.1,
          kind: skin.petal,
          sway: 0.2,
          paint: x => ramp(c, x * 0.8)
        })
        b.blade({
          at,
          yaw: a,
          pitch: 0.35 + young * 0.6,
          bend: -1.75,
          len: size * 1.25,
          wid: size * 0.43,
          shape: shapes.lip,
          rows: [0, 0.45, 0.82, 1],
          cup: 0.35,
          soft: 0.15,
          kind: skin.petal,
          sway: 0.2,
          paint: x => ramp(c, 0.2 + x * 0.8)
        })
      } else
        b.blade({
          at,
          yaw: a,
          pitch: 0.62,
          bend: -1.1,
          len: size * pick(lod, 1, 1.32, 1.5),
          wid: size * pick(lod, 1, 0.62, 1.05),
          shape: kite,
          rows: [0, 0.62, 1],
          soft: 0.15,
          kind: skin.petal,
          sway: 0.2,
          paint: x => ramp(c, 0.1 + x * 0.85)
        })
    }
  })
}
const goldInk = { petal: list('#f1a512', '#ffcf2b', '#ffe871'), core: list('#a8a52a', '#d9c63c', '#f4e27a') }
function buttercup(b, r, lod, v) {
  const n = 4 + v,
    plan = []
  for (let k = 0; k < n; k++) {
    const q = stalk(r, k, n, 0.5 + 0.33 * r(), 0.13 + 0.19 * r(), { lean: 0.22 })
    plan.push([q, facing(q, r, 0.5, 0.5), 0.107 + 0.03 * r(), r() * tau])
  }
  for (let i = 0; i < pick(lod, 5, 4, 2); i++) {
    const a = i * 2.4 + v,
      g = grain(v, i, 3),
      L = 0.17 + 0.1 * g
    if (lod === 2) {
      leafy(b, lod, { at: [0, 0.05, 0], yaw: a, len: L * 1.8, wid: 0.1, seed: i })
      continue
    }
    // Three-lobed leaf on its own short stalk.
    const tip = [S(a) * L * 0.6, 0.13 + 0.14 * g, C(a) * L * 0.6]
    b.stem([vec(), vec(...tip)], 0.008, 0.006, 3, greens.stalk[0], greens.stalk[1])
    for (const u of [-1, 0, 1])
      leafy(b, Math.max(lod, u ? 1 : 0), {
        at: tip,
        yaw: a + u * 0.82,
        len: L * (u ? 0.82 : 1),
        wid: 0.05,
        pitch: 0.42,
        bend: -0.9,
        shape: shapes.saw,
        colors: greens.deep,
        seed: i * 3 + u
      })
  }
  plan.forEach(([q, axis, R, spin], k) => {
    b.free()
    shaft(b, lod, q, 0.0105)
    b.frame(q[2], aim(axis, spin), 1)
    sepals(b, lod, 5, 0.06, 0.02, 0.15)
    const m = pick(lod, 6, 6, 6)
    for (let i = 0; i < m; i++) {
      const g = grain(v * 5 + k, i, 7),
        inner = i % 2
      b.blade({
        at: [0, 0.004 + inner * 0.004, 0],
        yaw: ((i + 0.2 * (g - 0.5)) / m) * tau,
        pitch: 0.52 + inner * 0.16,
        bend: -0.62,
        len: R * (0.94 + 0.12 * g),
        wid: R * 0.54,
        shape: pick(lod, shapes.cup, kite, fan),
        rows: pick(lod, [0, 0.3, 0.62, 0.88, 1], [0, 0.68, 1], [0, 1]),
        cols: pick(lod, [-1, 0, 1], [-1, 1], [-1, 1]),
        cup: 0.34,
        wave: 0.05,
        soft: 0.25,
        kind: skin.petal,
        sway: 0.1,
        seed: g,
        paint: t => ramp(goldInk.petal, t)
      })
    }
    if (lod < 2) dome(b, 1, 0.03, 0.03, goldInk.core, 0.012)
  })
}
const bellInk = list('#bcc5ff', '#939ef4', '#6d79de', '#6c7fbd')
function bellflower(b, r, lod, v) {
  const n = 2 + (v % 2),
    plan = []
  for (let k = 0; k < n; k++) {
    const q = stalk(r, k, n, k ? 0.72 + 0.16 * r() : 0.96 + 0.2 * r(), 0.16 + 0.16 * r(), { lean: 0.12 }),
      bells = []
    const from = r() * tau
    for (let i = 0; i < 5; i++)
      bells.push([
        0.985 - i * 0.112,
        from + i * 2.4 + r() * 0.5,
        0.062 + 0.02 * r() + i * 0.003,
        0.4 + 0.45 * r()
      ])
    plan.push([q, bells])
  }
  for (let i = 0; i < pick(lod, 8, 5, 2); i++) {
    const g = grain(v, i, 2)
    leafy(b, lod, {
      at: [0, 0.02, 0],
      yaw: i * 2.4,
      len: 0.25 + 0.15 * g,
      wid: 0.05,
      pitch: 0.95,
      bend: -1,
      shape: shapes.spoon,
      colors: greens.deep,
      seed: i + 60
    })
  }
  plan.forEach(([q, bells], k) => {
    b.free()
    shaft(b, lod, q, 0.013, greens.wine, 0.5)
    if (lod < 2)
      for (let i = 0; i < 5; i++) {
        const o = bezier(q, 0.2 + i * 0.11)
        leafy(b, 1, {
          at: o.toArray(),
          yaw: i * 2.4 + k,
          len: 0.19 - 0.02 * i,
          wid: 0.017,
          pitch: 0.8,
          colors: greens.deep,
          seed: i
        })
      }
    bells.forEach(([t, a, R, tip]) => {
      const o = bezier(q, t),
        e = vec(o.x + S(a) * 0.095, o.y + 0.03, o.z + C(a) * 0.095)
      b.free()
      if (lod < 2)
        b.stem(
          [o, vec(mix(o.x, e.x, 0.55), e.y + 0.03, mix(o.z, e.z, 0.55)), e],
          0.0065,
          0.0055,
          3,
          greens.wine[1],
          greens.wine[1]
        )
      b.frame(e, aim(vec(S(a) * tip, 1, C(a) * tip).normalize(), a), 0.55)
      const L = R * 1.55
      b.lathe(
        pick(
          lod,
          [
            [R * 1.1, -L * 1.02],
            [R * 0.76, -L * 0.74],
            [R * 0.54, -L * 0.2],
            [0, 0]
          ],
          [
            [R, -L],
            [R * 0.6, -L * 0.4],
            [0, 0]
          ],
          [
            [R * 1.05, -L],
            [0, 0]
          ]
        ),
        pick(lod, 15, 6, 4),
        bellInk,
        skin.petal,
        { lobe: pick(lod, 0.085, 0, 0), lobes: 5 }
      )
      if (!lod)
        for (let i = 0; i < 5; i++)
          b.blade({
            at: [0, 0.004, 0],
            yaw: (i / 5) * tau,
            pitch: -0.2,
            bend: -1.1,
            len: 0.045,
            wid: 0.009,
            shape: shapes.lance,
            rows: [0, 0.5, 1],
            kind: skin.stem,
            paint: x => ramp(greens.deep, x)
          })
    })
  })
}
const poppyInk = {
  petal: list('#c9402c', '#f8713f', '#ffa268'),
  core: list('#5c6b39', '#9fae58', '#c9cf7d'),
  dark: list('#2d2436', '#4b3a55')
}
function poppy(b, r, lod, v) {
  const n = 1 + v,
    plan = []
  for (let k = 0; k < n; k++) {
    const q = stalk(r, k, n, 0.92 + 0.26 * r() - k * 0.2, 0.1 + 0.16 * r(), { lean: 0.6 })
    plan.push([q, facing(q, r, 0.42, 0.3), 0.285 + 0.045 * r(), r() * tau])
  }
  const a = r() * tau,
    h = 0.62 + 0.12 * r(),
    bud = [vec(), vec(S(a) * 0.05, h * 0.9, C(a) * 0.05), vec(S(a) * 0.2, h, C(a) * 0.2)]
  for (let i = 0; i < pick(lod, 8, 6, 3); i++) {
    const g = grain(v, i, 5)
    leafy(b, lod, {
      at: [0, 0.02, 0],
      yaw: i * 2.4,
      len: 0.38 + 0.2 * g,
      wid: 0.072,
      pitch: 1.1 - 0.35 * g,
      bend: -1.15,
      shape: shapes.saw,
      colors: greens.blue,
      wave: 0.2,
      seed: i + 80
    })
  }
  plan.forEach(([q, axis, R, spin], k) => {
    b.free()
    shaft(b, lod, q, 0.0155, [greens.stalk[0], ink('#9aa95c')])
    b.frame(q[2], aim(axis, spin), 1)
    for (let i = 0; i < 6; i++) {
      const g = grain(v + k, i, 9),
        inner = i % 2
      b.blade({
        at: [0, inner * 0.012, 0],
        yaw: ((i + (g - 0.5) * 0.3) / 6) * tau,
        pitch: 0.46 + inner * 0.34,
        bend: -0.72 + inner * 0.2,
        len: R * (inner ? 0.86 : 1),
        wid: R * (inner ? 0.5 : 0.61),
        shape: pick(lod, shapes.poppy, kite, fan),
        rows: pick(lod, [0, 0.2, 0.44, 0.66, 0.84, 0.95, 1], [0, 0.7, 1], [0, 1]),
        cols: pick(lod, [-1, -0.5, 0, 0.5, 1], [-1, 0, 1], [-1, 1]),
        cup: 0.42,
        wave: 0.09,
        waves: 1.9,
        soft: 0.2,
        kind: skin.petal,
        sway: 0.3,
        seed: g,
        paint: t => (t < 0.13 ? poppyInk.dark[1] : ramp(poppyInk.petal, t))
      })
    }
    if (!lod)
      for (let i = 0; i < 20; i++) {
        const g = grain(k, i, 2)
        b.blade({
          at: [0, 0.02, 0],
          yaw: (i / 20) * tau,
          pitch: 0.65 + 0.35 * g,
          bend: -0.2,
          len: 0.09 + 0.02 * g,
          wid: 0.009,
          shape: t => 0.35 + 0.65 * t,
          rows: [0, 1],
          kind: skin.stem,
          paint: t => blend(poppyInk.dark[0], poppyInk.dark[1], t)
        })
      }
    dome(b, lod, 0.04, 0.062, poppyInk.core, 0.01)
  })
  b.free()
  shaft(b, lod, bud, 0.012)
  b.frame(bud[2], aim(vec(S(a) * 0.5, -0.8, C(a) * 0.5).normalize()), 0.6)
  b.lathe(
    pick(
      lod,
      [
        [0.024, 0],
        [0.05, 0.04],
        [0.052, 0.09],
        [0.028, 0.14],
        [0, 0.155]
      ],
      [
        [0.04, 0],
        [0.05, 0.07],
        [0, 0.15]
      ],
      [
        [0.05, 0.02],
        [0, 0.15]
      ]
    ),
    pick(lod, 8, 5, 4),
    [greens.blue[0], greens.blue[2], poppyInk.petal[1]],
    skin.stem
  )
}
function broadleaf(b, r, lod, v) {
  const arc = v !== 1,
    n = arc ? 8 : 6,
    colors = v === 2 ? greens.lime : arc ? greens.fresh : greens.deep,
    plan = []
  for (let i = 0; i < n; i++) plan.push([i * 2.4 + r() * 0.5, r(), r()])
  plan.slice(0, pick(lod, n, n, n - 1)).forEach(([a, g, h], i) => {
    const f = i / n,
      L = (arc ? 0.52 : 0.5) * (1 - 0.28 * f) * (0.88 + 0.24 * g),
      rise = mix(0.12, 0.34, f) + 0.08 * h,
      out = 0.07 + 0.11 * (1 - f)
    const at = [S(a) * out, rise, C(a) * out]
    b.free()
    if (lod < 2)
      b.stem([vec(S(a) * 0.02, 0, C(a) * 0.02), vec(...at)], 0.017, 0.013, lod ? 3 : 4, colors[0], colors[1])
    leafy(b, lod, {
      at,
      yaw: a + (h - 0.5) * 0.3,
      len: L,
      wid: L * (arc ? 0.31 : 0.42),
      pitch: mix(0.52, 1.08, f),
      bend: -1.35 - 0.3 * g,
      shape: arc ? shapes.broad : shapes.heart,
      colors,
      kind: arc ? skin.plantain : skin.leaf,
      cup: 0.2,
      fold: 0.2,
      wave: arc ? 0.07 : 0.13,
      waves: 2.4,
      twist: (g - 0.5) * 0.4,
      sway: 0.8,
      fine: 1,
      seed: i + v * 13
    })
  })
  // A slim white flower spike keeps some clumps from being leaves only.
  if (v === 2)
    for (let k = 0; k < 2; k++) {
      const q = stalk(r, k, 2, 0.74 + 0.14 * r(), 0.12, { lean: 0.4 })
      b.free()
      shaft(b, lod, q, 0.011)
      const m = pick(lod, 9, 6, 4)
      for (let i = 0; i < m; i++) {
        const t = 0.56 + (0.43 * i) / (m - 1),
          o = bezier(q, t),
          a = i * 2.4 + k,
          s = mix(0.058, 0.028, i / m)
        b.frame(vec(o.x + S(a) * 0.03, o.y, o.z + C(a) * 0.03), aim(vec(S(a), 0.35, C(a)).normalize()), 0.4)
        rays(b, Math.max(1, lod), {
          n: 6,
          core: 0.004,
          len: s,
          wid: s * 0.42,
          pitch: 0.75,
          bend: -0.8,
          colors: daisyInk.petal,
          seed: i + k * 20,
          count: [6, 6, 4],
          layers: 1
        })
      }
    }
}
const fernInk = [list('#2f7a4e', '#5dac4b', '#b9e066'), list('#2a704f', '#4f9f4c', '#a4d560')]
function fern(b, r, lod, v) {
  const n = 7,
    colors = fernInk[v % 2],
    plan = []
  for (let i = 0; i < n; i++) plan.push([((i + r() * 0.6) / n) * tau, r(), r()])
  plan.slice(0, pick(lod, n, n, 6)).forEach(([yaw, g, h], i) => {
    const L = (i % 2 ? 1.08 : 1.38) * (0.86 + 0.24 * g),
      pitch = 1.44 - 0.2 * h,
      bend = -(i % 2 ? 1.62 : 1.16) - 0.28 * g,
      curl = (h - 0.5) * 0.35
    const at = (t, out = vec()) => {
      const a = pitch + bend * t,
        y = yaw + curl * t,
        f = ((S(a) - S(pitch)) / bend) * L
      return out.set(S(y) * f, ((C(pitch) - C(a)) / bend) * L, C(y) * f)
    }
    if (lod === 2) {
      b.free().blade({
        yaw,
        pitch,
        bend,
        len: L,
        wid: 0.17,
        shape: t => (t < 0.01 || t > 0.99 ? 0 : t < 0.4 ? 0.7 : t < 0.7 ? 1 : 0.62),
        rows: [0, 0.28, 0.62, 0.86, 1],
        kind: skin.frond,
        sway: 1.1,
        fold: 0.2,
        paint: t => ramp(colors, t)
      })
      return
    }
    b.free().stem(
      Array.from({ length: pick(lod, 7, 3) }, (_, k, m = pick(lod, 6, 2)) => at(k / m)),
      0.0145,
      0.002,
      3,
      ink('#5b6a3a'),
      colors[2]
    )
    const m = pick(lod, 17, 8)
    for (let k = 0; k < m; k++) {
      const t = mix(0.16, 0.985, k / (m - 1)),
        o = at(t),
        d = at(t + 0.01)
          .sub(at(t - 0.01))
          .normalize(),
        j = grain(i + v * 9, k, 3)
      const size = 0.275 * Math.pow(S(PI * Math.pow(mix(0.14, 1.0, t), 0.78)), 0.8) * (0.9 + 0.2 * j) + 0.014
      // Local axes of the frond: forward along the midrib, up off its face.
      const yy = vec(-S(yaw) * d.y, Math.hypot(d.x, d.z), -C(yaw) * d.y).normalize()
      for (const u of [-1, 1]) {
        b.frame(o, frondTurn(d, yy))
        b.blade({
          yaw: u * (1.24 - 0.35 * t),
          pitch: 0.1 - 0.1 * j,
          bend: -0.55,
          len: size,
          wid: Math.max(0.012, Math.min(0.036, size * 0.17)) * pick(lod, 1.05, 1.95),
          shape: lod ? kite : shapes.lance,
          rows: lod ? [0, 0.34, 1] : [0, 0.3, 0.68, 1],
          fold: 0.22,
          soft: 0.2,
          kind: skin.frond,
          sway: 0.25,
          seed: j,
          paint: x => ramp(colors, 0.18 + 0.42 * t + 0.36 * x + (j - 0.5) * 0.12)
        })
      }
    }
  })
  // Young croziers, still curled.
  for (let k = 0; k < 2; k++) {
    const a = r() * tau,
      h = 0.52 + 0.26 * r(),
      R = 0.07 + 0.02 * r()
    if (lod === 2) continue
    const m = pick(lod, 22, 7),
      pts = [vec(S(a) * 0.05, 0, C(a) * 0.05)]
    for (let i = 0; i <= m; i++) {
      const f = i / m,
        w = f * tau * 1.55,
        q = R * Math.pow(1 - f, 0.85) + 0.006,
        x = 0.05 + R - q * C(w)
      pts.push(vec(S(a) * x, h + q * S(w), C(a) * x))
    }
    b.free().stem(pts, 0.019, 0.012, pick(lod, 5, 3), greens.stalk[0], greens.lime[2])
    if (!lod)
      for (let i = 3; i < m - 4; i += 2) {
        const o = pts[i + 1],
          w = (i / m) * tau * 1.55
        for (const u of [-1, 1])
          b.blade({
            at: o.toArray(),
            yaw: a + u * 1.35,
            pitch: 0.5 * S(w),
            len: 0.034,
            wid: 0.011,
            shape: shapes.lance,
            rows: [0, 0.5, 1],
            kind: skin.stem,
            paint: x => ramp(greens.lime, 0.3 + x * 0.7)
          })
      }
  }
}
const frondBasis = [vec(), vec(), vec()]
function frondTurn(d, y) {
  const [x, u] = frondBasis
  x.crossVectors(y, d).normalize()
  u.crossVectors(d, x).normalize()
  return basis(x, u, d)
}
const clockInk = list('#cfd5c4', '#f2f3ea', '#fdfdf8')
function dandelion(b, r, lod, v) {
  const n = 3 - v,
    plan = []
  for (let k = 0; k < n; k++) {
    const puff = k === 0,
      q = stalk(r, k, n, puff ? 0.66 + 0.22 * r() : 0.44 + 0.18 * r(), 0.1 + 0.16 * r())
    plan.push([q, facing(q, r, 0.6, 0.24), puff, r() * tau])
  }
  for (let i = 0; i < pick(lod, 8, 6, 3); i++) {
    const g = grain(v, i, 1)
    leafy(b, lod, {
      at: [0, 0.02, 0],
      yaw: i * 2.4,
      len: 0.36 + 0.18 * g,
      wid: 0.066,
      pitch: 0.85 - 0.3 * g,
      bend: -0.95,
      shape: shapes.saw,
      colors: greens.fresh,
      seed: i + 100
    })
  }
  plan.forEach(([q, axis, puff, spin], k) => {
    b.free()
    shaft(b, lod, q, 0.0135, [ink('#7b9a58'), ink('#b5c27a')], 0.85)
    b.frame(q[2], aim(axis, spin), 1)
    if (!puff) {
      for (const [m, p, L, w] of pick(
        lod,
        [
          [23, 0.05, 0.128, 0.0098],
          [19, 0.36, 0.114, 0.0094],
          [14, 0.74, 0.088, 0.0086],
          [8, 1.12, 0.06, 0.0078]
        ],
        [
          [12, 0.12, 0.125, 0.027],
          [8, 0.7, 0.088, 0.024]
        ],
        [[7, 0.2, 0.125, 0.055]]
      ))
        rays(b, lod, {
          n: m,
          core: 0.012,
          len: L,
          wid: w,
          shape: shapes.strap,
          near: [0, 0.6, 1],
          pitch: p,
          bend: -0.3,
          colors: goldInk.petal,
          seed: v + k + m,
          count: [m, m, m],
          layers: 1,
          cup: 0,
          loose: 0.24,
          y: p * 0.012
        })
      if (lod === 2) dome(b, 2, 0.05, 0.05, goldInk.petal)
      sepals(b, lod, 8, 0.06, 0.014, -0.35)
      return
    }
    // Seed clock: fine rays, each with an open parachute, and a visible core.
    const m = pick(lod, 64, 24, 13),
      R = 0.15,
      mid = 0.03,
      rib = pick(lod, 7, 3, 2)
    dome(b, Math.max(1, lod), 0.03, 0.055, list('#8a7a4c', '#b7a671', '#c9bb8a'), 0, skin.stem)
    for (let i = 0; i < m; i++) {
      const y = 1 - ((i + 0.5) / m) * 1.84,
        w = Math.sqrt(1 - y * y),
        a = i * 2.39996 + spin,
        d = vec(S(a) * w, y, C(a) * w)
      const g = grain(i, k, v),
        L = R * (0.9 + 0.16 * g),
        tip = d.clone().multiplyScalar(L)
      tip.y += mid
      const turn = aim(d, g * tau)
      if (lod < 2) b.ray(d, mid, L, 0.0021 * pick(lod, 1, 1.8), clockInk)
      for (let j = 0; j < rib; j++) {
        const e = (j / rib) * (lod === 2 ? PI : tau)
        b.tuft(tip, turn, e, pick(lod, 0.04, 0.052, 0.095), pick(lod, 0.0034, 0.014, 0.045), clockInk, d)
      }
    }
  })
}
const laceInk = list('#b7c796', '#dbe2cb', '#ecede2')
function lace(b, r, lod, v) {
  const n = 1 + v,
    plan = []
  for (let k = 0; k < n; k++) {
    const q = stalk(r, k, n, 1.04 + 0.3 * r() - k * 0.24, 0.08 + 0.18 * r(), { lean: 0.4 })
    plan.push([q, facing(q, r, 0.6, 0.16), r() * tau, 0.27 + 0.06 * r()])
  }
  plan.forEach(([q, axis, spin, R], k) => {
    b.free()
    shaft(b, lod, q, 0.0165, [greens.stalk[0], ink('#93ae68')], 0.7)
    // Feathered leaves reuse fern-like pinnae at a much finer scale.
    for (let i = 0; i < pick(lod, 4, 3, 1); i++) {
      const o = bezier(q, 0.08 + 0.17 * i),
        yaw = i * 2.4 + spin
      for (let j = 0; j < pick(lod, 5, 3, 1); j++)
        for (const u of j ? [-1, 1] : [0]) {
          const t = j * 0.058
          leafy(b, Math.max(1, lod), {
            at: [o.x + S(yaw) * t, o.y + t * 0.6, o.z + C(yaw) * t],
            yaw: yaw + u * 0.95,
            len: u ? 0.17 - 0.016 * j : 0.34,
            wid: 0.018,
            pitch: 0.5,
            bend: -0.7,
            colors: greens.blue,
            seed: i * 7 + j
          })
        }
    }
    const m = pick(lod, 21, 12, 7)
    for (let i = 0; i < m; i++) {
      const f = Math.sqrt((i + 0.35) / m),
        a = i * 2.39996 + spin,
        g = grain(i, k, v + 4)
      b.frame(q[2], aim(axis), 1)
      const x = S(a) * f * R,
        z = C(a) * f * R,
        y = 0.135 - 0.062 * f * f + (g - 0.5) * 0.02
      if (lod < 2)
        b.stem(
          lod ? [vec(), vec(x, y, z)] : [vec(), vec(x * 0.55, y * 0.42, z * 0.55), vec(x, y, z)],
          0.0048,
          lod ? 0 : 0.0036,
          3,
          greens.stalk[1],
          greens.stalk[1]
        )
      const c = pick(lod, 11, 4, 2),
        s = pick(lod, 0.0165, 0.034, 0.07)
      for (let j = 0; j < c; j++) {
        const w = j * 2.39996 + g * 9,
          h = Math.sqrt((j + 0.2) / c) * 0.05,
          p = vec(x + S(w) * h, y + 0.012 - h * 0.16 + grain(j, i) * 0.006, z + C(w) * h)
        b.floret(p, s * (0.85 + 0.3 * grain(i, j)), w, laceInk, vec(x * 0.8, 0.5, z * 0.8).normalize())
      }
    }
  })
}
// Small pieces that only these heads need.
const M4 = new T.Matrix4()
function basis(x, y, z) {
  return new T.Quaternion().setFromRotationMatrix(M4.makeBasis(x, y, z))
}
Object.assign(Sprig.prototype, {
  ray(d, mid, L, w, colors) {
    const side = vec(d.z, 0, -d.x)
    if (side.lengthSq() < 0.001) side.set(1, 0, 0)
    side.normalize().multiplyScalar(w)
    const o = d.clone().multiplyScalar(0.024)
    o.y += mid
    const e = d.clone().multiplyScalar(L)
    e.y += mid
    const a = this.put(o.clone().add(side), d, colors[0], 0, 0, skin.down, 0),
      b = this.put(o.sub(side), d, colors[0], 0, 0, skin.down, 0),
      c = this.put(e, d, colors[1], 0, 1, skin.down, 0)
    this.i.push(a, b, c)
  },
  tuft(p, q, e, len, w, colors, d) {
    const x = vec(S(e), 0.42, C(e)).applyQuaternion(q),
      y = vec(C(e), 0, -S(e)).applyQuaternion(q).multiplyScalar(w)
    const tip = p.clone().addScaledVector(x, len)
    const a = this.put(p, d, colors[1], 0, 0.5, skin.down, 0),
      b = this.put(tip.clone().add(y), d, colors[2], 1, 1, skin.down, 0),
      c = this.put(tip.sub(y), d, colors[2], -1, 1, skin.down, 0)
    this.i.push(a, b, c)
  },
  floret(p, s, turn, colors, n) {
    const row = []
    for (let i = 0; i < 4; i++) {
      const a = turn + (i * PI) / 2,
        f = i % 2 ? 0.72 : 1
      row.push(
        this.put(
          vec(p.x + S(a) * s * f, p.y + (i % 2 ? 0.004 : -0.002), p.z + C(a) * s * f),
          n,
          colors[i % 2 ? 1 : 2],
          0,
          0.6,
          skin.petal,
          0
        )
      )
    }
    this.i.push(row[0], row[1], row[2], row[0], row[2], row[3])
  }
})

const plain = [
  [1, 1, 1],
  [1, 1, 1]
]
// gap: spacing between plants. reach: widest leaf, for path clearance.
// flex: how far wind bends it. dyes: petal tint, mixed between neighbours.
export const species = [
  {
    name: '小雏菊',
    build: daisy,
    variants: 3,
    gap: 0.3,
    reach: 0.3,
    flex: 1,
    dyes: [
      [1, 1, 1],
      [0.93, 0.96, 1.04],
      [1.02, 0.98, 0.92]
    ]
  },
  {
    name: '蓝紫菀',
    build: aster,
    variants: 2,
    gap: 0.42,
    reach: 0.35,
    flex: 0.86,
    dyes: [
      [1, 1, 1],
      [0.72, 0.92, 1.1],
      [1.22, 0.92, 1.0]
    ]
  },
  {
    name: '蓝鼠尾草',
    build: salvia,
    variants: 2,
    gap: 0.42,
    reach: 0.45,
    flex: 0.72,
    dyes: [
      [1, 1, 1],
      [0.76, 1.0, 1.06],
      [1.3, 0.94, 1.02]
    ]
  },
  {
    name: '毛茛',
    build: buttercup,
    variants: 2,
    gap: 0.36,
    reach: 0.35,
    flex: 1.12,
    dyes: [
      [1, 1, 1],
      [1, 1.04, 1.1]
    ]
  },
  {
    name: '风铃草',
    build: bellflower,
    variants: 2,
    gap: 0.44,
    reach: 0.4,
    flex: 1.05,
    dyes: [
      [1, 1, 1],
      [0.84, 1.02, 1.04],
      [1.24, 1.0, 1.03]
    ]
  },
  {
    name: '虞美人',
    build: poppy,
    variants: 2,
    gap: 0.62,
    reach: 0.55,
    flex: 1.1,
    dyes: [
      [1, 1, 1],
      [1.02, 1.22, 1.25],
      [0.96, 0.8, 0.8]
    ]
  },
  { name: '宽叶草', build: broadleaf, variants: 3, gap: 0.72, reach: 0.7, flex: 0.4, dyes: plain },
  { name: '卷叶蕨', build: fern, variants: 2, gap: 1.02, reach: 1.05, flex: 0.5, dyes: plain },
  { name: '蒲公英', build: dandelion, variants: 2, gap: 0.46, reach: 0.45, flex: 1, dyes: plain },
  {
    name: '野胡萝卜花',
    build: lace,
    variants: 2,
    gap: 0.5,
    reach: 0.4,
    flex: 0.9,
    dyes: [
      [1, 1, 1],
      [0.94, 1, 0.98]
    ]
  }
]
export function model(k, variant, lod) {
  const b = new Sprig()
  species[k].build(b, dice(k * 97 + variant * 13 + 5), lod, variant)
  return b
}
