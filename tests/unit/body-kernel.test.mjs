import assert from 'node:assert/strict'
import test from 'node:test'
import { sample } from '#animation/motion.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { makeVolumeKernel } from '#character/mesh/volume-kernel.mjs'
import { roundJaw, holdSkull } from '#character/rig/chin.mjs'
import { loadClip } from '#tools/build/content.mjs'
import { K, inverses } from '#tests/support/character.mjs'

function worker() {
  const r = new Rig(K, inverses)
  r.attach(makeVolumeKernel(r.tets, r.vol0, r.xPose.length, r))
  assert.ok(r.art.body)
  return r
}
test('姿态线程的躯干变换、最低点和平滑基准与逐次写回一致', () => {
  const ref = new Rig(K, inverses),
    fast = worker()
  for (const name of ['疾跑', '跳跃', '游泳', '左翻滚', '坐姿']) {
    const clip = loadClip('game', name),
      p = sample(clip, 0.43 * clip.end)
    for (const r of [ref, fast]) r.pose(p, { packetOnly: true })
    for (const key of ['rigid', 'xPose', 'cPose', 'diff', 'work']) assert.deepEqual(fast[key], ref[key], key)
    assert.equal(fast.art.nodeLow, ref.art.nodeLow)
    // An external view takes the unpacked route through the same fields.
    const a = fast.art
    a.root.elements[15] = 1 + Number.EPSILON
    for (const [items, target] of [
      [fast.controlInfo, fast.cPose],
      [fast.nodeInfo, fast.xPose]
    ]) {
      const field = a.fields.get(items)
      assert.equal(field.carry.body.target, target)
      const original = target.slice(),
        copy = target.slice()
      const want = a.warp(items, copy)
      assert.deepEqual(target, original)
      assert.equal(a.warp(items, target), want)
      assert.deepEqual(target, copy)
    }
  }
})

test('下颚与颅骨修形逐位一致，奇数末点和同对内的喉部跳过不影响相邻点', () => {
  const r = worker(),
    a = r.art,
    clip = loadClip('game', '喝水')
  r.pose(sample(clip, clip.end * 0.37))
  a.roundness = 0.71
  a.module = 0.45
  a.jawStrength = 0.64
  const fields = a.fields.get(r.nodeInfo)
  for (const key of ['mask', 'shell', 'bowl', 'jaw']) {
    assert.equal(typeof fields[key].correct, 'function')
    assert.equal(fields[key].count % 2, 1)
  }
  const x = r.xPose
  const shell = fields.shell
  for (let i = 0; i < shell.count; i++) {
    const j = shell.ids[i],
      k = i % 2 ? 0.9 : -0.7
    x[j] = a.hub.x + a.throat.x * k
    x[j + 1] = a.hub.y + a.throat.y * k
    x[j + 2] = a.hub.z + a.throat.z * k
  }
  const plain = x.slice()
  const gain = a.jawStrength
  a.jawStrength = 0
  roundJaw(a, fields, x)
  roundJaw(a, fields, plain)
  assert.deepEqual(x, plain)
  a.jawStrength = gain
  roundJaw(a, fields, x)
  roundJaw(a, fields, plain)
  assert.deepEqual(x, plain)
  assert.equal(fields.mask.correct(a, plain), false)
  assert.equal(fields.mask.correct(a, x), true)
  holdSkull(a, fields.mask, plain)
  assert.deepEqual(x, plain)
})
