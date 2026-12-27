// 长测怎样记账：落果归探物，碗里的饭归进食，真正的失败和重复一个不漏，坏掉的饭碗认得出来。
// 前两项走正式的 Life 与控制器，落果按果园的格式放进院子。其余直接给出每一步的状态。
import test from 'node:test'
import assert from 'node:assert/strict'
import { DT, HZ } from '#core/time.mjs'
import { ahead } from '#game/life/targets.mjs'
import { Outcomes, done, failed, swayed } from '#tests/support/outcomes.mjs'
import { BowlWatch } from '#tests/support/after-meal.mjs'
import { d, life, order, step, visit } from '#tests/support/bowl-yard.mjs'

const brief = log => log.rows.map(r => [r.id, r.act, r.state])
function start(options) {
  visit({ policy: () => '等候', ...options })
  const log = new Outcomes(life.q)
  let i = 0
  const until = ok => {
    for (const end = i + 40 * HZ; i < end;) {
      step()
      log.look(life.q, d, i++)
      if (ok(life.q)) return
    }
    assert.fail('没有等到 ' + JSON.stringify(log.rows))
  }
  return { log, until }
}
const drop = (id, reach = 2.6) => {
  const g = { id, kind: '落果', source: 'tree', ...ahead(d, d.a, reach), age: 5, settled: true, lift: 0 }
  life.q.gifts.push(g)
  return g
}

test('吃完碗里的再吃两颗落果：一次进食、两次探物，不是失败也不是重复', () => {
  const { log, until } = start({ auto: true })
  order()
  until(q => !q.task)
  for (const id of ['落果-1', '落果-2']) {
    life.q.needs.hunger = 0.8
    const g = drop(id)
    until(q => g.consumed && !q.task)
  }
  assert.deepEqual(brief(log), [
    ['进食', '进食', done],
    ['探物', '进食', done],
    ['探物', '进食', done]
  ])
  assert.deepEqual([life.q.wins.进食, life.q.wins.探物, log.repeats], [1, 2, 0])
  assert.ok(log.rows.every(r => r.end > r.at))
})

test('去碗边的路上改吃落果，再去吃饭不算重复，中途没了的落果算失败', () => {
  const { log, until } = start({ at: 0, auto: true, hunger: 0.8, policy: () => '进食' })
  until(q => q.task?.stage === '靠近')
  const first = drop('落果-1')
  until(() => first.consumed)
  until(q => q.task?.id === '进食' && q.task.gift == null)
  assert.deepEqual(brief(log), [
    ['进食', '进食', swayed],
    ['探物', '进食', done],
    ['进食', undefined, undefined]
  ])
  assert.equal(log.repeats, 0)

  const lost = start({ auto: true, hunger: 0.8 })
  const g = drop('落果-3')
  lost.until(q => q.task?.id === '进食')
  g.consumed = true
  life.q.gifts.length = 0
  lost.until(q => !q.task)
  assert.deepEqual(brief(lost.log), [['探物', '进食', failed]])
  assert.equal(life.q.wins.探物, undefined)
})

test('成败只看计数：好听的话、记错的账、同一步里的放弃都瞒不过去', () => {
  const q = { task: null, turn: 0, last: '', wins: {}, message: '' },
    log = new Outcomes(q)
  let i = 0
  const look = change => log.look(Object.assign(q, change), { x: 0, z: 0 }, i++)
  const play = (task, wins, message = '舔干净了小碗') => {
    look({ task, turn: q.turn + 1 })
    return look({ task: null, last: task.id, wins: { ...q.wins, ...wins }, message }).state
  }
  assert.equal(play({ id: '进食' }, {}), failed)
  assert.equal(play({ id: '喝水' }, { 喝水: 1 }, '没够着'), done)
  assert.equal(play({ id: '进食', gift: '落果-1' }, { 进食: 1 }), failed)
  assert.equal(play({ id: '进食', gift: '落果-2' }, { 探物: 1 }), done)
  assert.equal(log.repeats, 0)
  assert.equal(play({ id: '探物', gift: '落果-2' }, { 探物: 2 }), done)
  assert.equal(log.repeats, 1)
  play({ id: '散步' }, { 散步: 1 })
  play({ id: '散步' }, { 散步: 2 })
  assert.equal(log.repeats, 2)
  assert.equal(look({ turn: q.turn + 1, last: '追蝶' }).state, failed)
  look({ task: { id: '散步' }, turn: q.turn + 1 })
  assert.equal(look({ task: { id: '小憩' }, turn: q.turn + 1 }).state, failed)
  assert.equal(log.rows.filter(r => r.state === failed).length, 4)
})

test('真实的饭碗：从剩 20 秒看到添满再去吃，没有告警，等候仍按整三分钟算', () => {
  visit({ auto: true, hunger: 0.8, policy: () => '进食' })
  life.q.bowl = { left: 0, cool: 20 }
  const log = new Outcomes(life.q),
    watch = new BowlWatch(life.q.bowl)
  for (let i = 0; i < 45 * HZ && !log.rows.at(-1)?.end; i++) {
    step()
    const ended = log.look(life.q, d, i)
    watch.look(life.q.bowl, i, log.row, ended)
  }
  assert.deepEqual(brief(log), [['进食', '进食', done]])
  assert.deepEqual([watch.faults, watch.bites, watch.visits.map(v => v.left)], [[], 2, [1]])
  assert.ok(watch.waits.length === 1 && watch.waits[0] >= 180 && watch.waits[0] < 180.05, watch.waits.join())
})

test('正常的三分钟没有告警，早添、不添、跳高、空跑和白吃各有说法', () => {
  const rest = { left: 0, cool: 180 }
  // 逐步走完一整轮，`spoil` 改动其中一步看到的碗。
  const round = (steps, spoil = () => {}) => {
    const watch = new BowlWatch(rest),
      bowl = { ...rest }
    for (let i = 0; i < steps; i++) {
      if (bowl.cool > 0) bowl.cool = Math.max(0, bowl.cool - DT)
      else bowl.left = Math.min(1, bowl.left + DT / 6)
      spoil(bowl, i)
      watch.look(bowl, i, null, null)
    }
    return watch
  }
  const fine = round(190 * HZ)
  assert.deepEqual([fine.faults, fine.waits.length], [[], 1])
  assert.ok(fine.waits[0] >= 180 && fine.waits[0] < 180.05)
  const says = watch => watch.faults.map(f => f[1]).join()
  assert.match(says(round(9000, (b, i) => i === 8000 && (b.left = 0.001))), /倒计时没走完.*不到三分钟/)
  assert.match(says(round(190 * HZ, b => (b.left = 0))), /过了三分钟没有添饭/)
  assert.match(says(round(190 * HZ, (b, i) => i === 183 * HZ && (b.left = 1))), /跳高/)
  assert.match(says(round(10, b => (b.left = NaN))), /无效/)

  const at = (steps, bowl = rest) => {
    const watch = new BowlWatch(bowl)
    steps.forEach((s, i) => watch.look(...s.toSpliced(1, 0, i)))
    return says(watch)
  }
  const row = { id: '进食', at: 0 },
    full = { left: 1, cool: 0 }
  assert.equal(at([[{ left: 0, cool: 170 }, row]]), '走向没有饭的碗')
  assert.equal(at([[{ left: 0.4, cool: 0 }, row]], { left: 0.4, cool: 0 }), '走向没有饭的碗')
  assert.equal(
    at(
      [
        [full, row],
        [{ left: 0.5, cool: 180 }, row]
      ],
      full
    ),
    ''
  )
  // 吃落果时，碗里的饭不能跟着少。
  assert.equal(
    at(
      [
        [
          { left: 0.5, cool: 180 },
          { id: '探物', at: 0 }
        ]
      ],
      full
    ),
    '没在碗边吃，饭却少了'
  )
  assert.equal(
    at(
      [
        [full, row],
        [{ left: 0.5, cool: 0 }, row]
      ],
      full
    ),
    '下嘴后没有重新计时'
  )
  assert.equal(
    at(
      [
        [full, row],
        [full, null, { ...row, state: done }]
      ],
      full
    ),
    '没有下嘴却算吃过'
  )
})
