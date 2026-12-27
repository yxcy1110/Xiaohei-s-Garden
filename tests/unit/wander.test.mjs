// 会话种子、去处和天气：同一种子可重现，换一个种子就是另一天。
import test from 'node:test'
import assert from 'node:assert/strict'
import { stage } from '#tests/support/geometry.mjs'
import { dailyScene } from '#tests/support/daily.mjs'
import { chance, defaultSeed, newSeed, validSeed } from '#game/life/chance.mjs'
import { wrap } from '#core/math.mjs'
import { choose, daily, freshNeeds, metabolize, observe, ranked } from '#game/life/needs.mjs'
import { heel } from '#game/life/activities.mjs'
import { bankOf, outing, placeOf, places, settleAt, visited, wishes } from '#game/life/places.mjs'
import { ahead, drinkSpot, gap, heading, mealSpot } from '#game/life/targets.mjs'
import { Life } from '#game/life/life.mjs'
import { validateRun } from '#game/replay/schema.mjs'
import { examples } from '#game/replay/examples.mjs'
import { gameLibrary } from '#tools/build/content.mjs'
import { locales, water } from '#game/world/terrain/terrain.mjs'

const w = dailyScene(stage())
const { d, k, life, environment: env, step, reset } = w
function visit(loc, seed, sky = '晴夏') {
  reset(loc)
  env.air.change({ preset: sky, cycle: false, ...(sky === '晴夏' && { season: '夏' }) }, true)
  life.begin(seed, true)
}
// 记下每次活动的开始时刻、内容和去处，外加逐秒位置。
function day(loc, seed, seconds, options = {}) {
  visit(loc, seed, options.sky)
  const rows = [],
    decisions = []
  k.event = (type, id) => type === 'decision' && decisions.push([i, id])
  let was = null,
    i = 0
  for (; i < seconds * 120; i++) {
    const next = options.replay?.[0]
    if (next?.[0] === i) life.suggestion = options.replay.shift()[1]
    step()
    const a = life.q.task
    if (a && a !== was) rows.push([i, a.id, a.trip?.place ?? ''])
    was = a
    if (i % 120 === 0) rows.push([d.x, d.z, d.a, d.basis])
  }
  k.event = undefined
  return { rows, decisions, ids: rows.filter(r => typeof r[1] === 'string').map(r => r[1] + r[2]) }
}

test('随机数只由种子、轮次和用途决定，分布均匀；新种子合法且各不相同', () => {
  assert.equal(chance(7, 3, 5), chance(7, 3, 5))
  const bins = new Array(10).fill(0)
  for (let i = 0; i < 8000; i++) bins[Math.floor(10 * chance(i % 50, i, i % 7))]++
  assert.ok(Math.min(...bins) > 680 && Math.max(...bins) < 920, bins.join())
  const seeds = Array.from({ length: 24 }, newSeed)
  assert.ok(seeds.every(validSeed) && new Set(seeds).size > 20)
  for (const v of [-1, 1.5, NaN, 2 ** 32, '7', null]) assert.ok(!validSeed(v))
})

test('同一起点同一种子逐秒相同，不同种子的行程不同', () => {
  const a = day(0, 11, 70),
    b = day(0, 11, 70)
  assert.deepEqual(a.rows, b.rows)
  const plans = [12, 13, 14, 15, 16].map(seed => day(0, seed, 45).ids.join('>'))
  assert.ok(new Set(plans).size >= 4, plans.join(' | '))
})

test('重放只喂决策编号，不调用策略，去处和路线仍与现场相同', () => {
  const live = day(3, 77, 60)
  const { policy } = life
  life.policy = () => assert.fail('重放不应调用策略')
  try {
    assert.ok(
      live.decisions.length > 2 && live.decisions.every(([, id]) => id === '等候' || daily.includes(id))
    )
    assert.deepEqual(day(3, 77, 60, { replay: live.decisions.slice() }).rows, live.rows)
  } finally {
    life.policy = policy
  }
})

test('换地点、开始录制和读档都不改种子，只有新的来访会换', () => {
  visit(0, 42)
  for (let i = 0; i < 20 * 120; i++) step()
  const saved = life.save(),
    start = JSON.parse(JSON.stringify(life.start()))
  assert.equal(start.seed, 42)
  assert.ok(Object.keys(start.roam.seen).length > 0)
  env.reset()
  assert.equal(life.q.seed, 42)
  assert.equal(life.q.turn, start.turn)
  // 录制开头写进 JSON，读回后完全一样，正式校验也接受。
  life.reset(start)
  assert.deepEqual(JSON.parse(JSON.stringify(life.start())), start)
  const take = structuredClone(examples[0].take ?? examples[0].run ?? examples[0])
  if (take.start) {
    take.start.life = start
    validateRun(take, gameLibrary())
  }
  life.restore(saved)
  assert.deepEqual(life.save(), saved)
  life.begin(43)
  assert.equal(life.q.seed, 43)
  assert.ok(life.q.auto && life.q.turn === 0)
  assert.deepEqual(life.q.needs, freshNeeds())
  assert.deepEqual(life.q.roam.seen, {})
  life.begin('坏值')
  assert.equal(life.q.seed, defaultSeed)
})

test('0.6 以前的录制没有种子：不加偏好、不出远门、开头字段不变', () => {
  const l = new Life()
  l.reset({ auto: true, needs: freshNeeds(), turn: 4 })
  assert.equal(l.q.seed, null)
  assert.deepEqual(Object.keys(l.start()), ['auto', 'needs', 'turn'])
  d.reset(0)
  const o = observe(l.q, d, env, mealSpot(d), drinkSpot(d))
  assert.deepEqual(
    Object.values(o.whim),
    daily.map(() => 0)
  )
  assert.deepEqual(o.outing, { place: '', pull: 0 })
  // 旧录制的饥渴和体力仍按原速率变化，小憩才会在原来的那一步结束。
  const hour = { sun: 1, rain: 0, snow: 0 },
    body = { speed: 6, id: '疾跑' }
  const [now, old] = [false, true].map(legacy => {
    const q = freshNeeds()
    for (let i = 0; i < 1200; i++) metabolize(q, body, hour, legacy)
    return q
  })
  assert.ok(Math.abs(old.thirst - 0.39 - 0.16) < 1e-6 && Math.abs(old.hunger - 0.28 - 0.08) < 1e-6)
  assert.ok(now.thirst < old.thirst && now.hunger < old.hunger && now.energy > old.energy)
  for (const broken of [{ seen: 3 }, { seen: { 草坡: { age: NaN, n: -4 } }, side: 9, sip: 1.5 }, 'x']) {
    l.reset({ auto: true, needs: freshNeeds(), turn: 0, seed: 5, roam: broken })
    assert.ok(Number.isFinite(wishes(l.q, d, env)[0].score))
  }
})

test('每个去处都有能站稳或能游的落点，南北两岸和水面都有', () => {
  d.reset(0)
  const q = { seed: 1, turn: 0 },
    few = []
  for (const p of places) {
    let found = 0
    for (let turn = 0; turn < 60; turn++) {
      const s = settleAt(d, placeOf(p.id), { ...q, turn }, 300)
      if (!s) continue
      found++
      assert.ok(gap(s, p) <= p.r + 1e-9, p.id)
      assert.ok(p.wet ? s.y < water - 0.5 : s.y > water + 0.05, p.id + ' ' + s.y)
    }
    // 屋檐下只有门槛边一小块，走 refuge 的固定点。
    if (found < 15 && p.id !== '屋檐下') few.push(p.id + found)
  }
  assert.deepEqual(few, [])
  assert.ok(places.filter(p => bankOf(p) > 0).length > 6 && places.filter(p => bankOf(p) < 0).length > 6)
})

test('去过的地方会淡下来，连着三十次出门不原地打转', () => {
  visit(0, 9)
  const { q } = life,
    seen = []
  q.last = '进食'
  for (let i = 0; i < 30; i++) {
    q.turn++
    q.seconds += 40
    const trip = outing(q, d, env)
    visited(q, trip.place)
    seen.push(trip.place)
    const at = trip.path.at(-1)
    Object.assign(d, { x: at.x, z: at.z, basis: at.y })
  }
  assert.ok(new Set(seen).size >= 12, seen.join())
  for (let i = 1; i < seen.length; i++) assert.notEqual(seen[i], seen[i - 1])
  assert.ok(seen.some(id => placeOf(id).wet))
})

test('雨雪天不下水，找有遮挡的地方；路上突然下雨会改道躲雨', () => {
  for (const sky of ['山雨', '初雪']) {
    visit(0, 5, sky)
    life.q.last = '进食'
    const list = wishes(life.q, d, env)
    assert.ok(
      list.every(v => !v.p.wet),
      sky
    )
    assert.ok(list[0].p.cover > 0.4, sky + list[0].p.id)
  }
  visit(2, 21)
  life.policy = () => '散步'
  let trip
  for (let i = 0; i < 20 * 120 && !trip; i++) {
    step()
    const a = life.q.task
    if (a?.trip && a.stage === '靠近' && a.trip.dry && !(placeOf(a.trip.place).cover > 0.4)) trip = a.trip
  }
  assert.ok(trip)
  env.air.change({ preset: '山雨', cycle: false }, true)
  let fled
  for (let i = 0; i < 40 * 120 && life.q.task; i++) {
    step()
    fled ??= life.q.task?.trip?.fled && life.q.task.trip.place
  }
  assert.ok(placeOf(fled)?.cover > 0.4, '改道 ' + fled)
  assert.equal(life.q.message, '这里淋不到雨')
  life.policy = new Life().policy
})

test('外出的吸引力只加在散步上，真饿真渴真累时仍先照顾自己', () => {
  visit(0, 1)
  const o = observe(life.q, d, env, mealSpot(d), drinkSpot(d))
  const with_ = pull => ranked({ ...o, outing: { place: '草坡', pull } })
  const score = (list, id) => list.find(v => v.id === id).score
  for (const id of daily)
    assert.ok(
      id === '散步' ? score(with_(1), id) > score(with_(0), id) : score(with_(1), id) === score(with_(0), id)
    )
  for (const [needs, id] of [
    [{ hunger: 1 }, '进食'],
    [{ thirst: 1 }, '喝水'],
    [{ energy: 0.02 }, '小憩']
  ])
    for (let seed = 0; seed < 30; seed++) {
      Object.assign(life.q, { seed, needs: { ...freshNeeds(), ...needs } })
      assert.equal(ranked(observe(life.q, d, env, mealSpot(d), drinkSpot(d)))[0].id, id)
    }
})

test('伙伴掉队时放慢等它，跟上后恢复；独处和水中不受影响', () => {
  const a = { run: true, path: [{ x: 20, z: 0 }] },
    cat = { x: 0, z: 0, id: '疾跑', destination: { fast: true } },
    b = { x: -5, z: 0, visible: 1, mode: '伴行' }
  heel(a, cat, b)
  assert.equal(cat.destination.fast, false)
  b.x = -3.5
  heel(a, cat, b)
  assert.equal(cat.destination.fast, false)
  b.x = -2.5
  heel(a, cat, b)
  assert.equal(cat.destination.fast, true)
  for (const [mode, id] of [
    ['独处', '疾跑'],
    ['伴行', '游泳']
  ]) {
    const far = { ...cat, id, destination: { fast: true } }
    heel({ run: true, path: a.path }, far, { ...b, x: -9, mode })
    assert.equal(far.destination.fast, true)
  }
})

test('蝴蝶飞到溪面上时在岸边看着，不跳进水里；飞回草地再扑', () => {
  visit({ x: -8, z: 11, yaw: 2 }, 5)
  life.policy = () => '等候'
  const fly = env.butterflies[0]
  // 只留一只，位置由这里固定。
  const pin = (x, z, y) => {
    for (const b of env.butterflies) b.visible = 0
    Object.assign(fly, { x, z, y, vx: 0, vz: 0, visible: 1 })
  }
  pin(-6, 3.4, 2.4)
  life.command('追蝶', k)
  for (let i = 0; i < 5 * 120; i++) {
    step()
    pin(-6, 3.4, 2.4)
    assert.ok(d.id !== '游泳' && d.basis > water, '下水 ' + d.x + ' ' + d.z)
  }
  assert.equal(life.q.task.stage, '追逐')
  assert.ok(d.speed < 0.1 && Math.abs(wrap(heading(d, fly) - d.a)) < 0.86, '停在岸边面向蝴蝶')
  const at = ahead(d, d.a + 0.9, 3)
  for (let i = 0; i < 6 * 120 && life.q.task; i++) {
    step()
    pin(at.x, at.z, at.y + 1.3)
  }
  assert.equal(life.q.wins.追蝶, 1, life.q.message)
  life.policy = choose
})

test('十二个起点都能按种子出门，单程有限时且伙伴跟得上', () => {
  life.policy = () => '散步'
  try {
    for (let loc = 0; loc < locales.length; loc++) {
      visit(loc, 300 + loc)
      let i = 0
      for (; i < 40 * 120 && !life.q.wins.散步; i++) step()
      assert.equal(life.q.wins.散步, 1, locales[loc].name + ' ' + life.q.message)
      assert.ok(gap(env.buddy, d) < 5.6, locales[loc].name)
    }
  } finally {
    life.policy = new Life().policy
  }
})
