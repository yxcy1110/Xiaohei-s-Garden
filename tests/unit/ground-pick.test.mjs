import test from 'node:test'
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import * as T from '#three/three.module.js'
import { pickRanges } from '#game/world/landscape/ground-pick.mjs'

function pool() {
  const g = new T.PlaneGeometry(32, 32, 32, 32).rotateX(-Math.PI / 2)
  const pos = g.attributes.position
  for (let i = 0; i < pos.count; i++) pos.setY(i, 0)
  return new T.Mesh(g, new T.MeshBasicMaterial({ side: T.DoubleSide }))
}
const down = (x, z) => new T.Raycaster(new T.Vector3(x, 5, z), new T.Vector3(0, -1, 0))
// 交点的 object 会连到网格和场景，失败时只报告交点数量。
function checkHits(actual, expected) {
  assert.ok(
    isDeepStrictEqual(actual, expected),
    `射线交点不符，实际 ${actual.length}，预期 ${expected.length}`
  )
}
function compare(list, ranges, ray) {
  const expected = ray.intersectObjects(list, false)
  const found = ray.intersectObjects(ranges, false)
  checkHits(found, expected)
  for (const [i, hit] of found.entries())
    assert.ok(Object.is(hit.object, expected[i].object), `交点 ${i} 未保留原网格`)
  return found
}

test('平水面共边、同距重叠和画外射线，保留交点、面编号及原顺序', () => {
  const a = pool(),
    b = pool(),
    list = [a, b],
    ranges = pickRanges(list)
  assert.ok(!Object.is(ranges[0], a), '平水面没有使用分组检测器')
  const hits = compare(list, ranges, down(0, 0))
  assert.ok(hits.length >= 4)
  assert.ok(Object.is(hits[0].object, a), '首个交点应来自第一个网格')
  assert.ok(Object.is(hits.at(-1).object, b), '末个交点应来自第二个网格')
  checkHits(compare(list, ranges, down(20, 25)), [])
  for (const side of [T.FrontSide, T.BackSide, T.DoubleSide]) {
    a.material.side = b.material.side = side
    compare(list, ranges, down(0.25, 0.75))
    compare(list, ranges, new T.Raycaster(new T.Vector3(0, -2, 0), new T.Vector3(0, 1, 0)))
  }
  b.layers.set(2)
  const ray = down(-16, 16)
  compare(list, ranges, ray)
  ray.layers.set(2)
  ray.far = 4
  checkHits(compare(list, ranges, ray), [])
  assert.deepEqual(a.geometry.drawRange, { start: 0, count: Infinity })
})

test('只给相交的面组做精确测试，连续十次不重建地面', t => {
  const list = [pool()],
    ranges = pickRanges(list),
    ray = down(1.2, 0.7),
    checked = t.mock.method(T.Ray.prototype, 'intersectTriangle')
  const full = ray.intersectObjects(list, false)
  const count = checked.mock.callCount()
  assert.ok(full.length && count)
  for (let i = 0; i < 10; i++) checkHits(ray.intersectObjects(ranges, false), full)
  assert.ok(checked.mock.callCount() - count < (count * 10) / 3)
})

test('同一检测器跟随世界变换、材质和局部绘制范围，网格替换后不读旧索引', () => {
  const mesh = pool(),
    list = [mesh],
    ranges = pickRanges(list),
    g = mesh.geometry
  mesh.scale.set(-2.1, 0.62, 0.47)
  mesh.rotation.set(0.48, 0.71, -0.58)
  mesh.position.set(-3.66, 2.51, 6.4)
  mesh.updateMatrixWorld()
  const origin = new T.Vector3(0.7, 3, 2.4).applyMatrix4(mesh.matrixWorld)
  const ray = new T.Raycaster(origin, new T.Vector3(0, -1, 0).transformDirection(mesh.matrixWorld))
  const hits = compare(list, ranges, ray)
  assert.ok(hits.length)
  const start = hits[0].faceIndex * 3
  g.setDrawRange(start, 3)
  assert.equal(compare(list, ranges, ray).length, 1)
  g.setDrawRange(0, 3)
  checkHits(compare(list, ranges, ray), [])
  g.setDrawRange(0, Infinity)
  g.addGroup(start, 3, 1)
  mesh.material = [mesh.material, mesh.material]
  assert.equal(compare(list, ranges, ray)[0].face.materialIndex, 1)
  mesh.material = mesh.material[0]
  mesh.geometry = new T.SphereGeometry(1)
  compare(list, ranges, ray)
})

test('缓冲内容更新或同版本属性替换后，远移的面仍能拾取', () => {
  for (const edit of ['顶点更新', '顶点替换', '索引更新', '索引替换']) {
    const mesh = pool(),
      list = [mesh],
      ranges = pickRanges(list),
      g = mesh.geometry
    compare(list, ranges, down(0.25, 0.15))
    if (edit.startsWith('顶点')) {
      if (edit === '顶点替换') g.setAttribute('position', g.attributes.position.clone())
      const p = g.attributes.position
      for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + 60)
      if (edit === '顶点更新') p.needsUpdate = true
      g.computeBoundingSphere()
      assert.ok(compare(list, ranges, down(60.25, 0.15)).length)
    } else {
      if (edit === '索引替换') g.setIndex(g.index.clone())
      g.index.array.reverse()
      if (edit === '索引更新') g.index.needsUpdate = true
      assert.ok(compare(list, ranges, down(5.37, -9.1)).length)
    }
  }
})

test('半精度、归一化索引和无索引几何保留原来检测', () => {
  const half = pool(),
    normal = pool(),
    plain = pool()
  const pos = half.geometry.attributes.position
  const p = new T.Float16BufferAttribute(new Uint16Array(pos.array.length), 3)
  for (let i = 0; i < pos.count; i++) p.setXYZ(i, pos.getX(i), pos.getY(i), pos.getZ(i))
  half.geometry.setAttribute('position', p)
  normal.geometry.index.normalized = true
  plain.geometry = plain.geometry.toNonIndexed()
  const list = [half, normal, plain]
  const ranges = pickRanges(list)
  for (const [i, item] of list.entries()) assert.ok(Object.is(ranges[i], item), `第 ${i} 个网格应保留原检测`)
  assert.ok(compare([half], [ranges[0]], down(1.2, 0.7)).length)
})
