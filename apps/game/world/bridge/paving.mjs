// Flagstones, stepping stones and well share the bridge stone shader. The yard
// itself is laid in terrace.mjs; well ring and boulders have actual depth.
import * as T from '#three/three.module.js'
import { earth, stones } from '#game/world/terrain/land.mjs'
import { trail, courtY } from '#game/world/terrain/valley.mjs'
import { Quarry, kinds, tau } from './span-kit.mjs'
import { painted } from './span-shader.mjs'
import { terrace, choose, stepsWarm, bedrock } from './terrace.mjs'
import { Batch, v } from '#game/world/landscape/sculpt.mjs'
import { mobile } from '#game/mobile.mjs'
import { parcel } from '#game/world/landscape/parcels.mjs'
import { slim } from '#game/world/landscape/slim.mjs'
const S = Math.sin,
  C = Math.cos
function walk(q) {
  const r = q.r
  for (const [x, z, w, d] of trail) {
    const a = r() * 0.7 - 0.35,
      poly = [],
      n = 7 + Math.floor(r() * 3)
    for (let i = 0; i < n; i++) {
      const t = a + (tau * (i + 0.19 * r())) / n,
        x0 = C(t),
        z0 = S(t)
      const dx = Math.sign(x0) * Math.abs(x0) ** 0.691 * w * (0.857 + 0.178 * r())
      const dz = Math.sign(z0) * Math.abs(z0) ** 0.688 * d * (0.877 + 0.133 * r())
      poly.push([x + dx * C(a) - dz * S(a), z + dz * C(a) + dx * S(a)])
    }
    q.tile({
      poly,
      place: (u, v, h) => [u, earth(u, v) + 0.106 + h, v],
      b: 0.122,
      corner: 0.67,
      gap: 0.092,
      kind: kinds.tread,
      step: 1.26,
      c: choose(r, stepsWarm),
      wob: 0.121,
      rough: 0.074,
      moss: -0.07 + r() * 0.18,
      depth: 0.49
    })
  }
  // Match the exposed limestone by the rim. The contact disk remains
  // inside the worn top. Broken shoulders follow a lower stratum and
  // the little moss cushions always stay below the paw plane.
  for (const [x, z, w, y] of stones) {
    const a = r() * tau,
      poly = [],
      n = 13
    for (let i = 0; i < n; i++) {
      const t = a + (tau * (i + 0.19 * r())) / n,
        d = w * (1.077 + 0.094 * r() + 0.046 * C(4 * t))
      poly.push([x + d * C(t), z + d * S(t)])
    }
    const h = earth(x, z),
      rise = y - h
    const split = 0.42 * rise + 0.297
    const edge = poly.map(([u, v]) => [x + (u - x) * (1.004 + r() * 0.106), z + (v - z) * (1 + 0.127 * r())])
    q.tile({
      poly: edge,
      place: (a, b, t) => [a, y + t - split - 0.037, b],
      b: 0.132,
      corner: 0.55,
      gap: 0.026,
      step: 0.63,
      kind: kinds.wall,
      c: choose(r, bedrock),
      wob: 0.091,
      rough: 0.057,
      moss: 0.27 + r() * 0.19,
      depth: rise + 1.18,
      ao: 0.751
    })
    q.tile({
      poly,
      place: (a, b, t) => [a, y + t, b],
      b: 0.179,
      corner: 0.517,
      gap: 0.041,
      step: 0.7,
      kind: kinds.tread,
      c: choose(r, stepsWarm),
      wob: 0.083,
      rough: 0.024,
      moss: 0.033 + r() * 0.079,
      depth: split
    })
    for (let i = 0; i < 6; i++) {
      const [u, v] = poly[Math.floor(r() * n)]
      q.cushion(u, y - split, v, 0.135 + r() * 0.318, 0.144 + r() * 0.117, { ao: 0.81, turn: r() * tau })
    }
  }
}
function well(q, b) {
  const x = -6,
    z = -48,
    y = courtY,
    r = q.r
  const solid = [[x, z, 6.35]]
  for (let j = 0; j < 3; j++) {
    const n = [11, 12, 13][j],
      radius = j === 2 ? 6.46 : 6.22,
      d = tau / n,
      offset = j * 0.772
    for (let i = 0; i < n; i++) {
      const poly = [],
        a = i * d + offset
      for (let k = 0; k < 3; k++)
        poly.push([x + radius * C(a + (d * k) / 2), z + radius * S(a + (d * k) / 2)])
      for (let k = 2; k >= 0; k--) poly.push([x + 4.14 * C(a + (d * k) / 2), z + 4.14 * S(a + (d * k) / 2)])
      q.tile({
        poly,
        place: (x, z, h) => [x, h + y + 1.348 * (j + 1), z],
        b: 0.109,
        corner: 0.123,
        gap: 0.084,
        wob: 0.047,
        c: choose(r, j === 2 ? stepsWarm : bedrock),
        step: 1.25,
        depth: 1.416,
        kind: kinds.wall,
        ao: 0.88 + 0.06 * j,
        moss: 0.2 - 0.136 * j
      })
    }
  }
  b.cyl(0x26332d, x, y + 1.26, z, 4.3, 4.28, 2.31, null, 48)
  b.cyl(0x1c2e2d, x, y + 2.415, z, 4.24, 4.24, 0.029, null, 48)
  for (let s of [-1, 1]) {
    const p = z + 5.22 * s
    b.box(0x7d4824, x, y + 6.21, p, 1.03, 4.83, 0.91, null, 0.13)
    b.box(0x392314, x, y + 7.859, p, 1.24, 0.368, 1.02, null, 0.084)
    b.box(0x493422, x, y + 4.21, p, 1.28, 0.38, 1.02, null, 0.081)
    for (let i = 0; i < 5; i++) b.cyl(0xae8758, x, y + 4.59 + 0.141 * i, p, 0.686, 0.696, 0.106, null, 14)
  }
  b.limb(0x9a5e2a, v(x, y + 8.29, z - 6.4), v(x, y + 8.29, z + 6.74), 0.556, 0.519, 16)
  b.limb(0xcf8c41, v(x, y + 8.29, z - 3.51), v(x, y + 8.29, z + 3.62), 0.822, 0.841, 16)
  for (let i = 0; i < 18; i++)
    b.hoop(i % 2 ? 0x9d6b3f : 0xb88850, x, y + 8.29, z - 1.36 + i * 0.16, 0.88, 0.1)
  for (const s of [-1, 1]) b.hoop(0x462b17, x, y + 8.29, z + 3.53 * s, 0.864, 0.129)
  b.limb(0x643712, v(x, y + 8.29, z + 6.62), v(x - 1.65, y + 6.88, z + 6.62), 0.28, 0.28, 9)
  b.limb(0xb67936, v(x - 1.65, y + 6.88, z + 6.62), v(x - 1.65, y + 6.88, z + 8.71), 0.26, 0.25, 12)
  b.limb(0xcea96d, v(x - 0.933, y + 8.31, z), v(x - 0.91, y + 2.44, z), 0.077, 0.066, 7)
  function bucket(u, t, h, k) {
    b.cyl(0x422a1a, u, h + 1.06 * k, t, 1.16 * k, 1.416 * k, k * 2.11, null, 18)
    for (let i = 0; i < 17; i++) {
      const a = (tau * i) / 17
      b.box(
        i % 2 ? 0x935724 : 0xa3652e,
        u + k * 1.319 * S(a),
        h + k * 1.21,
        t + k * 1.319 * C(a),
        k * 0.494,
        k * 2.35,
        k * 0.199,
        [0, a, 0]
      )
    }
    for (let j = 0; j < 2; j++)
      b.hoop(0x392d20, u, h + k * (0.47 + 1.22 * j), t, k * 1.411, k * 0.094, [Math.PI / 2, 0, 0])
    b.cyl(0x272012, u, h + 2.139 * k, t, 1.2 * k, 1.24 * k, 0.026, null, 20)
    for (let i = 0; i < 8; i++) {
      const p = k => v(u + 1.29 * Math.cos(k), h + 2.29 + 1.163 * S(k), t)
      b.limb(0x4c2e17, p((i * Math.PI) / 8), p(((i + 1) * Math.PI) / 8), 0.081, 0.081, 5)
    }
  }
  bucket(x - 8.35, z - 1.79, y, 1.09)
  solid.push([x - 8.35, z - 1.79, 1.57])
  return solid
}
export function yardPaving(parent, u) {
  const q = new Quarry(224),
    path = new Quarry(118),
    b = new Batch()
  terrace(q)
  walk(path)
  const solid = well(q, b)
  for (const x of [-78.28, -55.32]) for (let i = 0; i < 8; i++) solid.push([x, -14.1 - i * 0.981, 0.741])
  const lay = (stones, name) => {
    const material = painted(u)
    material.emissive.setHex(0x292215)
    const m = new T.Mesh(stones.geometry(), material)
    m.name = name
    m.receiveShadow = true
    m.castShadow = true
    parent.add(m)
    parcel(m)
    return mobile ? slim(m, 'tone', 'info') : m
  }
  const yard = lay(q, '晒坪与水井 · 青石'),
    steps = lay(path, '石径与跳石'),
    timber = b.send(parent, { name: '水井 · 辘轳与木桶' })
  // meshes may dissolve in front of the kitten. The path lies on open ground
  // above the level of the yard and would be riddled with holes, so it stays.
  return { pick: [yard, steps], solid, meshes: [yard, timber], path: steps }
}
