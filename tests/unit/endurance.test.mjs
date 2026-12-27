import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { temporary } from '#tools/lib/temporary.mjs'
import { page } from '#tools/lib/paths.mjs'
import { watchGarden } from '#tools/qa/endurance/probe.mjs'
import { allocations, readDump } from '#tools/qa/endurance/memory.mjs'
import {
  digest,
  distribution,
  headline,
  judge,
  marks,
  merge,
  readBowl,
  readBowls,
  schema,
  ticketLimit,
  trend
} from '#tools/qa/endurance/figures.mjs'
import { around, cores, Host, peak } from '#tools/qa/endurance/host.mjs'
import { compact, load, put, runId, scrub } from '#tools/qa/endurance/store.mjs'
import { parse, rerender, Usage } from '#tools/qa/endurance/run.mjs'
import { renderRun } from '#tools/qa/endurance/page.mjs'

// A garden with a clock of its own. The probe is handed over as text, as
// Playwright does it, so it also has to stand on its own.
function garden({ ticket = 1000, pace = 5000, wrap = null, clean = true, look = 0, reports } = {}) {
  const calls = []
  let t = 1000,
    due = 0
  const self = { ticket, serial: 0, count: 0, seen: new Uint32Array(8).fill(ticket) }
  const st = { tick: 0, x: 0, z: 0, id: '行走' }
  const q = {
    seconds: 0,
    auto: true,
    turn: 0,
    deedNo: 0,
    wins: {},
    task: { id: '散步', stage: '靠近' },
    bowl: { left: 1, cool: 0 },
    gifts: [],
    deeds: [],
    ripples: []
  }
  const w = {
    frames: 0,
    lost: 0,
    timeScale: 1,
    styleName: '绘本',
    control: { auto: true },
    env: { life: { q }, air: { preset: '晴夏', season: '夏', time: '白天' } },
    scene: { traverse: f => f({}) },
    renderer: {
      info: {
        memory: { geometries: 9, textures: 4 },
        programs: [1, 2],
        render: { calls: 5, triangles: 60 }
      },
      getContext: () => ({ drawingBufferWidth: 800, drawingBufferHeight: 600, isContextLost: () => false })
    },
    sound: {
      graph: { ctx: { currentTime: 0 } },
      info: () => ({ context: 'running', live: true, played: 0, dropped: 0, beds: [], bytes: 1048576 })
    },
    kit: {
      st,
      s: { self, enabled: true, failed: false, volume: () => ({ ratio: 1, min: 0.5, flipped: 0 }) },
      pipe: {
        queue: Array(5),
        pending: new Set([1, 2, 3, 4, 5]),
        jobs: [{ count: 2 }, { count: 1 }],
        pool: [],
        hits: 0,
        misses: 0,
        delay: 5,
        info: { workers: 2, error: '' }
      }
    }
  }
  const box = vm.createContext({
    meadow: w,
    performance: { now: () => (t += look), getEntries: () => [] },
    requestAnimationFrame: f => calls.push(f),
    addEventListener() {},
    PerformanceObserver: reports,
    document: { hidden: false, querySelectorAll: () => [1, 2, 3] }
  })
  box.window = box
  vm.runInContext('(' + watchGarden + ')(' + JSON.stringify({ limit: ticketLimit }) + ')', box)
  // One browser frame: the game first, then the probe, `gap` after the last.
  function frame(gap, { draw = true, act } = {}) {
    t += gap
    if (draw) {
      // Whole steps of 120 Hz, the remainder waits for the next frame.
      due += gap * 0.12
      const steps = Math.floor(due + 1e-9)
      due -= steps
      if (w.frames % 300 === 0) q.turn++
      st.tick += steps
      st.x += 0.01
      q.seconds += steps / 120
      if (q.bowl.cool) q.bowl.cool = Math.max(0, q.bowl.cool - steps / 120)
      w.sound.graph.ctx.currentTime += gap / 1000
      w.frames++
      self.count += 2
      self.ticket += pace
      if (wrap && self.ticket > wrap) {
        self.ticket = pace
        if (clean) self.seen.fill(0)
      }
      act?.(w, q)
    }
    for (const f of calls.splice(0)) f(t - Math.min(4, gap))
  }
  const cut = async (kind, gap = 10) => {
    const row = box.gardenWatch.cut(kind)
    frame(gap)
    return JSON.parse(JSON.stringify((await row) ?? null))
  }
  return { frame, cut, box, w, q, self }
}
const quiet = { count: 0, first: [] }
const side = (raw, more = {}) => ({
  run: '甲',
  game: 'a'.repeat(64),
  n: 1,
  afterEvidence: false,
  node: (raw.to - raw.from) / 1000,
  hosts: { mean: 30, peak: 55, own: 12, free: 9000 },
  resources: { heap: 50, buffers: 130, domNodes: 430, listeners: 114 },
  issues: { errors: quiet, remote: quiet },
  ...more
})
// `play` gets the garden and draws the frames of one window.
async function measure(play, options, count = 1) {
  const g = garden(options)
  await g.cut('window')
  const windows = []
  for (let n = 1; n <= count; n++) {
    play(g, n)
    const raw = await g.cut(n < count ? 'window' : null)
    windows.push(digest({ ...raw, wall: raw.to - raw.from }, side(raw, { n })))
  }
  return windows
}
const steady =
  (seconds, gap = 10) =>
  g => {
    for (let i = 0; i < (seconds * 1000) / gap - 1; i++) g.frame(gap)
  }
const run = (windows, more = {}) => ({
  schema,
  id: '甲',
  state: 'complete',
  reason: '',
  pid: process.pid,
  started: '2026-01-01T00:00:00Z',
  updated: '2026-01-01T00:10:00Z',
  ended: '2026-01-01T00:10:00Z',
  plan: { minutes: 1, window: 10, windows: windows.length, browser: 'chrome', width: 800, height: 600 },
  game: { name: '活动场.html', sha256: 'a'.repeat(64), after: 'a'.repeat(64), version: '0.6.0' },
  ...more
})
const evidence = (stretch, used, more = {}) => ({
  schema,
  run: '甲',
  game: 'a'.repeat(64),
  n: 0,
  at: stretch.from,
  took: 500,
  heap: { found: used + 5, used, total: used + 6, embedder: 3, buffers: 130 },
  dom: { nodes: 430, listeners: 114, documents: 1 },
  three: { geometries: 9, textures: 4, programs: 2 },
  chromium: {
    ok: true,
    page: { pid: 1, footprint: 500, parts: { webgl: 140 } },
    gpu: { pid: 2, footprint: 600, parts: { gpu: 52 } }
  },
  stretch,
  ...more
})
const level = (result, id) => result.checks.find(c => c.id === id).level

test('每个间隔只归一段，长帧全部计数，取证停顿不进正常窗口', async () => {
  const g = garden()
  assert.equal(await g.cut('window'), null)
  for (let i = 0; i < 99; i++) g.frame(10)
  g.frame(120)
  g.frame(3, { draw: false })
  g.frame(9)
  // It began in the window, so the window has to answer for it.
  const first = await g.cut('evidence', 60)
  g.frame(900)
  const halt = await g.cut('window', 10)
  for (let i = 0; i < 80; i++) g.frame(51)
  const last = await g.cut(null)

  assert.deepEqual([first.kind, halt.kind, last.kind], ['window', 'evidence', 'window'])
  assert.deepEqual([first.to, halt.to], [halt.from, last.from])
  for (const row of [first, halt, last]) {
    assert.ok(Math.abs(row.sum - (row.to - row.from)) < 1e-6)
    assert.equal(
      Object.values(row.gaps).reduce((a, b) => a + b),
      row.count
    )
  }
  assert.deepEqual(first.over, { 33: 2, 50: 2, 100: 1 })
  // A callback without a new picture is no frame, its time stays in the interval.
  assert.deepEqual([first.idle, first.gaps['12.0'], first.jumped], [1, 1, 0])
  assert.deepEqual(halt.over, { 33: 1, 50: 1, 100: 1 })
  assert.deepEqual([last.over[50], last.long.length, last.over[100]], [80, 60, 0])
  assert.equal(last.rows.at(-1)[0] * 1000, last.to)

  // Reading the clock takes 0.25 ms here. Watching is measured, not deducted.
  const slow = garden({ look: 0.25 })
  await slow.cut('window')
  for (let i = 0; i < 50; i++) slow.frame(10)
  const row = await slow.cut(null)
  assert.ok(Math.abs(row.own[0] / row.count - 0.25) < 0.01 && row.own[1] === 0.25)
  assert.ok(Math.abs(row.sum - (row.to - row.from)) < 1e-6 && row.sum > 10.25 * 51)
})

test('分布由直方图合并得出，与逐个排序一致，超出刻度的长帧保留原值', () => {
  const list = [...Array(970).fill(8.3), ...Array(20).fill(20.1), ...Array(9).fill(70), 6200.4]
  const hist = {}
  for (const v of list) hist[v.toFixed(1)] = (hist[v.toFixed(1)] ?? 0) + 1
  const sorted = list.toSorted((a, b) => a - b)
  const at = f => sorted[Math.floor(list.length * f)]
  assert.deepEqual(distribution(hist), { n: 1000, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: 6200.4 })
  assert.deepEqual(distribution(merge([hist, hist])), { ...distribution(hist), n: 2000 })
  assert.equal(distribution({}), null)
})

test('一切正常时仍写明计数器没有结论，不显示成全部通过', async () => {
  const windows = await measure(steady(10), {}, 2)
  const result = judge(run(windows), windows, [])
  assert.deepEqual(
    result.checks.filter(c => c.level !== 'ok').map(c => [c.id, c.level]),
    [
      ['counter', 'none'],
      ['memory', 'none']
    ]
  )
  assert.equal(result.counter.state, 'short')
  assert.ok(Math.abs(result.counter.left - (ticketLimit - result.counter.last) / 500000) < 200)
  assert.match(headline(run(windows), result), /跑完，没有异常，2 项没有结论/)
  assert.equal(result.totals.frames, 2000)
})

test('有界回绕、旧版越界、提前归零分得开，前后步骤和数值都在', async () => {
  const near = ticketLimit - 300 * 5000
  const [rolled] = await measure(steady(10), { ticket: near, wrap: ticketLimit - 60000 })
  let result = judge(run([rolled]), [rolled], [])
  assert.equal(result.counter.state, 'rolled')
  assert.equal(level(result, 'counter'), 'ok')
  const [turn] = result.counter.events
  assert.ok(turn.from.ticket <= ticketLimit - 60000 && turn.from.ticket > 0.99 * ticketLimit)
  assert.equal(turn.to.ticket, 5000)
  assert.ok(turn.to.tick > turn.from.tick && turn.to.tick <= turn.from.tick + 2)
  assert.deepEqual([turn.stale, turn.before.length, turn.after.length], [0, 30, 30])
  assert.deepEqual(turn.before.at(-1).slice(0, 2), [turn.from.tick, turn.from.ticket])
  assert.ok(turn.settled)

  // Restarting the count without wiping the marks leaves false matches behind.
  const [dirty] = await measure(steady(10), { ticket: near, wrap: ticketLimit - 60000, clean: false })
  result = judge(run([dirty]), [dirty], [])
  assert.deepEqual([result.counter.state, level(result, 'counter')], ['rolled', 'bad'])
  assert.match(result.checks.find(c => c.id === 'counter').note, /旧标记/)

  const [old] = await measure(steady(10), { ticket: near })
  result = judge(run([old]), [old], [])
  assert.deepEqual([result.counter.state, level(result, 'counter')], ['over', 'bad'])
  assert.equal(result.counter.events.length, 1)
  assert.ok(result.counter.events[0].from.ticket <= ticketLimit)
  assert.ok(result.counter.events[0].to.ticket > ticketLimit)

  const [early] = await measure(steady(10), { wrap: 2e6 })
  result = judge(run([early]), [early], [])
  assert.deepEqual([result.counter.state, level(result, 'counter')], ['early', 'look'])
})

test('小院停住、时钟对不上、离开自主活动都判为异常', async () => {
  const [stuck] = await measure(g => {
    steady(4)(g)
    const { st } = g.w.kit,
      tick = st.tick
    for (let i = 0; i < 400; i++) g.frame(10, { act: () => (st.tick = tick) })
  })
  assert.ok(stuck.clock.halted >= 3)
  assert.equal(level(judge(run([stuck]), [stuck], []), 'clock'), 'bad')

  const [fine] = await measure(steady(10))
  const slow = { ...fine, clock: { ...fine.clock, node: 14 } }
  assert.equal(level(judge(run([slow]), [slow], []), 'clock'), 'bad')

  const [led] = await measure(g => {
    g.w.control.auto = false
    steady(10)(g)
  })
  assert.equal(level(judge(run([led]), [led], []), 'life'), 'bad')
  assert.match(marks(led).join(), /不在自主活动 \d+ 帧/)
})

test('饭碗记录每口、余量与倒计时，倒计时走偏会被指出', async () => {
  const meal = (_, q) => {
    q.bowl.left = 0.5
    q.bowl.cool = 180
  }
  const eat = drift => g => {
    steady(2)(g)
    g.frame(10, { act: meal })
    for (let i = 0; i < 500; i++) g.frame(10, { act: (_, q) => (q.bowl.cool -= drift) })
  }
  const [good] = await measure(eat(0))
  assert.deepEqual([good.bowl.left, good.bowl.low, good.bowl.bites, good.bowl.refilled], [0.5, 0.5, 1, 0])
  assert.ok(good.bowl.cool < 176 && good.bowl.cool > 174 && good.bowl.drift < 0.01)
  assert.equal(level(judge(run([good]), [good], []), 'bowl'), 'ok')
  const [bad] = await measure(eat(0.01))
  assert.equal(level(judge(run([bad]), [bad], []), 'bowl'), 'bad')
})

// Readings as [page seconds, garden seconds, left, countdown].
const plates = rows => rows.map(([at, life, left, cool]) => ({ at, life, left, cool, task: '吃饭' }))
const bowlOf = rows => readBowl(plates(rows))
const brief = b => [b.bites, b.refilled, b.early]
// The last window of the run under load, 2026-12, which was read as one bite.
const pressed = [
  [142.094, 143.192, 1, 0],
  [143.094, 143.692, 1, 0],
  [144.097, 144.708, 0.5, 179.858],
  [145.104, 145.708, 0, 179.817],
  [146.111, 146.725, 0, 178.8],
  [147.12, 147.733, 0, 177.792]
]

test('实测反例：第二口后的倒计时读数反而更低，仍是两口，倒计时没有走偏', () => {
  const b = bowlOf(pressed)
  assert.deepEqual(brief(b), [2, 0, 0])
  assert.ok(b.drift < 0.01)
  assert.deepEqual(
    b.events.map(e => [e.at, e.what, ...e.left]),
    [
      [144.097, '吃一口', 1, 0.5],
      [145.104, '吃一口', 0.5, 0]
    ]
  )
  // The same readings cut apart anywhere, between windows or before evidence.
  const columns = ['at', 'life', 'bowl', 'cool', 'task']
  const part = rows => ({
    columns,
    rows: rows.map(r => [...r, '吃饭']),
    bowl: { left: rows.at(-1)[2], cool: rows.at(-1)[3] }
  })
  for (let i = 1; i < pressed.length; i++) {
    const read = readBowls([part(pressed.slice(0, i)), part(pressed.slice(i - 1))])
    assert.equal(read[0].bites + read[1].bites, 2, '切在 ' + i)
    assert.ok(read.every(r => r.drift < 0.01 && !r.exact))
  }
})

test('每秒读数之间吃两口、正常添饭与倒计时出错各自认得出', () => {
  // Seconds, what is left, the countdown.
  const quick = (...rows) =>
    bowlOf(rows.map(r => r.split(' ').map(Number)).map(([at, left, cool]) => [at, at, left, cool]))
  // Both bites between two readings: twice the share of a meal.
  assert.deepEqual(brief(quick('1 1 0', '2 0 179.97')), [2, 0, 0])
  assert.deepEqual(brief(quick('1 0.5 60', '2 0 179.97')), [2, 0, 0])
  assert.deepEqual(brief(quick('1 0.25 60', '2 0 179.5')), [1, 0, 0])

  const served = quick('0 0 2', '1 0 1', '2 0 0', '3 0.16 0', '5 0.5 0', '8 1 0', '9 1 0')
  assert.deepEqual([...brief(served), served.drift], [0, 1, 0, 0])
  assert.deepEqual(
    served.events.map(e => e.what),
    ['开始添饭', '添满']
  )
  const early = quick('0 0 90', '1 0 89', '2 0.2 88', '7 1 83')
  assert.deepEqual([...brief(early), early.events[0].what], [0, 1, 1, '提前添饭'])

  // Started over without a bite, wiped, standing still, bites that start it wrong.
  for (const rows of [
    ['0 0.5 90', '1 0.5 179.9'],
    ['0 0.5 90', '1 0.5 0'],
    ['0 0.5 90', '1 0.5 90'],
    ['0 1 0', '1 0.5 178'],
    ['0 1 0', '1 0.5 181']
  ])
    assert.ok(quick(...rows).drift > 0.05, rows.join('，'))
})

test('逐帧只记饭量变化的前后，同一秒两口、落在切窗处和取证段都不漏不重', async () => {
  const bite = (_, q) => Object.assign(q.bowl, { left: q.bowl.left - 0.5, cool: 180 })
  const g = garden()
  await g.cut('window')
  steady(3)(g)
  g.frame(10, { act: bite })
  for (let i = 0; i < 40; i++) g.frame(10)
  g.frame(10, { act: bite })
  steady(1)(g)
  const first = await g.cut('evidence')
  // Cut short here, then served again in six seconds and eaten right at the cut.
  g.q.bowl.cool = 0.5
  const reset = await g.cut('window')
  steady(1)(g)
  for (let i = 0; i < 600; i++)
    g.frame(10, { act: (_, q) => (q.bowl.left = Math.min(1, q.bowl.left + 1 / 600 + 1e-9)) })
  steady(1)(g)
  g.frame(10, { act: bite })
  const second = await g.cut('evidence')
  g.frame(10, { act: bite })
  steady(1)(g)
  const third = await g.cut(null)

  const [a, b, c, d] = [first, reset, second, third].map((raw, n) =>
    digest({ ...raw, wall: raw.to - raw.from }, side(raw, { n }))
  )
  assert.ok([first, second, third].every(raw => raw.food.length < 16 && !raw.spilt))
  assert.deepEqual([a.bowl.bites, a.bowl.exact, a.bowl.drift < 0.01], [2, true, true])
  assert.ok(a.bowl.events[1].at - a.bowl.events[0].at < 0.45)
  // The countdown was tampered with between two segments.
  assert.ok(readBowls([a, b])[1].drift > 100)
  const read = readBowls([c, d])
  assert.deepEqual(read.map(brief), [
    [1, 1, 0],
    [1, 0, 0]
  ])
  assert.ok(read.every(r => r.exact && r.drift < 0.01))
  // Beyond its room the probe says so, and the count is no longer called exact.
  assert.equal(readBowls([{ ...a, bowl: { ...a.bowl, spilt: 3 } }])[0].exact, false)
})

test('长帧按自己的起止对照主机读数，窗口再长也不丢前面的', () => {
  // A quarter of a second each: calm, then a stall of the whole machine.
  const rows = Array.from({ length: 240 }, (_, i) => {
    const from = i * 250,
      stalled = i === 8
    return {
      from,
      to: from + 250,
      busy: stalled ? 100 : 20,
      beats: stalled ? [[from + 240, 190]] : [50, 100, 150, 200, 250].map(t => [from + t, 12])
    }
  })
  const polls = Array.from({ length: 241 }, (_, i) => ({
    at: i * 250,
    within: 1,
    page: i * 0.125,
    gpu: i * 0.025,
    all: i * 0.2
  }))
  // The stall began in the frame. The same readings leave its neighbour alone.
  assert.deepEqual(around(rows, polls, 2010, 2240), {
    from: 2000,
    to: 2250,
    busy: 100,
    lag: 190,
    page: 125,
    gpu: 25,
    over: 250
  })
  const { busy, lag } = around(rows, polls, 3010, 3090)
  assert.deepEqual([busy, lag], [20, 12])
  assert.deepEqual(Object.values(around([], [], 0, 9)), Array(7).fill(null))
  assert.equal(cores(polls, 1000, 2000, 'page'), 0.5)
  assert.equal(cores(polls, 1000, 90000, 'page'), null)
  // A quarter of a second at 100% is no peak of a minute.
  assert.equal(peak(rows), 40)

  const host = Object.assign(Object.create(Host.prototype), {
    rows,
    polls,
    cores: 4,
    used: process.cpuUsage(),
    at: 0
  })
  const cut = host.cut(1000, 59900)
  assert.deepEqual([cut.samples.length, cut.peak, cut.lag.max, cut.page], [236, 40, 190, 0.5])
  assert.equal(host.during(2010, 2240).busy, 100)
  host.cut(59900, 60000)
  assert.ok(host.rows.length < 10)
})

test('长帧带上浏览器自己记的脚本用时，总表说明同时的负载，不下因果', async () => {
  let tell
  class Reports {
    static supportedEntryTypes = ['long-animation-frame']
    constructor(f) {
      tell = list => f({ getEntries: () => list })
    }
    observe() {}
    takeRecords() {
      return []
    }
  }
  const g = garden({ reports: Reports })
  await g.cut('window')
  steady(5)(g)
  const start = g.box.performance.now()
  g.frame(140)
  const script = (invokerType, invoker, duration) => ({ invokerType, invoker, duration })
  tell([
    {
      startTime: start + 30,
      duration: 110,
      scripts: [
        script('user-callback', 'FrameRequestCallback', 84.24),
        script('event-listener', 'Worker.onmessage', 6)
      ]
    }
  ])
  steady(5)(g)
  g.frame(70)
  const raw = await g.cut(null)
  const seen = []
  const w = digest(
    { ...raw, wall: raw.to - raw.from },
    side(raw, {
      during: r => {
        seen.push(r.gap)
        return { from: 4.9, to: 5.2, busy: 96.5, lag: 81, page: 90, gpu: 15, over: 510 }
      }
    })
  )
  assert.deepEqual(
    w.frames.long.map(r => [r.gap, r.script, r.other]),
    [
      [140, 84.2, 6],
      [70, null, null]
    ]
  )
  assert.deepEqual(seen, [140, 140, 70])
  const { note } = judge(run([w]), [w], []).checks.find(c => c.id === 'frames')
  assert.match(note, /逐帧对照 2 次.*迟到 30 毫秒以上 2 次.*96\.5%/)
  assert.doesNotMatch(note, /因为|导致|造成/)
  const html = renderRun(run([w]), [w], [])
  assert.match(html, /<td>84\.2 \/ 6\.0<\/td><td>96\.5%<\/td><td>81\.0<\/td><td>90 \/ 510<\/td>/)
})

test('1 版检查点仍可重出，推断的口数和缺少的对照都写明', async () => {
  const [now] = await measure(g => {
    steady(4)(g)
    g.frame(120)
    steady(4)(g)
  })
  const { food, ...old } = now
  const id = Object.fromEntries(old.columns.map((c, i) => [c, i]))
  Object.assign(old, {
    schema: 1,
    host: { mean: 60, peak: 100, own: 12, free: 9000 },
    // What version 1 made of it.
    bowl: { left: 0, cool: 177.792, low: 0, high: 1, bites: 1, refilled: 0, drift: 0.959 },
    rows: pressed.map(([at, life, left, cool], i) => {
      const r = [...old.rows[i]]
      Object.assign(r, { [id.at]: at, [id.life]: life, [id.bowl]: left, [id.cool]: cool })
      return r
    })
  })
  old.frames = { ...old.frames, watching: undefined }
  for (const r of [old.frames.worst, ...old.frames.long])
    for (const k of ['host', 'script', 'other']) delete r[k]
  await temporary('endurance', folder => {
    put(path.join(folder, 'run.json'), compact(run([old], { schema: 1 })))
    put(path.join(folder, 'windows', '0001.json'), compact(old))
    const { file, checks } = rerender(folder)
    const html = fs.readFileSync(file, 'utf8')
    assert.equal(level({ checks }, 'bowl'), 'ok')
    assert.match(html, /2 口.*口数是推断/)
    assert.match(html, /吃 2 口（由每秒读数推断）；2:24\.097 吃一口，余 50%；2:25\.104 吃一口，余 0%/)
    assert.match(html, /旧版数据没有逐帧对照/)
    assert.doesNotMatch(html.replace(/<script>.*<\/script>/s, ''), /undefined|NaN|null|Infinity/)
    put(path.join(folder, 'run.json'), compact(run([old], { schema: 3 })))
    assert.throws(() => rerender(folder), Usage)
  })
})

test('内存只报事实，两个半程都在升才提示加长，取不到就写不可得', () => {
  const line = values => trend(values.map((v, i) => [i * 600, v]))
  assert.deepEqual([line([50, 60, 60, 60, 60]).climbing, line([50, 60, 60, 60, 60]).late], [false, 0])
  assert.ok(line([50, 52, 54, 56, 58]).climbing)
  // Rare steps count, a saw tooth does not.
  assert.ok(line([10, 10, 12, 12, 14, 14, 16, 16]).climbing)
  assert.ok(!line([50, 58, 51, 59, 52, 60]).climbing)
  // A high reading while still warming up must not hide the climb after it.
  assert.ok(line([724, 609, 614, 618, 623, 627, 632]).climbing)
  assert.equal(line([724, 609, 614, 618, 623, 627, 632]).net, -92)
  assert.equal(line([50, 53, 56]).slope, 18)
  assert.equal(trend([[0, undefined]]), null)

  const size = n => ({ attrs: { size: { value: (n * 1048576).toString(16) } } })
  const dump = (pid, allocators, own) => ({
    pid,
    args: { dumps: { allocators, process_totals: { private_footprint_bytes: own } } }
  })
  const main = {
    v8: size(40),
    'v8/main': size(30),
    'webgl/context_0x1f/buffers': size(80),
    'webgl/context_0x2f/buffers': size(1),
    'gpu/shared_images/client_0x3/more': size(9),
    winheap: size(7)
  }
  assert.deepEqual(allocations(main), { v8: 40, 'v8/main': 30, 'webgl/context#/buffers': 81 })
  const types = [
    { id: 1, type: 'renderer' },
    { id: 2, type: 'renderer' },
    { id: 3, type: 'GPU' }
  ]
  const events = [
    dump(1, { v8: size(2) }, '100000'),
    dump(2, main, 'a00000'),
    dump(3, { gpu: size(52) }, '0')
  ]
  const { page: own, gpu } = readDump(events, types)
  assert.deepEqual([own.pid, own.footprint, gpu.parts.gpu], [2, 10, 52])
  assert.equal(readDump(events.slice(0, 2), types).gpu, null)
})

test('页面自带全部内容，跑完、中断、失败和未完各有说法，读数可核对', async () => {
  const windows = await measure(
    (g, n) => {
      steady(5)(g)
      if (n === 2) g.frame(140)
    },
    {},
    3
  )
  windows[2].issues.errors = {
    count: 1,
    first: ['<img src=x onerror="alert()"> C:\\Users\\somebody\\小猫.html']
  }
  const stretch = { ...windows[0], kind: 'evidence', from: 0, to: 0.01 }
  const memory = [
    evidence(stretch, 50.25),
    { ...evidence(stretch, 51.5), at: 9, chromium: { ok: false, reason: '内存快照超时' } }
  ]
  const html = renderRun(run(windows), windows, memory)
  assert.match(html, /<h1 class="bad">跑完，1 项异常/)
  assert.match(html, /140\.0/)
  assert.match(html, /50\.25/)
  assert.match(html, /内存快照超时/)
  assert.match(html, /不能证明没有泄漏/)
  assert.match(html, /data-go="2">2</)
  assert.equal((html.match(/<section class="sheet"/g) ?? []).length, 3)
  assert.match(html, /&lt;img src=x/)
  assert.doesNotMatch(html, /undefined|NaN|Infinity|<img|https?:|somebody|file:|[a-z]:\\/i)

  const say = more =>
    renderRun(run(windows, more), windows, []).match(/<h1.*?<\/h1>(\s*<p class="reason">.*?<\/p>)?/su)[0]
  assert.match(
    say({ state: 'interrupted', reason: '收到 SIGINT，由人停下', unwritten: 7 }),
    /中断，.*由人停下.*7 秒不足/s
  )
  assert.match(say({ state: 'failed', reason: '页面崩溃' }), /运行失败，.*页面崩溃/s)
  assert.match(say({ state: 'running' }), /尚未跑完，/)
  assert.doesNotMatch(
    renderRun(run([], { state: 'failed', reason: '打不开' }), [], []),
    /undefined|NaN|Infinity/
  )
})

test('检查点可从磁盘重出页面，强行结束认得出，混入别版会报异常', async () => {
  const windows = await measure(steady(3), {}, 3)
  await temporary('endurance', folder => {
    const row = run(windows, {
      state: 'running',
      ended: null,
      pid: 2 ** 30,
      game: { ...run([]).game, after: null }
    })
    put(path.join(folder, 'run.json'), compact(row))
    for (const w of windows) put(path.join(folder, 'windows', '000' + w.n + '.json'), compact(w))
    // A checkpoint that was being written when the power went.
    fs.writeFileSync(path.join(folder, 'windows', '0004.json.part'), '{"n":')
    const back = load(folder)
    assert.deepEqual(back.windows, JSON.parse(JSON.stringify(windows)))
    assert.deepEqual([back.run.state, back.memory.length], ['interrupted', 0])
    const { file, checks } = rerender(folder)
    assert.match(fs.readFileSync(file, 'utf8'), /<h1 class="none">中断，/)
    assert.equal(level({ checks }, 'file'), 'none')
    assert.equal(JSON.parse(fs.readFileSync(path.join(folder, 'run.json'), 'utf8')).state, 'running')

    put(path.join(folder, 'windows', '0003.json'), compact({ ...windows[2], game: 'b'.repeat(64) }))
    assert.equal(level(rerender(folder), 'file'), 'bad')

    let busy = 2
    put(path.join(folder, 'x.json'), '1', (a, b) => {
      if (busy-- > 0) throw Object.assign(Error('busy'), { code: 'EBUSY' })
      fs.renameSync(a, b)
    })
    assert.equal(fs.readFileSync(path.join(folder, 'x.json'), 'utf8'), '1')
  })
  const odd = { a: [1, 'x\n  [y', null], b: [[1, 2], []], c: ['一', '二'] }
  assert.deepEqual(JSON.parse(compact(odd)), odd)
  assert.match(compact({ rows: [[1, 2]] }), /\[1, 2\]/)
})

test('路径不外传，编号可作目录名，参数不对时直接说明', () => {
  assert.equal(scrub('在 file:///C:/Users/a/%E5%B0%8F.html:3:4 出错'), '在 〔本地页面〕 出错')
  assert.doesNotMatch(scrub('D:\\a b\\小猫.html 与 "\\\\host\\share"'), /小猫|host/)
  assert.equal(runId('发布/前 ..', new Date(2026, 0, 2, 3, 4, 5)), '20260102-030405-发布-前')
  for (const args of [
    ['--window', '5'],
    ['--minutes', 'x'],
    ['--width', '800.5'],
    ['--browser', 'firefox'],
    ['--file', 'artifacts/没有.html'],
    ['--speed', '9']
  ])
    assert.throws(() => parse(args), Usage, args.join(' '))
  assert.ok(path.isAbsolute(parse(['--report', 'artifacts']).report))
  if (fs.existsSync(page('game'))) {
    const { minutes, window, memory } = parse(['--minutes', '160', '--window', '60', '--memory'])
    assert.deepEqual([minutes, window, memory], [160, 60, true])
  }
})
