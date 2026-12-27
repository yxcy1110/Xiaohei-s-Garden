import assert from 'node:assert/strict'
import test from 'node:test'
import { sample } from '#animation/motion.mjs'
import { pack } from '#character/playback/pose-frame.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { Pipeline } from '#game/character/pipeline.mjs'
import { Kit } from '#game/simulation.mjs'
import { gameLibrary } from '#tools/build/content.mjs'
import { K, inverses, rest } from '#tests/support/character.mjs'

test('单线程能发出五步预取和本步请求，持续不回信时仍有上限', () => {
  const sent = []
  const solved = []
  const pipe = new Pipeline({ xPose: [], cPose: [], pose: p => solved.push(p.i) }, false)
  const slot = { ready: true, count: 0, w: { postMessage: row => sent.push(row.index) } }
  pipe.jobs.push(slot)
  for (let i = 1; i <= 5; i++) assert.equal(pipe.push({ p: { i } }), null)
  assert.equal(pipe.push({ p: { i: 6 } }).p.i, 1)
  assert.deepEqual(sent, [1, 2, 3, 4, 5, 6])
  for (let i = 7; i <= 12; i++) pipe.push({ p: { i } })
  assert.deepEqual([sent.length, slot.count, pipe.queue.length, pipe.pending.size], [6, 6, 5, 5])
  assert.deepEqual(solved, [1, 2, 3, 4, 5, 6, 7])
})

test('站姿、承重和预取线程使用同一组足底行，保留原细分顺序和带符号权重', () => {
  const lib = gameLibrary()
  const local = new Rig(K, inverses)
  const kit = new Kit(local, rest, lib)
  const plant = local.art.plant
  const { renderOffsets: o, renderColumns: c, renderWeights: w } = K
  for (const [leg, ids] of plant.ids.entries()) {
    const set = new Set(ids)
    const expected = []
    for (let i = 0; i < o.length - 1; i++) {
      let sum = 0
      for (let j = o[i]; j < o[i + 1]; j++) if (set.has(c[j])) sum += w[j]
      if (sum > 0.7) expected.push(i)
    }
    assert.deepEqual([...kit.g.soles.rows[leg].ids], expected)
    assert.equal(plant.rows?.[leg], kit.g.soles.rows[leg].ids)
  }
  const other = new Rig(K, inverses)
  other.art.plant.rows = structuredClone(plant.rows)
  for (const name of ['疾跑', '行走', '跳跃', '站立']) {
    const p = sample(lib[name], lib[name].end / 4)
    assert.deepEqual(pack(other.pose(p)), pack(local.pose(p)))
  }
})

test('首次本地备用求解不推进输入或物理，仍从同一个站姿开始并延迟五步', () => {
  const lib = gameLibrary()
  const direct = new Kit(new Rig(K, inverses), rest, lib)
  const ahead = new Kit(new Rig(K, inverses), rest, lib, { parallel: true })
  assert.deepEqual([direct.pipe.delay, ahead.pipe.delay, ahead.pipe.index], [0, 5, 0])
  assert.deepEqual(ahead.pipe.queue, [])
  assert.deepEqual(ahead.st, direct.st)
  assert.deepEqual(pack(ahead.r), pack(direct.r))
  assert.deepEqual(ahead.s.p, direct.s.p)
  assert.deepEqual(ahead.s.vel, direct.s.vel)
  const input = { x: 0.5, z: -1, fast: true }
  const first = ahead.st
  for (let i = 0; i < 5; i++) {
    ahead.tick(input)
    assert.equal(ahead.st, first)
  }
  ahead.tick(input)
  direct.tick(input)
  assert.deepEqual(ahead.st, direct.st)
  assert.deepEqual(pack(ahead.r), pack(direct.r))
  assert.deepEqual(ahead.s.p, direct.s.p)
  assert.deepEqual(ahead.s.vel, direct.s.vel)
})
