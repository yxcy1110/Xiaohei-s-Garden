import test from 'node:test'
import assert from 'node:assert/strict'
import { BIND_FORMAT } from '#core/formats.mjs'
import { PoseCat } from '#character/physics/pose-solver.mjs'
import { finishFloor } from '#character/physics/ground-contact.mjs'

// Each render row reads one control. Overlapping signed node supports
// make even a change in the order of equal-height contacts observable.
const size = 80
function patch(scale = 1) {
  const nodes = [
    [0, 0.5, 0],
    [1, 0.5, 0],
    [0, 1.5, 0],
    [0, 0.5, 1]
  ]
  const controls = Array.from({ length: size }, () => [0, 0.25, 0])
  const K = {
    schema: BIND_FORMAT,
    nodes,
    controls,
    edges: [
      [0, 1],
      [1, 2],
      [2, 3]
    ],
    tets: [[0, 1, 2, 3]],
    boundary: [],
    nodeJoints: nodes.map(() => [0]),
    nodeWeights: nodes.map(() => [1]),
    regions: { tail: [], 'hind.L': [], 'hind.R': [], body: [] },
    renderOffsets: Array.from({ length: size + 1 }, (_, i) => i),
    renderColumns: controls.map((_, i) => i),
    renderWeights: controls.map(() => scale),
    bindIds: controls.map((_, i) => [i % 4, (i + 1) % 4, (i + 2) % 4]),
    bindW: controls.map(() => [0.85, -0.18, 0.33])
  }
  const x0 = Float32Array.from(nodes.flat()),
    c0 = Float64Array.from(controls.flat())
  const rig = { K, x0, c0, xPose: x0, cPose: c0, states: [], p: {}, tets: [0, 3, 6, 9] }
  return new PoseCat(rig, c0)
}
function reference(s, c, reverse = false) {
  const rows = s.K.bindIds
    .map((ids, i) => {
      const scale = s.K.renderWeights[i]
      return { ids, weights: s.K.bindW[i].map(v => v * scale), h: scale * c[3 * i + 1] }
    })
    .filter(({ h }) => h < (s.active ? 0.145 : 0.065))
  if (reverse) rows.reverse()
  rows.sort((a, b) => a.h - b.h)
  return x => {
    for (const { ids, weights, h } of rows) {
      let gap = h,
        den = 0
      for (const [j, i] of ids.entries()) {
        const y = 3 * i + 1
        gap += weights[j] * (x[y] - s.goal[y])
        den += s.mass[i] * weights[j] * weights[j]
      }
      if (gap >= -1e-9) continue
      const step = -gap / (den + 1e-12)
      for (const [j, i] of ids.entries()) x[3 * i + 1] += s.mass[i] * weights[j] * step
    }
  }
}
function compare(s, height, held = false, tied = false) {
  s.active = held
  const c = s.rig.cPose
  for (let i = 0; i < size; i++) c[3 * i + 1] = height(i)
  s.ground.prepare(c, held)
  const solve = reference(s, c),
    x = s.goal.slice()
  x[1] = 0.0123
  x[4] = 0.09
  x[7] = 0.981
  const expected = x.slice(),
    reversed = x.slice()
  if (tied) reference(s, c, true)(reversed)
  for (let i = 0; i < 4; i++) {
    solve(expected)
    if (tied && !i) assert.notDeepEqual(expected, reversed)
    s.ground.solve(x, s.goal, s.mass)
    assert.deepEqual(x, expected)
  }
  return x
}
test('同高、紧邻、反序和集中负高度的地面接触保持原始投影顺序', () => {
  const s = patch()
  compare(s, () => 0.02, false, true)
  compare(s, i => 0.02 - i * 1e-9)
  compare(s, i => -0.001 * i, true)
  compare(s, () => 0.2)
  compare(s, i => 0.132 - (i % 17) * 0.009, true)
  compare(s, () => 0.02, false, true)
})
test('细分系数为负或和小于一时，高控制点也能形成接触', () => {
  for (const scale of [-0.2, 0.2]) {
    const x = compare(patch(scale), () => 0.21)
    assert.notEqual(x[1], Math.fround(0.0123))
  }
})
test('地面末检在接触边界使用未额外舍入的节点差值', () => {
  const x = Float32Array.of(0, 0.007, 0),
    g = Float32Array.of(0, 0.7, 0)
  const diff = x[1] - g[1],
    cPose = [0, -diff - 0.000045 - 1e-9, 0]
  assert.ok(cPose[1] + Math.fround(diff) > -0.000045)
  const s = {
    n: 1,
    nc: 1,
    nv: 1,
    ids: new Uint16Array(24),
    weights: new Float64Array(24),
    offsets: [0, 1],
    cols: [0],
    coeff: [1],
    data: { tetra: [] },
    vol: [],
    body: { inv: [1], h: 0 },
    rig: { cPose }
  }
  s.weights[0] = 1
  const solve = finishFloor(s),
    expect = Math.fround(x[1] + (-cPose[1] - diff + 0.000002) / (1 + 1e-12))
  solve(x, g, s.body.inv)
  assert.equal(x[1], expect)
  solve(x, g, s.body.inv)
  assert.equal(x[1], expect)
})
test('相邻边和四面体按交替方向使用每一轮刚写回的节点', () => {
  const s = patch()
  s.p.set([0.12, 0.33, 0.15, 1.08, 0.46, -0.06, -0.03, 1.54, 0.03, 0.13, 0.53, 1.24])
  s.mass.set([0.66, 1.5, 0.53, 1.04])
  s.poseVolumes[0] = 0.98
  s.speed.fill(0)
  // Original scalar solver, immediately before each floor pass. Nine
  // significant digits round-trip each stored Float32 without a tolerance.
  const original = [
    [0.134019062, 0.520070434, 0.0649370998, 0.117559746, -0.0607203506, -0.0209495109],
    [0.127477691, 0.502835512, 0.0626175106, 0.113319919, -0.0391041413, -0.0413924977],
    [0.120930523, 0.514541388, 0.0582442246, 0.11202272, -0.0473493077, -0.0495977886],
    [0.11901474, 0.512137294, 0.0568729267, 0.110916689, -0.0436934456, -0.0548482239]
  ]
  const rounds = []
  s.floor = x => rounds.push(Float32Array.of(x[0], x[4], x[8], x[9], s.lam[1], s.accum[0]))
  s.step()
  assert.deepEqual(
    rounds,
    original.map(values => Float32Array.from(values))
  )
})

test('一只脚抬起也能经负权重压低另一只脚，分区界限与逐行投影一致', () => {
  const s = patch()
  s.kind.set([5, 6, 7, 8])
  const c = s.rig.cPose
  for (let i = 0; i < size; i++) c[3 * i + 1] = 0.002 + (i % 17) * 0.003
  s.ground.prepare(c)
  const solve = reference(s, c)
  for (const sign of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const x = s.goal.slice()
      x[3 * i + 1] += sign * 0.15
      const expected = x.slice()
      for (let pass = 0; pass < 4; pass++) {
        solve(expected)
        s.ground.solve(x, s.goal, s.mass)
        assert.deepEqual(x, expected)
      }
    }
})
