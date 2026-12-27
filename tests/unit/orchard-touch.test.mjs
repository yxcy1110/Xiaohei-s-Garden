import test from 'node:test'
import assert from 'node:assert/strict'
import { copy, garden, look, prove } from '#tests/support/replay-garden.mjs'
import { faceSpot } from '#game/life/targets.mjs'
import { bites } from '#game/life/cues.mjs'
import { validateRun } from '#game/replay/schema.mjs'
import { saveField, restoreField } from '#game/replay/seek.mjs'

const autumn = { preset: '金秋', season: '秋' }
const touches = run => run.events.filter(row => row[1] === 'touch')
const gift = (g, id) => g.life.q.gifts.find(v => v.id === id)
const fruit = (g, id) => g.env.canopy.seasons.orchard.fruit.find(v => v.id === id)
const ate = (g, id) => g.life.q.deeds.filter(e => e.id === id && e.act === '吃完').length
const expire = f => (f.age = 260 - 0.5 / 60)

// Find a clear approach on the actual autumn map. The kitten chooses the
// fruit, walks over and lowers its head before any recording starts.
function startingPoint() {
  const { d, env } = garden({ weather: autumn })
  const { seasons } = env.canopy
  seasons.prime(env.air, d.solid)
  const [f] = seasons.orchard.fruit,
    target = { ...f, y: f.y - f.r }
  return [3.4, 4.2, 5]
    .flatMap(r => [0, 1, 2, 3, 4, 5].map(i => faceSpot(d, target, r, i)))
    .find(p => p && d.trail.line(p, faceSpot(d, target, 1.4, p.yaw), 0.05, true))
}
const options = { at: startingPoint(), idle: 60, weather: autumn }
const ready = q => q.task?.clip === '进食' && q.task.kind === '落果' && q.task.marker === 1

// Changing the presentation delay puts the same real bite on either
// side of the orchard's 60 Hz clock. Both happen on step 0 of the take.
for (const [delay, same] of [
  [5, true],
  [0, false]
]) {
  const title = '落果咬下后' + (same ? '同一步' : '下一步') + '收走，录制只记咬到的一次'
  test(title, async () => {
    let id
    const { run, seen, live } = await prove(title, {
      options: { ...options, delay },
      setup(g) {
        g.life.q.needs.hunger = 0.6
        g.until('即将咬下', q => ready(q) && q.task.frame > bites[1] - 0.3)
        id = g.life.q.task.gift
        if (same) expire(fruit(g, id))
        assert.equal(ate(g, id), 0)
      },
      during: [
        [
          1,
          g => {
            assert.equal(ate(g, id), 1)
            assert.equal(!gift(g, id), same)
            if (!same) assert.ok(gift(g, id).consumed)
          }
        ],
        [2, g => assert.equal(gift(g, id), undefined)]
      ],
      steps: 4,
      every: 1
    })
    assert.deepEqual(touches(run), [[0, 'touch', id, 0]])

    const { tape } = live
    tape.run = run
    tape.play()
    for (const t of [0, 1, 1, 0, 2, 0, 1]) {
      assert.ok(await tape.seek(t))
      live.step(2)
      assert.deepEqual(look(live), seen[t], '暂停在第 ' + t + ' 步')
      assert.equal(tape.strays, 0)
    }
    tape.takeOver()
    tape.record()
    live.step(3)
    tape.stop(false)
    assert.deepEqual(touches(tape.run), [], '咬完后再开录，不补记上次那一口')

    // An earlier 0.6 take may lack just this row. Its own simulation
    // still takes the mouthful, with no invented correction on playback.
    const previous = copy(run)
    previous.events = previous.events.filter(row => row[1] !== 'touch')
    tape.run = validateRun(previous, tape.factory)
    tape.play()
    live.step(previous.steps)
    assert.deepEqual(look(live), seen.at(-1))
    assert.equal(tape.strays, 0)
    tape.stop(false)
  })
}

test('自主选果后只记实际咬下，走近时到期、换季、咬空和中途打断都不记进食', () => {
  const g = garden(options),
    { tape } = g
  g.life.q.needs.hunger = 0.6
  tape.record()
  g.until('靠近落果', q => q.task?.kind === '落果' && q.task.stage === '靠近')
  const id = g.life.q.task.gift,
    approaching = saveField(tape)
  g.until('第二次低头', q => ready(q) && q.task.frame > bites[1] - 1.5)
  const lowered = saveField(tape)
  g.until('咬到落果', () => ate(g, id) === 1, 12)
  const tick = tape.t - 1
  g.step(3)
  tape.stop(false)
  assert.deepEqual(touches(tape.run), [[tick, 'touch', id, 0]])

  for (const reason of ['到期', '换季', '咬空', '打断']) {
    restoreField(tape, reason === '到期' ? approaching : lowered)
    const f = fruit(g, id)
    if (reason === '换季') g.env.air.change({ preset: '晴夏', season: '冬' }, true)
    else expire(f)
    if (reason === '咬空') f.x += 0.9
    tape.record()
    const job = g.life.q.task
    assert.ok(gift(g, id) && !gift(g, id).consumed)
    g.step()
    if (reason === '打断') g.life.command('停下', g.k)
    g.step(12)
    tape.stop(false)
    if (reason === '咬空') assert.equal(job.marker, 2, '第二次合嘴也没有碰到果子')
    if (reason === '打断') assert.equal(job.marker, 1, '第二次合嘴前已停下')
    assert.equal(gift(g, id), undefined, reason)
    assert.equal(ate(g, id), 0, reason)
    assert.deepEqual(touches(tape.run), [], reason)
  }
})
