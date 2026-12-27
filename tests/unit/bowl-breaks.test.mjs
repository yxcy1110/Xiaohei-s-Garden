// 吃饭被打断：没吃就不动，吃过一口就留半碗，再来也只有剩下的那些。
import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { bareBowl, bowlPause } from '#game/life/bowl.mjs'
import { Life } from '#game/life/life.mjs'
import { ahead } from '#game/life/targets.mjs'
import {
  d,
  k,
  life,
  env,
  step,
  bowl,
  full,
  near,
  visit,
  run,
  until,
  eating,
  order
} from '#tests/support/bowl-yard.mjs'

// 换地点与 Kit.reset 的次序相同：先放好小猫，再让场景从 life.start() 继续。
const breaks = {
  停下: () => life.command('停下', k),
  改手动: () => life.command('手动', k),
  另一件事: () => life.command('引金', k),
  点动作: () => d.request('坐下'),
  方向键() {
    life.step(k, { x: 0.8 })
    life.present(k, d.step({ x: 0.8 }))
  },
  提起() {
    k.s.active = true
    step()
    k.s.active = false
  },
  换地点() {
    d.reset(0)
    env.reset()
  }
}
test('还没走到、还没下嘴就被打断，饭、饱腹和次数都不动', () => {
  for (const [name, stop] of Object.entries(breaks))
    for (const [when, ok] of [
      ['途中', q => q.task?.stage === '靠近' && d.speed > 0.5],
      ['低头前', q => eating(q) && d.t > 20 && d.t < 24]
    ]) {
      const label = name + ' · ' + when
      visit({ at: when === '途中' ? 0 : 5 })
      order()
      until(label, ok)
      const { hunger } = life.q.needs
      stop()
      run(1)
      assert.deepEqual(bowl(), full, label)
      assert.equal(life.q.helping, 1, label)
      assert.ok(life.q.needs.hunger >= hunger, label)
      assert.ok(!life.q.wins.进食 && life.q.recent.进食 === undefined, label)
    }
})

test('吃过一口被打断，剩半碗留着，半饱；下次只能吃到这半碗', () => {
  for (const [name, stop] of Object.entries(breaks)) {
    visit()
    order()
    until('低头', eating)
    const came = life.q.needs.hunger
    until('第一口', q => q.bowl.left === 0.5)
    run(0.05)
    stop()
    run(1)
    assert.equal(life.q.bowl.left, 0.5, name)
    assert.equal(life.q.helping, 0.5, name)
    near(life.q.needs.hunger, (came + 0.04) / 2, 0.02, name + ' 半饱')
    assert.ok(!life.q.wins.进食, name)
    until('空下来', q => !q.task)
    run(60)
    assert.equal(life.q.helping, 0.5, name + ' 不会自己变多')
    // 第二次从半碗开始，两口分掉，饱腹也只按半碗算。
    life.q.needs.hunger = 0.8
    order()
    until('再低头', eating)
    const again = life.q.needs.hunger,
      seen = []
    while (life.q.task) {
      const { left } = life.q.bowl
      step()
      if (life.q.bowl.left !== left) seen.push(life.q.bowl.left)
    }
    assert.deepEqual(seen, [0.25, 0], name)
    near(life.q.needs.hunger, again - 0.5 * (again - 0.04), 0.02, name + ' 半碗')
    assert.equal(life.q.wins.进食, 1, name)
  }
})

test('一再打断也只有一碗的量，剩饭不会无声变多，更不会一直不添', () => {
  visit()
  const lefts = []
  let eaten = 0
  for (let i = 0; i < 3; i++) {
    order()
    const { left } = life.q.bowl
    until('一口', q => q.bowl.left < left)
    eaten += left - life.q.bowl.left
    lefts.push(life.q.bowl.left)
    life.command('停下', k)
    run(2)
  }
  assert.deepEqual(lefts, [0.5, 0.25, 0])
  assert.equal(eaten, 1)
  order()
  assert.equal(life.q.message, bareBowl)
  // 剩半碗没人理，也照最后一口的时间添上。
  visit()
  order()
  until('第一口', q => q.bowl.left === 0.5)
  life.command('停下', k)
  const steps = until('添饭', q => q.bowl.left > 0.5, 200)
  assert.ok(steps >= bowlPause * HZ)
  until('满', q => q.helping === 1, 10)
  assert.deepEqual(bowl(), full)
})

test('正走去吃剩饭时到了添饭的时间，先吃完眼前这些', () => {
  visit({ at: 0 })
  life.q.bowl = { left: 0.5, cool: 2 }
  life.q.helping = 0.5
  order()
  until('时间到', q => q.bowl.cool === 0)
  assert.equal(life.q.task?.stage, '靠近')
  until('低头', eating)
  assert.equal(life.q.helping, 0.5)
  until('吃完', q => !q.task)
  assert.equal(life.q.bowl.left, 0)
  assert.ok(life.q.bowl.cool > 175)
  // 没吃到就走开，那就轮到添饭。
  visit({ at: 0 })
  life.q.bowl = { left: 0.5, cool: 2 }
  order()
  until('时间到', q => q.bowl.cool === 0)
  life.command('停下', k)
  run(4)
  assert.deepEqual(bowl(), full)
})

test('嘴没对准碗就没有吃到：不少饭、不记奖励、不开始等', () => {
  visit()
  life.present = (kit, pose) => Life.prototype.present.call(life, kit, { ...pose, x: pose.x + 0.8 })
  try {
    order()
    const { hunger } = life.q.needs
    until('收场', q => !q.task)
    assert.deepEqual(bowl(), full)
    assert.equal(life.q.message, '没够着小碗')
    assert.ok(!life.q.wins.进食 && life.q.needs.hunger >= hunger)
  } finally {
    delete life.present
  }
})

test('吃到一半被响豆吓开，剩下的还在碗里', () => {
  visit({ auto: true, policy: () => '进食' })
  until('第一口', q => q.bowl.left === 0.5)
  const p = ahead(d, d.a + 1.2, 1.9)
  const hand = { ...ahead(d, d.a + 1.6, 1.2), y: p.y + 2.4 }
  assert.ok(life.offer(k, { kind: '响豆', x: p.x, y: p.y, z: p.z, from: hand, power: 0.8 }))
  until('受惊', q => q.task?.fled, 2)
  assert.equal(life.q.bowl.left, 0.5)
  assert.ok(!life.q.wins.进食)
})
