import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from '#three/three.module.js'
import { signedVolume } from '#character/mesh/measure.mjs'
import { pawRegions, paws } from '#character/rig/stance.mjs'
import { PadContact } from '#game/character/support.mjs'
import { TorsoPressure } from '#game/character/torso-pressure.mjs'
import { hub } from '#game/movement/origin.mjs'
import { Kit } from '#game/simulation.mjs'
import { bridgeX, bridgeZ, earth, mix } from '#game/world/terrain/terrain.mjs'
import { K, r, rest } from '#tests/support/character.mjs'
import { lib } from '#tests/support/traverse.mjs'

// Direct evaluation of the same four rounded grid samples. A cache may
// reuse the corners, never the height at a different point in the cell.
function ground(x, z) {
  const sample = (i, j) => Math.fround(earth(i * 0.082, j * 0.082))
  const X = x / 0.082,
    Z = z / 0.082,
    i = Math.floor(X),
    j = Math.floor(Z)
  const row = k => mix(sample(i, k), sample(i + 1, k), X - i)
  return mix(row(j), row(j + 1), Z - j)
}

test('贴地终检在同格内、跨格和回到旧位置时都按精确坐标插值', () => {
  const plane = new PadContact(
    r,
    pawRegions.map(id => K.regions[id])
  )
  const g = { o: new Vector3(), ox: 0, oz: hub }
  const vertex = new Float32Array(3)
  plane.edge = false
  // Revisit the same slots in both the cell and the sample grids,
  // including a crossing of their negative and positive boundaries.
  for (const i of [-513, -1, 31, -1, 511, 543, -1, -513]) {
    for (const j of [31, -1, -513, 511, 31]) {
      for (const f of [0, 0.16, 0.83, 1, 0.16]) {
        const x = (i + f) * 0.082,
          z = (j + 1 - f) * 0.082
        const height = ground(x, z),
          y = height - 0.0625
        g.o.set(x, y, z)
        plane.finish(g, vertex)
        assert.equal(plane.residual, height - y)
        assert.equal(g.o.y, y + (height - y))
      }
    }
  }
})

test('踏石时肋部可适应腿部的压缩和伸长，保持掌垫和头部原位', () => {
  const torso = new TorsoPressure(r)
  const error = x => Math.abs(signedVolume(x, torso.shell) / torso.rest - 1)
  for (const scale of [0.976, 1, 1.026]) {
    const pose = r.c0.slice()
    for (let i = 0; i < pose.length; i += 3) pose[i] *= scale
    const before = pose.slice()
    torso.apply(pose, 0)
    assert.deepEqual(pose, before)
    torso.apply(pose, 1)
    if (scale === 1) assert.deepEqual(pose, before)
    else {
      assert.ok(error(pose) < error(before))
      assert.equal(Math.sign(torso.gain), Math.sign(1 - scale))
    }
    for (let i = 0; i < pose.length; i++) {
      const y = before[i - (i % 3) + 1]
      if (i % 3 !== 0 || y <= 0.1 || y >= 1) assert.equal(pose[i], before[i])
    }
  }
})

test('重复求同一姿势的支撑会重新读取四脚承重并保留小数精度', () => {
  const kit = new Kit(r, rest, lib)
  kit.reset({ x: bridgeX + 1.4, z: bridgeZ + 3, yaw: 0 })
  const { g, s } = kit,
    { plane } = g
  const p = s.authored.p,
    keys = paws.map(id => id + '.stance'),
    original = keys.map(id => p[id])
  const active = [100, 64, 64 + 1e-8, 0]
  try {
    for (let i = 0; i < 5; i++) {
      for (const [j, id] of keys.entries()) p[id] = active[j]
      plane.probeIdx.fill(plane.kind.length)
      plane.fit(g, s, r.cPose.slice(), true)
      const loaded = [false, false, false, false]
      for (const id of plane.probeIdx) {
        if (id === plane.kind.length) break
        const leg = plane.kind[id]
        if (leg < 4) loaded[leg] = true
      }
      assert.deepEqual(
        loaded,
        active.map(weight => weight > 64)
      )
      active.push(active.shift())
    }
  } finally {
    for (const [j, id] of keys.entries()) p[id] = original[j]
  }
})
