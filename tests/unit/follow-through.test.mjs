import test from 'node:test'
import assert from 'node:assert/strict'
import { K, r, rest, inverses, out, cross } from '#tests/support/character.mjs'
import { gameLibrary, loadClip } from '#tools/build/content.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { Kit } from '#game/simulation.mjs'
import { Environment } from '#game/world/environment.mjs'
import { Replay } from '#game/replay/replay.mjs'
import { subdivide } from '#character/mesh/binding.mjs'
import { feet } from '#animation/motion.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { followThrough, pulse, scored } from '#game/movement/follow-through.mjs'

const lib = gameLibrary()
const flat = { x: -9.47, z: -10.51, yaw: Math.PI / 2 }
const ahead = { x: 1, z: 0 },
  run = { x: 1, z: 0, fast: true },
  back = { x: -1, z: 0, fast: true },
  creep = { x: -1, z: 0, slow: true }
// Ticks, input, requested action.
const outing = [
  [12],
  [140, ahead],
  [130],
  [120, run],
  [170],
  [70, run],
  [90, back],
  [150],
  [90, creep],
  [120],
  [220, {}, '轻推'],
  [160, {}, '拨球'],
  [210, {}, '扑蝶']
]
// lively also selects the gait entry phase. Keep that clock and silence only
// the pose layer when measuring its contribution, even across gait changes.
class WithoutFollowThrough extends Driver {
  get following() {
    return false
  }
}
function make(lively = true, Type = Driver) {
  const d = new Type({ ...lib })
  d.lively = lively
  d.reset(flat)
  return d
}
const inputs = rows =>
  rows.flatMap(([n, axis = {}, act]) => Array.from({ length: n }, (_, i) => [axis, i ? null : act]))
function advance(d, [axis, act]) {
  if (act) d.request(act)
  return d.step(axis)
}
const play = (d, rows) => inputs(rows).map(q => advance(d, q))
const plain = play(make(true, WithoutFollowThrough), outing),
  lively = play(make(true), outing)
const offset = (i, key) => lively[i].p[key] - plain[i].p[key]
// Offsets of the layer alone on a copy of the present pose.
function layer(d, base = d.lastBody) {
  const p = { ...base }
  followThrough(d, p)
  return Object.fromEntries(Object.keys(p).map(k => [k, p[k] - base[k]]))
}

test('加上余动后路线、脚掌、脊柱和五官逐步不变', () => {
  const route = ['x', 'y', 'z', 'yaw', 'id', 't', 'speed', 'arch', 'bearing', 'air']
  const kept = new RegExp(
    '^(' + [...feet, 'travel', 'root', 'spine', 'stride', 'mouth', 'eyes', 'eyeL', 'eyeR'].join('|') + ')\\.'
  )
  const ids = new Set()
  for (let i = 0; i < plain.length; i++) {
    const a = plain[i],
      b = lively[i]
    ids.add(b.id)
    for (const key of route) assert.equal(b[key], a[key], key + ' 第 ' + i + ' 步')
    assert.deepEqual(b.pin, a.pin)
    for (const key in a.p) if (kept.test(key)) assert.equal(b.p[key], a.p[key], key + ' 第 ' + i + ' 步')
    // The suspension measures the trunk in a gait. Sinking there lifts the paws.
    if (['行走', '疾跑', '慢走'].includes(b.id) && !(plain[i - 30]?.id === '站立'))
      assert.equal(offset(i, 'body.depth'), 0)
  }
  for (const id of ['行走', '疾跑', '慢走', '站立', ...scored]) assert.ok(ids.has(id), '没有走到 ' + id)
})

test('关闭后，或换成导入的曲线后，姿势与原动作完全相同', () => {
  const old = play(make(false), outing),
    original = play(make(false, WithoutFollowThrough), outing)
  for (let i = 0; i < old.length; i++) assert.deepEqual(old[i].p, original[i].p, '0.5 第 ' + i + ' 步')
  const d = make()
  for (const id of Object.keys(d.lib)) d.lib[id] = { ...d.lib[id] }
  const own = play(d, outing)
  for (let i = 0; i < plain.length; i++) assert.deepEqual(own[i].p, plain[i].p, '第 ' + i + ' 步')
  // One edited clip opts out alone, its neighbours stay lively.
  const e = make()
  e.lib.行走 = { ...e.lib.行走 }
  e.id = '行走'
  assert.notEqual(e.lib.行走, lib.行走)
  const mixed = play(e, [[12], [140, ahead], [60]])
  for (let i = 60; i < 150; i++) assert.deepEqual(mixed[i].p, plain[i].p, '行走第 ' + i + ' 步')
  assert.ok(mixed.slice(160).some((q, i) => q.p['tail3.up'] !== plain[160 + i].p['tail3.up']))
})

test('同样的输入逐位相同，从中途恢复也一样，不需要额外状态', () => {
  assert.deepEqual(
    play(make(), outing).map(q => q.p),
    lively.map(q => q.p)
  )
  const shared = new Set(['lib', 'solid', 'trail', 'base', 'strides', 'plants', 'mood', 'motor', 'sights'])
  const steps = inputs(outing)
  // Walking, sitting back, at a gallop, reversing and in the middle of a push.
  for (const at of [90, 170, 350, 640, 1240]) {
    const a = make()
    for (const q of steps.slice(0, at)) advance(a, q)
    assert.ok('lively' in a)
    const own = Object.fromEntries(
        Object.entries(a).filter(([k, v]) => !shared.has(k) && typeof v !== 'function')
      ),
      row = structuredClone({
        own,
        pads: a.plants.pads,
        offset: a.plants.offset,
        mood: a.mood,
        motor: a.motor
      })
    const b = make(false)
    Object.assign(b, row.own)
    Object.assign(b.plants, { pads: row.pads, offset: row.offset })
    Object.assign(b.mood, row.mood)
    Object.assign(b.motor, row.motor)
    for (let i = at; i < Math.min(at + 150, steps.length); i++)
      assert.deepEqual(advance(b, steps[i]).p, lively[i].p, '从 ' + at + ' 恢复后第 ' + i + ' 步')
  }
})

test('小动作的余动在首尾归零且没有折角，耳朵先动、尾尖最后', () => {
  for (const id of scored) {
    const d = make(),
      end = lib[id].end,
      at = t => layer(Object.assign(d, { id, t }), d.base)
    const rows = Array.from({ length: end * 5 + 1 }, (_, i) => at(i / 5))
    const peak = {}
    for (const row of rows) for (const k in row) peak[k] = Math.max(peak[k] ?? 0, Math.abs(row[k]))
    const used = Object.keys(peak).filter(k => peak[k] > 1e-9)
    assert.ok(used.some(k => k.startsWith('ear')) && used.some(k => k.startsWith('tail')))
    for (const k of used) {
      assert.ok(Math.abs(rows[0][k]) < 1e-9 && Math.abs(rows.at(-1)[k]) < 1e-9, id + ' ' + k)
      // One 120 Hz step from the end the offset is still a small share.
      assert.ok(
        Math.abs(rows[1][k]) < 0.03 * peak[k] && Math.abs(rows.at(-2)[k]) < 0.03 * peak[k],
        id + ' ' + k
      )
    }
    if (id === '扑蝶') continue
    const rise = k => rows.findIndex(row => Math.abs(row[k]) > 0.5 * peak[k])
    assert.ok(rise('earR.tilt') < rise('earL.tilt'), id)
    assert.ok(rise('earL.tilt') < rise('tail3.side'), id)
  }
})

test('抬爪前先移重心，伸腰交替压肩，坐姿看向两侧时尾尖稍后追上', () => {
  const d = make()
  const at = (id, t) => layer(Object.assign(d, { id, t }), d.base)
  for (const id of scored) {
    const plant = at(id, 0.16 * lib[id].end),
      reach = at(id, 0.44 * lib[id].end)
    assert.ok(plant['chest.x'] > reach['chest.x'])
    assert.ok(reach['chest.yaw'] > 0 && reach['hips.yaw'] < 0)
    assert.ok(plant['tail1.side'] * reach['tail1.side'] < 0)
  }
  const left = at('伸腰', 23),
    right = at('伸腰', 38)
  assert.ok(left['chest.x'] * right['chest.x'] < 0)
  for (const q of [left, right]) assert.ok(q['chest.x'] * q['hips.x'] < 0)
  assert.ok(at('坐姿', 25)['chest.yaw'] < 0 && at('坐姿', 56)['chest.yaw'] > 0)
  assert.ok(at('坐姿', 33)['tail3.side'] > 15 && at('坐姿', 62)['tail3.side'] < -15)
  for (const id of ['伸腰', '坐姿']) {
    for (const t of [0, lib[id].end]) assert.ok(Object.values(at(id, t)).every(v => Math.abs(v) < 1e-9))
    const inputs = [[20], [550, {}, id]]
    const edited = make()
    edited.lib[id] = { ...lib[id] }
    const reference = play(make(true, WithoutFollowThrough), inputs)
    const actual = play(edited, inputs)
    assert.ok(actual.some(s => s.id === id))
    for (const [i, s] of actual.entries()) if (s.id === id) assert.deepEqual(s.p, reference[i].p)
  }
})

test('步态循环首尾相接，两只耳朵在各自的前脚落地时先后让一下', () => {
  for (const [axis, id] of [
    [ahead, '行走'],
    [run, '疾跑'],
    [creep, '慢走']
  ]) {
    const d = make()
    play(d, [[150, axis]])
    assert.equal(d.id, id)
    const at = phase => layer(Object.assign(d, { phase }))
    const a = at(0),
      z = at(1 - 1e-6)
    for (const k in a) assert.ok(Math.abs(a[k] - z[k]) < 1e-3, id + ' ' + k)
    if (id !== '行走') continue
    const low = key => {
      const rows = Array.from({ length: 120 }, (_, i) => at(i / 120)[key])
      return rows.indexOf(Math.min(...rows)) / 120
    }
    const left = low('earL.tilt'),
      right = low('earR.tilt')
    // Forepaws land at frames 3 and 9 of 12.
    assert.ok(left > 0.25 && left < 0.5, '左耳 ' + left)
    assert.ok(right > 0.75, '右耳 ' + right)
  }
})

test('交替承重时肩髋错开四分之一步，头和尾根向反方向平衡', () => {
  const d = make()
  play(d, [[150, ahead]])
  const at = phase => layer(Object.assign(d, { phase }), d.base)
  const rows = [0, 0.25, 0.5, 0.75].map(at)
  for (const [i, p] of rows.entries()) {
    const next = rows[(i + 1) % 4]
    if (i % 2) {
      assert.ok(Math.abs(p['hips.x']) > 0.02)
      assert.ok(p['hips.x'] * p['tail1.side'] < 0)
      assert.ok(p['hips.x'] * next['chest.x'] > 0)
      assert.ok(p['hips.yaw'] * p['chest.yaw'] < 0)
    } else {
      assert.ok(Math.abs(p['chest.x']) > 0.014)
      assert.ok(p['chest.roll'] * p['head.cant'] < 0)
    }
    for (const key of ['chest.x', 'hips.x', 'chest.roll', 'hips.roll', 'tail1.side'])
      assert.ok(Math.abs(p[key] + rows[(i + 2) % 4][key]) < 1e-6, key)
  }
})

test('疾跑腾空时肩髋拉开，收腿时靠拢，头部抵消一部分肩部扭转', () => {
  const d = make()
  play(d, [[150, run]])
  const at = phase => layer(Object.assign(d, { phase }), d.base)
  const spread = p => p['chest.z'] - p['hips.z']
  assert.ok(spread(at(0)) > 0.055)
  assert.ok(spread(at(0.5)) < -0.055)
  for (const p of [at(0.25), at(0.75)]) {
    assert.ok(Math.abs(p['chest.yaw']) > 2.5)
    assert.ok(Math.abs(p['chest.yaw'] + p['head.turn']) < 1)
    assert.ok(p['chest.yaw'] * p['hips.yaw'] < 0)
  }
})

test('刹住以后身体先沉、右耳、左耳、尾尖依次收住，随后完全安静', () => {
  const from = lively.findIndex((q, i) => i > 400 && q.id === '站立'),
    span = Array.from({ length: 110 }, (_, i) => from + i)
  const peak = key => span.reduce((a, i) => (offset(i, key) > offset(a, key) ? i : a), from)
  const order = ['body.depth', 'earR.stand', 'earL.stand', 'tail.tuck'].map(k => {
    // The tail still carries its hook from the gait at first.
    if (k === 'tail.tuck')
      return span.slice(48).reduce((a, i) => (offset(i, k) > offset(a, k) ? i : a), from + 48)
    return peak(k)
  })
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
    order.join(' ')
  )
  assert.equal(new Set(order).size, 4)
  assert.ok(offset(order[0], 'body.depth') > 0.02)
  // A second of rest after a walk, and nothing keeps swinging.
  const d = make(),
    still = make(true, WithoutFollowThrough),
    rows = [[140, ahead], [600]]
  const a = play(d, rows).at(-1),
    b = play(still, rows).at(-1)
  for (const k in a.p) assert.ok(Math.abs(a.p[k] - b.p[k]) < 1e-3, k + ' ' + (a.p[k] - b.p[k]))
})

test('每步的附加变化有上限，不会抽动', () => {
  const limit = { ear: 4.2, tail: 4, head: 1, action: 1.2 }
  for (let i = 1; i < lively.length; i++)
    for (const key in lively[i].p) {
      const most = limit[key.match(/^[a-z]*/)[0]]
      if (!most) continue
      const step = Math.abs(offset(i, key) - offset(i - 1, key))
      assert.ok(step < most, key + ' ' + step.toFixed(2) + ' 第 ' + i + ' 步 ' + lively[i].id)
    }
})

test('接管旧录像时余动淡入，不跳尾巴，不改路线和脚下节拍', () => {
  for (const [axis, at] of [
    [ahead, 110],
    [run, 100],
    [creep, 150]
  ]) {
    const a = make(false),
      b = make(false)
    let last = null
    for (let i = 0; i < at + 60; i++) {
      if (i === at) {
        b.lively = true
        b.fade()
      }
      const u = a.step(axis),
        v = b.step(axis)
      assert.deepEqual([v.x, v.z, v.yaw, v.id, v.t], [u.x, u.z, u.yaw, u.id, u.t])
      if (last && i >= at && i < at + 24)
        for (const k of ['tail1.up', 'tail2.up', 'tail3.up', 'tail.tuck'])
          assert.ok(Math.abs(v.p[k] - u.p[k] - last[k]) < 3.4, k + ' 第 ' + i + ' 步')
      last = Object.fromEntries(Object.keys(v.p).map(k => [k, v.p[k] - u.p[k]]))
    }
    assert.ok(['tail1.up', 'tail3.side'].some(k => Math.abs(last[k]) > 1))
  }
})

// The page around the shipped kit and tape is a stand-in, the solver is off.
function theatre() {
  const k = new Kit(new Rig(K, inverses), rest, { ...lib }, { physics: false }),
    none = () => {}
  k.environment = new Environment()
  const tape = new Replay(
    {
      kit: k,
      input: { clear: none },
      rig: { reset: none, yaw: -0.835, angle: 0.107, zoom: 11.72, pan: 0 },
      ui: { close: none, say: none, moodIcon: none, refresh: none, open: none },
      flush: none
    },
    loadClip('legacy', '引金-64帧')
  )
  k.reset(flat)
  const walk = {
    format: 'kitten.field.1',
    bind: 'kitten.neutral.1',
    hz: 120,
    start: tape.snapshot(),
    clips: {},
    steps: 320,
    events: [
      [0, 'input', 1, 0, false, -0.082, 0, 0, false],
      [230, 'input', 0, 0, false, -0.082, 0, 0, false]
    ]
  }
  const watch = n =>
    Array.from({ length: n }, () => {
      tape.tick({})
      return { ...k.st, p: { ...k.st.p } }
    })
  return { k, d: k.d, tape, walk, watch }
}
globalThis.requestAnimationFrame ??= fn => setTimeout(fn)

test('0.5 录像不带余动，0.6 录像带，导入曲线照画，定位以后仍然如此', async () => {
  const { d, tape, walk, watch } = theatre()
  const show = take => {
    tape.run = take
    tape.play()
    return watch(take.steps)
  }
  const old = show(walk)
  assert.equal(d.lively, false)
  const drawn = show({
    ...walk,
    motionSet: 2,
    clips: Object.fromEntries(['站立', '行走'].map(id => [id, { ...lib[id] }]))
  })
  assert.equal(d.lively, true)
  const now = show({ ...walk, motionSet: 2 })
  let changed = 0
  for (const [i, q] of old.entries()) {
    assert.deepEqual(q.p, drawn[i].p, '第 ' + i + ' 步')
    assert.deepEqual([now[i].x, now[i].z, now[i].id, now[i].t], [q.x, q.z, q.id, q.t])
    changed += now[i].p['tail3.up'] !== q.p['tail3.up']
  }
  assert.ok(changed > 150)
  // Bookmarks carry the switch along with the pose.
  for (const [take, rows] of [
    [walk, old],
    [{ ...walk, motionSet: 2 }, now]
  ]) {
    show(take)
    await tape.seek(170)
    assert.ok(tape.review.hits > 0)
    assert.equal(d.lively, !!take.motionSet)
    tape.paused = false
    assert.deepEqual(watch(1)[0].p, rows[170].p)
  }
  tape.stop(false)
  assert.equal(d.lively, true)
})

test('完整起点没有余动标志或残留旧值时，回放、回到开头和书签都按动作版本', async () => {
  const { d, tape, watch } = theatre()
  for (let i = 0; i < 110; i++) tape.tick(ahead)
  assert.equal(d.id, '行走')
  tape.record()
  const live = Array.from({ length: 45 }, () => ({ ...tape.tick(ahead).p }))
  tape.stop(false)
  const source = JSON.stringify(tape.run)
  // The visit has an edited walk, the take has the factory one.
  const mine = (d.lib.行走 = { ...lib.行走 })
  for (const missing of [true, false]) {
    tape.run = JSON.parse(source)
    const { ctl } = tape.run.origin.data.state
    if (missing) delete ctl.lively
    else ctl.lively = false
    tape.play()
    assert.ok(d.following)
    assert.deepEqual(
      watch(45).map(q => q.p),
      live
    )
    for (const at of [25, 0]) {
      await tape.seek(at)
      assert.ok(d.following)
      tape.paused = false
      assert.deepEqual(watch(1)[0].p, live[at])
    }
    assert.ok(tape.review.hits > 0)
    tape.takeOver()
    assert.equal(d.lib.行走, mine)
    assert.ok(d.lively && !d.following)
    assert.equal(d.from, d.lastBody)
    tape.tick(ahead)
    const elapsed = d.mixTime
    assert.ok(elapsed > 0)
    tape.takeOver()
    assert.equal(d.mixTime, elapsed, '重复接管不能从头淡入')
  }
})

test('读取起点中途失败时，归还现场的动作、余动开关、策略和姿势', () => {
  const { d, k, tape, watch } = theatre()
  tape.record()
  watch(2)
  tape.stop(false)
  // The origin passes the shape check but cannot restore the active tail.
  Object.assign(tape.run.origin.data.state.tail, { active: true, best: null })
  const mine = (d.lib.行走 = { ...lib.行走 })
  d.lively = false
  k.pipe.delay = 2
  const { policy } = tape.life
  const before = structuredClone(k.st)
  assert.throws(
    () => tape.play(),
    e => /记录的起点/.test(e.message) && !!e.cause
  )
  assert.deepEqual([tape.mode, tape.saved, tape.origin], ['', null, null])
  assert.equal(d.lib.行走, mine)
  assert.equal(d.lively, false)
  assert.equal(tape.life.policy, policy)
  assert.equal(k.pipe.delay, 2)
  assert.deepEqual(k.st, before)
})

test('接管、退出、重录和坏文件之后，现场仍有余动，且不会突然出现', () => {
  const { k, d, tape, walk, watch } = theatre()
  const calm = (label, before) => {
    let last = before
    for (const { p } of watch(24)) {
      for (const key of ['tail1.up', 'tail2.up', 'tail3.up', 'tail.tuck'])
        assert.ok(Math.abs(p[key] - last[key]) < 4.5, label + ' ' + key + ' ' + (p[key] - last[key]))
      last = p
    }
  }
  const begin = take => {
    tape.run = take
    tape.play()
    return watch(130).at(-1).p
  }
  // From a take of 0.5, from an imported clip in a new one, and on leaving.
  const imported = { ...walk, motionSet: 2, clips: { 行走: { ...lib.行走 } } }
  for (const [label, take, leave] of [
    ['接管旧录像', walk, () => tape.takeOver()],
    ['接管带导入动作的新录像', imported, () => tape.takeOver()],
    ['退出旧录像', walk, () => tape.stop(false)]
  ]) {
    const last = begin(take)
    assert.equal(d.id, '行走')
    assert.equal(d.following, false, label)
    leave()
    assert.ok(d.lively && d.following, label)
    calm(label, last)
  }
  // The player's own drawn walk stays as drawn.
  const mine = { ...lib.行走 }
  d.lib.行走 = mine
  begin(walk)
  tape.takeOver()
  assert.equal(d.lib.行走, mine)
  assert.ok(d.lively && !d.following)
  d.lib.行走 = lib.行走
  // Same layer before and after: nothing to ease.
  begin({ ...walk, motionSet: 2 })
  const { from } = d
  tape.takeOver()
  assert.equal(d.from, from)
  // A built-in example borrows the transport and gives it back.
  const own = tape.run
  tape.preview(0)
  const first = watch(40).map(q => q.p)
  tape.play()
  assert.equal(d.lively, false)
  assert.deepEqual(
    watch(40).map(q => q.p),
    first
  )
  tape.stop(false)
  assert.equal(d.lively, true)
  assert.equal(tape.example, null)
  assert.equal(tape.run, own)
  tape.preview(0)
  watch(40)
  tape.takeOver()
  assert.equal(tape.run, own)
  assert.ok(d.following)
  assert.equal(d.from, d.lastBody)
  // Recording over a running old take starts a new one with the layer.
  begin(walk)
  tape.record()
  assert.equal(d.lively, true)
  const live = watch(60)
  tape.stop(false)
  assert.equal(tape.run.motionSet, 2)
  tape.play()
  assert.equal(d.lively, true)
  assert.deepEqual(
    watch(60).map(q => q.p),
    live.map(q => q.p)
  )
  tape.stop(false)
  // A refused file changes nothing.
  for (const bad of [
    { ...walk, motionSet: 3 },
    { ...walk, steps: -1 }
  ]) {
    tape.run = bad
    assert.throws(() => tape.play())
    assert.equal(d.lively, true)
    assert.equal(tape.mode, '')
  }
  assert.ok(!k.s.failed)
})

test('受惊或已竖耳时让出耳朵，不与注意力叠加', () => {
  const d = make()
  play(d, [[150, ahead]])
  d.phase = 0.4
  const free = layer(d)
  assert.ok(Math.abs(free['earL.tilt']) > 1)
  d.interest = { w: 1, fear: 1, ear: 0 }
  const taken = layer(d)
  for (const k in taken) if (k.startsWith('ear')) assert.equal(taken[k], 0, k)
  assert.equal(taken['tail1.up'], free['tail1.up'])
})

test('疾跑中急转时颈部不折进自己', () => {
  const rows = play(make(), [
    [108, run],
    [48, back]
  ])
  for (const i of [124, 128, 132, 136]) {
    assert.equal(rows[i].id, '疾跑')
    r.pose(rows[i].p)
    subdivide(K, r.cPose, out)
    assert.equal(cross(out).length, 0, '第 ' + i + ' 步')
  }
})

test('脉冲在两端值和斜率都为零', () => {
  assert.equal(pulse(0, 0, 1, 2), 0)
  assert.equal(pulse(1, 0, 1, 2), 1)
  assert.equal(pulse(2, 0, 1, 2), 0)
  assert.ok(pulse(0.01, 0, 1, 2) < 4e-4 && pulse(1.99, 0, 1, 2) < 4e-4)
})
