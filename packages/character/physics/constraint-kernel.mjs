// The two ordered XPBD sweeps in SoftCat.step, over the same Float32 arrays.
// Keep every intermediate in double precision. Adjacent constraints can share
// a node: the next one must read back the single-precision result, even within
// one pass. Ground, grips and the volume barrier stay in the common solver.
import { assemble, define, f64, flow, i32, instantiate } from '#character/mesh/wasm.mjs'

const { add, sub, mul, div, const: number } = f64
const int = i32.const
const axes = ['x', 'y', 'z']
const points = ['a', 'b', 'c', 'd']
const locals = (type, names) => Object.fromEntries(names.map(k => [k, type]))
const sum = terms => terms.reduce((a, b) => add(a, b))
const read = (pointer, offset) => f64.promote(f64.loadSingle(pointer, offset))
const write = (pointer, value, offset) => f64.storeSingle(pointer, f64.demote(value), offset)

// l counts bytes in the arrays of multipliers, in either direction. The node
// indices in the topology are byte offsets in the mass array.
function sweep(at, volume) {
  const ids = volume ? points : points.slice(0, 2)
  const coordinates = names => names.flatMap(n => axes.map(k => n + k))
  return define(
    { cursor: 'i32', end: 'i32', stride: 'i32', relax: 'f64' },
    [],
    {
      ...locals('i32', [...ids, 'node', 'l']),
      ...locals('f64', [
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
      const table = volume ? at.tetra : at.edges
      const multiplier = volume ? at.accum : at.lam
      const dot = (a, b) => sum(axes.map(k => mul(get[a + k], get[b + k])))
      const cross = (a, b, i) => {
        const j = axes[(i + 1) % 3],
          k = axes[(i + 2) % 3]
        return sub(mul(get[a + j], get[b + k]), mul(get[a + k], get[b + j]))
      }
      const edge = [
        ...set('measure', f64.sqrt(add(dot('u', 'u'), number(1e-16)))),
        ...set('alpha', mul(get.relax, read(get.l, at.alpha)))
      ]
      const cell = volume
        ? [
            ...axes.flatMap((k, i) => [
              ...set('b' + k, cross('v', 'w', i)),
              ...set('c' + k, cross('w', 'u', i)),
              ...set('d' + k, cross('u', 'v', i)),
              ...set('a' + k, sub(sub(f64.neg(get['b' + k]), get['c' + k]), get['d' + k]))
            ]),
            ...set('measure', dot('u', 'b')),
            ...set(
              'alpha',
              mul(
                flow.select(number(0.002), get.relax, f64.lt(get.measure, mul(get.target, number(0.45)))),
                read(get.l, at.compliance)
              )
            )
          ]
        : []
      const denominator = volume
        ? sum([...ids.map(n => mul(get['m' + n], dot(n, n))), get.alpha, number(1e-12)])
        : sum([get.ma, get.mb, get.alpha])
      return flow.loop(
        ...set('l', i32.half(get.cursor)),
        ...ids.flatMap((n, i) => [
          ...set('node', i32.half(volume ? i32.add(get.l, get.l) : get.l, table + 2 * i)),
          ...set('m' + n, read(get.node, at.mass)),
          ...set(n, i32.mul(get.node, int(3))),
          ...axes.flatMap((k, j) => set('p' + n + k, read(get[n], at.p + 4 * j)))
        ]),
        ...ids
          .slice(1)
          .flatMap((n, i) => axes.flatMap(k => set('uvw'[i] + k, sub(get['p' + n + k], get['pa' + k])))),
        ...set('target', read(get.l, volume ? at.poseVolumes : at.rest)),
        ...(volume ? cell : edge),
        ...set('lambda', read(get.l, multiplier)),
        ...set('dl', div(sub(sub(get.target, get.measure), mul(get.alpha, get.lambda)), denominator)),
        ...write(get.l, add(get.lambda, get.dl), multiplier),
        ...ids.flatMap(n => {
          const scale = mul(get['m' + n], get.dl)
          const apply = !volume && n === 'a' ? sub : add
          return [
            ...set('s' + n, volume ? scale : div(scale, get.measure)),
            ...axes.flatMap((k, i) =>
              write(
                get[n],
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
  return Uint16Array.from(layers.flat())
}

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
  at.edges = size
  at.tetra = size + edges.byteLength
  size = at.tetra + tetra.byteLength
  const order = size
  size += 2 * (s.lam.length + s.accum.length)
  const code = assemble({ edges: sweep(at, false), cells: sweep(at, true) }, Math.ceil(size / 65536))
  const run = instantiate(code)
  if (!run) return null
  const { buffer } = run.memory
  for (const key of fields) {
    const view = new Float32Array(buffer, at[key], s[key].length)
    view.set(s[key])
    s[key] = view
  }
  for (const [offset, indices] of [
    [at.edges, edges],
    [at.tetra, tetra]
  ]) {
    const table = new Uint16Array(buffer, offset, indices.length)
    for (let i = 0; i < indices.length; i++) table[i] = 4 * indices[i]
  }
  // Tail detachment changes which elements participate, never their order.
  // The immutable masks belong to the rig. Rebuild only on switching modes.
  const indices = new Uint16Array(buffer, order, s.lam.length + s.accum.length),
    edgeOrder = byLayer(edges, 2, s.n),
    cellOrder = byLayer(tetra, 4, s.n)
  let last, split, end
  return {
    solve(dir, relax, isolated) {
      if (last !== isolated || end === undefined) {
        let n = 0
        for (const i of edgeOrder) if (!isolated?.edge[i]) indices[n++] = 4 * i
        split = order + 2 * n
        for (const i of cellOrder) if (!isolated?.tet[i]) indices[n++] = 4 * i
        end = order + 2 * n
        last = isolated
      }
      if (dir === 1) {
        if (split !== order) run.edges(order, split, 2, relax)
        if (end !== split) run.cells(split, end, 2, relax)
      } else {
        if (split !== order) run.edges(split - 2, order - 2, -2, relax)
        if (end !== split) run.cells(end - 2, split - 2, -2, relax)
      }
    }
  }
}
