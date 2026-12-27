import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { feet } from '#animation/motion.mjs'
import { stones } from '#game/world/terrain/terrain.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { traverse } from '#tests/support/traverse.mjs'

// Test the drawn pads through compression and toe-off. Contact flags
// alone cannot tell whether a collision lifted the whole body.
function takeoff(input, soft, solid) {
  const start = Math.round(input[1][0] * HZ)
  const contacts = [0, 0, 0, 0]
  let initial,
    air = 0,
    planted = 0
  const { summary: q, issues } = traverse(
    '石前起跳',
    soft,
    1,
    input,
    ({ st, d }, _, step) => {
      if (step <= start) {
        assert.notEqual(st.id, '跳跃')
        return
      }
      assert.equal(st.id, '跳跃')
      initial ??= d.jump.initial
      if (st.t < 5) {
        assert.equal(st.air, 0)
        for (const [i, foot] of feet.entries()) if (st.p[foot + '.stance'] >= 99.95) contacts[i]++
      }
      if (st.t >= 24 && !st.air && feet.every(foot => st.p[foot + '.stance'] >= 99.95)) planted++
      air = Math.max(air, st.air)
    },
    solid
  )
  assert.deepEqual(issues, [])
  assert.equal(q.steps, q.checked)
  assert.ok(air > 0.17)
  assert.ok(q.minJ > 0.18 && q.maxVol < 2)
  assert.ok(q.minSoleGap > -0.009 && q.maxSoleGap < 0.012 && q.maxSlide < 0.007)
  return { initial, contacts, planted }
}

test('高台前刹停原地跳或斜跑起跳，蓄力和落地都不会被下巴顶起', () => {
  const [x, z, radius] = stones[1]
  for (const [yaw, steps, soft] of [
    [0, 41, true],
    [0.33, 33, false]
  ]) {
    const dx = Math.sin(yaw),
      dz = Math.cos(yaw),
      start = radius + 1.86
    const input = [
      { x: x - dx * start, z: z - dz * start, yaw },
      [steps / HZ, dx, dz, 1],
      yaw === 0 ? [148 / HZ, 0, 0, 0, '跳跃'] : [38 / HZ, dx, dz, 1, '跳跃']
    ]
    const { initial, contacts, planted } = takeoff(input, soft, stage())
    if (yaw === 0) {
      assert.equal(initial, 0)
      assert.deepEqual(contacts, [8, 8, 12, 12])
      assert.ok(planted >= 30)
    } else {
      assert.ok(initial > 2)
      assert.deepEqual(contacts, [3, 3, 3, 4])
    }
  }
})

test('贴石原地转向起跳，前腕越过石沿时后脚仍能蹬地', () => {
  const [x, z, radius] = stones[2]
  const input = [
    { x, z: z - radius - 0.72, yaw: 0 },
    [10 / HZ],
    [38 / HZ, Math.sin(1.19), Math.cos(1.19), 1, '跳跃']
  ]
  const { initial, contacts } = takeoff(input, false)
  assert.equal(initial, 0)
  assert.deepEqual(contacts, [19, 19, 23, 23])
})
