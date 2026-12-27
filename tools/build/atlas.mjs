// Offline only. The packaged game uses a compact distance table and still
// evaluates all actual positions, obstacles and arcs with the ordinary Trail.
import { dist, unit } from '#game/world/terrain/terrain.mjs'
import { priorityWeight, stepPrice } from '#game/movement/atlas.mjs'
import { Trail, trailColumns } from '#game/movement/path.mjs'
import { stage } from './geometry.mjs'

const error = 1e-9
const same = (a, b) => a.length === b.length && a.every((v, i) => v.key === b[i].key)

function graph(obstacles) {
  // Every accepted disc can move by 1e-9 in each coordinate and radius.
  // Validate both extremes of a larger envelope, including jump links.
  const variant = d => {
    const t = new Trail(obstacles)
    for (const disc of t.discs) disc[2] += d
    t.connect()
    return t
  }
  const t = variant(0),
    check = [variant(1e-8), variant(-1e-8)]
  const layer = t.cells.length / 2,
    total = t.cells.length + t.rocks.length
  const keys = [],
    directions = new Set()
  const forward = Array(total),
    backward = Array(total)
  for (let i = 0; i < total; i++) {
    const a = t.get(i)
    if (check.some(u => !!a !== !!u.get(i))) return null
    if (!a) continue
    keys.push(i)
    const flat = t.adjacent(a),
      hops = t.hops.get(i) || []
    if (check.some(u => !same(flat, u.adjacent(u.get(i))) || !same(hops, u.hops.get(i) || []))) return null
    forward[i] = []
    for (const list of [flat, hops])
      for (const b of list) {
        const j = b.key,
          dx = b.x - a.x,
          dz = b.z - a.z,
          jump = list === hops
        const dir = jump ? null : Math.sign(dx) + 3 * Math.sign(dz)
        if (!jump) {
          // The eight sector projection below is valid only for axial or diagonal steps.
          if (dx && dz && Math.abs(Math.abs(dx) - Math.abs(dz)) > error / 10) return null
          directions.add(dir)
        }
        const len = dist(dx, dz),
          w = stepPrice(a, b, jump)
        if (!(len > 0 && w >= len && Number.isFinite(w))) return null
        const e = { i, j, dir, w, len }
        forward[i].push(e)
        ;(backward[j] ??= []).push(e)
      }
  }
  return { keys, forward, backward, directions, layer, total, discs: t.discs }
}

// Label correction works for both ordinary distances and the signed costs
// used to bound the possible decrease in A* priority on a path.
function minimum(graph, start, reverse, weight) {
  const { keys, total, forward, backward } = graph
  const result = new Float64Array(total),
    active = new Uint8Array(total)
  const pending = start == null ? keys.slice() : [start]
  result.fill(Infinity)
  for (const i of pending) {
    result[i] = 0
    active[i] = 1
  }
  for (let h = 0; h < pending.length; h++) {
    // Bound work even if a later change introduces a negative cycle.
    // Exhausting this budget disables the accelerator for this build.
    if (pending.length > 8 * total) return null
    const i = pending[h]
    active[i] = 0
    for (const e of (reverse ? backward[i] : forward[i]) || []) {
      const j = reverse ? e.i : e.j
      const d = result[i] + weight(e)
      if (d >= result[j]) continue
      result[j] = d
      if (!active[j]) pending.push(j)
      active[j] = 1
    }
  }
  return result
}

// For any endpoint displacement, choose the nearest compass direction. Every
// other ordinary step projects at most cos(π/8) of its length on that axis of
// displacement. Jumps always pay more than their projection. Thus a discount
// at v covers max_u (priorityWeight * straight(u,v) - price(u,v)), including long runs.
function discount(graph) {
  const pad = new Float64Array(graph.total),
    side = Math.cos(Math.PI / 8)
  for (const dir of graph.directions) {
    const d = minimum(
      graph,
      null,
      false,
      e => e.w - error - priorityWeight * e.len * (e.dir === dir || e.dir === null ? 1 : side)
    )
    if (!d) return null
    for (const i of graph.keys) pad[i] = Math.max(pad[i], -d[i])
  }
  return pad
}

export function routeAtlas(obstacles = stage()) {
  const columns = trailColumns,
    landmarks = 32,
    span = 3
  const g = graph(obstacles)
  if (!g || !g.directions.size || priorityWeight < 1 || !new Uint8Array(Uint16Array.of(1).buffer)[0])
    return null
  const { keys, total, layer } = g
  const stride = Math.ceil(columns / span)
  const tiles = new Uint16Array(stride * Math.ceil(layer / columns / span))
  const block = i => Math.floor(i / columns / span) * stride + Math.floor((i % columns) / span)
  let blocks = 1
  for (const i of keys) if (i < layer && !tiles[block(i)]) tiles[block(i)] = blocks++
  if (blocks > 65535) return null
  const invalid = new Uint8Array(blocks)
  const bytes = new Uint8Array(blocks * 2 * landmarks)
  for (let j = 0; j < blocks; j++) bytes.fill(255, j * 2 * landmarks, (j * 2 + 1) * landmarks)
  const pad = discount(g),
    nearest = new Float64Array(total).fill(Infinity)
  const hi = e => e.w + error
  const lo = e => e.w - error - pad[e.j]
  if (!pad || keys.some(i => g.forward[i].some(e => !(lo(e) > 0)))) return null
  // Start at the middle item in cell order. Repeatedly choose the farthest
  // still reachable cell from the selected landmarks, in both directions.
  let pivot = keys[Math.floor(keys.length / 2)]
  for (let k = 0; k < landmarks; k++) {
    const from = minimum(g, pivot, false, hi),
      to = minimum(g, pivot, true, hi)
    const minFrom = minimum(g, pivot, false, lo),
      minTo = minimum(g, pivot, true, lo)
    if (!from || !to || !minFrom || !minTo) return null
    let radius = 0
    for (const i of keys) {
      const upper = Math.max(from[i], to[i])
      nearest[i] = Math.min(nearest[i], upper)
      if (nearest[i] !== Infinity && nearest[i] > radius) {
        pivot = i
        radius = nearest[i]
      }
      if (i >= layer) continue
      const j = tiles[block(i)],
        p = j * 2 * landmarks + k
      // Half-unit intervals rounded outwards. Only use blocks whose cells
      // are all within range in both directions to each landmark.
      const high = Math.ceil(upper * 2)
      if (high > 254) {
        invalid[j] = 1
        continue
      }
      const low = Math.floor(Math.min(minFrom[i], minTo[i]) * 2)
      if (low < 0) return null
      bytes[p] = Math.min(bytes[p], low)
      bytes[p + landmarks] = Math.max(bytes[p + landmarks], high)
    }
  }
  for (let i = 0; i < tiles.length; i++) if (invalid[tiles[i]]) tiles[i] = 0
  if (!tiles.some(Boolean)) return null
  const objects = Float64Array.from(g.discs.flat())
  const data = Buffer.concat([Buffer.from(objects.buffer), Buffer.from(tiles.buffer), bytes]).toString(
    'base64'
  )
  return { unit, columns, cells: layer * 2, obstacles: g.discs.length, span, stride, blocks, landmarks, data }
}
