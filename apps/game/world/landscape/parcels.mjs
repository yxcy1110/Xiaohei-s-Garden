// A house, a bridge or the whole rim of the tray is one mesh each. Three can
// only draw such a mesh completely or not at all, so every triangle around the
// island is sent three times a frame: for the page, the pond and the shadows.
// Here the faces of a mesh are sorted into nearby groups once, and thinned out
// for the distance. stretches.mjs then draws what a pass can see of them.
import { mobile } from '#game/mobile.mjs'
import { nets, thin } from './sparse.mjs'
import { plant, stretch, Stretches } from './stretches.mjs'

const leafSize = 768,
  // Faces of the second kind never cast a shadow.
  kinds = 2
// How far the surface, its normals and its colours may be off in the sparser
// indices, and the area below which a net is left out. The first of them is
// the full one.
export const sparse = [
  { rise: 0 },
  { rise: 0.07, normal: 0.4, tone: 0.25, speck: 0 },
  { rise: 0.2, normal: 0.6, tone: 0.4, speck: 0.024 }
]
// A sparser index has to save this share of the faces to be worth its memory.
const gain = 0.16
// Nets that reach further than this are cut into single faces, which always
// stay as they are: two parts of one surface must not come apart.
const broad = 30

const spread = v => {
  v = (v | (v << 16)) & 0x030000ff
  v = (v | (v << 8)) & 0x0300f00f
  v = (v | (v << 4)) & 0x030c30c3
  return (v | (v << 2)) & 0x09249249
}
// Rank of every piece along a Morton curve through equal cells. The sort is
// stable, so within a cell the original order remains.
function ranks(mid) {
  const count = mid.length / 3,
    lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity],
    keys = new Uint32Array(count)
  for (let i = 0; i < mid.length; i++) {
    if (mid[i] < lo[i % 3]) lo[i % 3] = mid[i]
    if (mid[i] > hi[i % 3]) hi[i % 3] = mid[i]
  }
  const s = 1023 / (Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1)
  for (let i = 0; i < count; i++)
    keys[i] =
      (spread((mid[3 * i] - lo[0]) * s) |
        (spread((mid[3 * i + 1] - lo[1]) * s) << 1) |
        (spread((mid[3 * i + 2] - lo[2]) * s) << 2)) >>>
      0
  let from = new Uint32Array(count).map((_, i) => i),
    to = new Uint32Array(count)
  for (const shift of [0, 10, 20]) {
    const at = new Uint32Array(1025)
    for (let i = 0; i < count; i++) at[((keys[i] >>> shift) & 1023) + 1]++
    for (let i = 0; i < 1024; i++) at[i + 1] += at[i]
    for (let i = 0; i < count; i++) to[at[(keys[from[i]] >>> shift) & 1023]++] = from[i]
    ;[from, to] = [to, from]
  }
  for (let i = 0; i < count; i++) to[from[i]] = i
  return to
}
// Half the area of a face, given where its vertices begin.
function half(p, a, b, c) {
  const ux = p[b] - p[a],
    uy = p[b + 1] - p[a + 1],
    uz = p[b + 2] - p[a + 2],
    vx = p[c] - p[a],
    vy = p[c + 1] - p[a + 1],
    vz = p[c + 2] - p[a + 2],
    x = uy * vz - uz * vy,
    y = uz * vx - ux * vz,
    z = ux * vy - uy * vx
  return Math.sqrt(x * x + y * y + z * z) / 4
}
// Whether a net is short enough to be thinned out as a whole.
function compact({ rows, cells, ring }, position) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity]
  for (const r of rows)
    for (let i = r < 0 || ring ? 1 : 0; i <= (r < 0 ? 1 : cells); i++)
      for (let k = 0, v = 3 * (r < 0 ? ~r : r + i - ring); k < 3; k++) {
        const w = position[v + k]
        if (w < lo[k]) lo[k] = w
        if (w > hi[k]) hi[k] = w
      }
  return Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) < broad
}

// Sorts the index of a geometry in place. Returns its leaves and one index
// with all sparser versions.
function sort(geometry, { unlit = null, specks = true }) {
  const whole = geometry.index.array,
    position = geometry.attributes.position.array,
    { list, owner } = nets(whole),
    faces = whole.length / 3
  // Every net and every loose face is a piece. Find the middle of each.
  const small = list.map(n => n.rows && compact(n, position)),
    slot = new Int32Array(list.length).fill(-1),
    piece = new Int32Array(faces)
  let pieces = 0
  for (let i = 0; i < list.length; i++) if (small[i]) slot[i] = pieces++
  const woven = pieces
  for (let f = 0; f < faces; f++) piece[f] = owner[f] >= 0 && slot[owner[f]] >= 0 ? slot[owner[f]] : pieces++
  const mid = new Float32Array(3 * pieces),
    share = new Uint32Array(pieces),
    // As seen from one side.
    area = new Float32Array(woven)
  let loose = 0
  for (let f = 0; f < faces; f++) {
    const o = piece[f],
      a = 3 * whole[3 * f],
      b = 3 * whole[3 * f + 1],
      c = 3 * whole[3 * f + 2]
    share[o]++
    for (let k = 0; k < 3; k++) mid[3 * o + k] += position[a + k] + position[b + k] + position[c + k]
    if (o >= woven) loose++
    else area[o] += half(position, a, b, c)
  }
  for (let i = 0; i < mid.length; i++) mid[i] /= 3 * share[(i / 3) | 0]
  const rank = ranks(mid)
  // The same pieces with fewer rows and columns and the loose faces as is.
  const versions = [{ index: whole.slice(), piece }]
  // Which of the versions every level draws.
  const version = sparse.map((s, level) => {
    if (!level) return 0
    const marks = Object.entries(geometry.attributes).flatMap(([name, a]) => {
        if (!/^(normal|tone|info|tint|hue|color|skin)$/.test(name)) return []
        const unit = !a.normalized
          ? 1
          : a.array instanceof Int8Array
            ? 127
            : 2 ** (8 * a.array.BYTES_PER_ELEMENT) - 1
        return [[a.array, a.itemSize, unit * (name === 'normal' ? s.normal : s.tone)]]
      }),
      out = new whole.constructor(3 * faces),
      from = new Int32Array(faces)
    let n = 0
    for (let i = 0; i < list.length; i++) {
      if (slot[i] < 0 || (specks && area[slot[i]] < s.speck)) continue
      const next = thin(list[i], position, marks, s.rise, out, 3 * n) / 3
      from.fill(slot[i], n, next)
      n = next
    }
    if (n + loose > (1 - gain) * versions.at(-1).piece.length) return versions.length - 1
    for (let f = 0; f < faces; f++)
      if (piece[f] >= woven) {
        for (let k = 0; k < 3; k++) out[3 * n + k] = whole[3 * f + k]
        from[n++] = piece[f]
      }
    return versions.push({ index: out, piece: from.subarray(0, n) }) - 1
  })
  // Sorted by kind, then by rank. `at` is where each rank of a kind begins.
  // The sparser versions follow each other in one index of their own.
  const base = [0, 0]
  for (let i = 1; i < versions.length; i++) base.push(base[i] + versions[i].piece.length)
  const rest = new whole.constructor(3 * base[versions.length])
  const at = versions.map(({ index, piece }, i) => {
    const target = i ? rest : whole,
      n = piece.length,
      key = new Uint32Array(n),
      begin = new Uint32Array(kinds * pieces + 1)
    for (let f = 0; f < n; f++) {
      key[f] = (unlit?.(index[3 * f]) ? pieces : 0) + rank[piece[f]]
      begin[key[f] + 1]++
    }
    begin[0] = base[i]
    for (let i = 0; i < kinds * pieces; i++) begin[i + 1] += begin[i]
    const next = begin.slice()
    for (let f = 0; f < n; f++) {
      const o = 3 * next[key[f]]++
      for (let k = 0; k < 3; k++) target[o + k] = index[3 * f + k]
    }
    return begin
  })
  // Whole pieces fill a leaf. The leaves of all versions hold the same ones.
  const cuts = [0],
    until = []
  for (let kind = 0; kind < kinds; kind++) {
    const last = (kind + 1) * pieces,
      before = cuts.length
    for (let r = kind * pieces; r < last; r++)
      if (at[0][r + 1] - at[0][cuts.at(-1)] >= leafSize) cuts.push(r + 1)
    if (at[0][last] > at[0][cuts.at(-1)]) cuts.push(last)
    else if (cuts.length > before) cuts[cuts.length - 1] = last
    until.push(cuts.length - 1)
  }
  const ends = at.map(begin => Uint32Array.from(cuts, r => begin[r])),
    trees = until.map((to, kind) => plant(position, whole, ends[0], kind ? until[kind - 1] : 0, to))
  return { trees, ends, version, rest }
}

// Draws `mesh` in stretches from now on. `margin` covers what the vertex shader
// moves. `unlit` tells the vertices of faces without a shadow. `specks` lets
// nets go that are tiny from afar, but not where many of them make up one thing.
export function parcel(mesh, { margin = 0.5, ...options } = {}) {
  if (!mobile) {
    // The roof tiles and rails overlap as they fade to let the camera pass.
    // Cull consecutive spans of the original index, without sorting faces.
    const { index, attributes } = mesh.geometry,
      faces = index.count / 3,
      ends = Uint32Array.from({ length: Math.ceil(faces / leafSize) + 1 }, (_, i) =>
        Math.min(i * leafSize, faces)
      ),
      tree = plant(attributes.position.array, index.array, ends)
    return stretch(mesh, new Stretches({ trees: [tree], ends: [ends], rises: [0], version: [0], margin }))
  }
  const { rest, ...leaves } = sort(mesh.geometry, options)
  return stretch(mesh, new Stretches({ ...leaves, rises: sparse.map(s => s.rise), margin }), rest)
}
