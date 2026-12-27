import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4, Scene, Vector3 } from '#three/three.module.js'
import { Environment } from '#game/world/environment.mjs'
import { landUniforms } from '#game/world/lighting/landscape-shader.mjs'
import { K, stagePoint } from '#game/world/terrain/units.mjs'
import { locales } from '#game/world/terrain/terrain.mjs'
import { Trail } from '#game/movement/path.mjs'
import { yardPaving } from '#game/world/bridge/paving.mjs'
import { slabTop, slabPlay, mortarY, underBridge } from '#game/world/bridge/terrace.mjs'
import { courtyard } from '#game/world/courtyard/courtyard.mjs'
import { dish, dishSolid, dishStand, helping } from '#game/world/courtyard/kitten-dish.mjs'
import { rocker, rockPose, rockAfter } from '#game/world/courtyard/rocker.mjs'
import { hangGLSL } from '#game/world/courtyard/cloth-wind.mjs'
import { rise } from '#game/world/garden/kitchen-soil.mjs'
import { metric } from '#game/world/garden/kitchen-kit.mjs'
import { stage } from '#tests/support/geometry.mjs'

const scene = new Scene(),
  { u } = landUniforms(new Environment()),
  house = courtyard(scene, u),
  paving = yardPaving(scene, u)
const vertices = mesh => {
  const p = mesh.geometry.attributes.position
  return Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i))
}
const named = name => house.meshes.find(m => m.name === name)

test('食碗放在石板上，四周都能站，十二个区域都有路走到碗边', () => {
  const trail = new Trail(stage())
  for (let a = 0; a < 24; a++) {
    const p = stagePoint(dishStand(undefined, (a * Math.PI) / 12))
    assert.ok(trail.room(p.x, p.z, 0), '朝向 ' + a * 15 + '° 站不下')
  }
  const goal = stagePoint(dishStand())
  for (const from of locales) {
    const end = trail.find(from.x, from.z, goal.x, goal.z).at(-1)
    assert.ok(end && Math.hypot(end.x - goal.x, end.z - goal.z) < 0.08, from.name)
  }
  // 碗底落在石板顶面的起伏范围内，不悬空也不陷下去。
  const low = Math.min(...vertices(named('小院 · 食碗')).map(v => v.y))
  assert.ok(Math.abs(low - slabTop) <= slabPlay, '碗底 ' + low)
  // collision.mjs 给猫留 0.734 母模单位，碗的碰撞盘不能把它挡在推荐站位之外。
  assert.ok(dishSolid[0][2] + 0.734 * K < Math.hypot(dishStand().x - dish.x, dishStand().z - dish.z))
})
test('吃掉的饭始终在碗里，吃完不留网格', () => {
  const food = vertices(named('小院 · 猫饭')),
    m = new Matrix4()
  for (const share of [1, 0.6, 0.2]) {
    helping(share, m)
    for (const v of food) {
      const p = v.clone().applyMatrix4(m)
      assert.ok(Math.hypot(p.x - dish.x, p.z - dish.z) < dish.radius, '饭漏出碗沿')
      assert.ok(p.y > dish.y, '饭穿过碗底')
    }
  }
  house.dish.fill(0)
  assert.equal(named('小院 · 猫饭').visible, false)
  house.dish.fill(1)
  assert.equal(named('小院 · 猫饭').visible, true)
})
test('摇椅在限幅内贴地滚动，不下陷、不离地、不打滑', () => {
  const chair = vertices(named('小院 · 摇椅')),
    m = new Matrix4(),
    facing = new Vector3(Math.sin(rocker.yaw), 0, Math.cos(rocker.yaw)),
    at = new Vector3(rocker.x, rocker.y, rocker.z)
  for (const angle of [-0.2, -0.1, 0, 0.1, 0.2]) {
    rockPose(angle, m)
    let low = Infinity,
      foot = null
    for (const v of chair) {
      const p = v.clone().applyMatrix4(m)
      if (p.y < low) {
        low = p.y
        foot = p
      }
    }
    assert.ok(Math.abs(low - rocker.y) < 0.02, angle + ' 最低点离地 ' + (low - rocker.y))
    // 无滑滚动时，接触点前移的距离等于滚过的弧长。
    const moved = foot.sub(at).dot(facing)
    assert.ok(Math.abs(moved - rocker.radius * angle) < 0.45, angle + ' 接触点 ' + moved)
  }
  assert.deepEqual(rockPose(9).elements, rockPose(rocker.limit).elements)
  assert.equal(rockAfter(0.1, -1), 0)
  assert.ok(Math.abs(rockAfter(0.1, 12)) < 0.001)
})
test('滴水点落在真实瓦当的下尖上，茶桌上方的水滴在桌面', () => {
  const roof = house.meshes.slice(0, 3).flatMap(vertices),
    counts = {}
  for (const p of house.eaves) {
    counts[p.eave] = (counts[p.eave] || 0) + 1
    assert.ok(p.land < p.y - 3 && Math.abs(Math.hypot(p.nx, p.nz) - 1) < 1e-9)
    assert.ok(Math.min(...roof.map(v => v.distanceTo(p))) < 0.01, p.eave + p.order + ' 不在瓦尖上')
  }
  assert.deepEqual(Object.keys(counts).sort(), ['厢房东檐', '厢房西檐', '正屋前檐', '正屋后檐'].sort())
  assert.ok(house.eaves.some(p => p.land > house.ground + 4))
})
test('晒坪、桥身、坡地和菜地走道各有自己的高度，不再叠在同一平面', () => {
  const { position, normal } = paving.pick[0].geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    // 只看院坝平面附近朝上的面。井圈、岸墙和 x=-50 以西的埠头另有高度。
    if (x < -50 || Math.abs(y - slabTop) > 0.04 || normal.getY(i) < 0.9) continue
    assert.ok(!underBridge(x, z), '桥身里有石板 ' + [x, z])
    assert.ok(Math.abs(y - slabTop) <= slabPlay || y <= mortarY + 1e-3, '石板高 ' + y)
  }
  assert.ok(slabTop - slabPlay > 1.65 && slabTop + slabPlay < 1.65 + 0.142)
  // 菜地是超椭圆，最外一圈有意埋进坡地。
  for (let x = -75; x < -31; x += 0.4)
    for (let z = -69; z < -30; z += 0.4)
      if (metric(x, z) < 0.96) assert.ok(rise(x, z) >= 0.03 - 1e-9, [x, z, rise(x, z)].join())
})
test('晾衣只读共享风场，不用时钟乘以变化的风速', () => {
  assert.match(hangGLSL, /windStrength\(/)
  assert.match(hangGLSL, /groundWind\.w/)
  assert.doesNotMatch(hangGLSL, /airDrift|uNow/)
  house.update(3, { wind: 0.6, windX: 1, windZ: 0, rocker: 0.1 })
  const tilted = named('小院 · 摇椅').matrix.clone()
  house.update(3, { wind: 0.6, windX: 1, windZ: 0, rocker: 0.1 })
  assert.deepEqual(named('小院 · 摇椅').matrix.elements, tilted.elements)
})

test('山雨收衣、雪天护晒匾，转晴后等晾干再复位，途中往返无漂移', () => {
  const e = new Environment()
  const cloth = named('小院 · 晾衣')
  const rack = named('小院 · 晒匾')
  const pos = m => m.geometry.attributes.position
  const sample = m => pos(m).array.slice()
  const open = [sample(cloth), sample(rack)]
  const set = v => house.update(e.air.elapsed, v)
  const travel = (m, before) => {
    const now = pos(m).array
    let peak = 0
    for (let i = 0; i < now.length; i += 3) {
      peak = Math.max(
        peak,
        Math.hypot(now[i] - before[i], now[i + 1] - before[i + 1], now[i + 2] - before[i + 2])
      )
    }
    return peak
  }
  e.air.change({ preset: '山雨' })
  for (let i = 0; i < 300; i++) e.air.update()
  set(e.air)
  assert.ok(travel(cloth, open[0]) > 6 && travel(rack, open[1]) > 5)
  const shut = [sample(cloth), sample(rack)]
  const version = pos(cloth).version
  set(e.air)
  assert.equal(pos(cloth).version, version)
  e.air.change({ preset: '晴夏' })
  for (let i = 0; i < 300; i++) e.air.update()
  set(e.air)
  assert.deepEqual(sample(cloth), shut[0])
  assert.deepEqual(sample(rack), shut[1])
  for (let i = 0; i < 4800; i++) e.air.update()
  set(e.air)
  assert.deepEqual(sample(cloth), open[0])
  assert.deepEqual(sample(rack), open[1])
  for (let n = 1; n < 48; n++) set({ rain: (Math.sin(n) + 1) / 3 })
  set({ snow: 0.88 })
  assert.deepEqual(sample(cloth), shut[0])
  assert.deepEqual(sample(rack), shut[1])
  set({})
  assert.deepEqual(sample(cloth), open[0])
  assert.deepEqual(sample(rack), open[1])
})
