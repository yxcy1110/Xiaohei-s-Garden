// Whole-body transforms in the pose worker. Keep the two matrices separate:
// going through root space and rounding there is part of the pose, as is
// subtracting the rounded displacement again before fairing.
import { define, f64, flow, i32 } from './wasm.mjs'

const int = i32.const
const { add, sub, mul, load, store } = f64
const axes = ['x', 'y', 'z']
const doubles = names => Object.fromEntries(names.map(k => [k, 'f64']))
const height = f64.const(0.57),
  depth = f64.const(0.316)
const indices = [0, 4, 8, 12].flatMap(j => [j, j + 1, j + 2])
function matrix(prefix) {
  return indices.map(i => prefix + i)
}
function readMatrix(get, set, at, name) {
  return indices.flatMap(i => set(name + i, load(int(at + 8 * i))))
}
function affine(g, name, xyz, i, unit) {
  const dot = xyz.map((v, j) => mul(g[name + (4 * j + i)], v)).reduce(add)
  if (!unit) return dot
  return mul(add(dot, g[name + (12 + i)]), unit)
}
function center(x, y, z) {
  return [x, sub(y, height), add(z, depth)]
}

// Enter the moving torso frame or prepare the rigid reference for joint smoothing.
function local(mat, reference) {
  const args = reference ? { cage: 'i32', diff: 'i32', work: 'i32' } : {}
  return define(
    { p: 'i32', end: 'i32', ...args },
    [],
    doubles([...matrix('m'), ...axes, 'delta']),
    (g, set, step) => {
      const xyz = axes.map(k => g[k])
      return [
        ...readMatrix(g, set, mat, 'm'),
        ...flow.loop(
          ...axes.flatMap((k, i) => set(k, load(g.p, i * 8))),
          ...axes.flatMap((k, i) => {
            const v = affine(g, 'm', xyz, i, f64.const(1))
            if (!reference) return store(g.p, v, 8 * i)
            return [
              ...store(g.p, v, 8 * i),
              ...set('delta', sub(load(g.cage, i * 8), v)),
              ...store(g.diff, g.delta, i * 8),
              ...store(g.work, g.delta, i * 8)
            ]
          }),
          ...Object.keys(args).flatMap(k => set(k, i32.add(g[k], int(24)))),
          ...flow.jump(0, i32.lt(step('p', 24), g.end))
        )
      ]
    }
  )
}

// Apply the root and body transforms in one walk, with the same multiply
// by 1 / e15 as Vector3.applyMatrix4. The lowest y uses strict comparison.
function travel(mat, rotation) {
  return define(
    {
      p: 'i32',
      end: 'i32',
      w: 'i32',
      ...doubles(['unit', 'comp', 'scale', 'isolate', 'follow', 'hx', 'hy', 'hz'])
    },
    ['f64'],
    doubles([...matrix('m'), ...matrix('r'), ...axes, 'X', 'Y', 'Z', 'keep', 'kx', 'ky', 'yOut', 'low']),
    (g, set, step) => {
      const xyz = axes.map((_, i) => load(g.p, i * 8))
      const moved = center(g.x, g.y, g.z)
      return [
        ...readMatrix(g, set, mat, 'm'),
        ...readMatrix(g, set, rotation, 'r'),
        ...set('low', f64.const(1000)),
        ...flow.loop(
          ...axes.flatMap((k, i) => set(k, affine(g, 'm', xyz, i, g.unit))),
          ...axes.flatMap((k, i) => set(k.toUpperCase(), affine(g, 'r', moved, i))),
          ...set('keep', add(mul(g.isolate, load(g.w)), mul(g.follow, load(g.w, 8)))),
          ...set('kx', mul(g.keep, sub(f64.const(1), g.comp))),
          ...set('ky', mul(g.keep, sub(f64.const(1), g.scale))),
          ...store(g.p, add(mul(g.X, g.comp), mul(g.kx, sub(g.X, g.hx)))),
          ...set('yOut', add(add(mul(g.Y, g.scale), height), mul(g.ky, sub(g.Y, g.hy)))),
          ...store(g.p, g.yOut, 8),
          ...store(g.p, add(sub(mul(g.Z, g.comp), depth), mul(g.kx, sub(g.Z, g.hz))), 16),
          ...set('low', flow.select(g.yOut, g.low, f64.lt(g.yOut, g.low))),
          ...set('w', i32.add(g.w, int(16))),
          ...flow.jump(0, i32.lt(step('p', 24), g.end))
        ),
        ...g.low
      ]
    }
  )
}
function baseline(mat) {
  return define(
    { p: 'i32', end: 'i32', cage: 'i32', diff: 'i32', work: 'i32', unit: 'f64' },
    [],
    doubles([...matrix('m'), ...axes, 'delta', 'point']),
    (g, set, step) => [
      ...readMatrix(g, set, mat, 'm'),
      ...flow.loop(
        ...axes.flatMap((k, i) => set(k, load(g.p, i * 8))),
        ...axes.flatMap((_, i) => {
          const v = affine(g, 'm', center(g.x, g.y, g.z), i, g.unit)
          const rigid = i === 1 ? add(v, height) : i === 2 ? sub(v, depth) : v
          return [
            ...set('point', load(g.cage, 8 * i)),
            ...set('delta', sub(g.point, rigid)),
            ...store(g.diff, g.delta, i * 8),
            ...store(g.work, g.delta, i * 8),
            ...store(g.cage, sub(g.point, g.delta), i * 8)
          ]
        }),
        ...['cage', 'diff', 'work'].flatMap(k => set(k, i32.add(g[k], int(24)))),
        ...flow.jump(0, i32.lt(step('p', 24), g.end))
      )
    ]
  )
}
export function makeBodyPasses(rig, room) {
  const mat = room(16 * 8),
    rot = room(16 * 8),
    rigid = room(rig.rigid.byteLength)
  const parts = [rig.controlInfo, rig.nodeInfo].map(points => {
    const zone = rig.art.fields.get(points).carry
    return { zone, at: room(zone.rest.byteLength) }
  })
  return {
    functions: {
      local: local(mat, false),
      reference: local(mat, true),
      travel: travel(mat, rot),
      baseline: baseline(mat)
    },
    attach(run) {
      const { buffer } = run.memory
      const m = new Float64Array(buffer, mat, 16),
        r = new Float64Array(buffer, rot, 16)
      const { cPose: c, xPose: x, diff, work } = rig
      const base = new Float64Array(buffer, rigid, rig.rigid.length)
      base.set(rig.rigid)
      rig.rigid = base
      for (const [i, { zone, at }] of parts.entries()) {
        const target = i ? x : c
        const address = target.byteOffset,
          end = address + target.byteLength
        const w = new Float64Array(buffer, at, zone.rest.length)
        w.set(zone.rest)
        zone.rest = w
        zone.body = {
          target,
          local(inverse) {
            m.set(inverse.elements)
            run.local(address, end)
          },
          travel(a) {
            m.set(a.root.elements)
            r.set(a.transform.elements)
            const o = a.hubT
            return run.travel(
              address,
              end,
              at,
              1 / m[15],
              a.comp,
              a.scale,
              a.isolate,
              (1 - a.isolate) * a.module,
              o.x,
              o.y,
              o.z
            )
          }
        }
      }
      const end = rigid + base.byteLength
      const args = [rigid, end, c.byteOffset, diff.byteOffset, work.byteOffset]
      rig.art.body = {
        reference() {
          m.set(rig.root.elements)
          run.reference(...args)
        },
        baseline() {
          m.set(rig.art.transform.elements)
          run.baseline(...args, 1 / m[15])
        }
      }
    }
  }
}
