// The worker writes straight into its two pose arrays. Keep the ordered sums
// of Skin.blend and Skin.bend, including the initial +0 for a rigid point.
// x and y share a register. z follows the same formula as a scalar. A matrix
// is four columns of three doubles, with no homogeneous bottom row.
import { define, f64, f64x2, flow, i32 } from './wasm.mjs'

const int = i32.const
const matrixBytes = 12 * 8
const lift = (op, v) => (op === f64 ? v : op.splat(v))
function transform(op, get, matrix, offset) {
  const load = k => op.load(matrix, offset + 24 * k)
  const term = (key, k) => op.mul(load(k), lift(op, get[key]))
  return op.add(op.add(op.add(term('x', 0), term('y', 1)), term('z', 2)), load(3))
}

function blend(at) {
  return define(
    {},
    [],
    {
      point: 'i32',
      k: 'i32',
      row: 'i32',
      end: 'i32',
      matrix: 'i32',
      x: 'f64',
      y: 'f64',
      z: 'f64',
      w: 'f64',
      xy: 'v128',
      depth: 'f64'
    },
    (get, set, step) => {
      const weighted = (op, offset) =>
        op.mul(transform(op, get, get.matrix, at.palette + offset), lift(op, get.w))
      return flow.loop(
        ...set('end', i32.shl(i32.half(get.row, at.offsets + 2), int(1))),
        ...set('x', f64.load(get.point, at.rest)),
        ...set('y', f64.load(get.point, at.rest + 8)),
        ...set('z', f64.load(get.point, at.rest + 16)),
        ...set('xy', f64x2.splat(f64.const(0))),
        ...set('depth', f64.const(0)),
        ...flow.loop(
          ...set('matrix', i32.half(get.k, at.joints)),
          ...set('w', f64.load(i32.shl(get.k, int(2)), at.weights)),
          ...set('xy', f64x2.add(get.xy, weighted(f64x2, 0))),
          ...set('depth', f64.add(get.depth, weighted(f64, 16))),
          ...flow.jump(0, i32.lt(step('k', 2), get.end))
        ),
        ...f64x2.store(get.point, get.xy, at.out),
        ...f64.store(get.point, get.depth, at.out + 16),
        ...set('row', i32.add(get.row, int(2))),
        ...flow.jump(0, i32.lt(step('point', 24), int(at.bytes)))
      )
    }
  )
}

// The 17 numbers per point come from limb() in skinning.mjs. Keep the two
// possible limb shares in the same order as the original joint blend.
function bend(palette, leg) {
  const vars = ['a', 'paw', 'u', 'result', 'delta', 'bow', 'side', 'front']
  return define(
    { row: 'i32', ids: 'i32', end: 'i32', girth: 'f64', shorten: 'f64', raised: 'f64' },
    [],
    {
      p: 'i32',
      x: 'f64',
      y: 'f64',
      z: 'f64',
      bulk: 'f64',
      lift: 'f64',
      matrix: 'i32',
      ...Object.fromEntries(
        vars.flatMap(k => [
          [k, 'v128'],
          [k + 'Z', 'f64']
        ])
      )
    },
    (get, set, step) => {
      const w = j => f64.load(get.row, j * 8)
      const axis = (op, offset, suffix) => {
        const { mul, add, sub } = op,
          value = v => lift(op, v)
        const local = k => get[k + suffix],
          write = (k, v) => set(k + suffix, v)
        const dot = matrix => transform(op, get, matrix, offset)
        const a = local('a'),
          paw = local('paw'),
          delta = local('delta'),
          u = local('u'),
          result = local('result')
        const bow = add(add(a, mul(delta, value(w(3)))), mul(local('bow'), value(w(4))))
        const width = mul(
          add(mul(local('side'), value(w(6))), mul(local('front'), value(w(7)))),
          value(get.bulk)
        )
        const shape = add(add(bow, width), mul(sub(sub(paw, a), delta), value(w(8))))
        return {
          init: ['delta', 'bow', 'side', 'front'].flatMap((k, i) =>
            write(k, op.load(int(leg + 2 * matrixBytes), offset + i * 24))
          ),
          move: [
            ...write('a', dot(int(leg))),
            ...write('paw', dot(int(leg + matrixBytes))),
            ...write('u', shape),
            ...write('result', op.load(get.p, offset))
          ],
          raise: write('u', add(u, mul(sub(paw, u), value(get.lift)))),
          correct: j => write('result', add(result, mul(sub(u, dot(get.matrix)), value(w(j))))),
          finish: op.store(get.p, add(result, mul(value(w(11)), sub(paw, result))), offset)
        }
      }
      const xy = axis(f64x2, 0, ''),
        z = axis(f64, 16, 'Z')
      const correct = (offset, j) => [
        ...set('matrix', i32.add(int(palette), i32.half(get.ids, offset))),
        ...xy.correct(j),
        ...z.correct(j)
      ]
      return [
        ...xy.init,
        ...z.init,
        ...flow.loop(
          ...set('p', i32.load(get.ids)),
          ...set('x', w(0)),
          ...set('y', w(1)),
          ...set('z', w(2)),
          ...set('bulk', f64.mul(f64.mul(f64.mul(get.shorten, w(5)), get.girth), f64.const(0.01))),
          ...xy.move,
          ...z.move,
          ...flow.when(f64.lt(f64.const(0), get.raised), [
            ...set('lift', f64.mul(f64.mul(get.raised, w(9)), w(10))),
            ...xy.raise,
            ...z.raise
          ]),
          ...correct(4, 13),
          ...flow.when(f64.lt(f64.const(1), w(16)), correct(6, 15)),
          ...xy.finish,
          ...z.finish,
          ...set('row', i32.add(get.row, int(17 * 8))),
          ...flow.jump(0, i32.lt(step('ids', 8), get.end))
        )
      ]
    }
  )
}

// Move the original tables into worker memory, leaving them readable by
// the scalar path for partial ear pinning or a different destination.
function move(buffer, offset, table) {
  const view = new table.constructor(buffer, offset, table.length)
  view.set(table)
  return view
}
export function makeSkinPasses(rig, room, points, controls) {
  const palette = room(17 * matrixBytes),
    leg = room(3 * matrixBytes),
    functions = { bend: bend(palette, leg) },
    parts = []
  for (const [name, out] of [
    ['nodes', points],
    ['cage', controls]
  ]) {
    const skin = rig.skins[name],
      { rest, weights, joints, offsets, ids } = skin
    if (
      !ids.length ||
      ids.some((v, i) => v !== i * 3 || offsets[i + 1] <= offsets[i]) ||
      joints.some(j => j >= 17)
    )
      continue
    const at = {
      palette,
      out,
      bytes: rest.byteLength,
      rest: room(rest.byteLength),
      weights: room(weights.byteLength),
      offsets: room(offsets.byteLength),
      joints: room(joints.length * 2)
    }
    functions[name] = blend(at)
    const limbs = skin.limbs.map(l => ({ row: room(l.rest.byteLength), ids: room(8 * l.count) }))
    parts.push({ name, skin, at, limbs })
  }
  return {
    functions,
    attach(run) {
      const { buffer } = run.memory,
        m = new Float64Array(buffer, palette, 17 * 12),
        mat = new Float64Array(buffer, leg, 36)
      for (const { name, skin, at, limbs } of parts) {
        const target = name === 'nodes' ? rig.xPose : rig.cPose
        if (target.buffer !== buffer || target.byteOffset !== at.out || target.byteLength !== at.bytes)
          continue
        for (const key of ['rest', 'weights', 'offsets']) skin[key] = move(buffer, at[key], skin[key])
        const joint = new Uint16Array(buffer, at.joints, skin.joints.length)
        for (let i = 0; i < joint.length; i++) joint[i] = skin.joints[i] * matrixBytes
        for (const [i, l] of skin.limbs.entries()) {
          const { row, ids } = limbs[i]
          l.rest = move(buffer, row, l.rest)
          // An output address followed by one or two joint offsets.
          const dest = new Uint32Array(buffer, ids, 2 * l.count),
            bones = new Uint16Array(buffer, ids, 4 * l.count)
          for (let j = 0; j < l.count; j++) {
            dest[2 * j] = at.out + l.ids[j] * 8
            bones[4 * j + 2] = l.rest[17 * j + 12] * matrixBytes
            bones[4 * j + 3] = l.rest[17 * j + 14] * matrixBytes
          }
        }
        skin.compiled = {
          target,
          blend(rows) {
            for (let i = 0; i < m.length; i += 12) {
              for (let j = 0; j < 4; j++) {
                m[i + j * 3] = rows[i + j]
                m[i + j * 3 + 1] = rows[i + j + 4]
                m[i + j * 3 + 2] = rows[i + j + 8]
              }
            }
            run[name]()
          },
          bend(i, e, l, shorten, raised, girth) {
            const { row, ids } = limbs[i],
              count = skin.limbs[i].count
            if (!count) return
            for (let j = 0; j < 4; j++)
              for (let k = 0; k < 3; k++) {
                mat[j * 3 + k] = l.parent.elements[4 * j + k]
                mat[12 + j * 3 + k] = l.pawM.elements[4 * j + k]
              }
            l.delta.toArray(mat, 24)
            l.bow.toArray(mat, 27)
            for (let k = 0; k < 3; k++) {
              mat[30 + k] = e[k]
              mat[33 + k] = e[k + 8]
            }
            run.bend(row, ids, ids + count * 8, girth, shorten, raised)
          }
        }
      }
    }
  }
}
