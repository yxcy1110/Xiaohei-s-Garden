import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from '#three/three.module.js'
import { Kit } from '#game/simulation.mjs'
import { Environment } from '#game/world/environment.mjs'
import { height, locales } from '#game/world/terrain/terrain.mjs'
import { offerSpecs } from '#game/life/offer-kinds.mjs'
import { holdOffer } from '#game/life/offers.mjs'
import { out, r, rest } from '#tests/support/character.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { gameLibrary } from '#tools/build/content.mjs'

// Drop real objects and wait for them to finish rolling. The display can lag
// six steps behind the controller. Compare the pad to the resting position
// as well as to the object after impact, on the frame the player sees.
function garden(delay, at) {
  const k = new Kit(r, rest, gameLibrary(), { physics: true, solid: stage() })
  k.environment = new Environment()
  k.reset(at)
  k.pipe.delay = delay
  const { life } = k.environment
  life.begin(48, false)
  function step(n) {
    for (let i = 0; i < n; i++) k.tick({})
  }
  step(30)
  function drop(kind, x, z) {
    const p = k.g.toWorld(new Vector3(x, 0.1, z))
    const g = life.offer(k, { kind, x: p.x, z: p.z, y: height(p.x, p.z, k.d.basis), yaw: 0 })
    assert.ok(g)
    step(16)
    return g
  }
  return { k, life, step, drop }
}

function gap(k, leg, g) {
  k.skin(out)
  const { middle, size } = offerSpecs[g.kind]
  const centre = k.g.toLocal(new Vector3(g.x, g.y + g.lift + middle, g.z))
  const point = new Vector3()
  let min = Infinity
  for (const i of k.g.soles.rows[leg].ids) min = Math.min(min, point.fromArray(out, 3 * i).distanceTo(centre))
  return min - size
}

test('连环拍的左拍、右拍和轻按依次碰到爪前的玩具，爪尖不陷进球里', () => {
  const { k, drop, step } = garden(6, { ...locales[3], yaw: (-73 * Math.PI) / 180 })
  const toys = [drop('纸团', 0.43, 0.843), drop('传球', -0.38, 0.85), drop('纸团', 0.04, 0.95)]
  step(135)
  assert.ok(toys.every(g => g.settled))
  const before = toys.map(({ kind, x, y, z, lift }) => ({ kind, x, y, z, lift }))
  const speed = []
  assert.ok(k.d.request('连环拍'))
  for (const [i, hit] of [17, 34, 49].entries()) {
    const leg = i === 1 ? 1 : 0
    const toy = toys[i]
    assert.ok(toy.settled)
    for (let n = 0; n < 120; n++) {
      step(1)
      if (k.st.id !== '连环拍') continue
      if (!toy.settled && speed.length === i) {
        assert.ok(k.st.t >= hit - 2 && k.st.t <= hit)
        assert.ok(gap(k, leg, before[i]) < 0.012, '未碰到就滚开 ' + hit)
        const body = toy.ball?.body ?? toy.body
        speed.push(Math.hypot(body.vx, body.vz))
      }
      if (k.st.t >= hit - 2) assert.ok(gap(k, leg, toy) > -0.035, '穿过玩具 ' + k.st.t)
      if (k.st.t > hit + 2) break
    }
    assert.equal(speed.length, i + 1)
    assert.ok(Math.hypot(toy.x - before[i].x, toy.z - before[i].z) > 0.12)
  }
  assert.ok(speed[1] > speed[0] && speed[0] > 2 * speed[2])
})

test('连环拍横扫时爪尖追上纸团还能继续推开，蓄力时只轻拨身旁的玩具', () => {
  const { k, drop, step } = garden(6, { x: 1.9, z: -13.55, yaw: 0 })
  const front = drop('纸团', 0.54, 0.68)
  const side = drop('纸团', -0.84, 0.14)
  step(135)
  assert.ok(front.settled && side.settled)
  assert.ok(k.d.request('连环拍'))
  let closest = Infinity
  let brushed = false
  for (let i = 0; i < 180; i++) {
    step(1)
    if (k.st.id !== '连环拍') continue
    if (k.st.t >= 15 && k.st.t <= 17) closest = Math.min(closest, gap(k, 0, front))
    if (k.st.t < 30 && side.body) {
      assert.ok(Math.hypot(side.body.vx, side.body.vz) < 1.5)
      brushed = true
    }
  }
  assert.ok(closest > -0.035 && closest < 0.07, String(closest))
  assert.ok(brushed)
})

test('连环拍擦过响豆时不隔空推，不抢手里拿着的东西，也不把食物当成球', () => {
  const { k, life, drop, step } = garden(0, { x: -2.5, z: 27, yaw: 0.4 })
  const bean = drop('响豆', 0.38, 0.868)
  const held = drop('纸团', 0.9, 0.3)
  const fish = drop('鱼干', -0.36, 0.85)
  step(130)
  assert.ok(bean.settled && held.settled && fish.settled && holdOffer(life.q, held.id))
  const pos = () => [held.x, held.z, fish.x, fish.z, bean.x, bean.z]
  const before = pos()
  assert.ok(k.d.request('连环拍'))
  let nearest = Infinity
  for (let i = 0; i < 285; i++) {
    step(1)
    if (k.st.t >= 15 && k.st.t <= 19) nearest = Math.min(nearest, gap(k, 0, bean))
  }
  assert.ok(nearest > 0 && nearest < 0.025)
  assert.ok(held.held)
  assert.deepEqual(pos(), before)
})
