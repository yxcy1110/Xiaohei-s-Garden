// 探爪和踩奶：什么时候做，碰没碰到，怎么停下。
// 物件都经正式投放进场，由正式控制器走近和触碰，不直接改任务状态。
import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { wrap } from '#core/math.mjs'
import { lawn, lib, yard } from '#tests/support/yard.mjs'
import { count, garden } from '#tests/support/sound-garden.mjs'
import { copy } from '#tests/support/replay-garden.mjs'
import { bare, full, half, older, visitor } from '#tests/support/bowl-visit.mjs'
import { bareBowl, dining } from '#game/life/bowl.mjs'
import { chance, defaultSeed } from '#game/life/chance.mjs'
import { deeds } from '#game/life/deeds.mjs'
import { skills } from '#game/life/needs.mjs'
import { clearOffers } from '#game/life/offers.mjs'
import { softSpot } from '#game/life/knead.mjs'
import { canTap, taps, tapStand } from '#game/life/tap.mjs'
import { ahead, gap, heading, point } from '#game/life/targets.mjs'
import { groundAt } from '#game/world/terrain/ground.mjs'
import { locales, movable, water } from '#game/world/terrain/terrain.mjs'
import { checkMotion } from '#game/movement/library.mjs'
import { openOrigin, packOrigin } from '#game/replay/seek.mjs'

const until = (w, seconds, ok, keys) => w.step(seconds, keys, ok)
const doing =
  (w, id, frame = 0) =>
  () =>
    w.k.st.id === id && w.k.st.t >= frame
const at = d => [d.x, d.z, d.a]
const shift = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
// 第一回合会踩奶、或直接躺下的种子。
const seedFor = kneads =>
  Array.from({ length: 60 }, (_, i) => i + 1).find(s => chance(s, 1, 660) < 0.7 === kneads)
// 让自主的小猫这一轮决定午睡。
function sleepy(options = {}) {
  const w = yard({ seed: seedFor(true), ...options })
  w.life.policy = () => (w.napped ? '等候' : ((w.napped = true), '小憩'))
  return w
}

// ---- 探爪：自己发现 -------------------------------------------------------
test('第一次见到纸团：站到右爪正对处，探两下，每下只碰一次，再照旧拨开', () => {
  const w = yard()
  const g = w.place('纸团', 0.4, 2.6)
  assert.ok(until(w, 12, doing(w, '探爪')))
  assert.ok(canTap(g))
  const { d } = w,
    stand = at(d),
    start = { x: g.x, z: g.z }
  // 右爪在身体中线右侧，所以身体朝向物件左边一点。
  assert.ok(Math.abs(wrap(d.a - heading(d, g)) - tapStand(g.r).turn) < 0.16)
  const touched = []
  let knocks = g.knock.n
  while (w.k.st.id === '探爪') {
    const n = w.acts(g.id).length,
      was = { x: g.x, z: g.z }
    w.step()
    if (w.acts(g.id).length > n) touched.push([w.acts(g.id).at(-1), w.k.st.t, gap(was, start)])
    assert.ok(g.lift < 0.02, '贴着地滚，不弹起来')
  }
  assert.deepEqual(
    touched.map(([act]) => act),
    ['碰一碰', '碰一碰']
  )
  touched.forEach(([, t], i) => assert.ok(Math.abs(t - taps[i].at) < 0.21, '第几帧碰到 ' + t))
  assert.equal(touched[0][2], 0, '碰到之前纹丝不动')
  assert.ok(touched[1][2] > 0.03, '第一下就让开了一点')
  assert.ok(gap(g, start) > 0.1 && gap(g, start) < 0.6, '轻轻推开 ' + gap(g, start))
  assert.deepEqual(shift(at(d), stand), 0, '全程不挪脚')
  assert.equal(g.knock.n, knocks, '轻触不算撞地，自己不会被吓到')
  // 放心以后还是原来的玩法。
  assert.ok(until(w, 25, () => !w.life.q.task))
  const acts = w.acts(g.id)
  assert.deepEqual(acts.slice(0, 4), ['察觉', '碰一碰', '碰一碰', '拨开'])
  assert.ok(acts.every(a => deeds.includes(a)))
  assert.equal(w.life.q.message, '拨了拨纸团')
  assert.ok(!g.held)
})

test('熟悉了就不再试探：紧接着的第二团直接拨，隔几分钟又会小心', () => {
  const w = yard()
  const play = () => {
    const g = w.place('纸团', 0.3, 2.6)
    assert.ok(until(w, 40, () => w.acts(g.id).includes('拨开')))
    until(w, 25, () => !w.life.q.task)
    clearOffers(w.life.q)
    w.step(6)
    return w.acts(g.id).filter(a => a === '碰一碰').length
  }
  assert.equal(play(), 2)
  assert.equal(play(), 0)
  // 等习惯自然淡去。
  w.step(300)
  assert.equal(play(), 2)
})

test('爪子举起时纸团不见了：放下爪子找一找，不对着空地点', () => {
  for (const [frame, touches] of [
    [8, 0],
    [29, 1]
  ]) {
    const w = yard()
    const g = w.place('纸团', 0.4, 2.6)
    assert.ok(until(w, 12, doing(w, '探爪', frame)))
    clearOffers(w.life.q)
    let far = 0
    for (let i = 0; i < 60; i++) {
      w.step()
      if (w.k.st.id === '探爪') far = w.k.st.t
    }
    assert.ok(far < frame + 1, '马上停下 ' + far)
    assert.equal(w.d.id, '站立')
    assert.equal(w.acts(g.id).filter(a => a === '碰一碰').length, touches)
    assert.ok(until(w, 4, () => !w.life.q.task))
    assert.equal(w.life.q.message, '咦，不见了')
    assert.ok(!w.log.includes('探物·拨球'))
  }
})

test('探爪时响豆炸响照样先躲开，被移动、提起接管时立即放下爪子并放开纸团', () => {
  const scare = yard()
  scare.place('纸团', 0.4, 2.6)
  assert.ok(until(scare, 12, doing(scare, '探爪', 6)))
  scare.toss('响豆', -1.2, 2.4)
  assert.ok(until(scare, 3, () => scare.life.q.task?.kind === '响豆'))
  assert.ok(until(scare, 1, doing(scare, '受惊')))

  for (const [name, keys, grab] of [
    ['移动', { x: 0, z: 1 }],
    ['提起', {}, true]
  ]) {
    const w = yard()
    const g = w.place('纸团', 0.4, 2.6)
    assert.ok(until(w, 12, doing(w, '探爪', 12)))
    if (grab) w.k.s.active = true
    w.step(1 / HZ, keys)
    assert.notEqual(w.d.id, '探爪', name)
    assert.equal(w.life.q.task, null, name)
    assert.ok(!g.held, name)
    w.step(1, keys)
    assert.ok(!w.acts(g.id).includes('碰一碰'), name)
  }
})

test('原有的发现照旧：鱼干、响豆、铜钱和球都不改用探爪', () => {
  for (const [kind, act] of [
    ['鱼干', '咬一口'],
    ['响豆', '闻到跟前'],
    ['铜钱', '铜钱归位'],
    ['传球', '拍回']
  ]) {
    // 有的种子只远远看一眼响豆，换一个会走回去闻的。
    const w = yard({ seed: kind === '响豆' ? 3 : defaultSeed })
    w.life.q.needs.hunger = 0.6
    const g = w.toss(kind, 0.3, 2.8)
    until(w, 30, () => w.acts(g.id).includes(act))
    if (kind !== '响豆') assert.ok(w.acts(g.id).includes(act), kind)
    assert.ok(!w.log.some(s => s.endsWith('探爪')), kind)
  }
})

// ---- 探爪：玩家来点 -------------------------------------------------------
const led = options => yard({ auto: false, ...options })
test('玩家点探爪：面前的东西会自己凑近一两步真的碰到，也只碰两下', () => {
  for (const kind of ['纸团', '响豆', '衔回'])
    for (const yaw of [-0.9, 0, 0.9]) {
      const w = led()
      const g = w.place(kind, yaw, 1.6)
      assert.equal(w.d.request('探爪'), true)
      w.step()
      assert.ok(g.held && w.d.destination, '先凑近，期间不会踢开')
      assert.ok(until(w, 4, doing(w, '探爪')), kind + yaw)
      assert.ok(!g.held)
      assert.ok(until(w, 4, () => w.k.st.id === '站立'))
      w.step(0.1)
      // 毛线球在缓坡上可能碰一下就滚开了，那就不再伸第二下。
      const acts = w.acts(g.id)
      assert.ok(acts.every(a => a === '碰一碰') && acts.length <= 2, kind + yaw)
      assert.ok(acts.length === 2 || (kind === '衔回' && acts.length === 1), kind + yaw + acts)
      assert.equal(w.life.q.paw, null)
      assert.equal(w.life.q.task, null)
      // 录制只记玩家的一次点选，自己走的那几步不算。
      assert.deepEqual(
        w.events.filter(([tag]) => tag !== 'offer'),
        [['act', '探爪']]
      )
    }
})

test('近处没有东西、东西在身后或太远时，原地比划一下，不走动也不隔空推东西', () => {
  for (const [yaw, r] of [
    [null, 0],
    [Math.PI, 1.6],
    [0, 3.2]
  ]) {
    const w = led()
    const g = yaw == null ? null : w.place('纸团', yaw, r),
      was = g && { x: g.x, z: g.z },
      stand = at(w.d)
    w.d.request('探爪')
    assert.ok(until(w, 0.2, doing(w, '探爪')))
    assert.ok(until(w, 4, () => w.k.st.id === '站立'))
    assert.equal(shift(at(w.d), stand), 0)
    assert.deepEqual(w.life.q.deeds, [])
    if (g) assert.equal(gap(g, was), 0)
  }
})

test('重复点同一个按钮不重来也不排队；点别的动作、走开或被提起都马上让位', () => {
  for (const id of ['探爪', '踩奶']) {
    const w = led()
    w.d.request(id)
    assert.ok(until(w, 1, doing(w, id, 10)))
    for (let i = 0; i < 5; i++) {
      w.d.request(id)
      w.step(0.05)
    }
    assert.ok(w.k.st.id === id && w.k.st.t > 15, id + ' 没有从头再来')
    assert.ok(until(w, 6, () => w.k.st.id === '站立'))
    w.step(0.5)
    assert.equal(w.k.st.id, '站立', id + ' 没有排第二遍')

    for (const [name, act, keys = {}] of [
      ['跳跃', w => w.d.request('跳跃')],
      ['坐下', w => w.d.request('坐下')],
      ['点地面', w => w.d.point(w.d.x + 3, w.d.z, false, w.d.basis)],
      ['移动', () => {}, { x: 1, z: 0 }],
      ['玩法', w => w.life.command('引金', w.k)],
      ['提起', w => (w.k.s.active = true)]
    ]) {
      const w = led()
      w.d.request(id)
      assert.ok(until(w, 1, doing(w, id, 14)))
      act(w)
      w.step(1 / HZ, keys)
      assert.notEqual(w.d.id, id, id + ' 遇到 ' + name)
      if (name === '跳跃' || name === '坐下')
        assert.ok(
          until(w, 0.5, () => w.d.id === name),
          name
        )
    }
  }
  // 凑近的途中也一样，而且一定放开占着的东西。
  for (const act of [w => w.d.request('坐下'), w => w.d.point(w.d.x - 3, w.d.z, false, w.d.basis)]) {
    const w = led()
    const g = w.place('纸团', 0, 1.9)
    w.d.request('探爪')
    w.step(0.2)
    assert.ok(g.held)
    act(w)
    w.step(4)
    assert.ok(!g.held && !w.life.q.paw)
    assert.deepEqual(w.acts(g.id), [])
  }
})

test('坐着、趴着时先起身再做，也会凑近；编辑器里试演只播原动作', () => {
  for (const [down, lie, up] of [
    ['坐下', '坐姿', '起身'],
    ['伏地', '趴下', '撑起']
  ])
    for (const id of ['探爪', '踩奶']) {
      const w = led()
      w.d.request(down)
      assert.ok(until(w, 4, doing(w, lie)))
      const g = w.place('纸团', 0, 1.7),
        seen = []
      w.d.request(id)
      until(w, 7, () => {
        if (seen.at(-1) !== w.k.st.id) seen.push(w.k.st.id)
        return w.k.st.id === '站立' && seen.includes(id)
      })
      assert.ok(seen.indexOf(up) >= 0 && seen.indexOf(up) < seen.indexOf(id), seen.join(' '))
      assert.deepEqual(w.acts(g.id), id === '探爪' ? ['碰一碰', '碰一碰'] : [])
    }
  const w = led()
  const g = w.place('纸团', 0, 1.6),
    stand = at(w.d)
  w.d.demo = { id: '探爪', time: 0, stage: 0 }
  w.d.pending = '探爪'
  w.step(1)
  assert.equal(shift(at(w.d), stand), 0)
  assert.ok(!g.held)
})

test('编辑器里挪动标记，两次触碰跟着新时刻走', () => {
  const clip = structuredClone(lib.探爪),
    moved = { 一点: 25, 二点: 44 }
  clip.markers = clip.markers.map(([t, name]) => [moved[name] ?? t, name]).sort((a, b) => a[0] - b[0])
  const w = led({ motions: { ...lib, 探爪: checkMotion(lib, '探爪', clip) } })
  const g = w.place('纸团', 0, 1.6),
    frames = []
  w.d.request('探爪')
  until(w, 6, () => {
    if (w.acts(g.id).length > frames.length) frames.push(w.k.st.t)
    return frames.length > 1
  })
  assert.ok(Math.abs(frames[0] - 25) < 0.3 && Math.abs(frames[1] - 44) < 0.3, String(frames))
})

// ---- 踩奶 -----------------------------------------------------------------
test('自主午睡前在松软草地上踩一踩，再原地躺下睡着，脚下不挪', () => {
  const w = sleepy()
  assert.ok(softSpot(w.d, w.environment.air))
  assert.ok(until(w, 12, doing(w, '踩奶')))
  const stand = at(w.d)
  assert.ok(until(w, 20, doing(w, '熟睡')))
  assert.equal(shift(at(w.d), stand), 0)
  assert.deepEqual(w.log, ['小憩·踩奶', '小憩·入睡'])
  assert.ok(until(w, 40, () => !w.life.q.task))
  assert.equal(w.life.q.wins.小憩, 1)
  assert.equal(w.log.filter(s => s === '小憩·踩奶').length, 1)
})

test('不是每次都踩；玩家点的小憩、石板、坡上、湿草地和雨雪里都直接躺下或另找地方', () => {
  const straight = (w, name) => {
    until(w, 40, () => ['入睡', '踩奶'].includes(w.k.st.id))
    assert.equal(w.k.st.id, '入睡', name)
  }
  straight(sleepy({ seed: seedFor(false) }), '这次没兴致')
  const asked = led({ seed: seedFor(true) })
  asked.life.command('小憩', asked.k)
  straight(asked, '玩家点的')
  straight(sleepy({ sky: '山雨' }), '下雨')
  // 雨停了，草还没干。
  const damp = sleepy({ sky: '山雨' })
  damp.environment.air.change({ preset: '晴夏', cycle: false }, false)
  damp.napped = true
  assert.ok(until(damp, 60, () => damp.environment.air.rain < 0.05))
  assert.ok(damp.environment.air.wetness > 0.2, '还湿着 ' + damp.environment.air.wetness)
  damp.napped = false
  straight(damp, '草还湿着')

  // 从全园取样，规则只看脚下真实的地面和高差。
  const w = yard()
  const { air } = w.environment
  let soft = 0,
    other = 0
  for (let i = 0; i < 4000; i++) {
    const x = 60 * (chance(5, i, 1) - 0.5),
      z = 70 * (chance(5, i, 2) - 0.5),
      a = 6.28 * chance(5, i, 3)
    const { y } = point(x, z)
    if (!movable(x, z) || y < water) continue
    const d = { x, z, a, basis: y }
    if (!softSpot(d, air)) {
      other++
      continue
    }
    soft++
    for (const r of [0.75, 0, -0.75]) {
      const p = ahead(d, a, r)
      assert.equal(groundAt(p.x, y, p.z, air), '草')
      assert.ok(Math.abs(p.y - y) < 0.14)
    }
  }
  assert.ok(soft > 200 && other > 200, soft + ' ' + other)
  assert.ok(
    !softSpot(
      { ...w.d, x: locales[0].x, z: locales[0].z, a: 0, basis: point(locales[0].x, locales[0].z).y },
      { snowPack: 1 }
    )
  )
})

test('踩到一半下起雨来，就近躲到檐下再睡，不接着踩', () => {
  const w = sleepy()
  assert.ok(until(w, 12, doing(w, '踩奶', 30)))
  w.environment.air.change({ preset: '山雨', cycle: false }, true)
  assert.ok(until(w, 1, () => w.d.id !== '踩奶'))
  assert.ok(until(w, 60, doing(w, '熟睡')))
  assert.equal(w.log.filter(s => s === '小憩·踩奶').length, 1)
  assert.ok(gap(w.d, lawn) > 3, '换了地方')
})

test('水里不踩奶：游泳时不接受，站在浅水里会说明原因，上岸后可以', () => {
  // 找一处站得住的浅水。
  let wet = null
  for (let i = 0; i < 20000 && !wet; i++) {
    const x = 60 * (chance(9, i, 1) - 0.5),
      z = 70 * (chance(9, i, 2) - 0.5),
      { y } = point(x, z)
    if (movable(x, z) && y < water - 0.02 && y > water - 0.12) wet = { x, z, yaw: 0 }
  }
  const w = led({ from: wet })
  assert.equal(w.d.id, '站立')
  assert.equal(groundAt(w.d.x, w.d.basis, w.d.z, w.environment.air), '水')
  w.d.request('踩奶')
  w.step(0.3)
  assert.equal(w.d.id, '站立')
  assert.equal(w.life.q.message, '到干一点的地方再踩')
  w.d.reset(lawn)
  w.d.request('踩奶')
  assert.ok(until(w, 0.5, doing(w, '踩奶')))

  const swim = led({ from: 8 })
  if (swim.d.id === '游泳') assert.equal(swim.d.request('踩奶'), false)
})

// ---- 旧记录、存档 ---------------------------------------------------------
test('以前的一天不会忽然学会新动作：开头没有编号时，和没有这两段动作的库逐步相同', () => {
  const bare = { ...lib }
  delete bare.探爪
  delete bare.踩奶
  const day = motions => {
    const w = yard({ motions, seed: seedFor(true) })
    const { skills: learnt, ...old } = w.life.start()
    assert.equal(learnt, skills)
    w.life.reset(old)
    assert.equal(w.life.q.skills, 0)
    assert.ok(!('skills' in w.life.start()), '旧的开头不多出字段')
    w.life.command('自主', w.k)
    const g = w.place('纸团', 0.4, 2.6),
      path = []
    w.life.policy = () => '小憩'
    for (let i = 0; i < 45 * 4; i++) {
      w.step(0.25)
      path.push([w.d.id, w.d.t, ...at(w.d), g.x, g.z, w.life.q.message])
    }
    return { path, log: w.log }
  }
  const a = day(lib),
    b = day(bare)
  assert.deepEqual(a, b)
  assert.ok(a.log.includes('探物·拨球') && a.log.includes('小憩·入睡'))
  // 0.5 的开头连种子也没有。
  const w = yard()
  w.life.reset({ auto: true, needs: w.life.q.needs, turn: 3 })
  assert.equal(w.life.q.skills, 0)
  w.life.reset({ ...w.life.start(), seed: 4, skills: -2 })
  assert.equal(w.life.q.skills, 0)
  w.life.begin(4)
  assert.equal(w.life.q.skills, skills)
})

test('存档停在凑近、触碰或踩奶的任何一步，写成文件再读回都逐步相同', () => {
  const twin = (make, moments) => {
    for (const ready of moments) {
      const run = () => {
        const w = make()
        assert.ok(until(w, 14, ready(w)))
        return w
      }
      const a = run(),
        b = run()
      b.life.restore(JSON.parse(JSON.stringify(b.life.save())))
      for (let i = 0; i < 4 * HZ; i++) {
        a.step()
        b.step()
        assert.deepEqual([b.d.id, b.d.t, ...at(b.d)], [a.d.id, a.d.t, ...at(a.d)])
      }
      assert.deepEqual(JSON.parse(JSON.stringify(b.life.q)), JSON.parse(JSON.stringify(a.life.q)))
    }
  }
  const found = () => {
    const w = yard()
    w.place('纸团', 0.4, 2.6)
    return w
  }
  twin(
    found,
    [10, 24, 33].map(t => w => doing(w, '探爪', t))
  )
  const asked = () => {
    const w = led()
    w.place('纸团', 0, 1.8)
    w.d.request('探爪')
    return w
  }
  twin(asked, [w => () => !!w.life.q.paw?.age, w => doing(w, '探爪', 24)])
  twin(sleepy, [w => doing(w, '踩奶', 50)])
  // 0.6 早先的存档没有这几项。
  const w = yard()
  const old = w.life.save()
  delete old.skills
  delete old.paw
  w.life.restore(old)
  assert.equal(w.life.q.skills, 0)
  assert.equal(w.life.q.paw, null)
  w.step(1)
})

// ---- 和小碗、录像一起 -----------------------------------------------------
test('起点同时带着小碗和学会的动作，换地点都不变，缺哪一项只补哪一项', () => {
  const { life, environment } = yard({ seed: 4 })
  life.q.bowl = { ...half }
  const start = copy(life.start())
  assert.deepEqual([start.skills, start.bowl], [skills, half])
  life.reset(start)
  assert.deepEqual(copy(life.start()), start)
  environment.reset()
  assert.deepEqual(copy(life.start()), start)

  const { skills: learnt, ...unlearnt } = start,
    { bowl, ...unfed } = start
  life.reset(unlearnt)
  assert.deepEqual([life.q.skills, life.q.bowl], [0, bowl])
  life.reset(unfed)
  assert.deepEqual([life.q.skills, life.q.bowl], [learnt, full])
  // 两组改动以前的存档，两样都没有。
  life.reset(start)
  const old = life.save()
  for (const key of ['skills', 'paw', 'bowl']) delete old[key]
  life.restore({ ...old, helping: 0.4 })
  assert.deepEqual([life.q.skills, life.q.paw, life.q.bowl], [0, null, { left: 0.4, cool: 0 }])
})

test('小碗空着时照样吃地上的鱼干，也照样先试探纸团，两样都不动那只碗', () => {
  const w = yard()
  const { q } = w.life
  q.needs.hunger = 0.7
  q.bowl = { ...bare }
  const fish = w.place('鱼干', 0.3, 2.4),
    paper = w.place('纸团', -0.6, 2.8),
    from = q.seconds
  // 咬鱼干时任务也叫进食，只有不带物件的才是去吃碗里的。
  const soon = (seconds, id, act) =>
    until(w, seconds, () => {
      assert.ok(!dining(q.task), '去了空碗那边')
      return w.acts(id).includes(act)
    })
  assert.ok(soon(30, fish.id, '吃完'))
  assert.ok(q.needs.hunger < 0.5, '鱼干管饱 ' + q.needs.hunger)
  assert.ok(soon(40, paper.id, '拨开'))
  assert.equal(w.acts(paper.id).filter(a => a === '碰一碰').length, 2)
  assert.equal(w.acts(fish.id).filter(a => a === '碰一碰').length, 0)
  assert.equal(q.bowl.left, 0)
  assert.ok(Math.abs(q.bowl.cool - (bare.cool - (q.seconds - from))) < 1e-6, '离添饭的时间照常走')
})

test('探爪和吃饭互相改主意：放开纸团，剩饭不多不少', () => {
  for (const [bowl, wait] of [
    [full, w => () => w.life.q.paw?.issued == null && w.life.q.paw?.tries],
    [half, w => doing(w, '探爪', 14)],
    [bare, w => () => w.life.q.paw?.tries],
    [bare, w => doing(w, '探爪', 14)]
  ]) {
    const w = led()
    const { q } = w.life
    const g = w.place('纸团', 0, 1.8)
    q.bowl = { ...bowl }
    w.d.request('探爪')
    assert.ok(until(w, 4, wait(w)))
    assert.equal(w.life.command('进食', w.k), true)
    assert.ok(!g.held && w.d.id !== '探爪', '当时就放开')
    assert.equal(q.task?.id, bowl.left ? '进食' : undefined)
    if (!bowl.left) assert.equal(q.message, bareBowl)
    w.step()
    assert.equal(q.paw, null)
    w.step(2)
    assert.deepEqual(w.acts(g.id), [], '爪子没有接着点')
    assert.equal(q.bowl.left, bowl.left)
  }
  // 吃了一口又被叫去探爪。
  const w = led({ from: 5 })
  const { q } = w.life
  assert.equal(w.life.command('进食', w.k), true)
  assert.ok(until(w, 40, () => q.bowl.left === 0.5))
  const { hunger } = q.needs
  w.d.request('探爪')
  assert.ok(until(w, 2, doing(w, '探爪')))
  assert.ok(until(w, 4, () => w.k.st.id === '站立'))
  assert.equal(q.bowl.left, 0.5, '第二口没有隔空落下')
  assert.ok(q.needs.hunger >= hunger && !q.wins.进食)
  w.step()
  assert.equal(q.paw, null)
})

// 这一轮以前的 0.6 记录：有整个场景，但没有记动作编号和小碗。
const early = run => {
  const old = copy(run),
    row = openOrigin(old.origin)
  for (const key of ['skills', 'paw', 'bowl']) {
    delete row.scene.life[key]
    delete old.start.life[key]
  }
  old.origin = packOrigin(row)
  return old
}
// 只用骨架，院子、感官、碰触和录制都是正式的。
function visiting() {
  const g = visitor()
  g.k.s.toggle(false)
  g.k.s.mix = 0
  g.step(10)
  g.touches = () => g.life.q.deeds.filter(e => e.act === '碰一碰').length
  return g
}

test('看完、停下或接管任何年代的录像，自己的小碗和学会的动作都回来，还会照样试探', async () => {
  const g = visiting()
  const { life, tape, put, mine } = g
  put(full)
  const now = g.film(16)
  for (const [name, run, learnt] of [
    ['这一版', now, skills],
    ['早先的 0.6', early(now), 0],
    ['0.5', older(now), 0]
  ])
    for (const [here, takeOver] of [
      [half, false],
      [bare, true]
    ]) {
      const label = [name, takeOver ? '接管' : '停下'].join(' ')
      put(here)
      g.watch(run, 8, takeOver, () => {
        assert.equal(life.q.skills, learnt, label + '：录像里')
        assert.equal(life.q.bowl.left, 1, label + '：录像里的碗')
      })
      assert.equal(life.q.skills, skills, label)
      mine(here, label)
      tape.play()
      await tape.seek(12)
      await tape.seek(3)
      assert.equal(life.q.skills, learnt, label + '：拖动后')
      tape.stop(false)
      assert.equal(life.q.skills, skills, label + '：拖动后停下')
      mine(here, label + '：拖动后停下')
    }
  // 刚看完 0.5 的录像，真的扔一团纸给它。
  g.offer('纸团', g.near(2.2, 0.4))
  g.until('试探', () => g.touches() === 2)
  g.until('拨开', q => q.deeds.some(e => e.act === '拨开'))
  assert.equal(g.touches(), 2)
  assert.equal(life.q.bowl.left, 0)
})

test('早先的 0.6 录像里见到纸团仍是直接拨，没有一处要校正', () => {
  const g = visiting()
  const { life, tape } = g
  const swatted = q => q.deeds.some(e => e.act === '拨开')
  // 那时的小猫还不会。
  life.q.skills = 0
  const run = early(g.film(swatted, () => g.offer('纸团', g.near(2.2, 0.4))))
  life.q.skills = skills
  g.watch(run, run.steps, false, () => {
    assert.ok(swatted(life.q))
    assert.equal(g.touches(), 0)
    assert.equal(tape.strays, 0)
  })
  assert.equal(life.q.skills, skills)
})

test('录像停在凑近或两次触碰之间：接着做完或立即放开，每下仍只碰一次', () => {
  const g = visiting()
  const { life, tape, d, w, k } = g
  const free = () => assert.ok(!life.q.paw && life.q.gifts.every(v => !v.held))
  // 走到面前和抬起爪子之间有一步空档，等它真的站好。
  const done = q => !q.paw && !d.pending && k.st.id === '站立'
  // 这些都由玩家来点。
  w.control.auto = false
  life.command('手动', k)
  g.step(10)
  const run = g.film(
    () => g.touches() === 1,
    () => {
      g.offer('纸团', g.near(1.9, 0.2))
      g.step(90)
      assert.ok(d.request('探爪'))
    }
  )
  const asked = run.events.find(e => e[1] === 'act')[0]
  for (const steps of [asked + 12, run.steps - 1]) {
    g.watch(run, steps, false, () => assert.ok(life.q.paw))
    g.until('做完', done)
    assert.equal(g.touches(), 2)
    free()
    // 一推方向就接管。
    tape.play()
    g.step(steps)
    g.step(1, { x: 0, z: 1 })
    assert.equal(tape.mode, '')
    free()
    assert.equal(life.q.skills, skills)
  }
  // 自己正凑过去时看一段示范，退出后也不会一直占着纸团。先收走录像里那一团。
  clearOffers(life.q)
  g.step(120)
  const before = g.touches()
  g.offer('纸团', g.near(1.8, -0.2))
  g.step(90)
  d.request('探爪')
  g.until('凑近', q => q.paw?.tries)
  tape.preview(0)
  assert.equal(life.q.skills, 0)
  g.step(9)
  tape.stop(false)
  assert.equal(life.q.skills, skills)
  g.until('放开', done)
  free()
  assert.equal(g.touches() - before, 2)
})

// ---- 声音 -----------------------------------------------------------------
test('轻触有轻轻的声响，每碰一下响一次；踩奶时打呼噜', () => {
  const g = garden()
  const { k, w } = g,
    { life } = k.environment
  life.command('手动', k)
  g.run(30)
  const { x, y, z, yaw } = k.st
  assert.ok(
    life.offer(k, {
      kind: '纸团',
      x: x + 1.7 * Math.sin(yaw),
      y,
      z: z + 1.7 * Math.cos(yaw),
      source: 'player'
    })
  )
  g.run(120)
  g.take()
  k.d.request('探爪')
  for (let i = 0; i < 300 && !(life.q.paw?.issued != null && k.st.t > 50); i++) g.run(1)
  const heard = g.take()
  assert.equal(count(heard, '轻拍'), 2)
  assert.equal(count(heard, '纸团'), 2)
  assert.equal(life.q.deeds.length, 2)
  g.run(120)
  k.d.request('踩奶')
  let most = 0
  for (let i = 0; i < 300; i++) {
    g.run(1)
    w.comfort(1 / 60)
    if (k.st.id === '踩奶') most = Math.max(most, w.content)
  }
  assert.ok(most > 0.5, '呼噜 ' + most)
})
