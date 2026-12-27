import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { Kit } from '#game/simulation.mjs'
import { signedVolume } from '#character/mesh/measure.mjs'
import { footprint } from '#character/rig/stance.mjs'
import { r, rest, idx, cross, V } from '#tests/support/character.mjs'
import { lib } from '#tests/support/traverse.mjs'
import { tests } from '#tests/support/routes.mjs'

// A released sprint keeps galloping through the first part of this turn.
// Inspect the actual skin throughout the braking interval in both modes.
for (const [physics, early, title] of [
  [true, false, '软体'],
  [false, false, '骨骼'],
  [false, true, '提前松键，前腕贴近胸腹']
]) {
  test('转弯减速时收腿不穿过腹部，旧回放仍走原蒙皮 · ' + title, () => {
    const [start, walk, run, turn] = tests.山腰换向
    const k = new Kit(r, rest, lib, { physics })
    k.reset(start)
    const current = rest.slice(),
      before = rest.slice(),
      again = rest.slice()
    let changed = 0,
      chest = 0,
      gallop = 0
    function stride([time, x, z, fast], inspect) {
      const keys = { x, z, fast: fast > 0, slow: fast < 0 }
      const steps = Math.min(Math.round(time * HZ), inspect ? HZ / 3 : Infinity)
      for (let i = 0; i < steps; i++) {
        const st = k.tick(keys)
        if (!inspect) {
          if (i === steps - 1 && st.id === '行走') {
            k.skin(current)
            k.g.skin(k.s, before, false)
            assert.deepEqual(current, before, '正常行走不应改变')
          }
          continue
        }
        if (st.id === '疾跑') gallop++
        k.skin(current)
        assert.equal(cross(current).length, 0, '转向第 ' + (i + 1) + ' 步')
        assert.ok(Math.abs(signedVolume(current, idx) / V - 1) < 0.02)
        // Compare rendering paths on the same pose without also changing
        // the entry phase, authored tracks or animation clock.
        k.g.skin(k.s, before, false)
        let delta = 0
        let lifted = false
        for (let j = 0; j < current.length; j++) {
          if (j % 3 === 1 && current[j] !== before[j]) lifted = true
          delta = Math.max(delta, Math.abs(current[j] - before[j]))
        }
        if (!delta) continue
        if (lifted) chest++
        changed++
        assert.ok(delta < 0.045, '局部修正必须有界')
        for (const { ids } of k.g.soles.rows) {
          const d = footprint(current, ids).distanceTo(footprint(before, ids))
          assert.ok(d < 0.001, '修正不能牵动脚垫 ' + d)
        }
        k.d.lively = false
        k.skin(again)
        assert.deepEqual(again, before)
        k.d.lively = true
        k.skin(again)
        assert.deepEqual(again, current, '重复绘制不能叠加修正')
      }
    }
    stride(walk, false)
    if (early) {
      const [time, x, z] = turn
      const c = Math.cos(0.1),
        s = Math.sin(0.1)
      stride([run[0] - 5 / HZ, ...run.slice(1)], false)
      stride([time, c * x - s * z, s * x + c * z, 0], true)
      assert.ok(chest > 0 && chest < changed)
    } else {
      stride(run, false)
      stride(turn, true)
    }
    assert.ok(gallop > 0 && k.st.id === '行走')
    assert.ok(changed > 0 && changed < gallop, '应只在收腿接近腹部时卸压')
  })
}

test('跑下坡时贴地的前爪不随胸腹上移', () => {
  const [start, [seconds, x, z]] = tests.下坡起跳
  const k = new Kit(r, rest, lib, { physics: false })
  k.reset(start)
  const current = rest.slice(),
    before = rest.slice()
  let locked = 0
  for (let i = 0; i < Math.round(seconds * HZ); i++) {
    const st = k.tick({ x, z, fast: true })
    if (st.id !== '疾跑' || !k.g.plane.planted[0] || !k.g.plane.planted[1]) continue
    if (Math.min(st.p['FL.stance'], st.p['FR.stance']) < 99.95) continue
    locked++
    k.skin(current)
    k.g.skin(k.s, before, false)
    for (const { ids } of k.g.soles.rows.slice(0, 2))
      assert.deepEqual(footprint(current, ids), footprint(before, ids), '贴爪后脚垫中心不动')
  }
  assert.ok(locked > 0)
})
