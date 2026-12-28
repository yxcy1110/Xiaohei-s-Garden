import assert from 'node:assert/strict'
import test from 'node:test'
import { makeVolumeKernel } from '#character/mesh/volume-kernel.mjs'
import { articulateNeck } from '#character/rig/chin.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { K, inverses } from '#tests/support/character.mjs'

const rig = new Rig(K, inverses)
rig.attach(makeVolumeKernel(rig.tets, rig.vol0, rig.xPose.length, rig))
const firstDiff = (a, b) => a.findIndex((value, i) => !Object.is(value, b[i]))

test('四邻点和不规则接缝交替平滑，逐轮与外部缓冲区的普通求解一致', () => {
  const { cPose, diff, work } = rig
  for (const [links, a, b] of [
    [rig.jointLinks, diff, work],
    [rig.art.skinLinks, work, diff],
    [rig.art.neckLinks, cPose, diff],
    [rig.art.napeLinks, work, cPose],
    [rig.art.elbowLinks[0], cPose, diff],
    [rig.art.elbowLinks[1], work, diff]
  ]) {
    assert.ok(links.regular > 0 && links.regular < links.count)
    for (let i = 0; i < a.length; i++) a[i] = i % 19 ? Math.sin(i * 0.21) : -0
    b.set(a)
    const points = [a, b],
      reference = points.map(p => p.slice())
    assert.equal(links.pass(...reference, 0.5), false)
    for (const [i, gain] of [1, 0.13, 0, 0.79, 1].entries()) {
      const j = i % 2
      links.smooth(reference[j], reference[1 - j], gain)
      links.smooth(points[j], points[1 - j], gain)
      assert.equal(firstDiff(points[1 - j], reference[1 - j]), -1)
    }
  }
})

test('转头的两条 SIMD 通道独立跨过颈部渐变的上下界，奇数个点与普通求解逐位一致', () => {
  const thresholds = [0.36, 1.235, 0.36 + 1e-15, 1.235 - 1e-15, 0, 1.9]
  const state = {
    nod: true,
    angular: { x: 0.015, y: -0.04, z: 0.021 },
    hub: { x: 0, y: 0, z: 0 },
    lean: 0,
    headDy: 0,
    headDz: 0
  }
  for (const [info, v] of [
    [rig.controlInfo, rig.cPose],
    [rig.nodeInfo, rig.xPose]
  ]) {
    const { nod } = rig.art.fields.get(info)
    assert.equal(typeof nod.integrate, 'function')
    const field = { lean: { count: 0 }, nod }
    const before = v.slice()
    for (let n = 0; n < nod.count; n++) {
      const j = nod.ids[n]
      before[j] = n % 2 ? -0.23 : 0.35
      before[j + 1] = thresholds[n % thresholds.length]
      before[j + 2] = -0
    }
    v.set(before)
    articulateNeck(state, field, before)
    articulateNeck(state, field, v)
    assert.equal(firstDiff(v, before), -1)
  }
})
