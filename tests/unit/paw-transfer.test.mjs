// The small step at both ends of eating, drinking, picking up, putting down and
// the gate. A pad may get another print only while it bears nothing. Everything
// that is not a paw, takes of 0.5 and the player's own clips stay as they were.
import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { feet, sample } from '#animation/motion.mjs'
import { signedVolume } from '#character/mesh/measure.mjs'
import { footprint, pawRegions } from '#character/rig/stance.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { pawPlan, transferPaws } from '#game/movement/paw-transfer.mjs'
import { Replay } from '#game/replay/replay.mjs'
import { Kit } from '#game/simulation.mjs'
import { Environment } from '#game/world/environment.mjs'
import { height } from '#game/world/terrain/terrain.mjs'
import { stagePoint } from '#game/world/terrain/units.mjs'
import { K, V, cross, idx, inverses, out, r, rest } from '#tests/support/character.mjs'
import { gameLibrary, loadClip } from '#tools/build/content.mjs'
import { Vector3 } from '#three/three.module.js'

const lib = gameLibrary()
const flat = stagePoint({ x: 6, z: -43, yaw: Math.PI }),
  slope = stagePoint({ x: -40.85, z: 62.2, yaw: -Math.PI / 2 })
// On the ground all the way, and through the gate.
const grounded = ['进食', '喝水', '叼起', '放球'],
  moved = [...grounded, '穿梭']
const diagonals = [
  ['FL', 'HR'],
  ['FR', 'HL']
]
const paw = /^(FL|FR|HL|HR)\.(groundX|groundZ|stance|y)$/
const print = (p, f) => [p[f + '.groundX'], p[f + '.groundZ']]
// Every 120 Hz step of a clip, as drawn and as played.
const frames = id =>
  Array.from({ length: lib[id].end * 5 + 1 }, (_, i) => {
    const t = i / 5,
      drawn = sample(lib[id], t),
      p = { ...drawn }
    transferPaws(lib[id], t, p)
    return { t, drawn, p }
  })
const played = Object.fromEntries(moved.map(id => [id, frames(id)]))

test('只有落点换晚了的五个动作会改，其余动作逐帧不变', () => {
  assert.deepEqual(
    Object.keys(lib)
      .filter(id => pawPlan(lib[id]))
      .sort(),
    [...moved].sort()
  )
  for (const id of Object.keys(lib)) {
    if (moved.includes(id)) continue
    for (let i = 0; i <= 8; i++) {
      const t = (lib[id].end * i) / 8,
        p = sample(lib[id], t),
        q = { ...p }
      transferPaws(lib[id], t, q)
      assert.deepEqual(q, p, id)
    }
  }
})

test('爪垫只在完全不承重时换落点，对角两只轮流撑住全部体重，抬放没有折角', () => {
  for (const id of moved) {
    const rows = played[id],
      drawn = { loaded: 0, late: 0 }
    let changes = 0
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1],
        b = rows[i],
        at = `${id} 第 ${b.t} 帧`
      for (const f of feet) {
        const way = q => Math.hypot(...print(b[q], f).map((v, k) => v - print(a[q], f)[k])),
          load = q => Math.min(a[q][f + '.stance'], b[q][f + '.stance'])
        if (way('drawn') > 0.01 && load('drawn') > 40) drawn.late++
        if (way('p') > 0) {
          changes++
          assert.ok(load('p') < 1e-9, `${at} ${f} 承重 ${load('p')} 时换了落点`)
        }
        for (const [key, most] of [
          ['stance', 20],
          ['y', 0.02]
        ])
          assert.ok(Math.abs(b.p[`${f}.${key}`] - a.p[`${f}.${key}`]) < most, `${at} ${f}.${key} 突变`)
      }
      if (!grounded.includes(id)) continue
      const pairs = diagonals.map(pair => Math.min(...pair.map(f => b.p[f + '.stance'])))
      assert.ok(Math.max(...pairs) > 99.9, `${at} 没有一对爪子撑着 ${pairs}`)
    }
    // Four paws there and four paws back.
    assert.equal(changes, 8, id)
    assert.ok(drawn.late >= 8, id + ' 原曲线没有晚换落点，这项检查失效')
  }
})

test('除爪子以外的通道逐帧不变，嘴碰到东西时爪子也和原来一样', () => {
  for (const id of moved) {
    const rows = played[id]
    for (const { t, drawn, p } of rows)
      for (const key in drawn) if (!paw.test(key)) assert.equal(p[key], drawn[key], `${id} 第 ${t} 帧 ${key}`)
    for (const i of [0, rows.length - 1]) assert.deepEqual(rows[i].p, rows[i].drawn, id + ' 首尾')
  }
  // Bites, laps, the grasp and the release all fall between the two steps.
  for (const [id, from, to] of [
    ['进食', 10, 63],
    ['喝水', 10, 74],
    ['叼起', 10, 26],
    ['放球', 10, 26]
  ])
    for (const { t, drawn, p } of played[id])
      if (t >= from && t <= to) assert.deepEqual(p, drawn, `${id} 第 ${t} 帧`)
  // In the air the paws keep their weights and are not lifted once more.
  for (const { drawn, p } of played.穿梭)
    for (const f of feet) for (const key of ['.stance', '.y']) assert.equal(p[f + key], drawn[f + key])
})

// Nothing but the pads may differ on the way through the driver. A print may keep
// the last trace of the walk that was fading out when the pad came down.
const trace = 1e-5
const axes = { 站着: [40, {}], 走来: [90, { x: Math.sin(flat.yaw), z: Math.cos(flat.yaw) }] }
function act(id, [n, axis], { lively = true, own = false } = {}) {
  const d = new Driver({ ...lib })
  d.lively = lively
  if (own) for (const key of moved) d.lib[key] = structuredClone(lib[key])
  d.reset(flat)
  for (let i = 0; i < n; i++) d.step(axis)
  d.request(id)
  return Array.from({ length: Math.round(lib[id].end * 5) + 60 }, () => {
    const st = d.step({})
    return { ...st, p: { ...st.p } }
  })
}
const paws = p => Object.fromEntries(Object.entries(p).filter(([k]) => /^(FL|FR|HL|HR)\./.test(k)))

test('经过控制器以后承重的爪子不离开脚印，路线和时间不变，0.5 和导入的动作照旧', () => {
  for (const [name, way] of Object.entries(axes))
    for (const id of moved) {
      const now = act(id, way),
        own = act(id, way, { own: true }),
        old = act(id, way, { lively: false }),
        both = act(id, way, { lively: false, own: true })
      let jump = 0,
        differ = 0
      for (const [i, q] of now.entries()) {
        const at = `${name} ${id} 第 ${i} 步`
        for (const other of [own, old, both])
          for (const key of ['x', 'y', 'z', 'yaw', 'id', 't', 'speed', 'air'])
            assert.equal(q[key], other[i][key], at + ' ' + key)
        // Follow-through leaves the paws alone, so an imported clip has those of 0.5.
        assert.deepEqual(paws(own[i].p), paws(old[i].p), at)
        assert.deepEqual(both[i].p, old[i].p, at)
        differ += feet.some(
          f => q.p[f + '.stance'] !== old[i].p[f + '.stance'] || print(q.p, f)[0] !== print(old[i].p, f)[0]
        )
        // Until then the walk still fades out, on prints of its own.
        if (!(i && now[i - 1].id === id && now[i - 1].t > 3.7)) continue
        for (const f of feet) {
          const way = rows => Math.hypot(...print(rows[i].p, f).map((v, k) => v - print(rows[i - 1].p, f)[k]))
          if (Math.min(q.p[f + '.stance'], now[i - 1].p[f + '.stance']) > 1)
            assert.ok(way(now) < trace, `${at} ${f} 承重时挪了 ${way(now)}`)
          if (Math.min(old[i].p[f + '.stance'], old[i - 1].p[f + '.stance']) > 99)
            jump = Math.max(jump, way(old))
        }
        assert.ok(q.pin < trace, `${at} 脚印拉扯 ${q.pin}`)
      }
      // Handed back standing, on the very same prints.
      assert.equal(now.at(-1).id, '站立')
      assert.deepEqual(paws(now.at(-1).p), paws(old.at(-1).p), `${name} ${id} 交还时爪位不同`)
      assert.ok(jump > 0.1 && differ > 20, `${name} ${id} 对照没有突变，这项检查失效 ${jump} ${differ}`)
    }
})

// The page around the shipped kit and tape is a stand-in, the solver is off.
function theatre() {
  const none = () => {},
    k = new Kit(new Rig(K, inverses), rest, { ...lib }, { physics: false })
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
  const watch = n => Array.from({ length: n }, () => structuredClone(tape.tick({}).p))
  // The same picking up, as a take of 0.5.
  const aged = {
    format: 'kitten.field.1',
    bind: 'kitten.neutral.1',
    hz: HZ,
    start: tape.snapshot(),
    clips: {},
    steps: 220,
    events: [[0, 'act', '叼起']]
  }
  return { k, d: k.d, tape, watch, aged }
}
// How far a pad goes with weight on it, in one step.
const pull = (a, b, f) =>
  (Math.min(a[f + '.stance'], b[f + '.stance']) / 100) *
  Math.hypot(...print(a, f).map((v, i) => v - print(b, f)[i]))

test('0.6 录像逐步重现，定位到换脚途中也一样，0.5 录像保持原样', async () => {
  const { d, tape, watch, aged } = theatre(),
    { steps } = aged
  tape.record()
  d.request('叼起')
  const live = watch(steps)
  tape.stop(false)
  tape.run = JSON.parse(JSON.stringify(tape.run))
  tape.play()
  assert.deepEqual(watch(steps), live)
  // Each diagonal in the air once.
  for (const at of [24, 43, 145]) {
    await tape.seek(at)
    tape.paused = false
    assert.deepEqual(watch(1)[0], live[at], '定位到第 ' + at + ' 步')
  }
  tape.stop(false)
  tape.run = aged
  tape.play()
  assert.equal(d.lively, false)
  const before = watch(steps),
    most = rows => Math.max(...rows.flatMap((p, i) => (i ? feet.map(f => pull(p, rows[i - 1], f)) : [0])))
  assert.ok(most(before) > 0.1 && most(live) < 0.002, '0.5 录像也改了 ' + [most(before), most(live)])
})

test('换脚途中接管旧录像，爪子连着姿势淡入；玩家自己的动作接着照画', () => {
  const { d, tape, watch, aged } = theatre()
  const leave = (take, at, exit) => {
    tape.run = take
    tape.play()
    const last = watch(at).at(-1)
    assert.ok(d.id === '叼起' && !d.following)
    exit()
    return last
  }
  const calm = (label, last) => {
    for (const [i, p] of watch(26).entries()) {
      for (const f of feet) {
        const way = pull(p, last, f)
        assert.ok(way < 0.02, `${label} 后第 ${i} 步 ${f} 承重时挪了 ${way.toFixed(3)}`)
      }
      last = p
    }
  }
  // The old take still stands on prints that this version has left by now.
  const imported = { ...aged, motionSet: 2, clips: { 叼起: structuredClone(lib.叼起) } }
  for (const [label, take, at, exit] of [
    ['第 8.4 帧接管', aged, 42, () => tape.takeOver()],
    ['第 10 帧接管', aged, 50, () => tape.takeOver()],
    ['第 34 帧退出', aged, 170, () => tape.stop(false)],
    ['第 9 帧接管带导入动作的录像', imported, 45, () => tape.takeOver()]
  ]) {
    const last = leave(take, at, exit)
    assert.ok(d.lively && d.following, label)
    assert.equal(d.from, d.lastBody, label + ' 没有淡入')
    calm(label, last)
  }
  // And stands where it always did.
  watch(180)
  assert.equal(d.id, '站立')
  for (const f of feet)
    for (const [i, v] of [d.lastBody[f + '.stance'], ...print(d.lastBody, f)].entries())
      assert.ok(Math.abs(v - [100, ...print(d.base, f)][i]) < 1e-9, f + ' 没有站回原位 ' + v)
  // Nothing changes over, so nothing is eased.
  d.lib.叼起 = imported.clips.叼起
  const { from } = (leave(aged, 45, () => {}), d)
  tape.takeOver()
  assert.ok(d.lively && !d.following)
  assert.equal(d.from, from)
})
globalThis.requestAnimationFrame ??= fn => setTimeout(fn)

// The skin as it is drawn, contact and all, over both steps.
const gather = (name, min) => {
  const { renderOffsets: o, renderColumns: c, renderWeights: w } = K,
    own = new Set(K.regions[name]),
    ids = []
  for (let i = 0; i < o.length - 1; i++) {
    let sum = 0
    for (let j = o[i]; j < o[i + 1]; j++) if (own.has(c[j])) sum += w[j]
    if (sum > min) ids.push(i)
  }
  return ids
}
const soles = pawRegions.map(k => gather(k, 0.7)),
  trunk = ['body', 'head'].map(k => gather(k, 0.95))
function show(id, place, own) {
  const kit = new Kit(r, rest, { ...lib }, { physics: false }),
    { d, g } = kit
  if (own) d.lib[id] = structuredClone(lib[id])
  kit.reset(place)
  for (let i = 0; i < 24; i++) kit.tick({})
  d.request(id)
  const q = { slip: 0, drag: 0, lift: 0, jolt: 0, volume: 0, hits: 0, flips: 0 },
    seen = []
  for (let i = 0; i < 400; i++) {
    const st = kit.tick({})
    if (st.id !== id && seen.length) break
    // Nothing happens to the paws in the middle of a meal.
    if (st.id !== id || (st.t > 14 && st.t < lib[id].end - 18)) {
      if (st.id === id) seen.push(null)
      continue
    }
    kit.skin(out)
    const pads = soles.map((ids, j) => {
      const v = g.toWorld(footprint(out, ids))
      return { x: v.x, z: v.z, up: v.y - height(v.x, v.z, st.y), load: st.p[feet[j] + '.stance'] }
    })
    const parts = trunk.map(ids => {
      const v = new Vector3()
      for (const i of ids) v.add(new Vector3().fromArray(out, 3 * i))
      return g.toWorld(v.divideScalar(ids.length))
    })
    if (seen.length % 5 === 0) {
      q.volume = Math.max(q.volume, 100 * Math.abs(signedVolume(out, idx) / V - 1))
      q.hits += cross(out).length
      q.flips += r.volume().flipped
    }
    const a = seen.at(-1),
      b = seen.at(-2)
    seen.push({ pads, parts })
    if (!a) continue
    for (const [j, p] of pads.entries()) {
      const way = Math.hypot(p.x - a.pads[j].x, p.z - a.pads[j].z)
      if (Math.min(p.load, a.pads[j].load) > 99) q.slip = Math.max(q.slip, way)
      if (Math.min(p.up, a.pads[j].up) < 0.004) q.drag += way
      q.lift = Math.max(q.lift, p.up)
    }
    // Change of speed within one step.
    if (b)
      for (const [j, v] of parts.entries())
        q.jolt = Math.max(q.jolt, v.clone().addScaledVector(a.parts[j], -2).add(b.parts[j]).length() * HZ)
  }
  return q
}

test('画出来的爪垫承重时不滑、抬起再放下，身体和头不顿，皮肤完好', () => {
  for (const [id, place, name] of [
    ['进食', flat, '平地'],
    ['叼起', slope, '坡上']
  ]) {
    const now = show(id, place, false),
      old = show(id, place, true),
      detail = `${name} ${id} ${JSON.stringify({ now, old })}`
    // On a grade the contact holds the pad back, and the trunk takes the jerk.
    assert.ok(old.slip > 0.03, '对照没有突变，这项检查失效 ' + detail)
    assert.ok(now.slip < 0.004, '承重的爪子滑了 ' + detail)
    assert.ok(now.drag < old.drag * 0.5, '贴着地拖 ' + detail)
    assert.ok(now.lift > 0.015 && now.lift < 0.08, '抬爪高度不对 ' + detail)
    assert.ok(now.jolt <= old.jolt, '身体或头顿了一下 ' + detail)
    assert.ok(now.volume < 2, '体积变了 ' + detail)
    assert.deepEqual([now.hits, now.flips], [0, 0], '皮肤穿插或翻转 ' + detail)
  }
})
