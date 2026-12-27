import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '#three/three.module.js'
import { graphics, profileName, profiles, validatedGraphics } from '#game/world/lighting/quality.mjs'

test('画质设置只采纳受支持的有效值，缺项回退，保留自定义值', () => {
  const v = validatedGraphics({
    quality: 99.8,
    distance: 5555,
    lighting: NaN,
    particles: -1,
    shade: 0,
    season: '秋'
  })
  assert.deepEqual(v, { ...profiles.精细, distance: 135, particles: 25 })
  assert.equal(profileName(v), '自定义')
  assert.equal(profileName(validatedGraphics(null)), '精细')
  for (const p of Object.keys(profiles)) assert.equal(profileName(validatedGraphics(profiles[p])), p)
})
function world() {
  return {
    quality: 1,
    params: { u: { renderBudget: { value: new T.Vector4(1, 1, 1, 1) } } },
    resize(q) {
      this.ratio = q
    },
    renderer: { shadowMap: { enabled: true, autoUpdate: true }, capabilities: { maxTextureSize: 2048 } },
    scene: new T.Scene(),
    sun: new T.DirectionalLight()
  }
}
test('画质切换更改实际光影、缓冲、特效和阴影图，并释放旧的贴图', () => {
  let disposed = 0
  const w = world()
  w.sun.shadow.map = {
    dispose() {
      disposed++
    }
  }
  const api = graphics(w, false)
  api.apply(profiles.轻量)
  assert.equal(w.ratio, 0.75)
  assert.equal(disposed, 1)
  assert.equal(w.sun.shadow.mapSize.x, 1024)
  assert.deepEqual(w.params.u.renderBudget.value.toArray(), [0.65, 0.45, 0.4, 0])
  const pass = w.renderer.shadowMap
  pass.needsUpdate = true
  api.apply({ shade: false })
  assert.ok(pass.enabled && !pass.autoUpdate && !pass.needsUpdate)
  api.apply(profiles.特写)
  assert.equal(w.ratio, 1.2)
  assert.equal(w.sun.shadow.mapSize.y, 2048)
  assert.deepEqual(api.values, profiles.特写)
  assert.ok(pass.enabled && pass.autoUpdate)
})

test('开关阴影不改材质或投影，只还原原有接收者，移出的投放物不再受管', () => {
  const w = world(),
    api = graphics(w, false),
    group = new T.Group(),
    cat = new T.Mesh(),
    light = new T.Mesh(cat.geometry, cat.material),
    gift = new T.Mesh()
  cat.castShadow = cat.receiveShadow = gift.receiveShadow = true
  cat.visible = false
  w.scene.add(cat, light)
  const version = cat.material.version
  for (let i = 0; i < 20; i++) {
    api.apply({ shade: false })
    assert.ok(!cat.receiveShadow && !light.receiveShadow && cat.castShadow)
    w.scene.add(group)
    group.add(gift)
    assert.ok(!gift.receiveShadow)
    group.removeFromParent()
    assert.ok(gift.receiveShadow)
    // Detached groups must no longer mute new children.
    group.add(gift)
    assert.ok(gift.receiveShadow)
    w.scene.add(group)
    assert.ok(!gift.receiveShadow)
    api.apply({ shade: true })
    assert.ok(cat.receiveShadow && !light.receiveShadow && cat.castShadow && gift.receiveShadow)
    assert.equal(cat.material.version, version)
    group.removeFromParent()
    w.scene.add(gift)
    assert.ok(gift.receiveShadow)
    gift.removeFromParent()
  }
})
