// A kitten in front of its dish, and short films to interrupt it with. Shared by
// the quick unit test and by tests/integration/replay-bowl.mjs.
import assert from 'node:assert/strict'
import { copy, garden } from '#tests/support/replay-garden.mjs'

export const full = { left: 1, cool: 0 },
  half = { left: 0.5, cool: 40 },
  bare = { left: 0, cool: 100 }
// One step from where it eats, facing the dish.
export const near = { x: -0.2, z: -19.25, yaw: 1.2 }

export function visitor() {
  const g = garden({ idle: 60, at: near, open: true }),
    { life, tape, k } = g
  const put = bowl => {
    life.q.bowl = { ...bowl }
    life.q.helping = bowl.left
  }
  const mine = (bowl, label) => {
    assert.deepEqual(life.q.bowl, bowl, label)
    assert.equal(life.q.helping, bowl.left, label + ' 画面')
  }
  const dining = () => life.q.task?.id === '进食' && life.q.task.gift == null
  const order = () => assert.equal(life.command('进食', k), true)
  // Records until `done`. Counts for itself: a tape that has stopped or stands
  // still must fail here and not go on for ever.
  const film = (done, act = () => {}, limit = 2400) => {
    tape.record()
    act()
    for (let n = 0; typeof done === 'number' ? n < done : !done(life.q); n++) {
      const at = [life.q.task?.id, life.q.task?.stage, life.q.message, tape.t].join(' ')
      assert.equal(tape.mode, 'rec', '录制自己停了 ' + at)
      assert.ok(n < limit, `录了 ${limit} 步还没等到 ` + at)
      g.step(1)
    }
    tape.stop(false)
    return copy(tape.run)
  }
  // Plays `steps` of it, looks, and leaves by the button or by the hand.
  const watch = (run, steps, takeOver, look = () => {}) => {
    tape.run = run
    tape.play()
    g.step(steps)
    look()
    tape.stop(false, takeOver)
    assert.equal(tape.mode, '')
    assert.equal(life.q.seed, 7, '种子属于这次来访')
  }
  return { ...g, put, mine, dining, order, film, watch }
}
// As 0.5 wrote it: no seed and no scene, only where it stood and what was asked.
export const older = run => {
  const old = copy(run)
  old.origin = null
  for (const key of ['motionSet', 'course']) delete old[key]
  old.start.life = { auto: false, needs: old.start.life.needs, turn: 0 }
  return old
}
