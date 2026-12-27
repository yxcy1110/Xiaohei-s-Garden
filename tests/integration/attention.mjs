import assert from 'node:assert/strict'
import { lib } from '#tests/support/traverse.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { track, tests } from '#tests/support/routes.mjs'
import { sample } from '#animation/motion.mjs'
import { isMain } from '#tools/lib/paths.mjs'
const F = x => +x.toFixed(3)
export function checkFocus() {
  const d = new Driver(lib),
    m = d.mood
  const trial = () => track(tests.小幅拨杆).data
  const rows = trial()
  assert.deepEqual(rows, trial())
  d.reset({ x: -9.8, z: 11.3, yaw: -3.12 })
  d.sights = [{ visible: 1, x: -12.3, y: 1.63, z: 8.7 }]
  for (let i = 0; i < 25; i++) d.step({ x: 0, z: -1 })
  const butterfly = m.focus.focus,
    gaze = m.last['gaze.x']
  assert.equal(butterfly, '蝴蝶')
  assert(gaze > 25)
  d.reset({ x: 0, z: 16, yaw: Math.PI })
  for (let i = 0; i < 89; i++) d.step({ x: 0, z: -1 })
  const s = d.step({ x: -1, z: 0 }).p
  let eye = 0,
    head = 0
  for (let i = 2; i <= 60; i++) {
    const p = d.step({ x: -1, z: 0 }).p
    if (!eye && p['gaze.x'] - s['gaze.x'] > 18) eye = i
    if (!head && p['head.turn'] - s['head.turn'] > 8) head = i
  }
  assert(eye > 0 && head > eye)
  m.custom('gaze.x', -31)
  for (let i = 0; i < 28; i++) assert.equal(d.step({ x: 1, z: 0 }).p['gaze.x'], -31)
  m.set('自然')
  m.auto = false
  for (let i = 0; i < 36; i++) d.step({ x: 0.3, z: -0.81 })
  for (const key of ['gaze.x', 'gaze.y', 'gaze.size', 'gaze.shine'])
    assert.equal(m.last[key], d.lastBody[key])
  m.auto = true
  d.reset({ x: 0, z: 18, yaw: Math.PI })
  let blinks = 0,
    closed = false,
    lookDown = 0
  for (let i = 0; i < 1280; i++) {
    const p = d.step({ x: 0, z: -1, slow: true }).p
    if (!closed && p['eyes.blink'] > 85) blinks++
    closed = p['eyes.blink'] > 85
    if (m.focus.focus === '看脚下') lookDown++
    assert(Number.isFinite(p['gaze.x'] + p['gaze.y']))
  }
  assert(blinks >= 2 && blinks < 5 && lookDown >= 20)
  m.set('犯困')
  for (let i = 0; i < 103; i++) d.step({ x: 1 })
  assert.equal(m.last['eyes.lid'], 57)
  m.set('自然')
  d.reset(0)
  d.request('入睡')
  for (let i = 0; i < 620; i++) d.step()
  assert.equal(d.id, '熟睡')
  assert.equal(m.last['eyes.blink'], sample(lib.熟睡, d.t)['eyes.blink'])
  return {
    deterministic: rows.length,
    eyeTick: eye,
    headTick: head,
    blinkCount: blinks,
    seconds: F(1280 / 120),
    watchSteps: lookDown,
    butterflyX: F(gaze),
    manual: true,
    authoredSleep: true
  }
}
if (isMain(import.meta.url)) console.log(checkFocus())
