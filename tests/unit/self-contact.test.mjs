import assert from 'node:assert/strict'
import test from 'node:test'
import { WorldCat } from '#character/physics/world-cat.mjs'
import { K, r, rest } from '#tests/support/character.mjs'

test('自接触每次读取都按当前双精度差值重建控制点', () => {
  const sim = new WorldCat(r, rest),
    { self, p, goal } = sim
  for (const gain of [1, 0.003, 0.82, 1]) {
    for (let i = 0; i < p.length; i++) p[i] = gain * goal[i] + 0.008 * Math.sin(i * 0.37)
    self.read()
    for (const i of self.members) {
      if (sim.detached?.mask[i]) continue
      for (let k = 0; k < 3; k++) {
        let expected = sim.rig.cPose[3 * i + k]
        for (let t = 0; t < K.bindIds[i].length; t++) {
          const j = 3 * K.bindIds[i][t] + k
          expected += K.bindW[i][t] * (p[j] - goal[j])
        }
        assert.equal(self.p[3 * i + k], expected)
      }
    }
  }
})

test('按区域提前排除后，扫掠三角形候选对和顺序不变', () => {
  const sim = new WorldCat(r, rest),
    { self, p, goal } = sim
  const scan = self.scan,
    all = [-Infinity, -Infinity, -Infinity, Infinity, Infinity, Infinity]
  // Widen the target region alone. Actual triangle boxes, the grid and the
  // final narrow-phase order stay intact. Record candidates before projection.
  function candidates(wide) {
    const pairs = []
    self.pair = (i, j) => pairs.push(self.which, i, j)
    self.scan = wide ? (a, b, k) => scan.call(self, a, { ...b, box: all }, k) : scan
    self.solve()
    return pairs
  }
  for (const motion of [0, 0.013, -0.07, 0.051, 0]) {
    for (let i = 0; i < p.length; i++) p[i] = goal[i] + motion * Math.sin(i * 0.13)
    const expected = candidates(true)
    assert.ok(expected.length > 0)
    assert.deepEqual(candidates(false), expected)
    self.finish()
  }
})
