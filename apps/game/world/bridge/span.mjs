// The stone arch bridge of the courtyard. Its axis runs along z; the faces
// stand at x=-4.3 and x=18.7, the crown is at z=4. Measures follow the target
// picture: seven posts to a side, six pierced panels, wide in the middle and
// narrow at the ends, one ring of heavy voussoirs under a continuous curb.
//   span(parent,u) -> {pick,rails,block,base,deck,plants,group,height,...}
// u is landUniforms(env).u; nothing has to be updated per frame.
import * as T from '#three/three.module.js'
import { Quarry, profile, trim, area, noise, clamp, mix, smooth, kinds, tau } from './span-kit.mjs'
import { deck as walkY } from '#game/world/terrain/passage.mjs'
import { painted } from './span-shader.mjs'
import { mobile } from '#game/mobile.mjs'
import { parcel } from '#game/world/landscape/parcels.mjs'
import { slim } from '#game/world/landscape/slim.mjs'
const S = Math.sin,
  C = Math.cos
export const spanBox = {
  x0: -4.3,
  x1: 18.7,
  z0: -30,
  z1: 38,
  centre: 4,
  half: 34,
  ground: 1.65,
  crown: 15.11,
  water: -0.28
}
const { x0: X0, x1: X1, centre: Z, ground, water } = spanBox,
  steps = 16,
  going = 27 / 16,
  bed = -5
export const tread = i => ground + 13.46 * (1 - (1 - i / steps) ** 1.28)
// Two rows beside the balustrade keep their original stepped noses.
// Inside them the stones wear into a grade continuous with the banks.
const wear = x => smooth(8.15, 9.54, Math.abs(x - 7.2))
export function spanDeck(z, x = 7.2) {
  const t = 34 - Math.abs(z - Z)
  if (t < 0) return ground
  const i = Math.min(steps, Math.floor(t / going) + 1)
  return mix(walkY(z), tread(i), wear(x))
}
// Posts stand at these distances from the crown.
export const spanPosts = [-34, -26, -15, 0, 15, 26, 34]
// The clear opening for swimming: half width of the water at height y.
export const spanOpening = y => (y < water ? 22 : 22 * Math.sqrt(Math.max(0, 1 - ((y - water) / 12.08) ** 2)))
// The same line read the other way: underside of the vault above any z.
export const spanVault = z =>
  Math.abs(z - Z) < 22 ? water + 12.08 * Math.sqrt(1 - ((z - Z) / 22) ** 2) : -Infinity
// The curb follows a smooth curve through the front edges of the steps.
const envelope = t => {
  const s = t / 27 + 1 / steps
  return ground + 13.46 * (1 - Math.max(0, 1 - s) ** 1.28)
}
const table = []
for (let k = 0; k <= 1000; k++) {
  const d = k * 0.045
  let sum = 0
  for (let j = -20; j <= 20; j++)
    sum += envelope(34 - Math.abs(d + j * 0.25)) * (Math.abs(j) === 20 ? 0.5 : 1)
  table.push(sum / 40 + 0.5 + (d < 12 ? 0.4 * (1 - (d / 12) ** 2) ** 2 : 0))
}
export function spanCurb(z) {
  const d = Math.min(44.9, Math.abs(z - Z)) / 0.045,
    i = Math.floor(d)
  return mix(table[i], table[Math.min(1000, i + 1)], d - i)
}
const K = spanCurb,
  railH = 4.25
// The line of the vault: straight legs below the water, an ellipse above.
const path = (() => {
  const q = []
  for (let k = 0; k < 8; k++) q.push([Z - 22, mix(bed, water, k / 8), 1, 0])
  for (let k = 0; k <= 400; k++) {
    const a = Math.PI * (1 - k / 400),
      n = [C(a) / 22, S(a) / 12.08],
      l = Math.hypot(...n)
    q.push([Z + 22 * C(a), water + 12.08 * S(a), -n[0] / l, -n[1] / l])
  }
  for (let k = 1; k <= 8; k++) q.push([Z + 22, mix(water, bed, k / 8), -1, 0])
  let s = 0
  q.forEach((p, i) => {
    if (i) s += Math.hypot(p[0] - q[i - 1][0], p[1] - q[i - 1][1])
    p.push(s)
  })
  return q
})()
const reach = path[path.length - 1][4]
// z, y and the direction towards the opening at length s along the vault.
function vault(s) {
  s = clamp(s, 0, reach)
  let a = 0,
    b = path.length - 1
  while (b - a > 1) {
    const m = (a + b) >> 1
    if (path[m][4] <= s) a = m
    else b = m
  }
  const p = path[a],
    q = path[b],
    f = (s - p[4]) / (q[4] - p[4])
  return [0, 1, 2, 3].map(k => mix(p[k], q[k], f))
}
// Sun-warmed limestone, pale and slightly pink on the walk, greyer below.
// The sun itself is yellow, so the stones are kept nearly neutral.
const cream = [0xe2d3c1, 0xdecab4, 0xd7cbbd, 0xe3cfb8, 0xd2c7b8, 0xe0d2c2, 0xdcc3aa, 0xcfc7bb, 0xe4d6c6]
const rubble = [0xa39b92, 0x98918a, 0xaca298, 0x938f8b, 0xa79d93, 0xa09584, 0x928b85, 0xa29d98]
const ringed = [0xaca49a, 0xa59d95, 0xb1a89c, 0xa19a93, 0xaba196]
const dressed = [0xc4bcaf, 0xbfb6a8, 0xc8c0b3, 0xbcb3a6]
const barrel = [0x9a9484, 0x918b7c, 0xa29b8a, 0x8b8678, 0x9c937f]
const choose = (q, list) => list[Math.floor(q.r() * list.length)]
// Split a length into uneven pieces; the first and last may be shifted.
function split(r, from, to, size, vary = 0.35, first = 0) {
  const at = [from]
  let p = from + (first || size * (1 - vary + 2 * vary * r()))
  while (p < to - size * 0.62) {
    at.push(p)
    p += size * (1 - vary + 2 * vary * r())
  }
  at.push(to)
  return at
}
// o counts outwards from either face of the bridge.
const outer = (s, o) => (s < 0 ? X0 - o : X1 + o)
const nearWater = y => smooth(1.6, -0.2, y)
function walls(q) {
  for (const s of [-1, 1]) {
    // Coursed rubble. Bed joints wander, and both courses share the same line.
    const beds = [-5.2, -3.2, -1.25]
    let y = -1.25
    while (y < 13.6) {
      y += 1.55 + 0.75 * q.r()
      beds.push(y)
    }
    const line = (k, z) => beds[k] + (k ? 0.17 : 0) * 2 * (noise(z * 0.21 + s * 9, k * 3.7, 2) - 0.5),
      limit = z => K(z) - 1.28
    const face = (z, y1, h) => [outer(s, h), y1, z]
    const place = (u, v, h) => face(u, v, h)
    for (let k = 0; k + 1 < beds.length; k++) {
      // The deepest course hides in the pond; it is laid in long plain blocks.
      const deepish = k < 2,
        at = split(q.r, Z - 34.2, Z + 34.2, deepish ? 6 : 3.5, 0.42)
      for (let j = 0; j + 1 < at.length; j++) {
        const lean0 = j ? 0.22 * (noise(j * 3.1, k * 5.3, s) - 0.5) : 0,
          lean1 = 0.22 * (noise((j + 1) * 3.1, k * 5.3, s) - 0.5),
          z0 = at[j],
          z1 = at[j + 1],
          zm = (z0 + z1) / 2
        if (beds[k + 1] < 0.2 && Math.abs(zm - Z) > 31) continue
        let poly = [
          [z0 - lean0, line(k, z0)],
          [z1 - lean1, line(k, z1)],
          [z1 + lean1, line(k + 1, z1)],
          [z0 + lean0, line(k + 1, z0)]
        ]
        // Under the curb: its curve bends down, so three tangents are exact enough.
        for (const z of [z0, zm, z1]) {
          const g = (limit(z + 0.1) - limit(z - 0.1)) / 0.2
          poly = trim(poly, [-g, 1, limit(z) - g * z])
          if (poly.length < 3) break
        }
        if (poly.length < 3) continue
        // Outside the ring: cut along the tangent nearest to what remains, and
        // look again, so that a corner beyond the arch keeps its full size.
        const whole = poly
        let part = poly
        for (let turn = 0; turn < 4 && part.length > 2; turn++) {
          const cx = part.reduce((a, p) => a + p[0], 0) / part.length,
            cy = part.reduce((a, p) => a + p[1], 0) / part.length
          let best = null
          for (let e = 0; e < path.length; e += 2) {
            const [pz, py, nz, ny] = path[e],
              u = pz - nz * 2.05,
              v = py - ny * 2.05,
              d = (cx - u) ** 2 + (cy - v) ** 2
            if (!best || d < best[0]) best = [d, u, v, nz, ny]
          }
          const [, u, v, nz, ny] = best
          part = trim(whole, [nz, ny, nz * u + ny * v])
        }
        poly = part
        if (poly.length < 3 || area(poly) < 0.1) continue
        // Some tall blocks are two thin ones.
        const parts = [poly],
          tall = beds[k + 1] - beds[k],
          wide = z1 - z0
        if (!deepish && tall > 1.95 && q.r() < 0.13) {
          const m = mix(line(k, zm), line(k + 1, zm), 0.42 + 0.16 * q.r()),
            lo = trim(poly, [0, 1, m]),
            hi = trim(poly, [0, -1, -m])
          if (lo.length > 2 && hi.length > 2 && area(lo) > 0.5 && area(hi) > 0.5) parts.splice(0, 1, lo, hi)
        } else if (!deepish && wide > 4.2 && q.r() < 0.4) {
          const m = mix(z0, z1, 0.36 + 0.2 * q.r()),
            lo = trim(poly, [1, 0, m]),
            hi = trim(poly, [-1, 0, -m])
          if (lo.length > 2 && hi.length > 2 && area(lo) > 0.5 && area(hi) > 0.5) parts.splice(0, 1, lo, hi)
        }
        for (const p of parts) {
          const proud = -0.02 - 0.09 * q.r()
          q.tile({
            poly: p,
            place: (a, b, h) => place(a, b, h + proud),
            c: choose(q, rubble),
            b: 0.12,
            depth: 0.24,
            gap: 0.07,
            corner: 0.22,
            step: deepish ? 3 : 1,
            wob: 0.05,
            rough: 0.075,
            kind: kinds.wall,
            ao: at =>
              mix(0.5, 1, smooth(0.0, 1.5, limit(at[2]) - at[1])) * mix(0.8, 1, smooth(-0.3, 1.6, at[1])),
            moss: at =>
              -0.09 +
              0.17 * nearWater(at[1]) +
              0.13 * smooth(1.2, 0.1, limit(at[2]) - at[1]) +
              0.1 * smooth(21, 31, Math.abs(at[2] - Z)) +
              (s > 0 ? 0.05 : 0)
          })
        }
      }
    }
    // Mortar behind every joint, in columns from the back of the ring upwards.
    // A second skin right behind the voussoirs closes the ring joints.
    q.sheet(
      Array.from({ length: 97 }, (_, k) => {
        const [z, h, nz, ny] = vault((reach * k) / 96)
        return [0.1, 1.2, 2.36].map(r => [outer(s, -0.1), h - ny * r, z - nz * r])
      }),
      { out: () => [s, 0, 0], moss: p => 0.04 + 0.2 * nearWater(p[1]), ao: 0.5 }
    )
    const zs = []
    for (let d = -34.3; d <= 34.31; d += 0.7) zs.push(d)
    for (const d of [22.8, 22.98, 23.02, 23.2]) zs.push(d, -d)
    zs.sort((a, b) => a - b)
    q.sheet(
      zs.map(d => {
        const lo = Math.abs(d) < 23 ? water + 13.08 * Math.sqrt(1 - (d / 23) ** 2) : bed,
          hi = Math.max(lo + 0.02, K(Z + d) - 1.2)
        return [0, 0.25, 0.5, 0.75, 1].map(f => [outer(s, -0.19), mix(lo, hi, f), Z + d])
      }),
      {
        c: 0x4d463a,
        out: () => [s, 0, 0],
        moss: p => 0.26 + 0.2 * nearWater(p[1]) + 0.1 * smooth(18, 30, Math.abs(p[2] - Z)),
        ao: 0.6
      }
    )
  }
}
function arch(q) {
  // Voussoirs differ in length, as in the picture; the crown has a keystone.
  const half = reach / 2,
    key = 1.35,
    sizes = [3.1, 2.35, 3.6, 3.05, 2.45, 3.55, 3.0, 3.2],
    joints = [half - key]
  let p = half - key
  for (const l of sizes) {
    p -= l * (0.95 + 0.1 * q.r())
    if (p < 3) break
    joints.push(p)
  }
  while (joints[joints.length - 1] > 4.4) joints.push(joints[joints.length - 1] - 2.9)
  joints.push(1.9, 0)
  const down = [...joints].reverse(),
    up = joints.map(s => reach - s + (s > 4 && s < half - 2 ? 0.5 * (noise(s * 3, 4, 4) - 0.5) : 0)),
    at = [...down, ...up]
  const face = {},
    inset = 0.13
  for (const s of [-1, 1])
    for (let k = 0; k + 1 < at.length; k++) {
      const s0 = at[k],
        s1 = at[k + 1],
        mid = (s0 + s1) / 2,
        deep = vault(mid)[1] < -1.4,
        long = 1.75 + 1.5 * q.r() + (k % 2 ? 1.1 : 0),
        thick = 2.46 + 0.16 * (q.r() - 0.5) + (Math.abs(mid - half) < 0.1 ? 0.16 : 0),
        proud = inset + 0.05 * (q.r() - 0.5)
      face[k + '_' + s] = long
      const rows = profile(
        [
          [-long, -0.24],
          [-long, 0, { t: 'j', r: 0.09 }],
          [proud, 0, { t: 'e', r: 0.17 }],
          [proud, -thick, { t: 'j', r: 0.11 }],
          [-0.24, -thick]
        ],
        { step: deep ? 3 : 1.3 }
      )
      const y = vault(mid)[1]
      q.stone({
        u0: s0,
        u1: s1,
        rows,
        place: (u, a, b) => {
          const [z, h, nz, ny] = vault(u)
          return [outer(s, a), h + ny * b, z + nz * b]
        },
        c: choose(q, ringed),
        b: 0.11,
        depth: 0.26,
        gap: 0.1,
        step: deep ? 3 : 0.62,
        wob: 0.04,
        rough: 0.06,
        kind: kinds.wall,
        ao: (v, r) =>
          (r.a < proud - 0.2 && r.b > -0.3 ? mix(0.52, 0.92, smooth(-3.4, 0, r.a)) : 1) *
          mix(0.78, 1, smooth(-0.3, 1.5, v[1])) *
          mix(0.62, 1, smooth(-0.1, 1.0, K(v[2]) - 1.3 - v[1])),
        moss: v => -0.15 + 0.24 * nearWater(v[1]) + 0.05 * smooth(10, 3, y)
      })
    }
  // The barrel behind the ring faces, staggered course by course.
  for (let k = 0; k + 1 < at.length; k++) {
    const s0 = at[k],
      s1 = at[k + 1],
      deep = vault((s0 + s1) / 2)[1] < -1.4,
      rows = profile(
        [
          [0, -0.24],
          [0, 0, { t: 'j', r: 0.1 }],
          [s1 - s0 - 0.11, 0, { t: 'j', r: 0.1 }],
          [s1 - s0 - 0.11, -0.24]
        ],
        { step: deep ? 3 : 0.85 }
      )
    const xs = split(q.r, X0 + face[k + '_-1'], X1 - face[k + '_1'], deep ? 7 : 4, 0.32)
    for (let j = 0; j + 1 < xs.length; j++) {
      const proud = -0.015 - 0.06 * q.r()
      q.stone({
        u0: xs[j],
        u1: xs[j + 1],
        rows,
        place: (u, a, b) => {
          const [z, h, nz, ny] = vault(s0 + 0.055 + a)
          return [u, h + ny * (b + proud), z + nz * (b + proud)]
        },
        c: choose(q, barrel),
        b: 0.1,
        depth: 0.24,
        gap: 0.09,
        step: deep ? 4 : 2.2,
        wob: 0.05,
        rough: 0.07,
        kind: kinds.vault,
        ao: v =>
          mix(0.4, 0.92, smooth(7.5, 0.4, Math.min(v[0] - X0, X1 - v[0]))) * mix(0.86, 1, smooth(9, 1, v[1])),
        moss: v => -0.14 + 0.26 * nearWater(v[1])
      })
    }
  }
  const ss = []
  for (let s = 0; s <= reach + 0.01; s += reach / 72) ss.push(s)
  q.sheet(
    ss.map(s => {
      const [z, y, nz, ny] = vault(s)
      return [X0 + 0.08, X0 + 0.8, X0 + 4, X0 + 8, (X0 + X1) / 2, X1 - 8, X1 - 4, X1 - 0.8, X1 - 0.08].map(
        x => [x, y - ny * 0.17, z - nz * 0.17]
      )
    }),
    {
      out: ([, y, z]) => [0, water + 1 - y, Z - z],
      ao: 0.34,
      moss: p => -0.02 + 0.22 * nearWater(p[1]),
      c: 0x4a4232
    }
  )
}
// The projecting curb that carries posts and panels.
function curbs(q) {
  for (const s of [-1, 1]) {
    const at = split(q.r, Z - 34.35, Z + 34.35, 5.7, 0.22, 3.2 + 1.4 * q.r()),
      rows = profile(
        [
          [-1.2, -1.86],
          [-1.62, -1.86, { r: 0.04 }],
          [-1.62, 0, { t: 'e', r: 0.13 }],
          [0.36, 0, { t: 'e', r: 0.15 }],
          [0.36, -1.04, { t: 'e', r: 0.12 }],
          [0.12, -1.44, { r: 0.08 }],
          [-0.3, -1.44]
        ],
        { step: 0.9 }
      )
    for (const r of rows) r.rim = Math.min(r.rim, r.b < -1.5 ? 0.0 : 2)
    for (let k = 0; k + 1 < at.length; k++)
      q.stone({
        u0: at[k],
        u1: at[k + 1],
        rows,
        place: (u, a, b) => [outer(s, a), K(u) + b, u],
        c: choose(q, dressed),
        b: 0.07,
        depth: 0.25,
        gap: 0.07,
        step: 1.3,
        wob: 0.025,
        rough: 0.035,
        kind: kinds.carved,
        ao: (p, r) =>
          r.b < -1.2 && r.a > -0.5
            ? 0.52
            : r.b < -0.1 && r.a < -1
              ? mix(0.55, 1, smooth(-0.1, 1.0, p[1] - spanDeck(p[2])))
              : r.b > -0.1
                ? Math.abs(r.a + 0.72) < 0.62
                  ? 0.62
                  : 0.95
                : 1,
        moss: (p, r) =>
          -0.13 +
          (r.b > -0.2 ? 0.08 : 0) +
          (r.a < -1.2 ? 0.2 * smooth(0.6, -0.1, p[1] - spanDeck(p[2])) : 0) +
          0.1 * smooth(24, 34, Math.abs(p[2] - Z))
      })
    core(
      q,
      s,
      Z - 34.1,
      Z + 34.1,
      0.85,
      [
        [-1.42, -1.8],
        [-1.42, -0.2],
        [-0.6, -0.18],
        [0.16, -0.2],
        [0.16, -0.94],
        [-0.02, -1.25],
        [-0.3, -1.25]
      ],
      0,
      0.06
    )
  }
}
// A continuous dark kernel, seen only through the joints of a moulding.
function core(q, s, z0, z1, step, line, lift, moss) {
  const n = Math.ceil((z1 - z0) / step),
    mid = line.reduce((a, p) => [a[0] + p[0] / line.length, a[1] + p[1] / line.length], [0, 0])
  q.sheet(
    Array.from({ length: n + 1 }, (_, k) => {
      const z = mix(z0, z1, k / n)
      return line.map(([o, h]) => [outer(s, o), K(z) + lift + h, z])
    }),
    { out: p => [p[0] - outer(s, mid[0]), p[1] - K(p[2]) - lift - mid[1], 0], ao: 0.5, moss }
  )
}
// The target shows fewer, deeper steps towards the crown than there are to
// walk on. Every other riser up there is painted pale and joins its tread.
const pale = i =>
  i >= 15 ? 1 : i === 14 ? 0.9 : [12, 10].includes(i) ? 0.95 : i === 8 ? 0.7 : i === 13 ? 0.25 : 0
// The first tread leaves the bank with zero slope. Lifted by a hair it stays
// clear of the soil there and level with the flagstones on the other side.
export const toeLift = z => 0.021 * smooth(2.4, 0, 34 - Math.abs(z - Z))
// Stairs and landing. Tops are flat at the collision height and only dip.
function stairs(q) {
  const from = X0 + 0.35,
    to = X1 - 0.35,
    inA = X0 + 1.6,
    inB = X1 - 1.6
  const poly = (a, b, u, v) => [
    [a, u],
    [b, u],
    [b, v],
    [a, v]
  ]
  for (const e of [-1, 1])
    for (let i = 1; i <= steps; i++) {
      const d1 = 34 - (i - 1) * going,
        d0 = i === steps ? d1 - 2.35 : d1 - going,
        y = tread(i)
      const xs = [
        from,
        ...split(q.r, -0.96, 15.36, 5.53, 0.24, 2.98 + 2.81 * ((i * (e > 0 ? 0.618 : 0.38)) % 1)),
        to
      ]
      const z0 = Z + e * d0,
        z1 = Z + e * d1
      for (let k = 0; k + 1 < xs.length; k++) {
        const outer = k === 0 || k === xs.length - 2
        const place = (x, z, h) => [x, mix(walkY(z), y, wear(x)) + toeLift(z) + h - 0.0034, z]
        q.tile({
          poly: poly(xs[k], xs[k + 1], Math.min(z0, z1), Math.max(z0, z1)),
          place,
          c: choose(q, cream),
          b: outer ? 0.062 : 0.036,
          depth: outer ? 1.42 : 0.27,
          gap: outer ? 0.062 : 0.032,
          step: outer ? 0.255 : 0.485,
          wob: 0.018,
          rough: 0.013,
          sunk: true,
          kind: kinds.tread + 0.4 * pale(i),
          ao: p =>
            mix(0.7, 1, smooth(-0.1, 0.8, Math.min(p[0] - inA, inB - p[0]))) *
            mix(0.76, 1, smooth(-0.03, 0.37, Math.abs(p[2] - z0))),
          moss: p =>
            -0.2 +
            0.11 * smooth(0.44, -0.05, Math.abs(p[2] - z0)) +
            0.17 * smooth(1.7, 0.0, Math.min(p[0] - inA, inB - p[0])) +
            0.05 * smooth(8, 1.6, y)
        })
      }
    }
  // The landing: broad flags in rows across the bridge, joints broken.
  const flat = 34 - 15 * going - 2.35,
    count = 5,
    deep = (2 * flat) / count
  for (let j = 0; j < count; j++) {
    const z0 = -flat + j * deep,
      wobble = k => (k === 0 || k === count ? 0 : 0.1 * (noise(k * 7.7, 2) - 0.5)),
      rows = profile(
        [
          [wobble(j) + 0.045, -0.2],
          [wobble(j) + 0.045, 0, { t: 'j', r: 0.06 }],
          [deep + wobble(j + 1) - 0.045, 0, { t: 'j', r: 0.06 }],
          [deep + wobble(j + 1) - 0.045, -0.2]
        ],
        { step: 1 }
      )
    const xs = split(q.r, from, to, 4.6, 0.28, 2.0 + 3.0 * ((j * 0.618) % 1))
    for (let k = 0; k + 1 < xs.length; k++) {
      const lean = 0.1 * (q.r() - 0.5)
      q.stone({
        u0: xs[k],
        u1: xs[k + 1],
        rows,
        place: (u, a, b) => [u, walkY(Z + z0 + a) + b - 0.0034, Z + z0 + a],
        c: choose(q, cream),
        b: 0.07,
        depth: 0.2,
        gap: 0.09,
        step: 1.1,
        wob: 0.04,
        skew: [lean, lean * 0.4],
        rough: 0.024,
        sunk: true,
        kind: kinds.tread,
        ao: p => mix(0.66, 1, smooth(-0.1, 0.8, Math.min(p[0] - inA, inB - p[0]))),
        moss: p => -0.2 + 0.17 * smooth(1.7, 0.0, Math.min(p[0] - inA, inB - p[0]))
      })
    }
  }
  // Packed bed under every joint, one step deeper than the stones.
  for (const e of [-1, 1]) {
    const line = Array.from({ length: 137 }, (_, i) => [i * 0.25, walkY(Z + e * i * 0.25) - 0.076])
    q.sheet(
      line.map(([d, y]) =>
        [from, X0 + 3, X0 + 7, (X0 + X1) / 2, X1 - 7, X1 - 3, to].map(x => [x, y, Z + e * d])
      ),
      { out: () => [0, 1, e], c: 0x75654d, ao: 0.62, moss: 0.1 }
    )
  }
}
// The slot of a panel: two scrolls that meet in an ogee above and below.
function slot(a, b) {
  const pts = [],
    cap = x => {
      const d = Math.abs(x) - (a - b)
      return d > 0 ? Math.sqrt(Math.max(0, 1 - (d / b) ** 2)) : 1
    },
    bell = (x, at, w) => Math.exp(-(((x - at) / w) ** 2))
  // Every notch stays wider than the moulding that has to follow it.
  const calm = smooth(1.4, 3.2, a),
    up = x =>
      cap(x) *
      b *
      (0.92 +
        0.25 * bell(x, 0, Math.max(0.17 * a, 0.5)) -
        0.21 * mix(0.35, 1, calm) * bell(Math.abs(x), Math.max(0.34 * a, 1.0), Math.max(0.11 * a, 0.44)))
  const lo = x =>
    -cap(x) *
    b *
    (0.95 -
      0.32 * mix(0.6, 1, calm) * bell(x, 0, Math.max(0.13 * a, 0.48)) +
      0.05 * bell(Math.abs(x), 0.3 * a, 0.14 * a))
  // Sines crowd the samples towards the round ends.
  const xs = [],
    m = 50
  for (let k = 0; k <= m; k++) xs.push(a * S((((k / m) * 2 - 1) * Math.PI) / 2))
  for (let k = m; k >= 0; k--) pts.push([xs[k], k === 0 || k === m ? 0 : up(xs[k])])
  for (let k = 1; k < m; k++) pts.push([xs[k], lo(xs[k])])
  return pts
}
const swell = (pts, d) => {
  const n = pts.length
  return pts.map((p, i) => {
    const a = pts[(i + n - 1) % n],
      b = pts[(i + 1) % n],
      x = b[0] - a[0],
      y = b[1] - a[1],
      l = Math.hypot(x, y) || 1
    return [p[0] + (y / l) * d, p[1] - (x / l) * d]
  })
}
function panel(q, s, z0, z1) {
  // w runs along the bridge from the middle of the panel, h up from the curb.
  const zm = (z0 + z1) / 2,
    W = (z1 - z0) / 2,
    low = -0.06,
    high = railH - 0.8,
    ym = (low + high) / 2 - 0.06,
    size = 2 * W,
    a = W * (size > 10 ? 0.67 : size > 8 ? 0.665 : 0.58),
    b = size > 10 ? 0.78 : size > 8 ? 0.7 : 0.52,
    mid = -0.72,
    T2 = 0.47
  const inner = slot(a, b),
    rect = [
      [W, low - ym],
      [W, high - ym],
      [-W, high - ym],
      [-W, low - ym]
    ],
    edge = []
  for (const [x, y] of inner) {
    // The long sides face the sill and the rail, the round ends face the posts;
    // the frame corners belong to the points halfway round each end.
    const turn = a - 0.3 * b,
      rise = y > 0 ? high - ym : ym - low
    edge.push(
      Math.abs(x) <= turn
        ? [(x / turn) * W, Math.sign(y) * rise]
        : [Math.sign(x) * W, clamp(y / (0.73 * b), -1, 1) * rise]
    )
  }
  for (const c of rect) {
    let best = 0
    edge.forEach((p, i) => {
      if (Math.hypot(p[0] - c[0], p[1] - c[1]) < Math.hypot(edge[best][0] - c[0], edge[best][1] - c[1]))
        best = i
    })
    edge[best] = c
  }
  const tone = choose(q, dressed),
    seed = q.r(),
    tilt = 0.02 * (q.r() - 0.5)
  for (const f of [-1, 1]) {
    const at = (pts, o) =>
        pts.map(([x, y]) => [outer(s, mid + f * o + tilt * y), K(zm + x) + ym + y, zm + x]),
      lip = swell(inner, 0.4),
      blend = t => lip.map((p, i) => [mix(p[0], edge[i][0], t), mix(p[1], edge[i][1], t)]),
      list = [
        { pts: at(inner, 0), rim: 0.6, ao: 0.74 },
        { pts: at(inner, T2 - 0.13), rim: 0.6, ao: 0.9 },
        { pts: at(swell(inner, 0.035), T2 - 0.035), rim: 0.3, arris: 1 },
        { pts: at(swell(inner, 0.12), T2 + 0.02), rim: 0.3, arris: 1 },
        { pts: at(swell(inner, 0.27), T2 + 0.02), rim: 0.13, arris: 0.5 },
        { pts: at(swell(inner, 0.325), T2 - 0.045), rim: 0, ao: 0.8 },
        { pts: at(lip, T2), rim: 0.14 },
        { pts: at(blend(0.16), T2), rim: 0.3 },
        { pts: at(blend(0.58), T2 + 0.012), rim: 0.6 },
        { pts: at(edge, T2), rim: 0 }
      ]
    q.loops(list, {
      c: tone,
      seed,
      kind: kinds.carved,
      ao: p => {
        const h = p[1] - K(p[2])
        return (
          mix(0.66, 1, smooth(-0.05, 0.75, h)) *
          mix(0.6, 1, smooth(-0.02, 0.42, high - h)) *
          mix(0.75, 1, smooth(0, 0.5, W - Math.abs(p[2] - zm)))
        )
      },
      moss: p =>
        -0.16 + 0.24 * smooth(0.75, -0.05, p[1] - K(p[2])) + 0.1 * smooth(0.6, 0, W - Math.abs(p[2] - zm)),
      out: (p, l) => (l < 1 ? [0, K(p[2]) + ym - p[1], (zm - p[2]) * 0.2] : [s * f, 0, 0])
    })
  }
}
// The handrail: a heavy coping with a soft crown, laid in short lengths.
function coping(q, s, z0, z1) {
  const L = z1 - z0,
    n = L > 10 ? 3 : L > 8 ? 2 : 1,
    rows = profile(
      [
        [-0.9, -0.98],
        [-1.4, -0.98, { r: 0.07 }],
        [-1.45, -0.12, { t: 'e', r: 0.16 }],
        [-0.72, 0.05, { r: 0.5 }],
        [0.01, -0.12, { t: 'e', r: 0.16 }],
        [-0.04, -0.98, { r: 0.07 }],
        [-0.55, -0.98]
      ],
      { step: 0.7, skirts: [false, false] }
    ),
    at = [z0]
  for (const r of rows) r.rim = r.b < -0.85 ? 0 : 0.55
  for (let k = 1; k < n; k++) at.push(mix(z0, z1, k / n + 0.08 * (q.r() - 0.5)))
  at.push(z1)
  for (let k = 0; k < n; k++)
    q.stone({
      u0: at[k],
      u1: at[k + 1],
      rows,
      place: (u, a, b) => [outer(s, a), K(u) + railH + b, u],
      c: choose(q, dressed),
      b: 0.05,
      depth: 0.12,
      gap: 0.05,
      step: 1.1,
      wob: 0.015,
      rough: 0.022,
      kind: kinds.carved,
      ao: (p, r) => (r.b < -0.9 ? 0.6 : 1),
      moss: (p, r) => -0.17 + (r.b > -0.2 ? 0.02 : 0)
    })
  core(
    q,
    s,
    z0 + 0.05,
    z1 - 0.05,
    0.85,
    [
      [-0.9, -0.9],
      [-1.32, -0.9],
      [-1.35, -0.18],
      [-0.72, -0.05],
      [-0.09, -0.18],
      [-0.12, -0.9],
      [-0.55, -0.9]
    ],
    railH,
    -0.05
  )
}
// A square post with worn corners, a plain cap and a full round head.
function post(q, s, z) {
  const x = outer(s, -0.72),
    base = K(z),
    end = Math.abs(Math.abs(z - Z) - 34) < 0.1,
    foot = (end ? 1.2 : base - 0.85) - base,
    tone = choose(q, dressed),
    seed = q.r(),
    turn = 0.03 * (q.r() - 0.5),
    tall = railH + 0.58
  const ring = (h, w, r) => {
    const pts = []
    for (let k = 0; k < 4; k++)
      for (let j = 0; j < 6; j++) {
        const a = (k * tau) / 4 + (j < 5 ? ((j / 4) * tau) / 4 : tau / 4)
        const u = j < 5 ? (w - r) * [1, -1, -1, 1][k] + r * C(a) : w * [0, -1, 0, 1][k],
          v = j < 5 ? (w - r) * [1, 1, -1, -1][k] + r * S(a) : w * [1, 0, -1, 0][k]
        const e = 1 + 0.012 * (noise(u * 2 + seed * 40, h * 1.3, v * 2) - 0.5)
        pts.push([x + (u * C(turn) - v * S(turn)) * e, base + h, z + (u * S(turn) + v * C(turn)) * e])
      }
    return pts
  }
  const w = 0.765,
    list = [
      [foot, w + 0.01, 0.13, 1, 0.5],
      [-0.45, w + 0.01, 0.13, 1, 0.6],
      [0.02, w + 0.01, 0.13, 0.8, 0.62],
      [0.5, w, 0.13, 0.8, 0.95],
      [1.8, w - 0.01, 0.13, 0.8, 1],
      [3.2, w - 0.01, 0.13, 0.8, 1],
      [tall - 0.62, w - 0.01, 0.13, 0.35, 1],
      [tall - 0.55, w - 0.015, 0.13, 0.12, 0.95],
      [tall - 0.5, w - 0.045, 0.13, 0, 0.7],
      [tall - 0.45, w - 0.02, 0.13, 0.1, 0.8],
      [tall - 0.4, w + 0.05, 0.15, 0.3, 1],
      [tall - 0.06, w + 0.055, 0.16, 0.4, 1],
      [tall + 0.05, w - 0.02, 0.18, 0.5, 1],
      [tall + 0.13, w - 0.2, 0.22, 0.3, 0.85],
      [tall + 0.16, w - 0.3, 0.24, 0, 0.6],
      [tall + 0.17, 0.2, 0.1, 0, 0.5]
    ]
  q.loops(
    list.map(([h, e, r, rim, ao], k) => ({
      pts: ring(h, e, r),
      rim,
      ao,
      arris: k === 11 || k === 12 ? 0.8 : 0
    })),
    {
      c: tone,
      seed,
      kind: kinds.carved,
      out: p => [p[0] - x, p[1] > base + tall ? 2 : 0, p[2] - z],
      moss: p => -0.17 + 0.27 * smooth(base + 0.65, base - 0.1, p[1])
    }
  )
  // The head is turned by hand: a little flat above, never quite level.
  const R = 1.0,
    H = 0.88,
    cy = base + tall + 0.1 + H * 0.8,
    rings = [],
    n = 28,
    px = 0.05 * (q.r() - 0.5),
    pz = 0.05 * (q.r() - 0.5)
  for (let j = 0; j <= 12; j++) {
    const t = mix(2.6, 0.13, j / 12),
      pts = []
    for (let i = 0; i < n; i++) {
      const a = (i / n) * tau,
        e = 1 + 0.035 * (noise(C(a) * 1.4 + seed * 30, C(t) * 1.4, S(a) * 1.4) - 0.5),
        y = C(t)
      pts.push([
        x + px * y + C(a) * S(t) * R * e,
        cy + (y > 0.86 ? 0.86 + (y - 0.86) * 0.6 : y) * H,
        z + pz * y + S(a) * S(t) * R * e
      ])
    }
    rings.push({ pts, rim: j ? 1 : 0, ao: mix(0.55, 1, smooth(0, 4, j)) })
  }
  q.loops(rings, {
    c: tone,
    seed: q.r(),
    kind: kinds.carved,
    cap: [x + px, cy + H * 0.95, z + pz],
    out: p => [p[0] - x, p[1] - cy, p[2] - z],
    moss: p => -0.24 + 0.14 * smooth(cy - 0.2, cy - 0.8, p[1])
  })
}
// The end stone: a shoulder that slides down to a small toe on the paving.
export const spanToe = 3.75
function drum(q, s, e) {
  const z = Z + e * 34.72,
    y = ground,
    mid = -0.72,
    T2 = 0.52,
    tone = choose(q, dressed),
    seed = q.r()
  const top = [
      [0, 4.62],
      [0.6, 4.62],
      [1.15, 4.53],
      [1.65, 4.32],
      [2.08, 3.98],
      [2.42, 3.52],
      [2.66, 2.98],
      [2.82, 2.42],
      [2.93, 1.98],
      [3.07, 1.72],
      [3.28, 1.58],
      [3.52, 1.46],
      [3.69, 1.24],
      [spanToe, 0.94],
      [spanToe, -0.35]
    ],
    shape = [[0, -0.35], ...top].reverse()
  // From the toe back up to the post, then down inside it: one closed line.
  const dense = []
  shape.forEach((p, i) => {
    const o = shape[(i + 1) % shape.length],
      l = Math.hypot(o[0] - p[0], o[1] - p[1]),
      n = Math.max(1, Math.round(l / 0.62))
    for (let k = 0; k < n; k++) dense.push([mix(p[0], o[0], k / n), mix(p[1], o[1], k / n)])
  })
  const shrink = d => swell(dense, area(dense) > 0 ? -d : d),
    cx = 1.45,
    cy = 1.75,
    at = (pts, o, f) => pts.map(([w, h]) => [outer(s, mid + f * o), y + h, z + e * w]),
    blend = (pts, t) => pts.map(p => [mix(p[0], cx, t), mix(p[1], cy, t)])
  for (const f of [-1, 1]) {
    const list = [
      { pts: at(dense, 0, f), rim: 0.7, arris: 0.4 },
      { pts: at(dense, T2 - 0.14, f), rim: 0.6, arris: 0.8 },
      { pts: at(shrink(0.045), T2 - 0.045, f), rim: 0.5, arris: 1 },
      { pts: at(shrink(0.14), T2, f), rim: 0.35, arris: 0.7 },
      { pts: at(shrink(0.36), T2, f), rim: 0.13 },
      { pts: at(shrink(0.42), T2 - 0.05, f), rim: 0, ao: 0.8 },
      { pts: at(shrink(0.5), T2 - 0.01, f), rim: 0.14 },
      { pts: at(blend(shrink(0.5), 0.35), T2 - 0.01, f), rim: 0.5 }
    ]
    q.loops(list, {
      c: tone,
      seed,
      kind: kinds.carved,
      cap: at([[cx, cy]], T2 - 0.01, f)[0],
      ao: p =>
        mix(0.6, 1, smooth(ground - 0.05, ground + 0.7, p[1])) * mix(0.75, 1, smooth(0, 0.5, e * (p[2] - z))),
      moss: p => -0.16 + 0.3 * smooth(ground + 0.8, ground - 0.1, p[1]),
      out: (p, l) =>
        l < 2 ? [s * f * 0.01, p[1] - y - 1.75 + 0.02, e * (e * (p[2] - z) - 1.45)] : [s * f, 0, 0]
    })
  }
}
// Moss pillows in the corners, ferns in open joints, leaves for autumn.
function greens(q) {
  const r = q.r,
    fall = z => (K(z + 0.1) - K(z - 0.1)) / 0.2
  for (const s of [-1, 1]) {
    for (const d of spanPosts) {
      const z = Z + d,
        x = outer(s, -0.72)
      for (let k = 0; k < 6; k++) {
        const e = r() < 0.5 ? -1 : 1,
          side = r() < 0.6,
          u = side ? (r() < 0.72 ? 0.79 : -0.79) * 1.02 : (r() - 0.5) * 1.4,
          v = side ? (r() - 0.5) * 1.5 : e * 0.8,
          a = 0.2 + 0.3 * r(),
          h = 0.035 + 0.05 * r(),
          b = 0.07 + 0.08 * r()
        // Beyond the last post the curb has ended and nothing would carry it.
        if (Math.abs(d + v) < 33.9)
          q.cushion(x + s * u, K(z + v) - 0.015, z + v, a, h, {
            b,
            turn: side ? tau / 4 : 0,
            slope: fall(z + v)
          })
      }
    }
    // Along the foot of the panels and where steps die into the curb.
    for (let k = 0; k < 26; k++) {
      const z = Z + (r() - 0.5) * 66
      q.cushion(outer(s, r() < 0.6 ? -0.2 : -1.24), K(z) - 0.015, z, 0.24 + 0.38 * r(), 0.03 + 0.035 * r(), {
        b: 0.06 + 0.06 * r(),
        turn: tau / 4,
        slope: fall(z)
      })
    }
    for (let k = 0; k < 34; k++) {
      const i = 1 + Math.floor(r() * 15),
        e = r() < 0.5 ? -1 : 1,
        d = 34 - i * going
      q.cushion(
        outer(s, -1.68),
        tread(i) - 0.01,
        Z + e * (d + 0.12 + 0.3 * r()),
        0.13 + 0.18 * r(),
        0.07 + 0.09 * r(),
        { b: 0.1 + 0.08 * r() }
      )
    }
    // The damp line of the pond, thickest on the side away from the sun.
    for (let k = 0; k < 30; k++) {
      const e = r() < 0.5 ? -1 : 1,
        z = Z + e * (24.6 + r() * (e > 0 ? 4.2 : 4.2))
      q.cushion(outer(s, -0.03), water + 0.1 + 0.55 * r() ** 2, z, 0.16 + 0.26 * r(), 0.1 + 0.1 * r(), {
        b: 0.1
      })
    }
    for (const [d, y, size] of [
      [-27.6, 3.4, 1.0],
      [-24.4, 6.1, 0.8],
      [27.4, 4.1, 1.1],
      [29.6, 2.5, 0.95],
      [23.6, 7.4, 0.7],
      [-29.4, 2.3, 0.9]
    ]) {
      const z = Z + d,
        h = Math.min(y, K(z) - 1.7)
      q.fern(outer(s, 0.02), h, z, size * (0.9 + 0.3 * r()), { dir: s > 0 ? 0 : Math.PI, n: 5 })
      q.cushion(outer(s, -0.02), h - 0.03, z, 0.28, 0.12, { b: 0.12, turn: tau / 4 })
      q.tuft(outer(s, 0.0), h, z + 0.35, { n: 5, len: 0.75, dir: s > 0 ? 0 : Math.PI, drop: 0.55 })
    }
    for (let k = 0; k < 11; k++) {
      const i = 1 + Math.floor(r() * 14),
        e = r() < 0.5 ? -1 : 1
      q.tuft(
        outer(s, -1.72),
        spanDeck(Z + e * (34 - i * going + 0.16), outer(s, -1.72)),
        Z + e * (34 - i * going + 0.16),
        { n: 4, len: 0.5 + 0.25 * r(), wide: 0.05, dir: s > 0 ? Math.PI : 0, spread: 0.12 }
      )
    }
    for (const e of [-1, 1])
      for (let k = 0; k < 5; k++)
        q.tuft(outer(s, -0.72 + (r() < 0.5 ? -1 : 1) * 0.62), ground, Z + e * (35 + 4.2 * r()), {
          n: 6,
          len: 0.6 + 0.3 * r(),
          dir: r() * tau,
          spread: 0.2
        })
  }
  // Maple and willow leaves gather in the corners of the stairs.
  for (let k = 0; k < 150; k++) {
    const z = Z + (r() - 0.5) * 67,
      u = r() < 0.45 ? (r() < 0.5 ? 1.75 + 1.6 * r() : 21.25 - 1.6 * r()) : 1.9 + 19.2 * r()
    q.leaf(X0 + u, spanDeck(z, X0 + u) + 0.012, z, 0.17 + 0.12 * r(), { lobes: r() < 0.75 ? 5 : 3 })
  }
}
export function span(parent, u) {
  const group = new T.Group()
  group.name = '石拱桥'
  const send = (q, name, o = {}) => {
    const m = new T.Mesh(q.geometry(), painted(u, o))
    m.name = name
    m.castShadow = o.cast !== false
    m.receiveShadow = true
    group.add(m)
    if (!mobile) return parcel(m)
    // A fallen leaf keeps the place where it lies in its colour.
    return slim(parcel(m), 'info', ...(o.green ? [] : ['tone']))
  }
  const body = new Quarry(1907)
  walls(body)
  arch(body)
  curbs(body)
  const walk = new Quarry(733)
  stairs(walk)
  const base = send(body, '桥身'),
    deck = send(walk, '桥面石阶'),
    rails = []
  for (const s of [-1, 1]) {
    const q = new Quarry(s < 0 ? 57 : 91)
    spanPosts.forEach((d, i) => {
      post(q, s, Z + d)
      if (i) {
        const a = Z + spanPosts[i - 1] + 0.68,
          b = Z + d - 0.68
        panel(q, s, a, b)
        coping(q, s, a, b)
      }
    })
    for (const e of [-1, 1]) drum(q, s, e)
    rails.push({ x: s < 0 ? X0 : X1, mesh: send(q, '桥栏') })
  }
  const g = new Quarry(389)
  greens(g)
  const plants = send(g, '桥上青苔', { green: true, cast: false })
  parent.add(group)
  // pick: what the kitten can stand on. block: everything solid, for camera or
  // click tests that must not pass through the bridge.
  return {
    group,
    base,
    deck,
    plants,
    rails,
    pick: [deck],
    block: [base, deck, ...rails.map(r => r.mesh)],
    height: spanDeck,
    opening: spanOpening,
    box: spanBox
  }
}
