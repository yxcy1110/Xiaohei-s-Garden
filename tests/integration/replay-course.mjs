// A take tells what the kitten did, not what a later version would make of the
// same afternoon. First its tastes are changed behind its back, then a take of
// the 0.5 format is played beside a fruit that only a newer kitten cares for.
import assert from 'node:assert/strict'
import { runCases } from '#tests/support/cases.mjs'
import { copy, garden } from '#tests/support/replay-garden.mjs'
import { validateRun } from '#game/replay/schema.mjs'
import { unpack } from '#game/replay/pack.mjs'
import { coinActs } from '#game/life/coin-acts.mjs'
import { places } from '#game/life/places.mjs'
import { kinds } from '#game/life/senses.mjs'

const aims = run =>
  run.events.filter(e => e[1] === 'aim').map(([t, , a]) => ({ t, ...a, task: unpack(a.task) }))
const goal = a => a.trip?.path?.at(-1) ?? a.spot ?? a.next ?? a.target ?? null
const plain = (a, turn) => {
  const p = a && goal(a)
  return (
    a && [
      a.id,
      turn,
      a.gift ?? '',
      a.clip ?? '',
      a.trip?.place ?? '',
      p ? p.x.toFixed(1) : '',
      p ? p.z.toFixed(1) : ''
    ]
  )
}
const cases = {
  换了喜好也去原来的地方() {
    const g = garden({ seed: 11, open: true }),
      { life, tape } = g
    const plans = ['散步']
    life.policy = () => plans.shift() ?? '等候'
    g.step(2)
    tape.record()
    const path = []
    while (tape.t < 980) {
      if (tape.t === 130) g.offer('铜钱', g.near(2.6, 0.5))
      g.step()
      path.push({ x: g.k.st.x, z: g.k.st.z, act: g.k.st.id })
    }
    tape.stop(false)
    const run = validateRun(copy(tape.run), tape.factory),
      list = aims(run)
    assert.ok(
      list.some(a => a.task.trip),
      '自己出门走走'
    )
    assert.ok(
      list.some(a => coinActs.includes(a.task.clip)),
      '玩了一套铜钱'
    )

    // Another version: other favourite places, no eye for coins, one trick only.
    const was = structuredClone({ places, 铜钱: kinds.铜钱 }),
      shown = list.find(a => coinActs.includes(a.task.clip)).task.clip
    for (const p of places) p.view = p.id === list[0].task.trip?.place ? -9 : 3
    Object.assign(kinds.铜钱, { loud: 0, glint: 0.001 })
    life.hands.coinAct = () => coinActs.find(id => id !== shown)
    try {
      tape.run = run
      tape.play()
      let far = 0,
        other = 0
      for (const p of path) {
        const { t } = tape
        g.step()
        const now = list.filter(a => a.t === t).at(-1)
        if (now)
          assert.deepEqual(plain(life.q.task, life.q.turn), plain(now.task, now.turn), '第 ' + t + ' 步')
        far = Math.max(far, Math.hypot(g.k.st.x - p.x, g.k.st.z - p.z))
        if (g.k.st.id !== p.act) other++
      }
      assert.ok(tape.strays >= 3, '要校正的地方要数出来，不能悄悄改 ' + tape.strays)
      assert.ok(far < 0.1 && other < 6, `离原来的路线 ${far.toFixed(3)}，动作不同 ${other} 步`)
      console.log('  校正', tape.strays, '最远', far.toFixed(4), '动作不同的步数', other)
    } finally {
      tape.stop(false)
      for (const [i, p] of places.entries()) {
        delete p.view
        Object.assign(p, was.places[i])
      }
      Object.assign(kinds.铜钱, was.铜钱)
    }
  },
  旧录像不去闻新果子() {
    const scene = () => {
      const g = garden({ seed: 7, idle: 60, weather: { preset: '金秋' } })
      g.until('地上的果子', q => q.gifts.length, 20)
      const fruit = g.life.q.gifts.find(v => v.source === 'tree' && v.settled)
      g.k.reset({ x: fruit.x + 0.4, z: fruit.z + 2.6, yaw: Math.PI })
      return g
    }
    const maker = scene(),
      { tape } = maker
    const { seed, coin, roam, ...life } = tape.snapshot().life
    assert.ok(Number.isInteger(seed) && roam && coin === '')
    const old = {
      format: 'kitten.field.1',
      bind: 'kitten.neutral.1',
      hz: 120,
      start: { ...tape.snapshot(), life: { ...life, auto: true } },
      clips: {},
      steps: 420,
      events: [
        [0, 'input', 0, 0, false, -0.082, 0, 0, false],
        [168, 'decision', '散步']
      ]
    }
    const text = JSON.stringify(old)
    const watch = guarded => {
      const g = scene()
      g.tape.run = JSON.parse(text)
      g.tape.play()
      const seen = []
      if (!guarded) g.tape.aged = false
      while (g.tape.t < old.steps) {
        g.step()
        const { q } = g.life
        assert.equal(q.seed, null)
        if (q.task) seen.push(q.task.gift ?? q.task.id)
      }
      const sorts = [...new Set(seen)]
      g.tape.stop(false)
      assert.equal(g.life.q.seed, 7)
      assert.ok(Number.isFinite(g.life.q.sense.beat))
      return { sorts, g }
    }
    // The scene does tempt a kitten of today, or this would prove nothing.
    assert.ok(
      watch(false).sorts.some(id => String(id).startsWith('落果')),
      '没有保护时会改去闻果子'
    )
    const { sorts, g } = watch(true)
    assert.deepEqual(sorts, ['散步'])
    // Back in the visit it is a kitten of today, with all its senses.
    assert.equal(g.life.q.sense.traces.length, 0)
    g.offer('纸团', g.near(1.6, 0.3))
    g.until('重新留意身边的东西', q => q.sense.traces.some(t => t.kind === '纸团' && t.known > 0.5), 90)
  }
}

await runCases(cases)
