import assert from 'node:assert/strict'
import test from 'node:test'
import { curb, railX } from '#game/movement/collision.mjs'
import { bridgeX, bridgeZ, height, length, locales } from '#game/world/terrain/terrain.mjs'
import { pathCalls } from '../render/frames/lead.mjs'
import { deviation, quayReview } from '../render/frames/quay.mjs'
import { leaps, railReview } from '../render/frames/rail.mjs'

const lane = railX - curb

// 从桥中沿西栏往北跑。每帧两拍，跳跃片段按 [时间, 离地权重, 身体高度] 给出。
const arc = [
  [0.4, 0, 0],
  [8, 0.5, 0.6],
  [14, 1, 1.5],
  [21, 0.07, 0.3],
  [23, 0, 0],
  [25, 0, 0]
]
function course({ jumps = 1, flight = arc, end = '疾跑', x = bridgeX - lane, stride = 0.6 } = {}) {
  const list = [],
    add = (id, t, air = 0, h = 0) => {
      const n = list.length
      list.push([100 + n * 2, id, t, x, bridgeZ - n * stride, air, h])
    }
  for (let i = 0; i < 4; i++) add('疾跑', i)
  for (let i = 0; i < jumps; i++) for (const row of flight) add('跳跃', ...row)
  for (let i = 0; i < 8; i++) add(end, i)
  return list
}
const names = ['西北贴栏', '东南贴栏', '桥心', '贴栏只跑', '贴栏连跳', '草地对照', '再次西北贴栏']
function visit(change = {}) {
  const run = { name: names[0], side: '贴栏', expected: 1, samples: course(), failed: false, physics: true }
  Object.assign(run, change)
  const rows = run.samples.map(([, id], i) => ({
    phase: run.name,
    frame: i,
    end: 10 * (i + 1),
    interval: 10,
    steps: 2,
    action: id
  }))
  return { rows, events: [['跑跳', 500, run]] }
}
// 其余用例保持正常，只让其中一个出问题。
const verdict = change => {
  const good = railReview.read(visit())[0],
    [first] = railReview.read(visit(change))
  return () => railReview.check([first, ...names.slice(1).map(phase => ({ ...good, phase }))])
}

test('起跳、腾空、落地和离开跳跃片段分别计时，落地即起的连跳算两次', () => {
  const [jump, ...rest] = leaps(course())
  assert.equal(rest.length, 0)
  assert.deepEqual([jump.from, jump.down.tick, jump.end], [108, 116, 120])
  assert.deepEqual([jump.air, jump.rise], [1, 1.5])
  const twice = leaps(course({ jumps: 2 }))
  assert.equal(twice.length, 2)
  assert.equal(twice[0].end, twice[1].from)
  assert.deepEqual(leaps(course({ jumps: 0 })), [])
  // 停在半空，或者只做了预备动作，都不能当成落地。
  const [hanging] = leaps(course({ flight: arc.slice(0, 3), end: '跳跃' }).slice(0, 7))
  assert.deepEqual([hanging.down, hanging.end], [null, null])
  assert.equal(leaps(course({ flight: arc.slice(0, 1) }))[0].down, null)
})

test('沿栏跑跳通过检查，原地跑、漏跳、没有腾空、离栏、落到桥外和求解失败都会报错', () => {
  assert.doesNotThrow(verdict())
  const [r] = railReview.read(visit())
  assert.deepEqual([r.steps, r.burst, r.flight.n, r.paths.length], [36, 2, 6, 0])
  assert.ok(Math.abs(r.gap[1]) < 1e-9)
  assert.throws(verdict({ samples: course({ stride: 0.01 }) }), /没有真正跑起来/)
  assert.throws(verdict({ samples: course({ jumps: 0 }) }), /跳跃次数不对/)
  assert.throws(verdict({ samples: course({ jumps: 2 }) }), /跳跃次数不对/)
  assert.throws(verdict({ samples: course({ flight: arc.map(([t]) => [t, 0, 0]) }) }), /没有腾空/)
  assert.throws(verdict({ samples: course({ stride: 1.1 }).slice(0, 7) }), /没有落地/)
  assert.throws(verdict({ samples: course({ x: bridgeX - lane + 0.4 }) }), /离开了桥栏/)
  assert.throws(verdict({ samples: course({ stride: (length + 1) / 8 }) }), /落在桥外/)
  assert.throws(verdict({ failed: true }), /求解失败/)
  assert.throws(verdict({ physics: false }), /求解失败/)
  assert.throws(() => railReview.check([r]), /没有走完/)
})

test('两帧之间的寻路归入随后完成的那一帧，不提前记到上一段', () => {
  const rows = [
    { phase: '准备', frame: 7, end: 100, interval: 8 },
    { phase: '首次点选', frame: 8, end: 131, interval: 31 },
    { phase: '首次点选', frame: 9, end: 139, interval: 8 }
  ]
  const events = [
    ['首次点选', 101],
    ['寻路', 104, 19, 4],
    ['寻路', 200, 1, 2]
  ]
  const [call, late] = pathCalls({ rows, events })
  assert.deepEqual([call.phase, call.frame, call.interval, call.ms, call.points], ['首次点选', 8, 31, 19, 4])
  assert.deepEqual([late.phase, late.interval], [undefined, null])
  // 没开分项追踪时留空，不能写成零次。
  const plain = { inputSupported: null }
  assert.equal(pathCalls({ rows, events: [], ...plain }), null)
  const [run] = railReview.read({ ...visit(), ...plain }),
    [click] = quayReview.read({ ...clicks(), ...plain })
  assert.deepEqual([run.paths, click.paths], [null, null])
  assert.equal(railReview.show([run])[0].寻路次数, undefined)
  assert.equal(quayReview.show([click])[0].寻路, undefined)
})

const dock = locales.find(q => q.id === 'bend')
function clicks(change = {}) {
  const rows = [],
    events = []
  const route = [
    [-25, -0.9, 0, false],
    [dock.x, height(dock.x, dock.z), dock.z, false]
  ]
  ;['首次点选', '再次点选', '三次点选'].forEach((name, i) => {
    const at = 1000 * i
    rows.push({ phase: '准备 ' + name, frame: 2 * i, end: at + 10, interval: 8, main: 5, steps: 1 })
    rows.push({ phase: name, frame: 2 * i + 1, end: at + 40, interval: 30, main: 6, steps: 3 })
    events.push(['寻路', at + 13, i ? 4 : 16, 2], ['松开', at + 12, i ? 5 : 18, true])
    const cells = i ? 9000 : 120
    const click = {
      name,
      before: { at: [-2.7, 28.9], cells, expanded: cells / 2, links: !!i },
      after: { at: [-3, 28], cells: 9000, expanded: 4500, links: true },
      path: route
    }
    events.push(['点选', at + 900, i === 1 ? { ...click, ...change } : click])
  })
  return { rows, events }
}

test('点选报告区分热格与路线差异，起点、落点和点击来源不符时报错', () => {
  const detail = quayReview.read(clicks())
  assert.deepEqual(
    detail.map(r => [r.cells, r.newCells, r.links]),
    [
      [120, 8880, false],
      [9000, 0, true],
      [9000, 0, true]
    ]
  )
  assert.deepEqual(
    detail.map(r => [r.handler, r.paths[0].ms, r.interval, r.steps]),
    [
      [18, 16, 30, 3],
      [5, 4, 30, 3],
      [5, 4, 30, 3]
    ]
  )
  assert.ok(detail.every(r => !r.drift && !r.shift && !r.deviation && r.miss < 1e-9))
  assert.doesNotThrow(() => quayReview.check(detail, true))
  // 绕了另一条路但两端相同，只上报，不判失败。
  const goal = clicks().events[2][2].path[1],
    other = clicks({ path: [[-22, -0.9, 0, false], goal] }),
    second = quayReview.read(other)[1]
  assert.deepEqual([second.shift, second.deviation], [0, 3])
  assert.doesNotThrow(() => quayReview.check(quayReview.read(other), true))
  const moved = path => () => quayReview.check(quayReview.read(clicks({ path })), true)
  assert.throws(moved([[-25, -0.9, 0, false], goal.with(0, goal[0] + 0.3)]), /另一个落点/)
  assert.throws(moved([[-25, -0.9, 0, false]]), /没有通到船埠/)
  const start = { at: [-2.5, 28.9], cells: 9000, expanded: 4500, links: true }
  assert.throws(() => quayReview.check(quayReview.read(clicks({ before: start })), true), /同一个起点/)
  // 不开分项追踪时没有寻路记录，开了却缺失就说明探针没有接上。
  const plain = clicks()
  plain.events = plain.events.filter(([id]) => id !== '寻路')
  assert.doesNotThrow(() => quayReview.check(quayReview.read(plain), false))
  assert.throws(() => quayReview.check(quayReview.read(plain), true), /寻路次数不对/)
  plain.events = plain.events.filter(([id]) => id !== '松开')
  assert.throws(() => quayReview.check(quayReview.read(plain), false), /真实点击/)
})

test('路点个数或起跳标记不同时不给出距离', () => {
  const a = [
    [0, 0, 0, false],
    [3, 0, 4, false]
  ]
  assert.equal(deviation(a, a), 0)
  assert.equal(deviation(a, [a[0], [0, 0, 0, false]]), 5)
  assert.equal(deviation(a, a.slice(1)), null)
  assert.equal(deviation(a, [a[0], [3, 0, 4, true]]), null)
})
