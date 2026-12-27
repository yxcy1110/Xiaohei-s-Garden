// Distance, direction, weather and choices. Plain numbers.
import test from 'node:test'
import assert from 'node:assert/strict'
import { arrive, earFrom, touch } from '#game/audio/hearing.mjs'
import { Surroundings, beds } from '#game/audio/surroundings.mjs'
import { balance, linear } from '#game/audio/balance.mjs'
import { defaults, recall, remember, tidy } from '#game/audio/preferences.mjs'
import { Weather } from '#game/world/systems/weather.mjs'

const lens = (x, y, z, wide = 0) => ({
  wide,
  pivot: { x: 0, y: 0, z: 93 },
  camera: {
    position: { x, y, z },
    matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] }
  }
})
const near = earFrom(lens(0, 10, 128), {}),
  tray = earFrom(lens(0, 400, 900, 1), {})
const out = () => ({ gain: 0, pan: 0, tone: 0 })

test('越远越轻越闷，左右对称且平滑', () => {
  let last = 2,
    tone = 1e9
  for (let d = 0; d < 400; d += 5) {
    const a = arrive(near, near.x, near.y, near.z - d, 10, 30, out())
    assert.ok(a.gain <= last && a.tone <= tone && a.gain > 0)
    assert.ok(Math.abs(a.pan) < 1e-9)
    ;({ gain: last, tone } = a)
  }
  for (const d of [3, 30, 300]) {
    const l = arrive(near, near.x - d, near.y, near.z, 10, 30, out()),
      r = arrive(near, near.x + d, near.y, near.z, 10, 30, out())
    assert.ok(l.pan < 0 && Math.abs(l.pan + r.pan) < 1e-9 && r.pan <= 0.8)
  }
})
test('全景时动作声退远，耳朵不会飞出山谷', () => {
  const a = touch(near, 0, 0, 93 / 3.24, out()),
    b = touch(tray, 0, 0, 93 / 3.24, out())
  assert.ok(b.gain < a.gain * 0.25 && b.tone < a.tone)
  assert.ok(Math.hypot(tray.x, tray.y, tray.z - 93) <= 40.001)
})

function valley(preset, season = '随天气', more = {}, ear = near) {
  const air = new Weather({ preset, season, power: 0.86, direction: 23, cycle: false })
  Object.assign(air, { gust: 0.6 }, more)
  const s = new Surroundings(() => 0.5)
  s.update(0.2, ear, { air }, { x: 0, y: 30, z: 93 }, () => {})
  return Object.fromEntries(s.levels.map(l => [l.id, l]))
}
test('天气、季节和昼夜改变层次', () => {
  const sunny = valley('晴夏'),
    rainy = valley('山雨'),
    snowy = valley('初雪')
  assert.deepEqual(Object.keys(sunny), beds)
  assert.equal(sunny.雨幕.gain, 0)
  assert.ok(rainy.雨幕.gain > 0.5 && rainy.瓦雨.gain > 0)
  assert.ok(snowy.溪流.gain < sunny.溪流.gain && snowy.溪流.tone < sunny.溪流.tone)
  assert.ok(snowy.柳风.gain < 0.3 * rainy.柳风.gain)
  // Night comes from another branch. Without it a clear day has no crickets.
  assert.equal(sunny.夜虫.gain, 0)
  assert.ok(valley('晴夏', '夏', { night: 1 }).夜虫.gain > 0.3)
  assert.equal(valley('山雨', '夏', { night: 1 }).夜虫.gain, 0)
  assert.equal(valley('晴夏', '冬', { night: 1 }).夜虫.gain, 0)
  for (const set of [sunny, rainy, snowy])
    for (const l of Object.values(set))
      assert.ok(Number.isFinite(l.gain + l.pan + l.tone) && l.gain >= 0 && l.gain <= 1.0001, l.id)
})
test('溪声贴着水边才清楚，离岸连续消失', () => {
  const layers = (x, z, y, preset, gust = 0) => {
    const eye = earFrom({ ...lens(x, y + 12, z + 35), pivot: { x, y, z } }, {}),
      air = new Weather({ preset, season: '随天气', power: 0.86, direction: 23, cycle: false }),
      s = new Surroundings(() => 0.5)
    air.gust = gust
    s.update(0.2, eye, { air }, { x, y, z }, () => {})
    return Object.fromEntries(s.levels.map(l => [l.id, l.gain]))
  }
  const at = (x, z, y = 2, preset = '晴夏') => layers(x, z, y, preset).溪流
  const bank = at(-20, 28, 0)
  assert.ok(bank > 0.5, '水边 ' + bank)
  assert.ok(at(-8.89, 93.56) < 0.01 * bank, '草坡')
  assert.ok(at(4.5, -52.6, 2, '初雪') < 0.12 * bank, '雪后小院')
  // Even in a lull the wind, not the brook, is what the yard and the slope hear.
  for (const [x, z, y, preset] of [
    [4.5, -52.6, 2, '初雪'],
    [4.5, -52.6, 2, '山雨'],
    [-8.9, 93.6, 30, '初雪'],
    [-8.9, 93.6, 30, '晴夏']
  ]) {
    const l = layers(x, z, y, preset),
      loud = (...ids) => Math.hypot(...ids.map(id => l[id] * linear(balance[id][1])))
    assert.ok(loud('竹风', '柳风') > loud('溪流', '跌水'), preset + ' ' + z)
  }
  let last
  for (let z = 95; z > -75; z -= 1) {
    const gain = at(-20, z)
    if (last !== undefined) assert.ok(Math.abs(gain - last) < 0.1, 'z ' + z)
    last = gain
  }
})
test('鸟和檐滴有间隔，雨夜没有鸟', () => {
  const run = (preset, more) => {
    const air = Object.assign(
        new Weather({ preset, season: '夏', power: 0.86, direction: 23, cycle: false }),
        more
      ),
      s = new Surroundings(Math.random),
      list = []
    const ear = earFrom({ ...lens(10, 20, -40), pivot: { x: 10, y: 2, z: -55 } }, {})
    for (let t = 0; t < 120; t += 1 / 60)
      s.update(1 / 60, ear, { air }, { x: 10, y: 2, z: -55 }, id => list.push([t, id]))
    return list
  }
  const birds = l => l.filter(([, id]) => ['山雀', '麻雀', '画眉'].includes(id))
  const day = birds(run('晴夏'))
  assert.ok(day.length >= 3 && day.length <= 13, '两分钟鸟鸣 ' + day.length)
  assert.equal(birds(run('晴夏', { night: 1 })).length, 0)
  const wet = run('山雨')
  assert.equal(birds(wet).length, 0)
  assert.ok(wet.filter(([, id]) => id === '檐滴').length > 60)
})
test('设置能容错读取，不能存储时照常使用', () => {
  assert.deepEqual(tidy(), defaults)
  assert.deepEqual(tidy({ on: false, master: 140, voice: -3, foley: 'x', nature: 41.4 }), {
    ...defaults,
    on: false,
    master: 100,
    voice: 0,
    nature: 41
  })
  const old = globalThis.localStorage
  const install = value =>
    Object.defineProperty(globalThis, 'localStorage', { value, configurable: true, writable: true })
  try {
    const box = new Map()
    install({ getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) })
    remember({ ...defaults, voice: 12 }, true)
    assert.equal(recall(true).voice, 12)
    assert.deepEqual(recall(false), defaults)
    box.set([...box.keys()][0], '{坏的')
    assert.deepEqual(recall(true), defaults)
    install({
      getItem() {
        throw Error('拒绝')
      },
      setItem() {
        throw Error('拒绝')
      }
    })
    assert.deepEqual(recall(true), defaults)
    remember(defaults, true)
  } finally {
    install(old)
  }
})
