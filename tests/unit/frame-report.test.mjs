import assert from 'node:assert/strict'
import test from 'node:test'
import { summarize } from '../render/frames/report.mjs'

test('帧报告分开首帧和预热计数，累计超时与回退归入当前段', () => {
  const initial = { end: 90, hits: 20, misses: 1, lost: 0 }
  const rows = [null, 20, 50, 31, 8].map((interval, frame) => ({
    phase: frame < 2 ? '首屏' : '提放',
    frame,
    interval,
    end: [100, 120, 170, 201, 209][frame],
    main: 5,
    hits: 20 + frame,
    misses: frame < 2 ? 2 : 4,
    lost: frame < 2 ? 0 : 0.01
  }))
  const [start, carry] = summarize(
    rows,
    [
      [1105, 12],
      [1180, 23]
    ],
    1000,
    initial
  )
  assert.deepEqual(
    [start.frames, start.interval.n, start.slow, start.misses, start.host.worst],
    [2, 1, 0, 1, 12]
  )
  assert.deepEqual([carry.hits, carry.misses, carry.lost, carry.host.worst], [3, 2, 0.01, 23])
  assert.deepEqual([carry.slow, carry.consecutive, carry.long, carry.peak], [2, 2, 1, 2])
  assert.deepEqual(carry.interval, { n: 3, p50: 31, p95: 50, p99: 50, worst: 50 })
  assert.deepEqual(start.outside, { n: 1, p50: 15, p95: 15, p99: 15, worst: 15 })
  assert.deepEqual(carry.outside, { n: 3, p50: 26, p95: 45, p99: 45, worst: 45 })
  assert.equal(carry.gpu, null)
})
