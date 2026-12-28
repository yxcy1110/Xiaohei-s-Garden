import assert from 'node:assert/strict'
import test from 'node:test'
import { WorldCat } from '#character/physics/world-cat.mjs'
import { K, r, rest } from '#tests/support/character.mjs'

function control(sim, i, k) {
  let x = sim.rig.cPose[3 * i + k]
  for (let t = 0; t < K.bindIds[i].length; t++) {
    const j = 3 * K.bindIds[i][t] + k
    x += K.bindW[i][t] * (sim.p[j] - sim.goal[j])
  }
  return x
}

test('自接触每次读取都按当前双精度差值重建控制点', () => {
  const sim = new WorldCat(r, rest),
    { self, p, goal } = sim
  for (const gain of [1, 0.003, 0.82, 1]) {
    for (let i = 0; i < p.length; i++) p[i] = gain * goal[i] + 0.008 * Math.sin(i * 0.37)
    self.read()
    for (const i of self.members) {
      if (sim.detached?.mask[i]) continue
      for (let k = 0; k < 3; k++) assert.equal(self.p[3 * i + k], control(sim, i, k))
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

test('收尾只重算受影响的控制点，换目标、分离再接回和重置后仍逐位相同', () => {
  const sim = new WorldCat(r, rest),
    { self, p, goal } = sim,
    base = sim.rig.cPose,
    id = self.members[0],
    node = 3 * K.bindIds[id][0],
    mask = new Uint8Array(sim.nc)
  const verify = () => {
    // Evaluate a full independent sum from the post-projection positions.
    const expected = self.p.slice()
    let shift = 0
    for (const i of self.members) {
      if (sim.detached?.mask[i]) continue
      for (let k = 0; k < 3; k++) {
        const j = 3 * i + k,
          x = control(sim, i, k)
        if (self.ready) shift = Math.max(shift, Math.abs(self.old[j] - x))
        expected[j] = x
      }
    }
    self.finish()
    assert.deepEqual(self.p, expected)
    assert.deepEqual(self.old, expected)
    assert.equal(self.move, shift)
  }
  self.read()
  verify()
  self.read()
  p[node] += 0.006
  goal[node + 1] -= 0.012
  base[3 * self.members.at(-1) + 2] += 0.003
  verify()
  sim.detached = { mask }
  mask[id] = 1
  base[3 * id] += 0.35
  self.read()
  mask[id] = 0
  verify()
  self.read()
  mask[id] = 1
  p[node + 2] += 0.02
  verify()
  self.read()
  self.reset()
  sim.detached = null
  verify()
  goal[node] += 0.01
  verify()
})

test('共用接缝缓存槽的不同三角形不能被误排除', () => {
  const { self } = new WorldCat(r, rest)
  // The two forepaws are distant at rest. Force a hash collision with
  // a pair sharing all three vertices before bringing the paws together.
  self.seams = new Float64Array(1)
  const a = 3 * self.r[5].tri[0],
    b = 3 * self.r[6].tri[0]
  self.p.fill(0)
  self.old.fill(0)
  let visits = 0
  self.vf = () => visits++
  self.ee = () => visits++
  for (let i = 1; i <= 2; i++) {
    self.pair(a, a)
    self.pair(a, a)
    self.pair(a, b)
    assert.equal(visits, 15 * i)
  }
})
