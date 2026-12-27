// Processor time of the whole browser and what else the computer was doing.
// All of these are running totals kept by the system, so two short looks are
// enough and nothing has to be recorded while the game is running.
import os from 'node:os'
import { distribution, summarize } from '#tests/render/frames/report.mjs'

export function hostTimes(cpus = os.cpus()) {
  let total = 0,
    idle = 0
  for (const { times } of cpus) {
    for (const t of Object.values(times)) total += t
    idle += times.idle
  }
  return { total, busy: total - idle, threads: cpus.length }
}

// Seconds the main thread of the page has worked, and its heap as it is, with
// whatever waits to be collected. Null in a browser that does not tell.
async function pageTotals(cdp) {
  try {
    const { metrics } = await cdp.send('Performance.getMetrics'),
      read = name => metrics.find(m => m.name === name)?.value ?? null
    return { main: read('ThreadTime'), heap: read('JSHeapUsedSize') }
  } catch {
    return { main: null, heap: null }
  }
}
export async function look(browser, cdp) {
  const asked = performance.now(),
    [{ processInfo }, totals] = await Promise.all([
      browser.send('SystemInfo.getProcessInfo'),
      pageTotals(cdp)
    ]),
    answered = performance.now()
  return {
    at: (asked + answered) / 2,
    wait: answered - asked,
    processes: processInfo,
    host: hostTimes(),
    ...totals
  }
}

const kinds = { renderer: 'page', gpu: 'gpu', browser: 'browser' }
const kindOf = type => kinds[type.toLowerCase()] ?? 'other'
const usable = p =>
  typeof p?.type === 'string' && Number.isInteger(p.id) && p.id > 0 && p.cpuTime >= 0 && p.cpuTime < Infinity
const keyed = list => new Map(list.filter(usable).map(p => [p.type + ' ' + p.id, p]))

// Milliseconds between two looks. A process that appeared since then counts
// from its start. The same number with less time on it is a new process, too.
// One that has gone took its last moments with it, so it is only reported.
export function cpuBetween(from, to) {
  const before = keyed(from),
    after = keyed(to),
    ms = { page: 0, gpu: 0, browser: 0, other: 0 },
    gone = []
  for (const [key, { type, cpuTime }] of after) {
    const old = before.get(key)?.cpuTime ?? 0
    if (cpuTime < old) gone.push(kindOf(type))
    ms[kindOf(type)] += 1000 * (cpuTime < old ? cpuTime : cpuTime - old)
  }
  for (const [key, { type }] of before) if (!after.has(key)) gone.push(kindOf(type))
  const skipped = [...from, ...to].filter(p => !usable(p)).length
  return { ...ms, total: ms.page + ms.gpu + ms.browser + ms.other, gone, skipped }
}

// The main thread is a part of the process of the page and not another cost on
// top of it. The rest of the process is the pose thread, garbage collection
// and the browser's own drawing threads.
export function threadsOf(page, from, to) {
  if (from == null || to == null) return { main: null, threads: null }
  // Opening a file may move the page to a new process, which starts at zero.
  const main = Math.min(page, 1000 * (to < from ? to : to - from))
  return { main, threads: page - main }
}

// Above this share of all threads, other programs are likely to have held
// the game up. It marks the sample and does not reject it.
export const crowded = 0.25
const round = (v, digits = 2) => (Number.isFinite(v) ? +v.toFixed(digits) : null)

export function costOf({ from, to }) {
  const seconds = (to.at - from.at) / 1000,
    steps = from.tick == null || to.tick == null ? null : to.tick - from.tick,
    ms = cpuBetween(from.processes, to.processes),
    split = threadsOf(ms.page, from.main, to.main),
    total = to.host.total - from.host.total,
    busy = to.host.busy - from.host.busy,
    // The two totals come from different clocks and may cross on a quiet host.
    others = total > 0 ? Math.max(0, busy - ms.total) / total : null
  const per = amount => {
    const { page, gpu, browser, other, total } = ms
    return Object.fromEntries(
      Object.entries({ page, ...split, gpu, browser, other, total }).map(([k, v]) => [
        k,
        v === null ? null : round(v / amount)
      ])
    )
  }
  return {
    seconds: round(seconds, 3),
    steps,
    milliseconds: per(1),
    perSecond: per(seconds),
    per120Steps: steps > 0 ? per(steps / 120) : null,
    gone: ms.gone,
    skipped: ms.skipped,
    host: {
      busy: total > 0 ? round((100 * busy) / total, 1) : null,
      others: others === null ? null : round(100 * others, 1),
      crowded: others === null ? null : others > crowded
    }
  }
}

// Callbacks start on the beat of the display. Slow ones skip beats, so the
// short end of the distances between them is the beat itself. The distances
// between pictures are of no use here: a handset leaves out every other beat.
export function refreshRate(gaps) {
  const sorted = gaps.filter(v => v > 1).sort((a, b) => a - b)
  return sorted.length ? Math.round(1000 / sorted[Math.floor(sorted.length * 0.1)]) : null
}

// Pictures the game itself counted, by the clock of the page. The number of
// callbacks says nothing: a handset returns from every other one empty-handed.
const drawnBetween = (from, to) => {
  if (from.frames == null || to.frames == null) return { drawn: null, drawnPerSecond: null }
  const drawn = to.frames - from.frames
  return { drawn, drawnPerSecond: round((1000 * drawn) / (to.now - from.now), 1) }
}

// One row per measured scene. The frames before the first mark are the very
// first ones on screen and belong to the opening.
export function sceneCosts(scenes, { rows, origin, initial }) {
  const first = scenes.find(s => s.from.tick != null)?.name,
    named = rows.map(r => (r.phase === '首屏' ? { ...r, phase: first } : r)),
    frames = new Map(summarize(named, [], origin, initial).map(r => [r.phase, r]))
  return scenes.map(scene => {
    const { name, from, to } = scene,
      cost = { ...costOf(scene), ...drawnBetween(from, to), body: to.body ?? null, heap: to.heap ?? null },
      row = frames.get(name)
    if (!row) return { name, ...cost, frames: 0 }
    const list = named.filter(r => r.phase === name),
      poses = row.hits + row.misses
    return {
      ...cost,
      ...row,
      name,
      late: poses ? round((100 * row.misses) / poses, 2) : null,
      host: cost.host,
      worst: list.find(r => r.frame === row.peak),
      actions: [...new Set(list.map(r => r.action))],
      weather: [...new Set(list.map(r => r.weather))]
    }
  })
}

// A scene that never happened must not look like a cheap one. This only asks
// whether there is a sample at all. How fast a computer has to be is not said.
const fewest = 3
export function sceneProblems(scenes, wanted) {
  const list = wanted.filter(name => !scenes.some(s => s.name === name)).map(name => name + '：没有测到')
  for (const { name, frames, steps, hits, misses, perSecond, gone, late, main } of scenes) {
    const say = text => list.push(name + '：' + text)
    if (!(perSecond.page > 0)) say('没有读到网页进程的 CPU 时间')
    if (gone.includes('gpu')) say('GPU 进程中途退出')
    if (steps === null) continue
    if (!(frames >= fewest) || !main) say('只画了 ' + frames + ' 帧，采样无效')
    if (!(steps > 0)) say('游戏时钟没有前进')
    else if (!(hits + misses > 0) || late === null) say('没有姿势记录')
  }
  return list
}

// `body` is what the solver of the body said of itself at both ends of a
// scene. Switched off means no share in the picture and nothing left over.
export function bodyProblems(watched, physics) {
  const list = []
  for (const { name, from, to } of watched)
    for (const body of [from.body, to.body]) {
      if (!body) continue
      if (body.failed) list.push(name + '：软体求解失败')
      if (body.enabled !== physics) list.push(name + '：物理中途' + (body.enabled ? '打开' : '关闭') + '了')
      else if (!physics && (body.mix > 0 || body.bent > 1e-6)) list.push(name + '：物理关着，身体仍带着形变')
    }
  return [...new Set(list)]
}

const middle = list => list.reduce((a, b) => a + b, 0) / list.length
const spread = list => ({ mean: round(middle(list), 1), min: Math.min(...list), max: Math.max(...list) })
// Averages over all recorded frames. A pass that only runs every second
// frame counts half, and `every` says how often it was there. `times` are the
// milliseconds on the graphics chip, taken from other frames of the same view.
// Those are given for the frames that had the pass, and null without a timer.
export function tally(frames, times = null) {
  const sums = ['commands', 'draws', 'triangles', 'instances', 'uploads', 'uploadBytes', 'clears', 'blits']
  const labels = [...new Set(frames.flatMap(f => f.passes.map(p => p.label)))]
  const sumOf = row => Object.values(row).reduce((a, b) => a + b, 0)
  return {
    frames: frames.length,
    ...Object.fromEntries(sums.map(key => [key, spread(frames.map(f => f[key]))])),
    shaders: frames.reduce((n, f) => n + f.shaders, 0),
    gpu: times && { mean: round(middle(times.map(sumOf))), ...distribution(times.map(sumOf)) },
    passes: labels.map(label => {
      const found = frames.map(f => f.passes.find(p => p.label === label))
      return {
        label,
        size: found.find(Boolean).size,
        every: found.filter(Boolean).length + '/' + frames.length,
        draws: round(middle(found.map(p => p?.draws ?? 0)), 1),
        triangles: Math.round(middle(found.map(p => p?.triangles ?? 0))),
        gpu: times && (distribution(times.map(t => t[label]))?.p50 ?? null)
      }
    }),
    items: frames.at(-1).items
  }
}

// Frames the game drew by itself. On a handset the shadows and the pond take
// turns, except after a jump of the kitten as far as this, in world units.
const leap = 3
export function ownFrames(name, { rows, from, to, turns, physics }) {
  if (!rows.length) throw Error(name + '：游戏自己一帧也没有画')
  const has = (row, label) => row.passes.some(p => p.label === label),
    count = test => rows.filter(test).length,
    shade = r => has(r, '阴影'),
    pond = r => has(r, '倒影')
  return {
    name,
    counted: to.frames - from.frames,
    steps: to.tick - from.tick,
    solves: to.solves - from.solves,
    physics,
    turns,
    forced: count(r => r.force),
    both: count(r => shade(r) && pond(r)),
    doubled: count(r => shade(r) && pond(r) && !r.force && !(r.moved >= leap)),
    shadeOnly: count(r => shade(r) && !pond(r)),
    pondOnly: count(r => pond(r) && !shade(r)),
    ...tally(rows)
  }
}
export function ownProblems(own, water = false) {
  const { name, frames, counted, steps, solves, physics, turns, forced, doubled, shadeOnly, pondOnly } = own,
    list = [],
    say = text => list.push(name + '：' + text)
  if (forced) say('游戏自己画的 ' + frames + ' 帧里有 ' + forced + ' 帧是强制重画')
  if (Math.abs(frames - forced - counted) > 1)
    say('实际画了 ' + frames + ' 帧，游戏只记了 ' + counted + ' 帧')
  if (turns && doubled) say(doubled + ' 个普通帧同时画了阴影和倒影')
  if (turns && water && !(shadeOnly && pondOnly)) say('阴影和倒影没有轮流画')
  if (!physics && solves) say('物理关着，软体仍求解了 ' + solves + ' 次')
  if (physics && steps > 0 && !solves) say('物理开着，软体却没有求解')
  return list
}
