import test from 'node:test'
import assert from 'node:assert/strict'
import { Pace, Relief } from '#game/world/systems/pace.mjs'
import { PresentationClock } from '#game/character/presentation-clock.mjs'

// Quantize time stamps, not individual gaps. The browser keeps the same clock
// when a screen changes its refresh rate.
function screen(scale) {
  const pace = new Pace(),
    clock = new PresentationClock(),
    changes = [],
    relief = new Relief(v => changes.push(v))
  let time = 0,
    steps = 0
  function turn(ms, busy = 4) {
    time += ms
    const stamp = Math.round(time * scale) / scale
    if (!pace.due(stamp)) return false
    const seconds = clock.elapsed(stamp)
    steps += clock.advance(seconds)
    assert.equal(clock.discarded, 0)
    relief.frame(seconds * 1000, busy, pace.aim)
    return true
  }
  function second(hz) {
    let pictures = 0
    for (let i = 0; i < hz; i++) if (turn(1000 / hz)) pictures++
    return pictures
  }
  return { pace, relief, turn, second, changes, steps: () => steps }
}

test('冷启动后各档保持整数分频，跟满刷新后能切回', () => {
  for (const [hz, rate] of [
    [60, 60],
    [80, 40],
    [90, 45],
    [100, 50],
    [120, 60],
    [144, 72],
    [165, 55]
  ]) {
    const { pace, second } = screen(10)
    second(hz)
    assert.equal(second(hz), rate)
    pace.capped = false
    assert.equal(second(hz), hz)
    pace.capped = true
    assert.equal(second(hz), rate)
  }
})

test('连续切档时每个实测窗口按各张原定的节拍衡量，切回六十从第一张起就跟满', () => {
  // Refresh rate, duration and pictures in the first second. The page
  // already had a 120 Hz clock before the refresh switches.
  const plan = [
    [120, 1, 60],
    [90, 6, 45],
    [60, 5, 60],
    [80, 6, 41],
    [60, 6, 60],
    [120, 3, 61],
    [90, 5, 45],
    [120, 2, 60],
    [60, 5, 60]
  ]
  for (const scale of [1, 10])
    for (const wait of [0, 500, 1000, 1500]) {
      const s = screen(scale)
      for (let i = 0; i < 120; i++) s.pace.due(Math.round((i * 10000) / 120) / 10)
      s.pace.reset()
      s.pace.due(0)
      s.relief.rest(wait)
      let elapsed = 0
      for (const [hz, seconds, first] of plan) {
        const rate = hz === 60 ? 60 : hz / 2
        for (let i = 0; i < seconds; i++) {
          const pictures = s.second(hz)
          elapsed++
          assert.equal(pictures, i ? rate : first, `${1 / scale} ms，${hz} Hz 第 ${i + 1} 秒`)
          // The previous high rate can end on a skipped callback. Its time
          // belongs to the next draw. At 60 Hz all time must be accounted for.
          if (hz === 60) assert.equal(s.steps(), elapsed * 120)
        }
      }
      assert.equal(s.changes.length, 0, `${1 / scale} ms，窗口错开 ${wait} ms 时误降画质`)
    }
})

test('切换跟满刷新和偶发一次卡顿不降画质', () => {
  const { pace, relief, second, turn, changes } = screen(10)
  second(120)
  relief.rest(0)
  assert.equal(second(120), 60)
  pace.capped = false
  assert.equal(second(120), 120)
  pace.capped = true
  assert.ok(turn(95))
  second(120)
  assert.equal(changes.length, 0)
})

test('窗口前半或后半真的变慢都能检出，降级后绝对用时不变仍还原', () => {
  for (const slowLast of [false, true]) {
    const changes = [],
      relief = new Relief(v => changes.push(v))
    relief.rest(0)
    for (let i = 0; i < 60; i++) {
      const late = slowLast ? i >= 30 : i < 30
      relief.frame(25, 4, late ? 1000 / 60 : 25)
    }
    assert.equal(relief.share, 0.88)
    for (let i = 0; i < 120; i++) relief.frame(25, 4, 25)
    assert.deepEqual(changes, [0.88, 1])
  }
})

test('主动隔帧的预算只属于本次绘制，切回前台和跟满刷新都用原预算', () => {
  const { pace, second, turn, changes } = screen(10)
  for (const hz of [120, 90]) for (let i = 0; i < 6; i++) second(hz)
  assert.equal(changes.length, 0)
  assert.ok(pace.aim > 22 && pace.aim < 22.4)
  const fastest = pace.best
  pace.reset()
  assert.equal(pace.aim, 2 * fastest)
  assert.ok(turn(1000 / 90))
  assert.equal(turn(1000 / 90), false)
  pace.capped = false
  assert.equal(second(90), 90)
  assert.equal(pace.aim, fastest)
  pace.capped = true
  assert.equal(second(90), 45)
})

test('三分频切慢时只为实际等过的刷新留预算', () => {
  const { pace, second, turn } = screen(10)
  second(165)
  pace.reset()
  assert.ok(turn(12.5))
  assert.equal(turn(12.5), false)
  assert.ok(turn(12.5))
  assert.equal(pace.aim, 25)
})

test('冷开时绘制已错过一拍，主动等过后踩到半拍分界就画', () => {
  const pace = new Pace(),
    drawn = []
  for (let i = 1; i <= 13; i++) {
    if (!pace.due(Math.round((1000 * i) / 165))) continue
    drawn.push(i)
    // 10 ms of work misses the next refresh of a 165 Hz screen.
    i++
  }
  assert.deepEqual(drawn, [1, 3, 5, 7, 10, 13])
})

test('真正来不及画和主动跳过一拍后再卡住都保留降级，主线程忙仍不降', () => {
  for (const [before, after, busy] of [
    [0, 3, 4],
    [1, 2, 4],
    [1, 2, 19]
  ]) {
    const { second, turn, changes } = screen(10)
    for (let i = 0; i < 5; i++) second(144)
    for (let i = 0; i < 300; i++) {
      if (before) assert.equal(turn((before * 1000) / 144, busy), false)
      assert.ok(turn((after * 1000) / 144, busy))
    }
    assert.deepEqual(changes, busy === 4 ? [0.88, 1] : [])
  }
})
