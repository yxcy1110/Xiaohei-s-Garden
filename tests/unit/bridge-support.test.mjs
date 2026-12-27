import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from '#three/three.module.js'
import { subdivide } from '#character/mesh/binding.mjs'
import { paws } from '#character/rig/stance.mjs'
import { Kit } from '#game/simulation.mjs'
import { bridgeX, bridgeZ, deckHeight } from '#game/world/terrain/terrain.mjs'
import { K, r, rest } from '#tests/support/character.mjs'
import { lib } from '#tests/support/traverse.mjs'

// Sample the actual deck under each neutral bearing vertex. The heel on
// the high side and the toe on the low side must use their own heights.
test('拱桥两坡的支撑和受力约束与逐点查询桥面一致', () => {
  const kit = new Kit(r, rest, lib)
  const { g, s } = kit,
    plane = g.plane
  const position = new Vector3(),
    surface = new Float64Array(rest.length)
  for (const sign of [-1, 1]) {
    kit.reset({ x: bridgeX + sign * 1.9, z: bridgeZ + sign * 4.4, yaw: Math.atan2(0.16, sign) })
    assert.equal(plane.useAlign, false)
    const pts = s.rig.cPose.slice()
    subdivide(K, pts, surface)
    const need = [-100, -100, -100, -100, -100],
      probes = []
    for (let i = 0; i < plane.kind.length; i++) {
      if (pts[plane.first[i] + 1] > 0.781 + 0.24 || surface[3 * i + 1] > 0.781) continue
      g.toWorld(position.fromArray(surface, 3 * i))
      const top = deckHeight(position.x, position.z, g.raise)
      assert.ok(Number.isFinite(top) && top > 1)
      const leg = plane.kind[i],
        delta = top - position.y + 0.00046
      need[leg] = Math.max(need[leg], delta)
      if (leg < 4 ? delta > -0.38 && s.authored.p[paws[leg] + '.stance'] > 64 : delta > -0.2)
        probes.push([i, delta])
    }
    plane.fit(g, s, pts, true)
    assert.ok(probes.length > 100)
    for (const [k, [index, delta]] of probes.entries()) {
      assert.equal(plane.probeIdx[k], index)
      assert.ok(Math.abs(plane.probeY[k] - delta) < 1e-12)
    }
    for (let k = 0; k < 5; k++) assert.ok(Math.abs(plane.need[k] - need[k]) < 1e-12)
  }
})
