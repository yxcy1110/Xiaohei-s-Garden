import test from 'node:test'
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import * as T from '#three/three.module.js'
import { DT } from '#core/time.mjs'
import { airPace, airPaceGLSL, Weather, weatherUniforms, windDefault } from '#game/world/systems/weather.mjs'
import { height, water } from '#game/world/terrain/land.mjs'
import { courtY } from '#game/world/terrain/valley.mjs'
import { precipitation } from '#game/world/lighting/precipitation.mjs'
import { shelterAt, shelterGLSL, roofAt } from '#game/world/lighting/rain-shelter.mjs'
import { dripPoints } from '#game/world/lighting/rain-eaves.mjs'
import { filmY } from '#game/world/lighting/rain-pools.mjs'

test('雨丝倾角与风场实际输运一致', () => {
  assert.ok(shelterGLSL.includes(airPaceGLSL))
  for (const power of [0, 0.3, 0.86, 2.2]) {
    const air = new Weather({ ...windDefault, preset: '山雨', power })
    for (let i = 0; i < 400; i++) air.update()
    const { driftX, driftZ } = air
    air.update()
    const v = airPace(air.wind)
    assert.ok(Math.abs((air.driftX - driftX) / DT - air.windX * v) < 1e-8)
    assert.ok(Math.abs((air.driftZ - driftZ) / DT - air.windZ * v) < 1e-8)
  }
})
test('雨不进屋、不出盆，水面与石面各有落点', () => {
  const [yard, hall, pond, lawn, paper] = [
    [5, -52],
    [20, -80],
    [-30, 5],
    [-9, 93],
    [0, 150]
  ].map(p => shelterAt(...p))
  assert.ok(Math.abs(yard[0] - height(5, -52)) < 1e-9 && yard[1] === 1 && yard[2] === 1)
  assert.ok(hall[0] > courtY + 12 && hall[2] === 0)
  assert.deepEqual([pond[0], pond[2], pond[3]], [water, 0, 0])
  assert.ok(lawn[2] === 0 && lawn[3] < 0.5)
  assert.equal(paper[1], 0)
  assert.equal(roofAt(5, -52), -Infinity)
})
test('檐滴挂在瓦口外侧，落到真实地面', () => {
  const points = dripPoints()
  assert.ok(points.length > 40)
  for (const p of points) {
    assert.ok(p.y - p.floor > 10 && p.y - p.floor < 26)
    assert.ok(p.floor >= height(p.x, p.z) - 1e-9)
    // No tile above the lip, or drops would start inside the roof.
    assert.ok(roofAt(p.x, p.z) < p.y + 1.6)
  }
  assert.ok(filmY > courtY && filmY < courtY + 0.12)
})
test('粒子预算与画质控制全部雨雪，镜头转动不改变播种', () => {
  const air = new Weather({ ...windDefault, preset: '山雨' }),
    { a, sync } = weatherUniforms(T),
    camera = new T.PerspectiveCamera(),
    scene = new T.Scene(),
    u = { ...a, overlook: { value: 16 }, focusAt: { value: new T.Vector3() } }
  sync(air)
  camera.position.set(0, 20, 60)
  const update = precipitation(scene, u, { air, memo: { events: [], n: 0 } }, camera)
  const read = quality => {
    camera.updateMatrixWorld()
    return update(quality)
      .filter(m => m.visible && /雨|滴/.test(m.name))
      .map(m => [m.name, m.geometry.instanceCount])
  }
  const all = read(1)
  assert.ok(all.some(([name]) => name.startsWith('雨丝')) && all.some(([name]) => name.includes('滴')))
  camera.rotation.y = 2
  assert.deepEqual(read(1), all)
  const rain = list => list.filter(([name]) => name.startsWith('雨丝')).reduce((n, v) => n + v[1], 0)
  a.renderBudget.value.z = 0.5
  assert.ok(Math.abs(rain(read(1)) / rain(all) - 0.5) < 0.01)
  assert.ok(Math.abs(rain(read(0.5)) / rain(all) - 0.25) < 0.01)
  a.renderBudget.value.set(1, 1, 1, 0)
  // Turning off reflections cannot make the weather disappear.
  assert.deepEqual(read(1), all)
  a.renderBudget.value.set(1, 0, 1, 1)
  const plain = read(1)
  assert.equal(rain(plain), rain(all))
  assert.ok(!plain.some(([name]) => /滴|溅/.test(name)))
  a.renderBudget.value.set(1, 1, 0, 1)
  assert.equal(rain(read(1)), 0)
  // The reflection pass leaves out exactly the meshes added here.
  const skip = update(1)
  assert.equal(new Set(skip).size, skip.length)
  assert.ok(isDeepStrictEqual(new Set(skip), new Set(scene.children)), '倒影排除的降水物件与场景不符')
})
