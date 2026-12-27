// 对体积单元做最小位移投影。基准始终是中性母模的有向体积。
// 只修正受压的少量内部目标，不更改静止网格、原权重或显示点坐标。
//
// volume-kernel.mjs is the same projection compiled for the pose worker. The
// two have to agree to the last bit, so change neither without the other.
import { six } from './binding.mjs'

// The cells around each vertex. A topology is never edited in place, so its
// table is built once, when first needed, and released together with it.
const tables = new WeakMap()
export function around(t, size) {
  const known = tables.get(t)
  if (known?.size === size) return known
  let end = 0
  for (let k = 0; k < 4 * size; k++) end = Math.max(end, t[k] + 3)
  const first = new Uint32Array(end + 1),
    cells = new (size > 65536 ? Uint32Array : Uint16Array)(4 * size)
  for (let k = 0; k < 4 * size; k++) first[t[k] + 3]++
  for (let v = 3; v <= end; v += 3) first[v] += first[v - 3]
  const at = first.slice()
  for (let k = 0; k < 4 * size; k++) cells[at[t[k]]++] = k >> 2
  const table = { size, first, cells }
  tables.set(t, table)
  return table
}

// Coordinates are indexed by their first component. Retain a scratch
// marker per offset, and one bit per cell to visit in this pass and in the
// next one. No marks survive between calls, even on the same mesh.
let changed = new Uint32Array(0),
  now = new Int32Array(0),
  next = new Int32Array(0)
function mark(v, { first, cells }) {
  for (let k = first[v], end = first[v + 3]; k < end; k++) {
    const l = cells[k],
      bit = 1 << l
    now[l >> 5] |= bit
    next[l >> 5] |= bit
  }
}
// The check of settle(), small enough to run without a call.
function within(x, a, b, c, d, low, high) {
  const volume = six(x, a, b, c, d)
  return volume >= low - 1e-11 && volume <= high + 1e-11
}
// Bring cell l back to its nearer bound. False if it is within them.
function settle(x, t, v0, l, limit, ceiling, art, mask) {
  const a = t[4 * l],
    b = t[4 * l + 1],
    c = t[4 * l + 2],
    d = t[4 * l + 3]
  const volume = six(x, a, b, c, d),
    low = limit * v0[l],
    high = ceiling * v0[l]
  if (volume >= low - 1e-11 && volume <= high + 1e-11) return false
  const goal = volume < low ? low : high
  const ux = x[b] - x[a],
    uy = x[b + 1] - x[a + 1],
    uz = x[b + 2] - x[a + 2],
    vx = x[c] - x[a],
    vy = x[c + 1] - x[a + 1],
    vz = x[c + 2] - x[a + 2],
    wx = x[d] - x[a],
    wy = x[d + 1] - x[a + 1],
    wz = x[d + 2] - x[a + 2]
  const bx = vy * wz - vz * wy,
    by = vz * wx - vx * wz,
    bz = vx * wy - vy * wx,
    cx = wy * uz - wz * uy,
    cy = wz * ux - wx * uz,
    cz = wx * uy - wy * ux,
    dx = uy * vz - uz * vy,
    dy = uz * vx - ux * vz,
    dz = ux * vy - uy * vx
  const ax = -bx - cx - dx,
    ay = -by - cy - dy,
    az = -bz - cz - dz
  const ma = Math.min(1, Math.max(0, x[a + 1] * 24)),
    mb = Math.min(1, Math.max(0, x[b + 1] * 24)),
    mc = Math.min(1, Math.max(0, x[c + 1] * 24)),
    md = Math.min(1, Math.max(0, x[d + 1] * 24))
  if (art) {
    // The implicit support plane can remove only the inward component of a
    // corrective displacement. Tangential motion and an outward normal remain
    // free. Fixing all three coordinates would trap flat cells during rollout.
    const sign = goal - volume
    const A = ay * sign < 0 ? ay * ma : ay,
      B = by * sign < 0 ? by * mb : by,
      C = cy * sign < 0 ? cy * mc : cy,
      D = dy * sign < 0 ? dy * md : dy
    if (mask) {
      const i = mask[a / 3],
        j = mask[b / 3],
        k = mask[c / 3],
        l = mask[d / 3]
      const h =
        sign /
        (i * (ax * ax + ay * A + az * az) +
          j * (bx * bx + by * B + bz * bz) +
          k * (cx * cx + cy * C + cz * cz) +
          l * (dx * dx + dy * D + dz * dz) +
          1e-14)
      if (i) {
        x[a] += ax * h
        x[a + 1] = Math.max(0, x[a + 1] + A * h)
        x[a + 2] += az * h
      }
      if (j) {
        x[b] += bx * h
        x[b + 1] = Math.max(0, x[b + 1] + B * h)
        x[b + 2] += bz * h
      }
      if (k) {
        x[c] += cx * h
        x[c + 1] = Math.max(0, x[c + 1] + C * h)
        x[c + 2] += cz * h
      }
      if (l) {
        x[d] += dx * h
        x[d + 1] = Math.max(0, x[d + 1] + D * h)
        x[d + 2] += dz * h
      }
      return true
    }
    const h =
      sign /
      (ax * ax +
        ay * A +
        az * az +
        bx * bx +
        by * B +
        bz * bz +
        cx * cx +
        cy * C +
        cz * cz +
        dx * dx +
        dy * D +
        dz * dz +
        1e-14)
    x[a] += ax * h
    x[a + 1] = Math.max(0, x[a + 1] + A * h)
    x[a + 2] += az * h
    x[b] += bx * h
    x[b + 1] = Math.max(0, x[b + 1] + B * h)
    x[b + 2] += bz * h
    x[c] += cx * h
    x[c + 1] = Math.max(0, x[c + 1] + C * h)
    x[c + 2] += cz * h
    x[d] += dx * h
    x[d + 1] = Math.max(0, x[d + 1] + D * h)
    x[d + 2] += dz * h
    return true
  }
  const alpha =
    (goal - volume) /
    (ma * (ax * ax + ay * ay + az * az) +
      mb * (bx * bx + by * by + bz * bz) +
      mc * (cx * cx + cy * cy + cz * cz) +
      md * (dx * dx + dy * dy + dz * dz) +
      1e-18)
  x[a] += ax * ma * alpha
  x[a + 1] += ay * ma * alpha
  x[a + 2] += az * ma * alpha
  x[b] += bx * mb * alpha
  x[b + 1] += by * mb * alpha
  x[b + 2] += bz * mb * alpha
  x[c] += cx * mc * alpha
  x[c + 1] += cy * mc * alpha
  x[c + 2] += cz * mc * alpha
  x[d] += dx * md * alpha
  x[d + 1] += dy * md * alpha
  x[d + 2] += dz * md * alpha
  return true
}
export function projectCells(x, t, v0, limit = 0.36, passes = 10, art = false, mask = null, ceiling = 1.86) {
  const size = v0.length,
    words = (size + 31) >> 5
  if (changed.length < x.length) changed = new Uint32Array(x.length)
  else changed.fill(0)
  if (now.length < words) {
    now = new Int32Array(words)
    next = new Int32Array(words)
  }
  let count = 0,
    last = 0,
    table = null
  for (let pass = 0; pass < passes; pass++) {
    let n = 0
    // An unmodified cell remains within the same bounds. Visit those moved in
    // this pass or in the previous one, since a neighbor can run later. A few
    // are looked up around their vertices. For many it is cheaper to walk over
    // all cells. Both visit the same cells in the same order, so the measured
    // shares of 1/48 and 1/4 only matter for speed.
    if (pass && 48 * last < size) {
      if (!table) {
        table = around(t, size)
        next.fill(0)
        for (let v = 0; v < x.length; v += 3) if (changed[v] === pass) mark(v, table)
      }
      const marked = next
      next = now
      now = marked
      next.fill(0)
      for (let i = 0; i < words; i++)
        while (now[i]) {
          const l = 32 * i + 31 - Math.clz32(now[i] & -now[i]),
            k = 4 * l
          if (
            !within(x, t[k], t[k + 1], t[k + 2], t[k + 3], limit * v0[l], ceiling * v0[l]) &&
            settle(x, t, v0, l, limit, ceiling, art, mask)
          ) {
            for (let j = k; j < k + 4; j++) {
              if (changed[t[j]] > pass) continue
              changed[t[j]] = pass + 1
              mark(t[j], table)
            }
            n++
          }
          // The pass has gone by the cells up to this one.
          now[i] &= -2 << l
        }
    } else {
      table = null
      // Don't check twice while most cells fail.
      const dense = 4 * last > size
      for (let l = 0, k = 0; l < size; l++, k += 4) {
        const a = t[k],
          b = t[k + 1],
          c = t[k + 2],
          d = t[k + 3]
        if (changed[a] < pass && changed[b] < pass && changed[c] < pass && changed[d] < pass) continue
        if (!dense && within(x, a, b, c, d, limit * v0[l], ceiling * v0[l])) continue
        if (!settle(x, t, v0, l, limit, ceiling, art, mask)) continue
        changed[a] = changed[b] = changed[c] = changed[d] = pass + 1
        n++
      }
    }
    count += n
    if (!n) break
    last = n
  }
  return count
}
