import assert from 'node:assert/strict'
import test from 'node:test'
import { sample } from '#animation/motion.mjs'
import { captureDynamics, restoreDynamics } from '#character/playback/checkpoint.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { WorldCat } from '#character/physics/world-cat.mjs'
import { K, inverses, rest } from '#tests/support/character.mjs'
import { loadClip } from '#tools/build/content.mjs'

const lastQuery = 0xffffffff,
  lastProjection = 0x7fffffff

function posed(name, frame) {
  const rig = new Rig(K, inverses),
    clip = loadClip('game', name)
  rig.pose(sample(clip, frame ?? clip.end * 0.37))
  const sim = new WorldCat(rig, rest)
  sim.toggle(true)
  sim.mix = 1
  sim.seek()
  return sim
}

// Keep the same physical input and observe every candidate in solve order.
// During the right-cheek wipe the pad presses the face. A swimming
// stride can now clear the torso without projecting a single contact.
function captureSweep(sim) {
  const { self } = sim,
    input = sim.p.slice(),
    pair = self.pair
  let pairs
  self.pair = function (i, j) {
    pairs.push(this.which, i, j)
    pair.call(this, i, j)
  }
  return () => {
    pairs = []
    sim.p.set(input)
    const before = self.count
    self.solve()
    return { pairs, contacts: self.count - before, points: sim.p.slice() }
  }
}

test('自接触查询和投影编号在各自上限前后保持候选顺序及修正量', () => {
  const sim = posed('洗脸', 28),
    { self } = sim,
    sweep = captureSweep(sim)
  const expected = sweep()
  const { ticket, serial } = self
  assert.ok(ticket > 1 && serial > 1 && expected.contacts > 0)
  self.ticket = lastQuery - ticket
  self.serial = lastProjection - serial
  assert.deepEqual(sweep(), expected)
  assert.equal(self.ticket, lastQuery)
  assert.equal(self.serial, lastProjection)
  // Simulate marks left by the first time these values were in use.
  self.seen.fill(1)
  self.mark.fill(1)
  assert.deepEqual(sweep(), expected)
  assert.equal(self.ticket, ticket)
  assert.equal(self.serial, serial)
  assert.deepEqual(sweep(), expected)
  self.ticket = lastQuery - 1
  self.serial = lastProjection - 1
  assert.deepEqual(sweep(), expected)
  assert.deepEqual(sweep(), expected)
})

test('旧检查点的高编号和回退编号不继承上次扫掠的去重结果', () => {
  const sim = posed('洗脸', 28),
    sweep = captureSweep(sim),
    saved = captureDynamics(sim)
  assert.ok(!('ticket' in saved.self) && !('serial' in saved.self))
  const expected = sweep()
  for (const [ticket, serial] of [
    [0, 0],
    [lastQuery + 51, lastProjection + 7],
    [lastQuery - 1, lastProjection - 1]
  ]) {
    restoreDynamics(sim, { ...saved, self: { ...saved.self, ticket, serial } })
    assert.deepEqual(sweep(), expected)
    assert.ok(sim.self.ticket > 0 && sim.self.ticket <= lastQuery)
    assert.ok(sim.self.serial > 0 && sim.self.serial <= lastProjection)
  }
})

test('颈部投影跨过无符号编号边界时仍只累加每个节点一次', () => {
  const sim = posed('疾跑'),
    { neck, p, goal, mass } = sim
  sim.neckFollow = 1
  sim.iter = 1
  function project() {
    for (let i = 0; i < p.length; i++) p[i] = goal[i] + 0.04 * Math.sin(i)
    const n = neck.count
    neck.solve(p, goal, mass)
    return { count: neck.count - n, points: p.slice() }
  }
  const expected = project()
  assert.ok(expected.count > 0 && neck.size > 1)
  neck.token = lastQuery - neck.size
  assert.deepEqual(project(), expected)
  assert.equal(neck.token, lastQuery)
  neck.used.fill(1)
  assert.deepEqual(project(), expected)
  assert.equal(neck.token, neck.size)
  neck.token = lastQuery - 1
  assert.deepEqual(project(), expected)
  assert.deepEqual(project(), expected)
})
