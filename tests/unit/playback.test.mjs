import test from 'node:test'
import assert from 'node:assert/strict'
import { FPS, HZ, TICKS_PER_FRAME } from '#core/time.mjs'
import { nextPlayback, playbackRange } from '#animation/playhead.mjs'
import { blendPose } from '#animation/blend.mjs'
import { feet } from '#animation/motion.mjs'
import { PawAnchors } from '#game/movement/footing.mjs'
import { rot } from '#core/math.mjs'
import { sampleFlight } from '#character/playback/advance.mjs'
import { validSurfaceHit } from '#character/interaction/surface-hit.mjs'

const video = { timing: 'frames', end: 95 }
test('白底 96 帧恰好播放四秒，末帧完整停留，循环回零', () => {
  assert.equal(FPS, 24)
  assert.equal(HZ, 120)
  assert.equal(TICKS_PER_FRAME, 5)
  let q = { frame: 0, hold: 0 }
  const frames = new Array(96).fill(0)
  for (let i = 0; i < 4 * HZ; i++) {
    ++frames[Math.floor(q.frame)]
    q = nextPlayback(video, q.frame, q.hold, true, false)
    assert.equal(q.stop, false)
  }
  assert.equal(q.frame, 0)
  assert.ok(frames.every(n => n === TICKS_PER_FRAME))
})
test('区间循环含首尾，非循环结束后停在尾帧，手势录制不折返', () => {
  const clip = { ...video, range: [31, 39] }
  for (const loop of [true, false]) {
    let q = { frame: 31, hold: 0 }
    for (let i = 1; i < 45; i++) {
      q = nextPlayback(clip, q.frame, q.hold, loop, false)
      assert.equal(q.stop, false)
      assert.equal(q.frame, Math.min(39, 31 + i / 5))
    }
    q = nextPlayback(clip, q.frame, q.hold, loop, false)
    assert.equal(q.frame, loop ? 31 : 39)
    assert.equal(q.stop, !loop)
  }
  assert.deepEqual(playbackRange(clip, true), [0, 95])
  const q = nextPlayback(clip, 94.8, 0, true, true)
  assert.equal(q.stop, true)
  assert.equal(q.frame, 95)
  const seam = nextPlayback({ end: 24 }, 24, 0, true, false)
  assert.equal(seam.frame, 0.2)
})
test('接触相位参与姿势插值，转动时支撑爪的世界锚点保持不动', () => {
  const pose = () =>
    Object.fromEntries(
      feet.flatMap((id, i) =>
        Object.entries({
          stance: 100,
          groundX: i % 2 ? -0.31 : 0.31,
          groundZ: i < 2 ? 0.15 : -0.73,
          x: 0,
          y: 0,
          z: 0
        }).map(([k, v]) => [id + '.' + k, v])
      )
    )
  const a = pose(),
    b = pose(),
    x = feet[0] + '.groundX'
  b[x] = 0.48
  b[feet[0] + '.stance'] = 0
  assert.equal(blendPose(a, b, 0.6)[x], a[x])
  const anchors = new PawAnchors()
  anchors.pin(a, 0, 0, 0, true)
  const q = pose()
  anchors.pin(q, 0.013, 0.01, 0.034, true)
  for (const [i, id] of feet.entries()) {
    const [u, v] = rot(q[id + '.groundX'], q[id + '.groundZ'] + 0.316, 0.034)
    assert.ok(Math.abs(u + 0.013 - anchors.pads[i][0]) < 1e-10)
    assert.ok(Math.abs(v + 0.01 - anchors.pads[i][1]) < 1e-10)
  }
})
test('落地轨迹保留接触点、去掉旧样本，倒回后不继承旧峰值', () => {
  const f = { trace: [], high: 0, step: -1 }
  for (let step = 1; step <= 420; step++)
    sampleFlight(f, { step, minNode: step / 210, touchDown: step === 419 })
  assert.equal(f.high, 2)
  assert.ok(f.trace[0].step >= 60)
  assert.ok(f.trace.some(row => row.contact && row.step === 419))
  sampleFlight(f, { step: 3, minNode: -0.01 })
  sampleFlight(f, { step: 3, minNode: 9 })
  assert.equal(f.trace.length, 1)
  assert.equal(f.high, 0)
})
test('软体抓取和游戏回放共同拒绝越界顶点与错误重心权重', () => {
  const hit = { tri: [0, 22, 17573], bary: [0.2, 0.3, 0.5] }
  assert.ok(validSurfaceHit(hit))
  for (const invalid of [
    { tri: [0, 1, 17574] },
    { bary: [0.2, 0.3, 0.6] },
    { bary: [NaN, 0.2, 0.8] },
    { tri: [0, 0.25, 2] }
  ]) {
    assert.equal(validSurfaceHit({ ...hit, ...invalid }), false)
  }
})
