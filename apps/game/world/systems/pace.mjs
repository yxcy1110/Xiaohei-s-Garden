// How often a handset draws. The kitten always lives at 120 steps a second. A
// fast screen only asks for more pictures of the same steps, and each picture
// costs the same battery and warms the same processor. So a fast screen gets
// every second or third refresh, always evenly: 60 of 120, 72 of 144, 45 of 90.
// An uneven sixty out of ninety would limp. The settings offer all of them.
const usual = 1000 / 60,
  early = 0.9,
  most = 76
export const stride = period => Math.max(1, Math.ceil(1000 / period / most))

export class Pace {
  constructor() {
    this.period = this.best = usual
    // Off: draw on every refresh, whatever the screen can do.
    this.capped = true
    this.reset()
  }
  // Use the fastest screen proven so far. A slow page can pass for a slow
  // screen, but a deliberately spaced pair of pictures isn't running late.
  get aim() {
    return this.capped ? Math.max(stride(this.best) * this.best, this.planned) : this.best
  }
  reset() {
    this.seen = this.drawn = null
    this.quick = []
    this.slow = 0
    this.least = Infinity
    // Refreshes since the previous draw, separate from the screen estimate.
    this.skipped = this.planned = 0
    this.shortest = Infinity
  }
  // The browser never says how fast the screen is, and a phone changes its mind.
  // Refreshes cannot come sooner than the screen makes them. A few short gaps
  // prove a faster one, only seconds without any prove a slower one: late
  // frames look the same as a slow screen.
  learn(gap) {
    if (!(gap > 3)) return
    if (gap > 100) {
      this.quick.length = 0
      return
    }
    const { period, quick } = this
    if (gap < period * early) {
      quick.push(gap)
      if (quick.length >= 4) {
        this.period = [...quick].sort((a, b) => a - b)[1]
        this.best = Math.min(this.best, this.period)
        quick.length = this.slow = 0
        this.least = Infinity
      }
      return
    }
    if (gap <= period * 1.1) {
      this.period += (gap - period) * 0.04
      this.slow = 0
      this.least = Infinity
      // Four short gaps have to come close together to count.
      if (quick.length) quick.shift()
      return
    }
    this.slow += gap
    this.least = Math.min(this.least, gap)
    if (this.slow > 4000) {
      this.period = this.least
      this.slow = 0
      this.least = Infinity
    }
  }
  // Whether the refresh with this time stamp gets a picture.
  due(stamp) {
    const gap = this.seen === null ? 0 : stamp - this.seen
    this.learn(gap)
    this.seen = stamp
    // A callback already in the 60 Hz band needn't wait for the slower screen
    // to be confirmed. At 90 Hz the old halfway mark splits 16.6 and 16.7 ms.
    const every = this.capped && gap < usual * early ? stride(this.period) : 1
    if (every > 1 && this.drawn !== null) {
      const elapsed = stamp - this.drawn,
        halfway = (every - 0.5) * this.period
      // An 8 ms estimate puts some single 90 Hz refreshes exactly at 12 ms.
      // On a tie, wait only if we haven't already skipped a refresh.
      if (elapsed < halfway || (!this.skipped && elapsed === halfway)) {
        this.skipped++
        this.shortest = Math.min(this.shortest, gap)
        return false
      }
    }
    // Only intentional skips earn a longer budget. Use the shortest callback
    // gap so a stall before or after a skip still counts as late.
    this.planned =
      this.skipped && every > 1 ? Math.min(this.shortest, gap) * Math.min(this.skipped + 1, every) : 0
    this.skipped = 0
    this.shortest = Infinity
    this.drawn = stamp
    return true
  }
}

// A phone that is too slow for the resolution it opened with, or that has
// grown hot, gives up a little sharpness in at most three steps. It tries once
// per step whether that helps. If not, the pixels were not to blame and the
// picture gets them back.
const shares = [1, 0.88, 0.77, 0.68],
  late = 1.26,
  span = 1500
const middle = a => a.sort((x, y) => x - y)[a.length >> 1]
export class Relief {
  constructor(change) {
    this.change = change
    this.reset()
  }
  reset() {
    this.level = 0
    this.done = false
    this.before = null
    this.rest()
  }
  get share() {
    return shares[this.level]
  }
  // Starting, coming back to the tab and a new size say nothing about the pace.
  rest(time = 2500) {
    this.wait = time
    this.gaps = []
    this.work = []
    this.time = this.over = 0
  }
  move(step) {
    this.level += step
    this.rest(700)
    this.change(this.share)
  }
  // One call for each picture: time since the last one, how much of it the page
  // itself was busy, and the time it aims for. A busy page gains nothing from
  // fewer pixels.
  frame(gap, busy, aim = usual) {
    if (this.done) return
    if (gap > 250) return this.rest()
    if ((this.wait -= gap) > 0) return
    this.gaps.push(gap)
    this.work.push(busy)
    // The screen can change rate partway through this window. Judge each gap
    // against its own aim, with the same upper median as for a fixed rate.
    if (gap > aim * late) this.over++
    if ((this.time += gap) < span) return
    const pace = middle(this.gaps),
      own = middle(this.work),
      behind = 2 * this.over >= this.gaps.length
    this.rest(0)
    if (this.before !== null && pace > this.before * 0.93) {
      this.done = true
      this.move(-1)
      return
    }
    this.before = null
    if (!behind || own > pace * 0.75) return
    if (this.level === shares.length - 1) {
      this.done = true
      return
    }
    this.before = pace
    this.move(1)
  }
}
