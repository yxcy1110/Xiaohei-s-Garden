import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { Vector3 } from '#three/three.module.js'
import { roomAt } from '#game/movement/collision.mjs'
import { cranium } from '#game/character/landmarks.mjs'
import { height, stones } from '#game/world/terrain/terrain.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { traverse } from '#tests/support/traverse.mjs'

const solid = stage()
const go = (ticks, angle, fast = 1) => [ticks / HZ, Math.sin(angle), Math.cos(angle), fast]

// Check the final mesh as the outer forepaw passes its hock. Contact
// with the side of the stone must not lift the opposite pair of pads.
function turn(name, physics, start, moves, free) {
  assert.ok(roomAt(start.x, start.z, 0, height(start.x, start.z)))
  const heights = [],
    v = new Vector3()
  let supported = 0
  const { summary: q, issues } = traverse(
    name,
    physics,
    1,
    [start, [9 / HZ], ...moves],
    ({ st, g }, out) => {
      const load = ['FL', 'FR', 'HL', 'HR'].map(f => st.p[f + '.stance'])
      if (load[free] < 1 && load.filter(s => s >= 99.95).length >= 2) supported++
      heights.push(cranium.reduce((y, i) => y + g.toWorld(v.fromArray(out, i * 3)).y, 0) / cranium.length)
    },
    solid
  )
  assert.deepEqual(issues, [])
  assert.equal(q.checked, q.steps)
  assert.ok(supported > 0, name + ' 须实际摆爪且有两脚在承重')
  assert.ok(q.minJ > 0.18 && q.maxVol < 2)
  assert.ok(q.maxSlide < 0.007, name + ' 滑移 ' + q.maxSlide)
  assert.ok(q.minSoleGap > -0.009 && q.maxSoleGap < 0.012, name + ' 脚掌离地 ' + q.maxSoleGap)
  for (let i = 2; i < heights.length; i++)
    assert.ok(HZ * Math.abs(heights[i] - 2 * heights[i - 1] + heights[i - 2]) < 8, name + ' 头部抖动')
}

for (const physics of [false, true]) {
  const mode = physics ? '软体' : '骨骼'
  test('绕过石沿时，外侧前脚与承重的后腿错开 · ' + mode, () => {
    const [x, z, radius] = stones[0]
    for (const [side, angle] of [
      [0, 1.1],
      [-0.05, 1.03]
    ]) {
      const start = { x: x + side, z: z - radius - 0.84, yaw: 0.14 }
      turn('外侧绕过', physics, start, [go(60, angle)], 1)
    }
  })

  test('向石头一侧转身，摆出的内侧前脚不会顶起整只猫 · ' + mode, () => {
    const [x, z, radius] = stones[2]
    const start = {
      x: x - (radius + 0.77) * Math.sin(0.5),
      z: z - (radius + 0.77) * Math.cos(0.5),
      yaw: -0.6
    }
    turn('内侧摆爪', physics, start, [go(56, 1.43)], 0)
  })
}
