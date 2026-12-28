// The two ordered XPBD sweeps in SoftCat.step, over the same Float32 arrays.
// Keep every intermediate in double precision. Adjacent constraints can share
// a node: the next one must read back the single-precision result, even within
// one pass. Ground, grips and the volume barrier stay in the common solver.
import { assemble, define, f64, f64x2, flow, i32, instantiate } from '#character/mesh/wasm.mjs'
const { add, sub, mul, div, splat, select } = f64x2
const number = v => splat(f64.const(v))
const int = i32.const
const axes = ['x', 'y', 'z']
const points = ['a', 'b', 'c', 'd']
const locals = (type, names) => Object.fromEntries(names.map(k => [k, type]))
const sum = terms => terms.reduce((a, b) => add(a, b))

const read = ([a, b], offset) => f64x2.gatherSingle(a, b, offset)

// l counts bytes in the arrays of multipliers, in either direction. The node
// indices in the topology are byte offsets in the mass array.
function sweep(at, volume) {
  const ids = volume ? points : points.slice(0, 2)
  const coordinates = names => names.flatMap(n => axes.map(k => n + k))
  return define(
    { cursor: 'i32', end: 'i32', stride: 'i32', relax: 'f64' },
    [],
    {
      ...locals('i32', [...ids, ...ids.map(k => k + 1), 'node', 'node1', 'l', 'l1']),
      tmp: 'v128',
      ...locals('v128', [
        ...coordinates(ids.map(n => 'p' + n)),
        ...coordinates(volume ? ['u', 'v', 'w', ...ids] : ['u']),
        ...ids.flatMap(n => ['m' + n, 's' + n]),
        'alpha',
        'measure',
        'target',
        'lambda',
        'dl'
      ])
    },
    (get, set) => {
      const pair = n => [get[n], get[n + '1']]
      const write = ([a, b], value, offset) => [
        ...set('tmp', f64x2.demote(value)),
        ...f64x2.storeLane(a, get.tmp, offset, 0),
        ...f64x2.storeLane(b, get.tmp, offset, 1)
      ]
      const multiplier = volume ? at.accum : at.lam
      const dot = (a, b) => sum(axes.map(k => mul(get[a + k], get[b + k])))
      const cross = (a, b, i) => {
        const j = axes[(i + 1) % 3],
          k = axes[(i + 2) % 3]
        return sub(mul(get[a + j], get[b + k]), mul(get[a + k], get[b + j]))
      }
      const edge = [
        ...set('measure', f64x2.sqrt(add(dot('u', 'u'), number(1e-16)))),
        ...set('alpha', mul(splat(get.relax), read(pair('l'), at.alpha)))
      ]
      const cell = volume
        ? [
            ...axes.flatMap((k, i) => [
              ...set('b' + k, cross('v', 'w', i)),
              ...set('c' + k, cross('w', 'u', i)),
              ...set('d' + k, cross('u', 'v', i)),
              ...set('a' + k, sub(sub(f64x2.neg(get['b' + k]), get['c' + k]), get['d' + k]))
            ]),
            ...set('measure', dot('u', 'b')),
            ...set(
              'alpha',
              mul(
                select(number(0.002), splat(get.relax), f64x2.lt(get.measure, mul(get.target, number(0.45)))),
                read(pair('l'), at.compliance)
              )
            )
          ]
        : []
      const denominator = volume
        ? sum([...ids.map(n => mul(get['m' + n], dot(n, n))), get.alpha, number(1e-12)])
        : sum([get.ma, get.mb, get.alpha])
      return flow.loop(
        ...set('l', i32.half(get.cursor)),
        ...set('l1', i32.half(get.cursor, 2)),
        ...ids.flatMap((n, i) => [
          ...set('node', i32.half(get.cursor, 4 + i * 4)),
          ...set('node1', i32.half(get.cursor, 6 + i * 4)),
          ...set('m' + n, read(pair('node'), at.mass)),
          ...set(n, i32.mul(get.node, int(3))),
          ...set(n + '1', i32.mul(get.node1, int(3))),
          ...axes.flatMap((k, j) => set('p' + n + k, read(pair(n), at.p + 4 * j)))
        ]),
        ...ids
          .slice(1)
          .flatMap((n, i) => axes.flatMap(k => set('uvw'[i] + k, sub(get['p' + n + k], get['pa' + k])))),
        ...set('target', read(pair('l'), volume ? at.poseVolumes : at.rest)),
        ...(volume ? cell : edge),
        ...set('lambda', read(pair('l'), multiplier)),
        ...set('dl', div(sub(sub(get.target, get.measure), mul(get.alpha, get.lambda)), denominator)),
        ...write(pair('l'), add(get.lambda, get.dl), multiplier),
        ...ids.flatMap(n => {
          const scale = mul(get['m' + n], get.dl)
          const apply = !volume && n === 'a' ? sub : add
          return [
            ...set('s' + n, volume ? scale : div(scale, get.measure)),
            ...axes.flatMap((k, i) =>
              write(
                pair(n),
                apply(get['p' + n + k], mul(get[(volume ? n : 'u') + k], get['s' + n])),
                at.p + 4 * i
              )
            )
          ]
        }),
        ...set('cursor', i32.add(get.cursor, get.stride)),
        ...flow.jump(0, i32.eqz(i32.eq(get.cursor, get.end)))
      )
    }
  )
}

// In mesh order, most consecutive edges share a vertex. The CPU has to
// wait for its newly rounded position before starting the next constraint.
// Put each constraint in the first layer after all earlier uses of its
// vertices. Every layer is disjoint. Each node still sees exactly the same
// sequence of writes, including when walking backwards or masking the tail.
// Multipliers belong to individual constraints and retain their mesh indices.
function byLayer(table, width, nodes) {
  const next = new Uint16Array(nodes),
    layers = []
  for (let start = 0; start < table.length; start += width) {
    let level = 0
    for (let j = start; j < start + width; j++) level = Math.max(level, next[table[j]])
    for (let j = start; j < start + width; j++) next[table[j]] = level + 1
    if (!layers[level]) layers[level] = []
    layers[level].push(start / width)
  }
  return layers
}

// Each pair contains two multiplier offsets followed by two offsets per
// vertex. A lone constraint fills both lanes. They read the same inputs
// before either lane writes, so both stores have exactly the same value.
function schedule(out, n, layers, table, width, mask) {
  const write = (a, b) => {
    out[n++] = 4 * a
    out[n++] = 4 * b
    for (let j = 0; j < width; j++) {
      out[n++] = 4 * table[width * a + j]
      out[n++] = 4 * table[width * b + j]
    }
  }
  for (const layer of layers) {
    let pending = -1
    for (const i of layer) {
      if (mask?.[i]) continue
      if (pending < 0) pending = i
      else {
        write(pending, i)
        pending = -1
      }
    }
    if (pending >= 0) write(pending, pending)
  }
  return n
}

const edgeBytes = 4 * (1 + 2),
  cellBytes = 4 * (1 + 4)
export function makeConstraints(s) {
  if (
    typeof WebAssembly === 'undefined' ||
    s.n > 16384 ||
    s.lam.length > 16384 ||
    s.accum.length > 16384 ||
    !s.lam.length ||
    !s.accum.length
  )
    return null
  const at = {},
    fields = ['p', 'mass', 'rest', 'alpha', 'lam', 'poseVolumes', 'compliance', 'accum']
  let size = 0
  for (const key of fields) {
    at[key] = size
    size += s[key].byteLength
  }
  const { edges, tetra } = s.data

  const order = size
  const edgeLayers = byLayer(edges, 2, s.n),
    tetLayers = byLayer(tetra, 4, s.n)
  // Each layer may need one extra lane after tail masking.
  size +=
    (edgeBytes / 2) * (s.lam.length + edgeLayers.length) +
    (cellBytes / 2) * (s.accum.length + tetLayers.length)
  const code = assemble({ edges: sweep(at, false), cells: sweep(at, true) }, Math.ceil(size / 65536))
  const run = instantiate(code)
  if (!run) return null
  const { buffer } = run.memory
  for (const key of fields) {
    const view = new Float32Array(buffer, at[key], s[key].length)
    view.set(s[key])
    s[key] = view
  }

  const indices = new Uint16Array(buffer, order)
  let last, split, end
  return {
    solve(dir, relax, isolated) {
      // The immutable masks only change on a switch of tail mode.
      if (last !== isolated || end === undefined) {
        const n = schedule(indices, 0, edgeLayers, edges, 2, isolated?.edge)
        split = order + 2 * n
        end = order + 2 * schedule(indices, n, tetLayers, tetra, 4, isolated?.tet)
        last = isolated
      }
      if (dir === 1) {
        if (split !== order) run.edges(order, split, edgeBytes, relax)
        if (end !== split) run.cells(split, end, cellBytes, relax)
      } else {
        if (split !== order) run.edges(split - edgeBytes, order - edgeBytes, -edgeBytes, relax)
        if (end !== split) run.cells(end - cellBytes, split - cellBytes, -cellBytes, relax)
      }
    }
  }
}
