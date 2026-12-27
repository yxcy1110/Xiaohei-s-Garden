import { test } from 'node:test'
import assert from 'node:assert/strict'
import { categories, categoryOf, visibleKeys } from '#studio/editor/control-groups.mjs'
import { defaults, groups, feet } from '#animation/motion.mjs'

test('每组手柄恰好出现在一个分类，默认姿势有可编辑参数', () => {
  const choices = Object.values(categories).flat()
  assert.deepEqual(choices.sort(), Object.keys(groups).sort())
  for (const id of choices) {
    assert.ok(categories[categoryOf(id)].includes(id), id)
    const keys = visibleKeys(id, defaults)
    assert.ok(keys.length, id)
    assert.ok(keys.every(k => Object.hasOwn(defaults, k)))
  }
})
test('四爪切换 IK 和 FK 时只显示对应参数，锁定事件和锚点不混入常规输入', () => {
  for (const id of feet) {
    const values = fk => visibleKeys(id, { ...defaults, [id + '.fk']: fk }).map(k => k.slice(id.length + 1))
    const ik = values(0),
      fk = values(1)
    for (const k of ['x', 'y', 'z', 'weight']) assert.ok(ik.includes(k) && !fk.includes(k), id + k)
    for (const k of ['upper', 'bend', 'side']) assert.ok(!ik.includes(k) && fk.includes(k), id + k)
    for (const k of ['groundX', 'groundZ', 'yaw', 'pitch'])
      assert.ok(ik.includes(k) && fk.includes(k), id + k)
    for (const k of ['lock', 'fk']) assert.ok(!ik.includes(k) && !fk.includes(k), id + k)
  }
})
test('独立尾巴保留粗细与尾根调节，软体尾巴显示跟随量，二者不覆盖原曲线', () => {
  for (const unit of [0, 1]) {
    const pose = Object.freeze({ ...defaults, 'tail.unit': unit })
    const keys = visibleKeys('tail', pose)
    assert.equal(keys.includes('tail.width'), !!unit)
    assert.equal(keys.includes('tail.root'), !!unit)
    assert.equal(keys.includes('tail.flow'), !unit)
    assert.ok(keys.includes('tail.arc') && keys.includes('tail.drape'))
  }
})
