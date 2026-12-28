// Point and walk uses the same elevation, stepping limit and solid trunk
// positions as manual movement. Search is lazy. A short open path never
// allocates a lattice, and links to stones are explicit jump actions.
import {
  unit,
  stones,
  bounds,
  bridgeX,
  bridgeHalf,
  bridgeZ,
  dist,
  mix,
  bounded,
  movable,
  archFloor
} from '#game/world/terrain/terrain.mjs'
import { bearing as height } from './swimming.mjs'
import { nearby } from './obstacles.mjs'
import { roomAt, portal } from './collision.mjs'
import { priorityWeight, stepPrice, conflicts } from './atlas.mjs'
const pitch = 0.428,
  wx = Math.ceil(bounds[0] / pitch) + 3,
  wz = Math.ceil(bounds[1] / pitch) + 3
const nx = wx * 2 + 1,
  nz = wz * 2 + 1,
  origin = wx + wz * nx,
  layer = nx * nz,
  count = layer * 2
const dirs = [1, nx, -1, -nx, nx + 1, nx - 1, -nx - 1, 1 - nx]
export { nx as trailColumns }
// Pay for one bounded reverse check only after A* has done as much work.
// Running out of this budget always leaves the original search running.
const probeSize = 256
const coord = (i, j) => origin + i + j * nx
const near = (x, z) => coord(Math.round(x / pitch), Math.round(z / pitch))
const gap = (a, b) => dist(a.x - b.x, a.z - b.z)
const spot = (x, z, stone = -1, level = Infinity) => ({ x, z, y: height(x, z, level), stone })
const below = (x, z) => Math.abs(x - bridgeX) <= bridgeHalf && Math.abs(z - bridgeZ) < portal
const center = (x, z) => stones.findIndex(([a, b, r]) => dist(x - a, z - b) <= r + 0.082)
const width = r => r + (r < 0.15 ? 0.52 : 0.71)
function clear(local, x, z, r) {
  for (let i = 0; i < local.length; i++) {
    const ob = local[i]
    if ((x - ob[0]) ** 2 + (z - ob[1]) ** 2 < (ob[2] + r) ** 2) return false
  }
  return true
}
// Keep both parts of the binary heap between searches. A better offer still
// adds a second entry. Replacing an existing one would change tie order.
class Frontier {
  length = 0
  nodes = []
  scores = []
  push(v, score) {
    const { nodes, scores } = this
    let i = this.length++
    while (i > 0) {
      const j = (i - 1) >> 1
      if (scores[j] <= score) break
      nodes[i] = nodes[j]
      scores[i] = scores[j]
      i = j
    }
    nodes[i] = v
    scores[i] = score
  }
  pop() {
    const { nodes, scores } = this
    const v = nodes[0],
      n = --this.length,
      last = scores[n]
    let i = 0
    while (i * 2 + 1 < n) {
      let j = i * 2 + 1
      if (j + 1 < n && scores[j + 1] < scores[j]) j++
      if (scores[j] >= last) break
      nodes[i] = nodes[j]
      scores[i] = scores[j]
      i = j
    }
    nodes[i] = nodes[n]
    scores[i] = last
    return v
  }
}
export class Trail {
  #open
  #closed
  #obstruction = 1
  #plain
  #costs
  #parents
  constructor(obstacles) {
    this.discs = obstacles.map(([x, z, r]) => [x, z, width(r)])
    this.cells = new Array(count)
    this.rocks = stones.map(([x, z], i) => ({ ...spot(x, z, i), key: count + i }))
    this.hops = null
    this.large = new WeakSet()
    this.incoming = this.outgoing = null
  }
  // This tests the footprint corridor, including the two rails and the
  // sides of the tall platform. Lateral entry is only allowed at the toes
  // of the ramp, never through the steps.
  room(x, z, r = 0.117, stone = -1, level = height(x, z)) {
    if (!clear(nearby(this.discs, x, z), x, z, r)) return false
    if (stone < 0) return roomAt(x, z, r, level)
    if (!movable(x, z)) return false
    for (let j = 0; j < stones.length; j++) {
      if (j === stone) continue
      const p = stones[j],
        u = x - p[0],
        v = z - p[1]
      if (Math.abs(u) > p[2] + 0.9 || Math.abs(v) > p[2] + 0.9) continue
      if (u * u + v * v < (p[2] + 0.718 + r) ** 2) return false
    }
    return true
  }
  // Check the actual diagonal between waypoints too. This rules out
  // corner cutting through posts, trees or the edge of a cliff.
  line(a, b, margin = 0.074, loose = false, shortcut = false) {
    if (a.stone >= 0 || b.stone >= 0) return false
    const d = gap(a, b),
      n = Math.max(1, Math.ceil(d / 0.146))
    // Many candidate shortcuts end at the same wall. Probe some original
    // samples, rejecting only a point blocked on both bridge levels.
    // roomAt uses the level for the bridge lane and for heights near
    // stepping stones. Those stones lie outside the arch, the only place
    // where height depends on the hint. A clear probe still needs the
    // complete ground trace below.
    if (shortcut) {
      // When shortening a ray by one cell, try the last failed sample
      // first. Swap it with sample one and still test both bridge lanes.
      const first = this.#obstruction <= n ? this.#obstruction : 1
      for (let j = 1; j <= n; j += 4) {
        const i = j === 1 ? first : j === first ? 1 : j,
          t = i / n
        if (loose && t * d < 1.12) continue
        const x = mix(a.x, b.x, t),
          z = mix(a.z, b.z, t)
        if (!this.room(x, z, margin, -1, Infinity) && !this.room(x, z, margin, -1, -Infinity)) {
          this.#obstruction = i
          return false
        }
      }
    }
    let last = a.y
    for (let i = 1; i <= n; i++) {
      const x = mix(a.x, b.x, i / n),
        z = mix(a.z, b.z, i / n)
      if (!(loose && (i / n) * d < 1.12) && !this.room(x, z, margin, -1, last)) return false
      const h = height(x, z, last)
      if (Math.abs(h - last) > 0.289) return false
      last = h
    }
    return Math.abs(last - b.y) < 0.29
  }
  interval(a, b, terrainChecked = false) {
    if (a.key === b.key) return false
    const d = gap(a, b)
    if (d < 1.32 || d > 3.47 || Math.abs(a.y - b.y) > 1.11) return false
    // Never plan a jump through a trunk or house. A taller stepping
    // stone may only be crossed while the feet are high enough.
    for (let k = 1; k < 9; k++) {
      const t = k / 9,
        x = mix(a.x, b.x, t),
        z = mix(a.z, b.z, t)
      if (!clear(nearby(this.discs, x, z), x, z, 0.068)) return false
      if (terrainChecked) continue
      if (height(x, z) > mix(a.y, b.y, t) + 4.4 * t * (1 - t) + 0.21) return false
      for (const p of stones) {
        if (stones[a.stone] === p || stones[b.stone] === p) continue
        if (dist(x - p[0], z - p[1]) < p[2] + 0.292) return false
      }
    }
    return true
  }
  get(id, candidates) {
    if (id < 0) return null
    if (id >= count) return this.rocks[id - count]
    if (this.cells[id] !== undefined) return this.cells[id]
    const base = id % layer,
      x = ((base % nx) - wx) * pitch,
      z = (Math.floor(base / nx) - wz) * pitch
    const lower = id >= layer,
      local = Array.isArray(candidates) ? candidates : null
    if (lower && !below(x, z)) return (this.cells[id] = null)
    if (local?.length && !clear(local, x, z, 0.133)) return (this.cells[id] = null)
    const y = height(x, z, lower ? -Infinity : Infinity)
    if (!local && !this.room(x, z, 0.133, -1, y)) return (this.cells[id] = null)
    return (this.cells[id] = { x, z, y, stone: -1, key: id, flat: null })
  }
  adjacent(a) {
    if (a.flat) return a.flat
    if (a.key < layer && (this.#plain?.[a.key >>> 5] & (1 << (a.key & 31))) !== 0) {
      // The obstacle bins include a 1.42 margin. Even a diagonal step
      // plus the endpoint clearance is under 0.74. This list covers the
      // actual obstacles at all eight endpoints and their midpoints.
      const local = nearby(this.discs, a.x, a.z),
        flat = []
      for (let i = 0; i < dirs.length; i++) {
        const b = this.get(a.key + dirs[i], local)
        if (!b || Math.abs(b.y - a.y) > 0.312) continue
        if (local.length && !clear(local, (a.x + b.x) * 0.5, (a.z + b.z) * 0.5, 0.104)) continue
        flat.push(b)
      }
      return (a.flat = flat)
    }
    const list = [],
      tile = a.key % layer,
      lower = a.y < archFloor
    if (a.stone < 0)
      for (const dir of dirs) {
        const at = tile + dir
        const b = this.get(
          at + (lower && below(((at % nx) - wx) * pitch, (Math.floor(at / nx) - wz) * pitch) ? layer : 0)
        )
        if (!b || Math.abs(b.y - a.y) > 0.312) continue
        // A reverse link already checked this exact midpoint. Its absence
        // tells us nothing, since each direction selects its own bridge layer.
        if (
          !b.flat?.includes(a) &&
          !this.room((a.x + b.x) * 0.5, (a.z + b.z) * 0.5, 0.104, -1, (a.y + b.y) * 0.5)
        )
          continue
        list.push(b)
      }
    return (a.flat = list)
  }
  connect() {
    if (this.hops) return
    const ground = this.readGround?.()
    if (ground?.unit === unit && Array.isArray(ground.words) && ground.words.length === Math.ceil(layer / 32))
      this.#plain = ground.words
    const graph = (this.hops = new Map())
    const pair = (a, b, terrainChecked = false) => {
      if (!this.interval(a, b, terrainChecked)) return
      for (const [j, k] of [
        [a, b],
        [b, a]
      ]) {
        if (!graph.has(j.key)) graph.set(j.key, [])
        graph.get(j.key).push(k)
      }
    }
    // Bare terrain can rule out a jump. The live scene can still block
    // either the landing cell or any of the eight samples along the arc.
    const jumps = this.#plain && ground.jumps
    if (Array.isArray(jumps) && jumps.length === this.rocks.length && jumps.every(Array.isArray)) {
      for (let k = 0; k < jumps.length; k++)
        for (const key of jumps[k]) {
          const b = this.get(key)
          if (b) pair(this.rocks[k], b, true)
        }
      return
    }
    for (let k = 0; k < this.rocks.length; k++) {
      const a = this.rocks[k]
      for (let j = k + 1; j < this.rocks.length; j++) pair(a, this.rocks[j])
      const t = near(a.x, a.z)
      for (let i = -8; i <= 8; i++)
        for (let j = -8; j <= 8; j++) {
          const b = this.get(t + i + j * nx)
          if (b) pair(a, b)
        }
    }
  }
  closest(at, start = false) {
    const rock = center(at.x, at.z)
    if (rock >= 0) return this.rocks[rock]
    const q = near(at.x, at.z)
    let best = Infinity,
      choice = null
    for (let w = 0; w <= 7; w++) {
      for (let dx = -w; dx <= w; dx++)
        for (let dz = -w; dz <= w; dz++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== w) continue
          const id = q + dx + nx * dz
          const v = this.get(
            id +
              (at.y < archFloor && below(((id % nx) - wx) * pitch, (Math.floor(id / nx) - wz) * pitch)
                ? layer
                : 0)
          )
          if (!v) continue
          const cost = gap(at, v) + 2 * Math.abs(at.y - v.y)
          if (cost < best && (!start || this.line(at, v, 0, true))) {
            best = cost
            choice = v
          }
        }
      if (choice && best < (w + 0.48) * pitch) return choice
    }
    return choice
  }
  // A toy behind a fence may have many approach points in one small yard.
  // Find all cells that can reach the goal. The bridge chooses its layer
  // from the source height, so check actual incoming links on both floors.
  isolated(goal, g) {
    const group = new Set([goal])
    const check = (id, to) => {
      const v = this.get(id)
      if (v && !group.has(v) && this.adjacent(v).includes(to)) group.add(v)
    }
    for (const v of group) {
      if (g[v.key] !== Infinity) return false
      if (group.size > probeSize || this.large.has(v)) {
        this.large.add(goal)
        return false
      }
      if (v.stone < 0) {
        for (const dir of dirs) {
          const i = (v.key % layer) + dir
          check(i, v)
          check(i + layer, v)
        }
      }
      // connect() records every jump in both directions.
      for (const n of this.hops.get(v.key) || []) group.add(n)
    }
    this.incoming = group
    return true
  }
  search(a, b) {
    if (!a || !b) return []
    // Keep only the last complete cut in each direction. No path enters
    // the incoming set from outside or leaves the exhausted forward set.
    if (this.incoming?.has(b) && !this.incoming.has(a)) return []
    if (this.outgoing?.[a.key] && !this.outgoing[b.key]) return []
    this.connect()
    return this.#walk(a, b, this.guide)
  }
  #walk(a, b, guide) {
    const target = b.key,
      open = (this.#open ??= new Frontier()),
      g = (this.#costs ??= new Float64Array(count + stones.length)).fill(Infinity),
      prev = (this.#parents ??= new Int32Array(g.length)),
      closed = (this.#closed ??= new Uint8Array(g.length)).fill(0)
    open.length = 0
    const offer = (v, n, hop) => {
      const key = n.key
      if (closed[key]) return
      const score = g[v.key] + stepPrice(v, n, hop)
      if (score < g[key]) {
        g[key] = score
        prev[key] = v.key
        open.push(n, score + gap(n, b) * priorityWeight)
      }
    }
    // Every other parent is written before its cell can enter this heap.
    prev[a.key] = -1
    g[a.key] = 0
    open.push(a, 0)
    let visits = 0,
      prune,
      reduced = false,
      ambiguous
    while (open.length) {
      const first = open.scores[0],
        v = open.pop(),
        i = v.key
      // A different heap shape can change which equal-cost parent wins.
      // When the tied group cannot be resolved independently, replay the old search.
      if (
        reduced &&
        !closed[i] &&
        open.length &&
        open.scores[0] === first &&
        conflicts(this, open, closed, v, g, b, (ambiguous ??= new Set()))
      )
        return this.#walk(a, b)
      if (i === target) {
        const path = []
        for (let j = target; j >= 0; j = prev[j]) {
          if (ambiguous?.has(j)) return this.#walk(a, b)
          path.push(this.get(j))
        }
        return path.reverse()
      }
      if (closed[i]) continue
      closed[i] = 1
      if (++visits === probeSize) {
        if (this.isolated(b, g)) return []
        prune = guide?.(a, b)
      }
      if (prune && prune(i, g[i])) {
        reduced = true
        continue
      }
      for (const n of this.adjacent(v)) offer(v, n, false)
      const hops = this.hops.get(i)
      if (hops) for (const n of hops) offer(v, n, true)
    }
    // A reduced frontier alone never proves disconnection.
    if (reduced) return this.#walk(a, b)
    // Exhaustion transfers this entire cut to search(), across future walks.
    this.outgoing = closed
    this.#closed = null
    return []
  }
  find(x, z, u, v, fromLevel = Infinity, toLevel = Infinity) {
    if (!Number.isFinite(x + z + u + v)) return []
    if (!movable(u, v)) [u, v] = bounded(u, v)
    const a = spot(x, z, center(x, z), fromLevel),
      b = spot(u, v, center(u, v), toLevel)
    const distance = gap(a, b)
    if (distance < 0.11 && Math.abs(a.y - b.y) < 0.3) return []
    // A wall on a distant click can save dozens of height samples too.
    if (this.line(a, b, undefined, false, distance > 8)) return [{ x: b.x, z: b.z, y: b.y }]
    if (a.stone >= 0 && a.stone === b.stone) return []
    const startStone =
      b.stone >= 0 && a.stone < 0 ? stones.findIndex(([cx, cz, r]) => dist(cx - x, cz - z) < r + 0.44) : -1
    const head = startStone >= 0 ? this.rocks[startStone] : this.closest(a, true),
      goal = this.closest(b)
    const raw = this.search(head, goal)
    if (!raw.length) return []
    if (head.stone < 0) raw.unshift(a)
    if (goal.stone < 0 && this.room(b.x, b.z, 0.02, -1, b.y) && this.line(goal, b, 0)) raw.push(b)
    const points = startStone >= 0 ? [{ x: head.x, z: head.z, y: head.y, hop: true }] : []
    for (let i = 0; i < raw.length - 1;) {
      let j = i + 1
      const at = raw[i],
        hop = at.stone >= 0 || raw[j].stone >= 0
      if (!hop) {
        for (; j + 1 < raw.length && raw[j + 1].stone < 0; j++);
        while (j > i + 1 && !this.line(at, raw[j], 0.086, !i, true)) j--
      }
      const q = raw[j]
      if (hop || gap(at, q) > 0.071) points.push({ x: q.x, z: q.z, y: q.y, hop })
      i = j
    }
    // Ground starts squeezed between the first two stones may have too
    // little room for a full step. Take the intended short hop directly.
    if (points[1]?.hop && gap(points[0], a) < 0.93 && gap(points[1], a) < 3.38) {
      const target = raw.find(q => q.x === points[1].x && q.z === points[1].z)
      if (target && this.interval({ ...a, key: -2 }, target)) points.shift()
    }
    return points
  }
}
