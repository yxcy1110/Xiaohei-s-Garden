import assert from 'node:assert/strict'
import test from 'node:test'
import { put, sample, validate } from '#animation/motion.mjs'
import { WorldCat } from '#character/physics/world-cat.mjs'
import { pack } from '#character/playback/pose-frame.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { TICKS_PER_FRAME } from '#core/time.mjs'
import { Pipeline } from '#game/character/pipeline.mjs'
import { PoseStream } from '#studio/playback/pose-stream.mjs'
import { K, inverses, rest } from '#tests/support/character.mjs'
import { equalArray } from '#tests/support/equal-array.mjs'
import { gameLibrary } from '#tools/build/content.mjs'

const contact = rig => rig.states.map(({ id, fk, weight }) => [id, fk, weight])

test('编辑爪子 FK、锁定和支撑权重后，工作室的姿势包与同步求解逐步同力', () => {
  const clip = gameLibrary().站立
  const direct = new Rig(K, inverses)
  const cached = new Rig(K, inverses)
  const fk = direct.pose(sample(clip, 1)).match('FL', 'fk', 1)
  for (const [key, value] of Object.entries(fk)) put(clip, key, 1, value)
  put(clip, 'FL.fk', 2, 0)
  put(clip, 'FR.lock', 1, 1)
  put(clip, 'FR.weight', 1, 73)
  put(clip, 'FR.stance', 1, 0)
  put(clip, 'FR.lock', 2, 0)
  validate(clip)
  const [a, b] = [direct, cached].map(rig => {
    const s = new WorldCat(rig.pose(sample(clip, 0)), rest)
    s.configure(clip.physics)
    s.toggle(true)
    s.mix = 1
    s.seek()
    return s
  })
  const stream = new PoseStream(cached)
  stream.clip = clip
  for (let step = 1; step <= 2 * TICKS_PER_FRAME; step++) {
    const t = step / TICKS_PER_FRAME
    const p = sample(clip, t)
    stream.put(step, pack(direct.pose(p)))
    stream.pose(clip, t, p)
    assert.ok(stream.attached)
    assert.deepEqual(contact(cached), contact(direct))
    a.tick(true)
    b.tick(true)
    if (step === TICKS_PER_FRAME) {
      assert.ok(a.contact.some((v, i) => a.kind[i] === 6 && v > 0))
      assert.ok(a.contact.every((v, i) => a.kind[i] !== 5 || v === 0))
    }
    for (const key of ['contact', 'speed', 'p', 'vel']) equalArray(b[key], a[key], `第 ${step} 步 ${key}`)
  }
  equalArray(b.skin(rest.slice()), a.skin(rest.slice()), '缓存与同步求解的蒙皮坐标')
  stream.full()
  assert.deepEqual(cached.states, direct.states)
})

test('小院首次命中没有旧爪状态，下一包恢复普通站姿仍按当前动作承重', () => {
  const p = sample(gameLibrary().站立, 0)
  const edit = { p: { ...p, 'HL.lock': 1, 'HL.weight': 64.75, 'HR.fk': 1 } }
  const direct = new Rig(K, inverses)
  const cached = new Rig(K, inverses)
  const pipe = new Pipeline(cached, false)
  pipe.delay = 1
  cached.states = undefined
  assert.equal(pipe.push(edit), null)
  for (const next of [{ p }, edit]) {
    const row = pipe.queue[0]
    row.packet = pack(direct.pose(row.state.p))
    assert.equal(pipe.push(next), row.state)
    assert.deepEqual(contact(cached), contact(direct))
  }
  assert.equal(pipe.hits, 2)
})
