import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { Control, ROAM, LEAD } from '#game/controls/control.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { Environment } from '#game/world/environment.mjs'
import { gap } from '#game/life/targets.mjs'
import { stageDiscs } from '#game/world/terrain/units.mjs'
import { gameLibrary } from '#tools/build/content.mjs'

const lib = gameLibrary()
// The shipped driver and daily life. Only the page around them is a stand-in.
function visit(auto) {
  const d = new Driver(lib, stageDiscs([])),
    env = new Environment(),
    log = []
  const s = { active: false, enabled: true, toggle: on => log.push('物理 ' + on) }
  const kit = {
    d,
    s,
    environment: env,
    event() {},
    release() {
      s.active = false
      log.push('放下')
    }
  }
  const tape = {
    mode: '',
    playing: false,
    stop(...args) {
      log.push('停带 ' + args)
      this.mode = ''
    }
  }
  const w = {
    env,
    kit,
    tape,
    timeScale: 1,
    basket: { cancel: () => log.push('收篮') },
    input: { clear: () => log.push('清输入') },
    ui: { remind: () => log.push('提示') }
  }
  d.reset(0)
  w.control = new Control(w, auto)
  const run = seconds => {
    const from = { x: d.x, z: d.z }
    let far = 0
    for (let i = 0; i < seconds * HZ; i++) {
      w.control.settle()
      env.life.step(kit, {})
      env.life.present(kit, d.step({}))
      env.air.update()
      far = Math.max(far, gap(d, from))
    }
    return far
  }
  return { w, d, s, kit, tape, log, run, q: env.life.q, control: w.control }
}

test('打开就由小猫自己拿主意，几秒内离开原地', () => {
  const { control, q, run } = visit(true)
  assert.equal(control.mode, ROAM)
  assert.ok(q.auto)
  assert.ok(run(0.5) >= 0 && q.task, '半秒内应该已有打算')
  assert.ok(run(9) > 0.8, '小猫没有走开')
})
test('手动带路时小猫留在原地等玩家', () => {
  const { control, q, run, log } = visit(false)
  assert.equal(control.mode, LEAD)
  assert.ok(control.leads())
  assert.ok(run(6) < 0.05 && !q.auto && !q.task)
  assert.deepEqual(log, [])
})
test('自主活动时每个直接操控都被拦下，提示不会连着弹', () => {
  const { control, log } = visit(true)
  for (const now of [0, 20, 3000, 6900, 7100, 7200]) assert.equal(control.leads(now), false)
  assert.deepEqual(log, ['提示', '提示'])
})
test('接手时先收好玩具和按键，正在做的事也停下', () => {
  const { control, q, log, run } = visit(true),
    seen = []
  control.watch(mode => seen.push(mode))
  run(1)
  assert.ok(q.task)
  assert.ok(control.change(LEAD))
  assert.deepEqual(log, ['收篮', '清输入'])
  assert.deepEqual(seen, [LEAD])
  assert.ok(control.leads() && !q.auto && !q.task)
})
test('交还小猫时清掉路线、待做、表情、变速和抓取，软体开关照玩家的选择', () => {
  const { w, d, s, tape, control, log, run, q } = visit(false)
  d.point(d.x + 5, d.z + 2)
  d.pending = '入睡'
  d.mood.set('开心')
  d.mood.auto = false
  w.timeScale = 0.4
  s.active = true
  s.enabled = false
  tape.mode = 'record'
  assert.ok(control.change(ROAM))
  assert.deepEqual(log, ['收篮', '清输入', '停带 false,true', '放下'])
  assert.equal(d.destination, null)
  assert.deepEqual([d.pending, d.mood.name, d.mood.auto, w.timeScale], ['', '自然', true, 1])
  assert.equal(s.enabled, false)
  assert.ok(q.auto && run(20) > 0.8, '交还后小猫没有自己活动')
})
test('重复选择或未知模式不产生动作', () => {
  const { control, log } = visit(true)
  for (const mode of [ROAM, '自主', '手动', '', undefined]) assert.equal(control.change(mode), false)
  assert.ok(control.auto)
  assert.deepEqual(log, [])
})
test('看完一段记录后仍由原来的一方带路', () => {
  for (const auto of [true, false]) {
    const { control, tape, q } = visit(auto)
    tape.playing = true
    control.settle()
    q.auto = !auto
    control.settle()
    assert.equal(q.auto, !auto, '播放中保留记录自带的状态')
    tape.playing = false
    control.settle()
    assert.equal(q.auto, auto)
  }
})
