// 后台线程的体积内核必须与 barrier.mjs 逐位相同。两份实现一旦走样，这里先报。
// 断言只收数字和短句。长数组若交给 assert，写出差异就可能耗尽内存。
import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'
import { defaults, sample } from '#animation/motion.mjs'
import { nearestVertex } from '#character/interaction/grip.mjs'
import { projectCells } from '#character/mesh/barrier.mjs'
import { six } from '#character/mesh/binding.mjs'
import { makeVolumeKernel } from '#character/mesh/volume-kernel.mjs'
import { bytesFor, pack } from '#character/playback/pose-frame.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { Kit } from '#game/simulation.mjs'
import { classicBundle } from '#platform/inline-worker.mjs'
import { K, inverses, r, rest } from '#tests/support/character.mjs'
import { gameLibrary, loadClip } from '#tools/build/content.mjs'
import { compiler } from '#tools/build/modules.mjs'

const { tets, vol0, x0 } = r,
  { nodes } = r.unit.detached,
  body = makeVolumeKernel(tets, vol0, x0.length)

// Where two lists first differ, down to the sign of a zero. -1 if nowhere.
function split(a, b) {
  if (a.length !== b.length) return Math.min(a.length, b.length)
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return i
  return -1
}
function ratio(x, t, v0) {
  let total = 0,
    neutral = 0
  for (let l = 0; l < v0.length; l++) {
    total += six(x, t[4 * l], t[4 * l + 1], t[4 * l + 2], t[4 * l + 3])
    neutral += v0[l]
  }
  return total / neutral
}
// The same call to both editions, from the same points.
function check(kernel, t, v0, x, [limit, passes, art, ceiling], label) {
  const plain = x.slice(),
    count = projectCells(plain, t, v0, limit, passes, art, null, ceiling)
  kernel.points.set(x)
  const n = kernel.project(kernel.points, limit, passes, art, null, ceiling)
  assert.equal(n, count, label + '：修正次数')
  assert.equal(split(kernel.points, plain), -1, label + '：坐标')
  if (passes === 0) assert.equal(kernel.settled, false, label + '：没有算过不能说已收敛')
  if (kernel.settled) {
    const left = projectCells(plain, t, v0, limit, 1, art, null, ceiling)
    assert.equal(left, 0, label + '：报告收敛后仍有修正')
  }
  const wanted = ratio(kernel.points, t, v0)
  assert.ok(Object.is(kernel.ratio(false), wanted), label + '：沿用的体积')
  assert.ok(Object.is(kernel.ratio(true), wanted), label + '：重算的体积')
  return count
}
const shake = (x, amount) => x.map((v, i) => v + amount * Math.sin(i * 0.732 + i * i * 0.013))
function poke(x, vertex, amount) {
  const y = x.slice()
  for (let k = 0; k < 3; k++) y[3 * vertex + k] += amount * [0.6, -0.5, 0.62][k]
  return y
}
// Bring the last corner of some cells to a share of its height over the others.
function press(x, height) {
  const y = x.slice()
  for (let l = 7; l < vol0.length; l += 401) {
    const [a, b, c, d] = tets.subarray(4 * l, 4 * l + 4)
    for (let k = 0; k < 3; k++) {
      const middle = (y[a + k] + y[b + k] + y[c + k]) / 3
      y[d + k] = middle + (y[d + k] - middle) * height
    }
  }
  return y
}

test('全身受压、局部受压、压平、翻面和恰在界上时与原循环逐位一致', () => {
  assert.ok(body, '本机的 Node 应支持 SIMD')
  assert.ok(body.bytes <= 192 * 1024, '内存 ' + body.bytes)
  const poses = ['站立', '疾跑', '左翻滚'].map(id => {
    const clip = loadClip('game', id)
    return r.pose(sample(clip, clip.end * 0.45)).xPose.slice()
  })
  let few = 0,
    many = 0
  const go = (x, args, label) => {
    const n = check(body, tets, vol0, x, args, label)
    if (n > vol0.length) many++
    else if (n) few++
  }
  for (const [i, a] of poses.entries()) {
    const b = poses[(i + 1) % poses.length]
    for (const art of [true, false]) {
      go(
        a.map((v, k) => v + 0.3 * (b[k] - v)),
        [0.39, 24, art],
        '过渡 ' + i
      )
      go(poke(a, 97 + 151 * i, 0.12), [0.372, 15, art], '局部 ' + i)
      for (const height of [1e-9, 0, -0.7]) go(press(a, height), [0.39, 24, art], '压扁 ' + height)
    }
    go(a, [], '默认参数 ' + i)
  }
  for (const amount of [0, 0.004, 0.05, 0.3]) go(shake(x0, amount), [0.39, 12, true], '全身 ' + amount)
  for (const passes of [0, 1, 2]) go(shake(x0, 0.03), [0.39, passes, true], passes + ' 遍')
  // Corrections grow in number, move on and fade, on both kinds of walks.
  for (const vertex of [138, 433]) go(poke(x0, vertex, 0.3), [0.95, 24, true, 1.1], '切换 ' + vertex)
  go(poke(x0, 333, 0.16), [0.39, 24, true, Infinity], '放开上限')
  go(shake(x0, 0.02), [0.9, 6, true, 1.02], '收紧上限')
  // On the bound, and to either side of the tolerance.
  const l = 1500,
    share = six(x0, ...tets.subarray(4 * l, 4 * l + 4)) / vol0[l]
  for (const by of [0, 0.5e-11, 2e-11]) go(x0, [share + by / vol0[l], 1, true], '界上 ' + by)
  // The ground: a negative zero, and a point below.
  go(
    x0.map((v, i) => (i % 3 === 1 && v < 0.05 ? -0 : v)),
    [0.39, 24, true],
    '负零'
  )
  go(
    x0.map((v, i) => (i % 3 === 1 ? v - 0.03 : v)),
    [0.6, 8, true],
    '地面以下'
  )
  assert.ok(few > 10 && many > 3, `局部 ${few}，密集 ${many}`)
})

// Three cells in a row. The correction of the second spoils the first, for the
// next pass, and that one the third, which still has its turn in the same pass.
function chain(places, size) {
  const x = Float64Array.of(
    ...[0, 1, 0, 1, 1, 0, 0, 2, 0, 0, 1, 0.4, 0, 1, -0.02, 1, 1, 0.4],
    ...[0, 2, 0.4, 0, 1, 0.8, 5, 1, 0, 6, 1, 0, 5, 2, 0, 5, 1, 1]
  )
  const t = Uint16Array.from({ length: 4 * size }, (_, k) => 24 + 3 * (k & 3))
  t.set([0, 3, 6, 9], 4 * places[0])
  t.set([0, 6, 3, 12], 4 * places[1])
  t.set([9, 15, 18, 21], 4 * places[2])
  return [x, t, new Float64Array(size).fill(1)]
}
test('单元的先后、奇数个单元和跨越标记字的邻居都不改变结果', () => {
  // The kernel marks 64 cells to a word and first looks at them in pairs.
  for (const [places, size] of [
    [[0, 1, 2], 3],
    [[62, 63, 64], 65],
    [[63, 64, 128], 300],
    [[0, 150, 300], 301]
  ]) {
    const [x, t, v0] = chain(places, size),
      kernel = makeVolumeKernel(t, v0, x.length)
    for (const passes of [1, 2, 3, 12]) check(kernel, t, v0, x, [0.39, passes, true], places + ' / ' + passes)
  }
})

test('掩码、单精度、别的数组和同一内存的别名都交回原循环', () => {
  const start = poke(x0, 333, 0.16),
    { points } = body
  const longer = new Float64Array(x0.length + 6).fill(3)
  longer.set(start)
  const views = {
    掩码: [points, 22, nodes],
    分数轮: [points, 2.5, null],
    单精度: [Float32Array.from(start), 22, null],
    别的数组: [start.slice(), 22, null],
    更长的数组: [longer, 22, null],
    别名: [points.subarray(0), 22, null],
    别名带掩码: [points.subarray(0), 22, nodes]
  }
  for (const [label, [x, passes, mask]] of Object.entries(views)) {
    points.set(start)
    body.project(points)
    points.set(start)
    const plain = x.slice(),
      count = projectCells(plain, tets, vol0, 0.39, passes, true, mask)
    assert.equal(body.project(x, 0.39, passes, true, mask), count, label + '：修正次数')
    assert.equal(split(x, plain), -1, label + '：坐标')
    assert.equal(body.settled, false, label + '：内核没有算过')
    assert.ok(Object.is(body.ratio(false), ratio(points, tets, vol0)), label + '：体积')
  }
  // Right after one of them the kernel is not misled by old marks.
  check(body, tets, vol0, start, [0.39, 24, true], '之后')
})

// Any part of the engine can be missing or refuse.
function within(engine, run) {
  const { WebAssembly: real } = globalThis
  try {
    globalThis.WebAssembly = engine && {
      validate: real.validate,
      Module: real.Module,
      Instance: real.Instance,
      ...engine
    }
    return run()
  } finally {
    globalThis.WebAssembly = real
  }
}
const refuse = () => {
  throw Error('不允许')
}
test('没有 WebAssembly 或 SIMD、策略禁止、内存不足和不合适的网格都没有内核', () => {
  const make = () => makeVolumeKernel(tets, vol0, x0.length)
  for (const [label, engine] of [
    ['没有', undefined],
    ['没有 SIMD', { validate: () => false }],
    ['策略禁止', { Module: refuse }],
    ['内存不足', { Instance: refuse }]
  ])
    assert.equal(within(engine, make) === null, true, label)
  const outside = tets.slice()
  outside[5] = x0.length
  for (const [label, t, v0, length] of [
    ['角点越界', outside, vol0, x0.length],
    ['点太少', tets, vol0, x0.length - 3],
    ['长度不是三的倍数', tets, vol0, x0.length + 1],
    ['点太多', tets, vol0, 9000],
    ['单元表太短', tets.subarray(0, 8), vol0, x0.length],
    ['没有单元', tets, new Float64Array(0), x0.length]
  ])
    assert.equal(makeVolumeKernel(t, v0, length) === null, true, label)
})

const plain = new Rig(K, inverses),
  own = new Rig(K, inverses)
// Everything of a pose that somebody reads later, packed or not.
function compare(p, label) {
  const a = pack(plain.pose(p)),
    b = pack(own.pose(p))
  assert.equal(split(a, b), -1, label + '：整包')
  const numbers = ({ projections, handles, art }) => [
    projections,
    art.gain,
    ...(art.com?.toArray() ?? []),
    ...Object.values(handles).flatMap(v => v.toArray())
  ]
  assert.equal(split(numbers(plain), numbers(own)), -1, label + '：把手、质心或次数')
}
test('页面上的 rig 不编译。接上内核后整套姿态逐位不变，不合适的内核不接', () => {
  let compiled = 0
  const count = { Module: refuse, validate: () => !!++compiled }
  within(count, () => new Rig(K, inverses).pose(defaults))
  assert.equal(compiled, 0, '建 rig 或求姿时编译了')
  const before = own.xPose,
    [x, t, v0] = chain([0, 1, 2], 3)
  own.attach(null)
  own.attach(makeVolumeKernel(t, v0, x.length))
  own.attach(makeVolumeKernel(own.tets.slice(), own.vol0, own.xPose.length))
  own.attach(makeVolumeKernel(own.tets, own.vol0, own.xPose.length + 3))
  assert.equal(own.kernel === null && own.xPose === before, true, '接上了别的网格的内核')
  compare(defaults, '没有内核')

  own.attach(makeVolumeKernel(own.tets, own.vol0, own.xPose.length))
  assert.equal(own.xPose === own.kernel?.points, true, '内核没有接上')
  let settled = 0,
    open = 0,
    flying = 0
  const clips = ['站立', '行走', '疾跑', '跳跃', '左翻滚', '坐姿', '熟睡', '喝水', '游泳']
  for (const id of clips)
    for (const u of [0.13, 0.37, 0.55, 0.8]) {
      const clip = loadClip('game', id)
      compare(sample(clip, clip.end * u), id + ' ' + u)
      if (own.kernel.settled) settled++
      else open++
      if (own.art.height > 0.02) flying++
    }
  const old = loadClip('legacy', '引金-64帧')
  for (const u of [0.2, 0.5]) compare(sample(old, old.end * u), '旧动作 ' + u)
  // Both ways past the last look at the volume, and off the ground.
  assert.ok(settled > 9 && open > 2 && flying > 0, `收敛 ${settled}，未收敛 ${open}，离地 ${flying}`)
})

test('接上内核的小猫带着物理奔跑、起跳、被提起，每一刻都与原来相同', () => {
  const lib = gameLibrary(),
    [a, b] = [plain, own].map(rig => new Kit(rig, rest, lib, { physics: true })),
    scruff = nearestVertex(rest, [0, 1.85, -0.35])
  const lists = k =>
    [k.r, k.s].flatMap((o, n) =>
      Object.keys(o)
        .filter(key => ArrayBuffer.isView(o[key]) && key !== 'diff' && key !== 'work')
        .map(key => [n + '.' + key, o[key]])
    )
  let seen = 0
  for (let i = 0; i < 90; i++) {
    for (const k of [a, b]) {
      if (i === 12) k.d.request('跳跃')
      if (i === 60) k.attach(scruff, true)
      if (i > 60) k.pull(0.2, 0.03 * (i - 60), 0.1)
      k.tick(i < 50 ? { x: 0, z: 1, fast: true } : {})
    }
    const wanted = lists(a),
      got = lists(b)
    seen = wanted.length
    for (let n = 0; n < seen; n++)
      assert.equal(split(wanted[n][1], got[n][1]), -1, `第 ${i} 刻 ${wanted[n][0]}`)
  }
  assert.ok(own.kernel && seen > 20, '比较的数组 ' + seen)
})

test('按本项目打包的姿势线程只编译一次，编译不了也给出同样的整包', () => {
  const file = 'apps/game/character/pose-job.mjs',
    { plans, imports } = compiler()(file, [file]),
    source = classicBundle(imports, plans['kitten/game/character/pose-job.mjs']),
    // Real poses. At the bare defaults a rig packs the pelvis of the one before.
    list = ['站立', '疾跑', '跳跃'].map(id => {
      const clip = loadClip('game', id)
      return sample(clip, clip.end * 0.4)
    })
  const { validate, Instance, Module } = WebAssembly
  for (const works of [true, false]) {
    let compiled = 0
    const replies = [],
      self = { postMessage: data => replies.push(data) }
    const engine = {
      validate,
      Instance,
      Module: function (code) {
        compiled++
        return works ? new Module(code) : refuse()
      }
    }
    new vm.Script(source, { filename: 'pose-job' }).runInNewContext(
      { self, AbortController, TextDecoder, TextEncoder, URL, Blob, performance, WebAssembly: engine },
      { timeout: 5000 }
    )
    self.onmessage({ data: { init: true, K, pose: list[0], inverse: inverses.map(m => m.elements) } })
    assert.equal(replies.length === 1 && replies[0].ready, true, '没有就绪')
    for (const [index, p] of list.entries()) {
      self.onmessage({ data: { index, p, buffer: new ArrayBuffer(bytesFor(plain)) } })
      const { buffer } = replies.pop()
      assert.equal(split(new Float64Array(buffer), pack(plain.pose(p))), -1, `线程 ${works} ${index}`)
    }
    assert.equal(compiled, 1, '编译次数')
  }
})
