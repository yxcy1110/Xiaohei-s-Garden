// The wooden punt of the picture: both ends cut square, broad at the stern and
// narrow at the lifted bow, a heavy double rail, cross planks at three levels
// and a long oar laid over the rails. Built in its own frame: x to the bow,
// z to starboard, y=0 at the waterline.
import {
  Joiner,
  kinds,
  octagon,
  mix,
  clamp,
  smooth,
  add,
  sub,
  cross,
  unit,
  lerp,
  range,
  spline,
  tau
} from './quay-kit.mjs'
import { top, half, keel, foot, X, hull, level, station } from './hull-profile.mjs'
import { posts, surface } from './quay-motion.mjs'
const S = Math.sin,
  C = Math.cos,
  PI = Math.PI
const ink = {
  rail: 0xe8b984,
  rub: 0xdba96f,
  strake: [0xcd9b63, 0xd2a068, 0xd8a66d],
  inside: 0xc4935c,
  floor: 0xb5854f,
  deck: 0xdba871,
  seat: 0xe3b27b,
  rib: 0xcd9c64,
  oar: 0xe4b47c,
  blade: 0xe9bd88,
  post: 0xc79962,
  crown: 0xe8bf8a,
  peg: 0xb98752,
  end: 0xeac48c,
  rope: 0xdcc290,
  iron: 0x4c3a2c
}
// Clear width inside the planks at a place along the boat.
const inner = (x, y) => {
  const s = station(x, y)
  return hull(s, level(s, y))[2] - 0.13
}
const rise = 0.32 // from the edge of the planking to the top of the rail
const frame = (s0, s1, h0, h1, side, out, n) =>
  range(n, i => {
    const s = mix(s0, s1, i / (n - 1)),
      lo = hull(s, h0, side),
      hi = hull(s, h1, side),
      t = unit(sub(hull(s + 0.01, (h0 + h1) / 2, side), hull(s - 0.01, (h0 + h1) / 2, side))),
      a = unit(sub(hi, lo)),
      b = unit(cross(t, a)).map(v => v * side)
    return {
      p: add(hull(s, (h0 + h1) / 2, side), b, out),
      a,
      b,
      w: Math.hypot(...sub(hi, lo)) + 0.035,
      h: 0.2
    }
  })
const level3 = (s0, s1, side, at, n, w, h) =>
  range(n, i => {
    // A rail keeps level across while it follows the curve of the side.
    const s = mix(s0, s1, i / (n - 1)),
      p = hull(s, 1, side),
      q = sub(hull(s + 0.01, 1, side), hull(s - 0.01, 1, side)),
      t = unit(q),
      a = unit([-t[2] * side, 0, t[0] * side]),
      b = unit(cross(t, a)).map(v => -v * side)
    return { p: add(add(p, a, at[0]), b, at[1]), a, b, w, h }
  })
// How much sky a spot in the open hull can see.
function sheltered(p, n) {
  const s = clamp((p[0] + 12.6) / 25.2),
    t = top(s),
    w = half(s),
    inside = Math.abs(p[2]) < w - 0.06 && p[1] < t + 0.02 && s > 0.004 && s < 0.996
  if (!inside) return p[1] < t - 0.02 && p[1] > t - 0.75 && n[1] < 0.5 ? 0.86 : n[1] < -0.6 ? 0.6 : 1
  const deep = clamp((t - p[1]) / 1.5),
    wall = clamp((w - Math.abs(p[2])) / 1.5)
  let v = 1 - 0.44 * deep - 0.2 * deep * (1 - wall)
  if (n[1] < -0.5) v *= 0.5
  for (const [a, b, y] of [
    [-12.4, -6.5, 0.93],
    [-1.55, 1.05, 1.05],
    [8.2, 12.3, 1.6]
  ])
    if (p[1] < y - 0.02 && p[0] > a - 0.35 && p[0] < b + 0.35)
      v *= mix(0.72, 0.46, clamp(Math.min(p[0] - a, b - p[0]) / 0.6 + 0.5))
  return v
}
export function boatGeometry() {
  const J = new Joiner(41),
    { r } = J
  J.shade = sheltered
  for (const side of [-1, 1]) {
    // Three strakes a side, each of two lengths with staggered butts.
    ;[
      [0, 0.345, 0.02, 0.63],
      [0.35, 0.69, 0.05, 0.33],
      [0.695, 1, 0.085, 0.55]
    ].forEach(([a, b, out, cut], i) => {
      // At a butt the two lengths meet flush; only the pencil line shows it.
      for (const [s0, s1] of [
        [0, cut],
        [cut, 1]
      ])
        J.sweep(ink.strake[i], frame(s0, s1, a, b, side, out, Math.ceil((s1 - s0) * 26) + 2), {
          bevel: 0.055,
          caps: s0 ? 2 : 1,
          f: 0.96 + 0.08 * r()
        })
      for (let k = 0; k < 13; k++) {
        const s = 0.03 + k * 0.078,
          p = hull(s, mix(a, b, 0.5 + (k % 2 ? 0.27 : -0.27)), side, out + 0.1)
        J.stud(ink.iron, p, [0, -0.12, side], 0.062, { high: 0.35 })
      }
      for (const s of [cut - 0.012, cut + 0.012])
        for (const h of [0.25, 0.75])
          J.stud(ink.iron, hull(s, mix(a, b, h), side, out + 0.1), [0, -0.1, side], 0.066, { high: 0.4 })
    })
    // Heavy cap, rubbing strake below it and a slim batten on the inside.
    for (const [s0, s1] of [
      [-0.013, 0.4795],
      [0.4795, 1.012]
    ]) {
      const n = Math.ceil((s1 - s0) * 24) + 2,
        caps = s0 < 0 ? 1 : 2
      J.sweep(ink.rail, level3(s0, s1, side, [0.05, 0.15], n, 1.08, 0.34), {
        bevel: 0.085,
        caps,
        end: ink.end
      })
      J.sweep(ink.rub, level3(s0 < 0 ? -0.004 : s0, s1 > 1 ? 1.004 : s1, side, [0.3, -0.27], n, 0.27, 0.52), {
        bevel: 0.07,
        caps,
        end: ink.end
      })
    }
    J.sweep(ink.inside, level3(0.012, 0.988, side, [-0.2, -0.18], 22, 0.17, 0.34), { bevel: 0.04 })
    for (let k = 0; k < 17; k++) {
      const s = 0.022 + k * 0.0598,
        p = hull(s, 1, side)
      J.stud(ink.peg, [p[0], p[1] + rise, p[2] + side * 0.17], [0, 1, 0], 0.08, {
        high: 0.16,
        kind: kinds.grain,
        seg: 8
      })
    }
    for (let k = 0; k < 12; k++) {
      const s = 0.05 + k * 0.082,
        p = hull(s, 1, side, 0.445)
      J.stud(ink.iron, [p[0], p[1] - 0.27, p[2]], [0, 0, side], 0.07, { high: 0.4 })
    }
    // Grown knees climb from the floor to the rail.
    for (const s of [0.335, 0.545, 0.665, 0.765]) {
      const pts = [0.4, 0.56, 0.74, 0.9].map(h =>
        hull(s, Math.max(h, level(s, 0.34) + (h - 0.4) * 0.9), side, -0.22)
      )
      J.sweep(
        ink.rib,
        pts.map((p, i) => ({
          p,
          a: [1, 0, 0],
          b: unit(cross(unit(sub(pts[Math.min(3, i + 1)], pts[Math.max(0, i - 1)])), [1, 0, 0])),
          w: 0.36,
          h: mix(0.4, 0.26, i / 3)
        })),
        { bevel: 0.055 }
      )
    }
  }
  // Bottom: long planks outside, dark bilge above the water, long boards on it.
  for (let k = 0; k < 5; k++)
    J.sweep(
      0x9c6a38,
      range(18, i => {
        const s = mix(0.004, 0.992, i / 17),
          w = (foot(s) * 2) / 5
        return {
          p: [X(s, 0), keel(s) + 0.02, (k - 2) * w],
          a: [0, 0, -1],
          b: [0, 1, 0],
          w: w - 0.02,
          h: 0.18
        }
      }),
      { bevel: 0.03, ao: 0.8 }
    )
  J.sweep(
    0x4a2f1b,
    range(16, i => {
      const x = mix(-12.1, 10.9, i / 15)
      return {
        p: [x, Math.max(0.235, keel(station(x, 0.2)) + 0.14), 0],
        a: [0, 0, -1],
        b: [0, 1, 0],
        w: 2 * Math.max(0.3, inner(x, 0.3) + 0.06),
        h: 0.05
      }
    }),
    { bevel: 0.01, kind: kinds.bilge }
  )
  for (let k = 0; k < 5; k++)
    for (const [a, b] of [
      [-6.4, 0.2],
      [0.28, 8.45]
    ]) {
      J.sweep(
        ink.floor,
        range(8, i => {
          const x = mix(a + 0.12 * r() * (i === 0), b - 0.12 * r() * (i === 7), i / 7),
            w = (2 * inner(x, 0.42)) / 5
          return {
            p: [x, 0.35 + 0.012 * S(k * 3 + x), (k - 2) * w],
            a: [0, 0, -1],
            b: [0, 1, 0],
            w: w - 0.05,
            h: 0.13
          }
        }),
        { bevel: 0.03, f: 0.92 + 0.16 * r() }
      )
    }
  // Square ends of three planks, with a cap let in between the side rails.
  for (const [s, d] of [
    [0, -1],
    [1, 1]
  ]) {
    const lo = hull(s, 0),
      hi = hull(s, 1),
      a = unit([hi[0] - lo[0], hi[1] - lo[1], 0]),
      b = [a[1] * d, -a[0] * d, 0]
    for (let i = 0; i < 3; i++) {
      const h0 = i / 3,
        h1 = (i + 1) / 3,
        p = hull(s, (h0 + h1) / 2),
        w = p[2] + (i === 2 ? 0.05 : 0.02)
      J.sweep(
        ink.strake[i],
        range(5, j => ({
          p: [p[0] - d * 0.02, p[1], mix(-w, w, j / 4)],
          a,
          b,
          w: Math.hypot(hi[0] - lo[0], hi[1] - lo[1]) / 3 - 0.02,
          h: 0.22
        })),
        { bevel: 0.05, caps: 3, f: 0.98 + 0.08 * r() }
      )
      for (const z of [-0.78, -0.3, 0.3, 0.78])
        J.stud(ink.iron, add([p[0], p[1], z * w], b, 0.12), b, 0.066, { high: 0.4 })
    }
    const w = half(s) - 0.5,
      c = hull(s, 1)
    J.sweep(
      ink.rail,
      range(5, j => ({
        p: [c[0] - d * 0.22, c[1] + 0.13, mix(-w, w, j / 4)],
        a: [-1, 0, 0],
        b: [0, 1, 0],
        w: 1.16,
        h: 0.34
      })),
      { bevel: 0.085, end: ink.end }
    )
    J.sweep(
      ink.rub,
      range(3, j => ({
        p: [c[0] + d * 0.2, c[1] - 0.26, mix(-w - 0.95, w + 0.95, j / 2)],
        a: [-1, 0, 0],
        b: [0, 1, 0],
        w: 0.24,
        h: 0.5
      })),
      { bevel: 0.06 }
    )
    for (const z of [-0.72, 0, 0.72])
      J.stud(ink.peg, [c[0] - d * 0.22, c[1] + 0.3, z * w], [0, 1, 0], 0.08, {
        high: 0.16,
        kind: kinds.grain,
        seg: 8
      })
  }
  const across = (c, x, y, w, h, o = {}) => {
    const z = inner(x, y) - 0.02 + (r() - 0.5) * 0.03
    return J.sweep(
      c,
      range(4, j => ({
        p: [x + (r() - 0.5) * 0.02, y, mix(-z, z, j / 3)],
        a: [-1, 0, 0],
        b: [0, 1, 0],
        w,
        h
      })),
      { bevel: 0.06, end: ink.end, f: 0.95 + 0.12 * r(), ...o }
    )
  }
  // Low stern platform, the seat amidships, the raised bow deck.
  for (let k = 0; k < 5; k++) {
    const x = -11.72 + k * 1.16
    across(ink.deck, x, 1.0 + 0.012 * S(k * 4), 1.12, 0.17)
    for (const z of [-0.8, 0.8])
      J.stud(ink.iron, [x + 0.2 * S(k * 7), 1.09, z * inner(x, 1)], [0, 1, 0], 0.06)
  }
  across(ink.inside, -6.52, 0.6, 0.17, 0.6, { bevel: 0.045 })
  for (const x of [-0.78, 0.4]) {
    across(ink.seat, x, 1.13, 1.13, 0.22)
    for (const z of [-0.84, 0.84])
      for (const e of [-0.3, 0.3]) J.stud(ink.iron, [x + e, 1.245, z * inner(x, 1.1)], [0, 1, 0], 0.062)
  }
  for (const x of [-1.16, 0.78]) across(ink.inside, x, 0.72, 0.15, 0.58, { bevel: 0.04 })
  for (let k = 0; k < 3; k++) {
    const x = 8.98 + k * 1.13
    across(ink.deck, x, 1.76 + k * 0.035, 1.09, 0.18)
    for (const z of [-0.78, 0.78])
      J.stud(ink.iron, [x, 1.855 + k * 0.035, z * inner(x, 1.8)], [0, 1, 0], 0.06)
  }
  for (const y of [0.72, 1.27]) across(ink.inside, 8.55, y, 0.17, 0.53, { bevel: 0.045 })
  // Mooring bitt through the bow deck, and two horned cleats on the far rail.
  // Each line leaves over the outer edge of the rail, where it is held.
  {
    const [x, z] = [10.35, -0.5],
      h = 3.5
    J.sweep(
      ink.post,
      [
        [0.9, 1],
        [2.98, 1],
        [3.24, 0.97],
        [h, 0.66]
      ].map(([y, k]) => ({ p: [x, y, z], a: [1, 0, 0], b: [0, 0, -1], w: 0.52 * k, h: 0.52 * k })),
      { poly: octagon, bevel: 0.03, end: ink.crown }
    )
    J.beam(ink.rail, [x - 0.52, 3.06, z], [x + 0.52, 3.06, z], 0.17, 0.17, [0, 1, 0], {
      bevel: 0.03,
      end: ink.end
    })
    J.coil(ink.rope, x, 2.2, z, 0.345, 0.082, 3.6, { start: 1.2 })
    const [a, b, c] = cleats[0]
    J.tube(
      ink.rope,
      spline(
        [
          [x - 0.1, 2.72, z - 0.35],
          [mix(x, a, 0.35), mix(2.7, b, 0.5) - 0.1, mix(z, c, 0.42)],
          [mix(x, a, 0.75), b + 0.02, mix(z, c, 0.8)],
          [a + 0.44, b + 0.05, c + 0.12]
        ],
        6
      ),
      0.082,
      { seg: 7, kind: kinds.rope }
    )
  }
  cleats.forEach(([x, y, z], i) => {
    J.beam(ink.rub, [x - 0.34, y - 0.03, z], [x + 0.34, y - 0.03, z], 0.26, 0.15, [0, 1, 0], { bevel: 0.03 })
    J.sweep(
      ink.post,
      [
        [-0.74, 0.15, 0.1],
        [-0.42, 0.11, 0.17],
        [0, 0.08, 0.22],
        [0.42, 0.11, 0.17],
        [0.74, 0.15, 0.1]
      ].map(([a, b, w]) => ({ p: [x + a, y + b, z], a: [0, 0, 1], b: [0, 1, 0], w, h: w })),
      { bevel: 0.035, end: ink.end }
    )
    for (const k of [-1, 1])
      J.tube(
        ink.rope,
        spline(
          [
            [x - 0.46, y + 0.03, z - k * 0.17],
            [x - 0.1, y + 0.22, z - k * 0.03],
            [x + 0.12, y + 0.235 + 0.05 * k, z + k * 0.04],
            [x + 0.46, y + 0.03, z + k * 0.17]
          ],
          5
        ),
        0.07,
        { seg: 6, kind: kinds.rope }
      )
    const e = lineEnds(i).to
    J.tube(
      ink.rope,
      spline(
        [
          [x - 0.4, y + 0.02, z + 0.1],
          [x - 0.22, y + 0.17, z - 0.05],
          [mix(x, e[0], 0.7), e[1] + 0.045, mix(z, e[2], 0.62)],
          e
        ],
        6
      ),
      0.105 - 0.012 * i,
      { seg: 7, kind: kinds.rope }
    )
  })
  // The long oar lies over both rails; its lashing sits on the near one.
  {
    const a = [0.62, 1.76 + rise + 0.42, 3.46],
      b = [1.95, 1.76 + rise + 0.1, -7.9],
      d = unit(sub(b, a)),
      at = t => lerp(a, b, t)
    J.tube(
      ink.oar,
      range(18, i => at((i / 17) * 0.7)),
      t => (t < 0.1 ? mix(0.17, 0.19, t / 0.1) : mix(0.25, 0.195, (t - 0.1) / 0.9)),
      { seg: 10 }
    )
    J.tube(ink.end, [at(-0.024), at(0.006)], 0.215, { seg: 10 })
    const flat = unit(cross(d, [0, 1, 0])),
      up = cross(flat, d),
      wide = [
        [0.63, 0.31, 0.28],
        [0.69, 0.44, 0.25],
        [0.75, 0.8, 0.21],
        [0.82, 1.08, 0.17],
        [0.9, 1.2, 0.14],
        [0.96, 1.14, 0.12],
        [0.985, 0.96, 0.11],
        [1, 0.6, 0.1]
      ]
    J.sweep(
      ink.blade,
      wide.map(([t, w, h]) => ({ p: at(t), a: flat, b: up, w, h })),
      { bevel: 0.035, end: ink.end, slack: 0 }
    )
    J.beam(ink.oar, at(0.68), at(0.93), 0.13, 0.21, up, { bevel: 0.03 })
    // Block, two thole pins and three turns of cord that hold the loom down.
    const q = at((3.46 - 3.02) / (3.46 + 7.9)),
      e = [q[0], top(station(q[0], 1.8)) + rise, 3.02]
    J.beam(
      ink.rub,
      [e[0] - 0.74, e[1] + 0.05, e[2]],
      [e[0] + 0.74, e[1] + 0.05, e[2]],
      0.52,
      0.13,
      [0, 1, 0],
      { bevel: 0.035, end: ink.end }
    )
    for (const k of [-1, 1])
      J.tube(
        ink.post,
        [
          [e[0] + k * 0.42, e[1] - 0.05, e[2]],
          [e[0] + k * 0.41, e[1] + 0.84, e[2]]
        ],
        t => mix(0.1, 0.085, t),
        { seg: 8 }
      )
    J.tube(
      ink.rope,
      range(49, i => {
        const u = (i / 16) * tau,
          g = add(q, d, (i / 48 - 0.5) * 0.36 - 0.16)
        return add(add(g, flat, 0.24 * C(u)), up, 0.24 * S(u))
      }),
      0.055,
      { seg: 6, kind: kinds.rope }
    )
  }
  // A short paddle rests on the seat with its blade on the floor.
  {
    const a = [-0.55, 1.42, -1.25],
      b = [6.1, 0.56, 0.95],
      d = unit(sub(b, a)),
      at = t => lerp(a, b, t),
      flat = unit(cross(d, [0, 1, 0])),
      up = cross(flat, d)
    J.tube(
      ink.oar,
      range(8, i => at((i / 7) * 0.66)),
      0.105,
      { seg: 8 }
    )
    J.beam(ink.oar, add(a, flat, -0.32), add(a, flat, 0.32), 0.17, 0.17, up, { bevel: 0.05, end: ink.end })
    J.sweep(
      ink.blade,
      [
        [0.58, 0.2, 0.17],
        [0.66, 0.44, 0.15],
        [0.74, 0.8, 0.12],
        [0.86, 0.92, 0.1],
        [0.95, 0.86, 0.09],
        [0.985, 0.66, 0.08],
        [1, 0.36, 0.07]
      ].map(([t, w, h]) => ({ p: at(t), a: flat, b: up, w, h })),
      { bevel: 0.03, end: ink.end, slack: 0 }
    )
  }
  // Spare line coiled down on the stern platform.
  {
    const o = [-9.35, 1.1, 0.72],
      pts = range(82, i => {
        const t = i / 81,
          a = t * 4.3 * tau,
          q = mix(1.12, 0.32, t)
        return [o[0] + C(a) * q, o[1] + 0.075 + 0.1 * smooth(0.86, 1, t), o[2] + S(a) * q * 0.94]
      })
    J.tube(
      ink.rope,
      [
        ...spline([[-7.55, 1.17, -1.55], [-8.05, 1.17, -1.2], [-7.75, 1.18, -0.35], pts[0]], 6).slice(0, -1),
        ...pts
      ],
      0.088,
      { seg: 7, kind: kinds.rope }
    )
  }
  return J.geometry()
}
// Fast points of the two lines, in the frame of the boat.
const cleats = [0.86, 0.655].map(s => [X(s, 1), top(s) + rise + 0.08, -half(s) - 0.05])
// Line 0: low post to the bow. Line 1: tall post to the middle.
export const lineEnds = i => {
  const q = posts[i ? 0 : 1],
    [x, y, z] = cleats[i]
  return { from: [q.x, q.ring + 0.02, q.z], r: q.r + 0.12, to: [x + (i ? 0.42 : 0.12), y + 0.03, z - 0.6] }
}
export function postGeometry() {
  const J = new Joiner(77)
  posts.forEach((q, i) => {
    const x = q.x,
      z = q.z,
      up = y => y - surface,
      w = q.r * 2,
      lean = [0.022 * (i ? -1 : 1), 1, 0.016],
      at = y => [x + lean[0] * y, y, z + lean[2] * y]
    const turn = 0.22 + i * 0.5,
      a = [C(turn), 0, S(turn)],
      b = [S(turn), 0, -C(turn)],
      head = up(q.top)
    const cut = (y, k, o = {}) => ({ p: at(y), a, b, w: w * k, h: w * k, ...o })
    // A slight waist under the rope, a bright faceted head as in the picture.
    J.shade = p => (p[1] < 0.2 ? 0.8 : p[1] > up(q.ring) - 0.75 && p[1] < up(q.ring) - 0.35 ? 0.74 : 1)
    J.sweep(
      ink.post,
      [
        cut(-3.1, 1.08),
        cut(-0.4, 1.06),
        cut(0.9, 1.04),
        cut(up(q.ring) - 0.55, 1),
        cut(up(q.ring) - 0.42, 0.93),
        cut(up(q.ring) + 0.4, 0.93)
      ],
      { poly: octagon, bevel: 0.05, caps: 1 }
    )
    J.shade = null
    J.sweep(
      ink.crown,
      [cut(up(q.ring) + 0.38, 1.0), cut(head - 0.52, 1.06), cut(head - 0.16, 0.92), cut(head, 0.66)],
      { poly: octagon, bevel: 0.055, caps: 2, end: ink.end }
    )
    J.coil(
      ink.rope,
      at(up(q.ring))[0],
      up(q.ring) - 0.4,
      at(up(q.ring))[2],
      q.r * 1.03,
      0.135 - 0.02 * i,
      3.15,
      { start: 2.4 + i, pitch: 1.92, seg: 8 }
    )
    // The loose end hangs from the last turn.
    const s = 1.15 + i * 0.8,
      h = up(q.ring),
      e = [x + C(s) * (q.r + 0.17), h - 0.3, z + S(s) * (q.r + 0.17)]
    J.tube(
      ink.rope,
      spline(
        [
          [x + C(s - 0.5) * (q.r + 0.1), h + 0.05, z + S(s - 0.5) * (q.r + 0.1)],
          e,
          [e[0] + 0.05, h - 1.05, e[2] + 0.03],
          [e[0] + 0.0, h - 1.62 + 0.3 * i, e[2] + 0.07]
        ],
        5
      ),
      0.095 - 0.01 * i,
      { seg: 7, kind: kinds.rope }
    )
    J.coil(ink.rope, e[0] + 0.01, h - 1.42 + 0.3 * i, e[2] + 0.05, 0.115, 0.036, 2.4, { seg: 5 })
    // Iron band and wedge near the foot keep the old timber from splitting.
    if (!i)
      for (let k = 0; k < 8; k++) {
        const g = turn + (k * PI) / 4,
          R = q.r * 1.05
        J.stud(ink.iron, [at(1.35)[0] + C(g) * R, 1.35, at(1.35)[2] + S(g) * R], [C(g), 0, S(g)], 0.075, {
          high: 0.5
        })
      }
  })
  return J.geometry()
}
// Two mooring lines; the shader hangs them between their ends.
export function lineGeometry() {
  const J = new Joiner(5),
    n = 40
  for (let line = 0; line < 2; line++)
    J.tube(
      ink.rope,
      range(n + 1, i => [0, 0, i / n]),
      0.105 - 0.012 * line,
      { seg: 7, kind: kinds.rope, caps: 0 }
    )
  const g = J.geometry(),
    p = g.attributes.position,
    s = g.attributes.info,
    k = new Float32Array(p.count)
  // The lay of the strands follows the true length of each line.
  for (let i = 0; i < p.count; i++) {
    k[i] = i < p.count / 2 ? 0 : 1
    s.setX(i, p.getZ(i) * (k[i] ? 10.1 : 6.9))
  }
  g.setAttribute('line', new p.constructor(k, 1))
  return g
}
