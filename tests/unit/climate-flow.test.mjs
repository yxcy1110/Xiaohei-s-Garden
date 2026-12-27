// 天气、四季、时段三样流转：各走各的，只由固定步推进，手选随时停住其中一样。
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  flow,
  isClimate,
  openingClimate,
  seasonLength,
  seasons,
  times,
  Weather,
  windDefault
} from '#game/world/systems/weather.mjs'
import { dayLength, hourFor, passHour, waitsAtDusk } from '#game/world/systems/daypart.mjs'
import { Canopy } from '#game/world/trees/canopy.mjs'
import { Seasons } from '#game/world/seasons/seasons.mjs'
import { ripeness } from '#game/world/seasons/orchard.mjs'

const hz = 120,
  yearLength = 4 * seasonLength
const opened = () => new Weather(openingClimate)
const run = (air, seconds, each) => {
  const n = Math.round(seconds * hz)
  for (let i = 1; i <= n; i++) {
    air.update()
    each?.(air, i / hz)
  }
  return air
}
// 环上往前走了多少。倒走会得到接近 4 的数。
const ahead = (from, to) => (to - from + 4) % 4
const near = (a, b, e, text) => assert.ok(Math.abs(a - b) < e, `${text} ${a} ≠ ${b}`)
const share = { 秋: 'autumn', 冬: 'winter', 春: 'spring' }

test('只有新开的小院默认流转，低层默认、旧档和缺少的字段仍是老意思', () => {
  assert.deepEqual(windDefault, {
    preset: '晴夏',
    power: 0.86,
    direction: 23,
    cycle: false,
    season: '随天气',
    time: '随天气'
  })
  assert.deepEqual(openingClimate, { ...windDefault, cycle: true, season: '流转', time: '流转' })
  assert.ok(isClimate(openingClimate))
  assert.ok(!isClimate({ ...windDefault, season: '流' }) && !isClimate({ ...windDefault, time: '' }))
  // 流转不是季节，也不是时段。
  assert.ok(!seasons.includes(flow) && !times.includes(flow))

  const plain = run(new Weather(), 130)
  assert.deepEqual(
    [plain.preset, plain.season, plain.time, plain.hour, plain.night, plain.autumn],
    ['晴夏', '夏', '白天', 1, 0, 0]
  )
  // 旧方案只写了天气流转。正在流转的院子读它，也不会替它入秋入夜。
  const air = run(opened(), 200)
  air.reset({ preset: '晴夏', power: 0.86, direction: 23, cycle: true })
  assert.deepEqual([air.options.season, air.options.time], ['随天气', '随天气'])
  run(air, 125, a => {
    if (a.season !== '夏' || a.night || a.dawn || a.autumn) assert.fail('旧的天气流转换了季节或时段')
  })
})

test('刚打开的二十秒与原来的晴夏白天一样', () => {
  const air = opened(),
    old = new Weather()
  const keys = ['cover', 'rain', 'snow', 'mist', 'sunset', 'autumn', 'winter', 'spring', 'wetness']
  keys.push('night', 'dawn', 'glow', 'haze', 'sun', 'wind', 'driftX', 'driftZ')
  for (let i = 0; i < 20 * hz; i++) {
    for (const key of keys) near(air[key], old[key], 1e-9, key)
    air.update()
    old.update()
  }
  assert.deepEqual([air.preset, air.season, air.time], ['晴夏', '夏', '白天'])
})

test('走完整年：次序和长短对，只往前走，每一步都连续，每一季和每个时段都完整出现', () => {
  const air = opened()
  const year = [[air.season, 0]],
    day = [[air.time, 0]],
    most = { dusk: 0, dawn: 0, night: 0, autumn: 0, winter: 0, spring: 0 }
  let last = { ...air },
    jump = 0,
    turn = 0
  run(air, yearLength, (a, t) => {
    if (a.season !== last.season) year.push([a.season, t])
    if (a.time !== last.time) day.push([a.time, t])
    const hours = ahead(last.hour, a.hour),
      months = ahead(last.year, a.year)
    if (!(hours > 0 && hours < 0.001)) assert.fail(`时段在第 ${t} 秒走了 ${hours}`)
    if (!(months > 0 && months < 0.0001)) assert.fail(`季节在第 ${t} 秒走了 ${months}`)
    for (const k of ['night', 'dawn', 'sunset', 'glow', 'haze', 'sun', 'rain', 'mist', 'cover'])
      jump = Math.max(jump, Math.abs(a[k] - last[k]))
    for (const k of Object.values(share)) {
      turn = Math.max(turn, Math.abs(a[k] - last[k]))
      most[k] = Math.max(most[k], a[k])
    }
    most.dusk = Math.max(most.dusk, a.sunset)
    most.dawn = Math.max(most.dawn, a.dawn)
    most.night = Math.max(most.night, a.night)
    last = { ...a }
  })
  assert.ok(jump < 0.01, '光、雨、雾单步跳变 ' + jump)
  assert.ok(turn < 0.002, '季节单步跳变 ' + turn)
  for (const [k, v] of Object.entries(most)) assert.ok(v > 0.9, k + ' 没有完整出现 ' + v)

  assert.deepEqual(
    year.map(r => r[0]),
    ['夏', '秋', '冬', '春', '夏']
  )
  // 从盛夏开始，所以第一个夏天略短。
  near(year[1][1], 0.9 * seasonLength, 0.1, '入秋')
  for (let i = 2; i < year.length; i++) near(year[i][1] - year[i - 1][1], seasonLength, 0.1, year[i - 1][0])

  const order = ['白天', '黄昏', '夜晚', '清晨']
  assert.ok(day.length > 16, '一年只换了 ' + day.length + ' 次时段')
  day.forEach(([name], i) => assert.equal(name, order[i % 4], '第 ' + i + ' 个时段'))
  for (let i = 5; i < day.length; i++) near(day[i][1] - day[i - 4][1], dayLength, 0.1, '一昼夜')
  near(air.year, 0.1, 1e-6, '一年后回到原处')
})

test('三样不同步：雨落在每个时段，每一季都见到全部时段和天气', () => {
  const wet = new Set(),
    seen = { 夏: new Set(), 秋: new Set(), 冬: new Set(), 春: new Set() }
  run(opened(), yearLength, a => {
    if (a.rain > 0.4) wet.add(a.time)
    seen[a.season].add(a.time).add(a.preset)
  })
  assert.equal(wet.size, 4, '下过雨的时段 ' + [...wet])
  for (const [season, set] of Object.entries(seen))
    assert.equal(set.size, 4 + 5, season + ' 只见到 ' + [...set])
})

test('枫叶、果子和岸冰跟着四季慢慢来去，不当成手动换季重铺', () => {
  const air = opened(),
    canopy = new Canopy(air),
    leavings = new Seasons()
  leavings.jumped(air)
  const { ice } = leavings,
    top = { leaf: 0, fruit: 0, frost: 0 },
    low = { leaf: 1, fruit: 1 }
  let before = [canopy.year.leaf, ripeness(air), ice.frost],
    step = 0
  run(air, yearLength, (a, t) => {
    if (Math.round(t * hz) % 2) return
    if (leavings.jumped(a)) assert.fail('第 ' + t + ' 秒被当成手动换季')
    canopy.season(a)
    ice.tick(a, null)
    const now = [canopy.year.leaf, ripeness(a), ice.frost]
    now.forEach((v, i) => (step = Math.max(step, Math.abs(v - before[i]))))
    before = now
    top.leaf = Math.max(top.leaf, now[0])
    top.fruit = Math.max(top.fruit, now[1])
    top.frost = Math.max(top.frost, now[2])
    low.leaf = Math.min(low.leaf, now[0])
    low.fruit = Math.min(low.fruit, now[1])
  })
  assert.ok(step < 0.005, '单步变化 ' + step)
  assert.ok(top.leaf > 0.99 && low.leaf < 0.01, '枫叶 ' + low.leaf + ' 到 ' + top.leaf)
  assert.ok(top.fruit > 0.99 && low.fruit < 0.01, '果子 ' + low.fruit + ' 到 ' + top.fruit)
  assert.ok(top.frost > 0.5, '冬天只结到 ' + top.frost)
  assert.equal(ice.frost, 0, '回到夏天冰已化尽')
})

test('手选只停住那一样，其余照走；再流转从停住的地方往前', () => {
  const air = run(opened(), 60),
    twin = run(opened(), 60)
  const both = seconds => {
    run(air, seconds)
    run(twin, seconds)
  }
  // 时段
  assert.ok(air.change({ time: '白天' }))
  both(30)
  assert.deepEqual([air.time, air.hour, air.night], ['白天', 1, 0])
  assert.deepEqual([air.year, air.preset], [twin.year, twin.preset], '时段停住时季节和天气照走')
  air.change({ time: flow })
  let hour = air.hour
  run(air, 40, a => {
    const d = ahead(hour, a.hour)
    if (!(d > 0 && d < 0.001)) assert.fail('时段从白天接着走，却走了 ' + d)
    hour = a.hour
  })
  assert.equal(air.time, '黄昏')

  // 四季
  const pinned = run(opened(), 60),
    beside = run(opened(), 60)
  pinned.change({ season: '冬' })
  run(pinned, 40)
  run(beside, 40)
  assert.deepEqual([pinned.season, pinned.winter, pinned.year], ['冬', 1, 2.1])
  assert.deepEqual([pinned.hour, pinned.preset], [beside.hour, beside.preset], '季节停住时时段和天气照走')
  pinned.change({ season: flow })
  run(pinned, 0.9 * seasonLength - 1, a => {
    if (a.season !== '冬') assert.fail('冬天没有过完')
  })
  run(pinned, 2)
  assert.equal(pinned.season, '春')

  // 天气
  const rainy = run(opened(), 5),
    dry = run(opened(), 5)
  rainy.change({ preset: '山雨', cycle: false })
  run(rainy, 125, a => {
    if (a.preset !== '山雨') assert.fail('手选的天气自己换了')
  })
  run(dry, 125)
  assert.deepEqual([rainy.year, rainy.hour], [dry.year, dry.hour], '换晴雨不停住四季和时段')
  rainy.change({ preset: '晴夏', cycle: true })
  run(rainy, 30)
  assert.equal(rainy.preset, '云涌')
})

test('换季途中手选眼前这一季，再流转不会退回半途', () => {
  // 秋色比季节进度晚两三秒。0.85 季时才染上不到一成，0.88 季时仍是夏天，已有两成多。
  const air = run(opened(), 0.88 * seasonLength)
  assert.ok(air.season === '夏' && air.autumn > 0.1, '还没有开始转秋 ' + air.autumn)
  air.change({ season: '夏' })
  // 两成多的秋色约 23 秒才褪尽。
  run(air, 30)
  assert.equal(air.autumn, 0)
  air.change({ season: flow })
  run(air, 60, a => {
    if (a.season !== '夏' || a.autumn > 1e-6) assert.fail('又跳回半途 ' + a.autumn)
  })
})

test('同一步里连换几次，只算最后的选择', () => {
  const air = run(opened(), 70),
    twin = run(opened(), 70)
  for (const change of [
    { season: '冬' },
    { time: '清晨' },
    { season: flow },
    { time: '夜晚' },
    { time: flow }
  ])
    assert.ok(air.change(change))
  run(air, 3)
  run(twin, 3)
  assert.deepEqual(air.save(), twin.save())
})

test('初雪和金秋让四季停在自己的季节，换个天气再继续', () => {
  const air = run(opened(), 30)
  air.change({ preset: '初雪', cycle: false })
  assert.equal(air.options.season, flow, '四季仍选着流转')
  const { hour } = air
  run(air, 40)
  assert.deepEqual([air.season, air.winter, air.year], ['冬', 1, 2.1])
  assert.ok(ahead(hour, air.hour) > 0.5, '时段照走')
  air.change({ preset: '晴夏' })
  run(air, 40, a => {
    if (a.season !== '冬' || a.winter < 1) assert.fail('雪停后冬天断了')
  })
  assert.ok(air.year > 2.4 && air.snow < 0.01)
  // 已经在冬天里，再下雪不退回初冬。
  const { year } = air
  air.change({ preset: '初雪' })
  run(air, 10)
  assert.equal(air.year, year)
  air.change({ preset: '金秋' })
  run(air, 20)
  assert.deepEqual([air.season, air.year], ['秋', 1.1])
  air.change({ preset: '晴夏', cycle: true })
  run(air, 0.9 * seasonLength + 1)
  assert.equal(air.season, '冬')
})

test('手选夕照让时段等在黄昏，天气流转经过夕照时不等', () => {
  const air = run(opened(), 5)
  air.change({ preset: '夕照', cycle: false })
  assert.ok(waitsAtDusk(air.options))
  run(air, 40)
  assert.deepEqual([air.time, air.hour], ['黄昏', 2])
  assert.ok(air.sunset > 0.99)
  air.change({ preset: '晴夏' })
  let last = air.hour
  run(air, 30, a => {
    const d = ahead(last, a.hour)
    if (!(d > 0 && d < 0.001)) assert.fail('离开夕照后时段走了 ' + d)
    last = a.hour
  })
  assert.equal(air.time, '夜晚')
  assert.ok(!waitsAtDusk({ ...openingClimate, preset: '夕照' }))
  assert.ok(!waitsAtDusk({ ...windDefault, preset: '夕照' }))
})

test('跨过换季和入夜的存档逐位续上，重置回到开头', () => {
  // 第 112 秒离入秋一秒多，天气正在夕照。第 33 秒正要入暮。
  for (const at of [33, 112]) {
    const air = run(opened(), at),
      mark = structuredClone(air.save()),
      other = run(opened(), 7)
    run(air, 25)
    other.restore(mark)
    run(other, 25)
    assert.deepEqual(other.save(), air.save(), '第 ' + at + ' 秒')
  }
  const air = run(opened(), 260)
  assert.notEqual(air.season, '夏')
  air.reset()
  assert.deepEqual(air.save(), opened().save())
  const plain = run(new Weather(), 9)
  plain.reset(openingClimate)
  assert.deepEqual(plain.save(), opened().save())
})

test('没有季节和时段进度的旧存档，读进流转中的小院仍停在它自己的天色', () => {
  for (const [preset, season, expected] of [
    ['夕照', undefined, ['夏', 0.1, 2]],
    ['晴夏', '冬', ['冬', 2.1, 1]],
    ['初雪', '随天气', ['冬', 2.1, 1]]
  ]) {
    const old = new Weather({ ...windDefault, preset, ...(season && { season }) }).save()
    for (const key of ['year', 'time', 'hour', 'dawn', 'night', 'glow', 'haze']) delete old[key]
    delete old.options.time
    if (!season) delete old.options.season
    const air = run(opened(), 170)
    air.restore(old)
    assert.deepEqual([air.season, air.year, air.hour], expected, preset)
    run(air, 130)
    assert.deepEqual(
      [air.preset, air.season, air.year, air.hour],
      [preset, ...expected],
      preset + ' 两分钟后'
    )
    assert.equal(air.night, 0)
  }
})

test('一昼夜从任何时刻开始都正好走完一圈', () => {
  near(dayLength, 105, 1e-9, '一昼夜')
  assert.equal(hourFor('晴夏', flow), 1)
  for (const from of [0, 0.1, 0.3, 0.87, 0.999, 1, 1.13, 2, 2.9, 3.1, 3.95, 3.999]) {
    let hour = from
    for (let i = 0; i < dayLength * hz; i++) hour = passHour(hour, 1 / hz)
    const off = ahead(from, hour)
    assert.ok(Math.min(off, 4 - off) < 0.002, `${from} 走到 ${hour}`)
    assert.ok(hour >= 0 && hour < 4)
  }
})

test('跨段和换日时余下的时间按新段走，一大步与许多小步到同一处', () => {
  for (const [from, seconds, to] of [
    [1, 28, 1.13],
    [1, 35, 1.515],
    [1, 77, 3.1],
    [1, 94, 0.1],
    [0.87, 3, 1 + 0.13 / 28],
    [1, dayLength, 1],
    [1, 3 * dayLength + 35, 1.515]
  ]) {
    near(passHour(from, seconds), to, 1e-9, `${from} 一步走 ${seconds} 秒`)
    let hour = from
    for (let i = 0; i < seconds * hz; i++) hour = passHour(hour, 1 / hz)
    near(hour, to, 1e-9, `${from} 分步走 ${seconds} 秒`)
  }
  for (const hour of [0, 0.1, 0.3, 0.87, 1, 1.13, 1.9, 2.1, 2.9, 3.1, 3.95]) {
    assert.equal(passHour(hour, 0), hour, '零步不动')
    const d = ahead(hour, passHour(hour, 1 / hz))
    assert.ok(d > 0 && d < 0.001, `边界 ${hour} 上一步走了 ${d}`)
  }
})
