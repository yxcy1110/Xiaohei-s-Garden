// 投放与反应接在一起以后：谁记录、谁推进、谁还手，打断、重抛、存读档都不留半截状态。
import test from 'node:test'
import assert from 'node:assert/strict'
import { DT, HZ } from '#core/time.mjs'
import { lawn, lib, yard } from '#tests/support/yard.mjs'
import { Kit } from '#game/simulation.mjs'
import { Life } from '#game/life/life.mjs'
import { hands } from '#game/life/hands.mjs'
import { deeds as deedNames } from '#game/life/deeds.mjs'
import { ahead, gap, heading, point, reachSpot } from '#game/life/targets.mjs'
import { stand } from '#game/life/muzzle.mjs'
import { Orchard, loose } from '#game/world/seasons/orchard.mjs'
import { Weather } from '#game/world/systems/weather.mjs'
import { locales } from '#game/world/terrain/terrain.mjs'
import { Trail } from '#game/movement/path.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { checkOffer, checkPacked, restOf } from '#game/life/offers.mjs'
import { coinActs, coinAt, coinInWorld, coinLead, coinPose, flatCoin } from '#game/life/coin-acts.mjs'
import { freshNeeds } from '#game/life/needs.mjs'
import { gateBusy } from '#game/life/gate.mjs'

const json = v => JSON.parse(JSON.stringify(v))
const spot = (w, yaw, r) => {
  const { x, y, z } = ahead(w.d, w.d.a + yaw, r)
  return { x, y, z }
}

test('投放只经 Life.offer 记一次干净副本，被拒绝的不记录、不改动任何东西', () => {
  const w = yard({ auto: false })
  w.events.length = 0
  const payload = { kind: '鱼干', ...spot(w, 0.2, 4), extra: 1, power: 0.123456 }
  const g = w.life.offer(w.k, payload)
  assert.equal(w.life.q.gifts[0], g)
  assert.deepEqual(w.events, [['offer', checkOffer(payload)]])
  const before = JSON.stringify(w.life.q)
  for (const bad of [
    null,
    { ...payload, kind: '石头' },
    { ...payload, x: NaN },
    { ...payload, source: 'tree' },
    // 同一只手 0.12 秒内不能松开两件。
    { ...payload, x: payload.x + 1 },
    { ...payload, id: 99 }
  ])
    assert.equal(w.life.offer(w.k, bad), null)
  assert.equal(JSON.stringify(w.life.q), before)
  assert.equal(w.events.length, 1)
  // 没有录制函数时也照常工作。
  delete w.k.event
  w.step(0.2)
  assert.ok(w.life.offer(w.k, { ...payload, x: payload.x + 1 }))
})

test('反应出口都是正式函数，每个物件每步只推进一次', () => {
  assert.equal(new Life().hands, hands)
  assert.ok(Object.values(hands).every(fn => typeof fn === 'function'))
  const w = yard()
  const all = ['鱼干', '纸团', '传球'].map((kind, i) => {
    w.life.q.giftAt = -1
    return w.toss(kind, i - 1, 5)
  })
  for (let i = 0; i < 5 * HZ; i++) {
    const ages = all.map(g => g.age)
    w.step()
    all.forEach((g, j) => assert.ok(g.consumed || Math.abs(g.age - ages[j] - DT) < 1e-9, g.kind))
  }
})

// 逐步核对院子里的球：同一对象、位置跟得上、不隐身、不多不少。
function watchBalls(w, balls) {
  const { q } = w.life
  for (const g of balls) {
    assert.ok(q.gifts.includes(g) && !g.consumed && !g.leave, g.kind + ' 不见了')
    // 每一步结束时物件与球都在同一处，叼着走时两者都跟着嘴。
    assert.ok(Math.hypot(g.x - g.ball.x, g.z - g.ball.z) < 1e-9, g.kind + ' 位置脱节')
    if (g.ball.carried) assert.ok(gap(g, w.k.st) < 1.6, g.kind + ' 没跟着嘴走')
    // 从捡起到放下也没有一步是跳过去的。
    const was = w.balls?.get(g)
    if (was) {
      const hop = Math.hypot(g.ball.x - was.x, g.ball.y - was.y, g.ball.z - was.z)
      assert.ok(hop < 0.2, g.kind + ' 一步跳了 ' + hop.toFixed(3) + ' ' + q.task?.clip)
    }
    ;(w.balls ??= new Map()).set(g, { x: g.ball.x, y: g.ball.y, z: g.ball.z })
    assert.ok(Number.isFinite(g.ball.x + g.ball.y + g.ball.z + g.lift))
    if (g.ball.carried) assert.equal(q.toy, g.ball, '叼着的只能是正在玩的那只')
  }
  if (q.toy) assert.ok(balls.some(g => g.ball === q.toy))
  if (q.task?.ball != null) assert.equal(q.toy, balls.find(g => g.id === q.task.ball).ball, '玩错了球')
}
test('连着抛两只球：先玩完一只再接另一只，不拿错、不消失、各计一次', () => {
  for (const kinds of [
    ['传球', '衔回'],
    ['衔回', '传球']
  ])
    for (const delay of [0.15, 0.8, 2.4]) {
      const w = yard(),
        { q } = w.life,
        label = kinds.join() + ' 间隔 ' + delay
      const first = w.toss(kinds[0], 0.25, 4.6)
      w.step(delay)
      const second = w.toss(kinds[1], -0.3, 4.2)
      assert.ok(first && second, label)
      const done = () => (q.wins.传球 || 0) + (q.wins.衔回 || 0)
      const seen = new Set()
      let was = null
      assert.ok(
        w.step(60, {}, () => {
          watchBalls(w, [first, second])
          const a = q.task
          // 第二只落下来不会打断手里的这一局。
          if (was?.ball != null && a !== was) assert.equal(a, null, label + ' 被抢断')
          if (a?.ball != null) seen.add(a.ball)
          was = a
          return done() === 2 && !a
        }),
        label + ' ' + w.log.join()
      )
      assert.equal(seen.size, 2, label)
      for (const g of [first, second]) {
        const acts = w.acts(g.id)
        assert.equal(acts.filter(v => v === '接球').length, 1, label + ' ' + acts)
        assert.ok(acts.includes('拍回') !== acts.includes('放下'), label + ' ' + acts)
      }
      w.step(6)
      assert.equal(done(), 2, label + ' 重复计数')
    }
})

test('叼着球时再抛同一种会被婉拒，另一种照收；松口后可以重新抛出同一只', () => {
  const w = yard({ seed: 5 }),
    { q } = w.life
  const g = w.toss('衔回', 0.2, 5)
  assert.ok(
    w.step(14, {}, () => g.ball.carried),
    w.log.join()
  )
  const { ball } = g,
    task = q.task
  assert.equal(w.toss('衔回', 1, 4), null)
  const { x, y, z } = g
  assert.equal(w.life.offer(w.k, { kind: '衔回', x, y, z, id: g.id }), null, '嘴里的球不能拿走')
  assert.ok(w.toss('鱼干', 0.9, 3))
  w.step(0.5)
  assert.ok(q.task === task && ball.carried)
  assert.ok(w.step(20, {}, () => q.wins.衔回 && !q.task))
  assert.ok(!ball.carried && q.gifts.includes(g))
  const n = w.acts(g.id).length
  w.step(0.2)
  // 同一编号、同一个球重新出手，小猫当成新的一次。
  const again = w.life.offer(w.k, {
    kind: '衔回',
    ...spot(w, 0.3, 4.4),
    id: g.id,
    from: { ...spot(w, 0.9, 1.4), y: w.d.basis + 1.3 },
    power: 0.4
  })
  assert.ok(again === g && g.ball === ball && q.toy === null)
  assert.ok(
    w.step(40, {}, () => (q.wins.衔回 || 0) + (q.wins.传球 || 0) === 2),
    w.log.join()
  )
  assert.equal(w.acts(g.id).filter(v => v === '接球').length, 2)
  assert.ok(w.acts(g.id).length > n)
})

test('接球各阶段被打断都不留残局：球落地、可再拿、不会悬空或还被占着', () => {
  const stages = {
    盯住: a => a.stage === '盯住',
    靠近: a => a.stage === '靠近' && !a.returning,
    叼着: (a, b) => a.returning && b.carried,
    滚回: a => a.stage === '滚回'
  }
  let tried = 0
  for (const kind of ['衔回', '传球'])
    for (const [name, at] of Object.entries(stages))
      for (const how of ['停下', '方向键']) {
        const w = yard({ seed: 5 }),
          { q } = w.life
        const g = w.toss(kind, 0.2, 4.8)
        if (!w.step(25, {}, () => q.task?.ball != null && at(q.task, g.ball))) continue
        tried++
        if (how === '停下') w.life.command('停下', w.k)
        else w.step(0.05, { x: 0.8, z: 0.2 })
        const label = [kind, name, how].join(' ')
        assert.ok(!q.task && !q.toy && !g.held, label)
        w.step(4)
        assert.ok(g.settled && !g.ball.carried && !g.ball.body, label)
        assert.ok(Math.abs(g.lift) < 0.05 && Math.abs(g.ball.y - 0.209 - g.y) < 0.05, label + ' ' + g.lift)
        const { x, y, z } = g
        assert.ok(w.life.offer(w.k, { kind, x: x + 0.5, y, z, id: g.id }), label + ' 仍被占用')
      }
  assert.ok(tried >= 12, '覆盖到 ' + tried)
})

test('球落点按真实弹跳预先算出，撞墙也一样；小猫到位后球就在那里', () => {
  for (let i = 0; i < 8; i++) {
    const w = yard({ from: { ...lawn, yaw: i * 0.8 }, auto: false })
    const g = w.toss('传球', 0.4, 4.5, { power: 0.15 + 0.1 * i })
    const end = restOf(g, w.d.solid)
    w.step(0.3)
    assert.deepEqual(restOf(g, w.d.solid), end, '同一段飞行答案不变')
    assert.ok(w.step(9, {}, () => g.settled))
    assert.ok(Math.hypot(g.x - end.x, g.z - end.z) < 1e-9 && Math.abs(g.y + g.lift - end.y) < 1e-9)
  }
})

test('三种铜钱花样都由地上那一枚接替，姿态连续，不多一枚也不少一枚', () => {
  const st = { x: 1, y: 0, z: 27, yaw: 0.7 },
    at = {}
  for (const act of coinActs) {
    const { end } = lib[act]
    st.y = point(st.x, st.z).y
    const p = ahead(st, st.yaw + 0.05, 1.55)
    const lead = { ...coinLead(act, end, st.yaw), x: p.x, y: p.y + flatCoin, z: p.z, yaw: 0.9 }
    assert.ok(lead.i >= 0 && lead.i < 7)
    let last = null,
      jump = 0
    for (let t = lead.at; t < end; t += 0.2) {
      coinInWorld(act, end, lead.i, t, st, lead, at)
      const now = [at.x, at.y, at.z]
      if (!last)
        assert.ok(Math.hypot(at.x - lead.x, at.y - lead.y, at.z - lead.z) < 1e-6, act + ' 起点不在原处')
      else jump = Math.max(jump, Math.hypot(...now.map((v, i) => v - last[i])))
      // 从身边绕过去，不穿过身体。
      if (t < lead.at + lead.over) assert.ok(Math.hypot(at.x - st.x, at.z - st.z) > 0.75, act + ' 穿身 ' + t)
      last = now
    }
    assert.ok(jump < 0.2, act + ' 单步跳了 ' + jump)
    // 归队以后与原编排逐位相同。
    const plain = coinAt(act, end, lead.i, lead.at + lead.over + 1, st.yaw, coinPose())
    coinInWorld(act, end, lead.i, lead.at + lead.over + 1, st, lead, at)
    assert.equal(at.size, plain.size)
  }
})

test('铜钱表演中途打断：入场前仍在原地，入场后从空中落回，只有这一枚，之后还能再玩', () => {
  let returned = 0
  for (const act of coinActs)
    for (const after of [-1, 4, 20]) {
      const w = yard({ seed: 4 }),
        { q } = w.life
      const g = w.place('铜钱', 0.2, 3.6)
      q.coins = act === '引金' ? 0 : 1
      w.life.hands = { ...hands, coinAct: () => (q.coin = act) }
      const { at } = coinLead(act, lib[act].end, 0),
        home = { x: g.x, z: g.z }
      assert.ok(
        w.step(20, {}, () => q.task?.coin && q.task.frame > at + after),
        act + ' ' + w.log.join()
      )
      const label = act + ' ' + after
      assert.equal(!!g.taken, after > 0, label)
      assert.equal(q.gifts.length, 1)
      w.life.command('停下', w.k)
      assert.ok(!g.taken && !g.held && !g.consumed && q.gifts.includes(g), label)
      if (after > 0) {
        returned++
        assert.ok(q.coinBack.time === w.d.time && w.acts(g.id).includes('铜钱落回'), label)
      } else assert.ok(Math.hypot(g.x - home.x, g.z - home.z) < 1e-9 && !q.coinBack, label)
      assert.ok(gap(g, w.d) > 0.6 && gap(g, w.d) < 3, label + ' 落回处 ' + gap(g, w.d))
      w.step(4)
      assert.ok(g.settled && Math.abs(g.lift) < 0.1, label)
      assert.ok(
        w.step(30, {}, () => w.acts(g.id).includes('铜钱归位')),
        label + ' 之后没有再来 ' + w.log.join()
      )
      assert.ok(!q.gifts.includes(g) && w.acts(g.id).filter(v => v === '铜钱归位').length === 1, label)
    }
  assert.equal(returned, 6)
})

test('存档停在任何一步再继续都逐位相同；写成文件再读回，球仍是同一只', () => {
  for (const [kind, seconds] of [
    ['衔回', 3.4],
    ['传球', 2.2],
    ['铜钱', 7.6],
    ['鱼干', 6.4],
    ['纸团', 7]
  ]) {
    const run = through => {
      const w = yard({ seed: 8 })
      w.toss(kind, 0.2, 4.4)
      w.step(seconds)
      const { life } = w
      if (through) life.restore(through(life.save()))
      const { q } = life,
        rows = []
      for (let i = 0; i < 12 * HZ; i++) {
        w.step()
        const [g] = q.gifts
        if (g?.ball && q.toy) assert.equal(q.toy, g.ball, kind)
        if (i % 6 === 0) rows.push([w.d.x, w.d.z, w.d.a, w.d.id, g?.x, g?.y, g?.z, g?.left, q.task?.stage])
      }
      return json({ rows, deeds: q.deeds, wins: q.wins })
    }
    const live = run(null)
    assert.deepEqual(
      run(v => v),
      live,
      kind + ' 内存存档'
    )
    assert.deepEqual(run(json), live, kind + ' 文件存档')
  }
})

test('录制起点带上院子里的东西，经过文件逐字段相同；旧录制的起点一项不加', () => {
  const w = yard({ auto: false, seed: 31 })
  const fish = w.place('鱼干', 0.4, 4, { yaw: 1.1 })
  hands.consumeOffer(w.life.q, fish.id, 0.5)
  const coin = w.place('铜钱', -0.5, 5),
    ball = w.place('传球', 1.2, 4)
  const start = json(w.life.start())
  assert.ok(checkPacked(start.gifts, start.giftNo))
  assert.deepEqual(
    start.gifts.map(g => g.id),
    [fish.id, coin.id, ball.id]
  )
  w.life.reset(start)
  assert.deepEqual(json(w.life.start()), start)
  const [f, c, b] = w.life.q.gifts
  assert.ok(f.left === 0.5 && f.settled && c.settled && b.settled && b.ball.rest)
  // 静止的东西继续留在原处，也还能吃、能玩。
  const from = [f, c, b].map(g => [g.x, g.y, g.z])
  w.step(2)
  assert.deepEqual(
    [f, c, b].map(g => [g.x, g.y, g.z]),
    from
  )
  w.life.command('自主', w.k)
  assert.ok(
    w.step(70, {}, () => w.life.q.gifts.length === 1 && w.life.q.wins.传球 + (w.life.q.wins.衔回 || 0))
  )
  // 编号接着往下排，不会撞上旧的。
  assert.ok(w.step(0.2) || w.toss('纸团', 0.3, 4).id > start.giftNo)
  for (const bad of [
    [{ ...start.gifts[0], x: NaN }],
    [{ ...start.gifts[0], id: 77 }],
    [start.gifts[0], start.gifts[0]],
    [{ ...start.gifts[0], kind: '石头' }],
    'x'
  ]) {
    assert.ok(!checkPacked(bad, start.giftNo))
    w.life.reset({ ...start, gifts: bad })
    assert.deepEqual(w.life.q.gifts, [])
  }
  const old = new Life()
  old.reset({ auto: true, needs: freshNeeds(), turn: 2, gifts: start.gifts, giftNo: start.giftNo })
  assert.deepEqual(Object.keys(old.start()), ['auto', 'needs', 'turn'])
  assert.deepEqual(old.q.gifts, [])
})

test('同一种子、同一串投放逐步重现；换种子行为可以不同，但结果记录只含已知事件', () => {
  const play = (seed, replay = null) => {
    const w = yard({ seed })
    w.events.length = 0
    const rows = []
    let n = 0
    w.before = () => {
      if (replay) {
        while (replay[0]?.[0] === n) assert.ok(w.life.offer(w.k, json(replay.shift()[1])))
      } else if (n % 700 === 60)
        w.toss(['鱼干', '铜钱', '响豆', '传球', '纸团'][(n / 700) | 0], (n % 3) - 1, 4)
      n++
    }
    const offers = []
    w.k.event = (tag, a) => tag === 'offer' && offers.push([n, json(a)])
    for (let i = 0; i < 55 * HZ; i++) {
      w.step()
      if (i % 12 === 0) rows.push([w.d.x, w.d.z, w.d.a, w.d.id])
    }
    return { rows, offers, deeds: json(w.life.q.deeds), no: w.life.q.deedNo }
  }
  const live = play(77)
  assert.equal(live.offers.length, 5)
  const again = play(77, live.offers.slice())
  assert.deepEqual(again, live)
  assert.ok(live.deeds.every(e => deedNames.includes(e.act)))
  assert.deepEqual(
    live.deeds.map(e => e.n),
    live.deeds.map((_, i) => live.no - live.deeds.length + 1 + i)
  )
  assert.notDeepEqual(play(78).rows, live.rows)
})

test('放在合理位置的新东西几秒内会被注意到并走过去，与朝向、种类和昼夜无关', () => {
  let slowest = 0
  for (const night of [false, true])
    for (const kind of ['鱼干', '纸团', '铜钱'])
      for (const yaw of [0, 1.2, -1.9, 3]) {
        const w = yard({ seed: 12, ...(night && { air: { time: '夜晚' } }) })
        assert.equal(w.environment.air.night > 0.9, night, '天色不对')
        const g = w.toss(kind, yaw, 4)
        const label = [kind, yaw, night ? '夜' : '昼'].join(' ')
        assert.ok(
          w.step(6, {}, () => w.life.q.task?.gift === g.id),
          label + ' 没有注意到 ' + JSON.stringify(w.trace(g.id))
        )
        slowest = Math.max(slowest, w.life.q.seconds - 0.4)
        assert.ok(
          w.step(16, {}, () => w.acts(g.id).some(v => ['咬一口', '拨开', '闻到跟前'].includes(v))),
          label + ' 没有碰到 ' + w.log.join()
        )
      }
  assert.ok(slowest < 4, '最慢 ' + slowest)
})

test('正忙着的时候扔下的东西不会忘：忙完、睡醒以后再去看', () => {
  const w = yard(),
    { q } = w.life
  w.life.policy = () => '小憩'
  q.wait = 0
  assert.ok(w.step(8, {}, () => q.task?.id === '小憩' && w.d.id === '入睡'))
  w.life.policy = () => '等候'
  const g = w.toss('铜钱', 0.3, 3.4)
  assert.ok(
    w.step(45, {}, () => w.acts(g.id).includes('铜钱归位')),
    w.log.join()
  )
  assert.equal(q.wins.小憩, 1)
})

test('走近长鱼干从头这边来，不从尾巴上跨过去', () => {
  for (let i = 0; i < 10; i++) {
    const w = yard({ seed: 40 + i })
    const g = w.place('鱼干', 0.2, 4.4, { yaw: -3 + i * 0.6 })
    let near = Infinity
    const tail = { x: g.x - 0.4 * Math.cos(g.yaw), z: g.z + 0.4 * Math.sin(g.yaw) }
    assert.ok(
      w.step(20, {}, () => {
        near = Math.min(near, gap(w.d, tail))
        return w.acts(g.id).includes('咬一口')
      }),
      w.log.join()
    )
    const front = Math.atan2(-Math.cos(g.yaw), Math.sin(g.yaw)),
      off = Math.abs(Math.atan2(Math.sin(w.d.a - front), Math.cos(w.d.a - front)))
    assert.ok(off < 1.45, '斜了 ' + off)
    assert.ok(near > 0.95, '踩到尾巴 ' + near)
    assert.ok(Math.abs(heading(w.d, g)) < 4)
  }
})

test('任务上的帧号只属于正在做的动作，换动作时不带过去', () => {
  for (const kind of ['纸团', '铜钱', '响豆', '鱼干']) {
    const w = yard({ seed: 21 })
    assert.ok(w.toss(kind, 0.3, 3.4))
    let issued = null,
      clips = 0
    w.step(24, {}, () => {
      const a = w.life.q.task
      if (a?.gift == null || a.stage !== '动作') return false
      if (a.issued !== issued) {
        issued = a.issued
        clips++
        // 第一次显示之前没有帧号，显示以后从头数起。
        assert.ok(a.frame == null || a.frame < 3, kind + ' ' + a.clip + ' 沿用了 ' + a.frame)
      } else if (a.frame != null) assert.ok(a.frame <= lib[a.clip].end + 1e-6)
      return false
    })
    assert.ok(clips >= 2, kind + ' 只做了 ' + clips + ' 个动作')
  }
})

test('树上会掉的 22 颗果子，按真实的口鼻距离都走得到、低得下头', () => {
  const solid = stage(),
    trail = new Trail(solid),
    starts = locales.filter(p => p.id === 'farm' || p.id === 'field')
  assert.ok(loose.length === 22 && starts.length === 2)
  for (const wind of [{}, { power: 0 }, ...[0, 90, 225].map(direction => ({ power: 2.2, direction }))]) {
    const air = new Weather({ preset: '金秋', season: '秋', ...wind })
    for (const seat of loose) {
      const orchard = new Orchard(),
        f = orchard.drop(seat, air),
        list = []
      for (let n = 0; n < 480 && !f.settled; n++) {
        orchard.n++
        orchard.roll(f, solid)
      }
      orchard.publish(list)
      for (const from of starts) {
        const d = { ...from, trail },
          { at, reach, yaw } = stand('进食', list[0], d)
        assert.ok(reach > 1.45 && reachSpot(d, at, reach, yaw), '果位 ' + seat + ' ' + JSON.stringify(wind))
      }
    }
  }
})

test('身体在洞口里时提不起来，落地后可以；旧录制保持原样', () => {
  const attach = (q, held = []) =>
    Kit.prototype.attach.call(
      {
        environment: { life: { q } },
        d: { onInput: () => held.push('打断') },
        event: name => held.push(name),
        s: { attach: () => ({ source: 1 }) },
        g: {}
      },
      1,
      false
    )
  const inside = { id: '穿梭', frame: 14 },
    calls = []
  assert.ok(gateBusy(inside))
  assert.equal(attach({ seed: 3, task: inside }, calls), null)
  assert.deepEqual(calls, [])
  assert.ok(attach({ seed: 3, task: { id: '穿梭', frame: 27 } }, calls))
  assert.deepEqual(calls, ['打断', 'grip'])
  assert.ok(attach({ seed: null, task: inside }))
})
