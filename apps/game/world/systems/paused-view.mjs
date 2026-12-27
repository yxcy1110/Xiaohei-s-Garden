// Only the picture can rest. The input, replay, audio and simulation clocks
// still see every turn of the handset's normal presentation loop.
const settle = 1.5,
  refresh = 500

function moved(last, matrix) {
  const { elements } = matrix
  let changed = false
  for (let i = 0; i < 16; i++) {
    // Ignore the rounding tail of the camera's exponential smoothing.
    if (Math.abs(elements[i] - last[i]) > 0.00001) changed = true
    last[i] = elements[i]
  }
  return changed
}

export class PausedView {
  constructor(events) {
    this.view = new Float64Array(16)
    this.projection = new Float64Array(16)
    this.wake = () => {
      this.quiet = 0
    }
    this.wake()
    // Catch a second finger as well as a drag and accessible button presses.
    // One set per page, even across repeated pauses and context restores.
    for (const type of [
      'pointerdown',
      'pointermove',
      'pointerup',
      'pointercancel',
      'wheel',
      'keydown',
      'keyup',
      'click',
      'input',
      'change',
      'focus'
    ])
      events.addEventListener(type, this.wake, { capture: true, passive: true })
  }
  get idle() {
    return this.quiet >= settle
  }
  reuse(w, now, delta) {
    if (
      !(w.freeze || w.paused || w.tape.paused) ||
      w.tape.seeking != null ||
      w.finder.ride ||
      w.rig.dragging ||
      w.rig.hard
    ) {
      this.wake()
      return false
    }
    // The camera can still be easing long after a gesture. Give cutaways,
    // particles and both turns of the pond and shadows time to settle too.
    const view = moved(this.view, w.camera.matrixWorld)
    const lens = moved(this.projection, w.camera.projectionMatrix)
    if (view || lens || this.tick !== w.kit.st.tick || this.quality !== w.quality) this.wake()
    this.tick = w.kit.st.tick
    this.quality = w.quality
    this.quiet += delta
    if (this.idle && now - this.last < refresh) return true
    this.last = now
    return false
  }
}
