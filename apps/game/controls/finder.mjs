import { clamp, mix, wrap } from '#core/math.mjs'

// From above the kitten is a few dozen pixels tall. Show the whole garden, then
// come down to it once. The player's first touch of the camera ends the ride
// for good, and nothing else in the game is allowed to start one.
const close = { angle: 0.2, zoom: 14 }
const pose = r => [r.yaw, r.angle, r.zoom, r.pan]
const ease = t => t * t * t * (t * (6 * t - 15) + 10)

export class Finder {
  constructor(w, still) {
    this.w = w
    this.still = still
    this.ride = null
  }
  set([yaw, angle, zoom, pan]) {
    Object.assign(this.w.rig, { yaw, angle, zoom, pan })
  }
  arrive(done) {
    const { rig } = this.w
    Object.assign(rig, close)
    if (this.still) return done?.()
    rig.exhibit()
    this.ride = { from: pose(rig), to: rig.previous, time: -1.5, span: 3.2, done }
  }
  // The same button leads there and back. Pressed twice it turns around from
  // the end of the ride, so the remembered close view is never a halfway one.
  toggle() {
    const { w } = this,
      { rig } = w
    this.skip()
    const from = pose(rig)
    rig.exhibit()
    if (this.still || !w.running || w.tape.playing) return
    const to = pose(rig)
    this.set(from)
    this.ride = { from, to, time: 0, span: 1.3 }
  }
  skip() {
    if (!this.ride) return false
    this.set(this.ride.to)
    this.stop()
    return true
  }
  stop() {
    const done = this.ride?.done
    this.ride = null
    done?.()
  }
  update(delta) {
    const q = this.ride
    if (q && this.w.tape.playing) this.stop()
    else if (q) {
      q.time += delta
      const t = ease(clamp(q.time / q.span, 0, 1)),
        [a, b] = [q.from, q.to]
      // Equal ratios per second look like an even approach.
      this.set([
        a[0] + wrap(b[0] - a[0]) * t,
        mix(a[1], b[1], t),
        a[2] * Math.pow(b[2] / a[2], t),
        mix(a[3], b[3], t)
      ])
      if (q.time >= q.span) this.stop()
    }
  }
}
