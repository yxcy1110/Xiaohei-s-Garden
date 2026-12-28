import assert from 'node:assert/strict'
import test from 'node:test'
import { WorldCat } from '#character/physics/world-cat.mjs'
import { SelfContact } from '#character/physics/self-contact.mjs'
import { r, rest } from '#tests/support/character.mjs'

test('自接触格编号绕回时不继承早先相邻格的链表', () => {
  const { self } = new WorldCat(r, rest)
  const box = x => [x, 0.06, 0.06, x, 0.06, 0.06]
  const a = { ready: true, tri: [0], box: box(0.114) }
  const b = { ready: true, tri: [1, 2], box: [0.112, 0.06, 0.06, 0.126, 0.06, 0.06] }
  self.box.set(a.box)
  self.box.set(box(0.126), 6)
  self.box.set(box(0.112), 12)
  const pairs = []
  self.pair = (_, j) => pairs.push(j / 3)
  self.scan(a, b, 0)
  assert.deepEqual(pairs, [2, 1])
  // Leave the first generation's link in cell zero. The remaining
  // triangle belongs to cell one, but every query visits both cells.
  b.tri.pop()
  pairs.length = 0
  for (let k = 1; k <= 0x8000; k++) self.scan(a, b, 0)
  assert.equal(pairs.length, 0x8000)
  assert.ok(pairs.every(i => i === 1))
})

test('斜向分隔轴只排除扫掠起止都在同一侧且留足间隙的三角形', () => {
  const { self } = new WorldCat(r, rest)
  const a = self.r[5].tri[0] * 3,
    b = self.r[6].tri[0] * 3
  // Two parallel planes normal to (1,1,0). All coordinate ranges overlap.
  function place(p, i, d) {
    const h = d * Math.SQRT1_2
    p.set([h - 0.1, h + 0.1, 0], 3 * self.t[i])
    p.set([h + 0.1, h - 0.1, 0], 3 * self.t[i + 1])
    p.set([h, h, 0.1], 3 * self.t[i + 2])
  }
  let visits = 0
  self.vf = self.ee = () => {
    visits++
  }
  for (const [from, to, wanted] of [
    [0.03, 0.025, 0],
    [0.017, 0.03, 15],
    [0.03, 0.017 + 1e-10, 15],
    [-0.04, 0.03, 15],
    [0.03, -0.04, 15],
    [0, 0, 15]
  ]) {
    visits = 0
    place(self.p, a, 0)
    place(self.old, a, 0)
    place(self.p, b, to)
    place(self.old, b, from)
    self.pair(a, b)
    assert.equal(visits, wanted)
  }
})

test('按区间重建自接触代理与逐点计算一致，独立尾巴不改动显示网格的控制点', () => {
  const sim = new WorldCat(r, rest),
    fast = sim.self,
    plain = new SelfContact(sim)
  const { binding, ctrl } = sim
  assert.ok(binding)
  const drawn = ctrl.slice()
  for (const detached of [null, sim.rig.unit.detached, null]) {
    sim.detached = detached
    for (let j = 0; j < sim.p.length; j++) sim.p[j] = sim.goal[j] + 0.01 * Math.cos(j)
    fast.read()
    sim.binding = null
    plain.read()
    sim.binding = binding
    assert.deepEqual(fast.p, plain.p)
    assert.deepEqual(ctrl, drawn)
    sim.p[7] += 0.015
    fast.finish()
    plain.finish()
    assert.deepEqual(fast.old, plain.old)
    assert.deepEqual(ctrl, drawn)
  }
})
