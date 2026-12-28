// A game job carries only the current controllers, so a change of direction
// never has to wait for an entire authored clip.
import { Matrix4 } from '#three/three.module.js'
import { makeVolumeKernel } from '#character/mesh/volume-kernel.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { pack } from '#character/playback/pose-frame.mjs'
const packet = { packetOnly: true }
let rig
self.onmessage = ({ data }) => {
  if (data.init) {
    rig = new Rig(
      data.K,
      data.inverse.map(a => new Matrix4().fromArray(a))
    )
    // Compiled in this thread only. Where that is not possible the rig goes on
    // with its plain loops, like the one on the page, to the same result.
    rig.attach(makeVolumeKernel(rig.tets, rig.vol0, rig.xPose.length, rig))
    if (data.rows) rig.art.plant.rows = data.rows
    // Create the same articulated pose packet as a live request, while
    // the page prepares its shaders. No simulated tick is enqueued.
    const first = pack(rig.pose(data.pose, packet))
    for (let i = 0; i < 3; i++) pack(rig.pose(data.pose, packet), first.buffer)
    self.postMessage({ ready: true })
  } else {
    const { p, index, buffer } = data
    pack(rig.pose(p, packet), buffer)
    self.postMessage({ index, buffer }, [buffer])
  }
}
