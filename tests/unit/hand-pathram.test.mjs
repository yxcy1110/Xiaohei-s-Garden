// 手机上寻路只允许偶发。这里只数次数和展开格数，不看某台机器的毫秒。
import assert from 'node:assert/strict'
import test from 'node:test'
import { HZ } from '#core/time.mjs'
import { stepBuddy } from '#game/world/fauna/buddy.mjs'
import { locales } from '#game/world/terrain/terrain.mjs'
import { dailyScene } from '#tests/support/daily.mjs'
import { stage } from '#tests/support/geometry.mjs'

const solid = stage()

function watch(trail) {
  const seen = { finds: 0, visits: 0, stacked: 0, most: 0 },
    { find, adjacent } = trail
  let now = 0
  trail.find = function (...args) {
    seen.finds++
    now++
    const before = seen.visits,
      path = find.apply(this, args)
    seen.most = Math.max(seen.most, seen.visits - before)
    return path
  }
  trail.adjacent = function (v) {
    seen.visits++
    return adjacent.call(this, v)
  }
  seen.tick = () => {
    seen.stacked = Math.max(seen.stacked, now)
    now = 0
  }
  return seen
}

// 玩家带路跑跳，小伙伴跟随。隔着篱笆时它会借用小猫的寻路。
function lead(id, seconds) {
  const { d, k, life, environment } = dailyScene(
      solid,
      locales.findIndex(p => p.id === id)
    ),
    seen = watch(d.trail)
  for (let i = 0; i < seconds * HZ; i++) {
    const t = i / HZ,
      a = 0.6 * Math.sin(t * 0.7) + Math.floor(t / 6) * 1.3,
      keys = { x: Math.sin(a), z: Math.cos(a), fast: t % 8 < 4 }
    if (i % 200 === 0) d.request('跳跃')
    d.sights = environment.sights
    life.step(k, keys)
    const st = d.step(keys)
    life.present(k, st)
    k.g.o = st
    stepBuddy(environment.buddy, k, st)
    environment.air.update()
    seen.tick()
  }
  return seen
}

test('手动过桥跑跳不寻路，菜园篱边只有伙伴偶尔绕行，不会逐步重查', () => {
  const bridge = lead('bridge', 30)
  assert.equal(bridge.finds, 0)
  const garden = lead('field', 60)
  assert.ok(garden.finds > 0, '篱边应当真的绕行过')
  // 找到路 3.4 秒后、无路 0.53 秒后才会再查。
  assert.ok(garden.finds <= 20, '伙伴绕行查了 ' + garden.finds + ' 次')
  assert.equal(garden.stacked, 1)
})

test('自主一分钟只偶尔寻路，同一步不成串重试，单次展开不超过整张图', () => {
  const { d, k, life, step } = dailyScene(solid, 10),
    seen = watch(d.trail)
  life.begin(13, true)
  life.command('自主', k)
  for (let i = 0; i < 60 * HZ; i++) {
    step()
    seen.tick()
  }
  assert.ok(seen.finds > 0 && seen.finds <= 30, '一分钟查了 ' + seen.finds + ' 次')
  assert.ok(seen.stacked <= 12, '同一步连查 ' + seen.stacked + ' 次')
  assert.ok(seen.most < 14098, '单次展开 ' + seen.most)
})
