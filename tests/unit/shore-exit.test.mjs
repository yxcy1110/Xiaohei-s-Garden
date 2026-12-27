// Leaving the pond at a run meets the quay lip while the feet are still low.
// The probe then rejects the whole step. Its normal equals the travel direction
// and may round to just above one. The motor has to stay finite in that case.
import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { approachWall } from '#game/movement/approach.mjs'
import { constrain } from '#game/movement/collision.mjs'
import { rates } from '#game/movement/steering.mjs'
import { gap, mealSpot, point } from '#game/life/targets.mjs'
import { height, unit } from '#game/world/terrain/terrain.mjs'
import { quayLine } from '#game/world/terrain/valley.mjs'
import { dailyScene } from '#tests/support/daily.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { gameLibrary } from '#tools/build/content.mjs'

const d = new Driver(gameLibrary())
const lip = x => quayLine(x * unit) / unit
const finite = (q = d) =>
  Number.isFinite(q.x + q.z + q.basis + q.clearance + q.a + q.speed + q.phase) &&
  Object.values(q.motor).every(Number.isFinite)

// Same follow-up as an activity: a sprint that stops past the mark may walk
// back, with at most two attempts and the same 0.27 tolerance.
function travel(from, goal, seconds = 14) {
  const label = JSON.stringify({ from, goal: [goal.x, goal.z] })
  d.reset(from)
  for (let leg = 0, i = 0; leg < 2 && gap(d, goal) >= 0.27; leg++) {
    assert.ok(d.navigate(goal.x, goal.z, gap(d, goal) > 2.24, goal.y), '没有路线 ' + label)
    for (; i < seconds * HZ && (d.destination || d.speed > 0.05); i++) {
      d.step({})
      assert.ok(finite(), '运动状态失效 ' + label + ' ' + [i, d.x, d.z, d.speed, d.a])
    }
  }
  assert.ok(!d.destination && gap(d, goal) < 0.27, '没有到达 ' + label + ' ' + [d.x, d.z, d.id])
}

test('任意朝向贴近台沿，减速结果有限且不超过请求速度', () => {
  let rejected = 0
  for (let x = 8.2; x < 14.2; x += 0.31) {
    for (const off of [0.03, 0.09, 0.2]) {
      const z = lip(x) + off,
        h = height(x, z)
      d.reset({ x, z, yaw: 0 })
      for (let i = 0; i < 180; i++) {
        const yaw = (i / 90) * Math.PI
        d.a = yaw
        d.speed = 5.02
        const [u, v] = constrain(x, z, x + 0.24 * Math.sin(yaw), z + 0.24 * Math.cos(yaw), h, d.basis, 0, [])
        if (u === x && v === z) rejected++
        const k = { moving: true, aim: yaw, fast: true, hop: null, speed: rates.疾跑, delta: 0 }
        approachWall(d, k, h)
        assert.ok(k.speed >= 0 && k.speed <= rates.疾跑, [x, z, yaw, k.speed].join(' '))
        assert.ok(Number.isFinite(k.aim + k.delta), [x, z, yaw, k.aim].join(' '))
      }
    }
  }
  // Keep the sweep on the lip if the terrain is edited later.
  assert.ok(rejected > 400, '没有覆盖整步受阻的台沿 ' + rejected)
})

test('推杆正对台岸，走跑受阻后都能停住并转身离开', () => {
  let blocked = 0
  for (let x = -15; x < 17; x += 1.48) {
    const z = lip(x) + 2.6
    if (!d.trail.room(x, z, 0.133, -1, height(x, z))) continue
    // An axis-aligned normal is exact. Lean both ways to exercise rounding.
    for (const [lean, fast] of [
      [-0.43, true],
      [0.43, true],
      [0.43, false]
    ]) {
      const label = [x, z, lean, fast].join(' '),
        yaw = Math.PI + lean
      const push = (sign, seconds) => {
        for (let i = 0; i < seconds * HZ; i++) {
          d.step({ x: sign * Math.sin(yaw), z: sign * Math.cos(yaw), fast })
          assert.ok(finite(), '运动状态失效 ' + [label, i, d.x, d.z, d.speed, d.a])
        }
      }
      d.reset({ x, z, yaw })
      push(1, fast ? 2.6 : 3.4)
      if (d.z > lip(d.x) && d.speed < 0.05) blocked++
      const stop = { x: d.x, z: d.z }
      push(-1, 2.4)
      assert.ok(gap(d, stop) > 1, '受阻后无法离开 ' + label + ' ' + [d.x, d.z, d.id])
    }
  }
  assert.ok(blocked >= 10, '没有覆盖受阻的高岸 ' + blocked)
})

// The pose at the end of an actual drink on the east bank, taken from a ten
// minute autonomous run and confirmed with the full XPBD solver. Do not round
// it. The dot product exceeds one by a single ulp and only on some headings.
// Three decimals lead to a neighbouring heading that passes on the old code.
const drank = {
  x: 20.14540564841723,
  y: 0.035592772153638264,
  z: -4.016609718792821,
  yaw: -2.900554700133684
}
test('东岸真实饮水位姿下令进食，上岸后逐步有限并吃完', () => {
  const { step, d: cat, k, life, environment, reset } = dailyScene(stage())
  reset(drank)
  environment.air.change({ preset: '晴夏', season: '夏', cycle: false, power: 0.62, direction: 36 }, true)
  life.command('进食', k)
  for (let i = 0; life.q.task && i < 15 * HZ; i++) {
    step()
    assert.ok(finite(cat), '运动状态失效 ' + [i, cat.x, cat.z, cat.speed, cat.a])
  }
  assert.equal(life.q.wins.进食, 1, life.q.message)
  assert.ok(gap(cat, mealSpot(cat)) < 0.16, '没有停在碗边 ' + [cat.x, cat.z])
})

test('台沿相邻位置正反向都能走完，运动状态逐步有限', () => {
  let crossings = 0
  for (let x = 8.9; x < 13.7; x += 0.4) {
    const z = lip(x)
    for (const dx of [-1.7, 0, 1.7]) {
      const water = point(x + dx, z + 3.1),
        yard = point(x, z - 1.7)
      // Next to the abutment there is no footprint to stand on.
      if (![water, yard].every(p => d.trail.room(p.x, p.z, 0.133, -1, p.y))) continue
      const yaw = Math.atan2(yard.x - water.x, yard.z - water.z)
      travel({ x: water.x, z: water.z, yaw }, yard)
      travel({ x: yard.x, z: yard.z, yaw: yaw + Math.PI }, water)
      crossings += 2
    }
  }
  assert.ok(crossings >= 60, '台沿往返覆盖不足 ' + crossings)
})
