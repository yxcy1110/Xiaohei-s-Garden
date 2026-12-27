// Same contact keys on the twelve shore slopes. Test the actual rig,
// subdivision, held pose, pupil region and rendered extension of the mouth.
import assert from 'node:assert/strict'
import { Group, Vector3 } from '#three/three.module.js'
import { r, rest, out, cross } from '#tests/support/character.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { gameLibrary } from '#tools/build/content.mjs'
import { writeJson } from '#tools/lib/paths.mjs'
import { Kit } from '#game/simulation.mjs'
import { Environment } from '#game/world/environment.mjs'
import { water } from '#game/world/terrain/terrain.mjs'
import { muzzleVertex } from '#game/character/landmarks.mjs'
import { gap, shore, drinkSpot } from '#game/life/targets.mjs'
import { lap } from '#game/life/sip.mjs'

const lib = gameLibrary(),
  solid = stage()
const eye = [],
  head = []
for (let j = 0; j < rest.length; j += 3) {
  const x = Math.abs(rest[j]),
    y = rest[j + 1],
    z = rest[j + 2]
  if (y < 0.74 || z < 0.09) continue
  head.push(j)
  if (((x - 0.46) / 0.43) ** 2 + ((y - 1.58) / 0.579) ** 2 < 1) eye.push(j)
}
const v = new Vector3()
function atStation(k, p, physics) {
  k.reset(p)
  const { d, g, environment: env } = k
  for (let i = 0; i < 42; i++) k.tick({})
  const point = drinkSpot(d)
  assert.ok(gap(point, p) < 0.02)
  const actors = new Group(),
    lipWorld = new Vector3()
  const update = lap(actors, { display: { lipWorld } })
  const tongue = actors.getObjectByName('舔水 · 舌尖')
  const tips = tongue.geometry.attributes.position
  const toWorld = j => g.toWorld(v.fromArray(out, j))
  const low = ids => ids.reduce((min, j) => Math.min(min, toWorld(j).y - water), 2)
  env.life.command('喝水', k)
  const q = env.life.q,
    rows = []
  for (let i = 0; i < 750 && q.task; i++) {
    const state = k.tick({})
    if (q.task?.marker <= rows.length || !q.task?.marker) continue
    k.skin(out)
    lipWorld.copy(toWorld(muzzleVertex * 3))
    update(q, state)
    actors.updateMatrixWorld(true)
    const tip = new Vector3(0, Infinity, 0)
    for (let j = 0; j < tips.count; j++) {
      v.fromBufferAttribute(tips, j).applyMatrix4(tongue.matrixWorld)
      if (v.y < tip.y) tip.copy(v)
    }
    const row = {
      frame: state.t,
      lip: lipWorld.y - water,
      eye: low(eye),
      jaw: low(head),
      depth: water - tip.y,
      miss: gap(tip, q.ripples.at(-1)),
      hits: cross(out).length,
      rings: q.ripples.length
    }
    rows.push(row)
    assert.ok(tongue.visible && q.ripples.at(-1).age === 0)
    if (rows.length === 6) break
  }
  return { physics, x: p.x, z: p.z, rows }
}

const samples = []
for (const physics of [true, false]) {
  const k = new Kit(r, rest, lib, { physics, solid })
  k.environment = new Environment()
  for (const p of shore) samples.push(atStation(k, p, physics))
}
const rows = samples.flatMap(q => q.rows)
const range = k => [Math.min(...rows.map(q => q[k])), Math.max(...rows.map(q => q[k]))]
const results = Object.fromEntries(
  ['lip', 'eye', 'jaw', 'depth', 'miss', 'hits', 'rings'].map(k => [k, range(k)])
)
if (process.argv[2]) writeJson(process.argv[2], { results, samples })
console.log('饮水站', samples.length, '舔水', rows.length, results)
for (const { physics, x, z, rows } of samples) {
  assert.equal(rows.length, 6)
  for (const [index, r] of rows.entries()) {
    const tag = JSON.stringify({ physics, x, z, ...r })
    assert.ok(Math.abs(r.frame - [25, 31, 37, 48, 54, 61][index]) < 1e-8, tag)
    assert.ok(r.eye > 0.095 && r.jaw > 0.065 && r.lip > 0.079 && r.lip < 0.195, tag)
    assert.ok(r.depth >= -0.009 && r.depth < 0.025 && r.miss < 0.06, tag)
    assert.equal(r.hits, 0, tag)
    assert.ok(r.rings <= 3)
  }
}
assert.equal(results.rings[1], 3)
