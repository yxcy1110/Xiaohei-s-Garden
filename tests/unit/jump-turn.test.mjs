import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { stones } from '#game/world/terrain/terrain.mjs'
import { traverse } from '#tests/support/traverse.mjs'

// Steering starts before the jump. A slow enough start still uses the
// standing jump, so the loaded hind paws must pivot about their prints.
const [x, z, radius] = stones[2]
const atRim = { x, z: z - radius - 0.72, yaw: 0 }
const yard = { x: 0, z: 0, yaw: 0 }

for (const [origin, steps, angle, soft, expected] of [
  [atRim, 6, 1.19, true, 8],
  [atRim, 9, -1.19, true, 7],
  [atRim, 6, -1.19, false, 7],
  [yard, 4, 1.19, false, 23]
]) {
  const label = origin === yard ? '平地' : '石沿'
  test(`${label}转向 ${steps} 步后跳起，后掌在蹬离前不滑动 · ${soft ? '软体' : '骨骼'}`, () => {
    const dx = Math.sin(angle),
      dz = Math.cos(angle)
    const input = [origin, [10 / HZ], [steps / HZ, dx, dz, 1], [38 / HZ, dx, dz, 1, '跳跃']]
    let planted = 0,
      start,
      turn = 0
    const { summary: q, issues } = traverse('转身起跳', soft, 1, input, ({ st, d }) => {
      if (st.id !== '跳跃' || st.t >= 5) return
      assert.equal(d.jump.moving, false)
      start ??= st.yaw
      turn = Math.abs(st.yaw - start)
      if (st.p['HR.stance'] >= 99.95) planted++
    })
    assert.ok(turn > 0.25)
    assert.equal(planted, expected)
    assert.deepEqual(issues, [])
    assert.equal(q.steps, q.checked)
    assert.ok(q.maxSlide < 0.007, '承重脚偏离脚印 ' + q.maxSlide)
    assert.ok(q.minSoleGap > -0.009 && q.maxSoleGap < 0.012)
    assert.ok(q.minJ > 0.18 && q.maxVol < 2)
  })
}
