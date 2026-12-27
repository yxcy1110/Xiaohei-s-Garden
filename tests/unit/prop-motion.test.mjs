import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DT } from '#core/time.mjs'
import { stagePoint } from '#game/world/terrain/units.mjs'
import { mooring, surface, boatPose } from '#game/world/water/quay-motion.mjs'
import { rocker } from '#game/world/courtyard/furnishings.mjs'
import { freshMotion, stepMotion, movePunt } from '#game/world/systems/contact-motion.mjs'

const boat = stagePoint({ ...mooring, y: surface }),
  chair = stagePoint(rocker)
function touch(center, angle, start, end, steps, high = 0) {
  const q = freshMotion(),
    waves = []
  let last
  for (let i = 0; i <= steps; i++) {
    const d = start + (end - start) * (i / steps)
    last = [center.x + d * Math.sin(angle), center.y + high, center.z + d * Math.cos(angle)]
    stepMotion(q, ...last, (...a) => waves.push(a))
  }
  return { q, last, waves }
}

test('碰船的一侧下沉，朝另一侧推移，船头和船尾受力的纵倾相反', () => {
  for (const sign of [-1, 1]) {
    const a = mooring.yaw + (sign === 1 ? 0 : Math.PI)
    const { q, waves } = touch(boat, a, 3.4, 1.83, 110)
    assert.equal(q.boat.hits, 1)
    assert.equal(waves.length, 1)
    assert.ok(q.roll.x * sign > 0 && q.heave.x < 0 && q.sway.x * sign < 0)
    const air = { elapsed: 0, wind: 0, rain: 0, windX: 0, windZ: 0 }
    const pose = boatPose(air),
      moved = movePunt({ ...pose }, q)
    assert.ok(moved.y < pose.y)
    assert.ok((moved.roll - pose.roll) * sign > 0)
    const edge = touch(boat, a + Math.PI / 2, 6, 4.78, 75)
    assert.ok(edge.q.pitch.x * sign < 0)
  }
})
test('靠住摇椅只触发一次，十秒内回稳，空中越过不会碰撞', () => {
  for (const sign of [-1, 1]) {
    const a = rocker.yaw + (sign === 1 ? 0 : Math.PI)
    const { q, last } = touch(chair, a, 3.71, 1.99, 68)
    assert.ok(q.chair.x * sign < 0)
    let top = 0
    for (let i = 0; i < 10 / DT; i++) {
      stepMotion(q, ...last)
      top = Math.max(top, Math.abs(q.chair.x))
    }
    assert.equal(q.seat.hits, 1)
    assert.ok(top > 0.029 && top <= 0.127 && Math.abs(q.chair.x) < 0.002)
    assert.equal(touch(chair, a, 3.45, 1.99, 73, 3.4).q.seat.hits, 0)
  }
})
test('存下接触状态后可逐步重放，瞬移到船边不凭空制造冲量', () => {
  const { q, last } = touch(boat, 0.01, 3.1, 1.87, 75)
  const saved = structuredClone(q)
  for (let i = 0; i < 214; i++) {
    stepMotion(q, ...last)
    stepMotion(saved, ...last)
  }
  assert.deepEqual(q, saved)
  const empty = freshMotion()
  stepMotion(empty, 0, 0, 0)
  stepMotion(empty, ...last)
  stepMotion(empty, ...last)
  assert.equal(empty.boat.hits, 0)
})
