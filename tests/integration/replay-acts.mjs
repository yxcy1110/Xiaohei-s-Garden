// Takes that begin in the middle of a performance, a fright or a jump cut, and
// one in which the player does a bit of everything. Pass names to run only those.
import assert from 'node:assert/strict'
import { runCases } from '#tests/support/cases.mjs'
import { prove } from '#tests/support/replay-garden.mjs'
import { coinActs } from '#game/life/coin-acts.mjs'

const idle = 60
const last = r => r.seen.at(-1)
const moments = {
  async 铜钱表演到一半() {
    const r = await prove('铜钱表演到一半', {
      options: { idle, open: true },
      setup(g) {
        g.step(20)
        g.offer('铜钱', g.near(1.9, 0.3))
        g.until('表演', ({ task: a }, k) => coinActs.includes(a?.clip) && k.st.id === a.clip && a.frame > 20)
      },
      steps: 250
    })
    assert.ok(coinActs.includes(r.seen[0].act))
    assert.ok(r.run.events.filter(e => e[1] === 'touch').length < 2, '同一枚铜钱不收两次')
  },
  async 被响豆吓跑() {
    const r = await prove('被响豆吓跑', {
      options: { idle },
      setup(g) {
        g.step(20)
        g.offer('响豆', g.near(2.2, 0.8))
        g.until('躲开', q => q.task?.stage === '躲开')
        g.step(6)
      },
      steps: 300
    })
    assert.match(r.seen[0].task, /躲开/)
    const again = r.run.events.filter(e => e[1] === 'stage' && e[3] === '受惊')
    assert.deepEqual(again, [], '不再吓一次')
  },
  async 穿梭到一半() {
    const r = await prove('穿梭到一半', {
      options: { idle, auto: false, open: true },
      setup(g) {
        g.life.command('穿梭', g.k)
        g.until('入口', q => q.task?.clip === '穿梭' && q.task.frame >= 8)
      },
      steps: 200
    })
    const [a] = r.seen,
      b = last(r)
    assert.ok(Math.hypot(b.at[0] - a.at[0], b.at[2] - a.at[2]) > 3, '在录制中穿过去')
  },
  // The paw is up when the button is pressed. Both touches are in the film, once.
  async 探爪举到一半() {
    let touches = 0
    const r = await prove('探爪举到一半', {
      options: { idle },
      setup(g) {
        g.step(20)
        g.offer('纸团', g.near(2.2, 0.4))
        g.until('探爪', (q, k) => k.st.id === '探爪' && k.st.t > 12, 2000)
      },
      during: [[299, g => (touches = g.life.q.deeds.filter(e => e.act === '碰一碰').length)]],
      steps: 300
    })
    assert.equal(r.seen[0].act, '探爪')
    assert.equal(touches, 2)
    assert.ok(r.run.start.life.skills > 0)
  },
  async 连环拍刚要碰到纸团() {
    const r = await prove('连环拍刚要碰到纸团', {
      options: { idle, auto: false, delay: 6, at: { x: 1.9, z: -13.55, yaw: 0 } },
      setup(g) {
        g.step(30)
        const paper = g.offer('纸团', g.near(1.17, 0.43))
        g.step(18)
        const ball = g.offer('传球', g.near(1.17, -0.38))
        g.until('等球停下', () => paper.settled && ball.settled)
        assert.ok(g.d.request('连环拍'))
        g.until('左爪出击', (_, k) => k.st.id === '连环拍' && k.st.t > 15.3)
        assert.ok(paper.settled && ball.settled)
      },
      steps: 144,
      every: 8
    })
    for (const kind of ['纸团', '传球']) {
      const item = frame => frame.gifts.find(g => g[1] === kind)
      const from = item(r.seen[0])
      const to = item(last(r))
      assert.ok(Math.hypot(to[2] - from[2], to[4] - from[4]) > 0.5, kind)
    }
  },
  async 玩家点探爪和踩奶() {
    const r = await prove('玩家点探爪和踩奶', {
      options: { idle, auto: false },
      setup(g) {
        g.step(20)
        g.offer('纸团', g.near(1.7, 0.3))
        g.step(100)
      },
      during: [
        [10, g => assert.ok(g.d.request('探爪'))],
        // Impatient. Nothing starts over.
        [240, g => g.d.request('探爪')],
        [620, g => g.d.request('踩奶')],
        [900, g => (g.push = { x: 0, z: 1, cam: 0 })],
        [940, g => (g.push = undefined)]
      ],
      steps: 1000,
      every: 100
    })
    const acts = r.seen.map(v => v.act)
    assert.ok(acts.includes('探爪') && acts.includes('踩奶'))
    assert.deepEqual(
      r.run.events.filter(e => e[1] === 'act').map(e => e[2]),
      ['探爪', '探爪', '踩奶']
    )
  },
  async 踩到睡着() {
    const r = await prove('踩到睡着', {
      options: { idle, at: { x: -2.5, z: 27, yaw: 0.4 }, seed: 1 },
      setup(g) {
        g.life.policy = () => '小憩'
        g.life.q.wait = 0
        g.until('踩奶', (q, k) => k.st.id === '踩奶' && k.st.t > 90, 2400)
      },
      steps: 500,
      every: 100
    })
    assert.ok(r.seen.some(v => v.act === '入睡'))
  },
  async 只有骨骼() {
    const r = await prove('只有骨骼', {
      options: { idle, delay: 0 },
      setup(g) {
        g.k.s.toggle(false)
        g.k.s.mix = 0
        g.step(20)
        g.offer('纸团', g.near(2.4, 0.4))
        g.until('看见', q => q.task?.gift)
      },
      steps: 250
    })
    assert.equal(r.run.start.enabled, false)
  },
  // The page of a player: watching, throwing, taking the lead and giving it back.
  async 一边玩一边录() {
    const { said } = (
      await prove('一边玩一边录', {
        options: { seed: 21, idle: 0.3 },
        setup(g) {
          g.step(60)
          g.offer('纸团', g.near(2.2, -0.5))
          g.step(20)
        },
        during: [
          [30, g => g.offer('鱼干', g.near(2.6, 0.9))],
          // Out of the hand, back into the basket, one step apart.
          [60, g => g.offer('铜钱', g.near(1.6, 1.9), { yaw: 0.4 })],
          [
            120,
            g =>
              assert.ok(
                g.life.offer(g.k, { kind: '铜钱', ...g.near(1.6, 1.9), id: 3, back: true, source: 'player' })
              )
          ],
          [
            150,
            ({ env, tape }) => {
              env.air.change({ preset: '山雨' })
              tape.note('weather', { ...env.air.options })
            }
          ],
          [
            200,
            g => {
              g.w.control.auto = false
              g.life.command('手动', g.k)
              g.push = { x: 0.7123456789, z: -0, cam: 0.3 }
            }
          ],
          [260, g => (g.push = undefined)],
          [
            290,
            g => {
              g.w.control.auto = true
              g.life.command('自主', g.k)
            }
          ]
        ],
        steps: 400
      })
    ).live
    assert.deepEqual(said, [])
  }
}

await runCases(moments)
