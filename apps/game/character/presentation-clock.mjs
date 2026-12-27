import { HZ } from '#core/time.mjs'

// Run the exact simulation ticks in order. When the tab stutters,
// spread the debt over several presentations. An unbounded catch-up
// empties the five-pose queue before the browser can deliver new worker
// messages, forcing costly synchronous re-solves right after a stall.
const maxBacklogSeconds = 0.2
export class PresentationClock {
  constructor() {
    this.reset()
  }
  reset(now = 0) {
    this.stamp = now
    this.remainder = 0
    this.discarded = 0
  }
  // An already scheduled RAF sometimes predates the completed first
  // draw, a visibility change or a replay reset. Don't count it twice.
  elapsed(stamp) {
    if (stamp <= this.stamp) return 0
    const seconds = (stamp - this.stamp) * 0.001
    this.stamp = stamp
    return seconds
  }
  advance(seconds, rate = 1, limit = 4) {
    if (rate <= 0) {
      this.discarded = 0
      return 0
    }
    const scale = HZ * rate
    const maxDebt = maxBacklogSeconds * scale
    const incoming = seconds * scale
    const due = this.remainder + incoming
    this.discarded = Math.max(0, due - maxDebt) / scale
    const available = Math.min(maxDebt, due)
    // 120 Hz timestamps often arrive as 8.3, 8.4, 8.2 ms. Alternating
    // zero and two solves wastes a frame even on a steady display.
    // Borrow at most 1/16 of a tick (~0.52 ms at 1x) near an integral
    // cadence. Keep the exact signed error, so it cannot add speed.
    const normal = Math.round(incoming)
    const stable = Math.abs(incoming - normal) < 1 / 16 && Math.abs(available - normal) < 1 / 16
    const count = Math.max(0, Math.min(limit, stable ? normal : Math.floor(available + 1e-5)))
    this.remainder = available - count
    return count
  }
  get alpha() {
    return Math.max(0, Math.min(1, this.remainder))
  }
}
