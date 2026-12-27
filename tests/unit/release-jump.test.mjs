import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from '#three/three.module.js'
import { nearestVertex } from '#character/interaction/grip.mjs'
import { paws, footprint } from '#character/rig/stance.mjs'
import { signedVolume } from '#character/mesh/measure.mjs'
import { handBack } from '#game/controls/control.mjs'
import { Kit } from '#game/simulation.mjs'
import { height, stones } from '#game/world/terrain/terrain.mjs'
import { r, rest, idx, out, cross, V } from '#tests/support/character.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { copy, garden, look } from '#tests/support/replay-garden.mjs'
import { lib } from '#tests/support/traverse.mjs'

const [x, z, radius] = stones[0]
const at = { x, z: z - radius - 2.7, yaw: 0.8 }
const grip = nearestVertex(rest, [0, 1.85, -0.35])

function raise(k, step, y = 0.12, duration = 20) {
  step(10)
  assert.ok(k.attach(grip, true))
  k.pull(0, y, 0)
  step(duration)
}

// Check the drawn sole against the actual ground. During free fall the
// clip's stance values alone cannot tell us whether a paw is supporting.
function push(k, step) {
  const load = [0, 0, 0, 0],
    prints = [],
    v = new Vector3()
  assert.equal(k.d.pending, '')
  for (let i = 0; i < 34; i++) {
    const { st, s, g } = k
    if (st.air > 0.01) break
    assert.equal(st.id, '跳跃')
    assert.ok(!s.body.override && !s.failed)
    k.skin(out)
    assert.equal(cross(out).length, 0)
    assert.ok(s.volume().min > 0.18 && Math.abs(signedVolume(out, idx) / V - 1) < 0.02)
    for (const [n, { ids }] of g.soles.rows.entries()) {
      if (st.p[paws[n] + '.stance'] < 99.95) continue
      load[n]++
      let gap = Infinity
      for (const j of ids) {
        g.toWorld(v.fromArray(out, 3 * j))
        gap = Math.min(gap, v.y - height(v.x, v.z, st.y))
      }
      assert.ok(gap > -0.009 && gap < 0.012, paws[n] + ' 离地 ' + gap)
      const q = g.toWorld(footprint(out, ids).clone())
      prints[n] ??= q
      assert.ok(Math.hypot(q.x - prints[n].x, q.z - prints[n].z) < 0.007)
    }
    step(1)
  }
  assert.deepEqual(load, [19, 19, 23, 23])
  assert.ok(k.st.air > 0.01 && k.s.body.h > 0)
}

function scene(delay) {
  const k = new Kit(r, rest, lib, { solid: stage() })
  k.pipe.delay = delay
  k.reset(at)
  const step = n => {
    for (let i = 0; i < n; i++) k.tick({})
  }
  return { k, step }
}

for (const high of [false, true])
  test(high ? '高放后按跳，重力下落和回弹不改，二次触地再蹬起' : '低放后按跳，先压实四掌再蹬起', () => {
    const delay = high ? 5 : 0
    function drop(jump) {
      const { k, step } = scene(delay)
      const b = k.s.body
      raise(k, step, high ? 1.3 : 0.12, high ? 64 : 20)
      assert.ok(b.h > (high ? 1 : 0.04))
      k.release()
      const fall = []
      for (let i = 0; i < (high ? 100 : 34); i++) {
        if (jump && i === 1) assert.ok(k.d.request('跳跃'))
        step(1)
        if (k.d.id === '跳跃') {
          assert.ok(jump)
          step(delay)
          push(k, step)
          return fall
        }
        if (jump && i >= 1) assert.equal(k.d.pending, '跳跃')
        fall.push([b.h, b.vy, b.grounded, b.touchDown, b.normal])
      }
      assert.ok(!jump, '起跳指令没有得到响应')
      return fall
    }
    const free = drop(false),
      lead = drop(true)
    assert.deepEqual(lead, free.slice(0, lead.length))
    const first = lead.findIndex(q => q[3])
    assert.ok(first > 0)
    if (high) {
      assert.ok(lead.slice(first).some(([h]) => h > 0.05))
      assert.equal(lead.filter(q => q[3]).length, 2)
    }
    const last = lead.findLastIndex(q => q[3])
    assert.ok(lead.length - last <= 10, '实际触地后及时回应')
    assert.ok(lead.at(-1)[2] && lead.at(-1)[0] <= 0)
  })

test('手中按跳后贴地松手，第一步就蓄力，脚掌不被收腹动作带起', () => {
  const { k, step } = scene(0)
  raise(k, step, -0.04, 50)
  k.d.request('跳跃')
  step(5)
  assert.ok(k.s.body.grounded && k.st.id === '站立')
  k.release()
  step(1)
  push(k, step)
})

test('等待落地期间再次抓起、改选动作或切回自主，旧跳跃都不会补发', () => {
  for (const change of ['重抓', '坐下', '自主']) {
    const { k, step, w } = garden({ at, auto: false })
    raise(k, step)
    k.release()
    k.d.request('跳跃')
    step(2)
    assert.equal(k.d.pending, '跳跃')
    if (change === '重抓') {
      assert.ok(k.attach(grip, true))
      step(2)
      k.release()
    } else if (change === '坐下') k.d.request('坐下')
    else {
      handBack(w)
      w.env.life.command('自主', k)
    }
    assert.notEqual(k.d.pending, '跳跃')
    step(6)
    assert.equal(k.d.id, change === '坐下' ? '坐下' : '站立')
  }
})

test('手中和松手等待中开始录制，异页回放、乱序定位都只蹬地一次', async () => {
  for (const held of [true, false]) {
    const live = garden({ at, delay: held ? 5 : 0, auto: false })
    const { k, step, tape } = live
    raise(k, step)
    if (held) tape.record()
    else k.release()
    assert.ok(!k.s.active && k.s.body.override)
    step(1)
    k.d.request('跳跃')
    step(2)
    assert.equal(k.d.pending, '跳跃')
    if (!held) tape.record()
    const frames = [look(live)]
    for (const ticks of [5, 5, 5, 8, 23]) {
      step(ticks)
      frames.push(look(live))
    }
    assert.ok(k.st.air > 0 && !k.s.body.override)
    tape.stop(false)
    assert.equal(tape.run.events.filter(q => q[1] === 'act').length, held ? 1 : 0)
    const other = garden({ delay: held ? 0 : 5 })
    other.tape.run = copy(tape.run)
    other.tape.play()
    for (const frame of frames) {
      other.step(frame.tick - other.tape.t)
      assert.deepEqual(look(other), frame)
    }
    for (const i of [2, 0, 4, 1, 3, 5]) {
      assert.equal(await other.tape.seek(frames[i].tick), true)
      assert.deepEqual(look(other), frames[i])
    }
    assert.equal(other.tape.strays, 0)
    other.tape.stop(false)
  }
})

test('0.5 录制保留松手后原有的起跳时刻和物理交接', async () => {
  const { k, tape, step } = garden({ at, delay: 0, auto: false })
  tape.run = {
    format: 'kitten.field.1',
    bind: 'kitten.neutral.1',
    hz: 120,
    start: { ...tape.snapshot(), life: undefined },
    steps: 64,
    events: [
      [10, 'grip', grip, true],
      [10, 'pull', 0, 0.12, 0],
      [30, 'drop'],
      [31, 'act', '跳跃']
    ]
  }
  tape.play()
  step(32)
  const start = () => {
    assert.ok(!k.d.lively && k.s.body.override && !k.s.body.grounded)
    assert.equal(k.st.id, '跳跃')
    assert.equal(+k.st.t.toFixed(2), 0.21)
  }
  start()
  step(22)
  assert.equal(await tape.seek(32), true)
  start()
  tape.stop(false)
})
