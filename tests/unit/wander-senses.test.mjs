// 感知与反应：只有感官够得着才知道，只有真正碰到才算碰到。
// 物件都经正式投放进场，落果来自真实果园。只有纯感知的几项直接改写声音或气流。
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadClip } from '#tools/build/content.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { lawn, lib, yard } from '#tests/support/yard.mjs'
import { ahead, faceSpot, gap, heading, point } from '#game/life/targets.mjs'
import { biteAt, clearOffers, consumeOffer, pushOffer } from '#game/life/offers.mjs'
import { clearView, freshSense, kinds, perceive } from '#game/life/senses.mjs'
import { sniffFrame } from '#game/life/curiosity.mjs'
import { lips, meet, neck } from '#game/life/muzzle.mjs'
import { coinActs } from '#game/life/coin-acts.mjs'
import { hands } from '#game/life/hands.mjs'
import { DT } from '#core/time.mjs'
import { wrap } from '#core/math.mjs'

const solid = stage()
const order = (log, ...names) => {
  let at = -1
  for (const name of names) {
    const i = log.indexOf(name, at + 1)
    assert.ok(i > at, name + ' 不在 ' + log.join(' → '))
    at = i
  }
}
// 在正式出口外面加一层记录，动作仍由正式函数完成。
const spy = (life, note) =>
  (life.hands = Object.fromEntries(
    Object.entries(hands).map(([key, fn]) => [
      key,
      (...a) => {
        note(key, ...a)
        return fn(...a)
      }
    ])
  ))

test('正前方看得见，身后、超距和墙后的静物不知道，走近后才发现', () => {
  // 朝院子里看，远处 15 仍在园内，中间也没有遮挡：看不见只能是因为太远。
  const inward = { ...lawn, yaw: 2 }
  for (const [yaw, r, seen] of [
    [0, 6, true],
    [0.7, 5, true],
    [Math.PI, 5, false],
    [2.2, 5, false],
    [0, 15, false]
  ]) {
    const w = yard({ from: inward })
    const g = w.place('纸团', yaw, r)
    // 在坡上落地后会滚一小段，停下的地方仍在这一档距离和方向里。
    const off = Math.abs(wrap(heading(w.d, g) - w.d.a - yaw))
    assert.ok(Math.abs(gap(w.d, g) - r) < 0.2 * r && off < 0.2, '落点偏了 ' + gap(w.d, g) + ' ' + off)
    w.life.q.sense.calm = Infinity
    w.step(1.5)
    assert.equal(w.known(g.id) >= 0.5, seen, yaw + ' ' + r)
  }
  // 同一个物件，猫自己走近并转过来以后就看见了。
  const w = yard({ from: inward })
  const g = w.place('纸团', 0, 15)
  const eye = { x: w.d.x, y: w.d.basis + 1.55, z: w.d.z }
  assert.ok(clearView(solid, eye, { x: g.x, y: g.y + 0.2, z: g.z }))
  w.life.q.sense.calm = Infinity
  w.step(1)
  assert.equal(w.known(g.id), 0)
  const near = ahead(w.d, w.d.a, 9)
  w.d.navigate(near.x, near.z, true, near.y)
  w.step(5)
  assert.ok(w.known(g.id) > 0.5)
})

test('视线被树干、院墙和拱桥挡住，细篱笆、矮盆和空地不挡', () => {
  const at = (x, z) => ({ x, y: point(x, z).y + 0.16, z })
  const from = (x, z) => ({ x, y: point(x, z).y + 1.55, z })
  const near = from(lawn.x, lawn.z),
    far = at(lawn.x + 3, lawn.z + 5)
  assert.ok(clearView([], near, far))
  const mid = [(near.x + far.x) / 2, (near.z + far.z) / 2]
  assert.ok(!clearView([[...mid, 0.7]], near, far), '树干')
  assert.ok(clearView([[...mid, 0.12]], near, far), '篱笆竹条')
  assert.ok(clearView([[...mid, 0.4]], near, far), '矮盆在半路')
  const behind = [far.x - 0.32 * (3 / 5.83) * 1.6, far.z - 0.32 * (5 / 5.83) * 1.6]
  assert.ok(!clearView([[...behind, 0.4]], near, far), '物件紧贴矮盆背后')
  // 正式场景的正屋。门外看不到屋后。
  assert.ok(!clearView(solid, from(3, -16), at(3, -32)), '正屋')
  // 桥面与桥洞上下两层互不可见。
  const deck = { x: 2.5, y: point(2.5, 0).y + 1.55, z: 0 }
  assert.ok(deck.y > 2 && !clearView([], deck, { x: 2.5, y: -1, z: 1.2 }), '桥面')
})

// 用给定的天气只推进感知，不走路。返回对这一件的记忆。
function sniffing(kind, yaw, r, weather, seconds = 3.5) {
  const w = yard(),
    { q } = w.life
  const g = w.place(kind, yaw, r)
  q.sense.calm = Infinity
  const air = { wind: 0, windX: 0, windZ: 0, rain: 0, snow: 0, night: 0, haze: 0, ...weather(g, w.d) }
  for (let i = 0; i < seconds * 120; i++) {
    q.seconds += DT
    perceive(q, w.d, air)
  }
  const t = w.trace(g.id)
  return { known: t.known, how: t.how, error: gap(t, g) }
}
test('气味绕过视线，顺风传得更远；睡着时闭眼，近处的气味仍能慢慢闻到', () => {
  const along = sign => (g, d) => {
    const a = heading(g, d)
    return { wind: 1, windX: sign * Math.sin(a), windZ: sign * Math.cos(a) }
  }
  const down = sniffing('鱼干', Math.PI, 9, along(1)),
    up = sniffing('鱼干', Math.PI, 5, along(-1))
  assert.ok(down.known > 0.5 && down.how === '闻到', JSON.stringify(down))
  assert.equal(up.known, 0, JSON.stringify(up))
  // 只知道大概在哪边，不会直接拿到准确坐标。
  assert.ok(down.error > 0.5 && down.error < 2.7)
  const w = yard()
  w.d.start('熟睡')
  const g = w.place('纸团', 0, 4)
  w.life.q.sense.calm = Infinity
  w.step(2)
  assert.equal(w.known(g.id), 0)
})

test('夜里和雾里看得近一些，会动的更显眼，气味和声音传得稍远，都不会突然变瞎', () => {
  const still = (sky, r) => sniffing('纸团', 0, r, () => sky, 1.5).known >= 0.5
  const night = { night: 1 },
    fog = { haze: 1 }
  for (const [sky, reach] of [
    [{}, 11.5],
    [night, 9],
    [fog, 6.8],
    [{ night: 1, haze: 1 }, 5.2]
  ]) {
    assert.ok(still(sky, reach), JSON.stringify(sky) + ' 看不到 ' + reach)
    if (sky.night || sky.haze) assert.ok(!still(sky, 11.5), JSON.stringify(sky) + ' 仍看得和白天一样远')
  }
  // 雾里看不清的鱼干，凭气味仍能发现。
  const nose = sniffing('鱼干', Math.PI, 6.5, () => fog)
  assert.ok(nose.known > 0.5 && nose.how === '闻到')
  assert.equal(sniffing('鱼干', Math.PI, 7.9, () => ({})).known, 0)
  const heard = (sky, r) => {
    const w = yard(),
      { q } = w.life
    const g = w.place('铜钱', Math.PI, r)
    q.sense.calm = Infinity
    const air = { wind: 0, windX: 0, windZ: 0, rain: 0, snow: 0, night: 0, haze: 0, ...sky }
    const beat = n => {
      for (let i = 0; i < n; i++) {
        q.seconds += DT
        perceive(q, w.d, air)
      }
    }
    beat(24)
    g.knock = { ...g.knock, n: g.knock.n + 1, v: 5 }
    beat(24)
    return w.known(g.id) > 0.5
  }
  assert.ok(heard({}, 10.5) && !heard({}, 12.6) && heard(night, 12.6))
})

test('落地有声：身后也会先转耳朵和眼睛，位置要看见后才准确', () => {
  const w = yard()
  const over = ahead(w.d, w.d.a + 2.75, 6)
  w.life.q.sense.calm = Infinity
  const g = w.toss('铜钱', 2.75, 6, { from: { ...over, y: over.y + 2.4 } })
  assert.ok(w.step(2, {}, () => g.knock.n))
  assert.equal(w.known(g.id), 0, '空中没有声音')
  w.step(0.2)
  const t = w.trace(g.id)
  assert.equal(t.how, '听见')
  assert.ok(w.known(g.id) > 0.5 && gap(t, g) > 0.4)
  w.step(0.15)
  assert.ok(Math.abs(w.d.interest.ear) > 0.3, '耳朵先转')
  assert.equal(w.life.q.task, null)
  w.life.q.sense.calm = 0
  assert.ok(w.step(14, {}, () => w.life.q.task?.stage === '动作'))
  assert.ok(gap(w.trace(g.id), g) < 1e-9)
})

test('手动时完全不受影响：同样的操作，有无物件逐步相同', () => {
  const play = gifts => {
    const w = yard({ auto: false }),
      rows = []
    if (gifts) {
      w.place('鱼干', 0, 3)
      assert.ok(w.toss('响豆', 0.5, 2))
      w.life.q.giftAt = -1
      assert.ok(w.toss('传球', -0.5, 4))
    }
    for (let i = 0; i < 40; i++) {
      w.step(0.1, i > 10 && i < 25 ? { x: 0.6, z: 0.5 } : {})
      const { p, x, z, yaw } = w.d.output({ ...w.d.lastBody }, 0)
      rows.push([
        x,
        z,
        yaw,
        w.d.id,
        p['head.turn'],
        p['earL.turn'],
        p['gaze.x'],
        p['gaze.y'],
        w.d.mood.focus.focus
      ])
    }
    assert.equal(w.life.q.sense.traces.length, 0)
    assert.equal(w.d.interest, null)
    assert.deepEqual(w.life.q.deeds, [])
    return rows
  }
  assert.deepEqual(play(true), play(false))
})

test('没有物件时感知不留任何状态', () => {
  const w = yard()
  w.step(4)
  const { calm, ...rest } = w.life.q.sense,
    { calm: none, ...fresh } = freshSense()
  assert.deepEqual(rest, fresh)
  assert.ok(calm > none)
})

test('小鱼干：看见、停下看一眼、走近、低头两口，嘴到了断口才少一截，食碗不动', () => {
  for (const yaw of [undefined, 0.4, 2, -1.2]) {
    const w = yard()
    const g = w.place('鱼干', 0.3, 5, { yaw })
    const { hunger } = w.life.q.needs
    const rows = []
    const own = w.life.present.bind(w.life)
    w.life.present = (k, pose) => {
      const before = { ...g }
      own(k, pose)
      if (g.left === before.left) return
      const mouth = ahead(pose, pose.yaw, lips.进食.ahead)
      rows.push({
        id: pose.id,
        t: pose.t,
        left: g.left,
        r: gap(mouth, biteAt(before, 0.5)),
        miss: neck('进食', pose, pose.yaw, meet('进食', before, pose)).miss
      })
    }
    assert.ok(
      w.step(16, {}, () => g.consumed),
      w.log.join()
    )
    order(w.log, '探物·察觉', '探物·张望', '探物·靠近', '探物·对准', '进食·进食')
    const [first, last] = rows,
      label = '朝向 ' + yaw + ' ' + JSON.stringify(rows)
    assert.equal(rows.length, 2, label)
    assert.ok(first.id === '进食' && first.t > 24.99 && first.t < 26 && first.left === 0.5, label)
    assert.ok(last.id === '进食' && last.t > 47.99 && last.t < 49 && last.left === 0, label)
    assert.ok(
      rows.every(v => v.r < 0.28 && v.miss < 0.12),
      label
    )
    assert.ok(w.life.q.needs.hunger < hunger - 0.1)
    assert.equal(w.life.q.helping, 1)
    assert.deepEqual(w.acts(g.id), ['察觉', '咬一口', '吃完'])
    w.step(3)
    assert.equal(w.life.q.task, null)
    assert.ok(!w.life.q.gifts.includes(g))
    assert.equal(w.life.q.wins.进食, undefined)
    assert.equal(w.life.q.recent.进食, undefined)
  }
})

test('真实落果：一口吃掉，只写 consumed，由果园在同一轮清走，走近时不会踢开', () => {
  const w = yard({ auto: false, sky: '金秋', air: { season: '秋' }, orchard: true })
  const { orchard } = w.environment.canopy.seasons,
    { q } = w.life
  const g = q.gifts.find(v => v.source === 'tree' && v.settled)
  assert.ok(typeof g.id === 'string' && g.id.startsWith('落果-'))
  const spot = [3.4, 4.2, 5]
    .flatMap(r => [0, 1, 2, 3, 4, 5].map(i => faceSpot(w.d, g, r, i)))
    .find(p => p && w.d.trail.line(p, faceSpot(w.d, g, 1.4, p.yaw), 0.05, true))
  w.d.reset(spot)
  const calls = []
  spy(w.life, key => calls.push(key))
  // 控制器自己写入的字段，与果园每轮刷新的分开看。
  for (const key of ['step', 'present']) {
    const own = w.life[key].bind(w.life)
    w.life[key] = (...a) => {
      const { consumed: _, ...before } = g
      own(...a)
      const { consumed, ...after } = g
      assert.deepEqual(after, before)
      assert.ok(typeof consumed === 'boolean')
    }
  }
  const from = { x: g.x, z: g.z }
  w.life.command('自主', w.k)
  let frame = 0
  assert.ok(
    w.step(20, {}, () => {
      if (!g.consumed) assert.ok(g.settled && gap(g, from) < 1e-9, '走近时踢开了')
      frame = w.life.q.task?.frame ?? frame
      return g.consumed
    }),
    w.log.join()
  )
  assert.ok(frame > 47.9 && frame < 49, '咬下的帧 ' + frame)
  assert.deepEqual(w.acts(g.id), ['察觉', '吃完'])
  assert.deepEqual(calls, [])
  w.step(0.02)
  assert.ok(!q.gifts.includes(g) && !orchard.fruit.some(f => f.id === g.id))
  assert.equal(q.gifts.length, orchard.fruit.filter(f => !f.gone).length, '其余的果子还由果园管')
})

test('走近时食物又被推走，不吃滚动中的，等它停下后按实际位置走过去', () => {
  const w = yard()
  const g = w.place('鱼干', 0, 4.5)
  const from = { x: g.x, z: g.z }
  let pushes = 0
  assert.ok(
    w.step(26, {}, () => {
      if (pushes < 3 && w.life.q.task?.stage === '靠近' && g.settled && gap(w.d, g) < 2.6) {
        pushes++
        assert.ok(pushOffer(w.life.q, g.id, { x: 5.2, y: 0.8, z: 1 }))
      }
      if (g.body) assert.equal(g.left, 1, '滚动中不能咬')
      return g.consumed
    }),
    w.log.join()
  )
  assert.equal(pushes, 3)
  assert.ok(gap(g, from) > 2.5 && gap(w.d, g) < 1.8, gap(g, from) + ' ' + gap(w.d, g))
})

test('中途消失的不凭空吃到；正要用的不能被收走', () => {
  const w = yard()
  const g = w.place('鱼干', 0, 5)
  assert.ok(w.step(6, {}, () => w.life.q.task?.stage === '靠近' && gap(w.d, g) < 3.6))
  const { hunger } = w.life.q.needs
  const { x, y, z } = g
  assert.equal(w.life.offer(w.k, { kind: '鱼干', x, y, z, id: g.id, back: true }), null, '已被小猫看上')
  clearOffers(w.life.q)
  w.step(6)
  assert.ok(w.log.includes('探物·找一找'), w.log.join())
  assert.equal(w.life.q.task, null)
  assert.ok(w.life.q.needs.hunger >= hunger)
  w.step(6)
  assert.equal(w.life.q.sense.traces.length, 0)
})

test('吃饱了只闻一闻留着，过一阵饿了再回来吃', () => {
  const w = yard()
  w.life.q.needs.hunger = 0.02
  const g = w.place('鱼干', 0, 4)
  assert.ok(w.step(16, {}, () => w.life.q.wins.探物))
  assert.ok(!g.consumed && w.life.q.message.includes('先留着'))
  assert.deepEqual(w.acts(g.id), ['察觉', '闻到跟前'])
  const seen = w.log.length
  w.step(20)
  assert.equal(w.log.length, seen, '不反复闻同一条')
  w.life.q.needs.hunger = 0.6
  w.step(40, {}, () => g.consumed)
  assert.ok(g.consumed)
})

test('响豆先避开再回头，闻过也留在原地；连续响几次后习惯，不再逃跑', () => {
  const w = yard()
  const g = w.toss('响豆', 0.9, 2.5)
  assert.ok(w.step(3, {}, () => g.knock.n))
  const from = gap(w.d, g)
  let far = 0
  w.step(8, {}, () => {
    far = Math.max(far, gap(w.d, g))
    return w.life.q.task?.stage === '回看' && w.life.q.task.looked != null
  })
  order(w.log, '探物·受惊', '探物·躲开', '探物·回看')
  assert.ok(far > from + 1.5, '逃开 ' + far)
  assert.ok(Math.abs(wrap(heading(w.d, g) - w.d.a)) < 0.2, '回头看向声源')
  w.step(20, {}, () => !w.life.q.task)
  assert.ok(!g.consumed && !g.leave && !g.held && w.life.q.gifts.includes(g), '响豆仍在')
  let runs = 0
  for (let i = 2; i < 8; i++) {
    w.step(9)
    w.life.q.gifts.length = 0
    w.log.length = 0
    assert.ok(w.toss('响豆', 0.9, 2.5))
    w.step(2.4)
    runs += +w.log.includes('探物·受惊')
  }
  assert.ok(runs >= 1 && runs <= 3, '后来还跑了 ' + runs)
})

test('刚开场时空中的响豆还没出声，不会受惊；真的落地才吓一跳，太远则听不见', () => {
  for (const delay of [0, 25, 58, 200])
    for (const [range, heard] of [
      [4, true],
      [21, false]
    ]) {
      const w = yard({ auto: false })
      w.life.begin(96, true)
      w.life.policy = () => '等候'
      w.step(delay / 120)
      const over = ahead(w.d, w.d.a + Math.PI, range)
      const g = w.toss('响豆', Math.PI, range, { from: { ...over, y: over.y + 2.8 } })
      const label = delay + ' 步 距离 ' + range
      assert.ok(
        w.step(2, {}, () => {
          if (!g.knock.n) assert.ok(!w.log.length && !w.life.q.sense.focus, label + ' 空中 ' + w.log.join())
          return g.knock.n
        })
      )
      w.step(0.25)
      assert.equal(w.log.includes('探物·受惊'), heard, label + ' 落地')
    }
})

test('几样同时落下：先躲响声，再逐个处理，中间有间歇，眼神不来回跳', () => {
  const w = yard()
  const things = [
    ['纸团', 0.5, 5],
    ['鱼干', -0.4, 5],
    ['响豆', 1.1, 3],
    ['铜钱', 0, 7]
  ].map(([kind, yaw, r]) => {
    w.life.q.giftAt = -1
    return w.toss(kind, yaw, r)
  })
  assert.ok(things.every(Boolean))
  const [paper, fish, bean, coin] = things
  let changes = 0,
    focus = null,
    turned = 0,
    prev = 0
  w.step(75, {}, () => {
    const now = w.life.q.sense.focus
    if (now !== focus && now != null) changes++
    focus = now
    const turn = w.d.interest ? w.d.interest.turn * w.d.interest.w : 0
    turned = Math.max(turned, Math.abs(turn - prev))
    prev = turn
    return w.life.q.wins.探物 >= 4 && !w.life.q.task
  })
  assert.ok(w.log.indexOf('探物·受惊') < 3, w.log.slice(0, 4).join())
  // 吃掉的和收走的不见了，拨过的和响过的留在院子里。
  assert.ok(w.acts(fish.id).includes('吃完') && w.acts(coin.id).includes('铜钱归位'), w.acts().join())
  assert.ok(w.acts(paper.id).includes('拨开') && w.acts(bean.id).includes('受惊'), w.acts().join())
  assert.deepEqual(w.life.q.gifts, [paper, bean])
  assert.equal(w.life.q.wins.探物, 4)
  assert.ok(changes < 26, '视线换了 ' + changes + ' 次')
  assert.ok(turned < 1.6, '头部单步 ' + turned)
})

test('铜钱要先凑到跟前闻过才引起；动作库没有闻闻和新花样时用叼起和引金', () => {
  const older = { ...lib, 引金: loadClip('legacy', '引金-64帧') }
  for (const id of ['闻闻', '翻金', '聚金', '歪头', '受惊', '雀跃', '舔爪']) delete older[id]
  for (const [motions, sniff, last] of [
    [lib, '闻闻', 132],
    [older, '叼起', 64]
  ]) {
    const w = yard({ motions })
    const g = w.place('铜钱', 0.3, 4)
    let asked = 0
    spy(w.life, key => key === 'coinAct' && asked++)
    let touched = null,
      frame = 0
    assert.ok(
      w.step(24, {}, () => {
        const a = w.life.q.task
        if (a?.clip === sniff && a.contact) touched ??= a.frame
        if (a?.coin && !g.taken && a.marker === 0) assert.ok(w.life.q.gifts.includes(g), '还没入场不能消失')
        if (a?.coin && g.taken && !frame) frame = a.frame
        return !w.life.q.gifts.includes(g)
      }),
      w.log.join()
    )
    order(w.log, '探物·靠近', '探物·' + sniff, '引金·引金')
    assert.ok(
      sniff === '闻闻' ? touched >= 47 && touched <= 51 : touched >= 20 && touched < 21,
      '接触帧 ' + touched
    )
    assert.ok(frame >= 15 && frame < 16, '入场帧 ' + frame)
    assert.equal(w.k.d.lib.引金.end, last)
    assert.ok(gap(w.d, g) < 1.75)
    assert.equal(asked, 1)
    assert.equal(w.life.q.coin, '引金')
    assert.equal(w.life.start().coin, '引金')
    assert.deepEqual(w.acts(g.id), ['察觉', '闻到跟前', '铜钱入场', '铜钱归位'])
  }
})

test('闻闻有两次凑鼻，接触算在靠近的第二次；旧的单次标记和没有标记的动作照旧', () => {
  const at = sniffFrame(lib.闻闻)
  assert.ok(at >= 47 && at <= 51, '第二次停顿内 ' + at)
  assert.equal(sniffFrame({ end: 60, markers: [[22, '闻到']] }), 22)
  assert.equal(sniffFrame({ end: 60 }), 27)
})

test('从起步占用到结束，拍打、打断和受惊前都会放开；树果从不占用', () => {
  const watch = w => {
    const rows = []
    const find = id => w.life.q.gifts.find(g => g.id === id)
    spy(w.life, (key, q, id, arg) => {
      const g = find(id)
      if (key === 'holdOffer') {
        assert.notEqual(g.held, arg, '重复占用或放开')
        rows.push([arg, q.task?.stage])
      } else if (key === 'consumeOffer' && !arg) assert.ok(!g.held, '吃完前先放开')
      else if (key === 'pushOffer') {
        assert.ok(!g.held, '拍之前先放开')
        rows.push('拍')
      }
    })
    return rows
  }
  const w = yard()
  const rows = watch(w)
  const g = w.place('纸团', 0.2, 5)
  assert.ok(w.step(9, {}, () => w.life.q.task?.stage === '靠近'))
  assert.ok(g.held, '走过去时已经占用')
  assert.ok(w.step(20, {}, () => !w.life.q.task))
  assert.ok(rows.includes('拍'))
  assert.equal(g.held, false)
  const u = yard()
  watch(u)
  const f = u.place('鱼干', 0.2, 5)
  assert.ok(u.step(9, {}, () => u.life.q.task?.stage === '靠近'))
  assert.ok(f.held)
  u.life.command('停下', u.k)
  assert.equal(f.held, false)
  const v = yard()
  watch(v)
  const h = v.place('鱼干', 0.2, 6)
  assert.ok(v.step(9, {}, () => v.life.q.task?.stage === '靠近'))
  assert.ok(h.held)
  assert.ok(v.toss('响豆', 0.6, 2.4))
  v.step(2.5, {}, () => v.log.includes('探物·受惊'))
  assert.ok(v.log.includes('探物·受惊'))
  assert.equal(h.held, false)
})

test('咬过一口的鱼干再来只剩一口；每次碰撞算一声，撞得重传得远，停稳本身没有声音', () => {
  const w = yard()
  const g = w.place('鱼干', 0.2, 4)
  assert.ok(consumeOffer(w.life.q, g.id, 0.5))
  const { hunger } = w.life.q.needs
  const bites = []
  spy(w.life, (key, q, id, left) => key === 'consumeOffer' && bites.push(left))
  assert.ok(w.step(16, {}, () => g.consumed))
  assert.deepEqual(bites, [0])
  assert.ok(Math.abs(hunger - w.life.q.needs.hunger - 0.12) < 0.05)
  const heard = (v, r) => {
    const u = yard()
    const o = u.place('铜钱', Math.PI, r)
    u.life.q.sense.calm = Infinity
    u.step(0.5)
    assert.equal(u.known(o.id), 0)
    // 停稳与否的切换不算声音。
    o.settled = false
    u.step(0.2)
    o.settled = true
    u.step(0.2)
    assert.equal(u.known(o.id), 0)
    if (v) o.knock = { n: o.knock.n + 1, v, on: '石', at: u.life.q.seconds }
    u.step(0.2)
    return u.known(o.id) > 0.5
  }
  assert.ok(!heard(0, 4) && heard(5, 9) && !heard(0.4, 9) && heard(0.4, 4))
})

test('铜钱花样轮换：首次引金，之后不连着重样，随起点保存，每枚只收一次', () => {
  const w = yard({ seed: 23 })
  const acts = []
  for (let i = 0; i < 5; i++) {
    const g = w.place('铜钱', 0.2, 3.4)
    assert.ok(
      w.step(40, {}, () => !w.life.q.gifts.includes(g) && !w.life.q.task),
      w.log.join()
    )
    acts.push(w.life.q.coin)
    assert.equal(w.life.start().coin, w.life.q.coin)
    assert.equal(w.life.start().coins, i + 1)
    assert.equal(w.acts(g.id).filter(v => v === '铜钱归位').length, 1)
    w.life.q.sense.habit = {}
    // 每轮都从开阔的草地开始，免得越走越靠近边角。
    w.d.reset(lawn)
  }
  assert.equal(acts[0], '引金')
  assert.ok(
    acts.every((v, i) => v !== acts[i - 1]),
    acts.join()
  )
  assert.equal(new Set(acts).size, coinActs.length)
  assert.deepEqual(
    w.log.filter(v => v.startsWith('引金')),
    acts.map(v => '引金·' + v)
  )
})

test('传球与衔回接手空中同一只球，不另抛一只，每步只走一次；掉进水里的不追', () => {
  for (const kind of ['传球', '衔回']) {
    const w = yard()
    const g = w.toss(kind, 0.2, 5),
      { ball } = g
    let relayed = null,
      age = 0
    w.step(30, {}, () => {
      relayed ??= w.life.q.toy
      const step = ball.age - age
      age = ball.age
      assert.ok(step < DT + 1e-9, '同一步走了两次 ' + step)
      if (ball.body && !ball.carried) assert.ok(Math.abs(step - DT) < 1e-9, '空中停了一步')
      return relayed && !w.life.q.task
    })
    assert.equal(relayed, ball, kind)
    assert.ok(w.life.q.gifts.includes(g) && g.ball === ball && !g.consumed, '玩完球还在院子里')
    assert.equal((w.life.q.wins.传球 || 0) + (w.life.q.wins.衔回 || 0), 1, w.log.join())
    assert.ok(Math.abs(g.lift) < 0.35 && Math.abs(g.x - ball.x) + Math.abs(g.z - ball.z) < 1e-9)
    const acts = w.acts(g.id)
    assert.deepEqual(acts, acts.includes('拍回') ? ['接球', '拍回'] : ['接球', '衔起', '放下'])
  }
  const w = yard({ from: { x: -7.4, z: 12.4, yaw: Math.PI } })
  const wet = { x: -7.4, y: -1, z: 5.4 }
  const g = w.life.offer(w.k, { kind: '传球', ...wet, from: { x: -7.4, y: 1.6, z: 10.8 }, power: 0.4 })
  w.step(9)
  assert.ok(g.wet && !w.life.q.toy && !w.life.q.wins.传球 && w.d.id !== '游泳', w.log.join())
})

test('玩家点的事、正在吃喝和玩耍都不被物件打断；接管后五秒内不分心', () => {
  const w = yard()
  w.life.command('引金', w.k)
  w.place('鱼干', 0, 3)
  assert.ok(w.step(6.5, {}, () => w.life.q.wins.引金))
  assert.ok(w.life.q.wins.引金 === 1 && !w.log.some(v => v.startsWith('探物')))
  const u = yard()
  u.life.policy = () => '进食'
  u.d.reset(5)
  u.life.q.wait = 0
  assert.ok(u.step(20, {}, () => u.life.q.task?.stage === '动作'))
  u.place('纸团', 0.5, 2.4)
  u.step(2)
  assert.equal(u.life.q.task?.id ?? '进食', '进食')
  assert.equal(u.life.q.task?.gift, undefined)
  const v = yard()
  const g = v.place('鱼干', 0, 5)
  v.step(4, {}, () => v.life.q.task?.stage === '靠近')
  v.step(0.1, { x: 0.7, z: 0 })
  assert.equal(v.life.q.task, null)
  v.step(4.5)
  assert.equal(v.life.q.task, null)
  assert.ok(!g.consumed)
  v.step(16, {}, () => g.consumed)
  assert.ok(g.consumed, '之后仍会自己回来')
})

test('存档可以停在任何一步，恢复后逐步一致，记忆有上限', () => {
  const w = yard()
  for (let i = 0; i < 4; i++) w.place('鱼干', i * 1.4, 3 + i)
  // 院子里最多九件，更多的只能是树果。编号带来源，投放方不会去碰它们。
  for (let i = 0; i < 36; i++) {
    const p = ahead(w.d, i * 0.4, 3 + (i % 9))
    w.life.q.gifts.push({ id: '落果-' + i, kind: '落果', source: 'tree', ...p, age: 5, settled: true })
  }
  w.step(3)
  assert.ok(w.life.q.sense.traces.length <= 16)
  const saved = structuredClone({
    life: w.life.save(),
    d: { ...w.d, lib: 0, trail: 0, solid: 0, mood: 0, motor: 0, plants: 0, event: 0, onInput: 0 }
  })
  assert.ok(saved.life.sense.traces.length && saved.life.gifts.length)
  const run = () => {
    const q = structuredClone(saved.life),
      rows = []
    w.life.restore(q)
    for (let i = 0; i < 30; i++) {
      w.life.q.seconds += 0.1
      w.life.q.sense.beat = 11
      perceive(w.life.q, { ...w.d, x: saved.d.x, z: saved.d.z, a: saved.d.a + i * 0.2 }, w.environment.air)
      rows.push(structuredClone(w.life.q.sense))
    }
    return rows
  }
  assert.deepEqual(run(), run())
  w.life.restore({
    needs: { ...w.life.q.needs },
    auto: true,
    seconds: 3,
    recent: {},
    wins: {},
    ripples: [],
    turn: 1
  })
  assert.deepEqual(w.life.q.gifts, [])
  assert.equal(w.life.q.seed, null)
  assert.ok(Object.keys(kinds).length === 7)
})
