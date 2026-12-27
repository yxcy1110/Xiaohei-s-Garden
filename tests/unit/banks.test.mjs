import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { Vector3 } from '#three/three.module.js'
import { cranium } from '#game/character/landmarks.mjs'
import { Kit } from '#game/simulation.mjs'
import { r, rest } from '#tests/support/character.mjs'
import { traverse } from '#tests/support/traverse.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { bridgeX, stones, unit, water } from '#game/world/terrain/terrain.mjs'
import { quayLine } from '#game/world/terrain/valley.mjs'
import { gameLibrary } from '#tools/build/content.mjs'

const lib = gameLibrary()
const quay = x => ({ x, z: quayLine(x * unit) / unit - 2.58, yaw: 0 })
const rim = quay(-3.48)
const run = { z: 1, fast: true }

function drive(start, steps, axis, jump, lively = true) {
  const d = new Driver(lib)
  d.lively = lively
  d.reset(start)
  const frames = []
  for (let i = 0; i < steps; i++) {
    if (i === jump) d.request('跳跃')
    frames.push(d.step(axis(i)))
  }
  return frames
}

test('石岸先收爪起跳再入水，旧录像保留原来走入水中的时序', () => {
  for (const axis of [run, { z: 1 }, { z: 1, slow: true }]) {
    const frames = drive(rim, 420, () => axis)
    const launch = frames.findIndex(f => f.id === '跳跃')
    const swim = frames.findIndex(f => f.id === '游泳')
    assert.ok(launch > 0 && frames[launch].y > water)
    assert.ok(swim > launch && frames[swim].y < water)
    assert.ok(frames.slice(launch, swim).some(f => f.air > 0.9))
    assert.ok(frames.slice(1, swim + 1).every((f, i) => Math.abs(f.y - frames[i].y) < 0.055))
  }
  const old = drive(rim, 180, () => run, undefined, false)
  assert.equal(
    old.some(f => f.id === '跳跃'),
    false
  )
  assert.equal(old.at(-1).id, '游泳')
})

test('临岸收步或掉头仍能刹住，沿桥疾跑不会被当成入水', () => {
  for (const stop of [{}, { z: -1, fast: true }]) {
    const frames = drive(rim, 145, i => (i < 58 ? run : stop))
    assert.equal(frames[57].id, '跳跃')
    assert.ok(frames.every(f => f.y > water && !f.air))
    assert.notEqual(frames.at(-1).id, '跳跃')
  }
  const bridge = drive(quay(bridgeX), 205, () => run)
  assert.ok(bridge.every(f => !f.air && f.y > water))
  assert.equal(bridge.at(-1).id, '疾跑')
})

test('主动跳的起跳点在陡岸前、岸上或岸外时，后脚都能沿弧线蹬离', () => {
  for (const jump of [34, 46, 50, 58, 65]) {
    const frames = drive(rim, 180, () => run, jump)
    assert.equal(frames.at(-1).id, '游泳')
    const begin = frames.findIndex((f, i) => i >= jump && f.id === '跳跃' && f.t >= 5)
    assert.ok(begin > jump)
    assert.ok(Math.abs(frames[begin].p['FL.z'] - frames[begin - 1].p['FL.z']) < 0.06)
    for (let i = jump + 2; i < frames.length; i++) {
      const dy = (frames[i].y - 2 * frames[i - 1].y + frames[i - 2].y) * HZ
      assert.ok(Math.abs(dy) < 5, `第 ${jump} 步按跳，${i} 步高度突变 ${dy}`)
    }
  }
})

test('跳石顶仍可以主动跳上去并停稳', () => {
  const [x, z, , y] = stones[0]
  const frames = drive({ x, z: z - 5.5, yaw: 0 }, 225, i => (i < 100 ? run : {}), 40)
  const end = frames.at(-1)
  assert.equal(end.id, '站立')
  assert.ok(Math.hypot(end.x - x, end.z - z) < 0.02)
  assert.equal(end.y, y)
})

// Measure the drawn head, including the final rigid correction from a
// passing wrist. Looking only at Driver.y misses that correction.
function monitor(start, steps, turn = Infinity) {
  const kit = new Kit(r, rest, lib, { physics: false })
  const mesh = rest.slice(),
    v = new Vector3(),
    rows = []
  kit.reset(start)
  for (let i = 1; i <= steps; i++) {
    const a = i > turn ? -0.69 : start.yaw
    const s = kit.tick({ x: Math.sin(a), z: Math.cos(a), fast: i <= turn })
    kit.skin(mesh)
    const y = cranium.reduce((sum, j) => sum + kit.g.toWorld(v.fromArray(mesh, 3 * j)).y, 0) / cranium.length
    const change = rows.length < 2 ? 0 : HZ * Math.abs(y - 2 * rows.at(-1).y + rows.at(-2).y)
    rows.push({ id: s.id, y, change, load: s.p['FL.stance'], water: s.waterWeight })
  }
  return rows
}

test('贴着跳石疾跑，承重的前掌沿石侧落地，头部不会跟着摆爪跳上石面', () => {
  const [x, z] = stones[0]
  const rows = monitor({ x: x - 1.2, z: z - 3.22, yaw: 0.042 }, 80, 66)
  const run = rows.filter(r => r.id === '疾跑')
  assert.ok(run.filter(r => r.load >= 99.95).length >= 4)
  assert.ok(Math.max(...rows.map(r => r.change)) < 8)
})

test('前半身已浮起、后爪仍靠着岸坡时，收爪不应带动整只猫猛然下沉', () => {
  const rows = monitor({ x: -26.95, z: 8.6, yaw: 2.89 }, 86)
  const wet = rows.filter(r => r.id === '游泳' && r.water === 1)
  assert.ok(wet.length > 15)
  assert.ok(Math.max(...wet.map(r => r.change)) < 8)
})

// Use the drawn surface. Just after the forepads leave the ground the
// wrist can compress into itself even with all tetrahedra upright.
test('贴近跳石起跳，蹬地的前掌踩实，离地时腕部不折穿', () => {
  const [x, z] = stones[0]
  for (const [approach, soft] of [
    [2.925, true],
    [2.9625, true],
    [2.975, true],
    [3, false]
  ]) {
    const input = [{ x, z: z - approach, yaw: 0 }, [40 / HZ, 0, 1, 1], [36 / HZ, 0, 1, 1, '跳跃']]
    let braced = 0
    const { summary: q, issues } = traverse('近石起跳', soft, 1, input, ({ st }) => {
      if (st.id === '跳跃' && Math.min(st.p['FL.stance'], st.p['FR.stance']) >= 99.95) braced++
    })
    assert.ok(braced >= 3)
    assert.deepEqual(issues, [])
    assert.ok(q.minJ > 0.18 && q.maxVol < 2)
    assert.ok(q.minSoleGap > -0.009 && q.maxSoleGap < 0.012 && q.maxSlide < 0.007)
  }
})
