import test from 'node:test'
import assert from 'node:assert/strict'
import { effectClock, phaseAt, lapFrames } from '#game/life/cues.mjs'
import { checkMotion } from '#game/movement/library.mjs'
import { Group, Vector3 } from '#three/three.module.js'
import { playthings } from '#game/life/playthings.mjs'
import { gameLibrary } from '#tools/build/content.mjs'
import { Environment } from '#game/world/environment.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { choose, ranked, observe, freshNeeds, validNeeds, feeling } from '#game/life/needs.mjs'
import { drinkSpot, mealSpot, point, gap, clearing } from '#game/life/targets.mjs'
import { throwBall, playToy, ballRadius } from '#game/life/toys.mjs'
import { locales, height, water } from '#game/world/terrain/terrain.mjs'
import { stageDiscs } from '#game/world/terrain/units.mjs'
import { dishSolid, rockerSolid } from '#game/world/courtyard/furnishings.mjs'
import { examples } from '#game/replay/examples.mjs'
import { validateRun } from '#game/replay/schema.mjs'

const lib = gameLibrary()
function fixture(loc = 0) {
  const d = new Driver(lib, stageDiscs([...dishSolid, ...rockerSolid]))
  const environment = new Environment()
  const life = environment.life,
    events = []
  const k = { d, environment, s: {}, event: (...args) => events.push(args) }
  d.event = k.event
  d.onInput = () => life.interrupt(k)
  d.reset(loc)
  function step(n = 1, keys = {}) {
    for (let i = 0; i < n; i++) {
      life.step(k, keys)
      life.present(k, d.step(keys))
      environment.air.update()
    }
  }
  const run = name => {
    life.command(name, k)
    for (let j = 0; life.q.task && j < 3600; j++) step()
    assert.equal(life.q.wins[name], 1, name + ' ' + life.q.message)
  }
  return { d, k, life, environment, events, step, run }
}
test('决策只读观测副本，口渴、饥饿、疲劳和天气改变选择', () => {
  const { life, d, environment: e } = fixture()
  const watch = () => observe(life.q, d, e, mealSpot(d), drinkSpot(d))
  const x = watch()
  x.needs.energy = 0
  assert.equal(choose(x), '小憩')
  assert.equal(feeling(x.needs), '困了')
  assert.deepEqual(life.q.needs, freshNeeds())
  const o = watch()
  o.needs.thirst = 1
  assert.equal(choose(o), '喝水')
  o.needs.thirst = 0.1
  o.needs.hunger = 1
  assert.equal(choose(o), '进食')
  o.distance.追蝶 = 1
  o.weather.rain = 0.94
  assert.equal(ranked(o).find(v => v.id === '追蝶').score, -Infinity)
  assert.ok(!validNeeds({ ...o.needs, play: NaN }))
  assert.ok(!validNeeds({ ...o.needs, joy: -1 }))
})
test('十二个起点能找到碗沿和浅水，穿梭拒绝深水、脚边和超出范围的落点', () => {
  const { d } = fixture()
  for (const p of locales) {
    d.reset(p)
    const sip = drinkSpot(d),
      bowl = mealSpot(d)
    assert.ok(sip && bowl, p.name)
    assert.equal(sip.target.y, water)
    assert.ok(Math.abs(gap(bowl, bowl.target) - 1.31) < 0.05)
    assert.equal(clearing(d, point(d.x, d.z), 17), null)
    assert.equal(clearing(d, point(71, 63), 17), null)
  }
  d.reset(4)
  assert.equal(clearing(d, point(locales[8].x, locales[8].z), 17, 0, false), null)
})
test('玩家接手取消自主行走且不重复录制中间路径', () => {
  const { k, d, life, events, step } = fixture()
  life.policy = () => '进食'
  life.command('自主', k)
  step(228)
  assert.ok(d.destination)
  assert.equal(life.q.task.id, '进食')
  assert.deepEqual(events, [
    ['life', '自主'],
    ['decision', '进食']
  ])
  step(1, { x: 0.72, z: 0.1 })
  assert.equal(life.q.task, null)
  assert.equal(d.destination, null)
  step(420)
  assert.equal(life.q.task, null)
  life.command('衔回', k)
  step(100)
  assert.ok(life.q.toy)
  d.request('坐下')
  assert.equal(life.q.mode, '')
  assert.equal(life.q.toy, null)
  assert.equal(d.pending, '坐下')
})
test('毛线球落地的三段弹跳有序衰减，落点和恢复状态相同', () => {
  const a = point(2, -16),
    b = point(5, -21)
  const q = { toy: throwBall(a, b) },
    apex = [0, 0, 0, 0]
  const update = state => {
    playToy(state)
    const v = state.toy
    assert.ok(v.y >= height(v.x, v.z) - 1e-6 + ballRadius)
    apex[v.hit] = Math.max(apex[v.hit], v.y - ballRadius - a.y)
  }
  for (let j = 0; j < 52; j++) update(q)
  const snapshot = structuredClone(q)
  for (let j = 0; j < 220; j++) {
    update(q)
    update(snapshot)
  }
  assert.equal(q.toy.hit, 3)
  assert.deepEqual(q, snapshot)
  assert.ok(apex[0] > apex[1] && apex[1] > apex[2] && apex[2] > 0)
  assert.ok(gap(b, q.toy) < 1e-6)
})
test('去河边和院里、衔回和放球经过正式控制器，内部动作不成为外部指令', () => {
  const { run, life, k, events, environment } = fixture(5)
  run('进食')
  assert.ok(life.q.needs.hunger < 0.1 && life.q.helping < 0.25)
  run('喝水')
  assert.ok(life.q.needs.thirst < 0.1)
  k.d.reset(0)
  run('衔回')
  assert.equal(life.q.toy.carried, false)
  const snapshot = environment.save()
  life.command('停下', k)
  assert.equal(life.q.toy, null)
  environment.restore(snapshot)
  assert.deepEqual(life.save(), snapshot.life)
  assert.deepEqual(
    events,
    ['进食', '喝水', '衔回', '停下'].map(id => ['life', id])
  )
})
test('旧操作记录兼容，新记录限制需求值、互动指令和目标位置', () => {
  const r = structuredClone(examples[0].take)
  validateRun(r, lib)
  r.start.life = { auto: true, turn: 1, needs: freshNeeds() }
  r.events = [
    [0, 'life', '传球'],
    [0, 'life', '落点', 1, 3, 0.1]
  ]
  validateRun(r, lib)
  for (const bad of [['进食', 0], ['落点', 12], ['落点', Infinity, 1, 2], ['不明动作']]) {
    assert.throws(() => validateRun({ ...r, events: [[0, 'life', ...bad]] }, lib))
  }
  r.start.life.needs.hunger = 4
  assert.throws(() => validateRun(r, lib))
})

test('已选玩具时改为自主，结束一局后可以重新决策，手动切回能接管', () => {
  const { k, life, step, events } = fixture()
  let decisions = 0
  life.policy = () => {
    decisions++
    return '进食'
  }
  life.command('逗猫', k)
  step(8)
  assert.equal(life.q.mode, '逗猫')
  life.command('自主', k)
  assert.ok(life.q.task && !life.q.mode)
  for (let i = 0; i < 1800 && !decisions; i++) step()
  assert.equal(life.q.wins.逗猫, 1)
  assert.equal(life.q.task?.id, '进食')
  assert.equal(decisions, 1)
  life.command('手动', k)
  step(900)
  assert.equal(life.q.auto, false)
  assert.equal(decisions, 1)
  assert.deepEqual(events, [
    ['life', '逗猫'],
    ['life', '自主'],
    ['decision', '进食'],
    ['life', '手动']
  ])
})
test('自主能从坐下和水中接上新活动，点选不安全落点不会换地方扔球', () => {
  const { k, d, life, step } = fixture()
  d.request('坐下')
  step(300)
  assert.equal(d.id, '坐姿')
  life.policy = () => '散步'
  life.command('自主', k)
  step(140)
  assert.equal(life.q.task?.id, '散步')
  for (let i = 0; i < 1800 && !life.q.wins.散步; i++) step()
  assert.equal(life.q.wins.散步, 1)
  life.command('手动', k)
  d.reset(8)
  step(100)
  assert.equal(d.id, '游泳')
  life.command('传球', k)
  step(25)
  assert.equal(life.q.task?.relocating, true)
  assert.equal(life.q.toy, null)
  life.command('落点', k, point(70, 70))
  step(150)
  assert.equal(life.q.task, null)
  assert.equal(life.q.toy, null)
})
test('玩具引导注视，表情和滑杆仍能接管，停下后没有残留目标', () => {
  const { d, life, k, step } = fixture()
  life.command('衔回', k)
  step(31)
  assert.equal(d.mood.focus.focus, '衔回')
  assert.ok(d.mood.intent && Math.abs(d.mood.intent.x - life.q.toy.x) < 1e-7)
  d.mood.set('委屈')
  d.mood.custom('gaze.x', 22)
  step(39)
  assert.equal(d.mood.last['gaze.x'], 22)
  assert.equal(d.mood.intent, null)
  life.command('停下', k)
  step(133)
  assert.equal(d.interest, null)
})

test('扑羽毛从爪边起弧，接触点前后逐步连续，回放能重建回弹', () => {
  const { k, d, life, step } = fixture()
  life.command('逗猫', k)
  let previous,
    t = 0,
    peak = 0,
    lift = 0,
    snap = null
  while (life.q.task && t++ < 2800) {
    step()
    const b = life.q.toy
    if (!b || d.id !== '扑蝶') continue
    if (previous) peak = Math.max(peak, Math.hypot(b.x - previous.x, b.y - previous.y, b.z - previous.z))
    if (b.strike) {
      lift = Math.max(lift, b.y - b.strike.y)
      if (!snap) snap = structuredClone(b)
      else {
        const clone = { toy: snap }
        playToy(clone)
        assert.deepEqual(clone.toy, b)
      }
    }
    previous = { x: b.x, y: b.y, z: b.z }
  }
  assert.equal(life.q.wins.逗猫, 1)
  assert.ok(peak < 0.07, '每物理步位移 ' + peak)
  assert.ok(lift > 0.56, '扑中回弹 ' + lift)
})

test('衔球松口时尽量从下巴下方落地，返回出发点且保留毛线纹路转角', () => {
  const { k, d, life, step } = fixture()
  life.command('衔回', k)
  let previous,
    t = 0,
    drop,
    home
  while (life.q.task && t++ < 3900) {
    step()
    const b = life.q.toy
    if (!b) continue
    if (previous?.carried && !b.carried) {
      drop = structuredClone(b)
      home = life.q.task.home
      assert.equal(d.id, '放球')
      assert.deepEqual(b.firstRoll, { angle: previous.angle, spin: previous.spin })
      assert.ok(gap(b, home) < 0.42)
    }
    previous = { angle: b.angle, spin: b.spin, carried: b.carried }
  }
  assert.ok(drop)
  assert.ok(gap(life.q.toy, home) < 1e-6)
  assert.equal(life.q.wins.衔回, 1)
})

test('拖动羽毛时先跟随，松手才扑抓，移动和抓取都能终止引逗', () => {
  const { life, k, d, step, events } = fixture()
  const p = point(d.x + 2.2, d.z + 1)
  assert.equal(life.command('牵羽', k, p), false)
  life.command('逗猫', k)
  const q = life.q
  const x = d.x,
    z = d.z
  let moved = 0,
    prev
  for (let i = 0; i < 344; i++) {
    if (!(i % 16)) life.command('牵羽', k, point(x - 3.1 + Math.sin(i * 0.024), z + Math.cos(i * 0.022) * 2))
    step()
    assert.equal(q.task.stage, '逗引')
    assert.ok(q.lead.held && q.toy && q.toy.hit === 0)
    if (prev) moved = Math.max(moved, gap(q.toy, prev))
    prev = { ...q.toy }
  }
  assert.ok(moved < 0.17 && moved > 0.01)
  assert.ok(gap(d, { x, z }) > 1)
  life.command('松羽', k)
  for (let i = 0; q.task && i < 1640; i++) step()
  assert.equal(q.wins.逗猫, 1)
  assert.equal(q.lead, null)
  assert.ok(events.some(row => row[1] === '松羽'))
  life.command('牵羽', k, point(d.x + 0.67, d.z + 2))
  step(24)
  assert.ok(q.lead)
  step(1, { x: 0.6 })
  assert.equal(q.lead, null)
  assert.equal(q.toy, null)
  assert.equal(life.command('松羽', k), false)
  life.command('逗猫', k)
  life.command('牵羽', k, p)
  k.s.active = true
  step()
  assert.equal(q.toy, null)
  assert.equal(q.lead, null)
})

test('拖动录制只接受有限的世界落点和无参数的松手事件', () => {
  const r = structuredClone(examples[0].take)
  r.events = [
    [0, 'life', '逗猫'],
    [1, 'life', '牵羽', 1, 3, 0],
    [3, 'life', '松羽']
  ]
  validateRun(r, lib)
  for (const bad of [
    ['牵羽', 1],
    ['牵羽', 1, 73, 0],
    ['牵羽', NaN, 1, 0],
    ['松羽', 0]
  ]) {
    assert.throws(() => validateRun({ ...r, events: [[0, 'life', ...bad]] }, lib))
  }
})

test('舌尖峰值触水，平顶不重复，较小表情不发水波', () => {
  assert.deepEqual(lapFrames(lib.喝水), [25, 31, 37, 48, 54, 61])
  const stroke = curve => lapFrames({ expressions: { 'mouth.tongue': curve } })
  assert.deepEqual(
    stroke([
      [5, 80],
      [6, 90],
      [7, 93],
      [8, 93],
      [9, 71],
      [10, 91],
      [12, 25],
      [14, 90]
    ]),
    [7, 14]
  )
  assert.deepEqual(stroke([]), [])
})
test('动作标记驱动场景事件，旧文件保留节奏，有歧义的标记在导入时拒绝', () => {
  for (const [id, motion] of Object.entries(lib)) assert.equal(effectClock(id, motion), null)
  const clip = structuredClone(lib.引金)
  clip.markers = [
    [22, '引起'],
    [33, '托起'],
    [54, '散开'],
    [60, '落下']
  ]
  const clock = effectClock('引金', checkMotion(lib, '引金', clip))
  assert.equal(phaseAt(clock, 22), 15)
  assert.equal(phaseAt(clock, 33), 39)
  assert.equal(phaseAt(clock, 33 - 1e-11), 39)
  assert.equal(phaseAt(null, 31 - 1e-11), 31)
  assert.equal(phaseAt(clock, 43.5), 45)
  assert.equal(phaseAt(clock, clip.end), clip.end)
  clip.markers.push([62, '落下'])
  assert.throws(() => checkMotion(lib, '引金', clip), /重复/)
  clip.markers = [[56, '托起']]
  assert.throws(() => checkMotion(lib, '引金', clip), /散开/)
  delete clip.markers
  assert.equal(effectClock('引金', clip), null)
})
test('晚两帧穿越时，镜头和落点在同一个物理步切换', () => {
  const { k, d, life, step } = fixture()
  d.lib = { ...d.lib, 穿梭: { ...d.lib.穿梭, markers: [[16, '穿过']] } }
  const visited = []
  k.crossTo = p => visited.push({ p, t: d.t })
  life.command('穿梭', k)
  let clock
  for (let i = 0; i < 450; i++) {
    step()
    if (visited.length) {
      clock = life.q.task.frame
      break
    }
  }
  assert.equal(visited.length, 1)
  assert.ok(Math.abs(visited[0].t - 16) < 1e-8, String(visited[0].t))
  assert.equal(clock, 14)
  step(40)
  assert.equal(visited.length, 1)
})

test('修改衔住和放开的帧标记，画面中的毛线球也按新时刻贴地', () => {
  const actors = new Group()
  const draw = playthings(actors, { display: { lipWorld: new Vector3(0, 1.25, 0.8) } })
  const ball = actors.getObjectByName('橘子毛线球')
  const spot = { x: 0, y: 0, z: 1 }
  const toy = throwBall(spot, spot)
  toy.carried = true
  for (const [id, at, frame] of [
    ['叼起', 24, 20],
    ['放球', 15, 19]
  ]) {
    const task = { clip: id, frame, release: spot }
    draw({ task, toy }, { id, t: at, yaw: 0 })
    assert.ok(Math.abs(ball.position.y - ballRadius) < 1e-8, id)
    task.frame = id === '叼起' ? 26 : 12
    draw({ task, toy }, { id, t: at, yaw: 0 })
    assert.ok(ball.position.y > 1, id)
  }
})
