import assert from 'node:assert/strict'
import test from 'node:test'
import { HZ } from '#core/time.mjs'
import { rad } from '#core/math.mjs'
import { cranium } from '#game/character/landmarks.mjs'
import { roomAt } from '#game/movement/collision.mjs'
import { height, stones } from '#game/world/terrain/terrain.mjs'
import { Vector3 } from '#three/three.module.js'
import { stage } from '#tests/support/geometry.mjs'
import { traverse } from '#tests/support/traverse.mjs'

const solid = stage()
const feet = ['FL', 'FR', 'HL', 'HR']

// Hold the same stick through the whole turn. Speed changes and foot
// transfers must come from the driver, including the turn back to a walk.
function pass(name, physics, stone, angle, offset, ticks, prints) {
  const [x, z, radius] = stone
  const yaw = (angle + offset) * rad
  const start = {
    x: x - (radius + 1.7) * Math.sin(angle * rad),
    z: z - (radius + 1.7) * Math.cos(angle * rad),
    yaw
  }
  assert.ok(roomAt(start.x, start.z, 0, height(start.x, start.z)))
  const input = [start, [ticks / HZ, Math.sin(yaw), Math.cos(yaw), 1]]
  const v = new Vector3(),
    head = [],
    supports = [0, 0, 0, 0]
  const {
    summary: q,
    seq,
    issues
  } = traverse(
    name,
    physics,
    1,
    input,
    ({ st, g }, out) => {
      for (let i = 0; i < feet.length; i++) if (st.p[feet[i] + '.stance'] >= 99.95) supports[i]++
      head.push(cranium.reduce((sum, i) => sum + g.toWorld(v.fromArray(out, i * 3)).y, 0) / cranium.length)
    },
    solid
  )
  assert.deepEqual(issues, [])
  assert.equal(q.checked, ticks)
  assert.ok(seq.some((item, i) => item.id === '行走' && seq[i - 1]?.id === '疾跑'))
  assert.deepEqual(supports, prints)
  assert.ok(q.minJ > 0.18 && q.maxVol < 2, name + ' 体积偏差 ' + q.maxVol)
  assert.ok(
    q.minSoleGap > -0.009 && q.maxSoleGap < 0.012 && q.maxSlide < 0.007,
    name + ' 足底间隙 ' + q.maxSoleGap
  )
  for (let i = 2; i < head.length; i++)
    assert.ok(HZ * Math.abs(head[i] - 2 * head[i - 1] + head[i - 2]) < 8, name + ' 头部抖动')
}

for (const physics of [false, true]) {
  const mode = physics ? '软体' : '骨骼'
  test('石前从疾跑换回行走，前腕随步态收回 · ' + mode, () => {
    pass('换步收腕', physics, stones[0], 340, 15, 60, [0, 7, 3, 11])
  })
  test('转向回正时摆动的脚尖不把承重脚顶离地面 · ' + mode, () => {
    pass('转弯回正', physics, stones[0], 320, -5, 162, [12, 47, 55, 45])
  })
  test('绕过相邻踏石时低头和抬头不挤压躯干 · ' + mode, () => {
    pass('绕过相邻石', physics, stones[2], 310, -15, 175, [22, 28, 32, 26])
  })
}

test('疾跑掠过石头侧面时前腕展开，后腿不挤进腹侧', () => {
  pass('疾跑擦过石侧', false, stones[0], 50, 5, 290, [36, 27, 40, 38])
})

test('继续贴着石缘转向，收回的前腕避开躯干', () => {
  pass('侧转收腕', false, stones[0], 320, -4, 270, [66, 117, 121, 100])
})
