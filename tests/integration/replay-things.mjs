// A take may begin while something is on its way: in the air, in the mouth,
// half eaten, falling from a tree. Nothing of it may be lost or happen twice.
// Pass names to run only those.
import assert from 'node:assert/strict'
import { runCases } from '#tests/support/cases.mjs'
import { prove } from '#tests/support/replay-garden.mjs'

const idle = 60
const last = r => r.seen.at(-1)
const fish = f => f.gifts.find(g => g[1] === '鱼干')
const moments = {
  async 鱼干还在空中() {
    const r = await prove('鱼干还在空中', {
      options: { idle },
      setup(g) {
        g.step(20)
        const from = { ...g.near(0.4, 2.4), y: g.k.st.y + 2.2 }
        const gift = g.offer('鱼干', g.near(3, 0.6), { from, power: 0.7 })
        g.step(14)
        assert.ok(gift.body && gift.lift > 0.4, '还没落地')
      },
      steps: 250
    })
    assert.equal(fish(r.seen[0]).at(-1), 0)
    assert.ok(fish(last(r)).at(-1) > 0, '在录制中落地')
    assert.match(last(r).task, /^探物/)
  },
  async 两口之间() {
    const r = await prove('两口之间', {
      options: { idle },
      setup(g) {
        g.step(20)
        g.offer('鱼干', g.near(1.9, 0.3))
        g.until('第一口', q => q.gifts.some(v => v.left === 0.5))
        g.step(9)
      },
      steps: 250
    })
    const bites = r.run.events.filter(e => e[1] === 'touch')
    assert.equal(bites.length, 1, '第一口不重演，第二口只有一次')
    assert.equal(bites[0][3], 0)
    assert.equal(fish(r.seen[0])[6], 0.5)
    assert.equal(fish(last(r)), undefined)
  },
  async 叼着球回来() {
    const r = await prove('叼着球回来', {
      options: { idle, open: true },
      setup(g) {
        g.life.q.needs.play = 1
        g.step(20)
        g.life.command('衔回', g.k)
        g.until('叼住', q => q.toy?.carried)
        g.until('往回走', (q, k) => q.task?.returning && k.d.speed > 1)
      },
      steps: 300
    })
    assert.equal(r.seen[0].task.split('/')[1], '靠近')
    assert.ok(r.seen[0].toy && last(r).toy)
  },
  async 递来的球() {
    const r = await prove('递来的球', {
      options: { idle, open: true },
      setup(g) {
        g.life.q.needs.play = 1
        g.step(20)
        const from = { ...g.near(0.6, 1.4), y: g.k.st.y + 1.3 }
        g.offer('传球', g.near(3.6, 0.2), { from, power: 0.5 })
        g.until('成了它的玩具', q => q.toy && q.gifts.some(v => v.ball === q.toy))
      },
      steps: 350
    })
    assert.ok(r.seen[0].same.includes(true), '场地里的球就是正在玩的球')
    assert.ok(r.run.events.some(e => e[1] === 'aim'))
  },
  async 果子正在落下() {
    const r = await prove('果子正在落下', {
      options: { idle, weather: { preset: '金秋' } },
      setup(g) {
        g.step(4)
        g.until('落果', q => q.gifts.some(v => v.source === 'tree' && v.lift > 0.8 && !v.settled), 2600)
      },
      steps: 250
    })
    const [id] = r.seen[0].gifts.find(v => v[1] === '落果' && v[5] > 0.8)
    const heights = r.seen.map(f => f.gifts.find(v => v[0] === id)?.[5])
    // This one meets the eaves first and drops off their edge.
    assert.ok(heights[0] > heights[1] && heights[1] > 0, '接着往下落 ' + heights)
    assert.ok(
      r.seen.every(f => new Set(f.gifts.map(v => v[0])).size === f.gifts.length),
      '同一颗果子只有一份'
    )
  }
}

await runCases(moments)
