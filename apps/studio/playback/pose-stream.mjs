import { TICKS_PER_FRAME } from '#core/time.mjs'
import { inlineWorker } from '#platform/inline-worker.mjs'
import { match, restore, bytesFor } from '#character/playback/pose-frame.mjs'
// Playback-only accelerator. Pose interpolation and constraints still run
// at 120 Hz. For custom unsupported rigs, inspection, or a late packet,
// call the same Rig.pose on the main thread. Editing never waits for a job.
export class PoseStream {
  constructor(r, enabled = true) {
    this.r = r
    this.waiting = new Set()
    this.packets = new Map()
    this.jobs = []
    this.pool = []
    this.hits = this.misses = this.invalid = 0
    this.fault = ''
    this.enabled = enabled
    this.gen = 0
    this.attached = false
    this.bytes = bytesFor(r)
    this.cap = navigator.deviceMemory && navigator.deviceMemory < 4 ? 110 : 494
  }
  boot() {
    try {
      const mod = (this.mod = inlineWorker('studio/playback/target-job.mjs'))
      const count = Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 4) / 3)))
      for (let i = 0; i < count; i++) {
        const w = mod.create(),
          job = { w, idle: false }
        this.jobs.push(job)
        w.onerror = e => {
          e.preventDefault()
          this.stop(e.message || 'Worker 加载失败')
        }
        w.onmessage = ({ data }) => {
          if (!this.enabled) return
          if (data.result)
            for (const { step, buffer } of data.result) {
              if (data.gen === this.gen) {
                this.waiting.delete(step)
                this.put(step, new Float64Array(buffer))
              } else this.pool.push(buffer)
            }
          job.idle = true
          this.pump()
        }
        w.postMessage({ init: true, K: this.r.K, inverses: this.r.inverses.map(q => q.elements) })
      }
    } catch (e) {
      this.stop(String(e))
    }
  }
  stop(error) {
    this.fault = error
    this.enabled = false
    for (let j of this.jobs) j.w.terminate()
    this.mod?.dispose()
    this.jobs.length = this.pool.length = 0
    this.packets.clear()
    this.waiting.clear()
  }
  reset() {
    this.gen++
    this.clip = null
    for (const q of this.packets.values()) this.pool.push(q.buffer)
    this.packets.clear()
    this.waiting.clear()
  }
  full() {
    if (this.attached) {
      this.attached = false
      this.r.pose(this.r.p)
    }
  }
  put(step, q) {
    if (this.packets.size >= this.cap) {
      const i = this.packets.keys().next().value
      this.pool.push(this.packets.get(i).buffer)
      this.packets.delete(i)
    }
    this.packets.set(step, q)
  }
  pump() {
    if (!this.clip || !this.enabled) return
    let i = this.frame + 2
    for (const job of this.jobs) {
      if (!job.idle) continue
      const tasks = []
      while (i <= this.end && i <= this.frame + 79 && tasks.length < 5) {
        const step = i++
        if (!this.waiting.has(step) && !this.packets.has(step)) {
          this.waiting.add(step)
          tasks.push({ step, buffer: this.pool.pop() || new ArrayBuffer(this.bytes) })
        }
      }
      if (!tasks.length) return
      job.idle = false
      job.w.postMessage(
        { tasks, gen: this.gen },
        tasks.map(t => t.buffer)
      )
    }
  }
  pose(m, t, p, use = true) {
    const r = this.r
    this.attached = false
    if (this.enabled && use && p['head.pinna'] && p['tail.unit'] && Number.isInteger(t * TICKS_PER_FRAME)) {
      const step = (this.frame = t * TICKS_PER_FRAME)
      if (this.clip !== m) {
        this.reset()
        if (!this.mod) this.boot()
        if (!this.enabled) return r.pose(p)
        this.clip = m
        this.end = m.end * TICKS_PER_FRAME
        for (const { w } of this.jobs) w.postMessage({ clip: m })
      }
      const a = this.packets.get(step)
      if (a) {
        if (match(a, p)) {
          this.attached = true
          this.hits++
          this.pump()
          return restore(r, a, p)
        }
        this.invalid++
        this.reset()
      }
      this.misses++
      this.pump()
    }
    return r.pose(p)
  }
  get info() {
    return {
      hits: this.hits,
      misses: this.misses,
      invalid: this.invalid,
      cached: this.packets.size,
      workers: this.jobs.length,
      fault: this.fault
    }
  }
}
