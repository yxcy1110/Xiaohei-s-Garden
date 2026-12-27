import assert from 'node:assert/strict'
import { gameLibrary, loadClip } from '#tools/build/content.mjs'
import { K, rest, inverses } from '#tests/support/character.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { Kit } from '#game/simulation.mjs'
import { Environment } from '#game/world/environment.mjs'
import { Replay } from '#game/replay/replay.mjs'
import { coinStage } from '#game/life/coin-acts.mjs'

const older = loadClip('legacy', '引金-64帧')
const noop = () => {}
function scene() {
  const k = new Kit(new Rig(K, inverses), rest, gameLibrary())
  k.environment = new Environment()
  const tape = new Replay(
    {
      kit: k,
      input: { clear: noop },
      rig: { reset: noop, yaw: -0.835, angle: 0.107, zoom: 11.72, pan: 0 },
      ui: { close: noop, say: noop, moodIcon: noop, refresh: noop },
      flush: noop
    },
    older
  )
  const step = n => {
    for (let i = 0; i < n; i++) tape.tick({})
  }
  const stage = coinStage()
  const life = k.environment.life
  const show = () => {
    const { act, t, end } = stage(life.q.task, k.st, k.d.lib)
    return { act, t: +t.toFixed(8), end }
  }
  // Stock 0.5 recording: no motion version or embedded 引金.
  const old = {
    format: 'kitten.field.1',
    bind: 'kitten.neutral.1',
    hz: 120,
    start: tape.snapshot(),
    clips: {},
    steps: 451,
    events: [
      [0, 'life', '引金'],
      [0, 'input', 0, 0, false, -0.082, 0, 0, false]
    ]
  }
  return { k, tape, life, old, step, show }
}

async function stockReplay() {
  const { k, tape, life, old, step, show } = scene()
  const stock = k.d.lib.引金
  assert.equal(stock.end, 132)
  assert.equal(Object.keys(k.d.lib).filter(id => id.includes('引金')).length, 1)
  const original = JSON.stringify(old)
  tape.run = old
  tape.play()
  step(265)
  assert.deepEqual(show(), { act: '引金', t: 53, end: 64 })
  step(67)
  assert.equal(k.st.id, '站立')
  assert.ok(Math.abs(k.st.t - 2.4) < 1e-8)
  assert.equal(life.q.wins.引金, 1)
  await tape.seek(200)
  assert.equal(tape.review.hits, 1)
  tape.takeOver()
  assert.equal(k.d.lib.引金, stock)
  assert.deepEqual(show(), { act: '引金', t: 40, end: 64 })
  tape.preview(0)
  step(3)
  tape.stop(false)
  assert.equal(tape.run, old)
  assert.equal(k.d.lib.引金, stock)
  assert.deepEqual(show(), { act: '引金', t: 40, end: 64 })
  step(132)
  assert.equal(k.st.id, '站立')
  assert.equal(life.q.wins.引金, 1)
  assert.equal(JSON.stringify(old), original)
  tape.play()
  step(40)
  tape.record()
  life.command('引金', k)
  step(332)
  tape.stop(false)
  assert.deepEqual(show(), { act: '引金', t: 66.4, end: 132 })
  const run = JSON.parse(JSON.stringify(tape.run))
  assert.equal(run.motionSet, 2)
  assert.deepEqual(run.clips, {})
  tape.run = run
  tape.play()
  step(332)
  assert.deepEqual(show(), { act: '引金', t: 66.4, end: 132 })
  tape.stop(false)
  assert.equal(k.d.lib.引金, stock)
}

function editedReplay() {
  const { k, tape, old, step, show } = scene()
  const stock = k.d.lib.引金
  const edited = structuredClone(older)
  edited.markers.find(r => r[1] === '托起')[0] = 44
  edited.curves['chest.yaw'].find(r => r[0] === 47)[1] = -4
  const take = {
    ...old,
    start: { ...old.start, delay: 5 },
    events: [[0, 'trial', '引金']],
    clips: { 引金: edited }
  }
  tape.run = take
  tape.play()
  step(225)
  assert.equal(k.d.lib.引金, edited)
  tape.takeOver()
  assert.equal(k.d.lib.引金, stock)
  assert.deepEqual(show(), { act: '引金', t: 39, end: 64 })
  step(2)
  assert.equal(show().end, 64)
  assert.ok(show().t > 39 && show().t < 40)
  step(8)
  assert.ok(Math.abs(k.d.lastBody['chest.yaw'] + 4) < 1e-8)
  step(97)
  assert.equal(k.st.id, '站立')
  k.d.lib.引金 = edited
  tape.run = { ...old, clips: { 引金: stock } }
  tape.play()
  step(265)
  tape.stop(false)
  assert.equal(k.d.lib.引金, edited)
  step(67)
  assert.deepEqual(show(), { act: '引金', t: 66.4, end: 132 })
  tape.record()
  k.d.request('引金')
  step(1)
  tape.stop(false)
  assert.equal(tape.run.clips.引金, edited)
  assert.equal(tape.run.motionSet, 2)
  k.d.lib.引金 = stock
  tape.play()
  step(1)
  assert.equal(k.d.lib.引金, edited)
  assert.equal(show().end, 64)
  tape.stop(false)
  assert.equal(k.d.lib.引金, stock)
}

await stockReplay()
editedReplay()
console.log('旧引金第 332 步归位，长版仍在第 66.4 帧，书签、接管、重录与显式覆盖一致')
