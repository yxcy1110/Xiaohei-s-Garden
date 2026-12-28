import test from 'node:test'
import assert from 'node:assert/strict'
import { portal, railX } from '#game/movement/collision.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { Trail } from '#game/movement/path.mjs'
import { bearing } from '#game/movement/swimming.mjs'
import { Environment } from '#game/world/environment.mjs'
import { archHalf, bridgeX, bridgeZ, height, locales, stones, water } from '#game/world/terrain/terrain.mjs'
import { gameLibrary } from '#tools/build/content.mjs'
import { plainGround } from '#tools/build/navigation.mjs'
import { stage } from '#tests/support/geometry.mjs'

const lib = gameLibrary(),
  field = locales.find(p => p.id === 'field')
const cell = (t, { x, z, y }) => t.closest({ x, z, y: height(x, z, y) })

// 计实际展开的邻接表，含从目标反查的工作量，不以某台机器的毫秒数判定。
function measure(t) {
  let visits = 0
  const adjacent = t.adjacent
  t.adjacent = function (v) {
    visits++
    return adjacent.call(this, v)
  }
  return () => visits
}

test('篱边菜畦实投衔回球，多次站位尝试共用同一次隔断判断，之后仍能去西坡', () => {
  const d = new Driver(lib, stage()),
    environment = new Environment(),
    { life } = environment,
    k = { d, environment, s: {}, g: { o: d }, st: d.reset(field) }
  life.begin(123, true)
  const ball = life.offer(k, {
    kind: '衔回',
    x: -8.988,
    y: 0.5093,
    z: -20.544,
    power: 0.5495,
    source: 'player',
    from: { x: -3.6432, y: 2.1468, z: -17.9231 }
  })
  assert.ok(ball)
  const visits = measure(d.trail),
    search = d.trail.search,
    blocked = new Set(),
    found = []
  d.trail.search = function (a, b) {
    const path = search.call(this, a, b)
    if (path.length) found.push(path)
    else blocked.add(b.key)
    return path
  }
  for (let i = 1; i <= 170; i++) {
    life.step(k, {})
    k.st = d.step({})
    life.present(k, k.st)
    environment.air.update()
  }
  assert.ok(blocked.size >= 12, '确实尝试了多个不同格子')
  assert.ok(visits() < 1024, '隔篱寻路共展开 ' + visits() + ' 次')
  assert.equal(found.length, 1)
  assert.equal(life.q.task.trip.place, '西坡花丛')
})

test('小区内仍能互通，反向尝试出不去只查一次，重置和撤去障碍后可重新规划', () => {
  const d = new Driver(lib, stage()),
    t = d.trail,
    visits = measure(t),
    yard = { x: -8.988, z: -20.544 },
    a = cell(t, field),
    b = cell(t, yard),
    c = cell(t, { x: -10, z: -24.3 })
  assert.deepEqual(t.search(a, b), [])
  assert.deepEqual(t.search(c, a), [])
  const before = visits()
  assert.deepEqual(t.search(a, c), [])
  assert.deepEqual(t.search(b, a), [])
  assert.equal(visits(), before)
  const route = t.search(b, c)
  assert.equal(route[0], b)
  assert.equal(route.at(-1), c)
  // 上次的终点本次是起点，不沿用工作区里它原先的前驱。
  assert.deepEqual(t.search(c, c), [c])
  d.reset(field)
  assert.deepEqual(d.trail.search(a, b), [])
  d.setObstacles([])
  assert.ok(d.trail.search(cell(d.trail, field), cell(d.trail, yard)).length > 1)
})

test('桥下单向入口仍可从桥面绕岸抵达，反查也包含踏石起跳和落脚点', () => {
  const t = new Trail(stage()),
    top = cell(t, { x: bridgeX, z: bridgeZ }),
    low = cell(t, { x: bridgeX, z: bridgeZ, y: water })
  // 只封住出边，若用目标的出边代替前驱就会误判桥下不可达。
  low.flat = []
  assert.deepEqual(t.search(low, top), [])
  const route = t.search(top, low)
  assert.equal(route[0], top)
  assert.equal(route.at(-1), low)
  assert.ok(
    route.some(v => v.y > water && v.y < 1),
    '途经陆岸'
  )
  const first = cell(t, { x: stones[0][0], z: stones[0][1] }),
    third = cell(t, { x: stones[2][0], z: stones[2][1] }),
    start = cell(t, locales[0])
  assert.equal(t.search(start, first).at(-1), first)
  assert.deepEqual(
    t.search(first, third).map(v => v.stone),
    [0, 1, 2]
  )
  assert.deepEqual(
    t.search(third, first).map(v => v.stone),
    [2, 1, 0]
  )
})

test('草坡去小舟埠头，首次规划复用已通行边的中点，先走回程也选同一条路', () => {
  const a = locales.find(p => p.id === 'lawn'),
    b = locales.find(p => p.id === 'bend'),
    t = new Trail(stage()),
    back = new Trail(stage()),
    room = t.room
  let checks = 0
  t.room = function (...args) {
    checks++
    return room.apply(this, args)
  }
  const route = t.find(a.x, a.z, b.x, b.z)
  assert.equal(route.at(-1).x, b.x)
  assert.equal(route.at(-1).z, b.z)
  // 八个方向全部重查时平均超过九次，含新格本身和末段视线检查。
  const expanded = t.cells.filter(p => p?.flat).length
  assert.ok(checks < expanded * 7, checks + ' 次检查，展开 ' + expanded + ' 格')
  assert.deepEqual(back.find(b.x, b.z, a.x, a.z), t.find(b.x, b.z, a.x, a.z))
  assert.deepEqual(back.find(a.x, a.z, b.x, b.z), route)
})

test('从草坡点击远处船埠，提前排除受阻的长线，候选顺序与逐点结果不变', () => {
  const solid = stage(),
    { x, z } = locales[0]
  function plan(probe) {
    const t = new Trail(solid),
      room = t.room,
      line = t.line,
      attempts = []
    let tracing = false,
      samples = 0
    t.room = function (...args) {
      if (tracing && Number.isFinite(args[4])) samples++
      return room.apply(this, args)
    }
    t.line = function (a, b, margin, loose, shortcut) {
      tracing = true
      const clear = line.call(this, a, b, margin, loose, probe && shortcut)
      tracing = false
      attempts.push([a.x, a.z, b.x, b.z, clear])
      return clear
    }
    const route = t.find(x, z, -19.3993, -6.522)
    return { route, attempts, samples }
  }
  const full = plan(false),
    quick = plan(true)
  assert.ok(full.route.length > 1)
  assert.deepEqual(quick.route, full.route)
  assert.deepEqual(quick.attempts, full.attempts)
  assert.ok(quick.samples * 4 < full.samples, quick.samples + ' / ' + full.samples)
})

test('合并路径保留桥面和桥下各自的通道，窄障碍仍须逐点检查', () => {
  const t = new Trail([]),
    at = (x, z, level) => ({ x, z, y: bearing(x, z, level) })
  // roomAt 只在踏石外扩 2.1 内再查地面高度。这些区域必须与桥洞分离。
  for (const [, z, r] of stones) assert.ok(Math.abs(z - bridgeZ) > archHalf + r + 2.1)
  for (const [x, z, level] of [
    [bridgeX + railX, bridgeZ, water],
    [bridgeX, bridgeZ + portal, Infinity]
  ]) {
    assert.equal(t.room(x, z, 0.086, -1, Infinity), level === Infinity)
    assert.equal(t.room(x, z, 0.086, -1, -Infinity), level === water)
    assert.ok(t.line(at(x - 0.5, z, level), at(x + 0.5, z, level), 0.086, false, true))
  }
  // 8 个样点中只有第 3 个擦到柱脚。允许从障碍旁脱身时可走出这段距离。
  const { x, z } = locales[0],
    a = at(x, z),
    b = at(x + 1.14, z),
    post = new Trail([[x + (1.14 * 3) / 8, z + 0.65, 0.05]])
  assert.ok(t.line(a, b, 0.086, false, true))
  assert.ok(!post.line(a, b, 0.086, false, true))
  assert.ok(post.line(a, b, 0.086, true, true))
})

test('首次绕行才读取普通地形，单位不符时完整回退，桥下和跳石路线逐点不变', () => {
  const data = plainGround(),
    solid = stage(),
    start = locales[0],
    goals = [
      { x: -19.489073634575373, z: -6.524037606062457 },
      { x: bridgeX, z: bridgeZ, y: water },
      { x: stones[1][0], z: stones[1][1] }
    ]
  function run(ground) {
    const t = new Trail(solid),
      room = t.room
    let reads = 0,
      checks = 0
    if (ground)
      t.readGround = () => {
        reads++
        return ground
      }
    assert.equal(t.find(start.x, start.z, start.x + 0.5, start.z).length, 1)
    assert.equal(reads, 0)
    t.room = function (...args) {
      checks++
      return room.apply(this, args)
    }
    const routes = goals.map(p => t.find(start.x, start.z, p.x, p.z, undefined, p.y))
    assert.equal(reads, ground ? 1 : 0)
    return { routes, checks }
  }
  const full = run(),
    quick = run(data)
  assert.ok(full.routes.every(route => route.length))
  assert.deepEqual(quick.routes, full.routes)
  assert.ok(quick.checks < full.checks * 0.75, quick.checks + ' / ' + full.checks)
  assert.deepEqual(run({ ...data, unit: data.unit + 1e-6 }), full)
})

test('普通地形仍检查当前障碍，斜向中点擦到柱脚时不能抄近路', () => {
  const data = plainGround(),
    open = new Trail([]),
    a = cell(open, locales[2]),
    b = open.adjacent(a).find(v => v.x > a.x && v.z < a.z),
    offset = 0.64 * Math.SQRT1_2,
    corner = [(a.x + b.x) / 2 - offset, (a.z + b.z) / 2 - offset, 0.024],
    end = [b.x + 0.3, b.z - 0.3, 0.024]
  assert.ok(data.words[a.key >>> 5] & (1 << (a.key & 31)))
  // 从 z=20.544 斜跨 z=20.52 的分桶边界。终点、中点和柱脚在相邻桶。
  const bin = z => Math.floor(z / 3.42)
  assert.notEqual(bin(a.z), bin(b.z))
  assert.equal(bin((a.z + b.z) / 2), bin(b.z))
  const far = Array.from({ length: 24 }, (_, i) => [-20 + i, -12, 0.1])
  for (const post of [corner, end]) {
    assert.equal(bin(post[1]), bin(b.z))
    const obstacles = [...far, post],
      full = new Trail(obstacles),
      quick = new Trail(obstacles)
    quick.readGround = () => data
    quick.connect()
    const keys = t => t.adjacent(t.get(a.key)).map(v => v.key)
    assert.deepEqual(keys(quick), keys(full))
    assert.equal(!!quick.get(b.key), post === corner)
    assert.ok(!keys(quick).includes(b.key))
    const fresh = new Trail(obstacles)
    const [, target] = [a.key, b.key].map(fresh.get.bind(fresh))
    assert.equal(!!target, post === corner)
  }
})

test('缩短受阻的长线先复查同一处，改道或退到柱前仍能通行', () => {
  const { x, z } = locales[0],
    at = (dx, dz = 0) => ({ x: x + dx, z: z + dz, y: bearing(x + dx, z + dz) }),
    a = at(0),
    t = new Trail([[x + 8.5, z, 0.07]]),
    room = t.room
  let checks = 0
  t.room = function (...args) {
    checks++
    return room.apply(this, args)
  }
  assert.equal(t.line(a, at(11), 0.086, false, true), false)
  const first = checks
  for (const d of [10.6, 10.25, 9.8]) {
    checks = 0
    assert.equal(t.line(a, at(d), 0.086, false, true), false)
    assert.ok(checks * 4 < first)
  }
  for (const b of [at(6.5), at(11, 2)]) {
    assert.ok(t.line(a, b, 0.086, false, true))
    assert.ok(t.line(a, b, 0.086))
  }
})

test('重规划沿用工作区，短搜和同价分岔不受上次遗留的候选或封闭集影响', () => {
  const t = new Trail([]),
    nodes = []
  const cell = (x, z) => {
    const v = { x, z, y: 1, stone: -1, key: nodes.length, flat: [] }
    nodes.push(v)
    return v
  }
  const a = cell(0, 0),
    left = cell(1, -1),
    right = cell(1, 1),
    b = cell(2, 0),
    pen = cell(-2, 0)
  a.flat.push(left, right)
  left.flat.push(b)
  right.flat.push(b)
  t.hops = new Map()
  t.get = i => nodes[i]
  assert.deepEqual(t.search(pen, b), [])
  const cut = t.outgoing
  for (const path of [[a, left], [a, left, b], [a], [a, right], [a, left, b]]) {
    assert.deepEqual(t.search(a, path.at(-1)), path)
    assert.equal(t.outgoing, cut)
    assert.equal(cut[pen.key], 1)
    assert.equal(cut[a.key], 0)
  }
})
