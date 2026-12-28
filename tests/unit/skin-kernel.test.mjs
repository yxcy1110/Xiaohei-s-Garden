import assert from 'node:assert/strict'
import test from 'node:test'
import { sample } from '#animation/motion.mjs'
import { makeVolumeKernel } from '#character/mesh/volume-kernel.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { K, inverses, r } from '#tests/support/character.mjs'
import { loadClip } from '#tools/build/content.mjs'

// Compare the entire cage before fairing and all physics nodes before
// projection. Later pose corrections could otherwise hide an error here.
test('姿态线程的关节混合与四肢补偿逐位等同于普通蒙皮，切换耳朵和外部缓冲区不串帧', () => {
  const worker = new Rig(K, inverses)
  worker.attach(makeVolumeKernel(worker.tets, worker.vol0, worker.xPose.length, worker))
  const parts = [
    ['nodes', worker.xPose],
    ['cage', worker.cPose]
  ]
  for (const [name, points] of parts) assert.ok(worker.skins[name].compiled?.target === points)
  assert.equal(worker.skins.hocks.compiled, undefined)
  let raised = false
  for (const name of ['站立', '疾跑', '跳跃', '游泳', '左翻滚']) {
    const clip = loadClip('game', name)
    for (const [i, pin] of [0, 100, 37, 100, 0].entries()) {
      const p = sample(clip, (i * clip.end) / 5)
      p['head.pinna'] = pin
      r.pose(p)
      raised ||= r.states.some(l => l.center.y > 0.005 && l.delta.y > 0.01)
      for (const [part, points] of parts) {
        const plain = new Float64Array(points.length),
          other = plain.slice()
        r.skins[part].apply(r, plain)
        points.fill(-0)
        worker.skins[part].apply(r, other)
        assert.ok(points.every(v => Object.is(v, -0)))
        worker.skins[part].apply(r, points)
        for (const result of [other, points])
          assert.equal(
            result.findIndex((value, k) => !Object.is(value, plain[k])),
            -1,
            name + ' ' + part + ' ' + pin
          )
      }
    }
  }
  assert.ok(raised)
})
