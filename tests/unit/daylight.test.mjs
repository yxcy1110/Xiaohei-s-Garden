import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isClimate, skies, times, Weather, windDefault } from '#game/world/systems/weather.mjs'
import { dawnAt, hourFor, nightAt, turnHour } from '#game/world/systems/daypart.mjs'
import { lampLevels, lamps, flicker } from '#game/world/lighting/lamps.mjs'
import { firefly, swarmAmount, total } from '#game/world/lighting/fireflies.mjs'
import { nightTint } from '#game/world/lighting/nightfall.mjs'
import { metric } from '#game/world/terrain/pot-line.mjs'
import { earth, water } from '#game/world/terrain/land.mjs'

const older = ['cover', 'rain', 'snow', 'autumn', 'mist', 'sunset']
const at = (preset, time, more = {}) => new Weather({ ...windDefault, preset, time, ...more })
const seconds = (air, n, each = () => {}) => {
  for (let i = 0; i < n * 120; i++) {
    air.update()
    each(air, i)
  }
  return air
}

test('随天气时 0.5 的七种天气一个数值也不变，也不会自己入夜', () => {
  for (const [preset, row] of Object.entries(skies)) {
    const air = at(preset, '随天气')
    for (let i = 0; i < older.length; i++) {
      // 秋天的草色跟季节走，由季节测试负责。
      if (older[i] !== 'autumn') assert.equal(air[older[i]], row[i], preset + ' ' + older[i])
    }
    assert.equal(air.night, 0)
    assert.equal(air.dawn, 0)
    const old = new Weather({ preset, power: 0.7, direction: 40, cycle: false })
    const now = new Weather({ preset, power: 0.7, direction: 40, cycle: false, time: '随天气' })
    seconds(old, 2)
    seconds(now, 2)
    assert.deepEqual(old.save(), now.save())
  }
  const round = at('晴夏', '随天气', { cycle: true })
  seconds(round, 125, a => assert.ok(a.night === 0 && a.dawn === 0))
})

test('时段可以独立选择，未知名字不接受，旧记录缺这一项也有效', () => {
  const { time, ...before } = windDefault
  assert.equal(time, '随天气')
  assert.ok(isClimate(before))
  for (const t of times) assert.ok(isClimate({ ...windDefault, time: t }))
  assert.ok(!isClimate({ ...windDefault, time: '半夜' }))
  const air = at('山雨', '夜晚')
  assert.equal(air.time, '夜晚')
  assert.equal(air.night, 1)
  assert.equal(air.rain, skies.山雨[1])
  assert.ok(!air.change({ time: '半夜' }))
  assert.equal(air.options.time, '夜晚')
})

test('入夜经过黄昏，天亮经过清晨，每一步都连续', () => {
  const air = at('晴夏', '白天')
  const travel = (time, limit) => {
    air.change({ time })
    let dusk = 0,
      dawn = 0,
      jump = 0,
      last = { ...air },
      done = Infinity
    seconds(air, limit, (a, i) => {
      dusk = Math.max(dusk, a.sunset)
      dawn = Math.max(dawn, a.dawn)
      for (const k of ['night', 'dawn', 'sunset', 'glow', 'haze', 'sun'])
        jump = Math.max(jump, Math.abs(a[k] - last[k]))
      last = { ...a }
      if (done === Infinity && a.hour === hourFor(a.preset, time)) done = i / 120
    })
    assert.ok(jump < 0.016, time + ' 单步跳变 ' + jump)
    assert.ok(done > 2 && done < limit, time + ' 用时 ' + done)
    return { dusk, dawn }
  }
  const evening = travel('夜晚', 14)
  assert.ok(evening.dusk > 0.7, '入夜没有晚霞 ' + evening.dusk)
  assert.equal(evening.dawn, 0)
  assert.equal(air.night, 1)
  const morning = travel('白天', 14)
  assert.ok(morning.dawn > 0.9)
  assert.ok(morning.dusk < 0.1, '天亮时又出现晚霞 ' + morning.dusk)
  assert.equal(air.night, 0)
  assert.equal(travel('黄昏', 14).dawn, 0)
  // 环上任何两点都走近路。
  for (let a = 0; a < 4; a += 0.25)
    for (let b = 0; b < 4; b++) {
      let h = a,
        way = 0
      for (let i = 0; i < 3000 && h !== b; i++) {
        const next = turnHour(h, b, 1 / 120),
          d = Math.abs(next - h)
        way += Math.min(d, 4 - d)
        h = next
      }
      assert.equal(h, b)
      assert.ok(way < 2.001, `${a} → ${b} 走了 ${way}`)
    }
  for (let h = 0; h < 4; h += 0.01) assert.ok(nightAt(h) * dawnAt(h) < 0.26)
})

test('时段不改变风、雨和飘移，只多出光与雾', () => {
  const day = at('云涌', '白天'),
    night = at('云涌', '夜晚')
  seconds(day, 6)
  seconds(night, 6)
  for (const k of [
    'wind',
    'windX',
    'windZ',
    'gust',
    'run',
    'driftX',
    'driftZ',
    'rain',
    'snow',
    'wetness',
    'sun'
  ])
    assert.equal(day[k], night[k], k)
  assert.ok(night.glow === 1 && night.haze > day.haze)
})

test('过渡途中存档，恢复后逐位一致。更早的存档补上缺少的时段', () => {
  const air = at('晴夏', '白天')
  air.change({ time: '夜晚' })
  seconds(air, 2.3)
  const mark = structuredClone(air.save()),
    other = new Weather()
  seconds(air, 3)
  const wanted = air.save()
  other.restore(mark)
  seconds(other, 3)
  assert.deepEqual(other.save(), wanted)
  const old = at('夕照', '随天气').save()
  for (const k of ['time', 'hour', 'dawn', 'night', 'glow', 'haze']) delete old[k]
  delete old.options.time
  other.restore(old)
  assert.equal(other.time, '黄昏')
  assert.equal(other.night, 0)
  assert.ok(other.glow > 0.8)
  seconds(other, 0.5)
  assert.ok([other.hour, other.glow, other.haze].every(Number.isFinite))
})

test('晴天不点灯，黄昏、雨天和夜晚依次亮起，火苗的闪动可重放', () => {
  assert.ok(lampLevels(at('晴夏', '白天').glow).every(v => v === 0))
  for (const [preset, time] of [
    ['晴夏', '夜晚'],
    ['山雨', '白天'],
    ['夕照', '随天气']
  ])
    assert.ok(
      lampLevels(at(preset, time).glow).every(v => v > 0.9),
      preset + time
    )
  let order = lamps.map(() => Infinity)
  for (let g = 0; g <= 1; g += 0.01) order = order.map((o, i) => (o < g || !lampLevels(g)[i] ? o : g))
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b)
  )
  assert.ok(order.at(-1) - order[0] > 0.4)
  for (let i = 0; i < lamps.length; i++)
    for (let t = 0; t < 20; t += 0.05) {
      const f = flicker(i, t)
      assert.ok(Math.abs(f - 1) <= lamps[i].live + 1e-9)
      assert.equal(f, flicker(i, t))
    }
})

test('夜色对每个颜色分量只减不增，偏靛蓝，雨夜更深', () => {
  const day = nightTint({ night: 0, dawn: 0, rain: 0 }),
    clear = nightTint({ night: 1, dawn: 0, rain: 0 }),
    wet = nightTint({ night: 1, dawn: 0, rain: 1 })
  assert.deepEqual(day, [1, 1, 1])
  assert.ok(clear[0] < clear[1] && clear[1] < clear[2])
  for (let i = 0; i < 3; i++) {
    assert.ok(wet[i] < clear[i])
    let last = 1
    for (let n = 0; n <= 1; n += 0.02) {
      const v = nightTint({ night: n, dawn: 0, rain: 0 })[i]
      assert.ok(v <= last + 1e-12 && v > 0.05)
      last = v
    }
  }
})

test('萤火虫只在暖和无雨的夜里出现，位置由时间决定，不出盆、不入水', () => {
  const amount = (preset, time, season = '随天气') => swarmAmount(at(preset, time, { season }))
  assert.ok(amount('晴夏', '夜晚') > 0.9)
  for (const row of [
    ['晴夏', '白天'],
    ['晴夏', '清晨'],
    ['山雨', '夜晚'],
    ['初雪', '夜晚'],
    ['金秋', '夜晚'],
    ['晴夏', '夜晚', '冬']
  ])
    assert.ok(amount(...row) < 0.02, row.join())
  const near = firefly(0, 0)
  for (let i = 0; i < total; i++) {
    let before = null
    for (let t = 0; t < 40; t += 0.25) {
      const a = { ...firefly(i, t) },
        b = firefly(i, t)
      assert.deepEqual(a, { ...b })
      assert.ok(metric(a.x, a.z) < 1, '飞出盆景 ' + i)
      assert.ok(a.y > Math.max(water, earth(a.x, a.z)) + 0.2)
      assert.ok(a.w >= 0 && a.w < 1.2)
      if (before) assert.ok(Math.hypot(a.x - before.x, a.z - before.z) < 2.2)
      before = a
    }
  }
  assert.ok(Number.isFinite(near.x + near.y + near.z))
})
