import assert from 'node:assert/strict'
import test from 'node:test'
import { Trail } from '#game/movement/path.mjs'
import { plainGround } from '#tools/build/navigation.mjs'
import { stage } from '#tests/support/geometry.mjs'

const ground = plainGround()

function linked(obstacles, table) {
  const t = new Trail(obstacles)
  if (table) t.readGround = () => table
  t.connect()
  return t
}

const arcs = t => [...t.hops].map(([key, dest]) => [key, dest.map(v => v.key)])
const computed = t => t.cells.filter(v => v !== undefined).length

test('裸地跳石只展开实际候选，保留原先每个起跳点的完整顺序', () => {
  for (const obstacles of [[], stage()]) {
    const full = linked(obstacles),
      fast = linked(obstacles, ground)
    assert.deepEqual(arcs(fast), arcs(full))
    assert.ok(computed(fast) < computed(full) / 2)
    for (const table of [
      { unit: ground.unit, words: ground.words },
      { ...ground, unit: ground.unit + 1 },
      { ...ground, jumps: ground.jumps.slice(1) },
      { ...ground, jumps: ground.jumps.map(() => null) }
    ]) {
      const legacy = linked(obstacles, table)
      assert.deepEqual(arcs(legacy), arcs(full))
      assert.equal(computed(legacy), computed(full))
    }
  }
})

test('一根临时柱子可单独截断跳跃走廊，也可封住落点', () => {
  const empty = linked([], ground),
    a = empty.rocks[0],
    b = empty.hops.get(a.key).find(v => v.stone < 0 && Math.hypot(v.x - a.x, v.z - a.z) > 2)
  assert.ok(b)
  const far = Array.from({ length: 24 }, (_, i) => [i, -15, 0.1])
  for (const rate of [4 / 9, 1]) {
    const post = [a.x + rate * (b.x - a.x), a.z + rate * (b.z - a.z), 0.04]
    const obstacles = [...far, post]
    const full = linked(obstacles),
      fast = linked(obstacles, ground)
    assert.deepEqual(arcs(fast), arcs(full))
    assert.equal(!!fast.get(b.key), rate < 1)
    assert.ok(!fast.hops.get(a.key)?.some(n => n.key === b.key))
    assert.ok(!fast.hops.get(b.key)?.some(n => n.key === a.key))
  }
})
