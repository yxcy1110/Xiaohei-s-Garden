import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from '#three/three.module.js'
import { rot } from '#core/math.mjs'
import { TICKS_PER_FRAME } from '#core/time.mjs'
import { paws, footprint } from '#character/rig/stance.mjs'
import { signedVolume } from '#character/mesh/measure.mjs'
import { Control, LEAD, ROAM } from '#game/controls/control.mjs'
import { skills } from '#game/life/needs.mjs'
import { saveField, restoreField } from '#game/replay/seek.mjs'
import { height } from '#game/world/terrain/terrain.mjs'
import { out, idx, V, cross } from '#tests/support/character.mjs'
import { garden, prove } from '#tests/support/replay-garden.mjs'

const options = { seed: 1088, auto: true, delay: 5 }
const idle = { cam: -0.835 }
const [x, z] = rot(0, -1, idle.cam)
const walk = { x, z, ...idle }

// Use the kitten's own choice. Save the approach to the hill, before it
// reaches its goal and decides how to spend the next few seconds.
let approach
function hill({ w, tape, life, step }, version = skills) {
  w.basket = { cancel() {} }
  w.control = new Control(w, true)
  if (!approach) {
    step(420, idle)
    assert.equal(life.q.task.id, '散步')
    approach = saveField(tape)
  } else restoreField(tape, approach)
  life.q.skills = version
}
function stretch(g) {
  hill(g)
  g.step(130, idle)
  assert.equal(g.k.st.id, '伸腰')
  assert.equal(g.life.q.task, null)
}
function lead({ w, d }) {
  const t = d.t
  assert.ok(w.control.change(LEAD))
  assert.equal(d.id, '伸腰')
  assert.equal(d.t, t)
}

test('伸腰时换成手动，按方向才起步，空格在松键前跳出，读档和乱序定位相同', async () => {
  const { run, seen } = await prove('坡上接手', {
    options,
    setup(g) {
      hill(g)
      g.step(126, idle)
      g.k.s.toggle(false)
      g.step(4, idle)
    },
    during: [
      [
        0,
        g => {
          lead(g)
          g.push = walk
        }
      ],
      [49, g => g.d.request('跳跃')],
      [
        131,
        g => {
          g.push = idle
        }
      ]
    ],
    steps: 144,
    every: 16
  })
  assert.equal(run.start.life.skills, skills)
  assert.equal(seen[0].act, '伸腰')
  assert.equal(seen[2].act, '行走')
  assert.equal(seen[4].act, '跳跃')
  assert.notDeepEqual(seen[8].at, seen[0].at)
  assert.deepEqual(
    run.events.filter(e => e[1] === 'act'),
    [[49, 'act', '跳跃']]
  )
})

test('收回前掌时开录，单按空格和方向同时按空格都保留这一次起跳', async () => {
  for (const keys of [idle, walk]) {
    const { seen } = await prove('待跳', {
      options,
      setup(g) {
        stretch(g)
        lead(g)
        g.d.request('跳跃')
        g.step(8, keys)
        assert.equal(g.d.pending, '跳跃')
        g.push = keys
      },
      steps: 36,
      every: 6
    })
    assert.equal(seen[1].act, '站立')
    assert.equal(seen[4].act, '跳跃')
  }
})

test('轻触随手松开不补走，反向按住按新方向起步，点地保留目标，交回自主不补跳', () => {
  const g = garden(options)
  const { k, d, step, tape, w } = g
  stretch(g)
  lead(g)
  step(8, idle)
  assert.equal(d.id, '伸腰')
  const row = saveField(tape)
  const { x: x0, z: z0 } = k.st
  step(2, walk)
  step(48, idle)
  assert.equal(k.st.id, '站立')
  assert.deepEqual([k.st.x, k.st.z], [x0, z0])
  restoreField(tape, row)
  step(6, walk)
  step(54, { x: -x, z: -z, ...idle })
  assert.equal(k.st.id, '行走')
  assert.ok((k.st.x - x0) * x + (k.st.z - z0) * z < 0)
  restoreField(tape, row)
  const aim = g.near(2)
  assert.ok(d.point(aim.x, aim.z))
  step(36, idle)
  assert.equal(k.st.id, '行走')
  assert.ok(d.destination)
  restoreField(tape, row)
  d.request('跳跃')
  step(3, idle)
  w.control.change(ROAM)
  step(48, idle)
  assert.equal(d.pending, '')
  assert.equal(k.st.id, '站立')
})

test('只剩几步的伸腰自然收尾，不再多等一次淡入，不漏掉跳跃', () => {
  const g = garden(options)
  const { d, k, tape, life, step } = g
  hill(g)
  step(311, idle)
  lead(g)
  const saved = saveField(tape)
  for (const next of ['行走', '跳跃']) {
    restoreField(tape, saved)
    const t = d.t
    if (next === '跳跃') d.request(next)
    step(1, walk)
    assert.ok(d.id === '伸腰' && d.t > t)
    step(11, walk)
    assert.equal(k.st.id, next)
    assert.ok(!life.q.pastime)
    assert.equal(d.pending, '')
  }
})

test('早期来访、替换的曲线和玩家亲自点的伸腰都要做完整', () => {
  const g = garden(options)
  const { step, d, tape, life } = g
  for (const version of [0, 1]) {
    hill(g, version)
    tape.record()
    step(130, idle)
    lead(g)
    step(60, walk)
    assert.equal(d.id, '伸腰')
    tape.stop(false)
    life.begin(9, false)
    tape.play()
    step(190)
    assert.equal(tape.strays, 0)
    assert.equal(life.q.skills, version)
    assert.equal(d.id, '伸腰')
    tape.takeOver()
    assert.equal(life.q.skills, skills)
    assert.ok(!life.q.pastime)
    step(12, walk)
    assert.equal(d.id, '伸腰')
  }
  g.until('重新站稳', () => d.id === '站立', 240, idle)
  d.request('伸腰')
  step(60, idle)
  step(60, walk)
  assert.equal(d.id, '伸腰')
  hill(g)
  d.lib.伸腰 = structuredClone(d.lib.伸腰)
  step(130, idle)
  lead(g)
  step(60, walk)
  assert.equal(d.id, '伸腰')
})

test('自主伸腰的收脚和起步逐步检查真实爪底、脚印、体积和穿插', () => {
  const g = garden(options)
  stretch(g)
  lead(g)
  const { k, step } = g
  const prints = [],
    v = new Vector3()
  const prev = out.slice()
  for (let i = 0; i <= 46; i++) {
    if (i) step(1, walk)
    const { st, s } = k
    k.skin(out)
    const tet = s.volume()
    assert.ok(!s.failed && !tet.flipped && tet.min > 0.18)
    assert.ok(Math.abs(signedVolume(out, idx) / V - 1) < 0.02)
    assert.equal(cross(out).length, 0)
    if (i) {
      let d = 0
      for (let j = 0; j < out.length; j += 3)
        d = Math.max(
          d,
          (out[j] - prev[j]) ** 2 + (out[j + 1] - prev[j + 1]) ** 2 + (out[j + 2] - prev[j + 2]) ** 2
        )
      assert.ok(d < 0.12 ** 2, '单步顶点位移 ' + Math.sqrt(d))
    }
    prev.set(out)
    let lowest = Infinity
    for (const [j, { ids }] of k.g.soles.rows.entries()) {
      let gap = Infinity
      for (const index of ids) {
        k.g.toWorld(v.fromArray(out, index * 3))
        gap = Math.min(gap, v.y - height(v.x, v.z, st.y))
      }
      lowest = Math.min(gap, lowest)
      if (st.p[paws[j] + '.stance'] < 99.95) {
        prints[j] = null
        continue
      }
      assert.ok(gap > -0.009 && gap < 0.012, paws[j] + ' 离地 ' + gap)
      const pad = k.g.toWorld(footprint(out, ids))
      prints[j] ??= pad
      assert.ok(Math.hypot(pad.x - prints[j].x, pad.z - prints[j].z) < 0.007)
    }
    assert.ok(lowest < 0.012, '四掌同时离地 ' + lowest)
  }
  assert.equal(k.st.id, '行走')
})

test('挠耳和揣手接手后先收腿再起步，中途读档时同样不会挤进腹部', () => {
  for (const [id, frame] of [
    ['挠耳', 38],
    ['揣手', 58]
  ]) {
    const { k, d, w, life, tape, step } = garden(options)
    w.basket = { cancel() {} }
    w.control = new Control(w, true)
    // Start at the end of a walk, when the kitten chose its own gesture.
    d.request(id)
    step(1, idle)
    life.q.pastime = id
    step(frame * TICKS_PER_FRAME - 1, idle)
    assert.equal(d.id, id)
    assert.ok(w.control.change(LEAD))
    step(7, walk)
    assert.equal(d.id, '站立')
    assert.equal(d.unfold, id)
    const bookmark = saveField(tape)
    const positions = []
    for (let i = 0; i < 48; i++) {
      step(1, walk)
      k.skin(out)
      assert.equal(cross(out).length, 0, id + ' 收腿第 ' + i + ' 步')
      assert.ok(!k.s.volume().flipped && Math.abs(signedVolume(out, idx) / V - 1) < 0.02)
      if (i % 12 === 0) positions.push(out.slice())
    }
    assert.equal(k.st.id, '行走')
    assert.equal(d.unfold, '')
    restoreField(tape, bookmark)
    assert.equal(d.unfold, id)
    for (const [i, pose] of positions.entries()) {
      step(i ? 12 : 1, walk)
      k.skin(out)
      assert.deepEqual(out, pose)
    }
  }
})
