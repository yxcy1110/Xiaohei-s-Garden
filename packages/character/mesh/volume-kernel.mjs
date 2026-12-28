// The volume projection of barrier.mjs for the whole body, compiled. The rig of
// the pose worker keeps xPose in the memory of this kernel, so nothing has to
// be copied for a call.
//
// This is a second edition of the same algorithm and not a variation on it. The
// cells come in the same order, the sums as well, with the same tolerance, and
// doubles round alike in both. Every coordinate agrees to the last bit. Whoever
// changes barrier.mjs changes this file too. The names in the comments are the
// ones used there. tests/unit/hand-projection.test.mjs holds the two together.
//
// Everything unusual is left to barrier.mjs: a mask of vertices, coordinates in
// another array, single precision. Without WebAssembly or SIMD there is no
// kernel at all, and the rig keeps to barrier.mjs throughout.
import { makeHeadPasses } from './body-head.mjs'
import { makeBodyPasses } from './body-kernel.mjs'
import { makeFairing } from './fairing-kernel.mjs'
import { makeSkinPasses } from './skin-kernel.mjs'
import { around, projectCells } from './barrier.mjs'
import { assemble, define, f64, f64x2, flow, i32, i64, instantiate } from './wasm.mjs'

const axes = ['x', 'y', 'z'],
  corners = ['a', 'b', 'c', 'd'],
  place = { x: 0, y: 8, z: 16 },
  int = i32.const,
  num = f64.const,
  sum = list => list.reduce((s, v) => f64.add(s, v))
const locals = (type, names) => Object.fromEntries(names.map(name => [name, type]))

// six(): p is the corner a, u, v and w are the edges to b, c and d. For single
// cells and for two at a time, whose locals end in 2.
const edgeNames = end => ['p', 'u', 'v', 'w'].flatMap(n => axes.map(k => n + k + end))
const edges = (math, set, get, read, end = '') => [
  ...axes.flatMap(k => set('p' + k + end, read('a', k))),
  ...['u', 'v', 'w'].flatMap((n, i) =>
    axes.flatMap(k => set(n + k + end, math.sub(read(corners[i + 1], k), get['p' + k + end])))
  )
]
const cross = (math, get, p, q, k, end = '') => {
  const [m, n] = { x: ['y', 'z'], y: ['z', 'x'], z: ['x', 'y'] }[k]
  return math.sub(math.mul(get[p + m + end], get[q + n + end]), math.mul(get[p + n + end], get[q + m + end]))
}
const volume = (math, get, end = '') =>
  axes
    .map(k => math.mul(get['u' + k + end], cross(math, get, 'v', 'w', k, end)))
    .reduce((s, v) => math.add(s, v))
const component = get => (corner, k) => f64.load(get[corner], place[k])

// The second half of settle(), for a cell out of its bounds. The gap is goal
// minus volume, there also called sign.
const settle = () =>
  define(
    { ...locals('i32', corners), gap: 'f64', art: 'i32' },
    [],
    locals('f64', [
      ...edgeNames(''),
      // The gradient of each corner, ax to dz, how far it is from the ground,
      // ma to md, and its height share A to D.
      ...corners.flatMap(n => [...axes.map(k => n + k), 'm' + n, n.toUpperCase()]),
      'h'
    ]),
    (get, set) => {
      const square = v => f64.mul(v, v),
        moved = (n, k, by) => f64.add(f64.load(get[n], place[k]), by),
        write = (n, k, value) => f64.store(get[n], value, place[k])
      return [
        ...edges(f64, set, get, component(get)),
        // b = v × w, c = w × u, d = u × v, a = -b - c - d
        ...axes.flatMap(k => [
          ...set('b' + k, cross(f64, get, 'v', 'w', k)),
          ...set('c' + k, cross(f64, get, 'w', 'u', k)),
          ...set('d' + k, cross(f64, get, 'u', 'v', k)),
          ...set('a' + k, f64.sub(f64.sub(f64.neg(get['b' + k]), get['c' + k]), get['d' + k]))
        ]),
        // ma = min(1, max(0, x[a + 1] * 24))
        ...corners.flatMap(n =>
          set('m' + n, f64.min(num(1), f64.max(num(0), f64.mul(f64.load(get[n], place.y), num(24)))))
        ),
        ...flow.when(
          get.art,
          [
            // A = ay * gap < 0 ? ay * ma : ay
            ...corners.flatMap(n => {
              const y = get[n + 'y']
              return set(
                n.toUpperCase(),
                flow.select(f64.mul(y, get['m' + n]), y, f64.lt(f64.mul(y, get.gap), num(0)))
              )
            }),
            // h = gap / (ax * ax + ay * A + az * az + bx * bx + … + dz * dz + 1e-14)
            ...set(
              'h',
              f64.div(
                get.gap,
                f64.add(
                  sum(
                    corners.flatMap(n => [
                      square(get[n + 'x']),
                      f64.mul(get[n + 'y'], get[n.toUpperCase()]),
                      square(get[n + 'z'])
                    ])
                  ),
                  num(1e-14)
                )
              )
            ),
            // x[a] += ax * h, x[a + 1] = max(0, x[a + 1] + A * h), x[a + 2] += az * h
            ...corners.flatMap(n => [
              ...write(n, 'x', moved(n, 'x', f64.mul(get[n + 'x'], get.h))),
              ...write(n, 'y', f64.max(num(0), moved(n, 'y', f64.mul(get[n.toUpperCase()], get.h)))),
              ...write(n, 'z', moved(n, 'z', f64.mul(get[n + 'z'], get.h)))
            ])
          ],
          [
            // Here h is alpha = gap / (ma * (ax * ax + ay * ay + az * az) + … + 1e-18)
            ...set(
              'h',
              f64.div(
                get.gap,
                f64.add(
                  sum(corners.map(n => f64.mul(get['m' + n], sum(axes.map(k => square(get[n + k])))))),
                  num(1e-18)
                )
              )
            ),
            // x[a] += ax * ma * alpha, from the left, and so on
            ...corners.flatMap(n =>
              axes.flatMap(k => write(n, k, moved(n, k, f64.mul(f64.mul(get[n + k], get['m' + n]), get.h))))
            )
          ]
        )
      ]
    }
  )
// A corner is known by the byte offset of its coordinates. Tables with four
// bytes per coordinate are read at half of it.
const half = v => i32.shr(v, int(1))
// mark(): 64 cells to a word instead of 32.
const mark = at =>
  define({ v: 'i32' }, [], { ...locals('i32', ['k', 'end', 'l', 'word']), bit: 'i64' }, (get, set, step) => {
    const add = list => i64.store(get.word, i64.or(i64.load(get.word, list), get.bit), list)
    return [
      ...set('k', i32.shl(i32.load(half(get.v), at.first), int(1))),
      ...set('end', i32.shl(i32.load(half(get.v), at.first + 12), int(1))),
      ...flow.loop(
        ...set('l', i32.half(get.k, at.cells)),
        ...set('word', i32.shl(i32.shr(get.l, int(6)), int(3))),
        ...set('bit', i64.shl(i64.const(1), i64.extend(get.l))),
        ...add(at.now),
        ...add(at.next),
        ...flow.jump(0, i32.lt(step('k', 2), get.end))
      )
    ]
  })
// projectCells(), and the order of the functions in the module.
const SETTLE = 0,
  MARK = 1
const project = (at, size, length) =>
  define(
    { passes: 'i32', limit: 'f64', ceiling: 'f64', art: 'i32' },
    ['i32'],
    {
      ...locals('i32', [...corners, 'l', 'j', 'word', 'pass', 'n', 'last', 'count', 'table', 'done']),
      ...locals('f64', [...edgeNames(''), 'volume', 'low', 'high']),
      ...locals('v128', [...edgeNames('2'), 'volume2', 'rest2']),
      bits: 'i64'
    },
    (get, set, step) => {
      const words = int(8 * ((size + 63) >> 6)),
        every = list => list.reduce((s, v) => i32.and(s, v)),
        changed = n => i32.load(half(get[n]), at.changed),
        stamp = n => i32.store(half(get[n]), i32.add(get.pass, int(1)), at.changed)
      // Both tables of a cell have eight bytes per row.
      const fetch = [
        ...set('j', i32.shl(get.l, int(3))),
        ...corners.flatMap((n, k) => set(n, i32.half(get.j, at.corners + 2 * k)))
      ]
      // within(), and the volume is kept for ratio().
      const within = [
        ...set('low', f64.mul(get.limit, f64.load(get.j, at.neutral))),
        ...set('high', f64.mul(get.ceiling, f64.load(get.j, at.neutral))),
        ...edges(f64, set, get, component(get)),
        ...set('volume', volume(f64, get)),
        ...f64.store(get.j, get.volume, at.volumes),
        ...every([
          f64.ge(get.volume, f64.sub(get.low, num(1e-11))),
          f64.le(get.volume, f64.add(get.high, num(1e-11)))
        ])
      ]
      const correct = [
        ...flow.call(
          SETTLE,
          ...corners.map(n => get[n]),
          f64.sub(flow.select(get.low, get.high, f64.lt(get.volume, get.low)), get.volume),
          get.art
        ),
        ...set('n', i32.add(get.n, int(1)))
      ]
      // One cell of a walk over all of them.
      const visit = [
        ...fetch,
        ...flow.block(
          ...flow.jump(0, every(corners.map(n => i32.lt(changed(n), get.pass)))),
          ...flow.jump(0, within),
          ...corners.flatMap(stamp),
          ...correct
        )
      ]
      // In the first pass every cell is due and most are within their bounds.
      // Look at two at a time, and at each on its own only if one of them fails.
      const read = (n, k) => {
        const corner = i32.half(get.j, at.corners + 2 * corners.indexOf(n)),
          next = i32.half(get.j, at.corners + 8 + 2 * corners.indexOf(n))
        return f64x2.gather(corner, next, place[k])
      }
      const bound = (by, slack) => slack(f64x2.mul(f64x2.splat(by), get.rest2), f64x2.splat(num(1e-11)))
      const pairs = flow.loop(
        ...set('j', i32.shl(get.l, int(3))),
        ...edges(f64x2, set, get, read, '2'),
        ...set('volume2', volume(f64x2, get, '2')),
        ...set('rest2', f64x2.load(get.j, at.neutral)),
        ...f64x2.store(get.j, get.volume2, at.volumes),
        ...flow.when(
          f64x2.both(
            f64x2.ge(get.volume2, bound(get.limit, f64x2.sub)),
            f64x2.le(get.volume2, bound(get.ceiling, f64x2.add))
          ),
          set('l', i32.add(get.l, int(2))),
          flow.loop(...visit, ...flow.jump(0, i32.and(step('l', 1), int(1))))
        ),
        ...flow.jump(0, i32.lt(get.l, int(size & ~1)))
      )
      const walk = [
        ...set('table', int(0)),
        ...set('l', int(0)),
        ...flow.when(i32.eqz(get.pass), pairs),
        ...flow.block(
          ...flow.loop(
            ...flow.jump(1, i32.ge(get.l, int(size))),
            ...visit,
            ...set('l', i32.add(get.l, int(1))),
            ...flow.jump(0)
          )
        )
      ]
      // Only the marked cells. A correction marks more of them on the way.
      const sparse = [
        ...flow.when(i32.eqz(get.table), [
          ...set('table', int(1)),
          ...flow.zero(int(at.next), words),
          ...set('a', int(0)),
          ...flow.loop(
            ...flow.when(i32.eq(changed('a'), get.pass), flow.call(MARK, get.a)),
            ...flow.jump(0, i32.lt(step('a', 24), int(8 * length)))
          )
        ]),
        ...flow.copy(int(at.now), int(at.next), words),
        ...flow.zero(int(at.next), words),
        ...set('word', int(0)),
        ...flow.loop(
          ...flow.block(
            ...flow.loop(
              ...set('bits', i64.load(get.word, at.now)),
              ...flow.jump(1, i64.eqz(get.bits)),
              ...set('l', i32.add(i32.shl(get.word, int(3)), i32.wrap(i64.ctz(get.bits)))),
              ...fetch,
              ...flow.when(i32.eqz(within), [
                ...correct,
                ...corners.flatMap(n =>
                  flow.when(i32.le(changed(n), get.pass), [...stamp(n), ...flow.call(MARK, get[n])])
                )
              ]),
              // The pass has gone by the cells up to this one.
              ...i64.store(
                get.word,
                i64.and(i64.load(get.word, at.now), i64.shl(i64.const(-2), i64.extend(get.l))),
                at.now
              ),
              ...flow.jump(0)
            )
          ),
          ...flow.jump(0, i32.lt(step('word', 8), words))
        )
      ]
      return [
        ...flow.zero(int(at.changed), int(4 * length)),
        ...flow.block(
          ...flow.loop(
            ...flow.jump(1, i32.ge(get.pass, get.passes)),
            ...set('n', int(0)),
            ...flow.when(
              every([i32.lt(int(0), get.pass), i32.lt(i32.mul(int(48), get.last), int(size))]),
              sparse,
              walk
            ),
            ...set('count', i32.add(get.count, get.n)),
            ...set('done', i32.eqz(get.n)),
            ...flow.jump(1, get.done),
            ...set('last', get.n),
            ...set('pass', i32.add(get.pass, int(1))),
            ...flow.jump(0)
          )
        ),
        ...i32.store(int(at.settled), get.done),
        ...get.count
      ]
    }
  )
// The total of volume(), in its order. From the kept volumes unless the points
// have moved since.
const total = (at, size) =>
  define(
    { moved: 'i32' },
    ['f64'],
    { ...locals('i32', [...corners, 'j']), ...locals('f64', [...edgeNames(''), 'sum']) },
    (get, set, step) => [
      ...flow.loop(
        ...flow.when(get.moved, [
          ...corners.flatMap((n, k) => set(n, i32.half(get.j, at.corners + 2 * k))),
          ...edges(f64, set, get, component(get)),
          ...f64.store(get.j, volume(f64, get), at.volumes)
        ]),
        ...set('sum', f64.add(get.sum, f64.load(get.j, at.volumes))),
        ...flow.jump(0, i32.lt(step('j', 8), int(8 * size)))
      ),
      ...get.sum
    ]
  )

// A kernel for the cells t with the neutral volumes v0, on points of the given
// length, or null. Both tables are copied: like everywhere else a topology is
// never edited in place. Only the pose worker asks for one, so the page itself
// never waits for a compiler.
export function makeVolumeKernel(t, v0, length, rig) {
  const size = v0.length
  // Offsets of corners and numbers of cells take 16 bits.
  if (size < 2 || size > 65536 || t.length < 4 * size || length % 3 || length > 8192) return null
  const { first, cells } = around(t, size)
  if (first.length > length + 1) return null
  let end = 0
  const room = bytes => {
    const at = end
    end += (bytes + 15) & ~15
    return at
  }
  // The points come first, so that an offset of a corner is its address.
  const at = {
    points: room(8 * length),
    corners: room(8 * size),
    neutral: room(8 * size),
    volumes: room(8 * size),
    first: room(4 * first.length),
    cells: room(2 * cells.length),
    changed: room(4 * length),
    now: room((size + 63) >> 3),
    next: room((size + 63) >> 3),
    settled: room(4)
  }
  // Pose workers share one compilation and one copy of the coordinates.
  const controls = rig ? room(rig.cPose.byteLength) : 0
  const head = rig && makeHeadPasses(rig, room)
  const body = rig && makeBodyPasses(rig, room)
  const fair = rig && makeFairing(rig, room)
  const skin = rig && makeSkinPasses(rig, room, at.points, controls)
  const code = assemble(
    {
      settle: settle(),
      mark: mark(at),
      project: project(at, size, length),
      total: total(at, size),
      ...head?.functions,
      ...body?.functions,
      ...fair?.functions,
      ...skin?.functions
    },
    Math.ceil(end / 65536)
  )
  const run = instantiate(code)
  if (!run) return null
  const { buffer } = run.memory,
    points = new Float64Array(buffer, at.points, length),
    settled = new Int32Array(buffer, at.settled, 1)
  const table = new Uint16Array(buffer, at.corners, 4 * size)
  for (let k = 0; k < table.length; k++) table[k] = 8 * t[k]
  new Float64Array(buffer, at.neutral, size).set(v0)
  new Uint32Array(buffer, at.first, first.length).set(first)
  new Uint16Array(buffer, at.cells, cells.length).set(cells)
  let neutral = 0
  for (let l = 0; l < size; l++) neutral += v0[l]
  return {
    points,
    attach(owner) {
      if (!rig || owner !== rig) return
      const cage = new Float64Array(buffer, controls, rig.cPose.length)
      cage.set(rig.cPose)
      rig.cPose = cage
      fair.attach(run)
      body.attach(run)
      head.attach(run)
      skin?.attach(run)
    },
    // The table it was made from, to tell one body from another.
    cells: t,
    bytes: buffer.byteLength,
    code: code.length,
    // Whether the last projection ended with all cells within their bounds.
    get settled() {
      return settled[0] === 1
    },
    project(x, limit = 0.36, passes = 10, art = false, mask = null, ceiling = 1.86) {
      if (x === points && !mask && passes >>> 0 === passes)
        return run.project(passes, limit, ceiling, art ? 1 : 0)
      // Another view may lie in this memory as well. Don't trust the volumes.
      settled[0] = 0
      return projectCells(x, t, v0, limit, passes, art, mask, ceiling)
    },
    // The ratio of volume(). Say so if the points were moved since the last
    // projection, even all alike: that already rounds differently.
    ratio: moved => run.total(moved || !settled[0] ? 1 : 0) / neutral
  }
}
