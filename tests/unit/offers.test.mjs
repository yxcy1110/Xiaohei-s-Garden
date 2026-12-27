// What the player hands over, as data: which calls are accepted, who may take
// a thing away, and that a saved yard goes on exactly like the one it is from.
import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { gameLibrary } from '#tools/build/content.mjs'
import { stageDiscs } from '#game/world/terrain/units.mjs'
import { dishSolid, rockerSolid } from '#game/world/courtyard/furnishings.mjs'
import { height } from '#game/world/terrain/terrain.mjs'
import { carryBall, playToy, returnBall } from '#game/life/toys.mjs'
import { offerModels } from '#game/life/offer-models.mjs'
import { maxOffers, offerKinds, offerNames, offerSpecs } from '#game/life/offer-kinds.mjs'
import {
  addOffer,
  biteAt,
  checkOffer,
  clearOffers,
  consumeOffer,
  findOffer,
  holdOffer,
  offerRest,
  planOffer,
  pushOffer,
  roomFor,
  stepOffers,
  takeBall
} from '#game/life/offers.mjs'

const lib = gameLibrary()
function yard() {
  const d = new Driver(lib, stageDiscs([...dishSolid, ...rockerSolid]))
  d.reset(0)
  const k = { d },
    q = { seconds: 10, task: null, toy: null }
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      q.seconds += 1 / HZ
      stepOffers(q, k)
    }
  }
  // A place on the lawn, away from the kitten and from the other things.
  const at = (kind, i = 0, more = {}) => {
    const x = d.x + 2.4 + (i % 4) * 0.9,
      z = d.z - 1.2 - Math.floor(i / 4) * 0.9
    return { kind, x, y: height(x, z), z, power: 0.2, source: 'player', ...more }
  }
  const give = (kind, i, more) => {
    step(Math.ceil(offerRest * HZ) + 1)
    return addOffer(q, k, at(kind, i, more))
  }
  return { d, k, q, step, at, give }
}

test('载荷只接受名单内的物件和有限数值，返回可直接录制的干净副本', () => {
  const { at } = yard()
  const good = { ...at('鱼干'), extra: 1, from: { x: 1, y: 2, z: 3, w: 4 } }
  const clean = checkOffer(good)
  assert.deepEqual(Object.keys(clean).sort(), ['from', 'kind', 'power', 'source', 'x', 'y', 'z'])
  assert.deepEqual(checkOffer(JSON.parse(JSON.stringify(clean))), clean)
  for (const bad of [
    null,
    { ...good, kind: '石头' },
    { ...good, kind: '落果' },
    { ...good, source: 'tree' },
    { ...good, x: NaN },
    { ...good, z: 1e6 },
    { ...good, power: 1.2 },
    { ...good, power: -0.1 },
    { ...good, from: { x: 1, y: Infinity, z: 0 } },
    { ...good, yaw: 99 },
    { ...good, id: '落果-3' },
    { ...good, id: 1.5 },
    { ...good, back: true }
  ])
    assert.equal(checkOffer(bad), null, JSON.stringify(bad))
  for (const kind of offerKinds) assert.ok(offerNames[kind] && offerSpecs[kind].size > 0)
})

test('六种物件都能落稳，字段齐全，落稳前不可取用', () => {
  const { q, step, give } = yard()
  for (const [i, kind] of offerKinds.entries()) {
    const g = give(kind, i)
    assert.ok(g, kind)
    assert.equal(g.settled, false)
    for (const key of ['id', 'kind', 'x', 'y', 'z', 'age', 'r', 'lift']) assert.ok(key in g, key)
    assert.ok(g.lift > 0.6, kind + ' 从手里松开时应离地')
    for (let n = 0; n < 6 * HZ && !g.settled; n++) step()
    assert.ok(g.settled, kind + ' 没有停稳')
    assert.ok(Math.abs(g.lift) < 0.012, kind + ' ' + g.lift)
    assert.ok(Math.abs(g.y - height(g.x, g.z)) < 1e-9)
  }
  assert.equal(new Set(q.gifts.map(g => g.id)).size, q.gifts.length)
  assert.doesNotThrow(() => structuredClone(q))
})

test('预览的终点就是实际停下的位置，中途存档再继续也逐位相同', () => {
  for (const kind of offerKinds) {
    const { k, q, step, at, d } = yard()
    const from = { x: d.x + 6.5, y: d.basis + 2.4, z: d.z + 1.4 }
    const p = at(kind, 1, { from, power: 0.55 })
    const plan = planOffer(k, p, { path: [] })
    const g = addOffer(q, k, p)
    step(37)
    const copy = structuredClone(q)
    for (let n = 0; n < 10 * HZ && !g.settled; n++) step()
    assert.ok(g.settled)
    assert.deepEqual([g.x, g.z], [plan.rest.x, plan.rest.z], kind)
    while (copy.seconds < q.seconds - 1e-9) {
      copy.seconds += 1 / HZ
      stepOffers(copy, k)
    }
    assert.deepEqual(copy.gifts, q.gifts, kind)
  }
})

test('连点有间隔，数量有上限，最早的让位，正在用的不会被抽走', () => {
  const { k, q, step, at, give } = yard()
  assert.ok(addOffer(q, k, at('鱼干')))
  assert.equal(addOffer(q, k, at('鱼干', 1)), null, '同一瞬间不应放出两件')
  const first = q.gifts[0]
  assert.ok(holdOffer(q, first.id))
  for (let i = 1; i < 7; i++) assert.ok(give('鱼干', i))
  const staying = () => q.gifts.filter(g => !g.leave)
  assert.equal(staying().length, offerSpecs.鱼干.cap)
  assert.ok(staying().includes(first), '小猫正叼着的鱼干被抽走')
  for (const [i, kind] of ['纸团', '纸团', '纸团', '响豆', '响豆', '响豆', '铜钱', '铜钱', '铜钱'].entries())
    give(kind, i)
  assert.ok(staying().length <= maxOffers)
  assert.ok(staying().includes(first))
  step(2 * HZ)
  assert.ok(
    q.gifts.every(g => !g.leave),
    '让位的物件应该已经消失'
  )
  for (const g of q.gifts.filter(g => g.kind === '鱼干')) holdOffer(q, g.id)
  while (q.gifts.filter(g => g.kind === '鱼干').length < offerSpecs.鱼干.cap) holdOffer(q, give('鱼干', 2).id)
  assert.equal(roomFor(q, '鱼干'), false)
  assert.equal(give('鱼干', 3), null, '全部占用时应当拒绝')
  assert.ok(roomFor(q, '纸团'))
})

test('树上的落果留在原处，不推进、不计数、不清理，也不能当作玩家的东西拿走', () => {
  const { q, step, give } = yard()
  const fruit = {
    id: '落果-1',
    kind: '落果',
    source: 'tree',
    x: 1,
    y: 0,
    z: 2,
    age: 3,
    settled: true,
    consumed: false
  }
  const before = structuredClone(fruit)
  q.gifts = [fruit]
  for (let i = 0; i < 12; i++) give(['鱼干', '纸团', '响豆', '铜钱'][i % 4], i)
  clearOffers(q)
  step(3 * HZ)
  assert.deepEqual(q.gifts, [before])
  assert.equal(q.gifts[0], fruit)
  assert.equal(findOffer(q, '落果-1'), null)
  assert.equal(consumeOffer(q, '落果-1'), false)
})

test('分口吃完才消失，直接写入 consumed 与落果的约定一致', () => {
  const { q, step, give } = yard()
  const a = give('鱼干', 0),
    b = give('鱼干', 1),
    c = give('纸团', 2)
  step(3 * HZ)
  assert.ok(consumeOffer(q, a.id, 0.5))
  assert.deepEqual([a.left, a.consumed, a.settled], [0.5, false, true])
  assert.ok(consumeOffer(q, a.id))
  assert.equal(a.consumed, true)
  assert.equal(consumeOffer(q, a.id), false, '不能吃两次')
  assert.equal(consumeOffer(q, c.id), false, '纸团不能吃')
  b.consumed = true
  step(HZ)
  assert.deepEqual(q.gifts, [c])
})

test('鱼干从头部一口口变短，尾巴留到最后，每一阶段只建一次', () => {
  const { bitten, shelf } = offerModels(),
    whole = shelf.鱼干.geometry
  assert.equal(bitten(1), whole)
  const reach = g => {
    const { array } = g.attributes.position
    assert.ok(array.every(Number.isFinite))
    g.computeBoundingBox()
    return g.boundingBox
  }
  let last = reach(whole)
  const tail = last.min.x
  for (const left of [0.8, 0.6, 0.4, 0.2]) {
    const g = bitten(left),
      box = reach(g)
    assert.equal(bitten(left), g)
    assert.equal(box.min.x, tail)
    assert.ok(box.max.x < last.max.x - 0.12, '应当明显变短 ' + left)
    // The mouth is sent to where the fish really ends.
    const at = biteAt({ kind: '鱼干', x: 0, y: 0, z: 0, lift: 0, yaw: 0, left })
    assert.ok(Math.abs(at.x - box.max.x) < 0.02, '下口的位置应在断口上 ' + (at.x - box.max.x))
    assert.ok(box.max.z <= last.max.z + 1e-6 && box.max.y <= last.max.y + 1e-6)
    last = box
  }
  assert.equal(bitten(0), bitten(0.2))
})

test('球与原有玩法共用同一个对象，衔起和放下以后仍是同一颗', () => {
  const { d, q, step, give } = yard()
  const g = give('衔回', 1)
  step(5 * HZ)
  assert.ok(g.settled && g.ball.rest)
  const { ball } = g
  assert.equal(takeBall(q, g.id), ball)
  q.task = { id: '衔回' }
  carryBall(q, true)
  ball.x = d.x
  ball.y = d.basis + 1
  ball.z = d.z + 1
  step(20)
  assert.equal(g.settled, false)
  assert.ok(Math.abs(g.x - d.x) < 1e-9 && g.lift > 0.3, '物件应跟着嘴里的球')
  assert.equal(give('衔回', 3), null, '衔着时不应出现第二颗')
  const copy = structuredClone(q)
  assert.equal(copy.toy, copy.gifts[0].ball, '存档以后仍应是同一颗')
  const down = { x: d.x + 1, y: d.basis, z: d.z + 1 }
  carryBall(q, false, down)
  for (let i = 0; i < HZ; i++) {
    playToy(q)
    step()
  }
  q.task = null
  step()
  assert.ok(g.settled && g.ball === ball && Math.abs(g.x - down.x) < 1e-6)
  returnBall(ball, { x: down.x + 2, y: d.basis, z: down.z })
  q.toy = null
  step(3 * HZ)
  assert.ok(g.settled && Math.abs(g.x - down.x - 2) < 1e-6)
  assert.equal(q.gifts.length, 1)
})

test('衔着球被叫走时球落回地面，长时间无人理会会自行收走', () => {
  const { d, q, step, give } = yard()
  const g = give('传球', 1)
  step(4 * HZ)
  takeBall(q, g.id)
  carryBall(q, true)
  Object.assign(g.ball, { x: d.x, y: d.basis + 1, z: d.z })
  q.toy = null
  step(4 * HZ)
  assert.ok(g.settled && !g.ball.carried && Math.abs(g.lift) < 0.01)
  g.idle = offerSpecs.传球.life
  step(2 * HZ)
  assert.equal(q.gifts.length, 0)
})

test('重新抛出、轻拍和收回沿用同一编号，被占用时不可拿走', () => {
  const { k, q, step, give, at } = yard()
  const g = give('纸团', 1)
  step(3 * HZ)
  const { id } = g,
    { x } = g
  assert.ok(pushOffer(q, id, { x: 2, z: 0 }))
  step(3 * HZ)
  assert.ok(g.settled && g.x > x + 0.2)
  const again = at('纸团', 6, { id, from: { x: g.x, y: g.y + 0.05, z: g.z }, power: 0.5 })
  assert.equal(addOffer(q, k, again), g)
  assert.equal(g.settled, false)
  step(5 * HZ)
  assert.equal(q.gifts.length, 1)
  holdOffer(q, id)
  assert.equal(addOffer(q, k, again), null)
  holdOffer(q, id, false)
  assert.ok(addOffer(q, k, { ...again, back: true }))
  step(HZ)
  assert.equal(q.gifts.length, 0)
  assert.equal(addOffer(q, k, again), null, '已经收回的编号')
})
