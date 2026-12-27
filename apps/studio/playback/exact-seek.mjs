import { TICKS_PER_FRAME } from '#core/time.mjs'
import { inlineWorker } from '#platform/inline-worker.mjs'
import { ReviewCache } from '#character/playback/checkpoint.mjs'
export class ExactSeek {
  constructor(sim, rest, progress, enabled = true) {
    this.cache = new ReviewCache(15, typeof navigator !== 'undefined' && navigator.deviceMemory < 4 ? 36 : 90)
    this.generation = 0
    this.sim = sim
    this.rest = rest
    this.progress = progress
    this.enabled = enabled
    this.worker = null
    this.active = false
    this.error = ''
    this.hit = 0
    this.target = 0
    this.from = 0
  }
  boot() {
    if (this.worker) return
    const r = this.sim.authored
    const blob = inlineWorker('studio/playback/restore-job.mjs')
    try {
      this.worker = blob.create()
    } finally {
      blob.dispose()
    }
    this.worker.onerror = e => {
      e.preventDefault()
      this.fail(e.message)
    }
    this.worker.onmessage = ({ data }) => {
      if (data.generation !== this.generation || !this.active) return
      if (data.state) this.cache.add(data.state)
      if (data.done) {
        this.hit++
        this.complete()
      } else this.progress(data.step, this.target)
    }
    this.worker.postMessage({
      init: true,
      K: r.K,
      inverses: r.inverses.map(m => m.elements),
      rest: this.rest
    })
  }
  cancel() {
    clearTimeout(this.timer)
    if (!this.active) return
    this.active = false
    this.worker?.postMessage({ cancel: true, generation: ++this.generation })
    this.callback = null
    this.progress()
  }
  complete() {
    this.active = false
    this.progress()
    const fn = this.callback
    this.callback = null
    fn?.()
  }
  fail(message) {
    this.error = message || '后台复算不可用'
    this.worker?.terminate()
    this.worker = null
    this.enabled = false
    this.complete()
  }
  go(clip, frame, finish, debounce = 0) {
    this.cancel()
    const run = () => {
      this.cache.sync(clip)
      const end = (this.target = frame * TICKS_PER_FRAME)
      const prior = this.cache.before(end)
      this.from = prior?.tick || 0
      if (!this.enabled || end - this.from < 11) {
        finish()
        return
      }
      this.active = true
      this.callback = finish
      this.progress(this.from, end)
      try {
        this.boot()
        this.worker.postMessage({
          clip,
          prior,
          end,
          stride: this.cache.stride,
          generation: ++this.generation
        })
      } catch (e) {
        this.fail(e.message)
      }
    }
    if (debounce) this.timer = setTimeout(run, debounce)
    else run()
  }
  get info() {
    return {
      ...this.cache.info,
      running: this.active,
      error: this.error,
      background: this.hit,
      start: this.from / TICKS_PER_FRAME,
      target: this.target / TICKS_PER_FRAME
    }
  }
}
