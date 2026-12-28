import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from '#three/three.module.js'
import { feet, sample } from '#animation/motion.mjs'
import { spineRest } from '#character/rig/spine-chain.mjs'
import { WorldCat } from '#character/physics/world-cat.mjs'
import { bindSkeleton } from '#studio/editor/skeleton.mjs'
import { K, out, r, rest } from '#tests/support/character.mjs'
import { loadClip } from '#tools/build/content.mjs'

const walk = loadClip('game', '行走')
function start() {
  r.pose(sample(walk, 0))
  const sim = new WorldCat(r, rest)
  sim.configure(walk.physics)
  sim.seek()
  return { sim, skeleton: bindSkeleton(r) }
}

test('骨架沿同一条脊柱接到肩、髋、颈和尾根，能随逐帧预览往返', () => {
  const { sim, skeleton } = start()
  const preview = t => {
    r.pose(sample(walk, t))
    sim.seek()
    sim.skin(out)
    const cage = sim.rig.cPose.slice(),
      nodes = sim.rig.xPose.slice(),
      { center, chains } = skeleton(sim),
      chain = Object.fromEntries(chains.map(c => [c.id, c.points]))
    assert.equal(chain.spine.length, spineRest.length)
    assert.equal(chain.neck[0], chain.spine.at(-1))
    assert.equal(chain.tail[0], chain.spine[0])
    assert.ok(chain.spine.includes(center))
    for (const id of feet) {
      const front = id[0] === 'F'
      assert.equal(chain[id].length, front ? 7 : 6)
      assert.equal(chain[id][0], front ? chain.spine.at(-1) : chain.spine[0])
    }
    assert.deepEqual(sim.rig.cPose, cage)
    assert.deepEqual(sim.rig.xPose, nodes)
    return Object.fromEntries(Object.entries(chain).map(([id, joints]) => [id, joints.map(v => v.clone())]))
  }
  const first = preview(0),
    support = preview(6),
    next = preview(8)
  // The left hind paw remains planted until the second half of the cycle.
  assert.ok(first.HL.at(-1).distanceTo(support.HL.at(-1)) < 0.06)
  for (const id of feet) assert.ok(first[id].at(-1).distanceTo(next[id].at(-1)) > 0.08, id)
  assert.deepEqual(preview(0), first)
})

test('骨架显示实际软体偏移和尾巴各圈中心，不会读到上一帧的软体缓存', () => {
  const { sim, skeleton } = start()
  const read = () => {
    sim.skin(out)
    const { center, chains } = skeleton(sim),
      tail = chains.find(c => c.id === 'tail').points.slice(1),
      ids = K.regions.tail,
      cage = sim.mix && sim.moving ? sim.ctrl : sim.rig.cPose
    assert.equal(tail.length, 1 + r.unit.links.length)
    for (const { i } of r.unit.links) {
      const point = new Vector3()
      for (const k of ids.slice(i * 20, (i + 1) * 20)) point.add(new Vector3().fromArray(cage, 3 * k))
      assert.ok(point.multiplyScalar(1 / 20).distanceTo(tail[i + 1]) < 1e-7)
    }
    return center.clone()
  }
  const a = read()
  sim.mix = 0.5
  sim.moving = true
  for (let i = 0; i < sim.off.length; i += 3) sim.off[i] = 0.06
  const b = read()
  assert.ok(Math.abs(b.x - a.x - 0.03) < 1e-7)
  sim.moving = false
  assert.deepEqual(read(), a)
})
