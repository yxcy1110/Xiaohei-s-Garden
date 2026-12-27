// 落果放满 260 秒会自己退场。小猫已经低头去咬时，这一颗等到咬下为止，其余一概照旧。
// 选果、走近、低头和咬合都由正式的 Life、控制器与果园完成，这里只拨动果子的年龄。
import test from 'node:test'
import assert from 'node:assert/strict'
import { yard } from '#tests/support/yard.mjs'
import { garden, prove } from '#tests/support/replay-garden.mjs'
import { faceSpot, mealSpot } from '#game/life/targets.mjs'
import { Orchard } from '#game/world/seasons/orchard.mjs'
import { Seasons } from '#game/world/seasons/seasons.mjs'
import { Weather } from '#game/world/systems/weather.mjs'

const RATE = 60,
  keepsFor = 260,
  shrinks = 1.6 * RATE,
  autumn = { preset: '金秋', season: '秋' }
// 再过 n 个果园步，年龄恰好越过界限。
const expire = (f, n) => (f.age = keepsFor - (n - 0.5) / RATE)
const biting = q => q.task?.stage === '动作' && q.task.clip === '进食'
const near = (d, g) =>
  [3.4, 4.2, 5]
    .flatMap(r => [0, 1, 2, 3, 4, 5].map(i => faceSpot(d, g, r, i)))
    .find(p => p && d.trail.line(p, faceSpot(d, g, 1.4, p.yaw), 0.05, true))
const fruitOf = w => w.life.q.gifts.filter(g => g.source === 'tree')

// 自己发现、自己走过去，停在刚要低头的那一步。
function lowered() {
  const w = yard({ auto: false, sky: autumn.preset, air: { season: autumn.season }, orchard: true })
  const { orchard } = w.environment.canopy.seasons,
    { q } = w.life
  w.d.reset(near(w.d, fruitOf(w)[0]))
  q.needs.hunger = 0.6
  orchard.due = 1e6
  w.life.command('自主', w.k)
  assert.ok(
    w.step(20, {}, () => biting(q)),
    w.log.join()
  )
  const g = q.gifts.find(g => g.id === q.task.gift),
    f = orchard.fruit.find(f => f.id === g.id),
    other = orchard.fruit.find(f => f.id !== g.id)
  // 走一个果园步，说出这一步之后的样子。
  const tick = (keys = {}) => {
    const { n } = orchard
    w.step(20, keys, () => orchard.n > n)
    return { listed: q.gifts.includes(g), kept: orchard.fruit.includes(f), size: 1 - f.gone }
  }
  return { ...w, w, orchard, q, g, f, other, tick }
}
// 退场从 n 步后开始，一路缩小，1.6 秒后离开。
function leaves({ orchard }, tick, f, label) {
  let n = 0,
    size = 1 - f.gone
  while (orchard.fruit.includes(f)) {
    assert.ok(n++ <= shrinks + 1, label + ' 一直没有退场')
    tick()
    assert.ok(1 - f.gone < size, label + ' 没有继续缩小')
    size = 1 - f.gone
  }
  assert.ok(Math.abs(n - shrinks) <= 1, label + ' 用了 ' + n + ' 步')
}

test('低头以后才到期：果子完整地等到咬下，只吃一次，饭碗不动', () => {
  // 咬合在低头后约 119 个果园步。前后都取，紧贴两端的逐步取。
  for (const n of [1, 2, 3, 30, 62, 90, 116, 117, 118, 119, 120, 121]) {
    const l = lowered(),
      { q, f, g } = l,
      bowl = structuredClone(q.bowl),
      { hunger } = q.needs
    expire(f, n)
    let ticks = 0
    while (!l.w.acts(g.id).includes('吃完')) {
      const now = l.tick()
      assert.ok(ticks++ < 200, n + ' 没有咬到 ' + q.message)
      if (l.w.acts(g.id).includes('吃完')) break
      assert.deepEqual(now, { listed: true, kept: true, size: 1 }, n + ' 步到期，第 ' + ticks + ' 步')
    }
    assert.ok(q.task.frame > 47.9 && q.task.frame < 49, '咬下的帧 ' + q.task.frame)
    l.tick()
    assert.ok(!q.gifts.includes(g) && !l.orchard.fruit.includes(f), n + ' 吃完还留着')
    assert.ok(q.needs.hunger < hunger - 0.05)
    // 动作收尾，任务结束，不会卡住，也不会再咬一次。
    assert.ok(
      l.step(8, {}, () => !q.task),
      l.log.join()
    )
    assert.deepEqual(l.acts(g.id), ['察觉', '吃完'])
    assert.equal(q.message, '果子又甜又脆')
    assert.deepEqual(q.bowl, bowl)
    assert.equal(l.orchard.empty.filter(e => e[0] === f.seat).length, 1)
  }
})

test('没有低头时照常到期：没人理的准时退场，走近途中不见了就作罢', () => {
  const l = lowered()
  // 旁边那颗和正要咬的同时到期，只有一颗等着。
  expire(l.other, 5)
  expire(l.f, 5)
  for (let i = 0; i < 4; i++) l.tick()
  assert.ok(!l.other.gone && fruitOf(l).length === 2)
  l.tick()
  assert.ok(l.other.gone > 0 && !l.f.gone)
  assert.deepEqual(fruitOf(l), [l.g])
  for (let i = 0; i < shrinks; i++) l.tick()
  assert.ok(!l.orchard.fruit.includes(l.other))

  const w = yard({ auto: false, sky: autumn.preset, air: { season: autumn.season }, orchard: true }),
    { q } = w.life,
    { orchard } = w.environment.canopy.seasons
  w.d.reset(near(w.d, fruitOf(w)[0]))
  q.needs.hunger = 0.6
  w.life.command('自主', w.k)
  assert.ok(w.step(20, {}, () => q.task?.stage === '靠近' && q.task.gift))
  const { gift } = q.task,
    f = orchard.fruit.find(f => f.id === gift)
  expire(f, 1)
  w.step(2 / RATE)
  assert.ok(f.gone > 0 && !q.gifts.some(g => g.id === gift))
  assert.ok(w.step(8, {}, () => !q.task))
  assert.equal(q.message, '咦，不见了')
  w.step(1.6)
  assert.ok(!orchard.fruit.includes(f) && !w.acts(gift).includes('吃完'))
})

test('中途打断或咬空，过期的果子马上退场，没吃到就不算吃到', () => {
  for (const [label, stop] of [
    ['玩家带路', l => l.tick({ x: 1, z: 0 })],
    ['停下', l => l.life.command('停下', l.k)],
    ['手动', l => l.life.command('手动', l.k)]
  ]) {
    const l = lowered()
    expire(l.f, 10)
    for (let i = 0; i < 60; i++) l.tick()
    assert.equal(l.f.gone, 0)
    const { hunger } = l.q.needs
    stop(l)
    assert.equal(l.q.task, null, label)
    if (!l.f.gone) l.tick()
    assert.ok(l.f.gone > 0 && !l.q.gifts.includes(l.g), label)
    if (label !== '玩家带路') leaves(l, l.tick, l.f, label)
    assert.ok(!l.acts(l.g.id).includes('吃完') && l.q.needs.hunger >= hunger, label)
  }
  // 嘴落下前果子被挪开：这一口没碰到，合嘴后不再等。
  const l = lowered()
  expire(l.f, 1)
  for (let i = 0; i < 80; i++) l.tick()
  l.f.x += 0.9
  while (l.q.task.marker < 2) {
    assert.equal(l.f.gone, 0)
    l.tick()
  }
  assert.ok(l.f.gone > 0 && l.f.gone < 3 / shrinks, '合嘴的同一步开始退场 ' + l.f.gone)
  leaves(l, l.tick, l.f, '咬空')
  assert.ok(l.step(12, {}, () => !l.q.task))
  assert.ok(!l.acts(l.g.id).includes('吃完'))
})

test('只有正在咬的那一颗能等：动作没演、已经合嘴、饭碗和玩家的食物都不算', () => {
  const air = new Weather()
  air.change(autumn, true)
  // 任务的各种写法，后面是一秒半里果子应不应该留着。
  for (const [label, act, more, waits] of [
    ['正在低头', '进食', {}, true],
    ['第一次点头以后', '进食', { marker: 1 }, true],
    ['已经合嘴', '进食', { marker: 2 }, false],
    ['还在走近', '行走', { stage: '靠近' }, false],
    ['别的动作', '闻闻', { clip: '闻闻' }, false],
    ['动作始终没有演', '站立', { time: 1 }, false],
    ['咬的是另一颗', '进食', { gift: '落果-99' }, false],
    ['玩家的鱼干', '进食', { gift: 1 }, false],
    ['饭碗', '进食', { gift: undefined }, false]
  ]) {
    const seasons = new Seasons(),
      gifts = [],
      k = {
        g: { o: { x: 0, y: 0, z: 0 } },
        st: { id: act, yaw: 0, p: {} },
        d: { solid: [] },
        environment: { life: { q: { gifts, task: null } } }
      }
    seasons.tick(k, air)
    const [f] = seasons.orchard.fruit
    k.environment.life.q.task = { clip: '进食', stage: '动作', marker: 0, time: 0, gift: f.id, ...more }
    expire(f, 1)
    for (let i = 0; i < 1.5 * RATE; i++) seasons.tick(k, air)
    assert.equal(f.gone === 0, waits, label)
    assert.equal(
      gifts.some(g => g.id === f.id),
      waits,
      label
    )
  }
  // 已经开始退场的不会回来，换季和滚出盆沿也不等这一口。
  const winter = new Weather()
  winter.change({ preset: '晴夏', season: '冬' }, true)
  for (const [label, sky, gone] of [
    ['旧记录里已在缩小', air, 0.3],
    ['入冬', winter, 0]
  ]) {
    const orchard = new Orchard()
    orchard.prime(air, [])
    const [f] = orchard.fruit
    f.gone = gone
    for (let i = 0; i <= shrinks * (1 - gone); i++) orchard.tick(sky, null, [], f.id)
    assert.ok(!orchard.fruit.includes(f), label)
  }
})

test('吃碗里的饭时，旁边的果子照常到期，饭量一口不差', () => {
  const eat = age => {
    const w = yard({ auto: false, sky: autumn.preset, air: { season: autumn.season }, orchard: true }),
      { q } = w.life,
      { orchard } = w.environment.canopy.seasons
    w.d.reset(mealSpot(w.d))
    q.needs.hunger = 0.8
    w.life.command('进食', w.k)
    assert.ok(w.step(20, {}, () => biting(q)))
    const [f] = orchard.fruit
    if (age) expire(f, 1)
    assert.ok(w.step(12, {}, () => !q.task))
    return {
      bowl: q.bowl,
      helping: q.helping,
      hunger: q.needs.hunger,
      wins: q.wins,
      left: orchard.fruit.includes(f)
    }
  }
  const plain = eat(false),
    late = eat(true)
  assert.ok(plain.left && !late.left && plain.bowl.left === 0)
  assert.deepEqual({ ...late, left: true }, plain)
})

test('到期前后开录，连着放、跳着放、换一处院子放都在同一步吃到同一颗', async () => {
  const at = garden({ weather: autumn }).k
  at.environment.canopy.seasons.prime(at.environment.air, at.d.solid)
  const [f] = at.environment.canopy.seasons.orchard.fruit
  let id
  const fruit = g => g.env.canopy.seasons.orchard.fruit.find(f => f.id === id),
    ate = g => g.life.q.deeds.filter(e => e.id === id && e.act === '吃完').length
  let checked = 0
  const { seen } = await prove('过期的落果', {
    options: { idle: 60, weather: autumn, at: near(at.d, { ...f, y: f.y - f.r }) },
    setup(g) {
      g.life.q.needs.hunger = 0.6
      g.until('低头吃落果', q => biting(q) && q.task.kind === '落果')
      id = g.life.q.task.gift
      expire(fruit(g), 40)
    },
    during: [
      [
        200,
        g => {
          assert.ok(biting(g.life.q) && fruit(g).age > keepsFor && !fruit(g).gone && !ate(g), '到期后仍在等')
          checked++
        }
      ],
      [
        255,
        g => {
          assert.ok(!fruit(g) && ate(g) === 1, '咬下以后')
          checked++
        }
      ]
    ],
    steps: 260,
    every: 65
  })
  // 播放时的每一处都已逐位比过，这里只看记录本身确实跨过了到期和咬下。
  assert.equal(checked, 2)
  const kept = seen.map(s => s.gifts.some(g => g[0] === id))
  assert.ok(kept[0] && kept.at(-2) && !kept.at(-1), kept.join())
})
