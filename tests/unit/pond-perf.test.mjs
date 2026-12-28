import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '#three/three.module.js'
import { waters } from '#game/world/water/water.mjs'
import { water } from '#game/world/terrain/land.mjs'

const focusAt = { value: new T.Vector3(-55, 0, 10) },
  renderBudget = { value: new T.Vector4(1, 1, 1, 1) },
  scene = new T.Scene(),
  pond = waters(scene, { focusAt, renderBudget, overlook: { value: 0 } }),
  { sheet } = pond,
  g = sheet.geometry

function lens(eye, at, wide = false) {
  const camera = wide
    ? new T.OrthographicCamera(-175, 175, 125, -125, 0.05, 1000)
    : new T.PerspectiveCamera(40, 1.33, 0.05, 1000)
  camera.position.fromArray(eye)
  camera.lookAt(...at)
  camera.updateMatrixWorld()
  return camera
}

test('水面只裁去镜头外的连续网格，浪峰和浪谷均留在画面中，拾取仍用全网格', () => {
  const p = new T.Vector3(),
    box = new T.Box3(),
    frustum = new T.Frustum()
  renderBudget.value.w = 0
  const close = lens([-55, 17, 19], [-55, 0, 10]),
    wide = lens([-103, 70, 93], [0, 0, 0], true)
  for (const camera of [close, lens([54, 12, -27], [-35, 0, 20]), lens([-55, 2, 52], [-63, 1, 47]), wide]) {
    pond.update(null, camera, 1)
    sheet.onBeforeRender(null, scene, camera)
    const { start, count } = g.drawRange
    if (camera === close) assert.ok(count > 0 && count < g.index.count / 2)
    if (camera === wide) assert.equal(count, g.index.count)
    frustum.setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    )
    for (let i = 0; i < g.index.count; i += 3) {
      if (i >= start && i < start + count) continue
      box.makeEmpty()
      for (let j = i; j < i + 3; j++)
        box.expandByPoint(p.fromBufferAttribute(g.attributes.position, g.index.getX(j)))
      box.min.y = water - 1.2
      box.max.y = water + 1.2
      if (frustum.intersectsBox(box)) assert.fail('漏掉水面三角形 ' + i / 3)
    }
    sheet.onAfterRender()
    assert.deepEqual(g.drawRange, { start: 0, count: Infinity })
  }
})

test('背向溪面时省去倒影，转身后恢复并只丢弃倒影的深度', () => {
  renderBudget.value.w = 1
  const gl = {
    FRAMEBUFFER: 0x8d40,
    DEPTH_ATTACHMENT: 0x8d00,
    invalidateFramebuffer(at, attachments) {
      assert.equal(target, pond.mirror.rt)
      assert.equal(at, this.FRAMEBUFFER)
      assert.deepEqual(attachments, [this.DEPTH_ATTACHMENT])
      invalidations++
    }
  }
  let target = null,
    draws = 0,
    invalidations = 0
  const renderer = {
    domElement: { width: 1500 },
    shadowMap: { autoUpdate: true },
    autoClear: true,
    getRenderTarget: () => target,
    setRenderTarget: t => {
      target = t
    },
    getContext: () => gl,
    render(s, c) {
      assert.equal(s, scene)
      assert.equal(c, pond.mirror.cam)
      assert.equal(sheet.visible, false)
      draws++
    }
  }
  const away = lens([-55, 10, 55], [-55, 0, 65]),
    towards = lens([-55, 10, 55], [-55, 0, 10])
  for (const camera of [away, towards, away]) {
    pond.update(renderer, camera, 1)
    assert.equal(sheet.visible, true)
    assert.equal(renderer.shadowMap.autoUpdate, true)
    assert.equal(target, null)
    assert.equal(sheet.material.uniforms.reflected.value, camera === away ? 0 : 1)
    sheet.onBeforeRender(null, scene, camera)
    assert.equal(g.drawRange.count === 0, camera === away)
    sheet.onAfterRender()
  }
  assert.deepEqual([draws, invalidations, pond.calls], [1, 1, 1])
})
