// The flagged yard: slabs, their mortar bed, the quay wall and the landing
// stairs. Three surfaces lie close together here, so each keeps its own level:
//   soil 1.559 < mortar 1.606 < lowest slab 1.652 > 1.65 (soil outside)
// Nothing is laid where the bridge already stands.
import { stairs, clamp, dock, smooth, mix } from '#game/world/terrain/land.mjs'
import { quayLine, courtY } from '#game/world/terrain/valley.mjs'
import { trim, area, kinds, random } from './span-kit.mjs'
import { spanBox } from './span.mjs'

const slabs = [
  0xbfb39c, 0xc7b69c, 0xbcb097, 0xd6c4a8, 0xc6b39f, 0xcbbfa9, 0xc2b8a8, 0xc8b697, 0xd0c1a9, 0xcab99f
]
export const stepsWarm = [0xbdb29b, 0xaea18a, 0xc4b78d, 0xc0ad8a, 0xa5a08e, 0xd6b999]
export const bedrock = [0xb9ab8e, 0xa39c88, 0xb6a381, 0xada087, 0xaea07f, 0xbdb28f, 0x918775]
export const choose = (r, t) => t[Math.floor(r() * t.length)]
const box = (x0, z0, x1, z1) => [
  [x0, z0],
  [x1, z0],
  [x1, z1],
  [x0, z1]
]
// A slab lies at slabTop and strays by slabPlay at most, tilt and wear included.
export const slabTop = courtY + 0.019,
  slabPlay = 0.017,
  mortarY = courtY - 0.044
const tilt = 0.006,
  rough = 0.01

// South of z0 the abutment of the bridge fills the yard from face to face.
const { x0: X0, x1: X1, z0: Z0 } = spanBox
export const underBridge = (x, z) => x > X0 && x < X1 && z > Z0
// The convex pieces of a slab that remain beside it.
export function besideBridge(poly) {
  if (poly.every(([, z]) => z <= Z0) || poly.every(([x]) => x <= X0) || poly.every(([x]) => x >= X1))
    return [poly]
  const middle = trim(trim(poly, [-1, 0, -X0]), [1, 0, X1])
  return [trim(poly, [1, 0, X0]), trim(poly, [-1, 0, -X1]), trim(middle, [0, 1, Z0])]
}

// The quay curves, its coping is laid in straight lengths. Slabs behind it are
// cut along the same broken line, or wedges would open between the two.
const deep = 1.965
const lengths = (() => {
  const at = [-77.6, -72.1, -67.3, -61.9, -56, -54.9, -53.47, -52.4, -51],
    r = random(73)
  for (let x = -51; x < 60; at.push(x)) {
    x = Math.min(60, x + 3.6 + 2.65 * r())
    if (x > 57.78) x = 60
  }
  return at
})()
const chord = x => {
  let i = 1
  while (i < lengths.length - 1 && x > lengths[i]) i++
  const a = lengths[i - 1],
    b = lengths[i]
  return mix(quayLine(a), quayLine(b), (x - a) / (b - a)) - deep
}
export function behindCoping(x0, z0, x1, z1) {
  const bends = lengths.filter(x => x > x0 + 0.05 && x < x1 - 0.05),
    span = [x0, ...bends, x1]
  if (span.every(x => chord(x) >= z1)) return [box(x0, z0, x1, z1)]
  const straight = bends.every(
      x => Math.abs(chord(x) - mix(chord(x0), chord(x1), (x - x0) / (x1 - x0))) < 0.03
    ),
    cuts = straight ? [x0, x1] : span,
    out = []
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1],
      b = cuts[i],
      l = (chord(b) - chord(a)) / (b - a)
    out.push(trim(box(a, z0, b, z1), [-l, 1, chord(a) - l * a]))
  }
  return out
}

const rows = [
  -94, -90.5, -87, -83.3, -79.8, -76.26, -72, -69.2, -66.4, -63.7, -60.8, -57.72, -54.87, -52, -49.1, -46.3,
  -43.6, -40.7, -37.9, -35.34, -32.41, -29.73, -26.82, -24.1, -21.4, -18.57, -15.82, -13
]
const west = z1 => (z1 <= -76.26 ? -13 : z1 <= -29.73 ? -27.5 : -77.6),
  east = z1 => (z1 <= -72 ? 46 : 60)

function flags(q) {
  const r = q.r
  function lay(poly, edge) {
    const p = poly.filter(([x, z], i) => {
      const [a, b] = poly[(i + 1) % poly.length]
      return Math.hypot(x - a, z - b) > 0.044
    })
    if (p.length < 3 || Math.abs(area(p)) < 0.06) return
    const x = p.reduce((a, b) => a + b[0], 0) / p.length,
      z = p.reduce((a, b) => a + b[1], 0) / p.length
    const y = slabTop + (r() * 2 - 1) * tilt
    const well = Math.hypot(x + 6, z + 48),
      house = Math.max(0, z + 69),
      wall = Math.max(0, z + 47)
    const eaves = Math.min(
      Math.hypot(Math.max(-13 - x, x - 43, 0), house),
      Math.hypot(Math.max(32 - x, x - 62, 0), wall)
    )
    const ao = 1 - 0.21 * clamp((5.7 - eaves) / 5.7, 0, 1) - 0.17 * clamp((9.6 - well) / 3.6, 0, 1)
    q.tile({
      poly: p,
      place: (x, z, h) => [x, h + y, z],
      c: choose(r, edge ? stepsWarm : slabs),
      b: 0.028 + 0.029 * r(),
      gap: 0.025 + 0.029 * r(),
      wob: 0.028,
      rough,
      corner: 0.22,
      depth: edge ? 0.52 : 0.208,
      step: 2.3,
      kind: kinds.tread,
      moss: -0.088 + 0.19 * r() ** 3 + 0.31 * (1 - ao),
      ao
    })
  }
  for (let j = 1; j < rows.length; j++) {
    const z0 = rows[j - 1],
      z1 = rows[j],
      x0 = west(z1),
      x1 = east(z1)
    for (let x = x0; x < x1 - 0.001;) {
      const w = j % 2 === 0 && x === x0 ? 2.78 : 4.63 + 1.91 * r()
      const stop = x1 - x - w < 2.45 ? x1 : x + w
      for (const p of behindCoping(x, z0, stop, z1)) for (const piece of besideBridge(p)) lay(piece, false)
      x = stop
    }
  }
  for (let j = 1; j < lengths.length; j++) {
    const a = lengths[j - 1],
      b = lengths[j],
      za = quayLine(a),
      zb = quayLine(b)
    const coping = [
      [a, za - deep],
      [b, zb - deep],
      [b, zb],
      [a, za]
    ]
    for (const piece of besideBridge(coping)) lay(piece, true)
  }
}
// Warm lime mortar under the joints. Without it the brown soil showed through
// every gap and turned blue in the shade.
function mortar(q) {
  const lip = 0.34,
    tuck = 0.2 // runs on behind the face stones of the bridge
  const strip = (x0, x1, z0, z1) => {
    const n = Math.max(1, Math.ceil((x1 - x0) / 2.6))
    const list = Array.from({ length: n + 1 }, (_, i) => {
      const x = mix(x0, x1, i / n),
        end = Math.min(z1, quayLine(x) - lip)
      return [0, 0.25, 0.5, 0.75, 1].map(t => [x, mortarY, mix(Math.min(z0, end), end, t)])
    })
    q.sheet(list, { c: 0x8d7a5f, ao: 0.74, moss: 0.05, seed: 0.37, out: () => [0, 1, 0] })
  }
  strip(-13 + lip, 46 - lip, -94 + lip, -76.26 + lip)
  strip(-27.5 + lip, 46 - lip, -76.26 + lip, -72 + lip)
  strip(-27.5 + lip, 60 - lip, -72 + lip, Z0)
  strip(-77.6 + lip, -27.5 + lip, -29.73 + lip, 0)
  strip(-27.5 + lip, X0 + tuck, Z0, 0)
  strip(X1 - tuck, 60 - lip, Z0, 0)
}
// Courses slightly out of register, with stained feet.
function quayWall(q) {
  const r = q.r
  for (let row = 0; row < 4; row++) {
    for (let x = -56; x < 59.99;) {
      let b = Math.min(60, x + (x < -51 ? 1.48 : 3.44 + r() * 2.62))
      if (60 - b < 1.7) b = 60
      const y = courtY - 0.317 - row * 1.036
      if (x < X0 + 0.3 || b > X1 - 0.3)
        q.tile({
          poly: box(x, y - 1.04, b, y),
          place: (u, y, k) => [u, y, quayLine(u) - 0.11 + k],
          c: choose(r, bedrock),
          b: 0.106,
          depth: 1.16,
          corner: 0.19,
          gap: 0.068,
          wob: 0.053,
          rough: 0.076,
          step: 0.75,
          ao: 0.97 - 0.129 * row,
          moss: 0.017 + 0.134 * r() + 0.13 * row
        })
      x = b
    }
  }
}
function landing(q) {
  const r = q.r
  for (const x of [-78.96, -56])
    for (let i = 0; i < 3; i++) {
      const z = stairs.z + 0.62 - i * 3.09
      q.tile({
        poly: box(x, z - 3.09, x + 1.36, z),
        place: (u, v, y) => [u, courtY + 0.075 + y - 0.075 * (2 - i), v],
        b: 0.13,
        corner: 0.24,
        gap: 0.056,
        c: choose(r, stepsWarm),
        kind: kinds.tread,
        depth: 3.9,
        rough: 0.032,
        step: 0.89,
        moss: 0.1 + 0.035 * (2 - i)
      })
    }
  for (let j = 0; j < stairs.n; j++) {
    const z = stairs.z - j * stairs.d,
      top = -0.27 + stairs.h * (1 + j)
    const cuts = [-77.6, -70.8 + 2 * r(), -64.5 + 1.6 * r(), -56]
    for (let k = 0; k < 3; k++) {
      const x = cuts[k],
        w = cuts[k + 1]
      q.tile({
        poly: box(x, z - stairs.d, w, z),
        place: (u, v, y) => [u, mix(dock(v), top, smooth(8.81, 10.31, Math.abs(u - stairs.x))) + y, v],
        b: 0.039,
        corner: 0.132,
        gap: 0.041,
        c: choose(r, stepsWarm),
        kind: kinds.tread,
        depth: 1.05,
        rough: 0.012,
        step: 0.52,
        moss: r() * 0.17 + (j < 2 ? 0.16 : -0.062)
      })
    }
  }
}
export function terrace(q) {
  flags(q)
  quayWall(q)
  landing(q)
  mortar(q)
}
