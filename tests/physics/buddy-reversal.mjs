// Sprint across the bridge, turn back, turn again. A pair of discs at the hips
// and the nose misses the hanging ear, which reaches 0.89 sideways at a gallop.
// So compare the posed skin of the full XPBD solver with the friend's body.
// The cat does not steer by its friend. One solved run is recorded and then
// replayed for the other places and moments from which the friend may start.
import test from 'node:test'
import assert from 'node:assert/strict'
import { Kit } from '#game/simulation.mjs'
import { Environment } from '#game/world/environment.mjs'
import { changeBuddy, half, seedBuddy, stepBuddy } from '#game/world/fauna/buddy.mjs'
import { bridgeX, bridgeZ, dist, height, water } from '#game/world/terrain/terrain.mjs'
import { proximity } from '#tests/support/companion-probe.mjs'
import { r, rest } from '#tests/support/character.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { lib } from '#tests/support/traverse.mjs'

const limit = 0.012,
  solid = stage(),
  k = new Kit(r, rest, lib, { solid }),
  env = (k.environment = new Environment())

// Side of the cat, time until the first hop, then the offset to the hips.
const friends = [
  [1, 0.2, 2.07, 0.24],
  [1, 0.05, 2.07, 0.24],
  [1, 0.38, 2.07, 0.24],
  [1, 0.2, 1.8, -0.4],
  [1, 0.2, 1.95, 0.6],
  [-1, 0.2, 2.07, 0.24],
  [-1, 0.05, 2.07, 0.24],
  [-1, 0.38, 2.07, 0.24]
]
function join(b, d, [side, stay, lateral, fore]) {
  const u = Math.sin(d.a),
    v = Math.cos(d.a)
  const x = d.x + side * v * lateral + u * fore,
    z = d.z - side * u * lateral + v * fore
  const base = Math.max(water - 0.147, height(x, z, d.basis)),
    wet = base < water
  Object.assign(b, { visible: 1, x, z, base, y: base + half, side, stay, wet, yaw: d.a })
  b.state = wet ? '漂浮' : '落地'
}
function audit(label) {
  const q = { near: 0, far: 0, step: 0, depth: -1, at: null }
  return {
    q,
    check(k, b, tick) {
      const gap = dist(b.x - k.g.o.x, b.z - k.g.o.z)
      q.far = Math.max(q.far, gap)
      q.step = Math.max(q.step, Math.hypot(b.x - b.last.x, b.y - b.last.y, b.z - b.last.z))
      if (gap >= 2.6 || !k.skin) return
      q.near++
      const [depth, id] = proximity(k, b)
      if (depth <= q.depth) return
      q.depth = depth
      q.at = [tick, id, b.state, +gap.toFixed(3)]
    },
    // Staying clear by falling behind, or by a sudden leap, is no solution.
    finish(b) {
      const text = label + ' ' + JSON.stringify(q)
      assert.ok(q.depth <= limit, '蒙皮碰到伙伴 ' + text)
      assert.ok(q.far < 5.3 && !b.missed && b.hops >= 4, '伙伴没有跟上 ' + text)
      assert.ok(q.step < 0.191, '伙伴位移突变 ' + text)
      return q.near
    }
  }
}

// Direction along the bridge, ticks to the first turn, ticks to the second.
for (const [end, out, back] of [
  [1, 108, 130],
  [-1, 113, 130],
  [1, 86, 145]
]) {
  test(`桥上疾跑 ${out} 步折返、再过 ${back} 步折回，外耳与脸颊不碰伙伴`, () => {
    const yaw = end > 0 ? Math.PI : 0,
      tape = []
    k.d.total = k.d.time = 0
    env.air.reset()
    env.life.reset()
    k.reset({ x: bridgeX - 0.6 * end, z: bridgeZ + 9 * end, yaw })
    changeBuddy(env.buddy, '伴行')
    k.tick({})
    join(env.buddy, k.d, friends[0])
    const live = audit('实跑 ' + friends[0])
    const start = { ...k.d, a: k.d.a }
    for (const [ticks, angle] of [[30], [out, yaw], [back, yaw + Math.PI], [90, yaw]])
      for (let i = 0; i < ticks; i++) {
        const st = k.tick(angle == null ? {} : { x: Math.sin(angle), z: Math.cos(angle), fast: true })
        live.check(k, env.buddy, tape.length)
        const { o, q, ox, oz, leanX, leanZ } = k.g,
          { a, basis, motor } = k.d
        // Up to the first turn the two run side by side.
        const skin = tape.length < 30 + out ? null : rest.slice()
        if (skin) k.skin(skin)
        tape.push({
          st: { ...st, p: {} },
          g: { o: o.clone(), q: q.clone(), ox, oz, leanX, leanZ },
          d: { a, basis, motor: { lead: motor.lead, rate: motor.rate }, solid, trail: k.d.trail },
          skin: skin && (out => out.set(skin))
        })
      }
    let near = live.finish(env.buddy)
    for (const friend of friends.slice(1)) {
      const b = seedBuddy(),
        replay = audit('重放 ' + friend)
      join(b, start, friend)
      tape.forEach(({ st, g, d, skin }, i) => {
        const kit = { d, g, skin, s: { active: false, body: {}, rig: k.s.rig }, environment: null }
        stepBuddy(b, kit, st)
        replay.check(kit, b, i)
      })
      near += replay.finish(b)
    }
    // The friend has to be close enough for the comparison to mean anything.
    assert.ok(near > 400, '近距离样本不足 ' + near)
  })
}
