import test from 'node:test'
import assert from 'node:assert/strict'
import { stones } from '#game/world/terrain/terrain.mjs'
import { motionSet } from '#game/replay/schema.mjs'
import { out } from '#tests/support/character.mjs'
import { equalArray } from '#tests/support/equal-array.mjs'
import { garden } from '#tests/support/replay-garden.mjs'

test('两石间的 0.5 起始脚印在首次播放、倒回及切回新版时服从各自的动作版本', async () => {
  // The right heel faces a second stone. Only the new standing pose tucks it in.
  const [x, z, r] = stones[1]
  const rad = Math.PI / 180
  const at = {
    x: x - (r + 1.36) * Math.sin(31 * rad),
    z: z - (r + 1.36) * Math.cos(31 * rad),
    yaw: 92 * rad
  }
  const { k, d, tape, step } = garden({ at, auto: false, delay: 5 })
  const heel = 'HR.groundX'
  const modern = k.st.p[heel]
  const original = d.base[heel]
  assert.notEqual(modern, original)
  // No motionSet or origin in this stock 0.5 recording. During the delay
  // the reset pose itself is on screen, even with no events in the take.
  const old = {
    format: 'kitten.field.1',
    bind: 'kitten.neutral.1',
    hz: 120,
    clips: {},
    start: {
      ...at,
      camera: [0, 0.1, 11, 0],
      enabled: true,
      soft: 0.5,
      delay: 5,
      name: '自然',
      track: true,
      values: {}
    },
    steps: 2,
    events: []
  }
  for (const take of [old, { ...old, motionSet }]) {
    tape.run = take
    tape.play()
    step()
    assert.equal(k.st.p[heel], take === old ? original : modern)
    const pose = { ...k.st.p }
    k.skin(out)
    const first = out.slice()
    step()
    assert.ok(await tape.seek(1))
    assert.deepEqual(k.st.p, pose)
    k.skin(out)
    equalArray(out, first, take === old ? '旧录像倒回后的蒙皮坐标' : '新版倒回后的蒙皮坐标')
    tape.takeOver()
    assert.equal(d.lively, true)
  }
})
