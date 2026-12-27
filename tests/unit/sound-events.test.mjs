// The real simulation, without a page: which contacts are named, how often,
// and that listening leaves no trace in the game.
import test from 'node:test'
import assert from 'node:assert/strict'
import { Kit } from '#game/simulation.mjs'
import { Environment } from '#game/world/environment.mjs'
import { Witness, groundAt } from '#game/audio/witness.mjs'
import { addOffer, stepOffers } from '#game/life/offers.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { height } from '#game/world/terrain/terrain.mjs'
import { r, rest } from '#tests/support/character.mjs'
import { count, garden, lib, paws } from '#tests/support/sound-garden.mjs'

function offer(k, kind, x = k.d.x + 2.4, z = k.d.z - 1.2, id) {
  const gift = addOffer(k.environment.life.q, k, { kind, x, y: height(x, z), z, id })
  assert.ok(gift, kind)
  return gift
}
// Advance the prop alone to its next real impact, before the next drawn frame.
function strike(k, gift, on) {
  const before = gift.knock.n
  for (let i = 0; gift.knock.n === before && i < 120; i++) stepOffers(k.environment.life.q, k)
  assert.equal(gift.knock.n, before + 1)
  assert.equal(gift.knock.on, on)
}

test('地面材质按真实地形判断', () => {
  const dry = { snowPack: 0 },
    at = (x, z, y = 40) => groundAt(x / K, y / K, z / K, dry)
  assert.equal(at(-8.89, 93.56), '草')
  assert.equal(at(7.2, 4), '石', '桥面')
  assert.equal(at(4.5, -52.6), '石', '院内')
  assert.equal(at(-53.4, -49.65), '土', '菜畦')
  assert.equal(at(-44, 8.3), '水', '池中')
  assert.equal(groundAt(-8.89 / K, 1, 93.56 / K, { snowPack: 0.9 }), '雪')
})
test('站着不响，走路才响，同一步重画不会重播', () => {
  const g = garden()
  g.run(60)
  assert.deepEqual(paws(g.take()), [])
  g.run(90, { x: 0, z: 1 })
  const steps = paws(g.heard).length
  assert.ok(steps > 8 && steps < 40, '落脚 ' + steps)
  assert.ok(
    paws(g.heard).every(id => id === '步草'),
    [...new Set(g.heard)].join(' ')
  )
  const before = g.heard.length
  for (let i = 0; i < 50; i++) g.w.look(g.say)
  assert.equal(g.heard.length, before)
})
test('一次起跳只有一次着地声', () => {
  const g = garden(true)
  g.run(30)
  g.take()
  g.k.d.request('跳跃')
  g.run(100)
  assert.equal(count(g.heard, '落草'), 1, g.heard.join(' '))
})
test('复位、读档和跳时间都不补播', () => {
  const g = garden(),
    { k } = g
  g.run(40, { x: 0, z: 1 })
  const saved = k.environment.save()
  g.run(40, { x: 0, z: 1 })
  g.take()
  k.environment.restore(saved)
  assert.equal(g.w.look(g.say), false)
  assert.deepEqual(g.take(), [])
  for (let i = 0; i < 200; i++) k.tick({ x: 0, z: 1 })
  assert.equal(g.w.look(g.say), false, '一次推进太多')
  assert.deepEqual(g.take(), [])
  k.reset(3)
  assert.equal(g.w.look(g.say), false)
  assert.deepEqual(g.take(), [])
  g.run(6)
  assert.deepEqual(paws(g.take()), [])
})
test('监听不改变仿真结果', () => {
  const play = listen => {
    const k = new Kit(r, rest, lib, { physics: false })
    k.environment = new Environment()
    k.reset()
    k.environment.life.command('自主', k)
    const w = new Witness(k, () => 0.4)
    for (let i = 0; i < 700; i++) {
      k.tick({})
      if (listen && i % 2) {
        w.look(() => {})
        w.comfort(1 / 60)
      }
    }
    return JSON.stringify([k.environment.save(), k.st.id, k.st.t, k.d.x, k.d.z, k.d.a])
  }
  assert.equal(play(true), play(false))
})
test('捡到的东西碰到才响，咬空和拍空都安静', () => {
  const g = garden(),
    { life } = g.k.environment
  g.run(4)
  const fish = offer(g.k, '鱼干')
  const see = task => {
    life.q.task = task
    g.w.play(g.k.environment, g.say)
    return g.take()
  }
  g.w.skip()
  g.run(8)
  g.take()
  const paper = offer(g.k, '纸团', g.k.d.x + 3.3)
  const bite = {
    id: '进食',
    stage: '动作',
    clip: '进食',
    gift: fish.id,
    marker: 0,
    contact: 0,
    spot: { target: fish }
  }
  assert.deepEqual(see(bite), [])
  bite.contact = bite.marker = 1
  assert.deepEqual(see(bite), ['咀嚼'])
  bite.contact = bite.marker = 2
  fish.consumed = true
  assert.deepEqual(see(bite), ['咀嚼'], '最后一口只嚼一次')
  const swat = {
    id: '探物',
    stage: '动作',
    clip: '拨球',
    gift: paper.id,
    marker: 0,
    contact: 0,
    spot: { target: paper }
  }
  see(swat)
  swat.marker = 1
  assert.deepEqual(see(swat), [], '拍空')
  swat.contact = 1
  assert.deepEqual(see(swat), ['轻拍', '纸团'])
  assert.deepEqual(see(swat), [])
})
test('缺少投放和季节记录时安静，不影响真实小院推进', () => {
  const g = garden(),
    env = g.k.environment
  // Only the listener sees an old snapshot. Never replace the live simulators.
  const view = {
    ...env,
    canopy: { ...env.canopy, seasons: undefined },
    life: { q: { ...env.life.q, gifts: undefined } }
  }
  const w = new Witness({ ...g.k, environment: view })
  assert.equal(w.look(g.say), false)
  g.run(4)
  assert.equal(w.look(g.say), true)
  assert.equal(env.canopy.seasons.orchard.n, 4)
  assert.deepEqual(g.take(), [])
})
test('投放、落果、冰裂和踏叶按接触计数，接上之前的声音不补播', () => {
  const g = garden(),
    { canopy, life } = g.k.environment,
    { orchard, ice, fall } = canopy.seasons
  g.run(4)
  assert.deepEqual(g.take(), [])
  const fruit = life.q.gifts.find(gift => gift.source === 'tree')
  assert.ok(fruit?.settled)
  const old = { id: fruit.id, tick: orchard.n, x: fruit.x, y: fruit.y, z: fruit.z, speed: 3, on: '瓦' }
  orchard.sounds.push(old)
  fall.gusts = 5
  const bean = offer(g.k, '响豆')
  g.w.skip()
  g.run(8)
  assert.deepEqual(g.take(), [], '接上之前的旧事件')
  orchard.sounds.push({ ...old, tick: orchard.n + 1, on: '石' })
  ice.cracks.push({ id: ice.serial++, tick: ice.n + 1, x: 1, z: 1, amount: 0.5 })
  fall.gusts += 4
  strike(g.k, bean, '地')
  g.run(3)
  const list = g.take()
  for (const id of ['果石', '冰裂', '踏叶', '响豆'])
    assert.equal(count(list, id), 1, id + '：' + list.join(' '))
  assert.equal(count(list, '果瓦'), 0)
  assert.equal(offer(g.k, '响豆', -44 / K, 8.3 / K, bean.id), bean)
  strike(g.k, bean, '水')
  // A 120 Hz draw can see the last bite before the 60 Hz orchard removes it.
  fruit.consumed = true
  g.k.tick({})
  g.w.look(g.say)
  g.run(2)
  assert.ok(!life.q.gifts.includes(fruit))
  const more = g.take()
  assert.equal(count(more, '果水'), 1)
  assert.equal(count(more, '咀嚼'), 1)
  assert.equal(count(more, '响豆'), 0)
})
test('同一颗实果从瓦面滚下，跨帧也能逐次听见，重画、换队列和读档都不重响', () => {
  const g = garden(),
    { k, w } = g,
    env = k.environment,
    { orchard } = env.canopy.seasons
  env.air.change({ preset: '金秋', season: '秋' }, true)
  g.run(3)
  const fruit = orchard.drop(orchard.pick(), env.air)
  const power = []
  const say = (...event) => {
    if (event[0].startsWith('果')) power.push(event[4])
    g.say(...event)
  }
  // Slow draws can cover two bounces, even when they belong to the same fruit.
  for (let frame = 0; frame < 24 && !fruit.settled; frame++) {
    for (let step = 0; step < 28; step++) k.tick({})
    assert.equal(w.look(say), true)
    assert.equal(w.look(say), true)
  }
  assert.ok(fruit.settled)
  assert.ok(orchard.sounds.every(e => e.id === fruit.id))
  const impacts = orchard.sounds.map(e => '果' + e.on)
  assert.deepEqual(impacts, ['果瓦', '果瓦', '果石', '果石', '果石', '果石'])
  assert.deepEqual(
    g.take().filter(id => id.startsWith('果')),
    impacts
  )
  assert.ok(power.at(-1) < power.at(-2) && power.at(-1) < 0.5, '末次轻碰要比前一次轻')
  orchard.sounds = structuredClone(orchard.sounds)
  g.run(2)
  const saved = env.save()
  env.restore(saved)
  assert.equal(w.look(g.say), false)
  g.run(2)
  assert.deepEqual(
    g.take().filter(id => id.startsWith('果')),
    []
  )
})
test('同一步的不同落果都能听见，静音开启和跳帧后不补播', () => {
  const g = garden(),
    { orchard } = g.k.environment.canopy.seasons
  g.run(2)
  const hit = id => orchard.sounds.push({ id, tick: orchard.n + 1, x: 1, y: 0, z: 1, speed: 3, on: '石' })
  hit('落果-9')
  hit('落果-10')
  g.run(2)
  assert.deepEqual(g.take(), ['果石', '果石'])
  g.w.skip()
  hit('落果-10')
  g.run(2)
  assert.deepEqual(g.take(), [])
  hit('落果-9')
  for (let i = 0; i < 32; i++) g.k.tick({})
  assert.equal(g.w.look(g.say), false)
  g.run(2)
  assert.deepEqual(g.take(), [])
  hit('落果-9')
  g.run(2)
  assert.deepEqual(g.take(), ['果石'])
})
test('小猫站在浅水岸，换季后第一声真实冰裂不被上一季的编号挡住', () => {
  const g = garden(),
    { air, canopy } = g.k.environment,
    { ice } = canopy.seasons,
    x = -70 / K,
    z = 30.5 / K
  g.k.reset({ x, y: height(x, z), z, yaw: 0 })
  g.run(4)
  g.take()
  for (const season of ['冬', '夏', '冬']) {
    air.change({ preset: '晴夏', season }, true)
    g.run(4)
    assert.deepEqual(
      ice.cracks.map(e => [e.id, e.tick]),
      season === '冬' ? [[0, 1]] : []
    )
    ice.cracks = structuredClone(ice.cracks)
    g.run(1)
    assert.equal(count(g.take(), '冰裂'), season === '冬' ? 1 : 0)
  }
})
