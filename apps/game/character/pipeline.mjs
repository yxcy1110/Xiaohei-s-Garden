import { inlineWorker } from '#platform/inline-worker.mjs'
import { restore, bytesFor, match } from '#character/playback/pose-frame.mjs'

// A pose worker never binds physical displacements or draws the whole skin.
// Omit the binding schema too: this message is only for pose-job, not a
// complete model. Keep every row the four contact surfaces or tail can read.
export function poseInit(r) {
  const { schema, bindIds, bindW, renderOffsets: o, renderColumns: c, renderWeights: w, ...K } = r.K
  const used = r.unit.detached.render.slice()
  const { plant } = r.art
  for (const paw of plant.ids) for (const row of plant.rowsFor(paw)) used[row] = 1

  // Empty ranges preserve the original display indices. The retained rows
  // keep their column order and all signed weights at double precision.
  const offsets = new Uint32Array(o.length)
  for (let i = 0; i < used.length; i++) offsets[i + 1] = offsets[i] + (used[i] ? o[i + 1] - o[i] : 0)
  const size = offsets[used.length]
  const columns = new Uint16Array(size)
  const weights = new Float64Array(size)
  for (let i = 0; i < used.length; i++) {
    if (!used[i]) continue
    let at = offsets[i]
    for (let j = o[i]; j < o[i + 1]; j++) {
      columns[at] = c[j]
      weights[at++] = w[j]
    }
  }
  return {
    init: true,
    K: { ...K, renderOffsets: offsets, renderColumns: columns, renderWeights: weights },
    pose: r.p,
    rows: plant.rows,
    inverse: r.inverses.map(m => m.elements)
  }
}

// A short, fixed delay on target poses allows two CPU cores to run the
// rig while the current hand constraint is solved on the main thread.
// No simulation steps are reordered. A late result is simply discarded.
export class Pipeline {
  constructor(r, enabled = true) {
    this.r = r
    this.index = 0
    this.delay = 5
    this.jobs = []
    this.pending = new Map()
    this.pool = []
    this.hits = 0
    this.misses = 0
    this.error = ''
    this.queue = []
    this.capacity = bytesFor(r)
    if (!enabled || typeof Worker === 'undefined') return
    try {
      this.mod = inlineWorker('game/character/pose-job.mjs')
      const count = Math.min(3, Math.max(1, Math.floor(navigator.hardwareConcurrency / 3)))
      const init = poseInit(r)
      for (let k = 0; k < count; k++) {
        const w = this.mod.create(),
          slot = { w, count: 0, ready: false }
        this.jobs.push(slot)
        w.onmessage = ({ data }) => {
          if (data.ready) {
            slot.ready = true
            return
          }
          --slot.count
          const row = this.pending.get(data.index)
          if (row) row.packet = new Float64Array(data.buffer)
          else this.pool.push(data.buffer)
        }
        w.onerror = e => {
          e.preventDefault()
          this.close(e.message || '线程初始化失败')
        }
        // Prepare once, then give each worker its own clone.
        w.postMessage(init)
      }
    } catch (e) {
      this.close(String(e))
    }
  }
  close(why = '') {
    this.error = why
    for (const { w } of this.jobs) w.terminate()
    this.jobs.length = 0
    this.mod?.dispose()
  }
  reset() {
    for (const q of this.queue) if (q.packet) this.pool.push(q.packet.buffer)
    this.pending.clear()
    this.queue.length = 0
  }
  push(state) {
    const row = { index: ++this.index, state, packet: null }
    this.queue.push(row)
    this.pending.set(row.index, row)
    let next
    // A worker cannot answer before a zero-delay pose is consumed below.
    // After a delay change an older pose can still be first in the queue.
    if (this.delay || this.queue.length > 1) {
      // The new request goes out before we consume the oldest of five.
      // A lone worker needs that sixth slot even when replies are queued
      // behind input. Otherwise this step is guaranteed to miss later.
      const limit = this.jobs.length === 1 && this.delay >= 5 ? 6 : 4
      for (const s of this.jobs) if (s.ready && s.count < limit && (!next || s.count < next.count)) next = s
    }
    if (next) {
      const buffer = this.pool.pop() || new ArrayBuffer(this.capacity)
      next.count++
      next.w.postMessage({ index: row.index, buffer, p: state.p }, [buffer])
    }
    if (this.queue.length <= this.delay) return null
    const q = this.queue.shift(),
      p = q.state.p
    this.pending.delete(q.index)
    if (q.packet && match(q.packet, p)) {
      restore(this.r, q.packet, p)
      this.pool.push(q.packet.buffer)
      this.hits++
    } else {
      this.r.pose(p)
      this.misses++
    }
    return q.state
  }
  // Worker messages cannot be delivered between ticks of one RAF.
  // Consume completed poses first. Always allow one tick so a late
  // worker never blocks input, replay or a synchronous fallback.
  get readySteps() {
    const limit = 4
    if (!this.jobs.length || !this.delay) return limit
    let available = this.delay - this.queue.length
    for (const q of this.queue) {
      if (!q.packet || available >= limit) break
      available++
    }
    return Math.max(1, Math.min(limit, available))
  }
  get info() {
    return {
      prefetch: this.hits,
      late: this.misses,
      workers: this.jobs.filter(a => a.ready).length,
      error: this.error
    }
  }
}
