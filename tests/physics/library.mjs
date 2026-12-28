// Pose the source curves directly. The activity field also layers steering,
// footing and terrain contacts, covered independently by the route sweeps.
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { K, rest, idx, out, r, cross, V } from '#tests/support/character.mjs'
import { gameLibrary, studioLibrary } from '#tools/build/content.mjs'
import { sample } from '#animation/motion.mjs'
import { subdivide } from '#character/mesh/binding.mjs'
import { signedVolume } from '#character/mesh/measure.mjs'
import { WorldCat } from '#character/physics/world-cat.mjs'
import { stepReview } from '#character/playback/advance.mjs'
import { TICKS_PER_FRAME } from '#core/time.mjs'
import { report, writeJson } from '#tools/lib/paths.mjs'

import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { jobs, batchesByCost } from '#tools/qa/run.mjs'
import { fileURLToPath } from 'node:url'

const steps = [0, 0.23, 0.5, 0.75, 1]
// Some contacts last less than one display frame. An optional denser pass
// checks the very same trajectory at each physics tick, including releases.
const substeps = isMainThread ? process.argv.includes('--substeps') : workerData.substeps
const density = substeps ? TICKS_PER_FRAME : 1
function check(clips, full) {
  const counts = {},
    hashes = {},
    contact = []
  function measure(mode, id, frame, body) {
    const { min, flipped } = body.volume()
    const pct = 100 * Math.abs(signedVolume(out, idx) / V - 1)
    assert.ok(Number.isFinite(pct + min), id + ' ' + frame)
    const hits = cross(out)
    const stats = (counts[mode] ??= { poses: 0, flips: 0, pairs: 0, minJ: Infinity, drift: 0 })
    stats.poses++
    stats.flips += flipped
    stats.pairs += hits.length
    if (min < stats.minJ) {
      stats.minJ = min
      stats.smallest = [id, frame]
    }
    if (pct > stats.drift) {
      stats.drift = pct
      stats.largest = [id, frame]
    }
    if (flipped || hits.length) contact.push({ mode, id, frame, flipped, pairs: hits.length, first: hits[0] })
  }
  for (const [id, m] of clips) {
    const sampleAt = steps.map(x => Math.round(m.end * x))
    const frames = full ? Array.from({ length: m.end * density + 1 }, (_, i) => i / density) : sampleAt
    let sim, flight
    if (full) {
      r.pose(sample(m, 0))
      sim = new WorldCat(r, rest)
      sim.configure(m.physics)
      sim.toggle(true)
      sim.mix = 1
      sim.seek()
      flight = { trace: [], step: -1, high: 0 }
    }
    for (const f of frames) {
      if (full) {
        const tick = Math.round(f * TICKS_PER_FRAME)
        for (let t = sim.body.step + 1; t <= tick; t++) stepReview(r, sim, flight, m, t)
        assert.equal(sim.body.step, tick, id + ' 时钟步数')
        sim.skin(out)
        measure('soft', id, f, sim)
      } else r.pose(sample(m, f))
      if (sampleAt.includes(f)) {
        const hash = createHash('sha256').update(r.cPose).update(r.xPose).digest('hex')
        for (let i = 0; i < steps.length; i++) if (sampleAt[i] === f) hashes[id + ' ' + steps[i]] = hash
      }
      subdivide(K, r.cPose, out)
      measure('rig', id, f, r)
    }
  }
  return { clips: clips.length, counts, contact, hashes }
}
function workerSubset(clips) {
  return new Promise((resolve, reject) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { clips, substeps } })
    let data
    w.once('message', result => {
      data = result
    })
    w.once('error', reject)
    w.once('exit', code => (code || !data ? reject(Error('动作检查线程异常退出 ' + code)) : resolve(data)))
  })
}
async function sweep(clips) {
  const batches = batchesByCost(
    clips.map(([id, m]) => [id, m.end + 1]),
    jobs
  )
  if (batches.length === 1) return check(clips, true)
  const lib = new Map(clips)
  const runs = await Promise.all(batches.map(ids => workerSubset(ids.map(id => [id, lib.get(id)]))))
  // Aggregate in catalog order: equal extrema can occur when two different
  // facial performances share the same body curves. Stable ties keep the
  // diagnostic frame and serialized report independent of the CPU count.
  const byId = new Map(runs.flat())
  assert.equal(byId.size, clips.length)
  const rows = clips.map(([id]) => byId.get(id))
  const result = { clips: 0, counts: {}, contact: [], hashes: {} }
  for (const { clips: n, counts, contact, hashes } of rows) {
    result.clips += n
    result.contact.push(...contact)
    Object.assign(result.hashes, hashes)
    for (const [mode, q] of Object.entries(counts)) {
      const v = (result.counts[mode] ??= { poses: 0, flips: 0, pairs: 0, minJ: Infinity, drift: 0 })
      for (const field of ['poses', 'flips', 'pairs']) v[field] += q[field]
      if (q.minJ < v.minJ) Object.assign(v, { minJ: q.minJ, smallest: q.smallest })
      if (q.drift > v.drift) Object.assign(v, { drift: q.drift, largest: q.largest })
    }
  }
  assert.equal(result.clips, clips.length)
  const frames = clips.reduce((n, [, m]) => n + m.end * density + 1, 0)
  for (const mode of ['soft', 'rig']) assert.equal(result.counts[mode].poses, frames)
  return result
}
if (!isMainThread) parentPort.postMessage(workerData.clips.map(row => [row[0], check([row], true)]))
else {
  const library = [
    ...Object.entries(gameLibrary()),
    ...studioLibrary({ covers: false }).map(v => [v.id, v.clip])
  ]
  const full = substeps || process.argv.includes('--full')
  const ids = process.argv.slice(2).filter(a => a !== '--full' && a !== '--substeps')
  const clips = ids.length ? library.filter(([id]) => ids.includes(id)) : library
  assert.ok(clips.length && (!ids.length || clips.length === ids.length), '请使用动作文件名，省略 .json')
  const results = full ? await sweep(clips) : check(clips, false)
  assert.equal(Object.keys(results.hashes).length, clips.length * steps.length, '动作标识重复')
  const file = ids.length ? 'selected-clips' : substeps ? 'substeps' : full ? 'full-clips' : 'clips'
  writeJson(report('physics', file + '.json'), results)
  console.log(clips.length, '个动作', results.counts)
  for (const q of Object.values(results.counts)) {
    assert.equal(q.flips, 0, '四面体翻转')
    assert.equal(q.pairs, 0, '非相邻面穿插')
    assert.ok(q.minJ > 0.18, '四面体体积过小 ' + q.smallest)
    assert.ok(q.drift < 2, '显示体积偏差超过容差 ' + q.largest)
  }
}
