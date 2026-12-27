import test from 'node:test'
import assert from 'node:assert/strict'
import { lib } from '#tests/support/traverse.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { Mood, moods } from '#game/character/mood.mjs'
import { blinkDue, blinkKinds, lidState, startBlink, stepLids } from '#game/character/lids.mjs'
import { fields } from '#animation/motion.mjs'
import { DT as dt } from '#core/time.mjs'

const field = { x: 0, z: 18, yaw: 0 }
const eyes = p => Object.fromEntries(Object.entries(p).filter(([k]) => /^(eye|gaze|mouth|accents)/.test(k)))

test('每种眨眼都连续地合上再睁开，下落快于抬起', () => {
  for (const kind of blinkKinds) {
    const s = lidState()
    startBlink(s, kind)
    let last = 0,
      step = 0,
      closed = 0,
      opened = 0
    for (let i = 1; i < 240 && s.kind; i++) {
      const v = stepLids(s, dt)
      step = Math.max(step, Math.abs(v - last))
      if (!closed && v === 1) closed = i
      if (v === 1) opened = i
      if (!s.kind) assert.ok(i - opened > closed, kind)
      last = v
    }
    assert.ok(closed && last === 0 && step < 0.26, kind)
  }
})

test('眨眼中途再次触发不会跳变', () => {
  const s = lidState()
  startBlink(s, '自然')
  assert.equal(startBlink(s, '手动'), false)
  while (s.shut < 1) stepLids(s, dt)
  while (s.shut > 0.5) stepLids(s, dt)
  const before = s.shut
  assert.ok(startBlink(s, '手动'))
  const after = stepLids(s, dt)
  assert.ok(after >= before && after - before < 0.2)
  assert.equal(blinkDue(s, 0, 0), false)
})

test('恢复到眨眼与跳视中途，后续表情逐项相同', () => {
  const run = d => Array.from({ length: 220 }, (_, i) => eyes(d.step({ x: i > 90 ? 1 : 0, z: 1 }).p))
  const a = new Driver(lib)
  a.reset(field)
  a.mood.set('委屈')
  for (let i = 0; i < 9; i++) a.step({ x: 0, z: 1 })
  assert.ok(a.mood.lids.kind)
  const saved = structuredClone(a.mood)
  const copy = new Mood()
  Object.assign(copy, structuredClone(saved))
  assert.deepEqual({ ...copy }, { ...a.mood })
  const b = new Driver(lib)
  b.reset(field)
  b.mood.set('委屈')
  for (let i = 0; i < 9; i++) b.step({ x: 0, z: 1 })
  b.mood = copy
  assert.deepEqual(run(b), run(a))
})

test('自动表情和预设不再给黑瞳加高光，手动高光仍然有效', () => {
  for (const sheet of Object.values(moods)) assert.ok(!sheet?.['gaze.shine'])
  const d = new Driver(lib)
  d.reset(field)
  for (const act of ['', '跳跃']) {
    if (act) d.request(act)
    for (let i = 0; i < 160; i++) assert.equal(d.step(act ? {} : { x: 0, z: 1 }).p['gaze.shine'], 0)
  }
  d.mood.custom('gaze.shine', 60)
  assert.equal(d.step().p['gaze.shine'], 60)
})

test('手调的眼皮和视线优先于自动眨眼，所有通道留在范围内', () => {
  const d = new Driver(lib)
  d.reset(field)
  d.mood.custom('eyes.blink', 30)
  d.mood.custom('gaze.x', -25)
  for (let i = 0; i < 500; i++) {
    const { p } = d.step({ x: Math.sin(i / 60), z: 1 })
    assert.equal(p['eyes.blink'], 30)
    assert.equal(p['gaze.x'], -25)
    for (const [k, v] of Object.entries(eyes(p))) assert.ok(v >= fields[k].min && v <= fields[k].max, k)
  }
  d.mood.blink = 0.21
  let shut = 0
  for (let i = 0; i < 40; i++) shut = Math.max(shut, d.step().p['eyes.blink'])
  assert.equal(shut, 100)
})

test('活动意图引导视线，到时自行结束', () => {
  const d = new Driver(lib)
  d.reset(field)
  for (let i = 0; i < 40; i++) d.step()
  d.mood.intend({ kind: '水面', x: d.x + 2, y: 0.4, z: d.z + 2, hold: 0.5 })
  for (let i = 0; i < 30; i++) d.step()
  assert.equal(d.mood.focus.focus, '水面')
  assert.ok(d.mood.focus.x > 20)
  for (let i = 0; i < 60; i++) d.step()
  assert.equal(d.mood.intent, null)
  assert.notEqual(d.mood.focus.focus, '水面')
  d.mood.intend({ x: NaN, z: 1 })
  assert.equal(d.mood.intent, null)
})
