// Inside the pose worker the jaw and skull corrections of chin.mjs take
// two independent points at once. Keep the rest weights and the order of
// all dot products. Do not normalize a radius with a reciprocal estimate.
import { define, f64, f64x2, flow, i32, simd } from './wasm.mjs'

const { splat, add, sub, mul, sqrt, div, gather, load, ge, select } = f64x2
const num = n => splat(f64.const(n))
const min = (a, b) => [...a, ...b, ...simd(0xf4)]
const max = (a, b) => [...a, ...b, ...simd(0xf5)]
const clamp = (v, lo, hi) => max(num(lo), min(num(hi), v))
const square = x => mul(x, x)
const axes = ['x', 'y', 'z']
const rows = { jaw: 4, bowl: 4, shell: 2, mask: 4 }
const params = [
  'hx',
  'hy',
  'hz',
  'tx',
  'ty',
  'tz',
  'unit',
  'jawStrength',
  'perch',
  'exposed',
  'roundness',
  'module'
]
const cols = [0, 4, 8, 12].flatMap(i => [i, i + 1, i + 2])
const locals = (names, type) => Object.fromEntries(names.map(n => [n, type]))

function correct(name, at) {
  const skull = name === 'jaw' || name === 'mask'
  const width = rows[name]
  return define(
    { ids: 'i32', end: 'i32', row: 'i32', ...locals(params, 'f64') },
    [],
    {
      a: 'i32',
      b: 'i32',
      ...locals(
        [...axes, 'u', 'v', 'w', 'r', 'dot', 'scale', 'delta', 'out', ...cols.map(i => 'm' + i)],
        'v128'
      )
    },
    (g, set, step) => {
      const param = k => splat(g[k])
      const weight = i => load(g.row, i * 16)
      const xyz = axes.map(k => g[k])
      const dot = (a, b) => a.map((x, i) => mul(x, b[i])).reduce(add)
      const norm = ([x, y, z]) => add(add(square(x), square(y)), square(z))
      const direction = i => {
        if (!skull) return sub(gather(g.a, g.b, 8 * i), param('h' + axes[i]))
        const m = [0, 4, 8].map(j => g['m' + (i + j)])
        const target = mul(add(dot(m, [weight(0), weight(1), weight(2)]), g['m' + (i + 12)]), param('unit'))
        return sub(target, gather(g.a, g.b, 8 * i))
      }
      function radius(ry, rz, bias) {
        const project = i =>
          dot(
            [0, 1, 2].map(j => g['m' + (i + j)]),
            xyz
          )
        const r = norm([g.u, g.v, g.w])
        return [
          ...set('u', project(0)),
          ...set('v', div(project(4), num(ry))),
          ...set('w', div(project(8), num(rz))),
          ...set('r', sqrt(bias ? add(r, num(bias)) : r))
        ]
      }
      function scaling() {
        if (name === 'jaw') return set('scale', mul(weight(3), param('jawStrength')))
        if (name === 'mask') {
          const n = sqrt(add(num(1), mul(num(105), norm(xyz))))
          return set('scale', div(mul(mul(param('module'), weight(3)), num(0.81)), n))
        }
        if (name === 'bowl') {
          const inset = mul(param('perch'), weight(2))
          const gain = mul(
            max(weight(0), mul(weight(1), param('exposed'))),
            sub(num(1), mul(num(0.91), inset))
          )
          const d = clamp(sub(weight(3), g.r), -0.086, 0.255)
          return [
            ...radius(0.853, 0.904),
            ...set('scale', div(mul(mul(d, gain), param('jawStrength')), max(num(0.2), g.r)))
          ]
        }
        const n = sqrt(add(norm(xyz), num(1e-10)))
        const t = clamp(div(sub(g.dot, num(0.652)), num(0.968 - 0.652)), 0, 1)
        const fade = mul(square(t), sub(num(3), mul(num(2), t)))
        const amplitude = mul(mul(sub(num(1), fade), param('roundness')), weight(0))
        return [
          ...set(
            'dot',
            div(
              dot(
                xyz,
                axes.map(k => param('t' + k))
              ),
              n
            )
          ),
          ...radius(0.905, 0.916, 1e-12),
          ...set('scale', mul(clamp(div(sub(weight(1), g.r), g.r), -0.17, 0.47), amplitude))
        ]
      }
      const write = (k, i) => {
        const v = gather(g.a, g.b, 8 * i)
        const d = name === 'shell' || name === 'mask' ? mul(g.scale, g[k]) : mul(g[k], g.scale)
        const value = add(v, d)
        return [
          ...set('out', name === 'shell' ? select(v, value, ge(g.dot, num(0.968))) : value),
          ...g.a,
          ...g.out,
          ...simd(0x5b, 3, 8 * i, 0),
          ...g.b,
          ...g.out,
          ...simd(0x5b, 3, 8 * i, 1)
        ]
      }
      return [
        ...cols.flatMap(i => set('m' + i, splat(f64.load(i32.const(at + 8 * i))))),
        ...flow.loop(
          ...set('a', i32.load(g.ids)),
          ...set('b', i32.load(g.ids, 4)),
          ...axes.flatMap((k, i) => set(k, direction(i))),
          ...scaling(),
          ...axes.flatMap(write),
          ...set('row', i32.add(g.row, i32.const(width * 16))),
          ...flow.jump(0, i32.lt(step('ids', 8), g.end))
        )
      ]
    }
  )
}
export function makeHeadPasses(rig, room) {
  const mat = room(128)
  const tables = [rig.controlInfo, rig.nodeInfo].flatMap(points => {
    const fields = rig.art.fields.get(points)
    return Object.entries(rows).map(([name, width]) => {
      const z = fields[name],
        n = (z.count + 1) & ~1
      return {
        name,
        z,
        n,
        width,
        cage: points === rig.controlInfo,
        ids: room(n * 4),
        rest: room(n * width * 8)
      }
    })
  })
  return {
    functions: Object.fromEntries(Object.keys(rows).map(name => [name, correct(name, mat)])),
    attach(run) {
      const { buffer } = run.memory,
        matrix = new Float64Array(buffer, mat, 16)
      for (const { name, z, n, width, cage, ids, rest } of tables) {
        if (!n) continue
        const target = cage ? rig.cPose : rig.xPose
        const addresses = new Uint32Array(buffer, ids, n),
          weights = new Float64Array(buffer, rest, n * width)
        for (let i = 0; i < n; i++) {
          // Duplicate the last point if this zone has an odd size. Both
          // lanes finish reading a coordinate before either writes it.
          const j = Math.min(i, z.count - 1)
          addresses[i] = target.byteOffset + 8 * z.ids[j]
          for (let k = 0; k < width; k++) weights[(i & ~1) * width + 2 * k + (i & 1)] = z.rest[j * width + k]
        }
        const apply = run[name]
        z.correct = (a, x) => {
          if (x !== target) return false
          matrix.set(a.rigidHead.elements)
          const h = a.hub,
            t = a.throat
          apply(
            ids,
            ids + 4 * n,
            rest,
            h.x,
            h.y,
            h.z,
            t.x,
            t.y,
            t.z,
            1 / matrix[15],
            a.jawStrength,
            a.perch,
            a.exposed,
            a.roundness,
            a.module
          )
          return true
        }
      }
    }
  }
}
