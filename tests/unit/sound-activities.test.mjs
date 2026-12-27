// Whole activities from order to end, heard by their real contact markers.
import test from 'node:test'
import assert from 'node:assert/strict'
import { count, garden, lib } from '#tests/support/sound-garden.mjs'

test('喝水六口、进食两口、铜钱四拍都跟着真实标记', () => {
  const g = garden(),
    { life } = g.k.environment
  const until = (id, limit) => {
    g.take()
    assert.ok(life.command(id, g.k))
    for (let i = 0; i < limit && life.q.task; i++) g.run(1)
    assert.equal(life.q.task, null, id + ' 没有完成')
    return g.take()
  }
  assert.equal(count(until('喝水', 1400), '舔水'), 6)
  const meal = until('进食', 1800)
  assert.equal(count(meal, '咀嚼'), 2)
  assert.equal(count(meal, '开饭'), 1)
  g.k.reset()
  g.run(20)
  assert.equal(until('引金', 600).filter(a => a.startsWith('铜钱')).length, lib.引金.end > 100 ? 5 : 4)
})
