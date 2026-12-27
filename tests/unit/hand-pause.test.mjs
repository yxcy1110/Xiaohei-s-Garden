import assert from 'node:assert/strict'
import test from 'node:test'
import { PresentationClock } from '#game/character/presentation-clock.mjs'
import { PausedView } from '#game/world/systems/paused-view.mjs'
import { Pace } from '#game/world/systems/pace.mjs'

function visit() {
  const events = new EventTarget()
  const view = new PausedView(events)
  const matrix = () => ({ elements: new Float64Array(16) })
  const w = {
    kit: { st: { tick: 7 } },
    camera: { matrixWorld: matrix(), projectionMatrix: matrix() },
    tape: { paused: false, seeking: null },
    rig: {},
    finder: {},
    quality: 0.85
  }
  let now = 0
  const draw = () => !view.reuse(w, (now += 1000 / 60), 1 / 60)
  const hold = () => {
    for (let i = 0; i < 120; i++) draw()
    assert.ok(view.idle)
    // Start the next check just after a refresh so it can't pass by chance.
    assert.ok(Array.from({ length: 32 }).some(draw))
    assert.equal(draw(), false)
  }
  return { w, events, view, draw, hold }
}

test('定格、暂停回放与停表都只复用静止画面，正常游玩即使姿势不变也照画', () => {
  for (const kind of ['freeze', 'review', 'paused']) {
    const { w, draw, hold } = visit()
    const target = kind === 'review' ? w.tape : w
    const key = kind === 'review' ? 'paused' : kind
    target[key] = true
    for (let i = 0; i < 60; i++) assert.ok(draw())
    hold()
    const n = Array.from({ length: 600 }, () => {
      w.camera.matrixWorld.elements[13] += 1e-12
      return draw()
    }).filter(Boolean).length
    assert.ok(n >= 18 && n <= 21, kind + ' 10 秒静置 ' + n + ' 张')
    target[key] = false
    for (let i = 0; i < 300; i++) assert.ok(draw())
    target[key] = true
    assert.ok(draw())
  }
})

test('手势、键盘、控件和外部重画唤醒下一张，运镜、取景与定位不能进入静置', () => {
  const { w, events, draw, hold, view } = visit()
  w.tape.paused = true
  for (const type of [
    'pointerdown',
    'pointermove',
    'wheel',
    'keydown',
    'click',
    'input',
    'change',
    'focus'
  ]) {
    hold()
    assert.ok(events.dispatchEvent(new Event(type, { cancelable: true })))
    assert.ok(draw(), type)
  }
  for (const [object, key, value] of [
    [w.tape, 'seeking', 0],
    [w.finder, 'ride', {}],
    [w.rig, 'dragging', true],
    [w.rig, 'hard', true]
  ]) {
    hold()
    object[key] = value
    for (let i = 0; i < 150; i++) assert.ok(draw(), key)
    object[key] = null
  }
  for (const matrix of Object.values(w.camera)) {
    hold()
    for (let i = 0; i < 160; i++) {
      matrix.elements[12] += 0.001
      assert.ok(draw())
    }
  }
  hold()
  w.kit.st.tick++
  assert.ok(draw())
  hold()
  w.quality = 1
  assert.ok(draw())
  hold()
  view.wake()
  assert.ok(draw())
})

test('高刷休息期仍读取逐拍时间，恢复的第一张没有补算或丢时', () => {
  for (const hz of [60, 90, 120, 144]) {
    const pace = new Pace()
    const clock = new PresentationClock()
    const { w, view } = visit()
    w.freeze = true
    let painted = 0
    for (let i = 1; i <= hz * 11; i++) {
      const now = (1000 * i) / hz
      if (!pace.due(now)) continue
      const delta = clock.elapsed(now)
      if (i > hz * 10) {
        w.freeze = false
        w.kit.st.tick += clock.advance(delta)
        assert.equal(clock.discarded, 0)
      }
      const reused = view.reuse(w, now, delta)
      if (w.freeze && !reused) painted++
      if (!w.freeze) assert.equal(reused, false)
    }
    assert.ok(painted < 150)
    assert.ok(Math.abs(w.kit.st.tick - 7 - 120) <= 3)
  }
})
