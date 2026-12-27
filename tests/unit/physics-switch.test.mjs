// The switch for soft physics: what it remembers, what it leaves alone, and a
// visit that opens on plain bones. The solver is the shipped one.
import test from 'node:test'
import assert from 'node:assert/strict'
import { physicsSwitch } from '#game/controls/physics-switch.mjs'
import { Kit } from '#game/simulation.mjs'
import { examples } from '#game/replay/examples.mjs'
import { height } from '#game/world/terrain/terrain.mjs'
import { gameLibrary } from '#tools/build/content.mjs'
import { r, rest, out } from '#tests/support/character.mjs'
import { garden } from '#tests/support/replay-garden.mjs'

const key = 'kitten.physics.06',
  lib = gameLibrary()
function storage(value, run) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, ...value })
  try {
    return run()
  } finally {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else delete globalThis.localStorage
  }
}
const box = new Map()
const shelf = { getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)) }

// Only the sheet and the tape are stand-ins.
function visit(keep = true, kit = null) {
  const log = []
  const s = kit?.s ?? {
    enabled: true,
    mix: 1,
    toggle(on) {
      this.enabled = on
      log.push('物理 ' + on)
    }
  }
  const w = {
    kit: { s },
    tape: { takeOver: () => log.push('接管'), note: (...a) => log.push('记录 ' + a) },
    ui: { say: text => log.push(text) }
  }
  const panel = physicsSwitch(w, keep)
  const parts = {
    '#phys': { checked: s.enabled, addEventListener: (type, fn) => (parts.fire = fn) },
    '#physNote': { textContent: '' }
  }
  const sheet = { querySelector: id => parts[id] ?? null }
  panel.attach(sheet)
  const flip = on => {
    parts['#phys'].checked = on
    parts.fire({ target: parts['#phys'] })
  }
  return { panel, s, log, sheet, parts, flip, note: () => parts['#physNote'].textContent }
}

test('首次打开是开的，只有拨动才写入，重新打开仍记得', () => {
  box.clear()
  storage({ value: shelf }, () => {
    const a = visit()
    assert.equal(a.s.enabled, true)
    // A lift, a take or an example goes straight to the solver.
    a.s.toggle(false)
    a.panel.refresh(a.sheet)
    assert.equal(a.parts['#phys'].checked, false, '开关没有跟上实际状态')
    a.s.toggle(true)
    a.panel.refresh(a.sheet)
    assert.equal(a.parts['#phys'].checked, true)
    assert.equal(box.size, 0, '没有拨动就写入了')
    a.log.length = 0
    a.flip(false)
    assert.deepEqual(a.log, ['接管', '记录 physics,false', '物理 false', '软体物理已关闭'])
    assert.equal(box.get(key), 'false')
    const b = visit()
    assert.deepEqual([b.s.enabled, b.s.mix, b.parts['#phys'].checked], [false, 0, false])
    // The solver came on by itself. The choice stays.
    b.s.toggle(true)
    b.panel.refresh(b.sheet)
    assert.equal(visit().s.enabled, false)
    b.flip(true)
    assert.equal(visit().s.enabled, true)
  })
})
test('读到不认识的内容时按开处理，检查页不读也不写', () => {
  storage({ value: shelf }, () => {
    for (const value of ['', '0', 'FALSE', '{"on":false}', 'null', 'true']) {
      box.clear()
      box.set(key, value)
      assert.equal(visit().s.enabled, true, value)
    }
    box.set(key, 'false')
    const check = visit(false)
    assert.equal(check.s.enabled, true)
    check.flip(false)
    check.flip(true)
    assert.equal(box.get(key), 'false')
  })
})
test('不能存储时当次照样能开关，并说明没有保存', () => {
  const refuse = () => {
    throw new DOMException('denied', 'SecurityError')
  }
  for (const value of [
    { get: refuse },
    { value: { getItem: refuse, setItem: refuse } },
    { value: { getItem: () => null, setItem: refuse } },
    { value: null }
  ])
    storage(value, () => {
      const a = visit()
      assert.equal(a.s.enabled, true)
      a.panel.refresh(a.sheet)
      assert.match(a.note(), /卡顿时可以关掉.*手动提起/)
      a.flip(false)
      assert.equal(a.s.enabled, false)
      assert.match(a.note(), /不让保存/)
      a.flip(true)
      assert.equal(a.s.enabled, true)
    })
})
test('录制写满后换了面板，拨动也不报错', () => {
  storage({ value: shelf }, () => {
    const a = visit()
    a.s.toggle = function (on) {
      this.enabled = on
      delete a.parts['#phys']
      delete a.parts['#physNote']
    }
    a.flip(false)
    assert.equal(a.s.enabled, false)
  })
})
// What a take leaves behind when it ends. Only the switch goes back.
const scene = ({ k, d, w, life }) =>
  JSON.stringify([
    [k.st.id, k.st.t, k.st.tick, k.st.x, k.st.y, k.st.z, k.st.yaw],
    [d.x, d.z, d.a, d.pending, d.time, d.speed, d.mood],
    [k.s.soft, k.ox, k.oz, k.s.body.h, life.q.gifts, life.q.needs],
    [w.rig.yaw, w.rig.angle, w.rig.zoom, w.rig.pan]
  ])
test('看完或接管自己的回放，软体开关回到播放前，其余留在片中那一刻', async () => {
  const g = garden({ auto: false, open: true }),
    { k, tape, step } = g,
    { s } = k
  // On, off from step 20, on again from step 40.
  tape.record()
  for (const on of [false, true]) {
    step(20)
    tape.note('physics', on)
    s.toggle(on)
  }
  step(20)
  tape.stop(false)
  const recent = tape.run
  const old = {
    format: 'kitten.field.1',
    bind: 'kitten.neutral.1',
    hz: 120,
    clips: {},
    start: {
      ...{ x: k.st.x, z: k.st.z, yaw: 0.4, camera: [0, 0.1, 11, 0], enabled: true, soft: 0.5 },
      ...{ delay: 5, name: '自然', track: true, values: {} }
    },
    steps: 60,
    events: [[0, 'input', 0, 1, false, 0, 0, 0, false], ...recent.events.filter(e => e[1] === 'physics')]
  }
  const ways = { 退出: () => tape.stop(false), 接管: () => tape.takeOver() }
  for (const [title, run] of Object.entries({ 旧版: old, 新版: recent })) {
    const text = JSON.stringify(run)
    for (const [way, leave] of Object.entries(ways))
      for (const mine of [true, false]) {
        const name = [title, way, mine].join(' ')
        s.toggle(mine)
        step(16)
        tape.run = run
        tape.play()
        assert.equal(tape.aged, run === old, name)
        // To the end, once more from the start, and back and forth.
        step(run.steps)
        tape.play()
        assert.equal(s.enabled, true, name)
        for (const at of [55, 30, 10, mine ? 30 : 50]) {
          assert.ok(await tape.seek(at))
          assert.equal(s.enabled, at < 20 || at >= 40, name + ' 第 ' + at + ' 步')
        }
        const before = scene(g)
        leave()
        assert.equal(s.enabled, mine, name)
        assert.equal(scene(g), before, name + ' 动了别的东西')
        step(16)
        assert.deepEqual([s.mix, s.failed, tape.run], [+mine, false, run], name)
      }
    assert.equal(JSON.stringify(run), text, title + ' 播放改了记录')
  }
  // A new take from the middle of a film starts with the player's switch.
  s.toggle(false)
  tape.play()
  step(50)
  assert.equal(s.enabled, true)
  tape.record()
  step(3)
  tape.stop(false)
  assert.equal(tape.run.start.enabled, false)
  assert.deepEqual(
    tape.run.events.filter(e => e[1] === 'physics'),
    []
  )
})
test('片中正提着小猫时退出，先放下再还原，关着也能落稳', () => {
  const g = garden({ auto: false, open: true }),
    { k, tape, step } = g,
    { s } = k
  s.toggle(false)
  step(16)
  const { take } = examples.find(e => e.name === '半空接住')
  tape.run = take
  tape.play()
  step(230)
  assert.ok(s.active && s.body.carry && s.body.h > 0.3, '这一刻应当提在半空')
  tape.stop(false)
  assert.deepEqual([s.enabled, s.active, s.body.carry, k.hand], [false, false, false, null])
  step(240)
  assert.deepEqual([s.mix, s.failed, s.body.override], [0, false, false])
  assert.ok(Math.abs(k.st.y - height(k.st.x, k.st.z, k.st.y)) < 0.05, '没有落回地面 ' + k.st.y)
})
test('记得关闭时，从第一步起就和按骨骼建立的小猫一样', () => {
  const walk = kit => {
    kit.d.point(kit.d.x + 1.5, kit.d.z + 1)
    const rows = []
    for (let i = 0; i < 150; i++) {
      const st = kit.tick({ x: 0, z: 0 })
      if (i % 10) continue
      kit.skin(out)
      rows.push([st.id, st.x, st.y, st.z, st.yaw, kit.s.mix, ...out.slice(0, 3000)])
    }
    return rows
  }
  const plain = walk(new Kit(r, rest, lib, { physics: false }))
  box.clear()
  box.set(key, 'false')
  storage({ value: shelf }, () => {
    const kit = new Kit(r, rest, lib)
    visit(true, kit)
    assert.deepEqual(walk(kit), plain)
  })
})
