import test from 'node:test'
import assert from 'node:assert/strict'
import { pack, unpack } from '#game/replay/pack.mjs'
import { Course } from '#game/replay/course.mjs'
import { maxPerTick, originVersion, validateRun } from '#game/replay/schema.mjs'
import { gameLibrary } from '#tools/build/content.mjs'
import { freshNeeds } from '#game/life/needs.mjs'

const lib = gameLibrary()
const trip = v => unpack(JSON.parse(JSON.stringify(pack(v))))

test('状态写进文件再读出来逐位相同', () => {
  const ball = { x: 0.1, y: -0, q: [0, 0, 0, 1] }
  const state = {
    toy: ball,
    gifts: [{ id: 1, ball, q: ball.q }],
    stroll: Infinity,
    low: -Infinity,
    odd: NaN,
    none: undefined,
    nil: null,
    text: '小鱼干 $ref "引号"',
    f64: Float64Array.of(1 / 3, -0, Number.MIN_VALUE, NaN),
    f32: Float32Array.of(1 / 3, -0),
    u8: Uint8Array.from({ length: 70000 }, (_, i) => i),
    // A view of a part. Only the part belongs to it.
    part: new Float64Array([9, 8, 7, 6]).subarray(1, 3),
    empty: [new Uint16Array(0), [], {}]
  }
  const back = trip(state)
  assert.deepStrictEqual(back, { ...state, part: Float64Array.of(8, 7) })
  assert.ok(Object.is(back.toy.y, -0) && Object.is(back.f64[1], -0))
  assert.equal(back.gifts[0].ball, back.toy, '玩具和地上的球仍是同一个')
  assert.equal(back.gifts[0].q, back.toy.q)
  assert.ok('none' in back)
})
test('写不进去的不会悄悄丢掉', () => {
  assert.throws(() => pack({ f() {} }), /无法保存/)
  assert.throws(() => pack({ $ref: 1 }), /无法保存/)
  assert.throws(() => pack({ a: 1n }), /无法保存/)
})
test('读不懂的文件给出原因', () => {
  let deep = 1
  for (let i = 0; i < 60; i++) deep = [deep]
  for (const bad of [
    deep,
    { $: 'other' },
    { $ref: 0 },
    { $date: 1 },
    { a: { $id: 0, $of: 1 }, b: { $id: 0, $of: 2 } },
    { $f64: 'AAAA' },
    { $u8: '不是编码' },
    { a: 1, $ref: 0 },
    JSON.parse('{"__proto__":{"a":1}}')
  ])
    assert.throws(() => unpack(bad), Error, JSON.stringify(bad))
  assert.equal({}.a, undefined)
})

const start = {
  x: 0,
  z: 25,
  yaw: 0,
  camera: [0, 0.1, 11, 0],
  enabled: true,
  soft: 0.5,
  delay: 5,
  name: '自然',
  track: true,
  values: {},
  life: { auto: true, needs: freshNeeds(), turn: 3, seed: 4294967295 }
}
const take = (events, extra = {}) => ({
  format: 'kitten.field.1',
  bind: 'kitten.neutral.1',
  hz: 120,
  motionSet: 2,
  course: 1,
  start,
  clips: {},
  steps: 200,
  events,
  ...extra
})
const task = {
  id: '探物',
  stage: '对准',
  age: 1,
  time: 0.2,
  target: null,
  gift: 1,
  spot: { x: 1, y: 0, z: 20, yaw: 0 }
}
const aim = {
  id: '探物',
  turn: 3,
  seconds: 4.2,
  coin: '',
  act: '站立',
  frame: 5.8,
  pending: '',
  toy: null,
  trace: null,
  task: pack(task)
}
const reads = (events, extra) => validateRun(take(events, extra), lib)

test('新的事件都要完整', () => {
  const fish = { kind: '鱼干', x: 1, y: 0.8, z: 20, power: 0.4, source: 'player' }
  reads([
    [0, 'offer', { ...fish, yaw: 1, from: { x: 0, y: 2, z: 18 } }],
    [20, 'offer', { ...fish, id: 1, back: true }],
    [40, 'aim', aim],
    [40, 'stage', '探物', '对准'],
    [90, 'touch', 1, 0.5],
    [120, 'touch', '落果-3', 0],
    [130, 'stage', '', '小鱼干真香']
  ])
  for (const row of [
    ['offer', { ...fish, source: 'tree' }],
    ['offer', { ...fish, kind: '毒药' }],
    ['offer', { ...fish, x: 900 }],
    ['offer', { ...fish, x: null }],
    // Only what Life.offer writes: tidy, and nothing besides.
    ['offer', { ...fish, x: 1.23456789 }],
    ['offer', { ...fish, screen: [4, 5] }],
    ['offer', null],
    ['offer'],
    ['aim', { ...aim, turn: -1 }],
    ['aim', { ...aim, seconds: null }],
    ['aim', { ...aim, task: null }],
    // Walking without a way, performing without a clip.
    ['aim', { ...aim, task: pack({ ...task, stage: '靠近' }) }],
    ['aim', { ...aim, task: pack({ ...task, stage: '动作' }) }],
    ['aim', { ...aim, task: { $ref: 4 } }],
    ['stage', '探物'],
    ['touch', 1, 2],
    ['touch', '', 0]
  ])
    assert.throws(() => reads([[3, ...row]]), /操作事件/, JSON.stringify(row).slice(0, 60))
  assert.throws(() => reads(Array.from({ length: maxPerTick + 1 }, () => [3, 'blink'])), /操作事件/)
})
test('起点和种子', () => {
  const data = pack({ sim: {}, state: {} })
  reads([], { origin: null })
  reads([], { origin: { v: originVersion, data } })
  // Not ours to judge. It plays from the stand.
  reads([], { origin: { v: originVersion + 1, data: { $new: 1 } } })
  for (const origin of [
    { v: originVersion, data: { $new: 1 } },
    { v: originVersion, data: pack({}) },
    { v: 'x' },
    7
  ])
    assert.throws(() => reads([], { origin }), /记录的起点/)
  for (const seed of [-1, 0.5, 2 ** 32, '1'])
    assert.throws(() => reads([], { start: { ...start, life: { ...start.life, seed } } }))
  // Takes from before 0.6 have none of it. They can't pretend to.
  reads([], { motionSet: undefined, course: undefined, start: { ...start, life: undefined } })
  assert.throws(() => reads([], { motionSet: undefined }))
  assert.throws(() =>
    reads([], { motionSet: undefined, course: undefined, origin: { v: originVersion, data } })
  )
})

test('只记真正的变化', () => {
  const course = new Course(),
    rows = [],
    note = (...row) => rows.push(row)
  const d = { id: '站立', t: 1, pending: '' }
  const q = {
    task: null,
    turn: 0,
    seconds: 1,
    coin: '',
    toy: null,
    message: '',
    sense: { traces: [] },
    gifts: []
  }
  const step = change => {
    course.before(q)
    change?.()
    rows.length = 0
    course.read(q, d, note)
    return rows.map(r => r[0]).join()
  }
  course.open(q)
  assert.equal(step(), '')
  assert.equal(
    step(() => (q.task = { id: '散步', stage: '准备', age: 0, time: 0, target: null })),
    'aim,stage'
  )
  assert.equal(
    step(() => (q.task.age = 1)),
    ''
  )
  assert.equal(
    step(() => Object.assign(q.task, { spot: { x: 1, z: 1 }, stage: '靠近' })),
    'aim,stage'
  )
  // The feather moves with the pointer, which has rows of its own.
  assert.equal(
    step(() => (q.task = { id: '逗猫', stage: '逗引', age: 0, time: 0 })),
    'aim,stage'
  )
  assert.equal(
    step(() => (q.task.target = { x: 2, z: 2 })),
    ''
  )
  assert.equal(
    step(() => Object.assign(q, { task: null, message: '扑到了羽毛' })),
    'stage'
  )
  assert.deepEqual(rows, [['stage', '', '扑到了羽毛']])
  assert.equal(
    step(() => q.gifts.push({ id: 1, left: 1 })),
    ''
  )
  assert.equal(
    step(() => (q.gifts[0].left = 0.5)),
    'touch'
  )
  assert.equal(
    step(() => (q.gifts[0].consumed = true)),
    'touch'
  )
  assert.deepEqual(rows, [['touch', 1, 0]])
  assert.equal(
    step(() => (q.gifts.length = 0)),
    '',
    '收走不算又咬一口'
  )
})
