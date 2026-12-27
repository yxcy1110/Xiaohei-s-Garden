import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from '#three/three.module.js'
import { nearestVertex } from '#character/interaction/grip.mjs'
import { paws } from '#character/rig/stance.mjs'
import { Kit } from '#game/simulation.mjs'
import { stones, height } from '#game/world/terrain/terrain.mjs'
import { r, rest, cross } from '#tests/support/character.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { lib } from '#tests/support/traverse.mjs'

// Landing on a slope with all four pads anchored can fold the soft belly
// behind either wrist even though the tetrahedra are still upright.
test('从踏石背面越过后着地，前腕不穿腹，轻按或松开也不改变足底', () => {
  const [x, z, radius] = stones[0]
  const head = nearestVertex(rest, [0, 1.85, -0.35])
  const mesh = rest.slice(),
    before = rest.slice(),
    v = new Vector3()
  const kit = new Kit(r, rest, lib, { solid: stage() })
  for (const deg of [159, 180, 201]) {
    const yaw = (deg * Math.PI) / 180
    const run = { x: Math.sin(yaw), z: Math.cos(yaw), fast: true }
    kit.reset({ x: x - run.x * (radius + 1.86), z: z - run.z * (radius + 1.86), yaw })
    let flew = false,
      loaded = 0,
      pressed = 0,
      eased = 0
    for (let step = 1; step <= 200; step++) {
      if (step === 34) kit.d.request('跳跃')
      if (deg === 180 && step === 177) {
        kit.attach(head, false)
        kit.pull(0, -0.131, 0)
      }
      if (deg === 180 && step === 187) kit.release()
      const st = kit.tick(step <= 93 ? run : {})
      if (st.air > 0.5) flew = true
      if (!flew || st.id !== '跳跃' || !paws.every(id => st.p[id + '.stance'] >= 99.95)) continue
      loaded++
      if (kit.s.active) pressed++
      kit.skin(mesh)
      assert.equal(cross(mesh).length, 0, deg + '° 第 ' + step + ' 步')
      const origin = kit.g.o.clone()
      kit.g.skin(kit.s, before, false)
      assert.deepEqual(kit.g.o, origin)
      if (!mesh.every((p, i) => p === before[i])) eased++
      for (const { ids } of kit.g.soles.rows) {
        let gap = Infinity
        for (const i of ids) {
          for (let j = 3 * i; j < 3 * i + 3; j++) assert.equal(mesh[j], before[j])
          kit.g.toWorld(v.fromArray(mesh, 3 * i))
          gap = Math.min(gap, v.y - height(v.x, v.z, st.y))
        }
        assert.ok(gap > -0.009 && gap < 0.012, '脚垫须踩实实际坡面')
      }
    }
    assert.ok(eased > 0 && eased < loaded, '只在着地压褶时退让')
    if (deg === 180) assert.ok(pressed > 0 && pressed < loaded, '覆盖按住与松开后')
  }
})
