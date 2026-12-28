import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from '#three/three.module.js'
import { sample } from '#animation/motion.mjs'
import { projectCells } from '#character/mesh/barrier.mjs'
import { six } from '#character/mesh/binding.mjs'
import { loadClip } from '#tools/build/content.mjs'
import { r } from '#tests/support/character.mjs'

// Each separate call starts with an exhaustive sweep. Compare with a
// single invocation on the same input, including the correction count.
function compare(x, t, v0, passes, art, mask, ceiling) {
  const dense = x.slice(),
    result = x.slice()
  let count = 0
  for (let i = 0; i < passes; i++) {
    const n = projectCells(dense, t, v0, 0.39, 1, art, mask, ceiling)
    if (!n) break
    count += n
  }
  assert.equal(projectCells(result, t, v0, 0.39, passes, art, mask, ceiling), count)
  assert.ok(Buffer.from(dense.buffer).equals(Buffer.from(result.buffer)))
  return count
}

test('单元投影保持逐轮顺序和精度，重复调用不沿用旧标记', () => {
  const { x0, tets, vol0 } = r,
    { nodes, proxy, vol } = r.unit.detached
  const points = x0.slice()
  for (const displacement of [0, 0.01, 0.18, 0.004, 0]) {
    for (let i = 0; i < x0.length; i++) points[i] = x0[i] + displacement * Math.sin(i * 0.732)
    const count = compare(points, tets, vol0, 10, false)
    if (!displacement) assert.equal(count, 0)
    if (displacement === 0.18) {
      let flipped = 0
      for (let j = 0; j < tets.length; j += 4)
        if (six(points, tets[j], tets[j + 1], tets[j + 2], tets[j + 3]) < 0) flipped++
      assert.ok(flipped > vol0.length / 5)
    }
    compare(points, tets, vol0, 24, true)
    compare(points, proxy, vol, 112, true, nodes, Infinity)
  }
  // Only the second cell initially fails. Its correction invalidates the
  // first one for sweep two. The first cell then affects a previously
  // untouched third cell, which must be checked later in that same sweep.
  const chain = Float64Array.from(
    [
      [0, 1, 0],
      [1, 1, 0],
      [0, 2, 0],
      [0, 1, 0.4],
      [0, 1, -0.02],
      [1, 1, 0.4],
      [0, 2, 0.4],
      [0, 1, 0.8]
    ].flat()
  )
  const cells = Uint16Array.of(0, 3, 6, 9, 0, 6, 3, 12, 9, 15, 18, 21)
  const volumes = Float64Array.of(1, 1, 1)
  assert.equal(compare(chain, cells, volumes, 1, true), 1)
  assert.equal(compare(chain, cells, volumes, 2, true), 4)
})

test('姿态缓冲逐点写回与独立变换完全一致，包含最低点', () => {
  for (const name of ['疾跑', '喝水', '游泳']) {
    const clip = loadClip('game', name)
    r.pose(sample(clip, clip.end * 0.37))
    for (const [items, source] of [
      [r.controlInfo, r.cPose],
      [r.nodeInfo, r.xPose]
    ]) {
      const expected = source.slice(),
        result = source.slice()
      let low = 1000
      for (let i = 0, k = 0; i < items.length; i++, k += 3) {
        const point = r.art.point(items[i], source[k], source[k + 1], source[k + 2])
        point.toArray(expected, k)
        if (point.y < low) low = point.y
      }
      assert.equal(r.art.warp(items, result), low)
      assert.ok(Buffer.from(result.buffer).equals(Buffer.from(expected.buffer)))
    }
  }
})

// Rebuild each virtual point independently, as a control in rest space.
function mapPoint(art, v, rest) {
  const q = rest ? rest.clone() : v.clone().applyMatrix4(art.inverse)
  q.leg = (q.z > -0.313 ? 0 : 2) + (q.x < 0 ? 1 : 0)
  q.j = [q.z < -1 ? 6 : 0, 0, 0, 0]
  q.w = [1, 0, 0, 0]
  const p = art.point(art.prepare(q), v.x, v.y, v.z)
  return new Vector3(
    p.x * art.gain + art.drift,
    art.floor(p.y - art.low) * art.gain + art.height,
    p.z * art.gain + art.distance
  ).addScaledVector(art.plant.move[q.leg], q.plant)
}

test('各动作间复用映射点与独立重建一致，脚掌和尾柄互不影响', () => {
  const points = [
    new Vector3(0.21, 0.08, 0.15),
    new Vector3(-0.06, 0.41, -1.1),
    new Vector3(-0.33, 2.1, -0.2)
  ]
  for (const name of ['站立', '疾跑', '喝水', '游泳', '站立']) {
    const clip = loadClip('game', name)
    r.pose(sample(clip, clip.end * 0.37))
    for (const point of points)
      for (const rest of [...points, null]) {
        const saved = rest?.clone()
        assert.deepEqual(r.art.map(point.clone(), rest), mapPoint(r.art, point, rest))
        if (rest) assert.deepEqual(rest, saved)
      }
  }
})

test('足垫批量变换和分组落足与逐点解算逐位一致', () => {
  for (const name of ['站立', '行走', '疾跑', '游泳', '喝水', '坐姿']) {
    const clip = loadClip('game', name)
    r.pose(sample(clip, clip.end * 0.37))
    const { art, states } = r
    for (const [i, l] of states.entries())
      assert.deepEqual(art.pads[i], art.map(l.center.clone(), l.sole), name)
    const { plant } = art
    for (const [info, groups, source] of [
      [r.controlInfo, plant.cage, r.cPose],
      [r.nodeInfo, plant.nodes, r.xPose]
    ]) {
      const expected = source.slice(),
        result = source.slice()
      for (let i = 0; i < info.length; i++) {
        const { plant: w, leg } = info[i],
          j = 3 * i
        if (!w) continue
        const d = plant.move[leg]
        expected[j] += w * d.x
        expected[j + 1] = Math.max(0, expected[j + 1] + w * d.y)
        expected[j + 2] += w * d.z
      }
      plant.shift(result, groups)
      assert.ok(Buffer.from(result.buffer).equals(Buffer.from(expected.buffer)), name)
    }
  }
})
