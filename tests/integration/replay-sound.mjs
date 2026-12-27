// What is heard during a take is heard again in its replay, once, at the same
// step and place. Dragging the bar says nothing, and going on from there adds
// nothing that belongs to the part that was skipped. Pass names to run only those.
import assert from 'node:assert/strict'
import { runCases } from '#tests/support/cases.mjs'
import { Witness } from '#game/audio/witness.mjs'
import { validateRun } from '#game/replay/schema.mjs'
import { copy, garden } from '#tests/support/replay-garden.mjs'

// Somebody in front of a 60 Hz screen, with the rules of audio/sound.mjs: deaf
// while the picture stands still, and no memory of what went by meanwhile.
function listen(g) {
  const { k, tape } = g,
    witness = new Witness(k, () => 0.4),
    heard = []
  const say = (id, x, y, z, power, delay = 0) =>
    heard.push([tape.t, id, ...[x, y, z, power, delay].map(v => +v.toFixed(5))])
  const hear = () => {
    if (tape.paused || tape.seeking != null) witness.skip()
    else witness.look(say)
  }
  globalThis.requestAnimationFrame = draw =>
    setImmediate(() => {
      draw()
      hear()
    })
  return {
    hear,
    take: () => heard.splice(0),
    to(end) {
      while (tape.t < end) {
        g.step(2)
        hear()
      }
    }
  }
}
// Paws in the middle of a stride have to be seen to lift before they can land.
const things = rows => rows.filter(r => !r[1].startsWith('步'))
const names = rows => rows.map(r => r[1])
const count = (list, id) => list.filter(v => v === id).length

async function prove(name, { options, setup, during = [], steps, jumps }) {
  const g = garden(options),
    { tape } = g
  setup(g)
  const ear = listen(g)
  tape.record()
  ear.hear()
  for (const [at, act] of during) {
    ear.to(at)
    act(g)
  }
  ear.to(steps)
  tape.stop(false)
  // A replay stands still in the very frame that reaches its end.
  const live = ear.take().filter(r => r[0] < steps)
  tape.run = validateRun(copy(tape.run), tape.factory)

  tape.play()
  ear.hear()
  ear.to(steps)
  assert.deepEqual(ear.take(), live, name + '：连续回放听到的一样')

  for (const at of jumps) {
    assert.equal(await tape.seek(at), true)
    for (let i = 0; i < 3; i++) ear.hear()
    assert.deepEqual(ear.take(), [], `${name}：拖到 ${at} 不出声`)
    tape.paused = false
    ear.hear()
    // The next few contacts are enough.
    const end = Math.min(steps, at + 160)
    ear.to(end)
    const now = ear.take(),
      then = live.filter(r => r[0] > at && r[0] <= end)
    assert.deepEqual(things(now), things(then), `${name}：从 ${at} 接着听`)
    const known = new Set(then.map(r => r[0] + r[1]))
    assert.deepEqual(
      now.filter(r => !known.has(r[0] + r[1])),
      [],
      `${name}：从 ${at} 起没有多出的声音`
    )
  }
  tape.stop(false)
  return live
}

const idle = 60
// Each visit starts with 引金. For the second performance seeds 7 and 5
// choose 翻金 and 聚金 respectively. Let the kitten earn the first turn.
const coins = (act, beats) => async () => {
  const live = await prove(act, {
    options: { idle, open: true, seed: act === '聚金' ? 5 : 7 },
    setup(g) {
      const perform = name => {
        const gift = g.offer('铜钱', g.near(1.9, 0.3))
        g.until(name, q => q.task?.gift === gift.id && q.task.clip === name)
        return gift.id
      }
      g.step(20)
      if (act !== '引金') {
        const first = perform('引金')
        g.until('首枚归位', q => !q.task && q.deeds.some(d => d.id === first && d.act === '铜钱归位'))
      }
      perform(act)
      assert.equal(g.life.q.coins, act === '引金' ? 1 : 2)
    },
    // A reference frame is five steps. The longest of the three has 132.
    steps: 700,
    jumps: [300, 40, 200]
  })
  for (const [id, n] of Object.entries(beats)) assert.equal(count(names(live), id), n, act + ' ' + id)
}
const moments = {
  async 投放和进食() {
    const live = names(
      await prove('投放和进食', {
        options: { idle },
        setup: g => g.step(20),
        during: [
          [
            10,
            g =>
              g.offer('鱼干', g.near(1.9, 0.3), {
                from: { ...g.near(0.4, 2), y: g.k.st.y + 1.6 },
                power: 0.6
              })
          ],
          [80, g => g.offer('纸团', g.near(1.6, 1.9))]
        ],
        steps: 760,
        jumps: [600, 16, 400]
      })
    )
    assert.ok(live.includes('鱼干') && live.includes('纸团'), '落地 ' + live)
    assert.equal(count(live, '咀嚼'), 2, '两口 ' + live)
  },
  引金: coins('引金', { 铜钱: 2, 铜钱翻: 2, 铜钱散: 1 }),
  翻金: coins('翻金', { 铜钱翻: 2, 铜钱散: 1 }),
  聚金: coins('聚金', { 铜钱散: 1, 铜钱叠: 1, 轻拍: 1 })
}

await runCases(moments)
