import { TICKS_PER_FRAME } from '#core/time.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { Matrix4 } from '#three/three.module.js'
import { pack } from '#character/playback/pose-frame.mjs'
import { sample } from '#animation/motion.mjs'
let r, m
self.onmessage = ({ data }) => {
  if (data.init) {
    r = new Rig(
      data.K,
      data.inverses.map(a => new Matrix4().fromArray(a))
    )
    self.postMessage({ ready: true })
    return
  }
  if (data.clip) {
    m = data.clip
    return
  }
  const { tasks, gen } = data
  const result = []
  for (let { step, buffer } of tasks) {
    const p = sample(m, step / TICKS_PER_FRAME)
    if (p['head.pinna'] && p['tail.unit']) pack(r.pose(p), buffer)
    else new Float64Array(buffer).fill(NaN)
    result.push({ step, buffer })
  }
  self.postMessage(
    { gen, result },
    result.map(a => a.buffer)
  )
}
