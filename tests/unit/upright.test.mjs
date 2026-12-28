import assert from 'node:assert/strict'
import test from 'node:test'
import { paws } from '#character/rig/stance.mjs'
import { out, r } from '#tests/support/character.mjs'
import { action, rows } from '#tests/support/paw-pose.mjs'

// 在成形后的后腿表面分层量正面宽度与侧面前缘。脚掌中心不变时，
// 踝部仍可能向两边撑开，或从膝盖到脚趾直接连成一道斜坡。
function section(ids, low, high) {
  let outer = -Infinity,
    front = -Infinity,
    back = Infinity
  for (const i of ids) {
    const y = out[3 * i + 1]
    if (y < low || y > high) continue
    outer = Math.max(outer, Math.abs(out[3 * i]))
    front = Math.max(front, out[3 * i + 2])
    back = Math.min(back, out[3 * i + 2])
  }
  return { outer, front, back }
}

test('双后脚承重时膝外展，踝内收，趾端前伸，重心留在脚掌上方', () => {
  for (const [id, frames] of [
    ['讨抱', [29, 33, 42, 51, 61, 69]],
    ['捉虫', [36, 41, 52, 59, 63, 69]]
  ]) {
    const at = action(id),
      start = at(0)
    for (const t of frames) {
      const pose = at(t)
      assert.ok(r.art.com.x > pose.HR.patch.x && r.art.com.x < pose.HL.patch.x, id + ' ' + t)
      for (const key of ['HL', 'HR']) {
        const tag = id + ' ' + t + ' ' + key
        assert.equal(pose.p[key + '.stance'], 100, tag)
        assert.ok(pose[key].patch.distanceTo(start[key].patch) < 0.001, tag)
        const ids = rows[paws.indexOf(key)]
        const sole = section(ids, -0.005, 0.015)
        const toe = section(ids, 0, 0.085)
        const ankle = section(ids, 0.115, 0.165)
        const knee = section(ids, 0.23, 0.32)
        assert.ok(r.art.com.z > sole.back && r.art.com.z < sole.front, tag)
        assert.ok(ankle.outer - sole.outer < 0.07 && knee.outer - ankle.outer > 0.015, tag)
        assert.ok(toe.front - ankle.front > 0.014 && toe.front - sole.front > 0.025, tag)
      }
    }
  }
})
