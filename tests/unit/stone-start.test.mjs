import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { Vector3 } from '#three/three.module.js'
import { paws } from '#character/rig/stance.mjs'
import { cranium } from '#game/character/landmarks.mjs'
import { stones } from '#game/world/terrain/terrain.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { traverse } from '#tests/support/traverse.mjs'

const rad = Math.PI / 180
const walk = (n, angle) => [n / HZ, Math.sin(angle * rad), Math.cos(angle * rad)]
const solid = stage()

// Walk into the gap from level ground, stop, turn a quarter, then set
// off again. The right heel trails the body beside the first stone.
for (const soft of [false, true]) {
  test('两石间停步左转再走，后跟不把对侧脚掌顶离地面 · ' + (soft ? '软体' : '骨骼'), () => {
    const approach = 82 + 60 + 180
    const input = [
      { x: -13.9, z: 29.4, yaw: 15 * rad },
      walk(82, 15),
      [60 / HZ],
      [180 / HZ, 0, 0, 0, '左转'],
      walk(30, 92),
      [40 / HZ]
    ]
    const count = [0, 0, 0, 0]
    const v = new Vector3()
    let last
    const {
      summary: q,
      seq,
      issues
    } = traverse(
      '停稳再走',
      soft,
      1,
      input,
      ({ st, d, g }, mesh, i) => {
        if (i < approach) return
        if (i === approach) {
          const [x, z, radius] = stones[0]
          assert.equal(st.id, '站立')
          assert.ok(d.trail.room(st.x, st.z, 0, -1, st.y))
          assert.ok(Math.hypot(st.x - x, st.z - z) < radius + 0.85)
        } else {
          for (const [n, f] of paws.entries()) if (st.p[f + '.stance'] >= 99.95) count[n]++
        }
        const head = new Vector3()
        for (const j of cranium) head.add(v.fromArray(mesh, j * 3))
        g.toWorld(head.divideScalar(cranium.length))
        if (last) assert.ok(head.distanceTo(last) < 0.06, '起步时头部单步位移 ' + head.distanceTo(last))
        last = head
      },
      solid
    )
    assert.deepEqual(
      seq.map(row => row.id),
      ['行走', '站立', '左转', '站立', '行走', '站立']
    )
    assert.deepEqual(count, [23, 17, 36, 0], '保留原来的承重时长')
    assert.equal(q.checked, approach + 70)
    assert.deepEqual(issues, [])
    assert.ok(q.minJ > 0.18 && q.maxVol < 2)
    assert.ok(q.minSoleGap > -0.009 && q.maxSoleGap < 0.012, '爪底间隙 ' + q.maxSoleGap)
    assert.ok(q.maxSlide < 0.007, '承重滑移 ' + q.maxSlide)
  })
}
