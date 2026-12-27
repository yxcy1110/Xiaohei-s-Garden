import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'acorn'
import { HZ } from '#core/time.mjs'
import { read, report, relative } from '#tools/lib/paths.mjs'
import { temporary } from '#tools/lib/temporary.mjs'
import {
  accept,
  clues,
  compare,
  details,
  explain,
  fullSpeed,
  letter,
  longestText,
  method,
  quantile,
  readBack,
  setting,
  stripes,
  summarize,
  title,
  verdict
} from '#tools/qa/handheld/figures.mjs'
import { probe } from '#tools/qa/handheld/probe.mjs'
import { browserHost, sampler } from '#tools/qa/handheld/sampler.mjs'
import { bundle, inject, main, snippet } from '#tools/qa/handheld/make.mjs'
import { checkName, create, place, Refused, Taken } from '#tools/qa/handheld/place.mjs'

// A display with its own beat, a page with callbacks and tasks, and a garden
// that draws on some of the turns. `cost` is what one picture takes.
function phone({ hz = 60, every = 1, cost = () => 6, ahead = false, draw } = {}) {
  const step = 1000 / hz
  let clock = 0,
    beat = 0,
    id = 0,
    turn = 0,
    queue = [],
    tasks = [],
    watcher = null
  const canvas = { width: 1080, height: 2340 }
  const w = {
    frames: 0,
    lost: 0,
    running: true,
    tape: { paused: false, seeking: null },
    kit: { s: { enabled: true }, pipe: { hits: 0, misses: 0 } },
    renderer: { domElement: canvas, info: { render: { frame: 0 } } }
  }
  const page = { covered: false, hidden: false, halted: false, garden: w }
  const host = {
    raf: fn => (queue.push({ id: ++id, fn }), id),
    cancel: n => (queue = queue.filter(q => q.id !== n)),
    later: (fn, wait) => tasks.push({ fn, at: clock + wait }),
    now: () => clock,
    hidden: () => page.hidden,
    covered: () => page.covered,
    watch: fn => (watcher = fn),
    unwatch: () => (watcher = null)
  }
  const paint =
    draw ??
    (n => {
      if (n % every) return
      clock += cost(w.frames)
      w.frames++
      w.renderer.info.render.frame += 2
      w.kit.pipe.hits++
    })
  const animate = () => {
    paint(turn++, w)
    host.raf(animate)
  }
  if (!ahead) host.raf(animate)
  const said = [],
    ended = []
  const watch = sampler({
    host,
    garden: () => page.garden,
    tell: (state, value) => (state === 'done' ? ended.push(value) : said.push([state, value]))
  })
  function pass(ms) {
    const end = clock + ms
    while (clock < end) {
      beat = Math.max(beat + 1, Math.ceil(clock / step - 1e-6))
      clock = Math.max(clock, beat * step)
      const rests = page.hidden || page.halted,
        due = rests ? [] : queue
      if (!rests) queue = []
      for (const { fn } of due) fn(beat * step)
      const ripe = tasks.filter(t => t.at <= clock)
      tasks = tasks.filter(t => t.at > clock)
      for (const { fn } of ripe) fn()
    }
  }
  // The clock goes on and nothing else does.
  const nap = ms => (clock += ms)
  function show(on) {
    page.hidden = !on
    watcher?.()
  }
  return {
    w,
    page,
    canvas,
    watch,
    pass,
    nap,
    show,
    said,
    ended,
    waiting: () => queue.length,
    watched: () => !!watcher
  }
}
const near = (a, b, by, why) => assert.ok(Math.abs(a - b) <= by, (why ?? '') + ' ' + a + ' 应接近 ' + b)

test('分位数取真实出现过的间隔，33 和 50 毫秒不会因时钟的零点一毫秒来回跳', () => {
  assert.equal(quantile([], 0.95), 0)
  assert.equal(quantile([7], 0.95), 7)
  const row = Array.from({ length: 20 }, (_, i) => i + 1)
  assert.deepEqual([quantile(row, 0.5), quantile(row, 0.95), quantile(row, 1)], [10, 19, 20])
  const s = summarize({ gaps: [16.7, 16.6, 33.3, 33.2, 33.4, 49.9, 50.1, 50, 25], turns: 9 })
  assert.deepEqual([s.over33, s.over50, s.worst], [6, 3, 50.1])
  assert.equal(s.fps, +((9 * 1000) / 308.2).toFixed(1))
})
test('稳定的 60 次刷新量满半分钟，并量到画一张用了多久', () => {
  const p = phone()
  assert.ok(p.watch.start(30))
  assert.equal(p.watch.start(30), false, '一次只跑一轮')
  p.pass(40000)
  const [run] = p.ended,
    s = summarize(run)
  assert.equal(run.why, 'full')
  assert.deepEqual([s.fps, s.p95, s.over33, s.turns], [60, 16.7, 0, 60])
  near(s.seconds, 30, 0.1)
  assert.deepEqual(s.work, [6, 6])
  assert.deepEqual([run.pauses, run.blanks, run.late, run.physics], [0, 0, 0, 'on'])
  assert.equal(p.waiting(), 1, '结束后只剩游戏自己的回调')
  assert.equal(p.watched(), false)
  // 等待、准备，然后每十秒一次。
  assert.ok(p.said.length <= 6, '小牌子改了 ' + p.said.length + ' 次')
})
test('120 次刷新只画一半时，按真正画出的张数算', () => {
  const half = phone({ hz: 120, every: 2, cost: () => 4 })
  half.watch.start(30)
  half.pass(40000)
  const s = summarize(half.ended[0])
  assert.deepEqual([s.fps, s.p95, s.over33], [60, 16.7, 0])
  near(s.turns, 120, 0.2)
  // 倒影单独画一遍，或者计数每次都走而画面没动，都不算新的一张。
  const count = (name, draw) => {
    const p = phone({ hz: 120, draw })
    if (name.startsWith('只有')) delete p.w.kit
    p.watch.start(30)
    p.pass(40000)
    const [run] = p.ended
    assert.equal(summarize(run).fps, 60, name)
    // 以后改了名字，读不到的就说没读到，不猜。
    if (!p.w.kit) assert.deepEqual([run.physics, run.poses, run.late], ['', null, null])
  }
  count('倒影另画', (n, w) => {
    w.renderer.info.render.frame++
    if (n % 2 === 0) w.frames++
  })
  count('计数空走', (n, w) => {
    w.frames++
    if (n % 2 === 0) w.renderer.info.render.frame++
  })
  count('只有渲染计数', (n, w) => {
    delete w.frames
    if (n % 2 === 0) w.renderer.info.render.frame++
  })
  count('只有画面计数', (n, w) => {
    delete w.renderer
    if (n % 2 === 0) w.frames++
  })
})
test('三分钟在 120 和 240 次刷新下都装得下，牌子仍然每十秒才改一次', () => {
  for (const hz of [120, 240]) {
    const p = phone({ hz, cost: () => 2 })
    p.watch.start(180)
    p.pass(190000)
    const s = summarize(p.ended[0])
    near(s.seconds, 180, 0.1)
    near(s.fps, hz, 0.1)
    assert.ok(p.said.length <= 21, '小牌子改了 ' + p.said.length + ' 次')
    assert.ok(JSON.stringify(s).length < 1200, '一条记录不随时长变大')
  }
})
test('已知的停顿一个不漏，最长一次对得上', () => {
  const p = phone({ cost: n => ([400, 800, 1200].includes(n) ? 120 : n === 1500 ? 260 : 6) })
  p.watch.start(30)
  p.pass(40000)
  const s = summarize(p.ended[0])
  assert.deepEqual([s.over33, s.over50], [4, 4])
  near(s.worst, 266.7, 0.1)
  assert.equal(s.bars.filter(b => b[1] >= 49.5).length, 4)
})
test('面板、定格、拍照、找画面、显卡恢复和切到后台都不混进来', () => {
  const p = phone()
  p.page.covered = true
  p.watch.start(30)
  p.pass(5000)
  assert.ok(p.watch.waiting, '面板没关就不开始')
  p.page.covered = false
  p.pass(8000)
  const cuts = [
    on => (p.page.covered = on),
    on => (p.w.freeze = on),
    on => (p.w.photo = on),
    on => (p.w.paused = on),
    on => (p.w.recovering = on),
    on => (p.w.tape.paused = on),
    on => (p.w.tape.seeking = on ? 0 : null)
  ]
  for (const cut of cuts) {
    cut(true)
    p.w.lost += 1
    p.w.kit.pipe.misses += 40
    p.pass(3000)
    cut(false)
    p.pass(1500)
  }
  p.show(false)
  p.w.lost += 9
  p.pass(20000)
  p.show(true)
  p.pass(30000)
  const [run] = p.ended,
    s = summarize(run)
  assert.equal(run.pauses, 8)
  near(s.seconds, 30, 0.1)
  assert.deepEqual([s.worst, s.over33, run.late, run.lost, run.blanks], [16.7, 0, 0, 0, 0])
})
test('没人打招呼的长间隔不进平均，但次数、最长、总长和丢时都留下', () => {
  const p = phone({ cost: n => (n === 600 ? 9000 : n === 800 ? 4000 : n === 900 ? 2500 : 6) })
  p.watch.start(30)
  p.pass(9000)
  p.w.lost += 0.5
  p.pass(1500)
  // 九秒那次之后的一张画面，时钟丢掉了八秒多。
  p.w.lost += 8.8
  p.pass(50000)
  const [run] = p.ended,
    s = summarize(run)
  assert.deepEqual([run.why, run.blanks, run.pauses], ['full', 2, 0])
  near(run.blankMax, 9000, 34)
  near(run.blankSum, 13000, 68)
  near(run.lost + run.blankLost, 9.3, 1e-9)
  near(run.blankLost, 8.8, 1e-9)
  near(s.worst, 2500, 17)
  // 每次长间隔抵三秒，睡一觉不会让一轮立刻结束，连着卡也不会没完。
  near(s.seconds, 24, 0.1)
  assert.equal(s.fps, +((1000 * s.frames) / run.gaps.reduce((a, b) => a + b)).toFixed(1))
  const crawl = phone({ cost: () => 4000 })
  crawl.watch.start(30)
  crawl.pass(90000)
  assert.deepEqual([crawl.ended[0].why, crawl.ended[0].blanks, crawl.ended[0].gaps.length], ['full', 10, 0])
})
test('睡着的手机醒来后，说过切走的不算，没说过的算一次长间隔，这一轮接着量', () => {
  const told = phone()
  told.watch.start(30)
  told.pass(9000)
  told.show(false)
  told.nap(3600000)
  told.show(true)
  told.pass(40000)
  assert.deepEqual([told.ended[0].blanks, told.ended[0].pauses], [0, 1])
  // 消息和画面一起迟到，也算说过。
  const late = phone()
  late.watch.start(30)
  late.pass(9000)
  late.nap(3600000)
  late.show(false)
  late.show(true)
  late.pass(40000)
  assert.deepEqual([late.ended[0].blanks, late.ended[0].pauses], [0, 1])
  const silent = phone()
  silent.watch.start(30)
  silent.pass(9000)
  silent.nap(3600000)
  silent.pass(40000)
  const [run] = silent.ended
  assert.deepEqual([run.why, run.blanks], ['full', 1])
  near(run.blankMax, 3600000, 34)
  near(summarize(run).seconds, 27, 0.1)
  // 卡了五秒才打开面板或点结束，这五秒不能跟着停顿一起消失。
  for (const end of ['面板', '提前']) {
    const p = phone({
      draw: (n, w) => {
        if (n > 540) return
        w.frames++
        w.renderer.info.render.frame++
      }
    })
    p.watch.start(30)
    p.pass(14000)
    if (end === '面板') p.page.covered = true
    p.pass(200)
    const early = p.watch.finish('early')
    assert.equal(early.blanks, 1, end)
    near(early.blankMax, 5000, 250)
  }
})
test('显卡不回来、画面不再更新、连回调都没有时会自己结束，玩家自己停的随他多久', () => {
  const ends = (change, options) => {
    const p = phone(options)
    p.watch.start(30)
    p.pass(9000)
    change(p)
    p.pass(14000)
    assert.equal(p.ended.length, 0, '太早放弃')
    p.pass(3000)
    assert.equal(p.ended.length, 1, '一直没有结束')
    near(summarize(p.ended[0]).seconds, 7.5, 0.2)
    assert.equal(p.watched(), false)
    return p.ended[0]
  }
  const lost = ends(p => Object.assign(p.w, { recovering: true, paused: true }))
  assert.deepEqual([lost.why, lost.losses], ['lost', 1])
  assert.equal(ends(p => (p.w.running = false)).why, 'still')
  assert.equal(ends(p => (p.page.garden = null)).why, 'still')
  const halted = ends(p => (p.page.halted = true))
  assert.deepEqual([halted.why, halted.blanks], ['still', 1])
  near(halted.blankMax, 15500, 1100)
  let stuck = false
  const still = ends(() => (stuck = true), {
    draw: (n, w) => {
      if (stuck) return
      w.frames++
      w.renderer.info.render.frame++
    }
  })
  assert.deepEqual([still.why, still.blanks], ['still', 1])
  // 干等的那段没有画面，也不能把每秒轮到的次数抬高。
  near(summarize(still).turns, 60, 0.2)

  for (const stop of [
    p => (p.page.covered = true),
    p => (p.w.photo = true),
    p => (p.w.tape.paused = true),
    p => p.show(false)
  ]) {
    const p = phone()
    p.watch.start(30)
    p.pass(9000)
    stop(p)
    p.pass(120000)
    assert.equal(p.ended.length, 0, '玩家还没回来就结束了')
    assert.ok(p.watch.active)
  }
})
test('显卡恢复或小院重开后计数从头来，前后两段都算，不倒扣', () => {
  const p = phone()
  p.w.kit.pipe.hits = 50000
  p.w.lost = 7
  p.watch.start(30)
  p.pass(9000)
  Object.assign(p.w, { recovering: true, paused: true })
  p.pass(5000)
  Object.assign(p.w, { recovering: false, paused: false })
  p.w.renderer.info = { render: { frame: 0 } }
  p.pass(6000)
  // 正量着的时候整个小院换了一个。
  Object.assign(p.w, { frames: 3, lost: 0, kit: { s: { enabled: true }, pipe: { hits: 0, misses: 0 } } })
  p.pass(30000)
  const [run] = p.ended,
    s = summarize(run)
  assert.deepEqual([run.why, run.losses, run.pauses, run.lost], ['full', 1, 1, 0])
  // 步数和丢时各重开一次。
  assert.equal(run.restarts, 2)
  near(run.poses, 1800, 3)
  assert.deepEqual([s.fps, s.worst], [60, 16.7])
})
test('动作来晚、丢时、画布变化和软体换过都只算实测这一段', () => {
  const p = phone()
  Object.assign(p.w.kit.pipe, { hits: 900, misses: 70 })
  p.w.lost = 5
  p.watch.start(30)
  p.pass(10000)
  p.w.kit.pipe.misses += 12
  p.w.lost += 0.25
  Object.assign(p.canvas, { width: 756, height: 1638 })
  p.w.kit.s.enabled = false
  p.pass(30000)
  const [run] = p.ended
  assert.deepEqual([run.late, run.lost, run.physics], [12, 0.25, 'mixed'])
  assert.deepEqual(
    [run.canvas, run.canvasLow],
    [
      [1080, 2340],
      [756, 1638]
    ]
  )
  near(run.poses, 1812, 3)
})
test('提前结束、马上取消、读不到画面和再测一次', () => {
  const p = phone()
  p.watch.start(30)
  p.pass(500)
  assert.equal(p.watch.finish().gaps.length, 0)
  p.watch.start(180)
  p.pass(9500)
  const early = p.watch.finish('early')
  assert.equal(early.why, 'early')
  near(summarize(early).seconds, 8, 0.2)
  assert.equal(p.watch.finish(), null)
  p.pass(3000)
  assert.equal(p.waiting(), 1, '旧一轮的回调没有留下')
  p.watch.start(30)
  p.pass(40000)
  near(summarize(p.ended.at(-1)).seconds, 30, 0.1)
  const none = phone()
  none.page.garden = undefined
  for (const empty of [phone({ draw: () => {} }), none]) {
    empty.watch.start(30)
    empty.pass(3000)
    assert.ok(empty.watch.waiting)
    empty.pass(15000)
    assert.deepEqual([empty.ended[0].why, empty.ended[0].gaps.length], ['still', 0])
  }
})
test('小图每段都有数，零头并进前一段，变慢能从开头和结尾看出来', () => {
  const gaps = [...Array(1200).fill(1000 / 60), ...Array(400).fill(25), 12]
  const s = summarize({ gaps, turns: gaps.length })
  assert.ok(s.bars.length <= 30 && s.bars.every(([fps, worst]) => fps > 0 && worst > 0))
  assert.deepEqual(s.ends, [60, 40.1])
  assert.equal(stripes([]).length, 0)
  assert.equal(stripes([700, 700, 20]).length, 1)
})

const example = (over = {}) =>
  accept({
    schema: 1,
    ...summarize({ gaps: Array(1800).fill(1000 / 60), works: Array(1800).fill(7), turns: 1800 }),
    no: 3,
    late: 2,
    poses: 3600,
    lost: 0,
    physics: 'on',
    canvas: [1080, 2340],
    quality: '精细',
    dials: { quality: 100, shade: true },
    rate: 100,
    workers: 3,
    code: 'a1b2c3',
    label: '优化前',
    ...over
  })
test('小结存成文字能读回来，多余的内容和标记都不带进来', () => {
  const r = example()
  assert.deepEqual(readBack(letter(r)), r)
  assert.deepEqual(readBack(letter(r).replaceAll('\n', '\r\n')), r)
  const odd = accept({
    ...r,
    userAgent: 'x',
    place: [1, 2],
    label: '<img src=x>\u0000很长很长很长很长很长很长',
    quality: 7,
    canvas: ['1080', 2340],
    dials: { quality: 100, gpu: 9, shade: 'yes' }
  })
  assert.deepEqual(Object.keys(odd).sort(), Object.keys(r).sort())
  assert.ok(!/[<>\u0000]/.test(odd.label) && Array.from(odd.label).length <= 12)
  assert.deepEqual([odd.quality, odd.canvas, odd.dials], ['', null, { quality: 100 }])
  for (const bad of [
    null,
    1,
    {},
    { ...r, schema: 2 },
    { ...r, fps: -1 },
    { ...r, worst: 'x' },
    { ...r, frames: 0 }
  ])
    assert.equal(accept(bad), null)
  for (const bad of ['', 'abc', '{', '{"schema":1}', 'x'.repeat(70000), null])
    assert.equal(readBack(bad), null)
})
test('以前存下的小结照样读得回来，当时没量的写没读到', () => {
  // 第一版写出的最后一行。
  const old = {
    schema: 1,
    seconds: 30,
    frames: 1500,
    fps: 50,
    p50: 16.7,
    p95: 33.3,
    worst: 120.1,
    over33: 120,
    over50: 6,
    turns: 50,
    no: 2,
    late: 4,
    poses: 3590,
    lost: 0.2,
    pauses: 1,
    blanks: 1,
    work: [9, 14],
    hitches: [120, 90],
    ends: [52, 48],
    canvas: [1080, 2340],
    canvasLow: null,
    bars: [[50, 33.3]],
    code: '46ba1d',
    label: '优化前',
    physics: 'on',
    quality: '精细',
    switched: false,
    helpers: true,
    dials: { quality: 100, shade: true }
  }
  const r = readBack('小院流畅度小结\n' + JSON.stringify(old) + '\n')
  assert.deepEqual([r.blanks, r.blankMax, r.workers, r.rate, r.astray], [1, 0, null, null, null])
  assert.ok(!('hitches' in r) && !('helpers' in r))
  assert.equal(accept({ ...old, helpers: false }).workers, 0)
  const words = details(r).map(row => row.join(' '))
  for (const line of ['后台帮手 没读到', '每秒算完动作 119.7 步', '最长一次 超过 3 秒'])
    assert.ok(words.includes(line), line)
  assert.match(words.join('\n'), /超过 3 秒的间隔 1 次，长度没记下/)
  assert.equal(verdict(r).level, 'gap')
  assert.equal(verdict(accept({ ...old, blanks: 0 })).level, 'mixed')
  // 新旧两份可以放在一起比，缺的那几行不比。
  const names = compare(example(), r).rows.map(row => row.name)
  assert.ok(names.includes('每秒算完动作') && names.includes('超过 3 秒'))
})
test('合着节奏的分频和屏幕上限不当成掉帧，真晚到的才算', () => {
  // 每一项是屏幕刷新、画与不画的循环、每秒画面、结论。
  const steady = [
    [60, [1], 60, 'smooth'],
    [120, [1, 0], 60, 'smooth'],
    [90, [1, 1, 0], 60, 'smooth'],
    [120, [1, 1, 0, 1, 0], 72, 'smooth'],
    [72, [1], 72, 'smooth'],
    [45, [1], 45, 'even'],
    [90, [1, 0], 45, 'even'],
    [60, [1, 1, 1, 0], 45, 'even'],
    [60, [1, 1, 0], 40, 'even'],
    [60, [1, 0], 30, 'even'],
    [30, [1], 30, 'even']
  ]
  const draw = pattern => (n, w) => {
    if (!pattern[n % pattern.length]) return
    w.frames++
    w.renderer.info.render.frame++
  }
  const play = options => {
    const p = phone(options)
    p.watch.start(30)
    p.pass(40000)
    return example(summarize(p.ended[0]))
  }
  for (const [hz, pattern, fps, level] of steady) {
    const r = play({ hz, draw: draw(pattern) }),
      name = hz + ' 次刷新画 ' + fps
    near(r.fps, fps, 0.2, name)
    assert.deepEqual(r.astray, [0, 0], name)
    assert.equal(verdict(r).level, level, name)
    assert.doesNotMatch(verdict(r).note, /只换一样/, name)
  }
  assert.match(verdict(play({ draw: draw([1, 1, 1, 0]) })).note, /轮到 60 次.*画了 45 张.*不算掉帧/)
  assert.match(verdict(play({ hz: 30, draw: draw([1]) })).note, /也只轮到 30 次.*分不出来/)
  // 同样是每秒 45 张，但有三分之一是回调自己晚了一次。
  const busy = play({ cost: n => (n % 3 ? 6 : 20) })
  near(busy.fps, 45, 0.2)
  near(busy.astray[0], busy.over33, 1)
  assert.equal(verdict(busy).level, 'slow')
  // 分频的小院里，真的停顿仍然一次不少。
  const rare = phone({ hz: 120, every: 4, cost: n => ([200, 400, 500].includes(n) ? 120 : 4) })
  rare.watch.start(30)
  rare.pass(40000)
  assert.deepEqual(summarize(rare.ended[0]).astray, [3, 3])
  // 回调很准时，小院却隔了很久才画，也算跳出节奏。
  const skip = summarize({ gaps: [...Array(50).fill(16.7), 100], waits: Array(51).fill(16.7), turns: 56 })
  assert.deepEqual(skip.astray, [1, 1])
})
test('结论只说数到了什么和下次换什么，长间隔怎样都不会很顺', () => {
  const at = over => verdict(example(over))
  assert.deepEqual([at({}).level, at({}).note], ['smooth', ''])
  assert.equal(at({ seconds: 3 }).level, 'short')
  const gap = { blanks: 1, blankMax: 9120, blankSum: 9120, blankLost: 8.9 }
  assert.deepEqual([at(gap).level, at(gap).word], ['gap', '有过长间隔'])
  assert.match(at(gap).note, /1 次超过 3 秒没有新画面，最长 9.12 秒.*分不出/)
  assert.equal(at({ ...gap, seconds: 3 }).level, 'gap')
  assert.deepEqual([longestText(example()), longestText(example(gap))], ['16.7 毫秒', '9.12 秒'])
  assert.match(details(example(gap)).flat().join(' '), /长间隔里另丢 8.9 秒/)
  for (const stop of ['still', 'lost']) assert.equal(at({ stop }).level, 'gap')
  assert.match(at({ stop: 'lost' }).note, /没有恢复/)

  const rare = { astray: [60, 6], over33: 60, over50: 6, fps: 55 }
  assert.equal(at(rare).level, 'mixed')
  assert.match(at(rare).note, /只换一样.*软体物理/)
  assert.match(at({ ...rare, physics: 'off' }).note, /画质降一档/)
  assert.doesNotMatch(at({ ...rare, physics: 'off', quality: '轻量' }).note, /降一档/)
  assert.match(at({ ...rare, switched: true }).note, /先固定住/)
  const slow = {
    fps: 28,
    p50: 34,
    p95: 60,
    over33: 700,
    over50: 90,
    astray: [400, 90],
    turns: 28,
    frames: 840
  }
  assert.equal(at(slow).level, 'slow')
  assert.match(at({ ...slow, lost: 2.5 }).note, /丢掉了 2.5 秒/)
  assert.match(at({ seconds: 180, ends: [58, 41] }).note, /58 张，结尾 41 张.*再测一次/)

  const cards = ['on', 'off', 'mixed', ''].flatMap(physics =>
    [[2, 3], [30, 50], null].flatMap(work =>
      [{}, rare, slow, gap, { ...slow, ends: [50, 20], seconds: 90 }].map(over =>
        at({ ...over, physics, work })
      )
    )
  )
  for (const { word, note } of cards)
    assert.doesNotMatch(word + note, /计算|处理器|显卡|热|温度|占用|忙|太重|瓶颈/, note)
  // 用时多少都不改变结论，它只是估算。
  assert.deepEqual(at({ ...slow, work: [30, 50] }), at({ ...slow, work: [2, 3] }))
  assert.match(method.join(''), /不能证明.*屏幕.*估算.*处理器和显卡.*温度/)
  assert.ok(letter(example()).includes(method[1]))
})
test('线索都是数出来的，数不到就说没读到', () => {
  assert.equal(fullSpeed, HZ)
  const row = (over, name) => Object.fromEntries(setting(example(over)))[name]
  assert.equal(row({}, '每秒算完动作'), '120 步，满速 120 步')
  assert.equal(row({ rate: 50, poses: 1800 }, '每秒算完动作'), '60 步，满速 60 步')
  assert.equal(row({ rate: null }, '每秒算完动作'), '120 步')
  assert.equal(row({ poses: null }, '每秒算完动作'), '没读到')
  assert.equal(row({ poses: null }, '姿势当场补算'), '没读到')
  assert.equal(row({ late: 36 }, '姿势当场补算'), '36 次，占 1%')
  assert.deepEqual([row({ lost: null }, '丢掉的时间'), row({}, '丢掉的时间')], ['没读到', '0 秒'])
  assert.deepEqual(
    [3, 0, null].map(workers => row({ workers }, '后台帮手')),
    ['3 个就绪', '0 个，没有启动', '没读到']
  )
  assert.equal(row({}, '一帧用时估算'), '一半在 7 毫秒内，95% 在 7 毫秒内')
  assert.equal(row({ work: null }, '一帧用时估算'), '没有有效计时')
})
// The garden of a handset in small. Half of a picture's time goes by before two
// poses are sent, and their answers arrive just ahead of the next picture. The
// checks below hand over nothing but short numbers and yes or no.
class Pipe {
  index = 0
  hits = 0
  misses = 0
  constructor(worker, under) {
    this.jobs = [{ w: worker, ready: true }]
    this.under = under
  }
  push() {
    this.under.push(++this.index)
    this.hits++
  }
}
function lively(cost = () => 6) {
  const ears = new Set(),
    under = [],
    frame = () => {}
  const worker = {
    addEventListener: (type, fn) => ears.add(fn),
    removeEventListener: (type, fn) => ears.delete(fn)
  }
  const p = phone({
    draw: (n, w) => {
      for (const index of under.splice(0)) for (const ear of ears) ear({ data: { index } })
      const took = cost(w.frames)
      p.nap(took / 2)
      w.kit.pipe.push()
      w.kit.pipe.push()
      p.nap(took / 2)
      w.frames++
      w.renderer.info.render.frame++
      w.graphics.frame(16.7, took)
    }
  })
  const renew = () => (p.w.kit = { s: { enabled: true }, pipe: new Pipe(worker, under) })
  p.w.graphics = { frame }
  renew()
  const touched = () => [p.w.graphics.frame !== frame, Object.hasOwn(p.w.kit.pipe, 'push'), ears.size === 1]
  return {
    ...p,
    renew,
    hung: () => touched().every(Boolean),
    clean: () => !touched().some(Boolean)
  }
}
const clue = (s, name) => Object.fromEntries(clues(example(s)))[name]
test('每帧处理和姿势往返只算实测这一段，晚到的画面估得出小院可能还在处理', () => {
  const p = lively(n => (n === 900 ? 45 : 6))
  p.watch.start(30)
  p.pass(10000)
  // Something else holds the page up, the garden had long finished.
  p.nap(60)
  p.pass(30000)
  const s = summarize(p.ended[0])
  assert.equal(s.call[0], 6)
  assert.equal(s.call[1], 6)
  assert.equal(s.call[2], s.frames)
  near(s.trip[0], 13.7, 0.11)
  near(s.trip[2], 2 * s.frames, 4)
  assert.equal(s.trip[3], 0)
  assert.equal(s.astray[0], 2)
  assert.equal(s.owed[0], 1)
  assert.equal(s.owed[1], 2)
  assert.ok(s.tasks === null, '没有这项的浏览器不能写成零次')
  assert.ok(clue(s, '晚到的画面') === '2 次，估计其中 1 次小院可能还在处理上一帧')
  assert.ok(JSON.stringify(s).length < 1200)
})
test('晚到的画面缺了上一帧的数据时，总数、能查到的和估计的分开写', () => {
  // Three long gaps after twenty even ones, with the time of the callback before
  // each. Then how many are out of step, looked into and put down to the garden.
  const cases = [
    [[40, 6, 6], 3, 3, 1, '3 次，估计其中 1 次小院可能还在处理上一帧'],
    [[40, 6, NaN], 3, 2, 1, '共 3 次，能查到 2 次，估计其中 1 次小院可能还在处理上一帧'],
    [[NaN, 6, NaN], 3, 1, 0, '共 3 次，能查到 1 次，估计其中 0 次小院可能还在处理上一帧'],
    [[NaN, NaN, NaN], 3, 0, 0, '3 次，都查不到上一帧处理了多久'],
    [[], 0, 0, 0, '没有跳出节奏的']
  ]
  const even = Array(20).fill(16.7)
  for (const [i, [before, all, known, own, words]] of cases.entries()) {
    const gaps = [...even, ...before.map(() => 50)],
      s = summarize({ gaps, waits: gaps, calls: [...even.map(() => 6), ...before], turns: gaps.length })
    assert.equal(s.astray[0], all, '总数 ' + i)
    assert.equal(s.owed[1], known, '能查到 ' + i)
    assert.equal(s.owed[0], own, '估计 ' + i)
    assert.ok(clue(s, '晚到的画面') === words, '措辞 ' + i)
    const back = readBack(letter(example(s)))
    assert.ok(Object.fromEntries(clues(back))['晚到的画面'] === words, '读回 ' + i)
  }
  // Without the total there is nothing to hold the guess against.
  assert.ok(clue({ owed: [1, 2] }, '晚到的画面') === undefined)
  assert.ok(/粗略估计.*不代表就是原因/.test(explain(example())[0]))
})
test('停下和结束时把暂挂的都拆掉，跨过停顿的姿势不算', () => {
  const p = lively()
  p.watch.start(30)
  assert.ok(p.clean(), '还没开始就挂上了')
  p.pass(5000)
  assert.ok(p.hung())
  const cuts = [
    on => (p.page.covered = on),
    on => (p.w.paused = on),
    on => (p.w.recovering = on),
    on => p.show(!on)
  ]
  for (const [i, cut] of cuts.entries()) {
    cut(true)
    p.pass(900)
    assert.ok(p.clean(), '停下后还挂着 ' + i)
    cut(false)
    p.pass(1500)
    assert.ok(p.hung(), '接着量时没有挂上 ' + i)
  }
  const early = p.watch.finish('early')
  assert.ok(p.clean(), '提前结束后还挂着')
  assert.ok(early.trips.length > 100 && early.trips.every(v => v < 20))
  assert.equal(early.left, 0)
  // Ends by itself, once with all of its time and once without callbacks.
  p.watch.start(30)
  p.pass(40000)
  assert.ok(p.ended.at(-1).why === 'full' && p.clean())
  p.watch.start(30)
  p.pass(9000)
  p.page.halted = true
  p.pass(17000)
  assert.ok(p.ended.at(-1).why === 'still' && p.clean())
})
test('别人先包过或中途又包一层都不弄丢，换了小院接着量，下一轮照常', () => {
  const p = lively(),
    { graphics } = p.w,
    { pipe } = p.w.kit
  let heard = 0
  const wrap = (object, key) => {
    const inner = object[key]
    return (object[key] = function (...args) {
      heard++
      return inner.apply(this, args)
    })
  }
  const early = wrap(graphics, 'frame')
  p.watch.start(30)
  p.pass(9000)
  const late = wrap(pipe, 'push')
  p.pass(31000)
  assert.ok(graphics.frame === early && pipe.push === late, '别人包的那层不见了')
  const before = heard
  p.watch.start(30)
  p.pass(9000)
  assert.ok(heard > before + 1000)
  p.renew()
  p.pass(500)
  assert.ok(pipe.push === late && Object.hasOwn(p.w.kit.pipe, 'push'), '没有跟到新的小院')
  p.pass(31000)
  assert.ok(graphics.frame === early && !Object.hasOwn(p.w.kit.pipe, 'push'))
  for (const run of p.ended) {
    const s = summarize(run)
    near(s.call[0], 6, 0.1)
    near(s.trip[0], 13.7, 0.11)
    near(s.trip[2], 2 * s.frames, 8)
  }
})
test('冻结的对象、没有后台和旧入口时照样量，缺的那行写没读到', () => {
  const play = change => {
    const p = lively()
    change(p.w)
    p.watch.start(30)
    p.pass(40000)
    const s = summarize(p.ended[0])
    near(s.fps, 60, 0.1)
    return s
  }
  const frozen = play(w => Object.freeze(w.graphics))
  assert.ok(frozen.call === null && frozen.owed === null && frozen.trip[2] > 1000)
  assert.ok(clue(frozen, '小院每帧处理') === '没读到' && clue(frozen, '晚到的画面') === undefined)
  assert.equal(explain(example(frozen)).length, 3)
  for (const jobs of [[], [{}], undefined]) {
    const alone = play(w => (w.kit.pipe.jobs = jobs))
    assert.ok(alone.trip === null && alone.call[2] > 1000)
    assert.ok(clue(alone, '姿势往返后台') === '没读到')
  }
  const old = phone()
  old.watch.start(30)
  old.pass(40000)
  const s = summarize(old.ended[0])
  assert.ok(s.call === null && s.trip === null && s.tasks === null && s.owed === null)
  // A clock that only knows whole steps says zero to everything.
  assert.ok(summarize({ gaps: [17, 17, 17], calls: [0, 0, 0] }).call === null)
})
test('装满和超过 3 秒的往返另外记数，长任务只算有效时段', () => {
  let clock = 0,
    listen = null,
    news = null,
    stops = 0
  const look = probe({
    now: () => clock,
    longTasks: take => {
      news = take
      return { flush: () => take([{ startTime: 130, duration: 70 }]), stop: () => stops++ }
    }
  })
  const worker = { addEventListener: (type, fn) => (listen = fn), removeEventListener: () => {} },
    pipe = new Pipe(worker, [])
  const trip = took => {
    pipe.push()
    clock += took
    listen({ data: { index: pipe.index } })
  }
  look.start(3)
  look.attach({ graphics: {}, kit: { pipe } })
  trip(4)
  news([{ startTime: 1, duration: 900 }])
  clock = 100
  look.open(100)
  news([
    { startTime: 90, duration: 300 },
    { startTime: 110, duration: 55 }
  ])
  for (const took of [5, 3500, 6, 7, 8]) trip(took)
  listen({ data: { index: pipe.index } })
  listen({ data: { index: 9999 } })
  listen({ data: { ready: true } })
  look.detach()
  news([{ startTime: 140, duration: 400 }])
  trip(9)
  const { trips, left, tasks } = look.result()
  assert.equal(trips.length, 3)
  assert.equal(trips[2], 7)
  assert.equal(left, 2)
  assert.equal(tasks[0], 2)
  assert.equal(tasks[1], 70)
  assert.equal(stops, 1)
})
test('浏览器没有长任务这一项或不让听时不出错', () => {
  const ask = (Observer, take) =>
    browserHost({ PerformanceObserver: Observer }, { getElementById: () => null }).longTasks(take)
  let kind = '',
    stopped = 0,
    seen = 0
  class Observer {
    static supportedEntryTypes = ['longtask']
    constructor(tell) {
      this.tell = tell
    }
    observe({ type }) {
      kind = type
      this.tell({ getEntries: () => [1, 2] })
    }
    takeRecords() {
      return [3]
    }
    disconnect() {
      stopped++
    }
  }
  class Other extends Observer {
    static supportedEntryTypes = ['paint']
  }
  class Refusing extends Observer {
    observe() {
      throw Error('no')
    }
  }
  const take = list => (seen += list.length)
  for (const none of [undefined, class {}, Other, Refusing]) assert.ok(ask(none, take) === null)
  const list = ask(Observer, take)
  list.flush()
  list.stop()
  assert.ok(kind === 'longtask')
  assert.equal(seen, 3)
  assert.equal(stopped, 1)
})
test('新加的几行存得下读得回，旧小结和不对的内容当作没读到，措辞不下判断', () => {
  const full = example({
    call: [9.1, 14.5, 1790],
    trip: [12, 21, 3500, 2],
    tasks: [3, 128],
    owed: [2, 4],
    astray: [5, 1]
  })
  const back = readBack(letter(full))
  for (const key of ['call', 'trip', 'tasks', 'owed']) {
    assert.ok(String(back[key]) === String(full[key]), key)
    assert.ok(example()[key] === null, key)
    for (const bad of [[1], [1, -2], ['1', 2, 3, 4], 'x', [1, 2, 3, 4, 5]])
      assert.ok(accept({ ...full, [key]: bad })[key] === null, key)
  }
  assert.equal(clues(full).length, 4)
  assert.equal(explain(full).length, 2)
  const quiet = example({ ...full, tasks: [0, 0], owed: [0, 0], astray: [0, 0] }),
    blind = example({ ...full, owed: [0, 0] })
  for (const r of [full, quiet, blind, example()])
    for (const words of [...clues(r).flat(), ...explain(r)]) {
      assert.ok(!/[；：;:]/.test(words), words)
      assert.ok(!/P95|fps|rAF|线程|渲染|UA|undefined|NaN|null/i.test(words), words)
    }
  // It may say more or less, never better or worse, and changes no verdict.
  const row = compare(example({ call: [6, 9, 1790] }), full).rows.find(r => r.name === '小院每帧处理')
  assert.ok(row.sense === 0 && row.word === '少了')
  assert.ok(!compare(example(), full).rows.some(r => r.name === '小院每帧处理'))
  assert.ok(verdict(full).level === verdict(example()).level && verdict(full).note === '')
})
test('前后比较按每分钟算，小差别不算数，条件不同会说出来', () => {
  const before = example({ fps: 40, p95: 50, over33: 300, over50: 60, worst: 180, lost: 1, late: 180 }),
    now = example({ fps: 58, p95: 18, over33: 6, over50: 1, worst: 176, no: 4 })
  const { rows, note } = compare(now, before)
  assert.deepEqual(
    rows.map(r => [r.name, r.sense]),
    [
      ['每秒画面', 1],
      ['95% 的间隔', 1],
      ['33 毫秒以上', 1],
      ['50 毫秒以上', 1],
      ['最长一次', 0],
      ['每秒算完动作', 0],
      ['丢掉的时间', 1],
      ['姿势当场补算', 1],
      ['一帧用时估算', 0]
    ]
  )
  assert.equal(note, '')
  assert.equal(compare(before, now).rows[0].word, '差了')
  const long = example({
    seconds: 180,
    frames: 10800,
    over33: 1800,
    physics: 'off',
    quality: '轻量',
    rate: 50
  })
  const other = compare(long, before)
  assert.equal(other.rows[2].now, other.rows[2].before)
  assert.match(other.note, /软体物理、画质、动作速度、时长/)
  // 长间隔多一次就是差了，估算只说多少，不说好坏。
  const worse = compare(example({ blanks: 1, blankMax: 9000, work: [12, 20] }), example())
  const find = name => worse.rows.find(r => r.name === name)
  assert.deepEqual([find('超过 3 秒').word, find('最长一次').now], ['差了', '9 秒'])
  assert.deepEqual([find('一帧用时估算').word, find('一帧用时估算').sense], ['多了', 0])
})
test('给玩家看的话是中文短句，没有分号、冒号和内部叫法', () => {
  const words = [...method]
  const runs = [
    example(),
    example({
      no: 0,
      work: null,
      canvas: null,
      poses: null,
      lost: null,
      physics: '',
      quality: '',
      workers: 0,
      blanks: 1
    }),
    example({
      fps: 20,
      over33: 900,
      over50: 300,
      canvasLow: [540, 1170],
      switched: true,
      pauses: 2,
      losses: 1,
      restarts: 1,
      ends: [50, 20]
    }),
    example({ blanks: 2, blankMax: 9000, blankSum: 13000, blankLost: 12, stop: 'still' }),
    example({ fps: 45, turns: 60, astray: [0, 0], over33: 450 }),
    example({ fps: 30, turns: 30, astray: [0, 0], over33: 900 })
  ]
  for (const r of runs) {
    words.push(title(r), ...details(r).flat(), ...setting(r).flat(), verdict(r).word, verdict(r).note)
    for (const q of runs) {
      const { rows, note } = compare(r, q)
      words.push(note, ...rows.flatMap(row => [row.name, row.before, row.now, row.word]))
    }
  }
  const visit = node => {
    if (!node || typeof node !== 'object') return
    if (typeof node.value === 'string') words.push(node.value)
    for (const v of Object.values(node)) if (typeof v === 'object') visit(v)
  }
  const source = read('tools/qa/handheld/page.mjs')
  visit(parse(source, { ecmaVersion: 'latest', sourceType: 'module' }))
  const chinese = words.filter(s => /\p{Script=Han}/u.test(s))
  assert.ok(chinese.length > 90)
  for (const s of chinese) {
    assert.doesNotMatch(s, /[；：;:]/, s)
    assert.doesNotMatch(s, /P95|fps|rAF|线程|渲染|UA|undefined|NaN|null/i, s)
  }
})
test('加进去的脚本不联网、不取设备资料、不碰剪贴板，平时没有循环', () => {
  const build = { code: 'a1b2c3', label: '优化前' },
    code = bundle(build),
    all = snippet(build).toString()
  for (const word of [
    'fetch',
    'XMLHttpRequest',
    'WebSocket',
    'EventSource',
    'sendBeacon',
    'RTCPeer',
    'navigator',
    'userAgent',
    'clipboard',
    'location',
    'cookie',
    'indexedDB',
    'devicePixelRatio',
    'getExtension',
    'innerHTML',
    'setInterval',
    'triangles',
    'clientX',
    'import '
  ])
    assert.ok(!code.includes(word), '出现了 ' + word)
  assert.deepEqual(all.match(/https?:\/\/[^'"\s]+/g), ['http://www.w3.org/2000/svg'], '只有图形的命名空间')
  assert.doesNotMatch(all, /url\(|@import/)
  assert.equal(all.match(/<\/script>/g).length, 1)
  assert.equal(code.match(/requestAnimationFrame\(/g).length, 1)
})
const pageOf = (tail = '') =>
  Buffer.from(
    '\ufeff<!doctype html><body><main id="stage"></main><aside id="panel"><button id="close"></button>' +
      '<div id="sheet"></div></aside><script>const a = "</body>"</script>' +
      tail
  )
test('原来的页面一个字节不改，只在最后一个结尾标签前加一段', () => {
  const html = pageOf('猫</body></html>\n'),
    build = { code: 'a1b2c3', label: '' }
  const [head, added, tail] = inject(html, build)
  assert.ok(Buffer.concat([head, tail]).equals(html))
  assert.equal(tail.toString(), '</body></html>\n')
  assert.ok(added.toString().startsWith('<style data-flow-test'))
  assert.throws(() => inject(Buffer.concat([head, added, tail]), build), /已经带有/)
  assert.throws(() => inject(Buffer.from('<body id="stage"></body>'), build), Refused)
  const strict = Buffer.concat([Buffer.from('<meta http-equiv="Content-Security-Policy" content="x">'), html])
  assert.throws(() => inject(strict, build), /限制/)
})
test('手机实测接受当前输出目录里的绝对和相对路径', () => {
  const file = report('handheld', '验证-' + process.pid + '.html')
  assert.equal(place(file), file)
  assert.equal(place(relative(file)), file)
  assert.throws(() => place(report('..', 'references', '验证.html')), Refused)
})
test('命令行读任意位置的游戏页，写新文件，重名时换编号，参数不对就说清楚', async () => {
  await temporary('handheld', folder => {
    const base = path.join(folder, 'project'),
      from = path.join(folder, '公开的小院.html')
    fs.mkdirSync(base)
    fs.writeFileSync(from, pageOf('</body>'))
    const said = [],
      run = (...args) => main(args, { base, say: s => said.push(s), complain: s => said.push(String(s)) })
    const home = path.join(base, 'artifacts', 'handheld')
    assert.deepEqual([run(from, '--label', '优化前'), run(from, '--label', '优化前')], [0, 0])
    const [first, second] = fs.readdirSync(home).sort((a, b) => a.length - b.length)
    assert.match(first, /^小猫 · 流畅度实测 优化前 [0-9a-f]{6}\.html$/)
    assert.equal(second, first.replace('.html', ' 2.html'))
    assert.ok(fs.readFileSync(path.join(home, first)).equals(fs.readFileSync(path.join(home, second))))
    assert.ok(fs.readFileSync(from).equals(pageOf('</body>')), '原页面没有动')
    assert.equal(run('--help'), 0)
    for (const args of [
      [from, '--out', path.join(folder, 'x.html')],
      [from, '--out', ''],
      [from, '--out', 'artifacts/handheld/' + first],
      [from, '--label', 'a:b'],
      [from, '--label', '这个标签写得实在是太长太长了'],
      [from, from],
      [from, '--fast'],
      [path.join(folder, '没有.html')],
      [folder],
      [path.join(home, first)]
    ])
      assert.equal(run(...args), 3, args.join(' '))
    assert.match(said.at(-1), /已经带有/)
    assert.equal(fs.readdirSync(home).length, 2)
  })
})
test('保留名、别名数据流、越界路径和链接都写不出去', async () => {
  for (const name of [
    'CON',
    'nul.html',
    'Com1.a.html',
    'LPT9',
    'aux .html',
    'a:b.html',
    'a?.html',
    'a.html.',
    'a ',
    '',
    'a\nb'
  ])
    assert.throws(() => checkName(name), Refused, JSON.stringify(name))
  for (const name of ['小猫 · 流畅度实测 a1b2c3.html', 'console.html', 'com10.html']) checkName(name)
  await temporary('handheld', folder => {
    const base = path.join(folder, 'project'),
      outside = path.join(folder, 'outside')
    for (const dir of [path.join(base, 'artifacts', 'a'), outside]) fs.mkdirSync(dir, { recursive: true })
    const at = request => place(request, { base })
    assert.equal(at('artifacts/b/c.html'), path.join(base, 'artifacts', 'b', 'c.html'))
    assert.equal(at(path.join(base, 'artifacts', 'x.html')), path.join(base, 'artifacts', 'x.html'))
    for (const bad of [
      'x.html',
      'artifacts',
      'artifacts/../x.html',
      'artifacts2/x.html',
      path.join(outside, 'x.html'),
      '//server/share/x.html',
      '\\\\?\\C:\\x.html',
      'artifacts/x.txt',
      'artifacts/nul/x.html',
      'artifacts/x.html\0.txt',
      ''
    ])
      assert.throws(() => at(bad), Refused, JSON.stringify(bad))
    fs.symlinkSync(outside, path.join(base, 'artifacts', 'link'), 'junction')
    assert.throws(() => at('artifacts/link/x.html'), /链接/)
    assert.throws(() => at('artifacts/link/deep/x.html'), /链接/)
    const file = at('artifacts/b/c.html')
    create(file, [Buffer.from('一'), Buffer.from('二')], { base })
    assert.equal(fs.readFileSync(file, 'utf8'), '一二')
    assert.throws(() => at('artifacts/b/c.html'), Taken)
    assert.throws(() => create(file, ['三'], { base }), Taken)
    assert.equal(fs.readFileSync(file, 'utf8'), '一二')
    // artifacts 本身被换成链接时也不写。
    const moved = path.join(folder, 'moved')
    fs.mkdirSync(moved)
    fs.symlinkSync(outside, path.join(moved, 'artifacts'), 'junction')
    assert.throws(() => place('artifacts/x.html', { base: moved }), /项目外/)
    assert.deepEqual(fs.readdirSync(outside), [])
  })
})
