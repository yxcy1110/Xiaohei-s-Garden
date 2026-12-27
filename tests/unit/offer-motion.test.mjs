// Flight and landing on the real garden: slopes, quays, water, both floors at
// the bridge and every wall. Then the way back, from a pixel to the ground.
import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Raycaster, Vector2, Vector3 } from '#three/three.module.js'
import { Trail } from '#game/movement/path.mjs'
import { nearby } from '#game/movement/obstacles.mjs'
import { bridgeX, bridgeZ, dist, height, movable, water } from '#game/world/terrain/terrain.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { offerKinds, offerSpecs } from '#game/life/offer-kinds.mjs'
import { bedAt, fitSpot, floorAt, inVault, isLow, rail, vaultAt, wetAt } from '#game/life/offer-ground.mjs'
import { forecast, launch, newBody, stepBody } from '#game/life/offer-motion.mjs'
import { planOffer } from '#game/life/offers.mjs'
import { pickGround, pickNear, screenOf } from '#game/controls/offers-pick.mjs'
import { stage } from '#tests/support/geometry.mjs'

const solid = stage(),
  trail = new Trail(solid)
const roll = (kind, from, to, power = 0.5, each = null) => {
  const body = launch(kind, from, to, power, solid),
    start = structuredClone(body)
  for (let i = 0; i < 1400 && !body.still; i++) {
    stepBody(body, offerSpecs[kind], solid)
    each?.(body)
  }
  return { body, start }
}
const grid = []
for (let x = -30; x <= 30; x += 1.5)
  for (let z = -30; z <= 32; z += 1.5) if (movable(x, z)) grid.push({ x, y: height(x, z), z })

test('院内大多数位置照指点落下，其余让到旁边的空地，不进墙也不悬空', () => {
  let same = 0,
    shifted = 0
  const refused = []
  for (const p of grid)
    for (const kind of ['鱼干', '传球']) {
      const s = fitSpot({ solid, trail }, kind, p)
      if (!s) {
        refused.push(p)
        continue
      }
      if (s.moved) shifted++
      else same++
      assert.ok(movable(s.x, s.z))
      assert.ok(Math.abs(s.y - floorAt(s.x, s.z, s.low)) < 1e-9)
      for (const [x, z, r] of nearby(solid, s.x, s.z))
        assert.ok(dist(s.x - x, s.z - z) > r + offerSpecs[kind].size, kind + ' 落进了障碍')
    }
  const all = grid.length * 2
  console.log('可直接落下', same, '让位', shifted, '不受理', refused.length, '共', all)
  assert.ok(same / all > 0.6, same + '/' + all)
  assert.ok(refused.length / all < 0.05, refused.length + '/' + all)
})

test('从各个方向抛向院内各处，都在限时内停在可到达一侧，飞行不穿墙', () => {
  const kit = { d: { solid, trail, x: -2.4, z: 60, basis: 0, a: 0 } }
  let count = 0,
    dropped = 0,
    worst = 0
  for (const [i, p] of grid.entries()) {
    if (i % 3) continue
    const kind = offerKinds[i % offerKinds.length],
      a = i * 2.4
    // Some of these hands are inside a house or a rock. Nothing may leave it.
    const from = { x: p.x + 5 * Math.sin(a), z: p.z + 5 * Math.cos(a) }
    from.y = Math.max(p.y + 1.6, bedAt(from.x, from.z) + 1)
    const plan = planOffer(kit, { kind, ...p, from, power: 0.6 })
    if (!plan) continue
    const body = plan.start
    if (!plan.toss) dropped++
    for (let n = 0; n < 1400 && !body.still; n++) {
      stepBody(body, offerSpecs[kind], solid)
      if (body.roof) continue
      for (const [x, z, r] of nearby(solid, body.x, body.z))
        if (body.y < height(x, z) + 0.2) worst = Math.max(worst, r - dist(body.x - x, body.z - z))
    }
    assert.ok(body.still, kind + JSON.stringify(p))
    assert.ok(Number.isFinite(body.x + body.y + body.z) && movable(body.x, body.z))
    const floats = body.wet && offerSpecs[kind].floats
    const rest = floats ? water - 0.55 * offerSpecs[kind].size : bedAt(body.x, body.z, body.low)
    assert.ok(Math.abs(body.y - rest) < 0.03, kind + ' 停稳后离地 ' + (body.y - rest))
    count++
  }
  console.log('抛掷', count, '其中从墙内出手改为原地放下', dropped, '最大陷入', worst.toFixed(3))
  assert.ok(count > 200 && worst < 0.12, '陷入 ' + worst)
})

test('预测与逐步运行逐位一致，出手越用力越快越平', () => {
  const from = { x: -2, y: 2.6, z: 24 },
    to = { x: 3.4, y: height(3.4, 28), z: 28 }
  const seen = []
  for (const power of [0.1, 0.5, 1]) {
    const path = []
    const { body, start } = roll('传球', from, to, power)
    const { rest, land } = forecast(start, offerSpecs.传球, solid, { path })
    assert.deepEqual([rest.x, rest.y, rest.z], [body.x, body.y, body.z])
    assert.ok(dist(land.x - to.x, land.z - to.z) < 0.25, '首次触地偏离预览圈')
    seen.push({ at: land.at, top: Math.max(...path.map(p => p.y)) })
  }
  assert.ok(seen[0].at > seen[1].at && seen[1].at > seen[2].at)
  assert.ok(seen[0].top > seen[2].top)
})

test('水里：鱼干和球漂着，铜钱沉到水底', () => {
  const p = grid.find(p => wetAt(p.x, p.z) && bedAt(p.x, p.z) < water - 0.5 && !inVault(p.x, p.z))
  assert.ok(p)
  for (const [kind, y] of [
    ['鱼干', water - 0.55 * 0.09],
    ['传球', water - 0.55 * 0.209],
    ['铜钱', bedAt(p.x, p.z)]
  ]) {
    const b = newBody({ x: p.x, y: water + 0.8, z: p.z })
    let splash = 0
    for (let i = 0; i < 1400 && !b.still; i++) if (stepBody(b, offerSpecs[kind], solid)?.on === '水') splash++
    assert.ok(b.still && b.wet && splash >= 1, kind)
    assert.ok(Math.abs(b.y - y) < 0.03, kind + ' ' + b.y)
  }
})

test('桥上的留在桥上，桥洞里的留在桥洞里，栏杆挡得住低处的球', () => {
  const deck = { x: bridgeX, y: height(bridgeX, bridgeZ), z: bridgeZ }
  const up = fitSpot({ solid, trail }, '传球', deck)
  assert.ok(up && !up.low && Math.abs(up.y - deck.y) < 0.3)
  const low = { x: bridgeX, y: water, z: bridgeZ }
  assert.ok(isLow(low.x, low.z, low.y))
  const under = fitSpot({ solid, trail }, '鱼干', low)
  assert.ok(under?.low && under.y < vaultAt(under.z) - 0.7)
  const b = newBody({ x: under.x, y: under.y + 0.5, z: under.z })
  for (let i = 0; i < 1400 && !b.still; i++) stepBody(b, offerSpecs.鱼干, solid)
  assert.ok(b.low && b.y < deck.y - 1, '桥洞里的东西跳到了桥面')
  // Straight at the parapet from the middle of the deck, below its coping.
  for (const side of [1, -1]) {
    const ball = newBody({ ...deck, y: deck.y + 0.3 }, [side * 7, 0.5, 0])
    for (let i = 0; i < 1400 && !ball.still; i++) {
      stepBody(ball, offerSpecs.传球, solid)
      if (Math.abs(ball.z - bridgeZ) < 9)
        assert.ok(Math.abs(ball.x - bridgeX) < rail.inner + 0.01, '球穿过了栏杆')
    }
  }
})

// Only what picking reads from the world: a lens, the frame of the bridge
// opening and where the kitten is drawn.
function lens(eye, at, cat, open = 0) {
  const camera = new PerspectiveCamera(41, 1.6, 0.1, 1750)
  camera.position.copy(eye)
  camera.lookAt(at)
  camera.updateMatrixWorld()
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert()
  const rect = { left: 0, top: 0, width: 1280, height: 800 }
  const w = {
    camera,
    cat: { display: { centre: cat } },
    land: { bridgeMesh: { deck: { material: {} } } },
    renderer: { domElement: { getBoundingClientRect: () => rect } }
  }
  const subject = new Vector3(cat.x, cat.y, cat.z).multiplyScalar(K).applyMatrix4(camera.matrixWorldInverse)
  const m = camera.projectionMatrix.elements,
    wide = 1 / (subject.z * m[11] + m[15])
  const uniforms = {
    cutParams: { value: { x: wide, y: open } },
    cutAt: { value: { x: subject.x, y: subject.y, z: subject.z, w: 1.9 * K } }
  }
  w.renderer.properties = { get: () => ({ uniforms }) }
  w.rayAt = (x, y) => {
    const ray = new Raycaster()
    ray.setFromCamera(new Vector2((x / rect.width) * 2 - 1, 1 - (y / rect.height) * 2), camera)
    return ray
  }
  return w
}
test('同一个像素：平时选桥面，桥让开以后选桥下，桥上的小猫仍选桥面', () => {
  const cat = { x: bridgeX, y: water + 0.9, z: bridgeZ }
  const eye = new Vector3((bridgeX + 6) * K, 14 * K, (bridgeZ + 8) * K)
  const aim = new Vector3(cat.x * K, cat.y * K, cat.z * K)
  const pixel = w => screenOf(w, cat.x, cat.y - 0.8, cat.z)
  const deckCat = { x: bridgeX, y: height(bridgeX, bridgeZ) + 1, z: bridgeZ }
  const shut = lens(eye, aim, { x: bridgeX - 20, y: 1, z: bridgeZ + 12 })
  const s = pixel(shut)
  assert.equal(pickGround(shut, s.x, s.y).on, '桥上')
  const opened = lens(eye, aim, cat, 1),
    under = pickGround(opened, s.x, s.y)
  assert.notEqual(under.on, '桥上')
  assert.ok(under.y < 0.5 && under.through)
  const above = lens(eye, new Vector3(deckCat.x * K, deckCat.y * K, deckCat.z * K), deckCat, 0)
  const top = screenOf(above, deckCat.x + 1, deckCat.y - 1, deckCat.z)
  const hit = pickGround(above, top.x, top.y)
  assert.equal(hit.on, '桥上')
  assert.ok(Math.abs(hit.x - deckCat.x - 1) < 0.35 && Math.abs(hit.y - deckCat.y + 1) < 0.2)
})
test('像素换算可逆，点在天上时滑向小猫身边', () => {
  const cat = { x: -2, y: height(-2, 26) + 1, z: 26 }
  const eye = new Vector3(-2 * K, 6 * K, 36 * K)
  const w = lens(eye, new Vector3(cat.x * K, cat.y * K, cat.z * K), cat)
  for (const [x, z] of [
    [-2, 28],
    [0.5, 27],
    [-5, 25]
  ]) {
    const s = screenOf(w, x, height(x, z), z),
      p = pickGround(w, s.x, s.y)
    assert.ok(dist(p.x - x, p.z - z) < 0.06, JSON.stringify({ x, z, p }))
  }
  assert.equal(pickGround(w, 640, 2), null, '这个像素应当是天空')
  const near = pickNear(w, 640, 2)
  assert.ok(near && Number.isFinite(near.y))
})
