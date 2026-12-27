import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { Vector3 } from '#three/three.module.js'
import { feet } from '#animation/motion.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { stones } from '#game/world/terrain/terrain.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { lib, traverse } from '#tests/support/traverse.mjs'

const [x, z, radius] = stones[1]
const start = { x, z: z - radius - 1.86, yaw: 0 }

function across(steps, degrees) {
  const yaw = (degrees * Math.PI) / 180
  return [start, [steps / HZ, 0, 1, 1], [60 / HZ, Math.sin(yaw), Math.cos(yaw), 1, '跳跃'], [1]]
}

// Aim to either side of the middle stone. An ankle brushing the adjacent
// rim used to lift the other pads even while all four still bore weight.
for (const [steps, angle, soft] of [
  [41, -90, true],
  [37, 82, false]
]) {
  test(`横跳到相邻石侧面，四掌落稳 · ${soft ? '软体' : '骨骼'}`, () => {
    const [a, b, r, top] = stones[angle < 0 ? 0 : 2]
    const v = new Vector3()
    let planted = 0,
      clearance = Infinity
    const { summary: q, issues } = traverse(
      '石侧着地',
      soft,
      1,
      across(steps, angle),
      ({ st, g }, mesh) => {
        if (st.id !== '跳跃' || st.t < 24 || st.air) return
        assert.ok((st.x - x) * Math.sign(angle) > 1.3)
        assert.ok(Math.hypot(st.x - a, st.z - b) > r)
        if (feet.every(foot => st.p[foot + '.stance'] >= 99.95)) planted++
        // The chin can dip below the top after the paws are already safe.
        for (let i = 0; i < mesh.length; i += 3) {
          g.toWorld(v.fromArray(mesh, i))
          if ((v.x - a) ** 2 + (v.z - b) ** 2 < r * r) clearance = Math.min(clearance, v.y - top)
        }
      },
      stage()
    )
    assert.ok(planted >= 30)
    assert.deepEqual(issues, [])
    assert.equal(q.steps, q.checked)
    assert.ok(q.minJ > 0.18 && q.maxVol < 2)
    assert.ok(q.minSoleGap > -0.009 && q.maxSoleGap < 0.012)
    assert.ok(q.maxSlide < 0.007)
    assert.ok(Number.isFinite(clearance) && clearance > 0, '小猫越过石沿的余量 ' + clearance)
  })
}

test('斜向越过第一石，落地收势时后掌也能离开石沿', () => {
  const [a, b, r] = stones[0]
  const yaw = (32 * Math.PI) / 180,
    dx = Math.sin(yaw),
    dz = Math.cos(yaw)
  const input = [
    { x: a - (r + 2.5) * dx, z: b - (r + 2.5) * dz, yaw },
    [33 / HZ, dx, dz, 1],
    [60 / HZ, dx, dz, 1, '跳跃'],
    [1]
  ]
  let loaded = 0
  const { summary: q, issues } = traverse(
    '斜向越石',
    true,
    1,
    input,
    ({ st }) => {
      if (st.id !== '跳跃' || st.t < 24 || st.air) return
      assert.ok((st.x - a) * dx + (st.z - b) * dz > r)
      if (feet.every(foot => st.p[foot + '.stance'] >= 99.95)) loaded++
    },
    stage()
  )
  assert.ok(loaded >= 30)
  assert.deepEqual(issues, [])
  assert.equal(q.steps, q.checked)
  assert.ok(q.minJ > 0.18 && q.maxVol < 2)
  assert.ok(q.minSoleGap > -0.009 && q.maxSoleGap < 0.012 && q.maxSlide < 0.007)
})

test('横跳瞄准相邻石顶时仍能上石站稳', () => {
  const [origin, ...chunks] = across(37, -87)
  const [a, b, r, top] = stones[0]
  const d = new Driver(lib, stage())
  d.reset(origin)
  let st
  for (const [seconds, x = 0, z = 0, fast = 0, action] of chunks) {
    if (action) d.request(action)
    for (let i = 0; i < Math.round(seconds * HZ); i++) st = d.step({ x, z, fast: !!fast })
  }
  assert.equal(st.id, '站立')
  assert.ok(Math.hypot(st.x - a, st.z - b) < r)
  assert.ok(Math.abs(st.y - top) < 0.01)
})
