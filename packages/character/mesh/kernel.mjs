// The dense loops of the display mesh on 128 bit lanes: the subdivision of the
// cage, the blend of two poses, the normals with their bounds. Less than a
// kilobyte of WebAssembly is put together below, so the page stays one file.
//
// The subdivision keeps double precision and the order of every sum. Its
// result is the one of the plain loop in binding.mjs to the last bit, because
// the ground fit reads it and the next tick reads the ground fit. The blend
// and the normals only ever reach the screen and use single precision.
//
// Without SIMD, or without WebAssembly at all, there is no kernel and every
// caller keeps to its plain loop.
import { assemble, instantiate, leb, signed, simd, types } from './wasm.mjs'

// Offsets are known while the code is written, so they become immediates and no
// pointer has to be passed in.
const { i32, f32, v128 } = types
const get = i => [0x20, i],
  set = i => [0x21, i],
  int = n => [0x41, ...signed(n)],
  loop = [0x03, 0x40],
  end = [0x0b],
  add = [0x6a],
  mul = [0x6c],
  shl = [0x74]
const byte = at => [0x2d, 0, ...leb(at)],
  half = at => [0x2f, 1, ...leb(at)]
const load = at => simd(0x00, 2, ...leb(at)),
  loadSplat = at => simd(0x0a, 3, ...leb(at)),
  loadLow = at => simd(0x5d, 3, ...leb(at)),
  store = at => simd(0x0b, 2, ...leb(at)),
  storeLow = at => simd(0x5b, 2, ...leb(at), 0),
  storeOne = (at, lane) => simd(0x5a, 2, ...leb(at), lane)
const zero = simd(0x0c, ...Array(16).fill(0)),
  tiny = simd(0x0c, ...new Uint8Array(new Float32Array(4).fill(1e-30).buffer)),
  splat = simd(0x13),
  demote = simd(0x5e),
  promote = simd(0x5f)
const S = { sqrt: 0xe3, add: 0xe4, sub: 0xe5, mul: 0xe6, div: 0xe7, max: 0xe9, pmin: 0xea, pmax: 0xeb },
  D = { add: 0xf0, sub: 0xf1, mul: 0xf2, max: 0xf5 }
for (const set of [S, D]) for (const key in set) set[key] = simd(set[key])
// One register, its 32 bit lanes in a new order.
const lanes = (i, a, b, c, d) => [
  ...get(i),
  ...get(i),
  ...simd(0x0d, ...[a, b, c, d].flatMap(k => [4 * k, 4 * k + 1, 4 * k + 2, 4 * k + 3]))
]
const move = (i, by) => [...get(i), ...int(by), ...add, ...set(i)],
  // Closes a loop that runs until the counter has reached its limit.
  until = (i, limit) => [...get(i), ...limit, 0x47, 0x0d, 0, ...end]

// Rows are walked in order, their lengths and coefficients as bytes. The whole
// table holds only a few dozen different coefficients.
function subdivision(at) {
  const [out, last, row, column, shade, left, point, xy, z, w] = Array(10).keys()
  const collect = (sum, value) => [
    ...get(sum),
    ...get(point),
    ...value,
    ...get(w),
    ...D.mul,
    ...D.add,
    ...set(sum)
  ]
  return {
    params: [i32, i32],
    locals: [i32, i32, i32, i32, i32, v128, v128, v128],
    code: [
      ...int(at.rows),
      ...set(row),
      ...int(at.columns),
      ...set(column),
      ...int(at.palette),
      ...set(shade),
      ...loop,
      ...get(row),
      ...byte(0),
      ...set(left),
      ...zero,
      ...set(xy),
      ...zero,
      ...set(z),
      ...loop,
      // Columns count in coordinates, eight bytes each.
      ...get(column),
      ...half(0),
      ...int(3),
      ...shl,
      ...set(point),
      ...get(shade),
      ...byte(0),
      ...int(3),
      ...shl,
      ...loadSplat(at.weights),
      ...set(w),
      ...collect(xy, load(at.cage)),
      ...collect(z, loadLow(at.cage + 16)),
      ...move(column, 2),
      ...move(shade, 1),
      ...move(left, -1),
      ...until(left, int(0)),
      ...get(out),
      ...get(xy),
      ...demote,
      ...storeLow(0),
      ...get(out),
      ...get(z),
      ...demote,
      ...storeOne(8, 0),
      ...move(row, 1),
      ...move(out, 12),
      ...until(out, get(last))
    ]
  }
}
function blend(at) {
  const [a, b, t, i, low, by] = Array(6).keys()
  return {
    params: [i32, i32, f32],
    locals: [i32, v128, v128],
    code: [
      ...get(t),
      ...splat,
      ...set(by),
      ...loop,
      ...get(i),
      ...get(a),
      ...load(0),
      ...set(low),
      ...get(low),
      ...get(b),
      ...load(0),
      ...get(low),
      ...S.sub,
      ...get(by),
      ...S.mul,
      ...S.add,
      ...store(at.position),
      ...move(a, 16),
      ...move(b, 16),
      ...move(i, 16),
      // Whole registers, the last one ends in the padding.
      ...until(i, int((at.packed + 15) & ~15))
    ]
  }
}
// Area weighted like computeVertexNormals(). Bounds as in Box3 and Sphere, the
// radius in double precision, so picking sees the very same numbers.
function normals(at, corners, count) {
  const [i, a, b, c, p, A, u, v, n, low, high, far] = Array(12).keys()
  const corner = (id, k) => [...get(i), ...half(at.index + 2 * k), ...set(id)],
    position = id => [...get(id), ...int(12), ...mul, ...load(at.position)],
    address = id => [...get(id), ...int(4), ...shl],
    collect = id => [
      ...address(id),
      ...address(id),
      ...load(at.sums),
      ...get(n),
      ...S.add,
      ...store(at.sums)
    ],
    // Distance to the centre, squared, in the first lane. The halves of a
    // point go through one after the other: x and y, then z.
    part = (from, centre) => [
      ...from,
      ...promote,
      ...get(centre),
      ...D.sub,
      ...set(u),
      ...get(u),
      ...get(u),
      ...D.mul
    ]
  const middle = [...D.add, ...simd(0x0c, ...new Uint8Array(new Float64Array(2).fill(0.5).buffer)), ...D.mul]
  return {
    params: [],
    locals: [i32, i32, i32, i32, i32, v128, v128, v128, v128, v128, v128, v128],
    code: [
      ...int(at.sums),
      ...int(0),
      ...int(16 * count),
      ...[0xfc, 11, 0],
      ...loop,
      ...corner(a, 0),
      ...corner(b, 1),
      ...corner(c, 2),
      ...position(a),
      ...set(A),
      ...position(b),
      ...get(A),
      ...S.sub,
      ...set(u),
      ...position(c),
      ...get(A),
      ...S.sub,
      ...set(v),
      // The cross product in the order z, x, y. Its last shuffle can wait
      // until all faces round a point are summed.
      ...get(u),
      ...lanes(v, 1, 2, 0, 3),
      ...S.mul,
      ...lanes(u, 1, 2, 0, 3),
      ...get(v),
      ...S.mul,
      ...S.sub,
      ...set(n),
      ...collect(a),
      ...collect(b),
      ...collect(c),
      ...move(i, 6),
      ...until(i, int(2 * corners)),
      ...int(0),
      ...set(i),
      ...int(0),
      ...load(at.position),
      ...set(low),
      ...get(low),
      ...set(high),
      ...loop,
      ...get(i),
      ...load(at.sums),
      ...set(n),
      ...get(n),
      ...get(n),
      ...S.mul,
      ...set(u),
      ...get(u),
      ...lanes(u, 1, 1, 1, 1),
      ...S.add,
      ...lanes(u, 2, 2, 2, 2),
      ...S.add,
      ...S.sqrt,
      ...set(u),
      // A point without area keeps a zero normal instead of a division by it.
      ...get(n),
      ...lanes(u, 0, 0, 0, 0),
      ...tiny,
      ...S.max,
      ...S.div,
      ...set(n),
      ...lanes(n, 1, 2, 0, 3),
      ...set(n),
      ...get(p),
      ...get(n),
      ...storeLow(at.normal),
      ...get(p),
      ...get(n),
      ...storeOne(at.normal + 8, 2),
      ...get(p),
      ...load(at.position),
      ...set(A),
      ...get(low),
      ...get(A),
      ...S.pmin,
      ...set(low),
      ...get(high),
      ...get(A),
      ...S.pmax,
      ...set(high),
      ...move(i, 16),
      ...move(p, 12),
      ...until(p, int(12 * count)),
      ...int(0),
      ...get(low),
      ...store(at.bounds),
      ...int(0),
      ...get(high),
      ...store(at.bounds + 16),
      // From here on v and n hold the centre.
      ...get(low),
      ...promote,
      ...get(high),
      ...promote,
      ...middle,
      ...set(v),
      ...lanes(low, 2, 2, 2, 2),
      ...promote,
      ...lanes(high, 2, 2, 2, 2),
      ...promote,
      ...middle,
      ...set(n),
      ...int(0),
      ...set(p),
      ...loop,
      ...get(p),
      ...load(at.position),
      ...set(A),
      ...part(get(A), v),
      ...set(low),
      ...get(low),
      ...lanes(low, 2, 3, 2, 3),
      ...D.add,
      ...part(lanes(A, 2, 2, 2, 2), n),
      ...D.add,
      ...get(far),
      ...D.max,
      ...set(far),
      ...move(p, 12),
      ...until(p, int(12 * count)),
      ...int(0),
      ...get(far),
      ...storeLow(at.bounds + 32)
    ]
  }
}

const kernels = new WeakMap(),
  surfaces = new WeakMap()
export const kernelOf = K => kernels.get(K) ?? null
// The kernel whose own display arrays a geometry carries, if any. A clone of
// the geometry has arrays of its own and is none of its business.
export function kernelBehind(position, normal) {
  const kernel = surfaces.get(position)
  return kernel?.normal === normal ? kernel : null
}
// One kernel for a cage and the triangles of its display mesh. The arrays it
// hands out live in its own memory: write a pose there, or upload from there,
// without another copy.
export function makeKernel(K, triangles) {
  if (kernels.has(K)) return kernels.get(K)
  if (typeof WebAssembly === 'undefined') return null
  const { renderOffsets: offsets, renderColumns: columns, renderWeights: weights } = K
  const count = offsets.length - 1,
    values = [...new Set(weights)],
    longest = offsets.reduce((most, to, i) => Math.max(most, i ? to - offsets[i - 1] : 0), 0),
    shortest = offsets.reduce((least, to, i) => Math.min(least, i ? to - offsets[i - 1] : Infinity), Infinity)
  if (values.length > 256 || longest > 255 || shortest < 1 || count > 65536 || 3 * K.controls.length > 65536)
    return null
  // The last lane of the last point reads past its array. Leave room for that.
  let size = 0
  const room = bytes => {
    const at = size
    size += (bytes + 31) & ~15
    return at
  }
  const packed = 12 * count
  const at = {
    packed,
    bounds: room(48),
    weights: room(8 * values.length),
    cage: room(24 * K.controls.length),
    position: room(packed),
    normal: room(packed),
    sums: room(16 * count),
    poses: [room(packed), room(packed)],
    rows: room(count),
    columns: room(2 * columns.length),
    palette: room(weights.length),
    index: room(2 * triangles.length)
  }
  const code = assemble(
    { subdivide: subdivision(at), blend: blend(at), normals: normals(at, triangles.length, count) },
    Math.ceil(size / 65536)
  )
  const run = instantiate(code)
  if (!run) return null
  const { buffer } = run.memory,
    points = from => new Float32Array(buffer, from, 3 * count)
  const cage = new Float64Array(buffer, at.cage, 3 * K.controls.length),
    order = new Map(values.map((value, i) => [value, i]))
  new Float64Array(buffer, at.weights, values.length).set(values)
  new Uint8Array(buffer, at.rows, count).set(offsets.slice(1).map((to, i) => to - offsets[i]))
  new Uint16Array(buffer, at.columns, columns.length).set(columns.map(i => 3 * i))
  new Uint8Array(buffer, at.palette, weights.length).set(weights.map(value => order.get(value)))
  new Uint16Array(buffer, at.index, triangles.length).set(triangles)
  const spare = points(at.sums)
  const kernel = {
    position: points(at.position),
    normal: points(at.normal),
    poses: at.poses.map(points),
    // Least and greatest corner, a lane of padding after each.
    bounds: new Float32Array(buffer, at.bounds, 8),
    reach: new Float64Array(buffer, at.bounds + 32, 1),
    bytes: buffer.byteLength,
    code: code.length,
    subdivide(controls, out) {
      cage.set(controls)
      // The sums of the normals are free between two frames.
      const own = out.buffer === buffer,
        to = own ? out.byteOffset : at.sums
      run.subdivide(to, to + packed)
      if (!own) out.set(spare)
      return out
    },
    blend(a, b, t) {
      run.blend(a.byteOffset, b.byteOffset, t)
    },
    normals: run.normals
  }
  kernels.set(K, kernel)
  surfaces.set(kernel.position, kernel)
  return kernel
}
