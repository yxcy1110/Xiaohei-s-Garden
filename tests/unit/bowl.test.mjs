// 院里的饭碗：下嘴才少，吃空要等，玩家和自主遵守同一份饭量。打断另见 bowl-breaks.test.mjs。
// 全部经过正式的 Life、控制器、伙伴和天气，时间只由固定步推进。
import test from 'node:test'
import assert from 'node:assert/strict'
import { DT, HZ } from '#core/time.mjs'
import { bareBowl, bowlPause } from '#game/life/bowl.mjs'
import { choose, freshNeeds, observe, ranked } from '#game/life/needs.mjs'
import { placeOf, wishes } from '#game/life/places.mjs'
import { ahead, drinkSpot, mealSpot } from '#game/life/targets.mjs'
import { locales } from '#game/world/terrain/terrain.mjs'
import { dish, helping } from '#game/world/courtyard/kitten-dish.mjs'
import {
  d,
  k,
  life,
  env,
  step,
  events,
  json,
  bowl,
  full,
  near,
  visit,
  run,
  until,
  eating,
  order,
  meal,
  decisions
} from '#tests/support/bowl-yard.mjs'

test('两次下嘴才少两次饭，肚子跟着一口口饱，吃完碗是空的', () => {
  visit()
  order()
  until('低头', eating)
  assert.deepEqual(bowl(), full)
  const came = life.q.needs.hunger,
    rows = []
  let level = life.q.helping,
    left = 1
  assert.equal(level, 1)
  while (life.q.task) {
    step()
    const { q } = life
    assert.ok(q.helping <= level && level - q.helping < 2 * DT + 1e-9, '饭要平顺地落下去')
    level = q.helping
    if (q.bowl.left === left) continue
    left = q.bowl.left
    rows.push([left, Math.floor(d.t + 1e-6), q.needs.hunger])
    assert.equal(q.bowl.cool, bowlPause)
  }
  assert.deepEqual(
    rows.map(r => r.slice(0, 2)),
    [
      [0.5, 25],
      [0, 48]
    ]
  )
  near(rows[0][2], (came + 0.04) / 2, 0.01, '一口只饱一半')
  near(rows[1][2], 0.04, 0.01, '两口才饱')
  assert.equal(life.q.helping, 0)
  assert.equal(life.q.wins.进食, 1)
  assert.equal(life.q.message, '舔干净了小碗')
})

test('十二个起点走来都够得到碗，两口都落在饭里', () => {
  for (const [i, loc] of locales.entries()) {
    visit({ at: i })
    order()
    until(loc.name, q => !q.task, 57)
    assert.deepEqual([life.q.bowl.left, life.q.wins.进食], [0, 1], loc.name + ' ' + life.q.message)
  }
})

test('从最后一口起整整三分钟是空的，随后几秒平顺添满，暂停和现实时间不算', t => {
  visit()
  order()
  until('最后一口', q => q.bowl.left === 0)
  let steps = 0
  while (life.q.bowl.left === 0) {
    step()
    steps++
    if (steps === 4000) {
      // 画面停住就没有固定步。外面过去多久都与碗无关。
      const before = life.save()
      t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'] })
      t.mock.timers.tick(3600e3)
      assert.deepEqual(life.save(), before)
      t.mock.timers.reset()
    }
    assert.ok(steps <= bowlPause * HZ + 2, '一直没有人来添')
    if (life.q.bowl.left === 0 && steps > 0.5 * HZ) assert.equal(life.q.helping, 0)
  }
  assert.ok(bowlPause >= 180 && steps >= bowlPause * HZ, '提早添了 ' + steps)
  let filling = 0,
    level = life.q.helping
  while (life.q.helping < 1) {
    // 还没添满就叫它，不去吃小半碗。
    if (filling === 200) {
      order()
      assert.equal(life.q.task, null)
    }
    step()
    filling++
    const now = life.q.helping
    assert.ok(now >= level && now - level < 0.006, '一步涨了 ' + (now - level))
    level = now
  }
  assert.ok(filling > 2 * HZ && filling < 10 * HZ, '添了 ' + filling / HZ + ' 秒')
  assert.deepEqual(bowl(), full)
  meal()
  assert.equal(life.q.wins.进食, 2)
})

test('画面上的饭从碗底中间一小撮铺开，旧版见过的份量画得和从前一样', () => {
  const at = share => helping(share).elements
  for (const share of [0.18, 0.3, 0.52, 0.66, 1]) {
    const wide = 0.8 + 0.2 * share,
      high = 0.18 + 0.82 * share
    assert.deepEqual(
      [0, 5, 10].map(i => at(share)[i]),
      [wide, high, wide],
      '份量 ' + share
    )
  }
  // 院子在份量超过 0.02 时才画饭，那一刻只能是一小撮。
  assert.ok(at(0.02)[0] < 0.2 && at(0)[0] === 0)
  let last = at(0)
  for (let i = 1; i <= 720; i++) {
    const now = at(i / 720)
    for (const n of [0, 5]) assert.ok(now[n] >= last[n] && now[n] - last[n] < 0.0135, '第 ' + i + ' 步')
    // 中心始终在碗的正中。
    near(now[0] * dish.x + now[12], dish.x, 1e-9, '横向')
    near(now[10] * dish.z + now[14], dish.z, 1e-9, '纵向')
    last = now
  }
})

test('碗空着时，饿到头也不挑吃饭、不往院里凑，照样找别的事做', () => {
  visit({ auto: true })
  life.q.bowl = { left: 0, cool: bowlPause }
  life.q.helping = 0
  const seen = new Set()
  for (let i = 0; i < 170 * HZ; i++) {
    life.q.needs.hunger = 1
    step()
    if (life.q.task) seen.add(life.q.task.id)
  }
  assert.ok(!decisions().includes('进食') && !seen.has('进食'))
  assert.ok(decisions().length >= 10 && seen.size >= 4, [...seen].join())
  assert.equal(life.q.wins.进食, undefined)
  const look = () => observe(life.q, d, env, mealSpot(d), drinkSpot(d))
  assert.equal(look().distance.进食, Infinity)
  assert.equal(ranked(look()).find(v => v.id === '进食').score, -Infinity)
  const yard = () =>
    wishes(life.q, d, env)
      .filter(v => v.p.yard)
      .reduce((n, v) => n + v.base, 0)
  const empty = yard()
  life.q.bowl = { ...full }
  assert.ok(yard() > empty + 0.4, '有饭时院子才更吸引饿肚子的小猫')
  assert.equal(choose(look()), '进食')
  assert.ok(placeOf('菜畦').yard)
})

test('换成只想吃饭的策略，也只在添满以后去一次', () => {
  visit({ auto: true, policy: () => '进食' })
  until('最后一口', q => q.bowl.left === 0)
  events.length = 0
  const steps = until('再次出发', q => q.task?.id === '进食' && q.bowl.left === 1, 200)
  assert.ok(steps >= bowlPause * HZ)
  const list = decisions()
  assert.equal(list.pop(), '进食')
  assert.ok(list.length > 10 && list.every(id => id === '等候'))
  assert.equal(life.q.wins.进食, 1)
})

test('碗空时玩家来叫，只回一句短话，不走过去、不算吃过、不改倒计时', () => {
  for (const auto of [false, true]) {
    visit({ auto, policy: () => '等候' })
    meal()
    run(2)
    const { cool } = life.q.bowl,
      { hunger, joy } = life.q.needs,
      at = [d.x, d.z]
    events.length = 0
    for (let i = 0; i < 10; i++) {
      order()
      assert.equal(life.q.task, null)
      assert.equal(life.q.message, bareBowl)
      assert.ok(life.q.until > life.q.seconds)
      step()
    }
    // 不报秒数，也不说小猫心里在想什么。
    assert.ok(bareBowl.length <= 12 && !/[\d%秒]/.test(bareBowl))
    assert.equal(events.filter(e => e[0] === 'life' && e[1] === '进食').length, 10)
    near(cool - life.q.bowl.cool, 10 * DT, 1e-9, '倒计时')
    assert.ok(life.q.needs.hunger >= hunger && life.q.needs.joy <= joy + 1e-3)
    assert.equal(life.q.wins.进食, 1)
    assert.equal(life.q.auto, auto)
    run(1)
    assert.deepEqual([d.x, d.z], at)
  }
})

test('鱼干、落果和溪水各算各的，碗空时照样能吃喝，也不触发空碗', () => {
  for (const start of [full, { left: 0, cool: 150 }]) {
    for (const kind of ['鱼干', '落果']) {
      visit({ at: 0, auto: true, hunger: 0.8, policy: () => '等候' })
      life.q.bowl = { ...start }
      life.q.helping = start.left
      const p = ahead(d, d.a, 2.6)
      if (kind === '鱼干') assert.ok(life.offer(k, { kind, x: p.x, y: p.y, z: p.z }))
      else life.q.gifts.push({ id: '落果-1', kind, source: 'tree', ...p, age: 5, settled: true, lift: 0 })
      const { hunger } = life.q.needs,
        [g] = life.q.gifts,
        steps = until('吃掉' + kind, () => g.consumed)
      assert.ok(life.q.needs.hunger < hunger - 0.05, kind)
      assert.equal(life.q.bowl.left, start.left)
      near(life.q.bowl.cool, Math.max(0, start.cool - steps * DT), 0.02, kind)
      assert.equal(life.q.helping, start.left)
    }
    visit({ at: 0 })
    life.q.bowl = { ...start }
    life.command('喝水', k)
    until('喝完', q => !q.task)
    assert.equal(life.q.wins.喝水, 1)
    assert.equal(life.q.bowl.left, start.left)
  }
})

test('换地点、开始录制和存取都带着碗，只有新的来访是满的', () => {
  visit()
  assert.ok(!('bowl' in life.start()), '满碗不占地方')
  meal()
  const moments = [0.1, 90, 90.5, 2]
  for (const seconds of moments) {
    run(seconds)
    const was = bowl(),
      start = json(life.start()),
      saved = json(life.save())
    assert.ok(was.left < 1)
    env.reset()
    assert.deepEqual(bowl(), was)
    assert.equal(life.q.seconds, 0)
    life.reset(start)
    assert.deepEqual(json(life.start()), start)
    assert.deepEqual(bowl(), was)
    life.restore(saved)
    assert.deepEqual(json(life.save()), saved)
  }
  assert.ok(life.q.bowl.left > 0.2 && life.q.bowl.cool === 0, '最后一处正在添饭')
  life.q.bowl = { left: 0, cool: 100 }
  life.begin(6)
  assert.deepEqual(bowl(), full)
  assert.equal(life.q.helping, 1)
  const base = { auto: true, needs: freshNeeds(), turn: 0, seed: 5 }
  for (const [bad, good] of [
    [undefined, full],
    ['半碗', full],
    [{ left: NaN, cool: 3 }, full],
    [{ left: 0.5 }, full],
    [
      { left: -2, cool: 1e9 },
      { left: 0, cool: bowlPause }
    ],
    [{ left: 7, cool: -1 }, full]
  ]) {
    life.reset({ ...base, bowl: bad })
    assert.deepEqual(bowl(), good, JSON.stringify(bad))
  }
  // 合并前的 0.6 存档只有画面高度，按原来的意思接着添满。
  const { bowl: _, ...older } = life.save()
  life.restore({ ...older, helping: 0.6 })
  assert.deepEqual(bowl(), { left: 0.6, cool: 0 })
  run(5)
  assert.equal(life.q.helping, 1)
})

test('没有种子的 0.5 记录照旧：饭量曲线、整份饱腹、十几秒回满，可以接着再吃', () => {
  visit()
  life.reset({ auto: false, needs: { ...freshNeeds(), hunger: 0.6 }, turn: 0 })
  assert.equal(life.q.seed, null)
  const sink = (a, b, t) => {
    const u = Math.min(1, Math.max(0, (t - a) / (b - a)))
    return u * u * (3 - 2 * u)
  }
  order()
  until('低头', eating)
  while (d.id === '进食') {
    near(life.q.helping, 1 - 0.34 * sink(23, 29, d.t) - 0.48 * sink(47, 54, d.t), 1e-9, '第 ' + d.t + ' 帧')
    const { hunger } = life.q.needs
    step()
    if (life.q.task) assert.ok(life.q.needs.hunger >= hunger, '旧版在结束时才饱')
  }
  until('结束', q => !q.task)
  near(life.q.needs.hunger, 0.04, 1e-9, '整份饱腹')
  assert.deepEqual(Object.keys(life.start()), ['auto', 'needs', 'turn'])
  const low = life.q.helping
  run(5)
  near(life.q.helping, low + 5 * 0.054, 1e-6, '旧速度')
  order()
  assert.equal(life.q.task?.id, '进食')
  until('又吃完', q => !q.task)
  assert.equal(life.q.wins.进食, 2)
  assert.deepEqual(bowl(), full)
})
