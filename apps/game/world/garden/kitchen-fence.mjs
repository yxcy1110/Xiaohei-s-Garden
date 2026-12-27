// Bamboo work of the kitchen garden: round pegs, twisted rails, thin
// pickets, rope ties, the open gateway and the crossed bean frame.
import { G, plot, add, mul, norm, mix, clamp, dice, M } from './kitchen-kit.mjs'
const S = Math.sin,
  C = Math.cos,
  PI = Math.PI
// The fence line, inset so that its outer face lies on the agreed curve.
// Length runs from the south gate post, clockwise round the plot.
const inset = 0.47,
  gate = [-55.5 - 0.42, -47.67 + 0.42]
export function line(gap = inset) {
  const a0 = Math.atan2(gate[1] - plot.z, plot.a),
    a1 = Math.atan2(gate[0] - plot.z, plot.a) + 2 * PI,
    N = 2400,
    pts = [],
    len = [0]
  for (let i = 0; i <= N; i++) {
    const a = mix(a0, a1, i / N),
      c = C(a),
      s = S(a),
      r = (Math.abs(c / plot.a) ** plot.n + Math.abs(s / plot.b) ** plot.n) ** (-1 / plot.n)
    const x = r * c,
      z = r * s,
      gx = (Math.sign(x) * Math.abs(x / plot.a) ** (plot.n - 1)) / plot.a,
      gz = (Math.sign(z) * Math.abs(z / plot.b) ** (plot.n - 1)) / plot.b,
      l = Math.hypot(gx, gz)
    pts.push([plot.x + x - (gap * gx) / l, plot.z + z - (gap * gz) / l, gx / l, gz / l])
    if (i) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  }
  const length = len[N]
  return {
    length,
    at(s) {
      s = clamp(s, 0, length)
      let a = 0,
        b = N
      while (b - a > 1) {
        const m = (a + b) >> 1
        len[m] <= s ? (a = m) : (b = m)
      }
      const t = (s - len[a]) / (len[b] - len[a] || 1),
        p = pts[a],
        q = pts[b],
        nx = mix(p[2], q[2], t),
        nz = mix(p[3], q[3], t),
        l = Math.hypot(nx, nz)
      return { x: mix(p[0], q[0], t), z: mix(p[1], q[1], t), nx: nx / l, nz: nz / l }
    }
  }
}
export function fence(solid, ground) {
  const r = dice(8117),
    path = line(),
    n = Math.round(path.length / 3.02),
    posts = [],
    discs = []
  const place = (s, out, h) => {
    const q = path.at(s)
    return [q.x + q.nx * out, h + G, q.z + q.nz * out]
  }
  for (let i = 0; i <= n; i++) {
    const jamb = i === 0 || i === n,
      s = (path.length * i) / n + (jamb ? 0 : r(-0.24, 0.24)),
      q = path.at(s),
      h = jamb ? 5.75 : r(4.15, 4.95),
      k = jamb ? 0.47 : r(0.37, 0.43)
    const lean = jamb ? 0 : r(-0.17, 0.17),
      tilt = jamb ? 0 : r(-0.14, 0.14),
      x = q.x,
      z = q.z,
      y = Math.min(G, ground(x, z)) - 0.35
    const top = [x + lean * -q.nz + tilt * q.nx, G + h, z + lean * q.nx + tilt * q.nz]
    solid.rod([x, y, z], top, k * 1.06, k * 0.95, {
      segs: 10,
      nodes: 1.75,
      first: r(0.9, 1.6),
      kind: M.peg,
      tone: r(0.44, 0.57),
      seed: r(),
      dirt: 1.5
    })
    posts.push({ s, k, q, h })
  }
  // Rails pass in front of one peg and behind the next; a second strand
  // takes the other side, so the pair looks twisted from every direction.
  const weave = s => {
    let i = 0
    while (i < n - 1 && posts[i + 1].s < s) i++
    return C(PI * (i + clamp((s - posts[i].s) / (posts[i + 1].s - posts[i].s), 0, 1)))
  }
  const rails = [
    { h: 3.02, k: 0.185, side: 1, w: 0.55 },
    { h: 3.34, k: 0.165, side: -1, w: 0.55 },
    { h: 3.2, k: 0.115, side: 1, w: 0.4 },
    { h: 1.32, k: 0.125, side: -1, w: 0.5 }
  ]
  for (const [no, e] of rails.entries()) {
    let s = -0.55
    while (s < path.length + 0.3) {
      const long = Math.min(r(9.5, 15.5), path.length + 0.65 - s),
        steps = Math.ceil(long / 0.66),
        phase = r(6),
        sag = r(-0.07, 0.07),
        out = no === 2 ? 0.12 : 0,
        pts = []
      for (let i = 0; i <= steps; i++) {
        const l = s + (long * i) / steps,
          u = i / steps,
          q = path.at(l),
          over = l < 0 ? l : l > path.length ? l - path.length : 0
        const o =
          e.side * e.w * weave(l) + out * S(phase + l * 0.6) + (u < 0.08 || u > 0.92 ? 0.13 * e.side : 0)
        const h = e.h + 0.085 * S(l * 0.8 + phase) + sag * S(PI * u) + (u - 0.5) * 0.1
        pts.push([q.x + q.nx * o - q.nz * over, G + h, q.z + q.nz * o + q.nx * over])
      }
      solid.cane(pts, e.k * r(0.92, 1.08), e.k * r(0.84, 1), {
        segs: no > 1 ? 6 : 7,
        nodes: no === 2 ? 2.9 : 2.1,
        first: r(0.4, 1.7),
        tone: r(0.44, 0.6),
        seed: r()
      })
      s += long - r(0.7, 1.5)
      if (path.length - s < 2.2) break
    }
  }
  // Thin pickets between the pegs stop at the rails; a few are split.
  for (let i = 0; i < n; i++) {
    const a = posts[i].s,
      b = posts[i + 1].s,
      crossed = i % 6 === 3
    if (crossed)
      for (const [p, q, o] of [
        [0.07, 0.95, 0.2],
        [0.94, 0.05, -0.2]
      ])
        solid.rod(place(mix(a, b, p), o, 0.1), place(mix(a, b, q), o, 3.95), 0.125, 0.1, {
          segs: 6,
          nodes: 1.5,
          first: r(0.5, 1.2),
          tone: r(0.46, 0.6),
          seed: r(),
          dirt: 1
        })
    else
      for (const u of r() < 0.32 ? [0.5] : [0.34, 0.67]) {
        const h = r() < 0.22 ? r(1.9, 2.6) : r(3.05, 3.8),
          s = mix(a, b, u + r(-0.06, 0.06)),
          k = r(0.13, 0.185)
        solid.rod(place(s, r(-0.1, 0.1), -0.3), place(s + r(-0.12, 0.12), r(-0.1, 0.1), h), k, k * 0.86, {
          segs: 6,
          nodes: 1.6,
          first: r(0.6, 1.4),
          kind: r() < 0.4 ? M.peg : M.bamboo,
          tone: r(0.38, 0.54),
          seed: r(),
          dirt: 1.6
        })
      }
  }
  // Two slanted turns and a level one tie the rails to every peg.
  posts.forEach(({ k, q }, i) => {
    const c = [q.x, G + 3.17, q.z],
      t = [-q.nz, 0, q.nx],
      o = [q.nx, 0, q.nz],
      seed = r(),
      tone = r(0.42, 0.58),
      wide = k + 0.13,
      deep = k + 0.4
    for (const [a, b, d] of [
      [0.8, 0.56, 0],
      [-0.8, 0.56, 0.03],
      [0.62, 0.72, -0.05]
    ]) {
      const x = add(mul(t, wide * Math.abs(C(a)) * 1.05), [0, 1, 0], S(a) * b * 0.52),
        z = mul(o, deep)
      solid.loop(add(c, [0, 1, 0], d), x, z, 0.07, seed, tone, 12)
    }
    const f = add(add(c, o, deep * (i % 2 ? 1 : -1) * 0.98), [0, 1, 0], -0.02)
    solid.lump(add(f, [0, 1, 0], -0.08), 0.13, 1.1, M.rope, tone + 0.08, seed, r)
    for (const e of [-1, 1])
      solid.cord(
        [
          f,
          add(add(f, t, e * 0.13), o, i % 2 ? 0.08 : -0.08),
          add(add(f, t, e * 0.17), [0, 1, 0], -r(0.24, 0.42))
        ],
        0.036,
        seed,
        tone + 0.05,
        3
      )
    if (i === 0 || i === n)
      for (const y of [5.05, 5.22])
        solid.loop([q.x, G + y, q.z], mul(t, k + 0.075), mul(o, k + 0.075), 0.075, seed, 0.55, 14)
  })
  // Discs every two units; a pass between two of them is never possible.
  const m = Math.ceil(path.length / 2)
  for (let i = 0; i <= m; i++) {
    const q = path.at((path.length * i) / m)
    discs.push([+q.x.toFixed(3), +q.z.toFixed(3), i === 0 || i === m ? 0.47 : 0.4])
  }
  return { solid: discs, path, posts }
}
export const frame = { z: -59.9, top: 13.7, half: 5.15, at: [-58.7, -50.9, -43.7] }
export function trellis(solid, rise) {
  const r = dice(4071),
    discs = [],
    { z: Z, top, half } = frame,
    canes = []
  const foot = (x, z) => [x, G + rise(x, z) - 0.45, z]
  // Crossed poles, each pair a little different, with their tips spread.
  frame.at.forEach(x => {
    for (const e of [1, -1]) {
      const a = foot(x + e * 0.36 + r(-0.15, 0.15), Z + e * half),
        c = [x + e * 0.3, G + top, Z],
        d = norm(add(c, a, -1)),
        b = add(c, d, r(2.2, 2.9))
      solid.rod(a, b, 0.46, 0.38, {
        segs: 11,
        nodes: 2.5,
        first: r(1.2, 2.1),
        tone: r(0.52, 0.6),
        seed: r(),
        dirt: 1.4,
        steps: 2,
        bow: [0, 0, e * r(-0.12, 0.12)]
      })
      canes.push({ a, b: c, r: 0.46, big: true, e })
      // Discs climb with the pole until a kitten fits beneath it.
      for (const h of [0.4, 1.7, 3])
        discs.push([+(a[0] + d[0] * h).toFixed(3), +(a[2] + d[2] * h).toFixed(3), 0.46])
    }
  })
  const Y = G + top + 0.74,
    x0 = frame.at[0] - 3.0,
    x1 = frame.at[2] + 2.9
  solid.rod([x0, Y - 0.16, Z + 0.05], [x1, Y + 0.12, Z - 0.05], 0.43, 0.37, {
    segs: 11,
    nodes: 2.3,
    first: 1.1,
    tone: 0.57,
    seed: 0.37,
    steps: 3,
    bow: [0, -0.16, 0]
  })
  solid.rod([x0 + 0.7, Y - 0.6, Z - 0.62], [x1 - 1.4, Y - 0.4, Z - 0.62], 0.17, 0.14, {
    segs: 7,
    nodes: 2.2,
    first: 0.7,
    tone: 0.47,
    seed: 0.71
  })
  for (const [i, x] of frame.at.entries()) {
    const c = [x, Y - 0.3, Z],
      seed = r(),
      tone = r(0.48, 0.6)
    for (const [ax, ay, d] of [
      [0.68, 0.56, 0.04],
      [0.64, 0.62, 0.16],
      [-0.68, 0.56, 0.06],
      [-0.64, 0.62, 0.18],
      [0.8, 0.05, -0.36],
      [0.8, 0.05, -0.2]
    ])
      solid.loop(add(c, [0, 1, 0], d * 0.8), [ax, ay, 0], [0, 0.04, 0.7], 0.1, seed, tone, 20)
    const f = add(c, [-0.2, -0.1, 0.78])
    solid.lump(add(f, [0, -0.1, 0]), 0.22, 1.1, M.rope, tone + 0.1, seed, r)
    for (const e of [-1, 1])
      solid.cord(
        [f, add(f, [e * 0.2, -0.2, 0.12]), add(f, [e * 0.26 - 0.05, -0.75 - ((0.2 * i) % 0.5), 0.05])],
        0.055,
        seed,
        tone,
        4
      )
  }
  // Slender climbing canes lean on the ridge, set back behind the foliage;
  // only their feet and their tied tips show, as in the painting.
  for (const e of [1, -1])
    for (const [i, x] of [-56.1, -53.6, -48.4, -45.9].entries()) {
      const a = foot(x + r(-0.3, 0.3), Z + e * (half - 1.5 + r(-0.25, 0.25))),
        over = i % 3 === 1 ? 1.9 : 0.35,
        c = [x + r(-0.35, 0.35), Y + 0.1, Z + e * 0.42],
        b = add(c, norm(add(c, a, -1)), over)
      solid.rod(a, b, 0.165, 0.125, {
        segs: 7,
        nodes: 2.2,
        first: r(0.8, 1.7),
        tone: r(0.5, 0.62),
        seed: r(),
        dirt: 1,
        steps: 2,
        bow: [r(-0.2, 0.2), 0, e * r(0, 0.18)]
      })
      canes.push({ a, b: c, r: 0.165, e })
      const seed = r()
      for (const y of [-0.06, 0.09])
        solid.loop([c[0], Y + y, Z], [0.24, 0.1, 0], [0, 0, 0.62], 0.055, seed, 0.6, 12)
    }
  // Level laths hold the canes apart at two heights on either slope.
  for (const e of [1, -1])
    for (const q of [0.34, 0.66]) {
      const z = Z + e * (half * (1 - q) * 0.72 - 0.3),
        y = G + top * q
      solid.rod(
        [x0 + 1.1 + r(1), y + r(-0.15, 0.15), z],
        [x1 - 1 - r(1), y + r(-0.15, 0.15), z],
        0.135,
        0.11,
        { segs: 6, nodes: 2.4, first: r(0.7, 1.9), tone: 0.5, seed: r() }
      )
    }
  // The leafy core is closed; the skirt of leaves around it is not.
  for (let x = frame.at[0] + 0.2; x < frame.at[2] + 0.3; x += 1.65) discs.push([+x.toFixed(3), Z, 2.2])
  return { solid: discs, canes, ridge: Y }
}
