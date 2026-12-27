import test from 'node:test'
import assert from 'node:assert/strict'
import { alignThreads } from '../render/frames/threads.mjs'

const host = {
  loads: [
    { end: 1240, interval: 135, busy: 99 },
    { end: 1340, interval: 100, busy: 10 }
  ],
  timers: [
    { end: 1110, interval: 10 },
    { end: 1130, interval: 20 },
    { end: 1280, interval: 150 },
    { end: 1300, interval: 20 }
  ]
}
function game() {
  return {
    origin: 1000,
    marks: [
      ['kitten-trace-start', 100],
      ['kitten-trace-end', 290]
    ],
    rows: [
      { phase: '首屏', main: 7, end: 108, interval: 8, misses: 3, lost: 0 },
      { phase: '远景', main: 5, end: 115, interval: 7, misses: 3, lost: 0 },
      { phase: '远景', main: 125, end: 245, interval: 130, misses: 4, lost: 0.02 },
      { phase: '远景', main: 5, end: 255, interval: 10, misses: 4, lost: 0.02 },
      { phase: '远景', main: 5, end: 300, interval: 45, misses: 5, lost: 0.03 }
    ]
  }
}
const callback = (ts, wall, cpu) => ({ name: 'FireAnimationFrame', ts: ts + 8000, wall, cpu, tid: 1 })

test('逐帧对齐浏览器与主机时钟，剔除启动和导出期间的样本', () => {
  const trace = {
    marks: { 'kitten-trace-start': 8100, 'kitten-trace-end': 8290.04 },
    names: new Map([
      [1, 'CrRendererMain'],
      [2, 'DedicatedWorker thread']
    ]),
    events: [
      callback(119, 126.06, 8.5),
      callback(109.8, 5.2, 4),
      callback(115.1, 0.4, 0.3),
      callback(250, 5, null),
      { name: 'HandlePostMessage', ts: 8120, wall: 54, cpu: 4, tid: 2 },
      { name: 'HandlePostMessage', ts: 8180, wall: 60, cpu: 3, tid: 1 }
    ]
  }
  const { rows, summary, skew } = alignThreads(game(), trace, host)
  assert.equal(skew, 0.04)
  assert.deepEqual(
    rows.map(x => [x.callback.cpu, x.timer, x.host]),
    [
      [4, 20, 99],
      [8.5, 150, 99],
      [null, 150, 10]
    ]
  )
  assert.deepEqual(
    [summary.frames, summary.long, summary.matched, summary.misses, summary.lost],
    [3, 1, 3, 1, 0.02]
  )
  assert.equal(summary.workerWall.n, 1)
  assert.equal(summary.workerCpu.worst, 4)
  assert.equal(summary.callbackCpu.n, 2)
})

test('跟踪缺失时保留间隔和主机数据，线程 CPU 留空', () => {
  const trace = { marks: {}, names: new Map(), events: [callback(110, 5, 4)] }
  const { rows, summary, skew } = alignThreads(game(), trace, host)
  assert.ok(rows.every(x => x.callback === null))
  assert.equal(skew, null)
  assert.equal(summary.callbackCpu, null)
  assert.equal(summary.workerCpu, null)
  assert.equal(summary.interval.worst, 130)
  assert.equal(summary.timer.worst, 150)
})
test('循环记录缺少首标记时只匹配尾段，缺失帧不误记零耗时', () => {
  const trace = { marks: { 'kitten-trace-end': 8290 }, names: new Map(), events: [callback(250, 5, 3)] }
  const { rows, summary, skew } = alignThreads(game(), trace, host)
  assert.equal(skew, null)
  assert.deepEqual(
    rows.map(x => x.callback?.cpu ?? null),
    [null, null, 3]
  )
  assert.equal(summary.matched, 1)
  assert.equal(summary.callbackCpu.n, 1)
})
