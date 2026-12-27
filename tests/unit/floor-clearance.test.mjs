import test from 'node:test'
import assert from 'node:assert/strict'
import { finishFloor } from '#character/physics/ground-contact.mjs'

// A two-node sheet with one visible vertex and no tetrahedra. Each control
// still has the solver's 24 signed entries, including the padded zeros.
function contact(rows, coeff) {
  const n = rows.length
  const s = {
    n: 2,
    nc: n,
    nv: 1,
    ids: new Uint16Array(24 * n),
    weights: new Float64Array(24 * n),
    offsets: [0, n],
    cols: rows.map((_, i) => i),
    coeff,
    data: { tetra: [] },
    vol: [],
    body: { h: 0, inv: [1, 1] },
    rig: { cPose: new Float64Array(3 * n) }
  }
  for (const [i, weights] of rows.entries()) {
    s.ids[24 * i + 1] = 1
    s.weights.set(weights, 24 * i)
  }
  const solve = finishFloor(s)
  const goal = Float32Array.of(0, 1, 0, 0, 1, 0)
  return { s, goal, run: x => solve(x, goal, s.body.inv) }
}

test('负绑定权重可以把高控制点压进地面，离地抓取仍要复查', () => {
  const { s, goal, run } = contact([[-8, 9]], [1])
  s.rig.cPose[1] = 0.06
  const x = goal.slice()
  x[1] = 1.01
  const expected = x.slice()
  const height = 0.06 - 8 * (x[1] - goal[1])
  const step = (-height + 0.000002) / (1e-12 + 64 + 81)
  expected[1] -= 8 * step
  expected[4] += 9 * step
  assert.notDeepEqual(x, expected)
  s.body.h = 0.4
  s.active = true
  run(x)
  assert.deepEqual(x, expected)
})

test('疑似穿入后按当前完整高度细分，跳过的高点和独立尾巴不能沿用上一步', () => {
  const { s, goal, run } = contact(
    [
      [1, 0],
      [0, 1]
    ],
    [0.95, 0.05]
  )
  const x = goal.slice()
  s.rig.cPose[1] = -0.004
  for (const high of [0.1, 0.002, 0.1]) {
    x.set(goal)
    s.rig.cPose[4] = high
    run(x)
    if (high === 0.1) assert.deepEqual(x, goal)
    else assert.ok(x[1] > goal[1] && x[4] > goal[4])
  }
  s.detached = { mask: [1, 0] }
  s.rig.cPose[4] = 0.002
  run(x)
  assert.deepEqual(x, goal)
  s.detached = null
  run(x)
  assert.ok(x[1] > goal[1])
})
