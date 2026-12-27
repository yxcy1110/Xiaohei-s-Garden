import test from 'node:test'
import assert from 'node:assert/strict'
import { K, out, r } from '#tests/support/character.mjs'
import { json, motion } from '#tools/lib/paths.mjs'
import { gameLibrary } from '#tools/build/content.mjs'
import { sample } from '#animation/motion.mjs'
import { subdivide } from '#character/mesh/binding.mjs'
import { hub } from '#game/movement/origin.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { checkMotion, sections } from '#game/movement/library.mjs'
import { validateRun } from '#game/replay/schema.mjs'
import { examples } from '#game/replay/examples.mjs'
import { effectClock, phaseAt, earlierEnd } from '#game/life/cues.mjs'
import { coinAct, coinActs, coinAt, coinCount, coinPose, coinStage } from '#game/life/coin-acts.mjs'
import { gateBusy, gateDrop, gateOpening } from '#game/life/gate.mjs'

const lib = gameLibrary()
const reactions = ['闻闻', '歪头', '受惊', '雀跃']
const added = [...reactions, '舔爪', '翻金', '聚金']
const older = json(motion('legacy', '引金-64帧'))

test('新动作从站立自然接入接出，时长、标记和单独编辑都有效', () => {
  const d = new Driver(lib)
  const slots = sections.flatMap(q => q[1])
  // Away from the two entrances, where the kitten first looks around.
  const idle = d.reset({ x: 6, z: 20, yaw: 0 }).p
  for (const id of added) {
    const m = lib[id]
    assert.ok(slots.includes(id), id)
    assert.ok(m.once && m.fps === 24 && m.fieldSlot === id)
    assert.ok(
      m.markers.length >= 5 && m.markers.every(([t], i) => t < m.end && (!i || t > m.markers[i - 1][0]))
    )
    // Real keys on many channels: a pose that is merely held or shifted
    // from another clip would have next to none.
    const keyed = Object.values(m.curves).filter(rows => new Set(rows.map(q => q[1])).size > 2).length
    assert.ok(keyed > 25, id + ' 关键帧通道 ' + keyed)
    for (const t of [0, m.end]) {
      const p = sample(m, t)
      for (const key of [
        'head.nod',
        'head.turn',
        'head.cant',
        'action.lean',
        'body.depth',
        'tail1.up',
        'tail2.up'
      ])
        assert.ok(
          Math.abs(p[key] - idle[key]) < (/^(body|action.chin)/.test(key) ? 0.02 : 2.6),
          id + ' ' + t + ' ' + key
        )
      for (const key of ['travel.forward', 'travel.side', 'travel.height', 'travel.yaw'])
        assert.ok(Math.abs(p[key]) < 1e-3, id + ' ' + key)
      for (const paw of ['FL', 'FR', 'HL', 'HR']) assert.equal(p[paw + '.stance'], 100, id + ' ' + paw)
    }
    const edited = structuredClone(m)
    edited.curves['head.nod'].splice(1, 0, [1, 2])
    assert.equal(checkMotion(lib, id, JSON.parse(JSON.stringify(edited))).end, m.end)
    assert.throws(() => checkMotion(lib, id === '闻闻' ? '歪头' : '闻闻', edited), /请选择对应的动作/)
    assert.throws(() => checkMotion(lib, id, { ...edited, end: m.end + 1 }), /原来的长度/)
  }
})

test('四段反应各有自己的身体语言', () => {
  const range = (id, key, a = 0, b = lib[id].end) => {
    const v = []
    for (let t = a; t <= b; t += 0.5) v.push(sample(lib[id], t)[key])
    return [Math.min(...v), Math.max(...v)]
  }
  const turns = (id, key, a, b) => {
    let n = 0,
      last = 0
    for (let t = a; t < b; t += 0.5) {
      const s = Math.sign(sample(lib[id], t + 0.5)[key] - sample(lib[id], t)[key])
      if (s && last && s !== last) n++
      if (s) last = s
    }
    return n
  }
  // Two tries, the second one lower and further, with a trembling nose.
  const [near, far] = [range('闻闻', 'action.reach', 10, 24)[1], range('闻闻', 'action.reach', 36, 52)[1]]
  assert.ok(near > 0.08 && far > near + 0.05 && range('闻闻', 'action.reach', 26, 31)[0] < 0)
  assert.ok(turns('闻闻', 'head.nod', 12, 22) >= 3 && turns('闻闻', 'head.nod', 38, 52) >= 5)
  assert.ok(turns('闻闻', 'action.belly', 12, 52) >= 5)
  // The head tips to both sides while the chest leans against it.
  const tilt = range('歪头', 'head.cant')
  assert.ok(tilt[0] < -17 && tilt[1] > 17)
  assert.ok(sample(lib.歪头, 24)['chest.x'] < -0.015 && sample(lib.歪头, 44)['chest.x'] > 0.015)
  // Down first, then an arched back, flat ears, a thick tail, a raised paw.
  const low = sample(lib.受惊, 6),
    high = sample(lib.受惊, 16)
  assert.ok(low['body.depth'] > 0.1 && high['action.rump'] > 0.13 && high['body.depth'] < 0.03)
  assert.ok(high['earL.sweep'] > 80 && high['earR.sweep'] > 80 && high['tail.width'] > 100)
  assert.ok(high['FR.stance'] === 0 && high['FL.stance'] === 100 && high['gaze.size'] < 65)
  // One light hop, then a step with each front paw.
  assert.ok(range('雀跃', 'travel.height')[1] > 0.25 && sample(lib.雀跃, 24)['travel.height'] < 1e-6)
  assert.ok(sample(lib.雀跃, 31)['FL.stance'] === 0 && sample(lib.雀跃, 36)['FR.stance'] === 0)
})

test('铜钱表演按次序号决定，不改传入数据，连着触发不重样', () => {
  const seen = []
  for (let turn = 0; turn < 3000; turn++) {
    const act = coinAct(turn)
    assert.equal(act, coinAct(turn))
    if (turn) assert.notEqual(act, seen.at(-1), '第 ' + turn + ' 次重复')
    seen.push(act)
    for (const last of coinActs) assert.notEqual(coinAct(turn, last), last)
    assert.equal(coinAct(turn, '别的动作'), act)
  }
  for (let i = 0; i < 3000; i += 3) assert.equal(new Set(seen.slice(i, i + 3)).size, 3)
  // Not one fixed loop of three.
  assert.ok(new Set(Array.from({ length: 200 }, (_, i) => seen.slice(3 * i, 3 * i + 3).join(''))).size === 6)
  for (const odd of [undefined, null, NaN, -4, 1.5, 1e300]) assert.ok(coinActs.includes(coinAct(odd)))
})

test('三段铜钱走位连续，彼此错开，离小猫的皮肤始终有间隙', () => {
  const q = coinPose(),
    skin = []
  const shape = {}
  for (const act of coinActs) {
    const { end } = lib[act]
    let last = null,
      gap = Infinity,
      spread = [Infinity, -Infinity]
    for (let n = 4 * 5; n < end * 5; n++) {
      const t = n / 5,
        now = []
      for (let i = 0; i < coinCount; i++) {
        coinAt(act, end, i, t, 0.4, q)
        assert.ok(Object.values(q).every(Number.isFinite), act + ' ' + t)
        assert.ok(q.size >= 0 && q.size <= 1)
        now.push([q.side, q.up, q.ahead, q.size])
      }
      if (last)
        for (let i = 0; i < coinCount; i++)
          if (now[i][3] > 0.02 && last[i][3] > 0.02)
            assert.ok(
              Math.hypot(...[0, 1, 2].map(k => now[i][k] - last[i][k])) < 0.13,
              act + ' 跳变 ' + t + ' ' + i
            )
      last = now
      const live = now.filter(p => p[3] > 0.5)
      for (let i = 0; i < live.length; i++)
        for (let j = 0; j < i; j++)
          assert.ok(
            Math.hypot(...[0, 1, 2].map(k => live[i][k] - live[j][k])) > 0.039,
            act + ' 两枚重叠 ' + t
          )
      if (live.length === coinCount) {
        const x = live.map(p => p[0])
        spread = [
          Math.min(spread[0], Math.max(...x) - Math.min(...x)),
          Math.max(spread[1], Math.max(...x) - Math.min(...x))
        ]
      }
      if (n % 10) continue
      r.pose(sample(lib[act], t))
      subdivide(K, r.cPose, out)
      skin.length = 0
      for (const p of live)
        for (let k = 0; k < out.length; k += 3)
          gap = Math.min(gap, Math.hypot(out[k] - p[0], out[k + 1] - p[1], out[k + 2] + hub - p[2]))
    }
    for (const t of [4, end - 0.01])
      for (let i = 0; i < coinCount; i++)
        assert.ok(coinAt(act, end, i, t, 0, q).size < 0.02, act + ' 首尾突然出现 ' + t)
    // A coin is a disc of radius 0.18; this is measured from its centre.
    assert.ok(gap > 0.18, act + ' 擦到小猫 ' + gap)
    shape[act] = { end, spread }
  }
  // Different lengths and formations: a wide ring closing into an arc, a
  // steady line, and leaves gathering in one spot.
  assert.equal(new Set(Object.values(shape).map(v => v.end)).size, 3)
  assert.ok(shape.翻金.spread[1] - shape.翻金.spread[0] < 0.01)
  assert.ok(shape.聚金.spread[0] < 0.05 && shape.聚金.spread[1] > 3)
  assert.ok(shape.引金.spread[0] > 1 && shape.引金.spread[1] > 3)
})

test('旧的 64 帧引金仍能载入、录像仍有效，并保留原来的编排', () => {
  assert.equal(earlierEnd('引金'), older.end)
  assert.equal(checkMotion(lib, '引金', structuredClone(older)).end, 64)
  assert.equal(effectClock('引金', older), null)
  const moved = structuredClone(older)
  moved.markers = [
    [20, '引起'],
    [44, '托起'],
    [52, '散开'],
    [60, '落下']
  ]
  const clock = effectClock('引金', checkMotion(lib, '引金', moved))
  assert.equal(phaseAt(clock, 44), 39)
  assert.equal(phaseAt(clock, 64), 64)
  assert.throws(() => checkMotion(lib, '引金', { ...structuredClone(older), end: 65 }), /原来的长度/)
  const take = structuredClone(examples[0].take)
  take.clips = { 引金: structuredClone(older) }
  assert.equal(validateRun(take, lib), take)
  assert.equal(validateRun({ ...take, motionSet: 2 }, lib).clips.引金.end, 64)
  const stock = { ...take }
  delete stock.clips
  assert.equal(validateRun(stock, lib), stock)
  assert.throws(() => validateRun({ ...stock, clips: null }, lib))
  assert.throws(() => validateRun({ ...stock, motionSet: 2 }, lib))
  for (const motionSet of [null, '2', 3])
    assert.throws(() => validateRun({ ...take, motionSet }, lib), /动作版本/)
  // The ring of the first version, in world axes.
  const q = coinPose()
  for (const yaw of [0, 1.3])
    for (const [i, t] of [
      [0, 9],
      [3, 30],
      [6, 58]
    ]) {
      coinAt('引金', 64, i, t, yaw, q)
      const u = Math.sin(yaw),
        v = Math.cos(yaw),
        a = t * 0.19 + (2 * Math.PI * i) / 7
      const x = v * q.side + u * q.ahead,
        z = -u * q.side + v * q.ahead
      const ease = (p, s, n) => {
        const k = Math.max(0, Math.min(1, (n - p) / (s - p)))
        return k * k * (3 - 2 * k)
      }
      const down = ease(64 - i * 0.49, 49 - i * 0.4, t),
        w = ease(6 + i * 0.94, 19 + i * 0.7, t) * down
      const reach = 1.73 + 0.24 * Math.sin(t * 0.13 + i) + 0.47 * (1 - down),
        off = 0.52 * (1 - w) + 0.38 * w
      assert.ok(Math.abs(x - (Math.sin(a) * reach - v * off)) < 1e-9)
      assert.ok(Math.abs(z - (Math.cos(a) * reach + u * off)) < 1e-9)
    }
  // The body of the new version starts exactly like the older file.
  for (let t = 0; t <= 40; t += 5)
    for (const key of ['head.nod', 'FR.swing', 'chest.yaw'])
      assert.ok(Math.abs(sample(lib.引金, t)[key] - sample(older, t)[key]) < 0.05, t + ' ' + key)
})

test('铜钱时钟跟随活动或试演，移动标记后画面同步', () => {
  const stage = coinStage()
  const idle = { id: '站立', t: 3 }
  assert.equal(stage(null, idle, lib).act, '')
  assert.equal(stage({ id: '喝水', clip: '喝水', frame: 9 }, idle, lib).act, '')
  assert.deepEqual(
    { ...stage({ id: '引金', clip: '聚金', frame: 30 }, idle, lib) },
    { act: '聚金', t: 30, end: lib.聚金.end }
  )
  assert.deepEqual({ ...stage(null, { id: '翻金', t: 22 }, lib) }, { act: '翻金', t: 22, end: lib.翻金.end })
  const late = structuredClone(lib.翻金)
  late.markers.find(q => q[1] === '一拍')[0] = 26
  checkMotion(lib, '翻金', late)
  assert.equal(stage(null, { id: '翻金', t: 26 }, { ...lib, 翻金: late }).t, 22)
  // A walk to the performance has no frame yet and shows nothing.
  assert.equal(stage({ id: '引金', stage: '靠近' }, { id: '行走', t: 4 }, lib).act, '')
})

test('洞口逐渐开合，小猫只在完全打开时穿过，落地后才合上', () => {
  let last = [0, 0, 0]
  for (let n = 0; n <= 340; n++) {
    const t = n / 10
    const now = [gateOpening(0, t), gateOpening(1, t), gateDrop(t)]
    // The body changes place at frame 14 and is hidden on both sides.
    now.forEach((v, i) => assert.ok(Math.abs(v - last[i]) < (i === 2 ? 0.1 : 0.035), t + ' 跳变 ' + i))
    if (now[2] < 0) assert.ok(now[t < 14 ? 0 : 1] > 0.97, '洞口没有全开 ' + t)
    if (now[2] < -0.02) assert.ok(gateBusy({ id: '穿梭', frame: t }))
    last = now
  }
  assert.equal(gateDrop(14), gateDrop(13.999))
  assert.ok(gateDrop(14) < -2.7 && gateOpening(0, 14) === 1 && gateOpening(1, 14) === 1)
  assert.ok(
    gateOpening(0, 0) === 0 &&
      gateOpening(0, 22) === 0 &&
      gateOpening(1, 7.9) === 0 &&
      gateOpening(1, 33) === 0
  )
  assert.ok(!gateBusy(null) && !gateBusy({ id: '引金', frame: 12 }) && !gateBusy({ id: '穿梭', frame: 30 }))
})
