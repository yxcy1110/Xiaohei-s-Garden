import assert from 'node:assert/strict'
import test from 'node:test'
import { makePadKernel } from '#game/character/pad-kernel.mjs'
import { Kit } from '#game/simulation.mjs'
import { K, r, rest } from '#tests/support/character.mjs'
import { lib } from '#tests/support/traverse.mjs'
import { bridgeX, bridgeZ, stones } from '#game/world/terrain/terrain.mjs'

test('贴地候选在两道高度阈值上保留原顺序，落掌重读当前笼子和带符号的权重', () => {
  const stencil = {
    o: [0, 1, 3, 4, 6],
    u: [0, 1, 2, 2, 0, 2],
    a: [1, 1.1, -0.1, 1, 0.5, 0.5],
    first: [0, 3, 6, 0]
  }
  const kernel = makePadKernel(stencil, 9)
  assert.ok(kernel)
  const pts = Float64Array.of(-0, 0.32, 0, 1, 0.32 + 0.24, -2, 2, 4, 3)
  const indices = () => kernel.rows.slice(0, kernel.sample(pts, 0.32))
  assert.deepEqual(indices(), Uint32Array.of(0, 1))
  assert.deepEqual(
    kernel.points.slice(0, 6),
    Float64Array.of(0, 0.32, 0, 1.1 - 0.2, 1.1 * pts[4] - 0.4, -2.2 - 0.1 * 3)
  )
  pts[4] += 1e-12
  pts[1] += 1e-12
  assert.deepEqual(indices(), new Uint32Array())
  const sample = new Float64Array(9)
  pts[7] = -0.25
  assert.equal(kernel.sole(pts, [2, 3, 0], sample), -0.25)
  assert.deepEqual(sample, Float64Array.of(2, -0.25, 3, 1, 0.5 * pts[1] - 0.125, 1.5, 0, pts[1], 0))
  assert.deepEqual(indices(), Uint32Array.of(2, 3))

  for (const invalid of [
    { o: [0, 0, 3, 4, 6] },
    { o: [0, 1.5, 3, 4, 6] },
    { u: [0, 1, -1, 2, 0, 2] },
    { u: [0, 1, 0.5, 2, 0, 2] },
    { first: [0, -1, 6, 0] }
  ]) {
    assert.equal(makePadKernel({ ...stencil, ...invalid }, 9), null)
  }
})

test('桥面、石缘和坡地的承重、修正量与最终网格和逐点计算逐位相同', () => {
  const kit = new Kit(r, rest, lib),
    { g, s } = kit,
    plane = g.plane,
    sampler = plane.sampler
  assert.ok(sampler)
  const pos = rest.slice()
  function frame(use) {
    plane.sampler = use
    plane.probeIdx.fill(65535)
    kit.skin(pos)
    const end = plane.probeIdx.indexOf(65535)
    return [
      pos.slice(),
      s.ctrl.slice(),
      g.o.y,
      g.shift.slice(),
      g.correction,
      plane.residual,
      plane.need.slice(),
      plane.low.slice(),
      plane.probeIdx.slice(),
      plane.probeY.slice(0, end < 0 ? undefined : end)
    ]
  }
  for (const [x, z] of [
    [bridgeX + 1.4, bridgeZ + 3],
    [stones[0][0] + stones[0][2], stones[0][1]],
    [-53, 48.2]
  ]) {
    kit.reset({ x, z, yaw: 0.32 })
    for (let i = 0; i < 18; i++) {
      kit.tick({ x: 0.6, z: 0.7, fast: i > 4 })
      if (i % 3 === 0) assert.deepEqual(frame(null), frame(sampler))
    }
  }
  assert.equal(plane.kind.length, K.renderOffsets.length - 1)
})
