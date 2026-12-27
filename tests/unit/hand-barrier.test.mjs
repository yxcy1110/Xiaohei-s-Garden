// 体积投影只检查可能变化的单元后，结果必须与每轮检查全部单元逐位相同。
import assert from 'node:assert/strict'
import test from 'node:test'
import { sample } from '#animation/motion.mjs'
import { projectCells } from '#character/mesh/barrier.mjs'
import { six } from '#character/mesh/binding.mjs'
import { r } from '#tests/support/character.mjs'
import { loadClip } from '#tools/build/content.mjs'

const { tets, vol0, x0 } = r,
  { proxy, vol, nodes } = r.unit.detached

const minus = (x, a, b) => [x[a] - x[b], x[a + 1] - x[b + 1], x[a + 2] - x[b + 2]]
const cross = ([a, b, c], [x, y, z]) => [b * z - c * y, c * x - a * z, a * y - b * x]
const dot = ([a, b, c], [x, y, z]) => a * x + b * y + c * z

// The projection of a single cell, written down independently of the module.
// The order of the sums is the original one. True if the cell had to move.
function project(x, t, v0, l, limit, art, mask, ceiling) {
  const ids = [...t.subarray(4 * l, 4 * l + 4)],
    [a, b, c, d] = ids,
    volume = six(x, a, b, c, d),
    low = limit * v0[l],
    high = ceiling * v0[l]
  if (volume >= low - 1e-11 && volume <= high + 1e-11) return false
  const gap = (volume < low ? low : high) - volume,
    [u, v, w] = [b, c, d].map(i => minus(x, i, a)),
    g = [cross(v, w), cross(w, u), cross(u, v)]
  g.unshift([0, 1, 2].map(k => -g[0][k] - g[1][k] - g[2][k]))
  const near = ids.map(i => Math.min(1, Math.max(0, x[i + 1] * 24)))
  if (!art) {
    const h = gap / (g.reduce((s, n, i) => s + near[i] * dot(n, n), 0) + 1e-18)
    ids.forEach((id, i) => g[i].forEach((n, k) => (x[id + k] += n * near[i] * h)))
    return true
  }
  const move = g.map(([p, q, s], i) => [p, q * gap < 0 ? q * near[i] : q, s])
  const h = mask
    ? gap / (g.reduce((s, n, i) => s + mask[ids[i] / 3] * dot(n, move[i]), 0) + 1e-14)
    : gap / (g.flatMap((n, i) => n.map((v, k) => v * move[i][k])).reduce((s, v) => s + v) + 1e-14)
  ids.forEach((id, i) => {
    if (mask && !mask[id / 3]) return
    x[id] += move[i][0] * h
    x[id + 1] = Math.max(0, x[id + 1] + move[i][1] * h)
    x[id + 2] += move[i][2] * h
  })
  return true
}
// Every cell in every pass, in order. Nothing to skip, nothing to forget.
function exhaustive(x, t, v0, limit = 0.36, passes = 10, art = false, mask = null, ceiling = 1.86) {
  let count = 0
  for (let pass = 0; pass < passes; pass++) {
    let n = 0
    for (let l = 0; l < v0.length; l++) n += project(x, t, v0, l, limit, art, mask, ceiling)
    if (!n) break
    count += n
  }
  return count
}
const equal = (a, b) => Buffer.from(a.buffer).equals(Buffer.from(b.buffer))
function check(x, args, label) {
  const expected = x.slice(),
    result = x.slice(),
    count = exhaustive(expected, ...args)
  assert.equal(projectCells(result, ...args), count, label + '：修正次数')
  assert.ok(equal(result, expected), label + '：坐标')
  return count
}
const shake = (x, amount, k = 0.732) => x.map((v, i) => v + amount * Math.sin(i * k + i * i * 0.013))
// Push a single vertex, the rest of the body stays as it is.
function poke(x, vertex, amount) {
  const y = x.slice()
  for (let k = 0; k < 3; k++) y[3 * vertex + k] += amount * [0.6, -0.5, 0.62][k]
  return y
}

test('真实动作之间的过渡、局部受压和全身扰动与逐轮全扫逐位一致', () => {
  const poses = ['站立', '疾跑', '左翻滚', '坐姿', '喝水'].map(id => {
    const clip = loadClip('game', id)
    return r.pose(sample(clip, clip.end * 0.45)).xPose.slice()
  })
  let few = 0,
    many = 0
  const note = n => (n > vol0.length ? many++ : n && few++)
  for (const [i, a] of poses.entries()) {
    const b = poses[(i + 1) % poses.length]
    for (const u of [0.08, 0.5])
      note(
        check(
          a.map((v, k) => v + u * (b[k] - v)),
          [tets, vol0, 0.39, 24, true],
          '过渡 ' + i
        )
      )
    note(check(poke(a, 97 + 151 * i, 0.12), [tets, vol0, 0.372, 15, true], '局部 ' + i))
    note(check(poke(a, 60 + 131 * i, 0.2), [tets, vol0], '默认参数 ' + i))
  }
  for (const amount of [0, 0.004, 0.02, 0.1, 0.4])
    note(check(shake(x0, amount), [tets, vol0, 0.39, 12, true], '全身 ' + amount))
  assert.ok(few > 8 && many > 3, `局部 ${few}，密集 ${many}`)
})

test('掩码、省略或放开上限、零遍与空网格保持原有含义', () => {
  const none = new Uint8Array(nodes.length),
    some = nodes.map((v, i) => +(i % 3 > 0))
  for (const amount of [0.01, 0.05, 0.18])
    for (const art of [true, false])
      for (const mask of [nodes, some, none, null]) {
        // Without the art mode a mask is ignored, all vertices move.
        const label = [amount, art, mask === none ? '全固定' : !!mask].join(' ')
        check(shake(x0, amount), [proxy, vol, 0.32, 22, art, mask], label)
        check(shake(x0, amount), [proxy, vol, 0.285, 40, art, mask, Infinity], label + ' 无上限')
        check(poke(x0, 400, amount * 3), [tets, vol0, 0.39, 9, art, mask, 1.2], label + ' 局部')
      }
  for (const passes of [0, 1, 2]) check(shake(x0, 0.05), [tets, vol0, 0.39, passes, true], passes + ' 遍')
  assert.equal(projectCells(x0.slice(), tets, new Float64Array(0)), 0)
  assert.equal(projectCells(new Float64Array(0), new Uint16Array(0), new Float64Array(0)), 0)
})

// Follow the corrections from cell to cell. A cell before the current one has
// had its turn and waits for the next pass, a later one still sees the change.
function follow(x, t, v0, limit, passes, { later = true, earlier = true } = {}) {
  const around = new Map()
  t.forEach((v, k) => around.set(v, [...(around.get(v) ?? []), k >> 2]))
  let due = new Set(v0.keys()),
    count = 0
  for (let pass = 0; pass < passes && due.size; pass++) {
    const next = new Set()
    for (let l = 0; l < v0.length; l++) {
      if (!due.has(l) || !project(x, t, v0, l, limit, true, null, 1.86)) continue
      count++
      for (const v of t.subarray(4 * l, 4 * l + 4))
        for (const m of around.get(v))
          if (m > l) (later ? due : next).add(m)
          else if (earlier) next.add(m)
    }
    due = next
  }
  return count
}
// Only the second cell of the chain fails at first. Its correction spoils the
// first one for the next pass. That in turn spoils the third, which nothing had
// touched before, and which still has its turn in the same pass. Resting cells
// around them keep the share of corrections low.
function chain(places, size = 300) {
  const x = Float64Array.from(
    [
      [0, 1, 0],
      [1, 1, 0],
      [0, 2, 0],
      [0, 1, 0.4],
      [0, 1, -0.02],
      [1, 1, 0.4],
      [0, 2, 0.4],
      [0, 1, 0.8],
      [5, 1, 0],
      [6, 1, 0],
      [5, 2, 0],
      [5, 1, 1]
    ].flat()
  )
  const t = Uint16Array.from({ length: 4 * size }, (_, k) => 24 + 3 * (k & 3))
  const links = [
    [0, 3, 6, 9],
    [0, 6, 3, 12],
    [9, 15, 18, 21]
  ]
  links.forEach((ids, i) => t.set(ids, 4 * places[i]))
  return [x, t, new Float64Array(size).fill(1)]
}
test('同一轮里编号靠后的单元当轮重算，编号靠前的留到下一轮', () => {
  // Side by side, across the words of 32 cells, and at both ends.
  for (const places of [
    [5, 6, 7],
    [30, 31, 32],
    [31, 63, 64],
    [0, 150, 299]
  ])
    for (const passes of [2, 3, 12]) {
      const [x, t, v0] = chain(places),
        label = places + ' / ' + passes,
        result = x.slice(),
        count = projectCells(result, t, v0, 0.39, passes, true)
      check(x, [t, v0, 0.39, passes, true], label)
      const agrees = order => {
        const y = x.slice()
        return follow(y, t, v0, 0.39, passes, order) === count && equal(y, result)
      }
      assert.ok(agrees({}), label)
      // Either mistake shows on this input.
      assert.ok(!agrees({ later: false }), label + ' 推迟靠后的单元')
      assert.ok(!agrees({ earlier: false }), label + ' 漏掉靠前的单元')
    }
})

test('一次调用里修正由少变多再变少，两种遍历来回切换仍逐位一致', () => {
  // On two of them the corrections also move on to other cells meanwhile, so
  // that marks left from before the busy passes would miss some.
  for (const vertex of [138, 234, 344, 433, 728]) {
    const start = poke(x0, vertex, 0.3),
      x = start.slice(),
      many = []
    // Every call of a single pass counts its corrections.
    for (let pass = 0; pass < 24; pass++)
      many.push(48 * projectCells(x, tets, vol0, 0.95, 1, true, null, 1.1) >= vol0.length)
    const up = many.findIndex((v, i) => i && v && !many[i - 1])
    assert.ok(up > 0 && many.indexOf(false, up) > 0, '没有来回切换 ' + vertex)
    check(start, [tets, vol0, 0.95, 24, true, null, 1.1], '切换 ' + vertex)
  }
})

test('不同网格、长短输入交替，或上次中途抛错，都不影响下一次', () => {
  const local = poke(x0, 333, 0.16),
    // End the shorter input among the cells that fail.
    failing = [...vol0.keys()].filter(l => project(local.slice(), tets, vol0, l, 0.39, true, null, 1.86)),
    half = vol0.slice(0, failing[failing.length >> 1] + 1),
    wide = shake(x0, 0.03),
    free = new Uint8Array(nodes.length).fill(1),
    count = check(local, [tets, vol0, 0.39, 24, true, free], '全部可动')
  for (let round = 0; round < 3; round++) {
    check(local, [tets, vol0, 0.39, 24, true], '全身 ' + round)
    check(wide, [proxy, vol, 0.32, 22, true, nodes], '尾部 ' + round)
    // The same cells, but only the first of them count.
    assert.ok(check(local, [tets, half, 0.39, 24, true], '前半 ' + round) > 1)
    // Leave in the middle of a pass, later each time. Four reads per correction.
    let left = 4 * count * (0.2 + 0.3 * round) - 1
    const trap = new Proxy(free, {
      get(target, key) {
        if (left-- < 0) throw Error('中断')
        return target[key]
      }
    })
    assert.throws(() => projectCells(local.slice(), tets, vol0, 0.39, 24, true, trap), /中断/)
  }
  // Another table for the same body, in reverse order of its cells.
  const reversed = Uint16Array.from(
    { length: tets.length },
    (_, k) => tets[tets.length - 4 - (k & ~3) + (k & 3)]
  )
  check(local, [reversed, vol0.toReversed(), 0.39, 24, true], '倒序')
})

test('局部修正不再逐轮遍历全部单元，邻接表随网格释放', () => {
  let reads = 0
  const counted = new Proxy(tets, {
    get(target, key) {
      reads++
      return target[key]
    }
  })
  const start = poke(x0, 333, 0.16)
  let passes = 0
  for (const x = start.slice(); projectCells(x, tets, vol0, 0.39, 1, true);) passes++
  assert.ok(passes > 4, '修正遍数太少 ' + passes)
  projectCells(start.slice(), counted, vol0, 0.39, 24, true)
  reads = 0
  projectCells(start.slice(), counted, vol0, 0.39, 24, true)
  // The first pass reads all of it, the others together less than once more.
  assert.ok(reads < 2 * tets.length, `读取 ${reads}，一遍 ${tets.length}，共 ${passes} 遍`)

  const held = () => process.memoryUsage().arrayBuffers / 1048576,
    before = held()
  let most = 0
  for (let i = 0; i < 4000; i++) {
    projectCells(start.slice(), tets.slice(), vol0, 0.39, 3, true)
    most = Math.max(most, held() - before)
  }
  // All tables and copies together would be about 370 MB.
  assert.ok(most < 185, '邻接表越积越多 ' + most.toFixed(0) + ' MB')
})
