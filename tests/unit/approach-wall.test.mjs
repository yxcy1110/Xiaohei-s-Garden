import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { stagePoint } from '#game/world/terrain/units.mjs'
import { gameLibrary } from '#tools/build/content.mjs'
import { stage } from '#tests/support/geometry.mjs'

const lib = gameLibrary()
// End of a stride against pairs of obstacles in the actual courtyard.
// The last row faces the gap between the first two stepping stones.
const stops = [
  [-0.702620338, -19.515356161, -2.350911103, -2.894244116],
  [7.296983658, -15.132538586, 2.773823902, 3.073295063],
  [-4.07975362, -19.673691148, -2.378999965, -2.429089815],
  [-10.409165783, 31.149638073, -0.602465534, -0.114108087]
]
const keys = (a, rate = 0) => ({ x: Math.sin(a), z: Math.cos(a), slow: rate < 0, fast: rate > 0 })

function reachCabinet(d, lastSteps) {
  d.reset(stagePoint({ x: 6, z: -43, yaw: Math.PI }))
  const aim = stops[0][3]
  for (const [n, a, rate] of [
    [63, -0.930673398, -1],
    [132, aim, 1],
    [69, aim, 0],
    [lastSteps, aim, 1]
  ])
    for (let i = 0; i < n; i++) d.step(keys(a, rate))
  return aim
}

test('疾跑抵住夹角后自然收步，松手再短按能立即转向', () => {
  const d = new Driver(lib, stage())
  const aim = reachCabinet(d, 136)
  const { x, z, a } = d
  assert.ok(Math.hypot(x - stops[0][0], z - stops[0][1]) < 0.01)
  for (let i = 0; i < HZ; i++) assert.equal(d.step(keys(aim + 0.033 * Math.sin(i / 6))).id, '站立')
  for (let i = 0; i < 17; i++) d.step()
  assert.equal(d.a, a)
  const turn = keys(aim - 1.23)
  assert.notEqual(d.step(turn).yaw, a)
  for (let i = 1; i < 9; i++) d.step(turn)
  assert.ok(Math.hypot(d.x - x, d.z - z) > 0)
  for (let i = 0; i < HZ; i++) d.step()
  assert.equal(d.id, '站立')
})

test('靠柜时同一方向慢走能收步，疾跑仍可擦边出去', () => {
  const d = new Driver(lib, stage())
  for (const [lastSteps, rate] of [
    [40, -1],
    [40, 0],
    [40, 1],
    [95, 1]
  ]) {
    const along = keys(reachCabinet(d, lastSteps) + 0.39, rate)
    const { x, z } = d
    for (let i = 0; i < 260; i++) {
      const q = d.step(along)
      if (rate <= 0 && i >= HZ / 2) assert.equal(q.id, '站立')
    }
    if (rate > 0) assert.ok(Math.hypot(d.x - x, d.z - z) > 0.5)
  }
})

test('顶住障碍后持续按键不反复起步，转身和跳跃仍立即受理', () => {
  const d = new Driver(lib, stage())
  for (const [x, z, yaw, aim] of stops) {
    d.reset({ x, z, yaw })
    for (let i = 0; i < 3 * HZ; i++) {
      const q = d.step(keys(aim, Math.floor(i / HZ) - 1))
      assert.equal(q.id, '站立')
      assert.equal(q.yaw, yaw)
      assert.equal(q.move, 0)
    }
    const away = keys(aim + Math.PI)
    const first = d.step(away)
    assert.equal(first.id, '行走')
    assert.notEqual(first.yaw, yaw)
    for (let i = 1; i < HZ; i++) d.step(away)
    assert.ok(Math.hypot(d.x - x, d.z - z) > 0.3)

    d.reset({ x, z, yaw })
    const push = keys(aim)
    d.step(push)
    assert.ok(d.request('跳跃'))
    assert.equal(d.step(push).id, '跳跃')
  }
})

test('贴边的短按、慢走和疾跑能走出窄口，旧版保持原来的起步', () => {
  const [x, z, yaw, aim] = stops[1]
  const d = new Driver(lib, stage())
  for (const rate of [-1, 0, 1]) {
    d.reset({ x, z, yaw })
    for (let i = 0; i < 9; i++) d.step(keys(aim))
    d.step({})
    const along = keys(aim + (rate > 0 ? 0.12 : 0.13), rate)
    assert.notEqual(d.step(along).id, '站立')
    for (let i = 1; i < HZ + HZ / 2; i++) d.step(along)
    assert.ok(Math.hypot(d.x - x, d.z - z) > 0.2)
  }
  d.lively = false
  d.reset({ x, z, yaw })
  assert.equal(d.step(keys(aim)).id, '行走')
})

test('抵住门口或石角后能收足，剩余的前向间隙不会引发重复起步', () => {
  const d = new Driver(lib, stage())
  for (const [index, gap, turn] of [
    [2, 0.017, -0.033],
    [3, 0.073, 0.033],
    [3, 0.073, 0.1]
  ]) {
    const [x, z, yaw, aim] = stops[index]
    d.reset({ x: x - gap * Math.sin(aim), z: z - gap * Math.cos(aim), yaw })
    const push = keys(aim + turn, 1)
    let changes = 0
    for (let i = 0; i < 2 * HZ; i++) {
      const id = d.id
      if (d.step(push).id !== id) changes++
    }
    assert.ok(changes <= 2)
    assert.equal(d.id, '站立')
    const away = keys(aim + Math.PI)
    assert.equal(d.step(away).id, '行走')
    for (let i = 1; i < HZ; i++) d.step(away)
    assert.ok(Math.hypot(d.x - x, d.z - z) > 0.3)
  }
})

test('单柱、同向的相邻柱面与夹角的开放侧都能擦边通过', () => {
  const d = new Driver(lib)
  const { x, z } = d
  const post = a => [x + 1.084 * Math.sin(a), z + 1.084 * Math.cos(a), 0.35]
  for (const [solid, yaw, aim] of [
    [[post(0)], 0, 0.105],
    [[post(0), post(0.21)], 0.22, 0.12],
    [[post(0), post(1)], 0.22, -0.12]
  ]) {
    d.setObstacles(solid)
    d.reset({ x, z, yaw })
    const along = keys(aim, 1)
    assert.equal(d.step(along).id, '行走')
    for (let i = 1; i < HZ + HZ / 2; i++) d.step(along)
    assert.ok(Math.hypot(d.x - x, d.z - z) > 0.2)
  }
})
