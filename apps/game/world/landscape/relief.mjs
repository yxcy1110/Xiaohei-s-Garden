// The ground is a dense, even net, though most of the valley is close to flat.
// From one set of vertices this makes several coarser indices. A block of the
// net becomes a fan around its middle where every vertex that is left out
// stays within the tolerance. All levels keep every vertex on the outer edge
// of the tile, so neighbours of different levels meet without a gap.

import { BufferAttribute, BufferGeometry, Mesh } from '#three/three.module.js'
import { mobile } from '#game/mobile.mjs'
import { blur } from './sight.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { plant, stretch, Stretches } from './stretches.mjs'

// Height and normal error of each level, in units of the landscape. The first
// one serves everything near.
export const levels = [
  { rise: 0.02, turn: 0.07 },
  { rise: 0.06, turn: 0.14 },
  { rise: 0.15, turn: 0.3 }
]
// Desktops draw the original triangles close up. Allow a new index only
// when the error of its terrain would cover less than 0.4 screen pixels.
// The lighting also benefits from keeping the original Float32 normals.
export const desktopLevels = [
  { rise: 0.006, turn: 0.022 },
  { rise: 0.022, turn: 0.05 },
  { rise: 0.06, turn: 0.085 }
]
const detail = mobile ? levels : desktopLevels,
  rises = mobile ? levels.map(l => l.rise) : [0, ...desktopLevels.map(l => (l.rise * blur) / 0.4)],
  version = rises.map((_, i) => (mobile ? i + 1 : i))
// Half the side of the square around the cat where snow keeps its prints.
const prints = 10.5 * K,
  // Vertices in one mesh, as many as short indices reach.
  room = 65536

// Lays all tiles out as a few large meshes that are drawn in levels. A tile is
// a net of (I + 1) by (J + 1) vertices with `fixed` ones, and stands in column
// `a` and row `b`. Snow with prints in it still needs the whole net, so that
// index stays the one of the mesh, where the pointer reads it as well, and is
// only sent to the graphics card when it is drawn.
export function carpet(tiles, material, water, { focusAt, climateState }) {
  const rolls = [],
    dense = (t, o) => {
      const { x, z } = focusAt.value
      return climateState.value.y > 0 && Math.max(t[o] - x, x - t[o + 3], t[o + 2] - z, z - t[o + 5]) < prints
    }
  let left = 0
  for (const tile of tiles.sort((p, q) => along(p.a, p.b) - along(q.a, q.b))) {
    const { count } = tile.geometry.attributes.position
    if (count > left) {
      rolls.push([])
      left = room
    }
    left -= count
    rolls.at(-1).push(tile)
  }
  return rolls.map(list => {
    const { geometry, trees, ends, rest } = join(list, water),
      rows = new Stretches({
        trees,
        ends,
        rises,
        version,
        margin: 0.5
      })
    rows.dense = dense
    return stretch(new Mesh(geometry, material), rows, rest, false)
  })
}
// One geometry with the whole nets of all tiles in `list`, where every tile is
// a leaf. All levels follow each other in `rest`.
function join(list, water) {
  const nets = list.map(({ geometry: { index, attributes: a }, I, J, fixed }) =>
      relief(a.position.array, a.normal.array, index.array, I, J, fixed, water)
    ),
    sum = of => list.reduce((n, tile, i) => n + of(tile.geometry, i), 0),
    count = sum(g => g.attributes.position.count),
    position = new Float32Array(3 * count),
    normal = mobile ? new Int16Array(4 * count) : new Float32Array(3 * count),
    whole = new Uint16Array(sum(g => g.index.count)),
    rest = new Uint16Array(sum((_, i) => nets[i].index.length)),
    base = []
  let used = 0
  for (const { geometry: g } of list) {
    const { position: p, normal: n } = g.attributes
    position.set(p.array, 3 * used)
    if (mobile) {
      for (let i = 0; i < p.count; i++)
        for (let k = 0; k < 3; k++) normal[4 * (used + i) + k] = Math.round(n.array[3 * i + k] * 32767)
    } else normal.set(n.array, 3 * used)
    base.push(used)
    used += p.count
  }
  let at = 0
  const ends = [whole, ...detail.map(() => rest)].map((out, v) => {
    if (v < 2) at = 0
    const cuts = [at / 3]
    list.forEach(({ geometry: g }, i) => {
      const { index, starts } = nets[i],
        part = v ? index.subarray(starts[v - 1], starts[v]) : g.index.array
      for (let k = 0; k < part.length; k++) out[at++] = part[k] + base[i]
      cuts.push(at / 3)
    })
    return Uint32Array.from(cuts)
  })
  const geometry = new BufferGeometry()
    .setAttribute('position', new BufferAttribute(position, 3))
    .setAttribute('normal', new BufferAttribute(normal, mobile ? 4 : 3, mobile))
    .setIndex(new BufferAttribute(whole, 1))
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return { geometry, trees: [plant(position, whole, ends[0])], ends, rest }
}
// Number of a cell on the Hilbert curve through a square of 16 by 16. Cells
// that follow each other are neighbours, and a short piece is a compact patch.
function along(x, y) {
  let d = 0
  for (let s = 8; s; s >>= 1) {
    const a = +!!(x & s),
      b = +!!(y & s)
    d += s * s * ((3 * a) ^ b)
    if (!b) {
      if (a) {
        x = 15 - x
        y = 15 - y
      }
      ;[x, y] = [y, x]
    }
  }
  return d
}

// `position` and `normal` are the arrays of an (I + 1) by (J + 1) net, `index`
// its triangles as PlaneGeometry writes them, or fewer. A cell that lacks a
// triangle or touches a `fixed` vertex keeps what it has. Returns one index
// for all levels and where each begins.
export function relief(position, normal, index, I, J, fixed, water = -Infinity) {
  const row = I + 1,
    cells = new Uint8Array(I * J)
  // How many of its two triangles each cell has.
  for (let f = 0; f < index.length; f += 3) cells[cellOf(index, f, row)]++
  // Cells before (i, j) that may not merge, as a summed table.
  const stuck = new Uint16Array(row * (J + 1))
  for (let j = 0; j < J; j++)
    for (let i = 0, sum = 0; i < I; i++) {
      const a = i + row * j
      sum += +(cells[i + I * j] !== 2 || !!(fixed[a] | fixed[a + 1] | fixed[a + row] | fixed[a + row + 1]))
      stuck[a + row + 1] = stuck[a + 1] + sum
    }
  const nodes = []
  // The coarsest list of blocks is found first and refined for each level.
  function split(i0, j0, i1, j1) {
    const w = i1 - i0,
      h = j1 - j0,
      node = { i0, j0, i1, j1, level: 0, parts: null }
    nodes.push(node)
    if (w === 1 && h === 1) return node
    const free =
      w > 1 &&
      h > 1 &&
      !(stuck[i1 + row * j1] - stuck[i0 + row * j1] - stuck[i1 + row * j0] + stuck[i0 + row * j0])
    node.level = free ? need(position, normal, row, i0, j0, i1, j1, water) : detail.length
    if (!node.level) return node
    const i = (i0 + i1) >> 1,
      j = (j0 + j1) >> 1,
      xs = w > 1 ? [i0, i, i1] : [i0, i1],
      zs = h > 1 ? [j0, j, j1] : [j0, j1]
    node.parts = []
    for (let b = 1; b < zs.length; b++)
      for (let a = 1; a < xs.length; a++) node.parts.push(split(xs[a - 1], zs[b - 1], xs[a], zs[b]))
    return node
  }
  const root = split(0, 0, I, J),
    out = [],
    starts = [0]
  for (let level = 0; level < detail.length; level++) {
    const used = new Uint8Array(row * (J + 1)),
      blocks = []
    for (let i = 0; i <= I; i++) used[i] = used[i + row * J] = 1
    for (let j = 0; j <= J; j++) used[row * j] = used[row * j + I] = 1
    const visit = b => {
      if (b.parts && b.level > level) return b.parts.forEach(visit)
      blocks.push(b)
      used[b.i0 + row * b.j0] =
        used[b.i1 + row * b.j0] =
        used[b.i0 + row * b.j1] =
        used[b.i1 + row * b.j1] =
          1
    }
    visit(root)
    for (const { i0, j0, i1, j1 } of blocks) {
      if (i1 - i0 === 1 && j1 - j0 === 1) continue
      const middle = ((i0 + i1) >> 1) + row * ((j0 + j1) >> 1),
        first = i0 + row * j0
      let last = first
      const to = v => {
        if (!used[v]) return
        out.push(middle, last, v)
        last = v
      }
      for (let j = j0 + 1; j <= j1; j++) to(i0 + row * j)
      for (let i = i0 + 1; i <= i1; i++) to(i + row * j1)
      for (let j = j1 - 1; j >= j0; j--) to(i1 + row * j)
      for (let i = i1 - 1; i >= i0; i--) to(i + row * j0)
    }
    // Single cells keep their own triangles in their own order.
    const single = new Uint8Array(I * J)
    for (const { i0, j0, i1, j1 } of blocks) if (i1 - i0 === 1 && j1 - j0 === 1) single[i0 + I * j0] = 1
    for (let f = 0; f < index.length; f += 3)
      if (single[cellOf(index, f, row)]) out.push(index[f], index[f + 1], index[f + 2])
    starts.push(out.length)
  }
  return { index: new Uint16Array(out), starts }
}
function cellOf(index, f, row) {
  const a = index[f],
    b = index[f + 1],
    c = index[f + 2],
    i = Math.min(a % row, b % row, c % row),
    j = Math.min(Math.floor(a / row), Math.floor(b / row), Math.floor(c / row))
  return i + (row - 1) * j
}
// The first level whose tolerance holds for a fan over this block.
function need(position, normal, row, i0, j0, i1, j1, water) {
  const ci = (i0 + i1) >> 1,
    cj = (j0 + j1) >> 1,
    m = 3 * (ci + row * cj)
  let level = 0
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      // How far out of the middle, and which side the ray through it meets.
      const u = i < ci ? (ci - i) / (ci - i0) : (i - ci) / (i1 - ci),
        v = j < cj ? (cj - j) / (cj - j0) : (j - cj) / (j1 - cj),
        t = Math.max(u, v)
      if (!t) continue
      let a, b, s
      if (u >= v) {
        const side = i < ci ? i0 : i1
        s = ((j - cj) / t + cj - j0) / (j1 - j0)
        a = 3 * (side + row * j0)
        b = 3 * (side + row * j1)
      } else {
        const side = j < cj ? j0 : j1
        s = ((i - ci) / t + ci - i0) / (i1 - i0)
        a = 3 * (i0 + row * side)
        b = 3 * (i1 + row * side)
      }
      const o = 3 * (i + row * j),
        wa = t * (1 - s),
        wb = t * s,
        wm = 1 - t,
        y = position[o + 1]
      let rise = Math.abs(y - wm * position[m + 1] - wa * position[a + 1] - wb * position[b + 1])
      // The water line runs far for a small change of height. The bed below
      // is only seen through the waves.
      if (Math.abs(y - water) < 0.5) rise *= 3
      else if (mobile && y < water) rise /= 3
      const turn = Math.max(
        Math.abs(normal[o] - wm * normal[m] - wa * normal[a] - wb * normal[b]),
        Math.abs(normal[o + 1] - wm * normal[m + 1] - wa * normal[a + 1] - wb * normal[b + 1]),
        Math.abs(normal[o + 2] - wm * normal[m + 2] - wa * normal[a + 2] - wb * normal[b + 2])
      )
      while (rise > detail[level].rise || turn > detail[level].turn)
        if (++level === detail.length) return level
    }
  return level
}
