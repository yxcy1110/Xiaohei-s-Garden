import assert from 'node:assert/strict'
import test from 'node:test'
import { BufferGeometry, BufferAttribute } from '#three/three.module.js'
import { updateGeometry } from '#character/mesh/normals.mjs'
import { WorldCat } from '#character/physics/world-cat.mjs'
import { gripSpot } from '#character/interaction/takes.mjs'
import { r, rest, idx, K } from '#tests/support/character.mjs'

// Independent dense reference, in original asset row order. Accumulate
// signed R·B contributions by node before evaluating the denominator.
function floorReference(sim, full) {
  const rows = []
  for (let i = 0; i < rest.length / 3; i++) {
    if ((!full && rest[3 * i + 1] >= 0.54) || sim.detached?.render[i]) continue
    let h = 0
    const lo = K.renderOffsets[i],
      hi = K.renderOffsets[i + 1]
    for (let j = lo; j < hi; j++) h += K.renderWeights[j] * r.cPose[K.renderColumns[j] * 3 + 1]
    if (h >= (sim.active ? 0.145 : 0.065)) continue
    const terms = new Map()
    for (let j = lo; j < hi; j++) {
      const c = K.renderColumns[j]
      K.bindIds[c].forEach((id, l) =>
        terms.set(id, (terms.get(id) ?? 0) + K.renderWeights[j] * K.bindW[c][l])
      )
    }
    rows.push({ h, terms: [...terms] })
  }
  assert.ok(rows.length > 0 && rows.some(row => row.terms.some(([, w]) => w < 0)))
  rows.sort((a, b) => a.h - b.h)
  return x => {
    for (const { h, terms } of rows) {
      let d = h,
        den = 0
      for (const [j, w] of terms) {
        const i = 3 * j + 1
        d += w * (x[i] - sim.goal[i])
        den += sim.mass[j] * w * w
      }
      if (d >= -1e-9) continue
      const change = -d / (den + 1e-12)
      for (const [j, w] of terms) x[3 * j + 1] += sim.mass[j] * w * change
    }
  }
}
test('站立和抓取时有符号地面投影与逐行求解逐步一致', () => {
  const sim = new WorldCat(r, rest)
  for (const held of [false, true, false, true]) {
    sim.active = held
    sim.ground.prepare(r.cPose, held)
    const project = floorReference(sim, held)
    let contacts = 0
    for (const extent of [0, 0.001, 0.007, 0.03, 0.1, 0.2]) {
      const actual = sim.goal.slice()
      for (let j = 1; j < actual.length; j += 3) actual[j] += Math.sin(j * 0.1234 + extent) * extent
      const wanted = actual.slice()
      for (let n = 0; n < 4; n++) {
        project(wanted)
        if (n === 0 && actual.some((v, i) => v !== wanted[i])) contacts++
        sim.ground.solve(actual, sim.goal, sim.mass)
        assert.deepEqual(actual, wanted)
      }
    }
    assert.ok(contacts >= 3)
  }
})
test('首次提放不新增求解器字段，抓取和松手仍逐步解算', () => {
  const sim = new WorldCat(r, rest)
  sim.toggle(true)
  sim.mix = 1
  sim.tick(true)
  const fields = Object.keys(sim)
  const bodyFields = Object.keys(sim.body)
  const grip = sim.at(gripSpot)
  assert.equal(sim.source, grip.source)
  assert.ok(sim.active && sim.body.carry)
  const start = sim.body.step
  for (let i = 1; i <= 8; i++) {
    sim.pull(0.01 * i, 0.06 * i, 0)
    sim.tick(true)
  }
  assert.ok(sim.body.h > 0 && sim.body.applied)
  sim.release()
  sim.tick(true)
  assert.ok(!sim.active && !sim.body.carry && !sim.failed)
  assert.equal(sim.body.step - start, 9)
  assert.deepEqual(Object.keys(sim), fields)
  assert.deepEqual(Object.keys(sim.body), bodyFields)
})
test('活动网格复用包围盒后拾取边界与 Three.js 完全一致', () => {
  const pos = rest.slice()
  const g = new BufferGeometry()
  g.setIndex(new BufferAttribute(idx, 1))
  g.setAttribute('position', new BufferAttribute(pos, 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length), 3))
  for (const shift of [0, 1.3, -0.6]) {
    for (let j = 0; j < pos.length; j += 3) pos[j] = rest[j] + shift * (rest[j + 1] - 0.8)
    updateGeometry(g)
    const box = g.boundingBox.clone(),
      sphere = g.boundingSphere.clone()
    g.computeBoundingBox()
    g.computeBoundingSphere()
    assert.deepEqual(box, g.boundingBox)
    assert.deepEqual(sphere, g.boundingSphere)
  }
})
