// The bamboo grove behind the house, the thin pair of canes further back and
// the shrubs beneath them and along the rear wall.
//   const b=bamboo(scene,params.u)
//   solid.push(...b.solid);  each frame: b.update(env.air.elapsed,env.air)
// Everything is in the drawing units of land.mjs. Canes stand in clumps with
// room to walk between; the leading ones end at pixels read off the painting.
import * as T from '#three/three.module.js'
import { mobile } from '#game/mobile.mjs'
import { parts } from './grain.mjs'
import { Wood, dice, mix, clamp, placer, v, tau } from './willow-kit.mjs'
import { Canes, Fans, Hearts } from './bamboo-kit.mjs'
import { Heaps } from './snow-kit.mjs'
import { earth, radial } from '#game/world/terrain/land.mjs'
const X = 65,
  Z = -80,
  sun = v(-0.51, 0.79, 0.36).normalize(),
  UP = v(0, 1, 0)
// Hard ceilings, so no later change of the lists can break the budget.
const most = { fans: 1360, rosettes: 1750 }
// ---- the house, as something to stay clear of --------------------------
const near = (x, a, b) => Math.max(a - x, 0, x - b),
  gap = (x, z, a, b, c, d) => Math.hypot(near(x, a, b), near(z, c, d))
const hall = d => 34.9 - 0.605 * d + 0.0035 * d * d,
  wing = d => 30.5 - 0.47 * d + 0.0032 * d * d
// True when a ball meets the walls or the roofs of courtyard.mjs. The space
// under the rear eave stays free for low shrubs.
export function touches(x, y, z, r) {
  if (gap(x, z, -13.4, 46.4, -94.4, -70.2) < r && y - r < 26) return true
  if (gap(x, z, 32, 61.5, -71, -46.4) < r && y - r < 24) return true
  const roof = (away, d, eave, top) =>
    away < r && y - r < top(Math.max(0, d - r)) + 1.1 && y + r > top(Math.min(eave, d + r)) - 5
  return (
    roof(gap(x, z, -16.2, 49.2, -98.4, -63.6), Math.abs(z + 81), 17.4, hall) ||
    roof(gap(x, z, 28.4, 64.8, -73.6, -43.4), Math.abs(x - 46.5), 18.2, wing)
  )
}
// ---- plan --------------------------------------------------------------
export const clumps = [
  [65, -80],
  [58.6, -86],
  [72, -76],
  [64.2, -88.2],
  [71, -84],
  [78, -79.2],
  [75.86, -76.9],
  [58.6, -78.6],
  [86.9, -79.3],
  [55.8, -93],
  [69, -72.6]
]
export const pair = [
  [107, -66.5],
  [110, -64]
]
// Clump, then the tip: pixel across, pixel down, depth towards the camera.
const lead = [
  [0, 687, 31, -1],
  [0, 622, 46, -5],
  [2, 752, 40, -4],
  [7, 655, 57, 5],
  [10, 720, 55, 3],
  [1, 588, 64, -1],
  [6, 800, 60, -6],
  [8, 840, 86, -11],
  [2, 775, 84, 0],
  [9, 566, 98, -2],
  [7, 690, 98, 9],
  [10, 735, 116, 7],
  [7, 640, 100, 8],
  [1, 600, 102, 4],
  [6, 810, 116, -1],
  [10, 765, 136, 4],
  [9, 552, 124, -1],
  [4, 705, 46, -8],
  [3, 640, 72, -6]
]
// x, z, spread, height.
export const shrubs = {
  low: [
    [71.5, -66.5, 4, 7],
    [52.5, -83.5, 3, 6],
    [66.2, -75.6, 2.6, 4.4],
    [75, -81.5, 3, 6],
    [81.6, -75.2, 3.2, 7],
    [104.5, -70.5, 4.6, 8],
    [112.5, -61.5, 4.4, 8],
    [28, -104, 4.2, 8],
    [15, -103.5, 4, 7],
    [4, -104.5, 4.4, 8.5],
    [-4, -101, 3.4, 6]
  ],
  middle: [
    [68, -92, 5.5, 16],
    [76, -86.5, 5.5, 17],
    [84, -82, 5.5, 16],
    [91.5, -76, 5.2, 15]
  ],
  tall: [
    [54.5, -98, 6, 27],
    [60.4, -95.6, 6, 30],
    [37, -103, 4.8, 29],
    [47.5, -101.5, 5, 28]
  ]
}
// Rings of leaf balls: height as a share of the shrub, offset, number.
const tiers = {
  low: [[0.36, 0.52, 5]],
  middle: [
    [0.26, 0.5, 4],
    [0.55, 0.55, 5],
    [0.8, 0.3, 3]
  ],
  tall: [
    [0.5, 0.5, 4],
    [0.68, 0.55, 5],
    [0.84, 0.36, 3]
  ]
}

function grove(u) {
  const r = dice(71993),
    canes = new Canes(),
    fans = new Fans(),
    heaps = new Heaps(),
    Y = earth(X, Z),
    at = placer(X, Z, Y),
    base = [X, Y, Z, 43],
    solid = []
  // Bright outside, on top and towards the sun; deep green in the middle.
  function glow(p) {
    const dx = p.x - X,
      dz = p.z - Z,
      a = (0.669 * dx + 0.743 * dz - 5) / 20,
      h = (-0.743 * dx + 0.669 * dz + 2) / 13,
      y = (p.y - 33) / 17,
      l = Math.hypot(a, h, y) || 1
    return 0.36 + 0.22 * Math.min(1.1, l) + (0.17 * (-0.07 * a + 0.79 * y + 0.62 * h)) / l
  }
  function spray(p, d, size, bright, { sag = r(0.62, 0.98), twig = 1.4 } = {}) {
    const c = p.clone().addScaledVector(d, twig + size * 0.35)
    c.y -= size * 0.2
    if (touches(c.x, c.y, c.z, size * 0.62)) return
    const light = glow(c)
    fans.add(p, d, size * r(0.88, 1.12), clamp(light + bright + r(-0.07, 0.07), 0.16, 0.9), r(), {
      sag,
      twig,
      wide: r(0.08, 0.096)
    })
    // Sprays on top and outside carry a cushion where the leaves meet.
    const id = (fans.count * 0.618034) % 1
    if (light > 0.54 && d.y > -0.35 && id < 0.52)
      heaps.add(
        c.x - d.x * size * 0.1,
        c.y - size * (0.02 - 0.12 * d.y),
        c.z - d.z * size * 0.1,
        size * (0.26 + 0.2 * id),
        0.34 + 0.5 * id,
        0.5,
        id * 1.9
      )
  }
  function branch(p, d, out, len, size, bright, seed) {
    const dir = v().addScaledVector(d, 0.5).addScaledVector(out, 0.95).normalize()
    const mid = p.clone().addScaledVector(dir, len * 0.6),
      end = p.clone().addScaledVector(dir, len)
    mid.y += len * 0.06
    end.y -= len * 0.2
    if (touches(end.x, end.y, end.z, size * 0.7)) return
    const curve = new T.QuadraticBezierCurve3(p, mid, end),
      n = len > 4.6 ? 3 : 2
    canes.twig(curve, 0.15, 0.05, seed, 0.46)
    spray(end, curve.getTangent(1), size, bright)
    for (let i = 1; i < n; i++) {
      const t = 1 - i * r(0.24, 0.34),
        w = curve.getTangent(t).applyAxisAngle(UP, (i % 2 ? 1 : -1) * r(0.6, 1.1))
      spray(curve.getPoint(t), w, size * r(0.78, 0.95), bright - 0.05 * i)
    }
  }
  function plant(
    [cx, cz],
    tip,
    { R = 0.52, spread = 2, from = 0.45, size = 5.6, reach = 1, each = 0.45, tone = 0.5, bright = 0 } = {}
  ) {
    const a = r() * tau,
      k = Math.sqrt(r()) * spread,
      x = cx + Math.cos(a) * k,
      z = cz + Math.sin(a) * k,
      y = earth(x, z) - 0.6
    const top = typeof tip === 'function' ? tip(x, y + 0.6, z) : tip
    const vTop = 599 - 2.018 * top.x + 1.817 * top.z - 5.96 * top.y
    top.y -= Math.max(0, 45 - vTop) / 5.96
    const H = top.y - y,
      dx = top.x - x,
      dz = top.z - z
    const curve = new T.CubicBezierCurve3(
      v(x, y, z),
      v(x + dx * 0.03, y + H * 0.42, z + dz * 0.03),
      v(x + dx * 0.38, y + H * 0.95, z + dz * 0.38),
      top
    )
    const seed = r(),
      joints = canes.culm(curve, R, seed, tone + r(-0.07, 0.07))
    let turn = r() * tau
    for (const s of joints) {
      if (s < from || s > 0.975) continue
      // Branches change sides from joint to joint, as they do on the plant.
      turn += Math.PI + r(-0.5, 0.5)
      const p = curve.getPointAt(s),
        d = curve.getTangentAt(s),
        high = (s - from) / (1 - from),
        n = r() < each ? 2 : 1
      for (let i = 0; i < n; i++) {
        const q = turn + i * r(1.1, 1.7),
          out = v(Math.cos(q), 0, Math.sin(q))
        if (out.x * (p.x - X - 3) + out.z * (p.z - Z - 3) < -1 && r() < 0.5) out.negate()
        branch(
          p,
          d,
          out,
          mix(7.6, 3.4, high) * r(0.82, 1.15) * reach,
          size * mix(1.02, 0.9, high),
          bright,
          seed
        )
      }
    }
    // A star of twigs closes the tip, one of them reaching up.
    const start = Math.atan2(dz, dx)
    for (let i = 0; i < 4; i++) {
      const q = start + (i * tau) / 4 + r(-0.3, 0.3)
      spray(top, v(Math.cos(q), r(0.08, 0.34), Math.sin(q)).normalize(), size * r(0.86, 1), bright + 0.04)
    }
    spray(
      top,
      v(Math.cos(start) * 0.5, 0.85, Math.sin(start) * 0.5).normalize(),
      size * 0.92,
      bright + 0.05,
      { sag: 0.95 }
    )
  }
  // The two thin canes far to the right come first; no ceiling may cut them.
  const back = placer(pair[0][0], pair[0][1], earth(...pair[0])),
    thin = { R: 0.34, spread: 0.3, from: 0.55, size: 4.3, reach: 0.62, each: 0.3, tone: 0.52, bright: -0.06 }
  plant(pair[0], back.pixel(908, 94, 0), thin)
  plant(pair[1], back.pixel(946, 91, -1), thin)
  for (const [i, x, y, h] of lead)
    plant(clumps[i], at.pixel(x, y + 8, h), {
      from: i === 10 ? 0.36 : 0.45,
      bright: h > 2 ? 0.09 : 0.04,
      tone: h > 2 ? 0.56 : 0.5,
      R: r(0.46, 0.58)
    })
  // Low, broad-fanned shoots round every clump soften the feet of the canes.
  for (const [cx, cz] of clumps)
    for (let i = 0; i < 4; i++) {
      const q = ((i + r(-0.3, 0.3)) * tau) / 4,
        k = r(1.8, 3.4),
        x = cx + Math.cos(q) * k,
        z = cz + Math.sin(q) * k,
        y = earth(x, z),
        p = v(x + Math.cos(q) * 0.5, y + r(0.6, 1.7), z + Math.sin(q) * 0.5)
      if (touches(p.x, p.y, p.z, 3)) continue
      canes.twig(
        new T.QuadraticBezierCurve3(v(x, y - 0.25, z), v(x, mix(y, p.y, 0.7), z), p),
        0.1,
        0.06,
        r(),
        0.4
      )
      fans.add(
        p,
        v(Math.cos(q) * 0.75, 0.66, Math.sin(q) * 0.75).normalize(),
        r(2.7, 3.6),
        r(0.34, 0.52),
        r(),
        { sag: 0.9, twig: 1, wide: 0.1 }
      )
    }
  // The body of the grove: shorter, darker canes leaning out on all sides.
  for (let i = 0; i < 18; i++) {
    const c = clumps[(i * 4) % 11]
    plant(
      c,
      (x, y, z) => {
        const q = Math.atan2(z - Z + 1, x - X - 4) + r(-0.7, 0.7),
          k = r(2.5, 7)
        return v(x + Math.cos(q) * k, y + r(27, 37), z + Math.sin(q) * k)
      },
      { R: r(0.38, 0.5), from: 0.5, size: 5.1, each: 0.25, tone: 0.42, bright: -0.09 }
    )
  }
  for (const [x, z] of clumps) solid.push([x, z, 2.6])
  solid.push([108.5, -65.3, 2.4])
  const ball = () => new T.Sphere(v(80, 26, -80), 52)
  return {
    solid,
    meshes: [
      heaps.mesh(u, base, '竹林 · 叶雪', ball()),
      canes.mesh(u, base, '竹林 · 竹竿', ball()),
      fans.mesh(u, base, '竹林 · 竹叶', ball(), r, most.fans, 0.62)
    ].flat()
  }
}
export function undergrowth(u, list = shrubs, base = [54, 1, -88, 60], seed = 30817, limit = most.rosettes) {
  const r = dice(seed),
    wood = new Wood(),
    hearts = new Hearts(),
    leaves = new Fans(true),
    heaps = new Heaps(),
    solid = []
  function shrub([x, z, w, h], kind) {
    const y = earth(x, z),
      R = w * 0.5,
      big = kind !== 'low',
      tone = big ? 0.4 : 0.46,
      balls = []
    function put(dx, up, dz, k) {
      const c = v(x + dx, y + up, z + dz)
      for (let i = 0; i < 9 && touches(c.x, c.y, c.z, k + 1.8); i++)
        if (c.x > 47) c.x += 0.7
        else c.z -= 0.7
      if (!touches(c.x, c.y, c.z, k + 1.8) && radial(c.x, c.z) < 1.01) balls.push([c, k])
    }
    for (const [f, o, n] of tiers[kind]) {
      const turn = r() * tau
      for (let i = 0; i < n; i++) {
        const q = turn + (i / n) * tau + r(-0.25, 0.25)
        put(Math.cos(q) * w * o, h * f + r(-0.6, 0.6), Math.sin(q) * w * o, R * r(0.88, 1.1))
      }
    }
    put(r(-0.15, 0.15) * w, h - R * 0.94, r(-0.15, 0.15) * w, R * 0.96)
    balls.forEach(([c, k], self) => {
      hearts.add(c, k * 0.84, tone - 0.2, r())
      // Snow rests on whatever nothing else covers.
      const id = (heaps.seat.length * 0.1545085 + self * 0.37) % 1
      if (
        !balls.some(
          ([d, m], j) => j !== self && d.y > c.y + 0.4 && Math.hypot(d.x - c.x, d.z - c.z) < m * 0.6
        )
      ) {
        heaps.add(c.x, c.y + k * 0.98 + 0.42, c.z, k * 1.04, 0.34 + 0.16 * k, 0.92, id, id * 0.7)
        const q = id * tau
        heaps.add(
          c.x + Math.cos(q) * k * 0.78,
          c.y + k * 0.62 + 0.4,
          c.z + Math.sin(q) * k * 0.78,
          k * 0.5,
          0.3 + 0.1 * k,
          0.7,
          (id * 5.3) % 1,
          0.25 + id * 0.6
        )
      }
      const n = Math.round(k * k * (big ? 2.1 : 2.6)),
        twist = r() * tau
      for (let i = 0; i < n; i++) {
        const oy = 1 - (1.45 * (i + 0.5)) / n,
          s = Math.sqrt(1 - oy * oy),
          a = twist + i * 2.39996
        const o = v(
            Math.cos(a) * s + r(-0.14, 0.14),
            oy + r(-0.1, 0.1),
            Math.sin(a) * s + r(-0.14, 0.14)
          ).normalize(),
          p = c.clone().addScaledVector(o, k * 0.95)
        if (
          balls.some(([d, m], j) => j !== self && d.distanceTo(p) < m * 0.86) ||
          touches(p.x, p.y, p.z, 1.7)
        )
          continue
        const shade = tone + 0.18 * o.y + 0.13 * o.dot(sun) + 0.12 * ((c.y - y) / h - 0.5) + r(-0.07, 0.07)
        // The rosette lies flat on the ball: its own normal is the way outwards.
        o.y = Math.max(0.06, o.y)
        o.normalize()
        const l = Math.hypot(o.x, o.z) || 1
        leaves.add(
          p,
          v((o.x / l) * o.y, -l, (o.z / l) * o.y).normalize(),
          (big ? 2.5 : 2.1) * r(0.85, 1.16),
          clamp(shade, 0.12, 0.88),
          r(),
          { sag: 0.38, twig: 0.2, wide: r(0.19, 0.23) }
        )
      }
    })
    if (big)
      for (let i = 0; i < 3 && balls.length; i++) {
        const c = balls[Math.floor(((i + r()) / 3) * balls.length)][0],
          q = (i / 3) * tau + r(),
          x0 = x + Math.cos(q) * w * 0.13,
          z0 = z + Math.sin(q) * w * 0.13
        wood.tube(
          [
            v(x0, earth(x0, z0) - 0.5, z0),
            v(mix(x0, c.x, 0.22), y + h * 0.24, mix(z0, c.z, 0.22)),
            c.clone()
          ],
          [w * 0.085, w * 0.062, w * 0.035],
          { segs: 7, rows: 7, plates: 5, ridge: 0.045, tone: 0.38, phase: r() * 6 }
        )
      }
    solid.push([x, z, clamp(w * 0.6, 2, 3.8)])
  }
  // The shrub each rosette belongs to, and the stretch of the hedge that shrub
  // stands in. Only a phone draws the leaves stretch by stretch.
  const row = []
  for (const kind of ['low', 'middle', 'tall'])
    for (const s of list[kind]) {
      shrub(s, kind)
      while (row.length < leaves.count) row.push(solid.length - 1)
    }
  const own = mobile && parts(solid).own
  const ball = () => new T.Sphere(v(base[0], base[1] + 14, base[2]), base[3] + 18)
  return {
    solid,
    meshes: [
      wood.mesh(u, base, '灌木 · 枝干', ball()),
      hearts.mesh(u, base, '灌木 · 内层', ball()),
      heaps.mesh(u, base, '灌木 · 雪冠', ball()),
      leaves.mesh(
        u,
        base,
        '灌木 · 叶',
        ball(),
        r,
        limit,
        0.7,
        row.map(i => own[i])
      )
    ].flat()
  }
}
export function bamboo(parent, u) {
  const parts = [grove(u), undergrowth(u)],
    meshes = parts.flatMap(p => p.meshes)
  for (const m of meshes) parent.add(m)
  return {
    meshes,
    solid: parts.flatMap(p => p.solid),
    // All motion is a function of the shared uniforms; nothing is accumulated.
    update(time, air) {
      if (!air) return
      u.groundWind.value.set(air.windX, air.windZ, air.wind, air.run)
      u.weatherPass.value.set(air.cover, air.rain, air.snow, air.autumn)
      u.airDrift.value.set(air.driftX, air.driftZ, time ?? air.elapsed, air.sunset)
    }
  }
}
