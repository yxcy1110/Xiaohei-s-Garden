import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from '#three/three.module.js'
import { shadeCull } from '#game/world/systems/turns.mjs'

function view(x) {
  const lens = new T.OrthographicCamera(-6, 6, 6, -6, 0.1, 100)
  lens.position.set(x, 0, 30)
  lens.updateMatrixWorld()
  return lens
}
function garden() {
  const scene = new T.Scene(),
    sun = new T.DirectionalLight()
  sun.position.set(0, 40, 40)
  scene.add(sun, sun.target)
  function caster(x, depth = 1) {
    const mesh = new T.Mesh(new T.BoxGeometry(1, 1, depth))
    mesh.position.x = x
    mesh.castShadow = true
    scene.add(mesh)
    return mesh
  }
  return { scene, sun, caster }
}

test('电脑每帧保留主镜头、倒影和角色的投影，绘制出错也还原', () => {
  const { scene, sun, caster } = garden()
  Object.assign(sun.shadow.camera, { left: -40, right: 40 })
  sun.shadow.camera.updateProjectionMatrix()
  const main = view(0),
    mirror = view(22),
    tree = caster(0),
    bank = caster(22),
    hidden = caster(-22),
    actor = caster(-24),
    cull = shadeCull(scene, sun, [actor])
  const flags = () => [tree, bank, hidden, actor].map(m => m.castShadow)
  const all = flags()
  cull.paint([main], () => assert.deepEqual(flags(), [true, false, false, true]))
  assert.deepEqual(flags(), all)
  cull.paint([main, mirror], () => assert.deepEqual(flags(), [true, true, false, true]))
  assert.deepEqual(flags(), all)
  assert.throws(
    () =>
      cull.paint([main], () => {
        throw Error('中断')
      }),
    /中断/
  )
  assert.deepEqual(flags(), all)
})

test('电脑按当帧光照与物体矩阵剔除越出阴影图的长条物体，留出边缘余量', () => {
  const { scene, sun, caster } = garden(),
    lens = view(11),
    long = caster(11, 36),
    cull = shadeCull(scene, sun)
  cull.paint([lens], () => {
    assert.ok(sun.shadow.getFrustum().intersectsObject(long))
    assert.equal(long.castShadow, false)
  })
  long.position.x = 7
  cull.paint([lens], () => assert.equal(long.castShadow, true))
  long.position.x = 11
  sun.target.position.x = sun.position.x = 11
  cull.paint([lens], () => assert.equal(long.castShadow, true))
})
