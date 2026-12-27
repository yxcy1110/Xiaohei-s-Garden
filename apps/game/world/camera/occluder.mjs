// How much of the kitten an object really covers, asked on the processor. The
// triangles are entered once in a coarse grid of bits; a few dozen lines of
// sight then walk through it. Nothing is read back from the picture, and a
// chair is not mistaken for the box around it.
import { Matrix4, Vector3 } from '#three/three.module.js'
import { K } from '#game/world/terrain/units.mjs'
import { smooth } from '#game/world/terrain/land.mjs'

// Lines end on a disc round the body, 1 being its outline. The weight falls
// towards the rim: a leg beside the ear is not in the way yet. The outermost
// ring has none and only announces what comes close.
export const probes = (() => {
  const list = []
  for (const [r, n] of [
    [0.16, 3],
    [0.42, 8],
    [0.68, 13],
    [0.94, 18],
    [1.28, 24]
  ])
    for (let i = 0; i < n; i++) {
      const a = ((i + r) / n) * 2 * Math.PI
      list.push([r * Math.cos(a), r * Math.sin(a), r > 1 ? 0 : 1 - 0.85 * smooth(0.5, 1, r)])
    }
  const sum = list.reduce((s, p) => s + p[2], 0)
  return list.map(([x, y, w]) => [x, y, w / sum])
})()

const ring = probes.filter(p => !p[2]).length

// `piece` restricts the grid to one numbered object of a shared mesh.
export function occupancy(geometry, cell, piece = null) {
  const p = geometry.attributes.position.array,
    part = piece == null ? null : geometry.attributes.piece,
    index = geometry.index.array,
    lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity]
  const own = i => !part || part.array[i * part.itemSize] === piece
  for (const i of index)
    if (own(i))
      for (let k = 0; k < 3; k++) {
        const v = p[i * 3 + k]
        if (v < lo[k]) lo[k] = v
        if (v > hi[k]) hi[k] = v
      }
  const n = lo.map((v, k) => Math.max(1, Math.floor((hi[k] - v) / cell) + 1)),
    bits = new Uint8Array(n[0] * n[1] * n[2])
  const mark = (x, y, z) => {
    const i = ((x - lo[0]) / cell) | 0,
      j = ((y - lo[1]) / cell) | 0,
      k = ((z - lo[2]) / cell) | 0
    bits[i + n[0] * (j + n[1] * k)] = 1
  }
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3,
      b = index[t + 1] * 3,
      c = index[t + 2] * 3
    if (!own(index[t])) continue
    let long = 0
    for (let k = 0; k < 3; k++)
      long = Math.max(
        long,
        Math.abs(p[a + k] - p[b + k]),
        Math.abs(p[b + k] - p[c + k]),
        Math.abs(p[c + k] - p[a + k])
      )
    const m = Math.ceil(long / (0.8 * cell)) || 1
    for (let i = 0; i <= m; i++)
      for (let j = 0; j <= m - i; j++) {
        const u = i / m,
          v = j / m,
          w = 1 - u - v
        mark(
          u * p[a] + v * p[b] + w * p[c],
          u * p[a + 1] + v * p[b + 1] + w * p[c + 1],
          u * p[a + 2] + v * p[b + 2] + w * p[c + 2]
        )
      }
  }
  return { lo, hi, n, cell, bits }
}
// Whatever is about to touch the lens can fill the corners of the picture.
const reachable = 0.95 * K
function close({ lo, hi, n, cell, bits }, o) {
  const a = [],
    b = []
  for (let k = 0; k < 3; k++) {
    if (o[k] < lo[k] - reachable || o[k] > hi[k] + reachable) return false
    a[k] = Math.max(0, Math.floor((o[k] - reachable - lo[k]) / cell))
    b[k] = Math.min(n[k] - 1, Math.floor((o[k] + reachable - lo[k]) / cell))
  }
  for (let k = a[2]; k <= b[2]; k++)
    for (let j = a[1]; j <= b[1]; j++)
      for (let i = a[0]; i <= b[0]; i++) if (bits[i + n[0] * (j + n[1] * k)]) return true
  return false
}
const inverse = new Matrix4(),
  from = new Vector3(),
  to = new Vector3(),
  spot = new Vector3()
// The share of the weighted lines that `grid` interrupts, or -1 when nothing
// comes near the disc nor near the lens itself. `sight` holds the
// lens, the middle of the body, two unit vectors across the picture, the
// radius of the disc and the level below which nothing gives way. Its `rim`
// receives the share of the outermost ring that is interrupted.
export function covering(grid, matrix, sight) {
  const { eye, centre, right, up, radius, foot } = sight
  inverse.copy(matrix).invert()
  from.copy(eye).applyMatrix4(inverse)
  const { lo, hi, n, cell, bits } = grid,
    o = [from.x, from.y, from.z]
  let sum = 0,
    rim = 0,
    met = close(grid, o)
  for (const [px, py, weight] of probes) {
    spot
      .copy(centre)
      .addScaledVector(right, px * radius)
      .addScaledVector(up, py * radius)
    const reach = spot.distanceTo(eye)
    to.copy(spot).applyMatrix4(inverse)
    const d = [to.x - o[0], to.y - o[1], to.z - o[2]]
    // Stop short of the body: what touches it stands beside, not in front.
    let t0 = 0,
      t1 = 1 - (0.38 * K) / Math.max(0.38 * K, reach)
    for (let k = 0; k < 3; k++) {
      const a = (lo[k] - o[k]) / d[k],
        b = (hi[k] - o[k]) / d[k]
      if (Math.abs(d[k]) < 1e-9) {
        if (o[k] < lo[k] || o[k] > hi[k]) t1 = -1
        continue
      }
      t0 = Math.max(t0, Math.min(a, b))
      t1 = Math.min(t1, Math.max(a, b))
    }
    const step = (0.7 * cell) / Math.max(1e-6, reach)
    for (let t = t0; t <= t1; t += step) {
      const i = ((o[0] + d[0] * t - lo[0]) / cell) | 0,
        j = ((o[1] + d[1] * t - lo[1]) / cell) | 0,
        k = ((o[2] + d[2] * t - lo[2]) / cell) | 0
      if (i < 0 || j < 0 || k < 0 || i >= n[0] || j >= n[1] || k >= n[2]) continue
      if (!bits[i + n[0] * (j + n[1] * k)]) continue
      if (eye.y + (spot.y - eye.y) * t < foot) continue
      sum += weight
      if (!weight) rim++
      met = true
      break
    }
  }
  sight.rim = rim / ring
  return met ? sum : -1
}
