import assert from 'node:assert/strict'
import test from 'node:test'
import { HZ, DT } from '#core/time.mjs'
import { PresentationClock } from '#game/character/presentation-clock.mjs'
import { Pipeline } from '#game/character/pipeline.mjs'

test('停顿后的补算跨画面按顺序执行，120 Hz 时间与动作速度保持一致', () => {
  for (const rate of [0.25, 1, 1.25]) {
    for (const hz of [50, 60, 90, 120, 144]) {
      const clock = new PresentationClock()
      let ticks = 0
      // Two delayed frames replace exactly a fifth of a second.
      const frames = [0.081, 0.119, ...Array(4 * hz).fill(1 / hz)]
      for (const seconds of frames) {
        const n = clock.advance(seconds, rate)
        assert.ok(Number.isInteger(n) && n >= 0 && n <= 4)
        assert.ok(clock.alpha >= 0 && clock.alpha <= 1)
        assert.equal(clock.discarded, 0)
        ticks += n
      }
      assert.equal(ticks, Math.floor(4.2 * HZ * rate))
    }
  }
})
test('长时间挂起有上限，恢复时不会带入暂停和定位期间的欠帧', () => {
  const c = new PresentationClock()
  assert.equal(c.advance(0.8, 1), 4)
  assert.ok(Math.abs(c.discarded - 0.6) < 1e-9)
  assert.equal(c.alpha, 1)
  assert.equal(c.advance(0.3, 0), 0)
  assert.equal(c.discarded, 0)
  c.reset()
  assert.equal(c.alpha, 0)
  assert.equal(c.advance(DT / 2), 0)
  assert.equal(c.alpha, 0.5)
  assert.equal(c.advance(DT / 2), 1)
})
test('补算只连续取已就绪姿势，晚到时仍允许前进一个物理步', () => {
  const q = Object.create(Pipeline.prototype)
  Object.assign(q, { delay: 5, jobs: [{}], queue: [] })
  assert.equal(q.readySteps, 4)
  const done = { packet: new Float64Array(1) },
    pending = { packet: null }
  q.queue = [done, done, pending, done, done]
  assert.equal(q.readySteps, 2)
  q.queue = [pending, pending, done, pending, done]
  assert.equal(q.readySteps, 1)
  const c = new PresentationClock()
  assert.equal(c.advance(0.08, 1, q.readySteps), 1)
  q.queue.fill(done)
  assert.equal(c.advance(DT, 1, q.readySteps), 4)
  assert.equal(c.alpha, 1)
  q.jobs = []
  q.queue.fill(pending)
  assert.equal(q.readySteps, 4)
})

test('零延迟示范同步求解一次，恢复排队后才投递能被使用的姿势', () => {
  const poses = [],
    sent = []
  const pipe = new Pipeline({ xPose: [], cPose: [], pose: p => poses.push(p) }, false)
  const job = { ready: true, count: 0, w: { postMessage: row => sent.push(row.index) } }
  pipe.jobs.push(job)
  const spare = new ArrayBuffer(pipe.capacity)
  pipe.pool.push(spare)
  pipe.delay = 0
  for (let i = 1; i <= 3; i++) {
    const state = { p: { i } }
    assert.equal(pipe.push(state), state)
    assert.equal(poses.at(-1), state.p)
  }
  assert.deepEqual(sent, [])
  assert.equal(pipe.pool[0], spare)
  assert.deepEqual([job.count, pipe.queue.length, pipe.pending.size], [0, 0, 0])
  assert.deepEqual([poses.length, pipe.hits, pipe.misses], [3, 0, 3])

  pipe.delay = 1
  const first = { p: {} },
    second = { p: {} }
  assert.equal(pipe.push(first), null)
  // On takeover the previous pose may still be in front of this one.
  pipe.delay = 0
  assert.equal(pipe.push(second), first)
  assert.deepEqual(sent, [4, 5])
  assert.equal(pipe.pending.get(5).state, second)
  assert.equal(poses.at(-1), first.p)
  pipe.reset()
  assert.equal(pipe.push(first), first)
  assert.deepEqual(sent, [4, 5])
  assert.deepEqual([poses.length, pipe.hits, pipe.misses], [5, 0, 5])
})

test('120 Hz 与 60 Hz 显示器的亚毫秒时间戳取整不会交替空算和补算', () => {
  for (const hz of [60, 120]) {
    const clock = new PresentationClock()
    let time = 0,
      steps = 0
    for (let i = 1; i <= 2400; i++) {
      const stamp = Math.round((10000 * i) / hz) * 0.1 + (i % 7 === 0 ? 0.1 : 0)
      const count = clock.advance((stamp - time) / 1000)
      assert.equal(count, 120 / hz)
      assert.ok(clock.alpha >= 0 && clock.alpha <= 1)
      steps += count
      time = stamp
    }
    assert.equal(steps, (2400 * 120) / hz)
  }
})
test('相邻刷新率存在偏差时保留小数欠账，长时不会累积加速', () => {
  for (const hz of [59.94, 119.88, 120.12, 125, 165]) {
    const c = new PresentationClock()
    let ticks = 0
    for (let i = 1; i <= 24000; i++) {
      const n = c.advance(1 / hz)
      assert.ok(n >= 0 && n <= 4)
      ticks += n
      assert.ok(Math.abs(ticks + c.remainder - (i * HZ) / hz) < 1e-6)
      assert.ok(c.remainder >= -1 / 16 && c.remainder < 1)
    }
    assert.ok(Math.abs(ticks - (24000 * HZ) / hz) <= 1)
  }
})

test('过期的首帧时间戳不能把加载或定位时间算入动画', () => {
  const c = new PresentationClock()
  c.reset(5349)
  assert.equal(c.elapsed(4709), 0)
  assert.equal(c.elapsed(5338), 0)
  assert.equal(c.advance(c.elapsed(5357.3)), 1)
  assert.equal(c.discarded, 0)
  c.reset(23000)
  assert.equal(c.elapsed(12700), 0)
  assert.equal(c.advance(c.elapsed(23016.7)), 2)
  assert.equal(c.discarded, 0)
})
