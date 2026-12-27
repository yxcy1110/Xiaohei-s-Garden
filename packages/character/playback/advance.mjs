import { TICKS_PER_FRAME, HZ } from '#core/time.mjs'
import { sample } from '#animation/motion.mjs'
import { takeStep } from '#character/interaction/takes.mjs'

// Reuse the same trace in the live HUD, the seek worker and offline bookmarks.
// Keep all landings, plus a 40 Hz sample of the last three seconds.
export function sampleFlight(flight, body) {
  const { step, touchDown, minNode } = body
  if (flight.step === step) return
  if (step < flight.step) {
    flight.trace.length = 0
    flight.high = 0
    flight.dirty = true
  }
  flight.step = step
  const y = Math.max(0, minNode)
  if (touchDown || step % 3 === 0) {
    flight.trace.push({ step, y, contact: touchDown })
    while (flight.trace[0]?.step < step - 3 * HZ) flight.trace.shift()
    flight.dirty = true
  }
  flight.high = Math.max(flight.high, y)
}

export function stepReview(rig, sim, flight, clip, tick) {
  rig.pose(sample(clip, tick / TICKS_PER_FRAME))
  takeStep(sim, clip, tick)
  sim.tick(true)
  sampleFlight(flight, sim.body)
}
