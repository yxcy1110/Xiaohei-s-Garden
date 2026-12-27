import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { footprint } from '#character/rig/stance.mjs'
import { height, stones } from '#game/world/terrain/terrain.mjs'
import { roomAt } from '#game/movement/collision.mjs'
import { traverse } from '#tests/support/traverse.mjs'

// Standing next to a high stone is safe. The first step away from it
// should prepare the next print without moving the foot still in use.
const [x, z, radius] = stones[2]
const start = { x, z: z - radius - 0.72, yaw: 0 }
const go = (n, angle, act) => [n / HZ, Math.sin(angle), Math.cos(angle), 1, act]

function check({ summary: q, issues }) {
  assert.deepEqual(issues, [])
  assert.equal(q.checked, q.steps)
  assert.ok(q.minJ > 0.18 && q.maxVol < 2)
  assert.ok(q.minSoleGap > -0.009 && q.maxSoleGap < 0.012)
  assert.ok(q.maxSlide < 0.007, '承重脚偏离脚印 ' + q.maxSlide)
}

for (const physics of [false, true]) {
  const mode = physics ? '软体' : '骨骼'
  test('贴着跳石转向，松键停稳再走，左右前脚都不会被拉开 · ' + mode, () => {
    assert.ok(roomAt(start.x, start.z, 0, height(start.x, start.z)))
    for (const dir of [-1, 1]) {
      const angle = dir * 2.1,
        input = [start, [5 / HZ], go(5, angle), [27 / HZ], go(25, angle)],
        leg = dir < 0 ? 1 : 0,
        key = (leg ? 'FR' : 'FL') + '.stance'
      let prior,
        last,
        starts = 0
      const result = traverse('转身重启', physics, 1, input, ({ st, g }, out) => {
        const foot = g.toWorld(footprint(out, g.soles.rows[leg].ids))
        if (prior?.id === '站立' && st.id === '行走' && ++starts === 2) {
          assert.ok(prior.p[key] >= 99.95 && st.p[key] >= 99.95, '同一只前脚仍在承重')
          assert.ok(foot.distanceTo(last) < 0.007, '转身第一步拖动前掌 ' + foot.distanceTo(last))
        }
        prior = st
        last = foot
      })
      assert.equal(starts, 2)
      check(result)
    }
  })

  test('贴着跳石转向起步，淡入中起跳前臂不折穿 · ' + mode, () => {
    const route = [start, [10 / HZ], go(14, 1.19), go(39, 1.19, '跳跃')]
    const result = traverse('转向起跳', physics, 1, route)
    assert.deepEqual(
      result.seq.map(s => s.id),
      ['站立', '行走', '跳跃']
    )
    check(result)
  })
}
