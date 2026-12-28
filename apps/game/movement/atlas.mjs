// A bound only, never a source of heights, neighbours or a priority.
import { dist, water, unit } from '#game/world/terrain/terrain.mjs'

export const priorityWeight = 1.002
const gap = (a, b) => dist(a.x - b.x, a.z - b.z)
export function stepPrice(v, n, hop) {
  return hop
    ? gap(v, n) + (v.stone >= 0 && n.stone >= 0 ? 0.385 : 2.85)
    : gap(v, n) * (v.y < water ? 1.57 : 1) + Math.abs(v.y - n.y) * 0.42
}

function unpack(encoded) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded)
  const s = atob(encoded),
    bytes = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i)
  return bytes
}

function decode(trail, cfg) {
  if (
    !cfg ||
    unit !== cfg.unit ||
    trail.cells.length !== cfg.cells ||
    cfg.obstacles !== trail.discs.length ||
    !new Uint8Array(Uint16Array.of(1).buffer)[0]
  )
    return null
  const bytes = unpack(cfg.data)
  const { columns, span, stride, blocks, landmarks: m, cells } = cfg
  if (!(
    columns > 0 &&
    cells % (2 * columns) === 0 &&
    span > 0 &&
    stride === Math.ceil(columns / span) &&
    blocks > 1 &&
    m > 0
  ))
    return null
  const samples = cfg.obstacles * 3
  const offset = samples * 8 + stride * Math.ceil(cells / 2 / columns / span) * 2
  if (bytes.length !== offset + blocks * 2 * m) return null
  const scene = new Float64Array(bytes.buffer, 0, samples)
  for (let i = 0; i < samples; i++)
    if (!(Math.abs(scene[i] - trail.discs[Math.floor(i / 3)][i % 3]) <= 1e-9)) return null
  const tiles = new Uint16Array(bytes.buffer, samples * 8, (offset - samples * 8) / 2)
  const block = i => tiles[Math.floor(i / columns / span) * stride + Math.floor((i % columns) / span)]
  // Each row holds the lower bounds to all landmarks followed by the upper bounds.
  const row = id => offset + id * 2 * m
  return (a, b) => {
    const start = block(a),
      end = block(b)
    if (!start || !end || start >= blocks || end >= blocks) return null
    const src = row(start),
      dst = row(end)
    let upper = Infinity
    for (let k = m; k < m * 2; k++) upper = Math.min(upper, bytes[src + k] + bytes[dst + k])
    // Weights are in half units. Even a non-reopening weighted A* finds a
    // path within priorityWeight times any feasible upper bound. The lower
    // table also covers early closure.
    const limit = upper * priorityWeight + 1e-5,
      lower = new Uint8Array(blocks)
    return (i, price) => {
      if (i >= cells / 2) return false
      const id = block(i)
      if (!id || id >= blocks) return false
      // The two triangle inequalities hold on the directed graph. Store one plus
      // their maximum so even a zero lower bound is computed just once per block.
      if (!lower[id]) {
        const v = row(id)
        let best = 0
        for (let k = 0; k < m; k++) {
          best = Math.max(best, bytes[v + k] - bytes[dst + m + k], bytes[dst + k] - bytes[v + m + k])
        }
        lower[id] = best + 1
      }
      return price * 2 + lower[id] - 1 > limit
    }
  }
}

export function routeGuide(trail, read) {
  let query
  return (a, b) => {
    if (a.key >= trail.cells.length / 2 || b.key >= trail.cells.length / 2) return null
    if (query === undefined) {
      try {
        query = decode(trail, read())
      } catch {
        // A missing or unreadable optional payload must never prevent navigation.
        query = null
      }
    }
    return query?.(a.key, b.key)
  }
}

// Skipping an unrelated expansion can change heap order between equal priorities.
// A tied group commutes if all improving offers come strictly after the group.
// Equal improving offers can still disagree about the parent of a cell.
export function conflicts(trail, open, closed, first, g, b, ambiguous) {
  const tied = new Set([first]),
    score = open.scores[0]
  function collect(j) {
    if (j >= open.length || open.scores[j] !== score) return
    const v = open.nodes[j]
    if (!closed[v.key]) tied.add(v)
    collect(j * 2 + 1)
    collect(j * 2 + 2)
  }
  collect(0)
  if (tied.size === 1) return false
  const offered = new Map()
  for (const v of tied) {
    if (trail.hops.has(v.key)) return true
    for (const n of trail.adjacent(v)) {
      if (closed[n.key]) continue
      const price = g[v.key] + stepPrice(v, n, false)
      if (price >= g[n.key]) continue
      if (price + gap(n, b) * priorityWeight <= score) return true
      const last = offered.get(n)
      if (price === last) ambiguous.add(n.key)
      if (last === undefined || price < last) offered.set(n, price)
    }
  }
  return false
}
