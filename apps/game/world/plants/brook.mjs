// Blue and lavender hydrangeas on both sides of the willow, and violet irises
// along the pond, each with its own foliage, stems and rootstock.
//   const flowers=brook(scene,landUniforms(env).u)
//   flowers.solid is empty: the kitten runs through and the plants give way.
//   flowerHeads: [x,y,z, nx,ny,nz, radius, stem length, 'hydrangea'|'iris']
//   flowers.perch(i) is that landing point now, leaning with wind and kitten.
// Wind, season, light and focusAt come from the shared uniforms.
import { earth, bank, radial } from '#game/world/terrain/land.mjs'
import { windAt } from '#game/world/systems/weather.mjs'
import {
  mesh,
  mix,
  smooth,
  dice,
  tau,
  add,
  mul,
  sub,
  dot,
  norm,
  cross
} from '#game/world/garden/kitchen-kit.mjs'
import { mobile } from '#game/mobile.mjs'
import { measure, pointsWithin } from '#game/world/trees/grain.mjs'
import { Bed, Florets, floretCuts, kind, curve, lean, greenPaint, headPaint } from './brook-kit.mjs'
const S = Math.sin,
  C = Math.cos,
  PI = Math.PI,
  UP = [0, 1, 0]
// Heading from the set towards the overview camera.
const front = Math.atan2(0.669, -0.743)
// Keep a rootstock on dry ground and inside the rim, moving it no further
// than needed when the shore is redrawn.
export function settle(x, z, dry = 0.35, rim = 0.945) {
  for (let i = 0; i < 60; i++) {
    if (radial(x, z) > rim) {
      x *= 0.996
      z *= 0.996
      continue
    }
    if (bank(x, z) >= dry) break
    const a = bank(x + 0.4, z) - bank(x - 0.4, z),
      b = bank(x, z + 0.4) - bank(x, z - 0.4),
      l = Math.hypot(a, b) || 1
    x += (a / l) * 0.25
    z += (b / l) * 0.25
  }
  return [x, z]
}
// x, z, size, first hue (0 blue, 1 lavender, 2 violet), rings of heads, light
export const bushes = [
  { at: [33.6, 39.3], k: 1, hue: 0.18, rings: [1, 4, 5], light: -0.02, seed: 4101 },
  { at: [64.2, 42.7], k: 1.12, hue: 0.82, rings: [1, 4, 6], light: 0.05, seed: 4217 },
  { at: [69.1, 47.5], k: 0.94, hue: 1.12, rings: [1, 3, 4], light: 0.04, seed: 4339 }
]
function bush(bed, florets, perches, { at, k, hue, rings, light, seed }) {
  const r = dice(seed),
    [x, z] = settle(...at),
    y = earth(x, z),
    on = (a, b, h) => [a, Math.max(h, earth(a, b) + 0.1), b]
  const heads = []
  rings.forEach((count, ring) => {
    for (let i = 0; i < count; i++) {
      const phi = [0.1, 0.8, 1.36][ring] + r(-0.07, 0.07),
        q = front + ring * 0.55 + ((i + r(-0.13, 0.13)) / count) * tau,
        R = k * r(1.62, 1.86) * (ring ? 1 : 1.06)
      const a = x + 4.65 * k * S(phi) * C(q),
        b = z + 4.65 * k * S(phi) * S(q),
        c = [a, Math.max(y + k * (2.05 + 4.2 * C(phi)) + r(-0.25, 0.25), earth(a, b) + R * 0.8 + 0.5), b]
      heads.push({
        c,
        R,
        q,
        axis: norm([S(phi) * C(q) * 0.85, C(phi) + 0.42, S(phi) * S(q) * 0.85]),
        hue: hue + r(-0.2, 0.3)
      })
    }
  })
  for (const { c, R, q, axis, hue: tint } of heads) {
    const H = c[1] - y + 0.4,
      id = r(),
      root = on(x + C(q) * r(0.4, 1.0) * k, z + S(q) * r(0.4, 1.0) * k, -9)
    root[1] -= 0.35
    // Woody cane, bowed outwards, green under the flower.
    const top = add(c, axis, -R * 0.55),
      mid = [mix(root[0], c[0], 0.6), mix(root[1], top[1], 0.42), mix(root[2], c[2], 0.6)],
      path = curve([root, mid, top], 8)
    bed.tube(
      path,
      path.map((_, j) => k * mix(0.24, 0.15, j / 8)),
      { segs: 6, type: kind.wood, tone: 0.44, occ: 0.8, seed: id, anchor: c, H }
    )
    const X = norm(cross(axis, [0.31, 0.2, 0.93])),
      Y = cross(axis, X),
      turn = r(tau)
    const leaf = (from, out, face, len, o) =>
      bed.sheet({
        at: from,
        dir: out,
        up: face,
        len,
        wid: len * r(0.6, 0.69),
        bend: r(0.7, 1.15),
        twist: r(-0.25, 0.25),
        side: r(-0.18, 0.18),
        fold: r(-0.06, 0.2),
        cup: r(0.1, 0.22),
        ripple: r(0.04, 0.1),
        teeth: 0.045,
        n: 13,
        seed: r(),
        anchor: c,
        H,
        ...o
      })
    // A collar of leaves frames every flower.
    for (let i = 0; i < 5; i++) {
      const e = turn + ((i + r(-0.16, 0.16)) / 5) * tau,
        o = add(mul(X, C(e)), Y, S(e)),
        d = norm(add(add(o, axis, r(-0.02, 0.22)), UP, 0.05))
      leaf(add(add(c, axis, -R * 0.62), o, R * 0.12), d, axis, k * r(3.0, 3.65), {
        tone: 0.52 + light * 0.6 + r(-0.08, 0.08) + 0.06 * o[1],
        occ: 0.84
      })
    }
    // One opposite pair lower on the cane.
    const s = 5,
      p = path[s],
      w = (s / 8) ** 1.5,
      o = norm([-S(q), 0.1, C(q)])
    for (const e of [-1, 1])
      leaf(
        p,
        norm(add(add(mul(o, e), [C(q), 0, S(q)], 0.75), UP, 0.3)),
        norm(add(UP, [C(q), 0, S(q)], 0.25)),
        k * r(2.9, 3.5),
        { tone: 0.43 + r(-0.06, 0.06), occ: 0.62, hold: [w, mix(w, 1, 0.5)], n: 9, floor: true }
      )
    bed.ball(c, R * 0.84, axis, { H, tone: 0.2, seed: id })
    // Florets on a slightly flattened ball, open towards the light.
    const n = 34,
      lift = r(-0.03, 0.05) + light
    for (let i = 0; i < n; i++) {
      const h = mix(0.985, -0.46, (i + 0.5) / n),
        e = turn + i * 2.399963 + r(-0.14, 0.14),
        l = Math.sqrt(1 - h * h),
        d = add(add(mul(axis, h), X, l * C(e)), Y, l * S(e)),
        deep = r(0.88, 1.03)
      const N = norm(add(d, [r(-0.22, 0.22), r(-0.1, 0.26), r(-0.22, 0.22)]))
      florets.add(
        mul(add(d, axis, -0.13 * h), R * deep),
        R * r(0.44, 0.53),
        N,
        r(),
        c,
        H,
        0.56 + lift + r(-0.07, 0.07),
        Math.max(0, Math.min(1.99, tint + r(-0.22, 0.22))),
        r(tau),
        mix(0.52, 1, smooth(-0.5, 0.45, h)) * mix(0.8, 1, smooth(0.88, 0.98, deep))
      )
    }
    const N = norm(add(axis, UP, 1.1))
    perches.push([...add(c, N, R * 0.95), ...N, R, H, 'hydrangea', c])
  }
  // The skirt rests on the lawn all round and hides the canes.
  const skirt = Math.round(20 * k)
  for (let i = 0; i < skirt; i++) {
    const q = ((i + r(-0.3, 0.3)) / skirt) * tau,
      low = i % 2,
      p = low ? r(0.05, 0.25) : r(0.35, 0.62),
      d = [C(q) * C(p), S(p), S(q) * C(p)],
      m = k * r(2.2, 3.1),
      a = x + C(q) * m,
      b = z + S(q) * m,
      len = k * r(3.4, 4.2)
    bed.sheet({
      at: on(a, b, earth(a, b) + k * (low ? r(0.5, 0.9) : r(1.3, 2))),
      dir: d,
      up: [-S(p) * C(q), C(p), -S(p) * S(q)],
      len,
      wid: len * r(0.58, 0.67),
      bend: r(0.7, 1.2),
      twist: r(-0.3, 0.3),
      side: r(-0.2, 0.2),
      fold: r(0.02, 0.2),
      cup: r(0.1, 0.2),
      ripple: r(0.04, 0.1),
      teeth: 0.045,
      n: 13,
      tone: 0.47 + (low ? -0.05 : 0.05) + r(-0.07, 0.07),
      occ: low ? 0.7 : 0.86,
      seed: r(),
      hold: [0.12, 0.9],
      H: 3.4,
      flap: 0.5,
      floor: true
    })
  }
  // Quiet dark leaves close the inside.
  for (let i = 0; i < 16; i++) {
    const q = i * 2.399963,
      m = k * r(0.6, 2.9),
      h = k * r(1.0, 3.4),
      p = r(0.1, 0.9),
      len = k * r(2.8, 3.5)
    bed.sheet({
      at: [x + C(q) * m, y + h, z + S(q) * m],
      dir: [C(q) * C(p), S(p), S(q) * C(p)],
      up: [-S(p) * C(q), C(p), -S(p) * S(q)],
      len,
      wid: len * 0.66,
      bend: 0.8,
      n: 5,
      tone: 0.27 + r(-0.05, 0.05),
      occ: 0.6,
      seed: r(),
      hold: [0.2, 0.6],
      H: 4,
      flap: 0.3
    })
  }
  return [x, z]
}
// fans: x, z, longest leaf, count.  flowers: x, z, stem, size, state (1 open,
// 0 bud).  Leaves of one fan share a plane, as they do on a real rootstock.
export const irises = [
  {
    name: 'pool',
    seed: 5003,
    wid: 0.98,
    fans: [
      [-106.3, -8.4, 12.6, 8],
      [-109.3, -4.7, 13.2, 8],
      [-108.5, 0.5, 11.4, 8],
      [-110.7, -9.7, 13.6, 7],
      [-104.2, -12.6, 11.2, 7],
      [-112.3, -3.2, 10.8, 6],
      [-107.6, -5.6, 9.6, 6]
    ],
    flowers: [
      [-106.7, -8.2, 9.6, 1.08, 1],
      [-107.8, -4.9, 11.5, 1.12, 1],
      [-108.4, 0.2, 11.2, 1.08, 1],
      [-109.6, -6.2, 8.4, 0.96, 1],
      [-109.9, -2, 9.8, 0.95, 0],
      [-105, -11.3, 10.2, 0.9, 0]
    ]
  },
  {
    name: 'bridge',
    seed: 5119,
    wid: 0.9,
    fans: [
      [-19.6, 30.4, 10.8, 8],
      [-16.2, 29.9, 10, 7],
      [-18.64, 31.4, 9.6, 7],
      [-13.4, 30.2, 8.6, 6],
      [-18, 33, 8.8, 6],
      [-31.4, 32.4, 8.2, 7],
      [-32.38, 33.2, 7.2, 5]
    ],
    flowers: [
      [-19.32, 30.8, 8, 1.02, 1],
      [-17.6, 30.2, 9.7, 1.08, 1],
      [-15.1, 30.6, 8.7, 1.02, 1],
      [-18.7, 32.1, 7, 0.94, 1],
      [-13.2, 30.5, 7.6, 0.86, 0],
      [-31.2, 32.6, 6.9, 0.98, 1],
      [-31.83, 33, 5.6, 0.82, 0]
    ]
  },
  {
    name: 'path',
    seed: 5231,
    wid: 0.62,
    fans: [
      [79.6, 47.8, 7.4, 7],
      [81.6, 45.4, 6.8, 6],
      [77.4, 49.6, 6.2, 6]
    ],
    flowers: [
      [79.9, 47.4, 6.7, 0.8, 1],
      [78.2, 49.1, 5.7, 0.76, 1],
      [81.5, 45.8, 5.9, 0.74, 1],
      [80.6, 46.8, 7.1, 0.66, 0]
    ]
  },
  {
    name: 'tuft',
    seed: 5347,
    wid: 0.5,
    fans: [
      [-107, 21, 5.4, 7],
      [-105.6, 22.6, 4.6, 6],
      [-108.6, 19.8, 4.2, 5]
    ],
    flowers: [
      [-106.9, 21.2, 5.1, 0.72, 1],
      [-108.1, 20.2, 4, 0.64, 1],
      [-105.9, 22.2, 4.4, 0.56, 0]
    ]
  }
]
function bloom(bed, p, axis, s, turn, H, r) {
  const a = norm(axis),
    X = norm(sub([C(turn), 0, S(turn)], mul(a, dot([C(turn), 0, S(turn)], a)))),
    Y = cross(X, a),
    own = { anchor: p, H, flap: 0.25 }
  let land
  for (let i = 0; i < 3; i++) {
    const e = (i / 3) * tau + r(-0.1, 0.1),
      o = add(mul(X, C(e)), Y, S(e)),
      q = e + PI / 3,
      v = add(mul(X, C(q)), Y, S(q)),
      seed = r()
    // Falls arch out and hang; standards rise between them and close inwards.
    const mid = bed.sheet({
      at: add(p, o, 0.1 * s),
      dir: norm(add(o, a, 0.66)),
      up: norm(add(a, o, -0.5)),
      len: 2.2 * s * r(0.95, 1.05),
      wid: 1.52 * s,
      bend: r(2.0, 2.4),
      fold: 0.1,
      cup: 0.22,
      ripple: 0.13,
      waves: 1.7,
      shape: 'fall',
      n: 11,
      m: 6,
      kind: kind.fall,
      tone: 0.55 + r(-0.04, 0.04),
      seed,
      ...own
    })
    if (!i) land = mid[4]
    bed.sheet({
      at: add(add(p, a, 0.1 * s), v, 0.08 * s),
      dir: norm(add(a, v, r(0.42, 0.62))),
      up: v,
      len: 1.95 * s * r(0.94, 1.06),
      wid: 1.08 * s,
      bend: r(0.8, 1.2),
      fold: 0.08,
      cup: 0.42,
      ripple: 0.1,
      waves: 1.5,
      shape: 'standard',
      n: 9,
      m: 4,
      kind: kind.standard,
      tone: 0.61 + r(-0.04, 0.04),
      seed: r(),
      ...own
    })
    bed.sheet({
      at: add(p, a, 0.16 * s),
      dir: norm(add(o, a, 0.95)),
      up: norm(add(a, o, -0.6)),
      len: 1.12 * s,
      wid: 0.5 * s,
      bend: 1.25,
      fold: 0.25,
      cup: 0.3,
      shape: 'style',
      n: 6,
      m: 2,
      kind: kind.standard,
      tone: 0.74,
      seed: r(),
      ...own
    })
  }
  return land
}
function clump(bed, perches, { seed, wid, fans, flowers }) {
  const r = dice(seed),
    roots = []
  for (const [a, b, long, count] of fans) {
    const [x, z] = settle(a, b),
      plane = r(PI),
      tone = 0.52 + r(-0.05, 0.05)
    roots.push([x, z])
    // Creeping rootstock, half out of the ground.
    for (let i = 0; i < 2; i++) {
      const q = plane + i * PI + r(-0.4, 0.4),
        l = r(1.0, 1.7) * wid,
        at = (k, h) => {
          const u = x + C(q) * k,
            v = z + S(q) * k
          return [u, earth(u, v) + h, v]
        }
      bed.tube(
        [at(-0.25 * l, 0.02), at(0.2 * l, 0.1), at(0.65 * l, 0.08), at(l, -0.08), at(1.15 * l, -0.22)],
        [0.1, 0.34, 0.38, 0.27, 0.06].map(v => v * wid),
        { segs: 7, type: kind.wood, tone: 0.46, occ: 0.72, seed: r(), hold: [0, 0], span: [0, 0.2] }
      )
    }
    for (let i = 0; i < count; i++) {
      // -1..1 across the fan: tall and straight inside, short and arched outside.
      const f = count > 1 ? (i / (count - 1)) * 2 - 1 : 0,
        e = Math.abs(f),
        az = (f < 0 ? plane + PI : plane) + r(-0.5, 0.5),
        off = e * 0.62 * wid,
        u = x + C(az) * off,
        v = z + S(az) * off
      bed.blade({
        at: [u, earth(u, v) - 0.14, v],
        az,
        rise: 1.53 - 0.52 * e + r(-0.07, 0.07),
        len: long * mix(1, 0.66, e ** 1.4) * r(0.9, 1.08),
        wid: wid * r(0.84, 1.12),
        bend: mix(0.55, 1.45, e) * r(0.75, 1.2),
        kink: r() < 0.09 ? r(0.8, 1.3) : 0,
        twist: r(-0.85, 0.85),
        tone: tone + 0.07 * (1 - e) + r(-0.08, 0.08),
        occ: mix(1, 0.82, e),
        seed: r()
      })
    }
    // Young shoots and last year's short leaves hide the joints.
    for (let i = 0; i < 4; i++) {
      const az = r(tau),
        u = x + C(az) * r(0.3, 1) * wid,
        v = z + S(az) * r(0.3, 1) * wid
      bed.blade({
        at: [u, earth(u, v) - 0.1, v],
        az,
        rise: r(0.75, 1.3),
        len: long * r(0.24, 0.44),
        wid: wid * r(0.62, 0.85),
        bend: r(0.5, 1.3),
        twist: r(-0.7, 0.7),
        tone: tone - 0.08 + r(-0.06, 0.06),
        occ: 0.82,
        seed: r(),
        n: 7
      })
    }
  }
  for (const [a, b, H, s, open] of flowers) {
    const [x, z] = settle(a, b),
      y = earth(x, z),
      q = r(tau),
      t = r(0.25, 0.7),
      p = [x + C(q) * t, y + H, z + S(q) * t],
      root = [x, y - 0.12, z],
      id = r()
    const path = curve([root, [x + C(q) * t * 0.15, y + H * 0.5, z + S(q) * t * 0.15], p], 9),
      own = { anchor: p, H }
    bed.tube(
      path,
      path.map((_, j) => s * (j > 8 ? 0.21 : mix(0.2, 0.15, j / 9))),
      { segs: 6, tone: 0.5, seed: id, ...own }
    )
    // A stem leaf and two papery bracts under the flower.
    const node = path[5],
      w = (5 / 9) ** 1.5,
      g = r(tau),
      side = [C(g), 0, S(g)]
    bed.sheet({
      at: node,
      dir: norm(add(UP, side, 0.3)),
      up: norm(sub(side, mul(UP, 0.3))),
      len: H * 0.3,
      wid: 0.52 * s,
      bend: -0.35,
      fold: 0.35,
      cup: 0.1,
      shape: 'lance',
      n: 7,
      m: 2,
      kind: kind.blade,
      tone: 0.55,
      seed: r(),
      hold: [w, w],
      ...own
    })
    const axis = norm([C(q) * 0.16 + r(-0.08, 0.08), 1, S(q) * 0.16 + r(-0.08, 0.08)])
    for (const e of [0, PI]) {
      const o = [C(g + e), 0, S(g + e)]
      bed.sheet({
        at: add(p, axis, -1.35 * s),
        dir: norm(add(axis, o, 0.22)),
        up: o,
        len: 1.65 * s,
        wid: 0.62 * s,
        bend: 0.35,
        fold: 0.3,
        cup: 0.4,
        shape: 'lance',
        n: 6,
        m: 2,
        kind: kind.blade,
        tone: 0.58,
        seed: r(),
        ...own
      })
    }
    if (open) {
      const [at, N] = bloom(bed, p, axis, s, front + r(-0.3, 0.3), H, r)
      perches.push([...at, ...N, 1.6 * s, H, 'iris', p])
    } else {
      const tipAt = [0, 0.35, 0.8, 1.3, 1.8, 2.2, 2.5].map((h, j) =>
        add(add(p, axis, (h - 0.45) * s), [C(g), 0, S(g)], 0.03 * j * s)
      )
      bed.tube(
        tipAt,
        [0.15, 0.27, 0.33, 0.3, 0.23, 0.12, 0.015].map(v => v * s),
        { segs: 9, type: kind.bud, tone: 0.54, seed: id, hold: [1, 1], ...own }
      )
    }
  }
  return roots
}
export function brook(parent, u) {
  const bed = new Bed(),
    florets = new Florets(),
    perches = []
  const roots = [
    ...bushes.map(b => bush(bed, florets, perches, b)),
    ...irises.flatMap(c => clump(bed, perches, c))
  ]
  const meshes = [
    mesh(parent, bed.geometry(), greenPaint(u), '溪畔 · 花叶与鸢尾'),
    mesh(parent, florets.geometry(), headPaint(u), '溪畔 · 绣球')
  ]
  if (mobile) {
    const heads = meshes[1],
      g = heads.geometry
    heads.onBeforeRender = (renderer, _, camera) => {
      measure(renderer)
      g.setDrawRange(...floretCuts[pointsWithin(camera, g.boundingSphere) > 7 ? 0 : 1])
    }
    heads.onBeforeShadow = () => g.setDrawRange(...floretCuts[1])
    g.setDrawRange(...floretCuts[0])
  }
  const flowerSockets = perches.map(p => p[9].slice())
  const flowerHeads = perches.map(p => p.slice(0, 9))
  return {
    meshes,
    solid: [],
    flowerHeads,
    flowerSockets,
    roots,
    // Landing point of flower i under the current wind, season and kitten.
    perch(i) {
      const [x, y, z, , , , , H, , hub] = perches[i],
        w = u.airDrift.value,
        s = lean(u, windAt({ driftX: w.x, driftZ: w.y, wind: u.groundWind.value.z }, hub[0], hub[2]), hub, H)
      const o = [x - hub[0], y - hub[1], z - hub[2]],
        l = Math.max(H, 1.2),
        a = s[0] / l,
        b = s[2] / l
      return [x + s[0] + a * o[1], y + s[1] - a * o[0] - b * o[2], z + s[2] + b * o[1]]
    }
  }
}
