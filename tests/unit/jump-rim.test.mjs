import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { feet } from '#animation/motion.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { validateRun } from '#game/replay/schema.mjs'
import { stones } from '#game/world/terrain/terrain.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { copy, garden, look } from '#tests/support/replay-garden.mjs'
import { lib, traverse } from '#tests/support/traverse.mjs'

const solid = stage()

// Approach the low stone over a sloping apron. The centre can still see
// a walkable step while the nearer wrist is already beside a taller face.
function approach(degrees, offset, ticks, after) {
  const [x, z, radius] = stones[0]
  const angle = (degrees * Math.PI) / 180,
    yaw = ((degrees + offset) * Math.PI) / 180,
    dx = Math.sin(yaw),
    dz = Math.cos(yaw)
  return [
    { x: x - (radius + 1.7) * Math.sin(angle), z: z - (radius + 1.7) * Math.cos(angle), yaw },
    [ticks / HZ, dx, dz, 1],
    [after / HZ, dx, dz, 1, '跳跃']
  ]
}

function check(input, soft, observe) {
  const support = [0, 0, 0, 0]
  const { summary: q, issues } = traverse(
    '石沿起跳',
    soft,
    1,
    input,
    ({ st, d }) => {
      if (st.id === '跳跃' && st.t < 5) {
        assert.equal(st.air, 0)
        for (const [i, f] of feet.entries()) if (st.p[f + '.stance'] >= 99.95) support[i]++
      }
      observe?.(st, d)
    },
    solid
  )
  assert.deepEqual(issues, [])
  assert.equal(q.checked, q.steps)
  assert.ok(q.minJ > 0.18 && q.maxVol < 2, '体积变化 ' + q.maxVol)
  assert.ok(q.maxSlide < 0.007, '承重滑移 ' + q.maxSlide)
  assert.ok(q.minSoleGap > -0.009 && q.maxSoleGap < 0.012, '爪底离地 ' + q.maxSoleGap)
  return support
}

test('斜跑蹬地后仍能跳上相邻高石并站稳', () => {
  const [x, z, radius, top] = stones[1]
  let landed = 0,
    last
  const support = check([...approach(10, 15, 39, 124), [53 / HZ]], true, st => {
    last = st
    if (st.id !== '跳跃' || st.t < 22 || st.air) return
    assert.ok(Math.hypot(st.x - x, st.z - z) < radius && Math.abs(st.y - top) < 0.01)
    if (feet.every(f => st.p[f + '.stance'] >= 99.95)) landed++
  })
  assert.ok(support.every((n, i) => n >= (i < 2 ? 3 : 6)))
  assert.ok(landed >= 7)
  assert.equal(last.id, '站立')
  assert.ok(Math.hypot(last.x - x, last.z - z) < radius && Math.abs(last.y - top) < 0.01)
})

test('起跳受阻时，前掌回收与实际前进量一致，前臂不挤进躯干', () => {
  for (const [a, offset, soft] of [
    [350, 15, true],
    [340, 1, false]
  ]) {
    const support = check(approach(a, offset, 39, 38), soft)
    assert.ok(support.every(n => n >= 3))
  }
})

test('沿石边减速到原地跳，转向时内侧腕不压在棱上', () => {
  const support = check(approach(350, 15, 102, 38), false, (st, d) => {
    if (st.id === '跳跃' && st.t < 5) assert.equal(d.jump.moving, false)
  })
  assert.ok(support.every((n, i) => n >= (i < 2 ? 3 : 7)))
})

test('站在石头斜侧起跳，脸颊和手腕避开石沿，四掌完整蹬地', () => {
  for (const [i, room, yaw, soft] of [
    [0, 0.731, 0.8, false],
    [1, 1.35, 0.8, true]
  ]) {
    const [x, z, radius] = stones[i]
    const at = { x, z: z - radius - room, yaw }
    const support = check([at, [30 / HZ], [38 / HZ, 0, 0, 0, '跳跃']], soft, st => {
      assert.equal(st.x, at.x)
      assert.equal(st.z, at.z)
    })
    assert.deepEqual(support, [19, 19, 23, 23])
  }
})

test('0.5 录像仍沿用原来的斜跳起点与姿势', () => {
  const d = new Driver(lib, solid)
  const [at, ...moves] = approach(10, 15, 39, 17)
  d.reset(at)
  d.lively = false
  let st
  for (const [time, x, z, , act] of moves) {
    if (act) d.request(act)
    for (let i = 0; i < Math.round(time * HZ); i++) st = d.step({ x, z, fast: true })
  }
  assert.equal(st.id, '跳跃')
  const frame = [st.t, st.x, st.z, st.p['travel.pitch'], st.p['FR.swing']]
  assert.deepEqual(
    frame.map(n => +n.toFixed(6)),
    [3.57, -14.802228, 30.498026, -3.012337, -9.855779]
  )
})

test('跳前三步开录的书签和蹬地途中开录的起点都能还原收腕与发力', async () => {
  const [at, [, x, z]] = approach(10, 15, 39, 38)
  const keys = { x, z, fast: true }
  const sample = g => ({ frame: look(g), sweep: g.d.jump.last, speed: g.d.jump.launch })
  for (const before of [true, false]) {
    const live = garden({ auto: false, at })
    live.step(36, keys)
    if (before) live.tape.record()
    live.step(3, keys)
    live.d.request('跳跃')
    live.step(17, keys)
    if (!before) live.tape.record()
    const push = sample(live)
    assert.ok(push.sweep > 0 && push.speed > 0 && push.speed < live.d.jump.initial)
    live.step(18, keys)
    const air = sample(live)
    live.tape.stop(false)

    const other = garden({ auto: false })
    const { tape } = other
    tape.run = validateRun(copy(live.tape.run), tape.factory)
    tape.play()
    other.step(push.frame.tick)
    assert.deepEqual(sample(other), push)
    other.step(18)
    assert.deepEqual(sample(other), air)
    assert.equal(await tape.seek(push.frame.tick), true)
    if (before) assert.ok(tape.review.hits > 0)
    assert.deepEqual(sample(other), push)
    tape.paused = false
    other.step(18)
    assert.deepEqual(sample(other), air)
    assert.equal(tape.strays, 0)
    tape.stop(false)
  }
})
