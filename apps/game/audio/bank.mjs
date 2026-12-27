// Keeps the finished waves. Each is drawn once, in a thread that is dismissed
// when it is done. Without workers the page draws them itself, one at a time
// between frames. Either way a sound that is missed comes sooner, and nothing
// is drawn while nobody listens.
import { inlineWorker } from '#platform/inline-worker.mjs'
import { soundParts } from './catalog.mjs'
import { Queue } from './queue.mjs'
import { RATE } from './dsp.mjs'

export class Bank {
  constructor(ctx) {
    this.ctx = ctx
    this.waves = new Map()
    this.last = new Map()
    this.missed = new Set()
    this.quiet = false
    // Speaks to whoever is drawing, until everything is there.
    this.tell = null
    this.bytes = 0
    this.source = ''
    this.ready = new Promise(done => (this.done = done))
  }
  put(id, wave) {
    const buffer = this.ctx.createBuffer(1, wave.length, RATE)
    buffer.copyToChannel(wave, 0)
    this.bytes += wave.byteLength
    if (!this.waves.has(id)) this.waves.set(id, [])
    this.waves.get(id).push(buffer)
  }
  load() {
    let thread, script
    const leave = () => {
      thread?.terminate()
      script?.dispose()
      thread = script = this.tell = null
    }
    try {
      script = inlineWorker('game/audio/render-job.mjs')
      thread = script.create()
    } catch {
      leave()
      this.byHand()
      return
    }
    this.source = 'worker'
    this.leave = leave
    thread.onmessage = ({ data }) => {
      if (data.done) {
        leave()
        this.done()
      } else this.put(data.id, data.wave)
    }
    thread.onerror = () => {
      leave()
      this.byHand()
    }
    this.tell = message => thread.postMessage(message)
    if (this.quiet) this.tell({ quiet: true })
  }
  byHand() {
    this.source = 'page'
    this.waves.clear()
    this.missed.clear()
    this.bytes = 0
    const queue = new Queue()
    // One part always runs, even if a busy page only offers expired
    // deadlines. Keep the work bounded when the tab has a long idle spell.
    let job,
      id,
      asked = false
    const next = deadline => {
      asked = false
      if (this.quiet) return
      const until = performance.now() + Math.min(4, (deadline?.timeRemaining() ?? 4.5) - 0.5)
      do {
        if (!job) {
          const take = queue.next()
          id = take[0]
          job = soundParts(...take)
        }
        const step = job.next()
        if (step.done) {
          this.put(id, step.value)
          job = null
          if (!queue.list.length) {
            this.tell = null
            return this.done()
          }
        }
      } while (performance.now() < until)
      schedule()
    }
    function schedule() {
      if (asked) return
      asked = true
      if (globalThis.requestIdleCallback) requestIdleCallback(next, { timeout: 32 })
      else setTimeout(next, job ? 0 : 40)
    }
    this.tell = ({ want }) => {
      if (want) queue.want(want)
      schedule()
    }
    schedule()
  }
  // Somebody would hear this one now.
  want(id) {
    if (this.waves.has(id) || this.missed.has(id)) return
    this.missed.add(id)
    this.tell?.({ want: id })
  }
  // Silence costs nothing: the drawing waits until somebody listens again.
  rest(quiet) {
    if (this.quiet === quiet) return
    this.quiet = quiet
    this.tell?.({ quiet })
  }
  // Never the same take twice in a row.
  pick(id, chance) {
    const list = this.waves.get(id)
    if (!list) {
      this.want(id)
      return null
    }
    if (list.length === 1) return list[0]
    const old = this.last.get(id) ?? -1
    let i = Math.floor(chance() * (list.length - (old < 0 ? 0 : 1)))
    if (old >= 0 && i >= old) i++
    this.last.set(id, i)
    return list[i]
  }
}
