import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '#three/three.module.js'
import {
  Weather,
  weatherUniforms,
  isClimate,
  windDefault,
  windAt,
  seasonFor
} from '#game/world/systems/weather.mjs'

const step = (air, n) => {
  for (let i = 0; i < n; i++) air.update()
}
test('旧天气方案、季节覆盖和转换后的渲染状态可回放', () => {
  const old = { preset: '晴夏', power: 1.5, direction: 359, cycle: false }
  assert.ok(isClimate(old))
  assert.ok(!isClimate({ ...old, season: '12' }))
  assert.equal(seasonFor('初雪', '春'), '冬')
  assert.equal(seasonFor('金秋', '夏'), '秋')
  const air = new Weather(old)
  assert.equal(air.season, '夏')
  assert.equal(air.wetness + air.snowPack + air.winter + air.spring, 0)
  air.change({ season: '春', preset: '山雨' })
  step(air, 600)
  assert.ok(air.wetness > 0.97 && air.spring > 0.995)
  air.change({ preset: '晨雾', season: '秋' })
  step(air, 220)
  assert.ok(air.rain < 0.2 && air.wetness > 0.77)
  const snapshot = air.save()
  const other = new Weather()
  other.restore(snapshot)
  for (const v of [air, other]) {
    step(v, 210)
    v.change({ preset: '初雪' })
    step(v, 870)
    assert.ok(v.snowPack > 0.94 && v.winter > 0.99)
    const u = weatherUniforms(T)
    u.sync(v)
    assert.deepEqual(u.a.climateState.value.toArray(), [v.wetness, v.snowPack, v.spring, v.winter])
    v.change({ season: '夏', preset: '晴夏' })
    step(v, 340)
    assert.ok(v.snowPack > 0.1 && v.snow < 0.06 && v.wetness > 0.2)
    step(v, 120 * 90)
    assert.ok(v.wetness < 0.001 && v.snowPack < 0.001)
  }
  assert.deepEqual(other.save(), air.save())
  air.reset(old)
  assert.equal(air.season, '夏')
  assert.deepEqual(air.save(), new Weather(old).save())
})
test('持续大风后转向不过速，风向最短弧跨零，零风静止', () => {
  const air = new Weather({ ...windDefault, power: 2.2, direction: 359 })
  step(air, 120 * 600)
  const before = air.vector
  air.change({ direction: 1 })
  step(air, 180)
  assert.ok(air.vector > before && air.vector - before < 0.036)
  let previous = windAt(air, -90, 82)
  for (const direction of [93, 273, 90, 183, 2]) {
    air.change({ direction })
    for (let i = 0; i < 260; i++) {
      const { driftX, driftZ } = air
      air.update()
      const speed = 120 * 5.6 * Math.hypot(air.driftX - driftX, air.driftZ - driftZ)
      const wind = windAt(air, -90, 82)
      assert.ok(speed < 4.06 && Math.abs(wind - previous) < 0.072)
      previous = wind
    }
  }
  air.change({ power: 0 }, true)
  const { driftX, driftZ, run } = air
  step(air, 270)
  assert.deepEqual([air.driftX, air.driftZ, air.run, windAt(air, 5, 10)], [driftX, driftZ, run, 0])
})
