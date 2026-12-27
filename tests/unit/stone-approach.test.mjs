import assert from 'node:assert/strict'
import test from 'node:test'
import { nearestVertex } from '#character/interaction/grip.mjs'
import { HZ } from '#core/time.mjs'
import { groundRim } from '#game/movement/collision.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { height, stones } from '#game/world/terrain/terrain.mjs'
import { rest } from '#tests/support/character.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { prove } from '#tests/support/replay-garden.mjs'
import { lib, traverse } from '#tests/support/traverse.mjs'

const solid = stage()
const [x, z, radius, top] = stones[0]
const start = { x, z: z - radius - 1.7, yaw: 0 }
const room = d => Math.hypot(d.x - x, d.z - z) - radius
const forward = { z: 1 }

test('坡脚按石沿落差留步，站在顶上、真正的低阶和旧录像仍能通行', () => {
  const edge = z - radius - 0.6
  const y = height(x, edge)
  assert.ok(top - y < 0.326)
  assert.ok(groundRim(x, edge, y, stones[0]) > 0.6)
  assert.equal(groundRim(x, edge, y, [x, z, radius, y + 0.1]), 0)
  assert.equal(groundRim(x, z, height(x, z), stones[0]), 0)
  const d = new Driver(lib, solid)
  d.lively = false
  d.reset(start)
  for (let i = 0; i < 260; i++) d.step(forward)
  assert.ok(Math.abs(room(d) - 0.223971) < 1e-6)
  d.lively = true
  d.reset({ ...start, z: edge })
  // The hand and a jump move independently of ground steering.
  d.move(0, 0.05)
  assert.ok(Math.abs(room(d) - 0.55) < 1e-6)
})

test('换速和持续顶住石缘不会反复起步，反向能退出，稍偏仍可跳上石头', () => {
  const d = new Driver(lib, solid)
  for (const first of [-1, 0, 1]) {
    d.reset(start)
    let stopped = false
    for (let i = 0; i < 360; i++) {
      const speed = i < HZ ? first : i < 2 * HZ ? -1 : 1
      d.step({ z: 1, slow: speed < 0, fast: speed > 0 })
      assert.ok(room(d) > 0.51)
      if (stopped) assert.equal(d.id, '站立')
      stopped ||= d.id === '站立'
    }
    assert.ok(stopped && room(d) < 0.9)
    for (let i = 0; i < HZ; i++) d.step({ z: -1 })
    assert.ok(room(d) > 1)
  }
  const yaw = Math.PI / 36
  const push = { x: Math.sin(yaw), z: Math.cos(yaw), fast: true }
  d.reset({ ...start, yaw })
  for (let i = 0; i < 102; i++) d.step(push)
  assert.ok(d.request('跳跃'))
  assert.equal(d.step(push).id, '跳跃')
  for (let i = 1; i < 124; i++) d.step(push)
  assert.ok(room(d) < 0)
  assert.equal(height(d.x, d.z), top)
})

function checkContacts({ summary: q, issues }) {
  assert.deepEqual(issues, [])
  assert.equal(q.checked, q.steps)
  assert.ok(q.minJ > 0.18 && q.maxVol < 2)
  assert.ok(q.minSoleGap > -0.009 && q.maxSoleGap < 0.012 && q.maxSlide < 0.007)
}

test('斜冲低石转弯时头颈不折穿，仍能沿石侧前行', () => {
  const angle = Math.PI / 18
  const yaw = angle + Math.PI / 12
  const at = {
    x: x - (radius + 1.7) * Math.sin(angle),
    z: z - (radius + 1.7) * Math.cos(angle),
    yaw
  }
  let passed = false
  const result = traverse(
    '石边疾跑转弯',
    true,
    1,
    [at, [90 / HZ, Math.sin(yaw), Math.cos(yaw), 1]],
    ({ st }) => {
      assert.ok(room(st) > 0.51)
      if (st.id === '疾跑' && st.x > x) passed = true
    },
    solid
  )
  checkContacts(result)
  assert.ok(passed)
})

test('石前松键时前腕不穿后脚，停稳起跳仍能蹬地', () => {
  let loaded = 0
  const result = traverse(
    '走到石前再跳',
    true,
    1,
    [start, [105 / HZ, 0, 1], [90 / HZ], [38 / HZ, 0, 1, 1, '跳跃']],
    ({ st }) => {
      if (st.id === '跳跃' && st.t < 5 && st.p['HR.stance'] >= 99.95) loaded++
    },
    solid
  )
  assert.equal(loaded, 23)
  checkContacts(result)
})

test('石边提放后第 1、3、7 步开始录制，再抓和乱序定位仍接续原姿势', async () => {
  const grip = nearestVertex(rest, [0, 1.85, -0.35])
  for (const gap of [1, 3, 7]) {
    const [a, b, r] = stones[gap === 3 ? 2 : 0]
    await prove('石边放下后第 ' + gap + ' 步', {
      options: { at: { x: a, z: b - r - 0.66, yaw: 0 }, delay: gap === 7 ? 5 : 0, auto: false },
      setup({ k, step }) {
        step(7)
        const shoulder = k.d.lastBody['chest.z']
        assert.ok(k.attach(grip, true))
        k.pull(0, 0.12, 0)
        step()
        assert.ok(Math.abs(k.d.lastBody['chest.z'] - shoulder) < 0.02)
        step(19)
        k.release()
        step(gap)
      },
      during: [
        [2, ({ k }) => assert.ok(k.attach(grip, true))],
        [3, ({ k }) => k.pull(0.025, 0.18, 0.05)],
        [9, ({ k }) => k.release()]
      ],
      steps: 18,
      every: 3
    })
  }
})
