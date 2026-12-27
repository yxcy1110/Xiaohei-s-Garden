// 看录像只是借用院子。看完、停下或中途接管以后，自己那碗饭和离添饭还有多久都原样回来。
// 这里只留快的几项，逐个时刻、旧记录和衔着球的组合在 tests/integration/replay-bowl.mjs。
import test from 'node:test'
import assert from 'node:assert/strict'
import { unpackBowl } from '#game/life/bowl.mjs'
import { bare, full, half, visitor } from '#tests/support/bowl-visit.mjs'

const g = visitor(),
  { life, tape, k, put, mine } = g

test('碗在录像里是满是空，都不影响自己的碗', async () => {
  g.step(10)
  for (const [there, here] of [
    [full, bare],
    [full, half],
    [bare, full],
    [half, bare]
  ]) {
    put(there)
    const run = g.film(16)
    put(here)
    for (const takeOver of [false, true]) {
      g.watch(run, takeOver ? 7 : 16, takeOver)
      mine(here, `录像 ${there.left} 自己 ${here.left} ${takeOver ? '接管' : '停下'}`)
    }
    // 来回拖动以后再停，也一样。
    tape.play()
    await tape.seek(12)
    await tape.seek(3)
    tape.stop(false)
    mine(here, '拖动后停下')
  }
  // 倒计时从按下播放的地方接着走，看录像的时间不算。
  g.step(60)
  assert.ok(Math.abs(life.q.bowl.cool - 99.5) < 1e-6)
})

test('录像停在两口之间，不接着从自己的碗里吃', () => {
  put(full)
  g.order()
  g.until('第一口', q => q.bowl.left === 0.5)
  g.step(20)
  const run = g.film(16)
  for (const [here, takeOver] of [
    [full, true],
    [bare, false]
  ]) {
    put(here)
    g.watch(run, 8, takeOver, () => assert.ok(g.dining() && k.st.t > 25 && k.st.t < 48))
    mine(here, '自己 ' + here.left)
    const { hunger } = life.q.needs
    // 够第二口落下。
    g.step(100)
    assert.equal(life.q.bowl.left, here.left)
    assert.ok(!g.dining() && life.q.needs.hunger >= hunger)
  }
})

test('没有记碗的来访按满碗处理', () => {
  assert.deepEqual(unpackBowl(undefined), full)
  put(full)
  assert.ok(!('bowl' in life.start()))
})

test('录制没有按预期发生时明确报错，不会一直录下去', () => {
  assert.throws(() => g.film(() => false, undefined, 5), /录了 5 步还没等到/)
  tape.stop(false)
  assert.throws(
    () =>
      g.film(
        () => false,
        () => tape.stop(false)
      ),
    /录制自己停了/
  )
})
