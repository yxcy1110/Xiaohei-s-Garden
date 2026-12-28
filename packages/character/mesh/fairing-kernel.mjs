// Four-neighbour rows of Links.smooth. Each pass still reads only the
// preceding pass. Keep the order of the four terms, in both double lanes.
import { define, f64, f64x2, flow, i32, simd } from './wasm.mjs'

function smooth() {
  return define(
    { src: 'i32', dest: 'i32', row: 'i32', end: 'i32', weight: 'i32', gain: 'f64' },
    [],
    { index: 'i32', p: 'i32', q: 'i32', r: 'i32', s: 'i32', w: 'f64', xy: 'v128', z: 'f64' },
    (get, set, step) => {
      const neighbours = ['p', 'q', 'r', 's']
      const coordinate = k => i32.shl(i32.half(get.row, k * 2), i32.const(3))
      const apply = (math, name, offset, lift) => {
        const sum = neighbours.map(n => math.load(get[n], offset)).reduce(math.add)
        const delta = math.sub(math.mul(sum, lift(f64.const(0.25))), get[name])
        return [
          ...set(name, math.load(i32.add(get.src, get.index), offset)),
          ...math.store(
            i32.add(get.dest, get.index),
            math.add(get[name], math.mul(lift(get.w), delta)),
            offset
          )
        ]
      }
      return flow.loop(
        ...set('index', coordinate(0)),
        ...neighbours.flatMap((n, k) => set(n, i32.add(get.src, coordinate(k + 1)))),
        ...set('w', f64.mul(get.gain, f64.load(get.weight))),
        ...apply(f64x2, 'xy', 0, f64x2.splat),
        ...apply(f64, 'z', 16, x => x),
        ...set('weight', i32.add(get.weight, i32.const(8))),
        ...flow.jump(0, i32.lt(step('row', 10), get.end))
      )
    }
  )
}
// Integrate the same seven short turns as chin.nod in two lanes.
// The throat taper is evaluated again at each step of the turn.
function nod() {
  const axes = ['x', 'y', 'z']
  const named = (type, ids) => Object.fromEntries(ids.map(k => [k, type]))
  const params = named('f64', ['wx', 'wy', 'wz', 'hx', 'hy', 'hz'])
  return define(
    { src: 'i32', row: 'i32', end: 'i32', weights: 'i32', scratch: 'i32', ...params },
    [],
    {
      a: 'i32',
      b: 'i32',
      i: 'i32',
      step: 'i32',
      p: 'i32',
      ...named('v128', [
        ...axes,
        ...axes.map(k => 'd' + k),
        ...Object.keys(params).map(k => k + '2'),
        's',
        't',
        'u',
        'h',
        'pause'
      ])
    },
    (g, set, inc) => {
      const { splat, sub, mul, add, div, select, gather, ge, le, both, load, store } = f64x2
      const number = n => splat(f64.const(n))
      // v128.store64_lane scatters a single coordinate.
      const lane = (loc, k, off, side) => [...loc, ...g[k], ...simd(0x5b, 3, off, side)]
      function cross(i, prefix) {
        const k = axes[(i + 1) % 3],
          l = axes[(i + 2) % 3]
        return sub(mul(g['w' + k + '2'], g[prefix + l]), mul(g['w' + l + '2'], g[prefix + k]))
      }
      const above = ge(g.s, number(1.235))
      // Three doubles of the first point and three of the second become
      // three vectors. The original points can be far apart in the cage.
      const transfer = pack => [
        ...set('i', i32.const(0)),
        ...set('p', g.scratch),
        ...flow.loop(
          ...['a', 'b'].flatMap((key, n) =>
            set(key, i32.add(g.src, i32.shl(i32.half(i32.add(g.i, g.row), 2 * n), i32.const(3))))
          ),
          ...axes.flatMap((k, i) =>
            pack
              ? store(g.p, sub(gather(g.a, g.b, 8 * i), g['h' + k + '2']), 16 * i)
              : [
                  ...set(k, add(load(g.p, 16 * i), g['h' + k + '2'])),
                  ...lane(g.a, k, 8 * i, 0),
                  ...lane(g.b, k, 8 * i, 1)
                ]
          ),
          ...set('p', i32.add(g.p, i32.const(48))),
          ...flow.jump(0, i32.lt(inc('i', 4), g.end))
        )
      ]
      return [
        ...Object.keys(params).flatMap(k => set(k + '2', splat(g[k]))),
        ...transfer(true),
        ...flow.loop(
          ...set('i', i32.const(0)),
          ...set('p', g.scratch),
          ...flow.loop(
            ...axes.flatMap((k, i) => set(k, load(g.p, 16 * i))),
            ...set('s', add(add(g.hy2, g.y), mul(number(0.31), add(g.hz2, g.z)))),
            ...set('u', load(i32.add(g.weights, i32.shl(g.i, i32.const(2))))),
            // A paused lane keeps its original bits, including signed zero.
            ...set('pause', le(g.s, number(0.36))),
            ...flow.when(i32.eqz(both(above, above)), [
              ...set('t', div(sub(g.s, number(0.36)), number(1.235 - 0.36))),
              ...set(
                'u',
                select(g.u, mul(g.u, mul(mul(g.t, g.t), sub(number(3), mul(number(2), g.t)))), above)
              )
            ]),
            ...axes.flatMap((k, i) => set('d' + k, cross(i, ''))),
            ...set('h', mul(mul(number(0.5), g.u), g.u)),
            ...axes.flatMap((k, i) => {
              const move = add(g[k], add(mul(g.u, g['d' + k]), mul(g.h, cross(i, 'd'))))
              return store(g.p, select(g[k], move, g.pause), 16 * i)
            }),
            ...set('p', i32.add(g.p, i32.const(48))),
            ...flow.jump(0, i32.lt(inc('i', 4), g.end))
          ),
          ...flow.jump(0, i32.lt(inc('step', 1), i32.const(7)))
        ),
        ...transfer(false)
      ]
    }
  )
}
export function makeFairing(rig, room) {
  const turns = [rig.nodeInfo, rig.controlInfo].map(points => {
    const zone = rig.art.fields.get(points).nod
    const count = (zone.count + 1) & ~1
    return { zone, count, row: room(2 * count), weights: room(8 * count), cage: points === rig.controlInfo }
  })
  const packed = room(Math.max(...turns.map(t => t.count)) * 24)
  const scratch = [room(rig.diff.byteLength), room(rig.work.byteLength)]
  const { skinLinks, neckLinks, napeLinks, elbowLinks } = rig.art
  const tables = [rig.jointLinks, skinLinks, neckLinks, napeLinks, ...elbowLinks].map(links => ({
    links,
    row: room(links.regular * 10),
    weight: room(links.regular * 8)
  }))
  return {
    functions: { smooth: smooth(), nod: nod() },
    attach(run) {
      const { buffer } = run.memory
      rig.diff = new Float64Array(buffer, scratch[0], rig.cPose.length)
      rig.work = new Float64Array(buffer, scratch[1], rig.cPose.length)
      const { cPose, diff, work } = rig
      const valid = array => array === cPose || array === diff || array === work
      for (const { zone, count, row, weights, cage } of turns) {
        if (!count) continue
        const target = cage ? rig.cPose : rig.xPose
        const ids = new Uint16Array(buffer, row, count),
          w = new Float64Array(buffer, weights, count)
        ids.set(zone.ids)
        w.set(zone.rest)
        // If the count is odd both lanes compute the same last point.
        if (count > zone.count) {
          ids[count - 1] = ids[count - 2]
          w[count - 1] = w[count - 2]
        }
        zone.integrate = (v, wx, wy, wz, hx, hy, hz) => {
          if (v !== target) return false
          run.nod(v.byteOffset, row, 2 * count, weights, packed, wx, wy, wz, hx, hy, hz)
          return true
        }
      }
      for (const { links, row, weight } of tables) {
        const { regular, ids, weights, near } = links
        if (!regular) continue
        const rows = new Uint16Array(buffer, row, regular * 5)
        for (let i = 0; i < regular; i++) {
          rows[5 * i] = ids[i]
          for (let j = 0; j < 4; j++) rows[5 * i + 1 + j] = near[4 * i + j]
        }
        new Float64Array(buffer, weight, regular).set(weights.subarray(0, regular))
        links.pass = (a, b, gain) => {
          if (!valid(a) || !valid(b)) return false
          run.smooth(a.byteOffset, b.byteOffset, row, row + rows.byteLength, weight, gain)
          return true
        }
      }
    }
  }
}
