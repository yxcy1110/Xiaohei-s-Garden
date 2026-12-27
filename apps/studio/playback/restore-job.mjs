import { stepReview } from '#character/playback/advance.mjs'
// Exact random access. All intermediate XPBD steps run in order, including
// recorded hand targets. Only data, never executable clips, cross the port.
import { Rig } from '#character/rig/rig.mjs'
import { WorldCat } from '#character/physics/world-cat.mjs'
import { snapshot, restoreCheckpoint } from '#character/playback/checkpoint.mjs'
import { sample } from '#animation/motion.mjs'
import { Matrix4 } from '#three/three.module.js'
let rig,
  rest,
  sim,
  gen = 0
self.onmessage = ({ data }) => {
  if (data.init) {
    rig = new Rig(
      data.K,
      data.inverses.map(a => new Matrix4().fromArray(a))
    )
    rest = data.rest
    return
  }
  gen = data.generation
  if (data.cancel) return
  const { clip: m, prior, stride, end, generation } = data
  const f = { trace: [], high: 0, step: -1 }
  rig.pose(sample(m, 0))
  if (!sim) sim = new WorldCat(rig, rest)
  if (sim.active) sim.release()
  sim.configure(m.physics)
  sim.toggle(true)
  sim.mix = 1
  sim.seek()
  if (prior) restoreCheckpoint(sim, m, prior, f)
  let step = prior?.tick || 0
  const slice = () => {
    if (gen !== generation) return
    const stop = Math.min(end, step + 20)
    while (step < stop) {
      step++
      stepReview(rig, sim, f, m, step)
      if (step % stride === 0 && step !== end && !sim.active)
        self.postMessage({ generation, step, state: snapshot(sim, f) })
    }
    const done = step === end
    self.postMessage({ generation, step, done, state: done ? snapshot(sim, f) : null })
    if (!done) setTimeout(slice, 0)
  }
  slice()
}
