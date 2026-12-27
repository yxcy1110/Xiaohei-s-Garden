// 玩家点了哪种球就玩哪种：十二处场地、远近四档。球停在篱边、坡上也要真的走到、真的碰到。
import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { dailyScene } from '#tests/support/daily.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { yard } from '#tests/support/yard.mjs'
import { height, locales, water } from '#game/world/terrain/terrain.mjs'
import { nearby } from '#game/movement/obstacles.mjs'
import { restOf } from '#game/life/offers.mjs'
import { biteReach, planGame, swatReach, wayBack } from '#game/life/ball-room.mjs'
import { neck, woolEnd } from '#game/life/muzzle.mjs'
import { ahead, faceSpot, gap, movableTo, point } from '#game/life/targets.mjs'
import { swatPoint } from '#game/life/paw-reach.mjs'

const games = ['传球', '衔回']
const other = kind => games.find(v => v !== kind)
const each = (q, id) => q.deeds.filter(e => e.id === id)

// 抛完马上算出停点，再按停点选玩法。这一步不推进时间。
function throwAt(loc, kind, r, yaw = 0.12) {
  const w = yard({ from: loc, seed: 700 + loc }),
    g = w.toss(kind, yaw, r)
  if (!g) return { w, g }
  const end = restOf(g, w.d.solid)
  return { w, g, wet: end.wet, ball: point(end.x, end.z, end.y + 0.3) }
}

test('十二处场地、近中远四档，干地上的球都有地方玩，并且按玩家指定的玩', () => {
  const swapped = []
  let dry = 0,
    tight = 0
  for (let loc = 0; loc < locales.length; loc++)
    for (const r of [1.6, 2.2, 3.2, 4.8])
      for (const kind of games) {
        const { w, g, wet, ball } = throwAt(loc, kind, r),
          label = [locales[loc].name, r, kind].join(' ')
        assert.ok(g, label + ' 没收下')
        const { d } = w,
          plan = planGame(d, kind, ball, g.ball.from)
        if (wet) {
          assert.equal(plan, null, label + ' 不该下水追球')
          continue
        }
        dry++
        assert.ok(plan, label + ' 没有地方玩')
        if (plan.id !== kind) swapped.push(label)
        // 站位正好够得着，走得到，不踩水；球要回去的地方也在干地上。
        const { next, home, id } = plan
        assert.ok(Math.abs(gap(next, ball) - (id === '传球' ? swatReach : biteReach)) < 1e-6, label)
        assert.ok(d.trail.room(next.x, next.z, 0.05, -1, next.y) && movableTo(d, next), label)
        assert.ok(home.y > water + 0.085 && gap(home, ball) > 1.8, label)
        const close = Math.min(...nearby(d.solid, ball.x, ball.z).map(([x, z, s]) => gap({ x, z }, ball) - s))
        if (close < 0.7) tight++
      }
  assert.ok(dry >= 60 && tight >= 8, '样本要同时有空地和窄处 ' + dry + ' ' + tight)
  // 只有四周都被篱笆挡住、没有一条路能把球拍出去时，才改为叼回来。
  assert.ok(swapped.length <= 2 && swapped.every(v => v.endsWith('传球')), swapped.join())
})

test('空地、草坡和篱边都走完一局：爪子和嘴碰到球时球就在那里，球没有瞬移', () => {
  for (const [loc, r] of [
    [0, 2.2],
    [2, 3.2],
    [5, 2.2],
    [9, 1.6]
  ])
    for (const kind of games) {
      const { w, g, wet } = throwAt(loc, kind, r),
        label = [locales[loc].name, r, kind].join(' ')
      assert.ok(g && !wet, label)
      const { q } = w.life
      let was = { ...g.ball },
        touched = 0,
        seen = q.deedNo
      const done = w.step(28, {}, () => {
        const { ball } = g,
          hop = Math.hypot(ball.x - was.x, ball.y - was.y, ball.z - was.z)
        assert.ok(hop < 0.2, label + ' 一步移动了 ' + hop.toFixed(3) + ' ' + q.task?.clip)
        for (const e of each(q, g.id)) {
          if (e.n <= seen) continue
          seen = e.n
          const { st } = w.k
          if (e.act === '衔起') {
            touched++
            assert.ok(gap(was, ahead(st, st.yaw, biteReach)) < 0.3, label + ' 隔空叼起')
          } else if (e.act === '拍回') {
            touched++
            assert.ok(gap(was, swatPoint(w.d, true)) < 0.2, label + ' 隔空拍球')
          }
        }
        was = { x: ball.x, y: ball.y, z: ball.z }
        return !!q.wins[kind] && !q.task
      })
      assert.ok(done, label + ' ' + w.acts(g.id) + ' ' + q.message)
      assert.equal(touched, 1, label)
      assert.equal(q.wins[other(kind)], undefined, label + ' 换成了另一种玩法')
    }
})

test('球停在水线上：水只有一指深，从岸上接，不下水', () => {
  for (const kind of games) {
    const w = yard({ from: { x: -20.03, z: -7.01, yaw: 0.6 }, seed: 709 })
    const g = w.life.offer(w.k, { kind, x: -18.33, z: -4.32, y: height(-18.33, -4.32) })
    assert.ok(g)
    w.step(2)
    const bed = height(g.x, g.z)
    assert.ok(!g.wet && bed < water + 0.03, '样本应在水线上 ' + (bed - water).toFixed(3))
    const { q } = w.life
    const done = w.step(28, {}, () => {
      assert.notEqual(w.d.id, '游泳')
      return (q.wins.传球 || q.wins.衔回) && !q.task
    })
    assert.ok(done, kind + ' ' + w.acts(g.id) + ' ' + q.message)
  }
})

test('球落进水里：说一声够不着，不下水，也不会一直惦记', () => {
  let tried = 0
  for (let loc = 0; loc < locales.length && tried < 2; loc++)
    for (const yaw of [0, 1.05, 2.1, 3.14, -2.1, -1.05]) {
      const { w, g, wet } = throwAt(loc, '衔回', 4.2, yaw)
      if (!g || !wet) continue
      tried++
      const { q } = w.life,
        said = new Set()
      w.step(24, {}, () => {
        said.add(q.message)
        assert.ok(q.task?.ball == null, '不该去接水里的球')
        return false
      })
      const known = w.known(g.id) > 0 || w.acts(g.id).length > 0
      if (known) assert.ok(said.has('球漂在水上，够不着'), [...said].join())
      assert.ok(q.gifts.includes(g) && !g.held, '球还漂着，玩家可以收回')
      break
    }
  assert.equal(tried, 2, '没有找到落水的样本')
})

// 正式的一天：默认种子、小猫自己拿主意，球在它起步、奔跑、停下的任意时刻抛出。
const day = dailyScene(stage())
function visit(loc, wait, throwIt, seed = 1) {
  const { d, k, life, environment, reset, step } = day
  reset(loc)
  life.begin(seed, true)
  environment.air.change({ preset: '晴夏', cycle: false }, true)
  for (let i = 0; i < wait; i++) step()
  const g = life.offer(k, throwIt(d))
  const row = { g, d, acts: [], off: null, steps: 0, message: '' }
  for (let i = 0; g && i < 34 * HZ; i++) {
    step()
    const { q } = life,
      a = q.task
    if (a?.ball === g.id && a.clip === '叼起' && a.stage === '动作' && row.off == null)
      Object.assign(row, { off: neck('叼起', d, d.a, woolEnd(g, d)).miss, steps: a.steps ?? 0 })
    row.acts = q.deeds.filter(e => e.id === g.id).map(e => e.act)
    row.message = q.message
    // 接了球，这一局就要有结果。
    if (row.acts.includes('接球') && q.task?.ball !== g.id) break
  }
  return row
}

test('实机反馈的那次衔回：小猫站着、要走、已经在走时抛出，都叼起来再放回手边', () => {
  const thrown = {
    kind: '衔回',
    x: -8.6554,
    y: 1.3454,
    z: 27.2502,
    power: 1,
    source: 'player',
    from: { x: -4.8824, y: 3.0498, z: 34.7298 }
  }
  for (const wait of [0, 90, 150, 185]) {
    const { g, acts, off, message } = visit(0, wait, () => ({ ...thrown })),
      label = '等 ' + wait + ' 步 ' + acts.join('>') + ' ' + message
    assert.deepEqual(acts.slice(-3), ['接球', '衔起', '放下'], label)
    // 三厘米外的毛线，脖子伸不到就算隔空。
    assert.ok(off < 0.08, label + ' 嘴离球 ' + off)
    assert.ok(gap(g, thrown.from) < 0.5, label + ' 没放回手边')
    assert.ok(!g.held && !g.ball.carried && g.settled, label)
  }
})

test('附近各处随手一抛：只要接了球就会放下或拍回，嘴碰得到球', () => {
  let played = 0,
    seed = 0
  for (const loc of [0, 5, 9, 10])
    for (const wait of [3, 150])
      for (const [yaw, r, power] of [
        [0.3, 6.1, 1],
        [-0.8, 5, 0.6],
        [-2.2, 4.4, 0.8]
      ]) {
        const { g, acts, off, steps, message } = visit(
          loc,
          wait,
          d => {
            const p = ahead(d, d.a + yaw, r),
              hand = ahead(d, d.a + yaw + 1.2, 6)
            return {
              kind: '衔回',
              x: p.x,
              z: p.z,
              y: height(p.x, p.z, d.basis),
              power,
              from: { x: hand.x, y: d.basis + 1.9, z: hand.z }
            }
          },
          1 + (seed++ % 5)
        )
        // 没看见的、落水的、四面是墙的不接，那是另外几项的事。
        if (!g || !acts.includes('接球')) continue
        played++
        const label = [locales[loc].name, wait, yaw, acts.join('>'), message].join(' ')
        assert.ok(['放下', '拍回'].includes(acts.at(-1)), label)
        assert.ok(off == null || off < 0.1, label + ' 嘴离球 ' + off)
        assert.ok(steps <= 2, label + ' 来回挪了 ' + steps + ' 步')
      }
  assert.ok(played >= 16, '真正接到的样本太少 ' + played)
})

test('抛球的手在走不到的地方：换一处能走回去的；叼着时路断了，就地放下', () => {
  // 篱边那栋小屋四面有墙：里面有站的地方，却没有路进去。
  const shut = point(-5.77, -21.1)
  {
    const { d } = yard({ from: 10 })
    const ball = [0, 1, 2, 3, 4, 5]
      .map(a => ahead(d, a, 2.6))
      .find(p => planGame(d, '衔回', p) && gap(p, shut) < 9 && Math.abs(p.y - shut.y) < 1)
    assert.ok(ball && gap(ball, shut) > 1.9 && faceSpot(d, shut, biteReach), '样本只能差在没有路')
    assert.equal(wayBack(d, shut), null)
    const { id, next, home } = planGame(d, '衔回', ball, shut)
    assert.equal(id, '衔回')
    assert.ok(gap(home, shut) > 1, '不该约在走不到的地方')
    assert.ok(wayBack({ x: next.x, z: next.z, basis: next.y, trail: d.trail }, home))
  }
  const w = throwAt(0, '衔回', 3.2).w,
    { d } = w,
    { q } = w.life
  const [g] = q.gifts
  assert.ok(
    w.step(20, {}, () => w.acts(g.id).includes('衔起')),
    q.message
  )
  q.task.home = shut
  let was = { ...g.ball }
  assert.ok(
    w.step(6, {}, () => {
      const { x, y, z } = g.ball
      assert.ok(Math.hypot(x - was.x, y - was.y, z - was.z) < 0.2, '球不能从嘴里直接掉到地上')
      was = { x, y, z }
      return !q.task
    })
  )
  assert.deepEqual(w.acts(g.id).slice(-2), ['衔起', '放下'])
  assert.equal(q.message, '路不好走，球先放在这里')
  assert.equal(q.wins.衔回, undefined, '没送回去不算一局')
  assert.ok(!g.held && !g.ball.carried && gap(d, g) < 1.8 && q.toy == null)
})

test('低头的一瞬间球被碰开：不隔空叼起，走过去再叼一次', () => {
  const { w, g } = throwAt(0, '衔回', 3.2),
    { q } = w.life
  assert.ok(w.step(20, {}, () => q.task?.clip === '叼起' && w.d.id === '叼起' && w.d.t > 8))
  const side = ahead(w.d, w.d.a + 0.5, 2.1)
  Object.assign(q.toy, { x: side.x, z: side.z, y: side.y + (q.toy.y - g.y) })
  const place = { x: side.x, z: side.z }
  assert.ok(
    w.step(8, {}, () => {
      if (w.acts(g.id).includes('衔起')) return true
      assert.ok(gap(g.ball, place) < 0.01, '还没碰到，球不该自己动')
      return false
    }),
    q.message
  )
  assert.ok(gap(w.k.st, place) < biteReach + 0.2)
  assert.ok(
    w.step(20, {}, () => !q.task),
    q.message
  )
  assert.deepEqual(w.acts(g.id).slice(-3), ['接球', '衔起', '放下'])
  assert.equal(q.wins.衔回, 1)
})
