import test from 'node:test'
import assert from 'node:assert/strict'
import { feet } from '#animation/motion.mjs'
import { HZ } from '#core/time.mjs'
import { roomAt } from '#game/movement/collision.mjs'
import { height, stones } from '#game/world/terrain/terrain.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { traverse } from '#tests/support/traverse.mjs'

const [x, z, radius] = stones[0]
const solid = stage()
const start = (gap, yaw = 0) => ({ x, z: z - radius - gap, yaw })

// Check the actual prints and the number of fully loaded steps. Folding
// an approaching wrist must not shorten either part of the push.
function check(input, soft, jumps, stationary = false) {
  const origin = input[0]
  assert.ok(roomAt(origin.x, origin.z, 0, height(origin.x, origin.z)))
  const support = [0, 0, 0, 0]
  const { summary: q, issues } = traverse(
    '低石前站定起跳',
    soft,
    1,
    input,
    ({ st, d }) => {
      if (stationary) {
        assert.equal(st.x, origin.x)
        assert.equal(st.z, origin.z)
      }
      if (st.id !== '跳跃' || st.t >= 5) return
      assert.equal(d.jump.moving, false)
      assert.equal(st.air, 0)
      for (const [i, foot] of feet.entries()) if (st.p[foot + '.stance'] >= 99.95) support[i]++
    },
    solid
  )
  assert.deepEqual(
    support,
    [19, 19, 23, 23].map(n => n * jumps)
  )
  assert.deepEqual(issues, [])
  assert.equal(q.checked, q.steps)
  assert.ok(q.minJ > 0.18 && q.maxVol < 2)
  assert.ok(q.minSoleGap > -0.009 && q.maxSoleGap < 0.012 && q.maxSlide < 0.007)
}

test('贴低石原地连跳，落回原处后四掌仍能站稳', () => {
  check([start(0.58), [11 / HZ], [169 / HZ, 0, 0, 0, '跳跃'], [182 / HZ, 0, 0, 0, '跳跃']], true, 2, true)
})

test('斜站在低石旁按跳并向前，前臂折回时后掌仍能蹬地', () => {
  check([start(0.736, -0.31), [11 / HZ], [39 / HZ, 0, 1, 1, '跳跃']], false, 1)
})

test('走到低石前停下再跳，肩和下巴都不会把承重脚顶离地面', () => {
  for (const n of [37, 88])
    check([start(1.7), [n / HZ, 0, 1], [90 / HZ], [38 / HZ, 0, 1, 1, '跳跃']], true, 1)
})
