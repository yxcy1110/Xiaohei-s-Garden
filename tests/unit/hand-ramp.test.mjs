import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from '#three/three.module.js'
import { foreground } from '#game/world/camera/foreground.mjs'
import { painted as garden } from '#game/world/garden/kitchen-kit.mjs'
import { painted as tree, ramp } from '#game/world/trees/willow-kit.mjs'

const stops = ['#000000', '#173a14', '#43702d', '#ffae56', '#f8ec7c', '#ffffff']

// The original path through Vector3 and Three's array uniform uploader.
function original(list) {
  const data = new Float32Array(3 * list.length)
  list.forEach((c, i) => {
    const q = new T.Color(c)
    new T.Vector3(q.r / 1.18, q.g / 1.089, q.b / 0.946).toArray(data, 3 * i)
  })
  return data
}

test('菜园六色一行，整张色表与逐向量上传逐位相同', () => {
  for (const n of [5, 7, 8]) {
    const rows = Array.from({ length: n }, (_, i) => stops.map((_, j) => stops[(i + j) % 6]))
    const { mat, depth } = garden({}, rows, '', '')
    assert.deepEqual(mat.uniforms.hue.value, original(rows.flat()))
    assert.equal(depth.uniforms.hue, mat.uniforms.hue)
    mat.dispose()
    depth.dispose()
  }
})

test('四季共用树木色表，前景让位和材质副本保留色阶与动态季节', () => {
  const keys = ['hue', 'fall', 'bud', 'dry']
  const tables = keys.map((_, i) => stops.slice(i).concat(stops.slice(0, i)))
  const colours = Object.fromEntries(keys.map((key, i) => [key, ramp(tables[i])]))
  const u = {}
  const { mat, depth } = tree(u, [1, 2, 3, 4], colours, '', '')
  const mesh = new T.Mesh(new T.BoxGeometry(), mat)
  new T.Group().add(mesh)
  const front = foreground()
  front.add([mesh])
  const copy = mat.clone()
  for (const [i, key] of keys.entries()) {
    const expected = original(tables[i])
    assert.deepEqual(copy.uniforms[key].value, expected)
    assert.deepEqual(depth.uniforms[key].value, expected)
    u.leafAge.value.set(1, i === 1 ? 1 : 0, i === 2 ? 1 : 0, i === 3 ? 1 : 0)
    for (const veil of front.veils) {
      assert.equal(veil.material.uniforms[key], colours[key])
      assert.equal(veil.material.uniforms.leafAge, u.leafAge)
    }
  }
  copy.dispose()
  for (const veil of front.veils) veil.material.dispose()
  front.list[0].sketch.material.dispose()
  assert.deepEqual(mat.uniforms.hue.value, original(stops))
  mat.dispose()
  depth.dispose()
  mesh.geometry.dispose()
})
