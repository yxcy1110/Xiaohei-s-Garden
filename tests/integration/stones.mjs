// Directional coverage of the *input controller*. These checks complement
// the more expensive full surface/volume acceptance tests in tests/physics.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { stage } from '#tests/support/geometry.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { stones, dist, bounded } from '#game/world/terrain/terrain.mjs'
import { gameLibrary } from '#tools/build/content.mjs'
const library = gameLibrary()
const d = new Driver(library, stage())
const fine = process.argv.includes('--fine')
const sites = stones
const rows = [],
  extra = []
for (const [x, z, r] of sites)
  for (const fast of fine ? [-1, 0, 1] : [0, 1])
    for (let angle = 0; angle < 360; angle += fine ? 3 : 15) {
      const yaw = (angle * Math.PI) / 180
      d.reset({ x, z, yaw })
      const axis = { x: Math.sin(yaw), z: Math.cos(yaw), fast: fast === 1, slow: fast === -1 }
      let fall = 0,
        active = false,
        raw = 0,
        delta = 0,
        arc = null,
        last = null,
        err = 0
      let n = 0
      for (; n < (fast === 1 ? 340 : 740); n++) {
        const before = d.basis
        const st = d.step(axis)
        if (d.descent && !active) {
          arc = d.descent
          active = true
          assert.ok(arc.rate >= 1 && arc.rate <= 2)
          fall++
        }
        if (!d.descent && before - d.basis > 0.313) raw++
        if (last) delta = Math.max(delta, Math.abs(st.y - last.y))
        last = st
        assert.ok(Number.isFinite(st.x + st.y + st.z + st.t))
        if (d.descent && st.t >= 22) {
          err = dist(st.x - arc.x - arc.dx, st.z - arc.z - arc.dz)
          break
        }
        if (dist(st.x - x, st.z - z) > r + 1.15) break
      }
      const [bx, bz] = bounded(d.x, d.z)
      assert.ok(dist(d.x - bx, d.z - bz) < 1e-6)
      rows.push({
        site: '枫岸石' + (sites.findIndex(s => s[0] === x) + 1),
        angle,
        fast,
        n,
        fall,
        raw,
        delta,
        err,
        end: [d.x, d.z]
      })
    }
// A decision made at the edge may still be interrupted before liftoff.
for (const type of ['停步', '掉头', '空格', '提起', '动作']) {
  const [x, z] = stones[1],
    yaw = Math.PI
  d.reset({ x, z, yaw })
  for (let j = 0; j < 170 && !d.descent; j++) d.step({ z: -1 })
  assert.ok(d.descent)
  if (type === '空格') d.request('跳跃')
  if (type === '动作') d.request('坐下')
  if (type === '提起') d.held = true
  const before = d.z
  for (let j = 0; j < 20; j++)
    d.step(type === '掉头' ? { z: 1 } : type === '空格' || type === '提起' ? { z: -1 } : {})
  assert.equal(d.descent, null)
  if (type === '空格') assert.equal(d.id, '跳跃')
  if (type === '掉头') assert.ok(!d.air && Math.cos(d.a) > -0.99)
  if (type === '动作') assert.equal(d.id, '坐下')
  if (type === '停步') assert.equal(d.id, '站立')
  if (type !== '空格') assert.ok(Math.abs(d.z - before) < 0.01)
  const entry = { type, id: d.id, dz: d.z - before }
  if (type === '掉头') {
    let edge = entry.dz
    for (let j = 0; j < 100; j++) {
      const st = d.step({ z: 1 })
      assert.equal(st.air, 0)
      edge = Math.min(edge, d.z - before)
    }
    Object.assign(entry, { edge, z: d.z - before, cos: Math.cos(d.a) })
    assert.ok(entry.z > 0.4 && entry.cos > 0.97 && entry.edge > -0.018)
  }
  extra.push(entry)
}
const unplanned = rows.filter(q => q.raw || q.err > 0.008 || q.delta > 0.089)
const stats = {
  count: rows.length,
  assisted: rows.filter(q => q.fall > 0).length,
  unexpected: unplanned.length,
  err: Math.max(...rows.map(r => r.err)),
  delta: Math.max(...rows.map(r => r.delta))
}
console.log(stats, unplanned.slice(0, 8))
if (process.argv.includes('--json'))
  fs.writeFileSync(
    process.argv[process.argv.indexOf('--json') + 1],
    JSON.stringify({ stats, extra, rows }, null, 1)
  )
assert.equal(unplanned.length, 0)
