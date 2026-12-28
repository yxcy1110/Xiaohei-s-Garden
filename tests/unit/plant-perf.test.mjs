import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '#three/three.module.js'
import { K } from '#game/world/terrain/units.mjs'
import { atlas } from '#game/world/landscape/soil.mjs'
import { layers, outer, patches, sorted, tileSide } from '#game/world/plants/sward-rings.mjs'
import { sward } from '#game/world/plants/sward.mjs'

const texture = atlas(),
  u = { terra: { value: texture }, renderBudget: { value: new T.Vector4(1, 1, 1, 1) } },
  make = () => sward(new T.Group(), u)

// Check each omitted cell, independent of row length and of the GPU's hash.
// Even a root on the far edge of this cell cannot sample plantable ground.
function barren(x, z, pitch) {
  const { width, data } = texture.image
  const texel = i => Math.floor((0.5 + (i * pitch) / 272) * width - 0.5)
  for (let j = Math.max(0, texel(z)); j <= Math.min(width - 1, texel(z + 1) + 1); j++)
    for (let i = Math.max(0, texel(x)); i <= Math.min(width - 1, texel(x + 1) + 1); i++)
      if (T.DataUtils.fromHalfFloat(data[4 * (j * width + i) + 2]) >= 0.012) return false
  return true
}

test('桌面草地只跳过整格都不长草的位置，保留原有种子和绘制顺序', () => {
  const lawn = make(),
    p = new T.Vector3(),
    cam = new T.PerspectiveCamera(43, 1.5, 0.1, 900)
  // Look down on the whole island but exercise the fine layers as well.
  cam.position.set(0, 580, 0.1)
  cam.lookAt(p)
  cam.updateMatrixWorld()
  lawn.update(p, cam, 1, 11 * K)
  const m = cam.matrixWorldInverse.elements,
    tiles = sorted(patches(texture))(-m[2], -m[10]),
    view = new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
    frustum = new T.Frustum().setFromProjectionMatrix(view)
  lawn.levels.forEach((mesh, level) => {
    const { n } = layers[level],
      { rowStart } = mesh.geometry.attributes,
      { centre, reach, patchRing } = mesh.material.uniforms,
      run = rowStart.meshPerAttribute,
      limit = outer(reach.value.toArray()) + tileSide * Math.SQRT1_2
    assert.equal(patchRing.value.x, run)
    assert.equal(patchRing.value.y, tileSide / n)
    let kept = 0,
      total = 0
    for (const t of tiles) {
      if (
        (t.x - centre.value.x) ** 2 + (t.z - centre.value.y) ** 2 > limit ** 2 ||
        !frustum.intersectsBox(t.box)
      )
        continue
      for (let z = t.j * n; z < (t.j + 1) * n; z++)
        for (let x = t.i * n; x < (t.i + 1) * n; x++) {
          total++
          const row = Math.floor(kept / run)
          if (
            kept < mesh.geometry.instanceCount &&
            rowStart.getX(row) + (kept % run) === x &&
            rowStart.getY(row) === z
          )
            kept++
          else assert.ok(barren(x, z, tileSide / n), '可见草叶被剔除')
        }
    }
    assert.equal(kept, mesh.geometry.instanceCount)
    assert.ok(kept > 0 && kept < total * 0.9)
  })
})

test('桌面草行静止时不重传，移出画面和换向后按顺序重建', () => {
  const lawn = make(),
    p = new T.Vector3(-8.89, 0, 93.56),
    cam = new T.PerspectiveCamera(41, 1.6, 0.1, 800)
  function draw(angle) {
    cam.position.set(p.x + 30 * Math.sin(angle), 12, p.z + 30 * Math.cos(angle))
    cam.lookAt(p)
    cam.updateMatrixWorld()
    lawn.update(p, cam)
    return lawn.levels.map(({ geometry: g }) => {
      const a = g.attributes.rowStart
      return a.array.slice(0, (2 * g.instanceCount) / a.meshPerAttribute)
    })
  }
  const first = draw(0)
  const versions = () => lawn.levels.map(m => m.geometry.attributes.rowStart.version)
  const before = versions()
  draw(0)
  assert.deepEqual(versions(), before)
  assert.notDeepEqual(draw(2.2), first)
  cam.lookAt(cam.position.clone().add(new T.Vector3(0, 1, 0)))
  cam.updateMatrixWorld()
  lawn.update(p, cam)
  assert.equal(lawn.stats.blades, 0)
  assert.deepEqual(draw(0), first)
})
