import test from 'node:test'
import assert from 'node:assert/strict'
import { DT } from '#core/time.mjs'
import { Group } from '#three/three.module.js'
import { gameLibrary } from '#tools/build/content.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { height } from '#game/world/terrain/terrain.mjs'
import { offerShow } from '#game/life/offer-show.mjs'
import { addOffer, holdOffer, pushOffer, stepOffers } from '#game/life/offers.mjs'

const lib = gameLibrary(),
  actors = new Group(),
  show = offerShow(actors, {}),
  copy = q => JSON.parse(JSON.stringify(q)),
  tap = { x: 0.47, y: 0.61, z: 1.82 }

function shown(q) {
  show.draw(q)
  const mesh = actors.getObjectByName('投放 · ' + q.gifts[0].kind)
  assert.ok(mesh.visible)
  return mesh.quaternion.toArray()
}
function step(q, k, n = 1) {
  for (let i = 0; i < n; i++) {
    q.seconds += DT
    stepOffers(q, k)
  }
}
function toss(kind) {
  const d = new Driver(lib, []),
    k = { d },
    q = { seconds: 5, task: null, toy: null, gifts: [] }
  d.reset(0)
  const x = d.x + 4,
    z = d.z + 0.7,
    from = { x: d.x + 1, y: d.basis + 1.4, z },
    payload = { kind, x, y: height(x, z), z, from, power: 0.35 }
  assert.ok(addOffer(q, k, payload))
  return { q, k, payload }
}

for (const kind of ['响豆', '纸团']) {
  test(kind + ' 飞行中读档再拨动，反复 JSON 存取到停稳，画面朝向和完整状态逐步一致', () => {
    const { q, k } = toss(kind)
    step(q, k, 30)
    let fork = copy(q)
    for (const state of [q, fork]) step(state, k, 22)
    const pose = shown(q)
    assert.deepEqual(shown(fork), pose)
    for (const state of [q, fork]) {
      assert.ok(pushOffer(state, state.gifts[0].id, tap))
      assert.deepEqual(shown(state), pose)
    }
    for (let i = 0; i < 720 && !q.gifts[0].settled; i++) {
      if (i % 7 === 0) fork = copy(fork)
      step(q, k)
      step(fork, k)
      assert.deepEqual(shown(fork), shown(q))
      assert.deepEqual(fork, q)
    }
    assert.ok(fork.gifts[0].settled)
    assert.notDeepEqual(shown(fork), pose)
  })

  test(kind + ' 读入旧档后立即拿起、重投、拨动或被身体碰到，都从正在滚动的姿态继续', () => {
    const { q, k, payload } = toss(kind)
    step(q, k, 30)
    const old = shown(q)
    step(q, k, 120)
    const g = q.gifts[0],
      pose = shown(q)
    assert.ok(g.body.grounded && g.body.vx > 0)
    assert.notDeepEqual(pose, old)
    for (const action of ['重投', '拨动', '拿起', '碰到']) {
      const fork = copy(q),
        gift = fork.gifts[0]
      // Older snapshots may have kept the orientation of the last save.
      gift.q = old.slice()
      assert.deepEqual(shown(fork), pose)
      if (action === '重投') assert.equal(addOffer(fork, k, { ...payload, id: g.id }), gift)
      if (action === '拨动') assert.ok(pushOffer(fork, g.id, tap))
      if (action === '拿起') assert.ok(holdOffer(fork, g.id))
      if (action === '碰到') {
        const passing = { ...k, st: { x: g.x - 0.4, y: g.y, z: g.z, yaw: 0, speed: 2 } }
        const reference = structuredClone(q)
        step(reference, passing)
        step(fork, passing)
        assert.equal(gift.body.age, 0)
        assert.deepEqual(shown(fork), shown(reference))
        assert.deepEqual(fork, reference)
      } else assert.deepEqual(shown(fork), pose, action)
      assert.equal(gift.q, gift.body.q, action)
    }
  })
}
