import assert from 'node:assert/strict'
import test from 'node:test'
import { Triangle, Vector3 } from '#three/three.module.js'
import { sample } from '#animation/motion.mjs'
import { subdivide } from '#character/mesh/binding.mjs'
import { signedVolume } from '#character/mesh/measure.mjs'
import { footprint } from '#character/rig/stance.mjs'
import { K, V, cross, idx, out, r, rest } from '#tests/support/character.mjs'
import { loadClip } from '#tools/build/content.mjs'

// A tight crease can survive both the volume and triangle-crossing checks.
// Follow the same material patch through the motion and measure the angle
// between each pair of adjacent faces on the final subdivided surface.
function crease(inside) {
  const edges = new Map(),
    faces = [],
    pairs = []
  const triangle = new Triangle()
  const load = (points, i) => {
    triangle.a.fromArray(points, 3 * idx[i])
    triangle.b.fromArray(points, 3 * idx[i + 1])
    triangle.c.fromArray(points, 3 * idx[i + 2])
    return triangle
  }
  const centre = new Vector3()
  for (let i = 0; i < idx.length; i += 3) {
    if (!inside(load(rest, i).getMidpoint(centre))) continue
    const normal = new Vector3()
    faces.push([i, normal])
    for (let j = 0; j < 3; j++) {
      const a = idx[i + j],
        b = idx[i + ((j + 1) % 3)]
      const key = Math.min(a, b) * rest.length + Math.max(a, b)
      const other = edges.get(key)
      if (other) pairs.push([normal, other])
      else edges.set(key, normal)
    }
  }
  assert.ok(pairs.length > 40)
  return () => {
    for (const [i, normal] of faces) load(out, i).getNormal(normal)
    let min = 1
    for (const [a, b] of pairs) min = Math.min(min, a.dot(b))
    return (Math.acos(Math.max(-1, min)) * 180) / Math.PI
  }
}

function check(id, t, angle, limit, { turn = 0, twist = 0 } = {}) {
  const pose = sample(loadClip('game', id), t)
  pose['head.turn'] += turn
  pose['spine.twist'] += twist
  r.pose(pose)
  subdivide(K, r.cPose, out)
  const name = [id, t, turn, twist].join(' ')
  const peak = angle()
  assert.ok(peak < limit, name + ' 折角 ' + peak)
  assert.equal(cross(out).length, 0, name)
  assert.ok(Math.abs(signedVolume(out, idx) / V - 1) < 0.02, name)
}

test('压肩抬头和转头时，颈根到后枕连续过渡', () => {
  const nape = crease(({ y, z }) => y > 0.67 && y < 1.43 && z < -0.24 && z > -0.84)
  check('疾跑', 3, nape, 70)
  check('刹停', 12, nape, 70)
  check('伸腰', 24, nape, 70, { turn: 14 })
  check('扑地', 4, nape, 95)
})

test('低头压肩时叠加脊柱扭转，侧颈不被肩胛挤穿', () => {
  const collar = crease(({ x, y, z }) => Math.abs(x) > 0.31 && y > 0.61 && y < 1 && z < -0.18)
  for (const twist of [-20, -10, 20]) check('受惊', 7, collar, 140, { twist })
  for (const t of [4, 28]) check('扑地', t, collar, 100, { twist: 20 })
})

test('前爪内勾与游泳回划时，左右腋下不挤出锐折', () => {
  const elbow = crease(({ x, y, z }) => Math.abs(x) < 0.26 && y > 0.14 && y < 0.43 && z > 0.02)
  check('舔爪', 15, elbow, 70)
  check('受惊', 18, elbow, 70)
  check('探爪', 36, elbow, 70)
  check('游泳', 7, elbow, 70)
  check('游泳', 17, elbow, 70)
})

test('不预先转胸也能单独向侧后蓄力，承重时脚掌留在脚印里', () => {
  const elbow = crease(({ x, y, z }) => Math.abs(x) > 0.07 && y < 0.56 && z > -0.34 && z < 0.25)
  const standing = sample(loadClip('game', '站立'), 0)
  const pads = r.art.plant.ids.slice(0, 2).map(ids => r.art.plant.rowsFor(ids))
  for (const keys of [['FL'], ['FR'], ['FL', 'FR']]) {
    for (const load of [0, 50, 100]) {
      for (const sweep of [60, 76, 90, 100]) {
        const p = { ...standing }
        for (const key of keys) {
          p[key + '.wind'] = sweep
          p[key + '.stance'] = load
        }
        const at = [keys, load, sweep].join(' ')
        r.pose(p)
        subdivide(K, r.cPose, out)
        assert.equal(cross(out).length, 0, at)
        const angle = elbow()
        assert.ok(angle < 60, at + ' 折角 ' + angle)
        for (const [j, key] of ['FL', 'FR'].entries()) {
          if (p[key + '.stance'] !== 100) continue
          const { x, y, z } = footprint(out, pads[j])
          assert.ok(Math.hypot(x - p[key + '.groundX'], z - p[key + '.groundZ']) < 0.001, at + ' ' + key)
          assert.ok(Math.abs(y) < 0.005, at + ' ' + key + ' 离地 ' + y)
        }
      }
    }
  }
})

test('游泳收腿时两侧跗关节内侧都保持圆弧', () => {
  for (const [time, side] of [
    [8, 1],
    [18, -1]
  ]) {
    const heel = crease(
      ({ x, y, z }) => x * side > 0 && x * side < 0.25 && y > 0.155 && y < 0.32 && z < -0.785
    )
    check('游泳', time, heel, 45)
  }
})
