import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { Vector3 } from '#three/three.module.js'
import { paws } from '#character/rig/stance.mjs'
import { cranium } from '#game/character/landmarks.mjs'
import { stones } from '#game/world/terrain/terrain.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { traverse } from '#tests/support/traverse.mjs'

const solid = stage()

// Reach the lip by walking. Let all four pads settle before turning in place.
// Inspect the mesh through the approach, both foot transfers and the next stand.
for (const soft of [false, true]) {
  for (const [turn, sign, locked] of [
    ['左转', 1, [54, 50, 61, 62]],
    ['右转', -1, [50, 54, 62, 61]]
  ]) {
    test('紧贴踏石原地' + turn + '，承重爪不蹬空 · ' + (soft ? '软体' : '骨骼'), () => {
      const input = [{ x: -13.8, z: 29.4, yaw: 0 }, [82 / HZ, 0, 1], [60 / HZ], [145 / HZ, 0, 0, 0, turn]]
      const count = [0, 0, 0, 0]
      const v = new Vector3()
      let origin, lastHead
      const {
        summary: q,
        seq,
        issues,
        last
      } = traverse(
        '石边' + turn,
        soft,
        1,
        input,
        ({ st, g }, mesh, i) => {
          if (i < 142) return
          if (i === 142) {
            const [x, z, radius] = stones[0]
            assert.equal(st.id, '站立')
            assert.ok(Math.hypot(st.x - x, st.z - z) < radius + 0.72)
            origin = { x: st.x, z: st.z }
          }
          assert.equal(st.x, origin.x)
          assert.equal(st.z, origin.z)
          if (st.id === turn) {
            for (const [n, f] of paws.entries()) if (st.p[f + '.stance'] >= 99.95) count[n]++
          }
          const head = new Vector3()
          for (const j of cranium) head.add(v.fromArray(mesh, j * 3))
          g.toWorld(head.divideScalar(cranium.length))
          if (lastHead)
            assert.ok(head.distanceTo(lastHead) < 0.06, '转身时头部单步位移 ' + head.distanceTo(lastHead))
          lastHead = head
        },
        solid
      )
      assert.deepEqual(
        seq.map(row => row.id),
        ['行走', '站立', turn, '站立']
      )
      assert.equal(seq[2].step, 143)
      assert.equal(seq[3].step, 244)
      assert.ok(Math.abs(last[2] - (sign * Math.PI) / 2) < 1e-6)
      assert.deepEqual(count, locked, '保留每只脚原来的承重时长')
      assert.equal(q.checked, 287)
      assert.deepEqual(issues, [])
      assert.ok(q.minJ > 0.18 && q.maxVol < 2)
      assert.ok(q.minSoleGap > -0.009 && q.maxSoleGap < 0.012, '爪底间隙 ' + q.maxSoleGap)
      assert.ok(q.maxSlide < 0.007, '承重滑移 ' + q.maxSlide)
    })
  }
}
