// Short moves along a paused timeline should build the same bookmarks as
// ordinary playback. Check actual resumed steps instead of machine timings.
import assert from 'node:assert/strict'
import { copy, garden, look } from '#tests/support/replay-garden.mjs'

const g = garden({ seed: 7 }),
  { tape } = g
g.step(20)
g.offer('鱼干', g.near(1.9, 0.3))
g.step(8)
tape.record()
const seen = new Map()
for (const t of [0, 40, 80, 105, 110, 120, 160]) {
  g.step(t - tape.t)
  seen.set(t, look(g))
}
tape.stop(false)
const take = copy(tape.run)
tape.run = copy(take)
tape.play()
const { review } = tape
const seek = async target => {
  assert.equal(await tape.seek(target), true)
  assert.equal(tape.t, target)
  assert.equal(tape.strays, 0)
  if (seen.has(target)) assert.deepEqual(look(g), seen.get(target), '第 ' + target + ' 步')
}
for (let t = 5; t <= take.steps; t += 5) await seek(t)
const size = Math.floor(take.steps / review.stride)
assert.equal(review.rows.size, size, '短距离连续前进也应留下书签')
for (const [target, base] of [
  [120, 120],
  [105, 100],
  [110, 105],
  [80, 80],
  [0, 0],
  [160, 160]
]) {
  await seek(target)
  assert.equal(review.base, base, '回放应从最近的可用进度继续')
  assert.equal(review.rows.size, size)
}
assert.deepEqual(tape.run, take)
tape.stop(false)
assert.equal(tape.review, null)
// A new playback reaches the very same marks at normal speed. A pending
// seek must not advance that scene again once playback has been closed.
tape.play()
g.step(take.steps)
assert.deepEqual([...tape.review.rows.keys()], [...review.rows.keys()])
assert.deepEqual(look(g), seen.get(take.steps))
assert.equal(tape.strays, 0)
// Start without warm bookmarks so this really does span a frame.
tape.play()
const moving = tape.seek(take.steps - 1)
assert.equal(tape.seeking, take.steps - 1)
tape.stop(false)
const stopped = tape.t
assert.equal(await moving, false)
assert.equal(tape.t, stopped)
assert.equal(tape.review, null)
assert.equal(tape.seeking, null)
assert.equal(tape.mode, '')
assert.deepEqual(tape.run, take)
console.log('短距离定位', size, '枚书签，切换方向和退出通过')
