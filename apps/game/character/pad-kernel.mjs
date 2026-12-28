// A contact probe uses the unrounded skin. Evaluate the same rows as the
// final subdivision, but in doubles, before the pads have been corrected.
// The terrain, load and stance tests still run in vertex order in PadContact.
import { assemble, define, f64, f64x2, flow, i32, instantiate } from '#character/mesh/wasm.mjs'

const int = i32.const

// Keep the order of the sums, including the initial +0. The column and
// weight indices share a four-byte entry. The two halves address a
// coordinate (in doubles) and a palette entry (in bytes) respectively.
function row(at, get, set, step) {
  return [
    ...set('xy', f64x2.splat(f64.const(0))),
    ...set('z', f64.const(0)),
    ...flow.loop(
      set('point', i32.shl(i32.half(get.column, at.entries), int(3))),
      set('w', f64.load(i32.half(get.column, at.entries + 2), at.weights)),
      set('xy', f64x2.add(get.xy, f64x2.mul(f64x2.load(get.point), f64x2.splat(get.w)))),
      set('z', f64.add(get.z, f64.mul(f64.load(get.point, 16), get.w))),
      flow.jump(0, i32.lt(step('column', 4), get.end))
    ),
    ...f64x2.store(get.out, get.xy, at.points),
    ...f64.store(get.out, get.z, at.points + 16)
  ]
}
const scratch = {
  vertex: 'i32',
  column: 'i32',
  end: 'i32',
  point: 'i32',
  out: 'i32',
  xy: 'v128',
  z: 'f64',
  w: 'f64'
}

// Store only rows which pass both height tests, along with their
// original indices. A skipped row may leave stale coordinates beyond n.
function sample(at, count) {
  return define({ high: 'f64', cap: 'f64' }, ['i32'], { ...scratch, n: 'i32' }, (get, set, step) => [
    ...flow.loop(
      set('end', i32.load(get.vertex, at.ends + 4)),
      flow.block(
        flow.jump(0, f64.lt(get.high, f64.load(i32.load(get.vertex, at.first), 8))),
        row(at, get, set, step),
        flow.jump(0, f64.lt(get.cap, f64.load(get.out, at.points + 8))),
        i32.store(get.n, i32.shr(get.vertex, int(2)), at.rows),
        set('n', i32.add(get.n, int(4))),
        set('out', i32.add(get.out, int(24)))
      ),
      set('column', get.end),
      flow.jump(0, i32.lt(step('vertex', 4), int(4 * count)))
    ),
    ...i32.shr(get.n, int(2))
  ])
}

// By the time a sole is pinned, the legs may already have moved. Gather
// its own strip again from the current controls, without either height cut.
function sole(at) {
  return define({ last: 'i32' }, ['f64'], { ...scratch, index: 'i32', low: 'f64' }, (get, set, step) => [
    ...set('low', f64.const(10)),
    ...flow.loop(
      set('vertex', i32.shl(i32.load(get.index, at.rows), int(2))),
      set('column', i32.load(get.vertex, at.ends)),
      set('end', i32.load(get.vertex, at.ends + 4)),
      row(at, get, set, step),
      set('low', f64.min(get.low, f64.load(get.out, at.points + 8))),
      set('out', i32.add(get.out, int(24))),
      flow.jump(0, i32.lt(step('index', 4), get.last))
    ),
    ...get.low
  ])
}
export function makePadKernel({ o, u, a, first }, size) {
  if (
    typeof WebAssembly === 'undefined' ||
    !first.length ||
    !Number.isInteger(size) ||
    size <= 0 ||
    size > 65536 ||
    size % 3 ||
    o[0] !== 0 ||
    o.length !== first.length + 1 ||
    o[first.length] !== u.length ||
    u.length !== a.length
  )
    return null
  const palette = [...new Set(a)]
  if (palette.length > 8192) return null
  const count = first.length
  const at = { weights: 8 * size }
  at.points = at.weights + 8 * palette.length
  at.rows = at.points + 24 * count
  at.first = at.rows + 4 * count
  at.ends = at.first + 4 * count
  at.entries = at.ends + 4 * (count + 1)
  const run = instantiate(
    assemble({ sample: sample(at, count), sole: sole(at) }, Math.ceil((at.entries + 4 * u.length) / 65536))
  )
  if (!run) return null
  const buffer = run.memory.buffer,
    pts = new Float64Array(buffer, 0, size)
  const ends = new Uint32Array(buffer, at.ends, count + 1),
    main = new Uint32Array(buffer, at.first, count)
  for (let i = 0; i < count; i++) {
    if (!Number.isInteger(o[i + 1]) || o[i] >= o[i + 1]) return null
    if (!Number.isInteger(first[i]) || first[i] < 0 || first[i] + 2 >= size) return null
    ends[i + 1] = 4 * o[i + 1]
    main[i] = 8 * first[i]
  }
  new Float64Array(buffer, at.weights, palette.length).set(palette)
  const entries = new Uint16Array(buffer, at.entries, 2 * u.length)
  const ids = new Map(palette.map((w, i) => [w, 8 * i]))
  for (let i = 0; i < u.length; i++) {
    if (!Number.isInteger(u[i]) || u[i] < 0 || 3 * u[i] + 2 >= size) return null
    entries[2 * i] = 3 * u[i]
    entries[2 * i + 1] = ids.get(a[i])
  }
  const points = new Float64Array(buffer, at.points, 3 * count),
    rows = new Uint32Array(buffer, at.rows, count)
  // The four strips usually share one length. Reuse the view, never its contents.
  let strip = points
  return {
    points,
    rows,
    sample(ctrl, cap) {
      pts.set(ctrl)
      return run.sample(cap + 0.24, cap)
    },
    sole(ctrl, list, out) {
      if (!list.length) return 10
      pts.set(ctrl)
      rows.set(list)
      const low = run.sole(4 * list.length)
      if (strip.length !== 3 * list.length) strip = points.subarray(0, 3 * list.length)
      out.set(strip)
      return low
    }
  }
}
