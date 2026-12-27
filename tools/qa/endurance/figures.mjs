// All arithmetic of the long run, without a browser or a disk. digest() turns
// one raw segment into a checkpoint, judge() reads the checkpoints of a run.
// The page and run.json only repeat what is decided here.
import { HZ } from '#core/time.mjs'
import { bowlPause } from '#game/life/bowl.mjs'

// Version 1 has readings of the bowl once a second only, and no readings of the
// machine that belong to a single frame. Its reports can still be drawn again.
export const schema = 2
export const readable = [1, 2]
// `seen` holds 32 bit numbers. A larger ticket never equals its own mark again.
export const ticketLimit = 0xffffffff
export const rest = '休息'
const round = (v, k = 100) => Math.round(v * k) / k
const sum = (list, get) => list.reduce((n, v) => n + get(v), 0)
const top = (list, get) => list.reduce((n, v) => Math.max(n, get(v)), 0)

// ---- frame intervals ---------------------------------------------------------
// Histograms map milliseconds with one decimal to a count, which is all that
// the clock of the page resolves. They add up across windows without loss.
export function merge(hists) {
  const out = {}
  for (const h of hists) for (const [ms, n] of Object.entries(h)) out[ms] = (out[ms] ?? 0) + n
  return out
}
// Same convention as tests/render/frames: the value at floor(n * share).
export function distribution(hist) {
  const rows = Object.entries(hist)
    .map(([ms, n]) => [+ms, n])
    .sort((a, b) => a[0] - b[0])
  const n = sum(rows, r => r[1])
  if (!n) return null
  const at = share => {
    let left = Math.floor(n * share)
    for (const [ms, count] of rows) if ((left -= count) < 0) return ms
  }
  return { n, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: rows.at(-1)[0] }
}

// ---- processor time ------------------------------------------------------------
// Out of what every window already holds: how many cores a process kept busy,
// for how long, and the steps of the garden meanwhile. 120 steps are a second of
// its life. A page that drops time pays more for them than for a real second.
export function processorCost(windows) {
  const read = windows.filter(w => w.host?.page != null && w.host.gpu != null)
  if (!read.length) return null
  const seconds = sum(read, w => w.clock.page),
    steps = sum(read, w => w.clock.ticks)
  const per = amount =>
    Object.fromEntries(
      ['page', 'gpu'].map(id => [
        id,
        amount > 0 ? Math.round((1000 * sum(read, w => w.host[id] * w.clock.page)) / amount) : null
      ])
    )
  return { seconds: round(seconds), steps, perSecond: per(seconds), per120Steps: per(steps / HZ) }
}

// ---- one segment ---------------------------------------------------------------
const change = (a, b) => (Number.isFinite(a) && Number.isFinite(b) ? b - a : null)
function gains(from, to) {
  const out = {}
  for (const [id, n] of Object.entries(to)) if (n !== (from[id] ?? 0)) out[id] = n - (from[id] ?? 0)
  return out
}

// ---- the bowl ------------------------------------------------------------------
// One reading: when, by the garden's own seconds, how full, the countdown. The
// countdown is checked against where it last started, not from reading to
// reading, so a small error in its pace adds up until it shows.
const slack = 0.05,
  crumb = 2e-4
const listed = (columns, rows) => {
  const at = Object.fromEntries(columns.map((id, i) => [id, i]))
  return rows.map(r => ({
    at: r[at.at],
    life: r[at.life],
    left: r[at.bowl],
    cool: r[at.cool],
    task: r[at.task]
  }))
}
function readings({ columns, rows, food }) {
  const list = listed(columns, rows)
  if (!food) return list
  return [...listed(['at', 'life', 'bowl', 'cool', 'task'], food), ...list].sort((a, b) => a.at - b.at)
}
export function readBowl(list, before = null) {
  let { last, start, rising, dip } = before ?? { last: null, start: null, rising: false, dip: null }
  const out = { bites: 0, refilled: 0, early: 0, drift: 0, events: [] }
  const event = (what, r) =>
    out.events.push({ what, at: r.at, task: r.task, left: [last.left, r.left], cool: [last.cool, r.cool] })
  for (const r of list) {
    if (!last) {
      last = start = r
      continue
    }
    const passed = r.life - last.life,
      due = Math.max(0, start.cool - (r.life - start.life)),
      fall = last.left - r.left
    let off = Math.abs(r.cool - due)
    if (fall > crumb) {
      // Each bite starts the countdown over, somewhere between the two readings.
      off = Math.max(0, r.cool - bowlPause, bowlPause - passed - r.cool)
      // The two dips of a meal take the same share and lie about a second apart.
      const same = dip && r.life - dip.life < 3 ? dip.share : 0
      const most = Math.max(0.25, last.left / 2, same)
      const n = passed > 0.5 && fall > most + crumb ? 2 : 1
      out.bites += n
      dip = { life: r.life, share: fall / n }
      event(n > 1 ? '吃两口' : '吃一口', r)
      start = r
    } else if (fall < -crumb) {
      if (!rising) {
        // Nobody sees to the dish before the countdown is over.
        if (due > slack) out.early++
        event(due > slack ? '提前添饭' : '开始添饭', r)
      }
      if (r.left === 1) {
        out.refilled++
        event('添满', r)
      }
    }
    rising = fall < -crumb && r.left < 1
    out.drift = Math.max(out.drift, off)
    last = r
  }
  out.drift = round(out.drift, 1000)
  return { ...out, carry: { last, start, rising, dip } }
}
// Segment by segment, each going on from the one before.
export function readBowls(parts) {
  let carry = null
  return parts.map(part => {
    const list = readings(part),
      { carry: next, ...read } = readBowl(list, carry)
    carry = next
    const levels = list.map(r => r.left)
    return {
      left: part.bowl.left,
      cool: part.bowl.cool,
      low: Math.min(...levels),
      high: Math.max(...levels),
      ...read,
      exact: !!part.food && !part.bowl.spilt
    }
  })
}
export function digest(raw, side) {
  const { begin, end, state, columns, rows } = raw
  const at = Object.fromEntries(columns.map((id, i) => [id, i]))
  const ticks = end.tick - begin.tick,
    page = (raw.to - raw.from) / 1000
  let walked = 0,
    halted = 0
  for (let i = 1; i < rows.length; i++) {
    const [a, b] = [rows[i - 1], rows[i]]
    walked += Math.hypot(b[at.x] - a[at.x], b[at.z] - a[at.z])
    if (b[at.at] - a[at.at] >= 0.9 && b[at.tick] === a[at.tick]) halted++
  }
  const most = id => top(rows, r => r[at[id]])
  // The probe notes running totals. What counts is the growth in this segment.
  const since = r => r && { ...r, lost: round(r.lost - begin.lost, 1000), misses: r.misses - begin.misses }
  const { hosts, resources, issues, node, during, ...head } = side
  // The readings of the machine around a frame, from its start to its end.
  const beside = r => r && { ...since(r), host: during?.(r) ?? null }
  const row = {
    schema,
    ...head,
    kind: raw.kind,
    from: round(raw.from / 1000, 1000),
    to: round(raw.to / 1000, 1000),
    date: new Date(raw.date).toISOString(),
    clock: {
      node: round(node, 1000),
      page: round(page, 1000),
      wall: round(raw.wall / 1000, 1000),
      ticks,
      game: round(ticks / HZ, 1000),
      life: round(end.life - begin.life, 1000),
      audio: round(end.audio - begin.audio, 1000),
      lost: round(end.lost - begin.lost, 1000),
      halted
    },
    frames: {
      count: raw.count,
      sum: round(raw.sum, 10),
      fps: page > 0 ? round(raw.count / page) : 0,
      interval: distribution(raw.gaps),
      work: distribution(raw.works),
      over: raw.over,
      watching: { mean: round(raw.own[0] / (raw.count || 1), 1000), max: round(raw.own[1], 10) },
      idle: raw.idle,
      jumped: raw.jumped,
      worst: beside(raw.worst),
      long: raw.long.map(beside)
    },
    host: hosts,
    solver: {
      late: end.misses - begin.misses,
      ready: end.hits - begin.hits,
      workers: state.worker.workers,
      delay: state.worker.delay,
      error: state.worker.error,
      failed: state.failed,
      queue: most('queue'),
      pending: most('pending'),
      jobs: most('jobs'),
      pool: most('pool'),
      volume: [Math.min(...rows.map(r => r[at.volume])), most('volume')],
      flipped: most('flipped')
    },
    counter: {
      from: begin.ticket,
      to: end.ticket,
      peak: raw.ticket,
      serial: end.serial,
      contacts: change(begin.contacts, end.contacts),
      events: raw.counter.events,
      total: raw.counter.count
    },
    life: {
      seconds: round(end.life),
      choices: end.turn - begin.turn,
      tasks: Object.fromEntries(
        Object.entries(raw.tasks)
          .sort((a, b) => b[1] - a[1])
          .map(([id, ms]) => [id, round(ms / 1000, 10)])
      ),
      finished: gains(begin.wins, end.wins),
      deeds: end.deeds - begin.deeds,
      walked: round(walked),
      spot: state.spot
    },
    bowl: { left: state.bowl.left, cool: round(state.bowl.cool), spilt: raw.spilt },
    sound: { ...state.sound, started: end.played - begin.played, skipped: end.dropped - begin.dropped },
    resources: {
      ...state.three,
      nodes: state.nodes,
      elements: state.elements,
      entries: state.entries,
      ...state.lists,
      ...resources
    },
    scene: { view: state.view, look: state.scene, draw: state.draw },
    issues: { ...issues, odd: raw.odd, context: state.context },
    histogram: { interval: raw.gaps, work: raw.works },
    food: raw.food,
    columns,
    rows
  }
  Object.assign(row.bowl, readBowls([row])[0])
  return row
}

// ---- the query ticket --------------------------------------------------------------
export const counterStates = {
  over: '旧版已超过上限',
  rolled: '有界回绕',
  early: '提前归零',
  short: '还没跑到',
  missing: '没有读到计数'
}
// Only what was seen. `short` means that this run says nothing about the limit.
export function readCounter(parts, limit = ticketLimit) {
  const seen = parts.filter(p => Number.isFinite(p.counter.peak))
  const events = seen.flatMap(p => p.counter.events.map(e => ({ ...e, n: p.n, part: p.kind })))
  if (!seen.length) return { state: 'missing', limit, peak: null, events, rate: null, left: null }
  const peak = top(seen, p => p.counter.peak)
  const calm = seen.filter(p => !p.counter.events.length && p.counter.to >= p.counter.from)
  const seconds = sum(calm, p => p.clock.page)
  const rate = seconds ? sum(calm, p => p.counter.to - p.counter.from) / seconds : null
  const rolls = events.filter(e => e.kind === 'roll')
  const last = seen.at(-1).counter.to
  const state =
    peak > limit
      ? 'over'
      : !rolls.length
        ? 'short'
        : rolls.some(e => e.from.ticket >= 0.9 * limit)
          ? 'rolled'
          : 'early'
  return { state, limit, peak, last, events, rate, left: rate > 0 ? Math.max(0, limit - last) / rate : null }
}
const flaw = e =>
  [
    e.stale > 0 && '留有 ' + e.stale + ' 个旧标记',
    e.settled?.failed && '求解停用',
    (e.settled?.body ?? e.body).flipped > 0 && '出现翻转'
  ].filter(Boolean)

// ---- memory --------------------------------------------------------------------------
export const memoryRows = [
  ['heap', 'JS 堆', 'MiB', m => m.heap.used],
  ['buffers', '数组缓冲', 'MiB', m => m.heap.buffers],
  ['webgl', 'WebGL 自报', 'MiB', m => m.chromium.page?.parts.webgl],
  ['gpu', '显卡进程自报', 'MiB', m => m.chromium.gpu?.parts.gpu],
  ['gpuProcess', '显卡进程私有内存', 'MiB', m => m.chromium.gpu?.footprint],
  ['pageProcess', '页面进程私有内存', 'MiB', m => m.chromium.page?.footprint],
  ['nodes', 'DOM 节点', '个', m => m.dom.nodes],
  ['listeners', '事件监听', '个', m => m.dom.listeners],
  ['geometries', '几何', '个', m => m.three.geometries],
  ['textures', '纹理', '个', m => m.three.textures],
  ['programs', '着色程序', '个', m => m.three.programs]
]
// Facts about the points taken, never a verdict on leaks. The first ones still
// show the garden warming up and may lie far above or below the rest, so the
// slope and `climbing` leave out the first fifth. `climbing` asks for a longer
// look: up in both halves by more than a trifle, and hardly ever down. A store
// that grows in rare steps is caught as well.
export function trend(points) {
  const list = points.filter(([, v]) => Number.isFinite(v))
  if (!list.length) return null
  const n = list.length,
    first = list[0][1],
    last = list.at(-1)[1]
  const warm = n > 4 ? list.slice(Math.ceil(n / 5)) : list,
    start = warm[0][1],
    half = warm[warm.length >> 1][1],
    trifle = Math.max(1, 0.005 * Math.abs(start)),
    falls = warm.slice(1).filter(([, v], i) => v < warm[i][1]).length
  const mx = sum(warm, p => p[0]) / warm.length,
    my = sum(warm, p => p[1]) / warm.length,
    span = sum(warm, p => (p[0] - mx) ** 2)
  return {
    n,
    first,
    last,
    low: Math.min(...list.map(p => p[1])),
    high: top(list, p => p[1]),
    net: round(last - first),
    settled: round(last - start),
    late: round(last - half),
    slope: n > 2 && span > 0 ? round((sum(warm, p => (p[0] - mx) * (p[1] - my)) / span) * 3600) : null,
    climbing: n >= 4 && falls <= 0.25 * (warm.length - 1) && half - start > trifle && last - half > trifle
  }
}

// ---- the whole run -------------------------------------------------------------------
// The timer of the sampling thread is up to 16 ms late on an idle Windows.
export const lateFrom = 30
const close = (a, b, slack, share) => Math.abs(a - b) <= slack + share * Math.max(a, b)
export const percent = v => (v == null ? '—' : round(v, 10) + '%')
export function marks(w) {
  const { frames, issues, clock, solver } = w
  return [
    frames.over[100] && '超过 100 毫秒 ' + frames.over[100] + ' 次',
    !frames.over[100] && frames.over[50] && '超过 50 毫秒 ' + frames.over[50] + ' 次',
    clock.lost > 0 && '丢时 ' + clock.lost + ' 秒',
    clock.halted && '停住 ' + clock.halted + ' 秒',
    w.counter.events.length && '计数器事件',
    issues.errors.count && '页面错误 ' + issues.errors.count,
    issues.remote.count && '远程请求 ' + issues.remote.count,
    (issues.context.gone || issues.context.lost) && 'WebGL 上下文丢失',
    ...Object.entries(issues.odd).map(([id, n]) => id + ' ' + n + ' 帧'),
    (solver.failed || solver.error || solver.flipped) && '求解异常'
  ].filter(Boolean)
}
export function judge(run, windows, memory) {
  // Evidence stretches count for everything but the figures on frames.
  const parts = [...windows, ...memory.map(m => m.stretch)].sort((a, b) => a.from - b.from)
  const checks = []
  const add = (id, title, level, value, note = '') => checks.push({ id, title, level, value, note })
  const histogram = merge(windows.map(w => w.histogram.interval))
  const over = Object.fromEntries([33, 50, 100].map(k => [k, sum(windows, w => w.frames.over[k])]))
  const totals = {
    seconds: round(sum(windows, w => w.clock.page)),
    evidence: round(sum(memory, m => m.stretch.clock.page)),
    span: parts.length ? round(parts.at(-1).to - parts[0].from) : 0,
    frames: sum(windows, w => w.frames.count),
    interval: distribution(histogram),
    work: distribution(merge(windows.map(w => w.histogram.work))),
    over,
    lost: round(
      sum(windows, w => w.clock.lost),
      1000
    ),
    game: round(sum(parts, p => p.clock.game)),
    garden: parts.at(-1)?.life.seconds ?? 0,
    cpu: processorCost(windows)
  }
  const counter = readCounter(parts)
  const result = { totals, counter, checks }
  if (!parts.length) return result

  add(
    'windows',
    '运行区间',
    run.state === 'complete' && windows.length === run.plan.windows ? 'ok' : 'none',
    windows.length + ' / ' + run.plan.windows + ' 窗',
    run.reason || (run.state === 'complete' ? '全部写入检查点' : '')
  )

  const uneven = parts.filter(
    ({ clock: c, frames: f }) =>
      !(c.ticks > 0) ||
      c.halted ||
      !close(c.node, c.page, 0.4, 0.01) ||
      !close(c.game + c.lost, c.page, 0.4, 0.01) ||
      !close(c.life, c.game, 0.05, 0) ||
      !close(f.sum / 1000, c.page, 0.02, 0)
  )
  const jumps = parts.filter(({ clock: c }) => !close(c.wall, c.page, 1, 0.01)).length
  add(
    'clock',
    '时钟在走',
    uneven.length ? 'bad' : jumps ? 'look' : 'ok',
    uneven.length ? uneven.length + ' 段对不上' : totals.game + ' 秒',
    '测试程序、页面、小院步数与日常计时逐段互相核对，帧间隔之和等于区间长度' +
      (jumps ? '。有 ' + jumps + ' 段系统时间跳变，可能校时或睡眠' : '')
  )

  const odd = merge(parts.map(p => p.issues.odd)),
    choices = sum(parts, p => p.life.choices),
    walked = round(
      sum(parts, p => p.life.walked),
      10
    )
  const strange = Object.entries(odd)
    .map(([id, n]) => id + ' ' + n + ' 帧')
    .join('、')
  add(
    'life',
    '自主活动',
    strange ? 'bad' : choices && walked ? 'ok' : 'look',
    choices + ' 次选择',
    strange ||
      '走了 ' + walked + ' 单位，' + new Set(parts.flatMap(p => Object.keys(p.life.tasks))).size + ' 种状态'
  )

  const long = windows.flatMap(w => w.frames.long),
    beside = long.filter(r => r.host?.busy != null),
    held = beside.filter(r => r.host.lag >= lateFrom),
    loads = beside.map(r => r.host.busy).sort((a, b) => a - b)
  add(
    'frames',
    '长帧',
    over[50] || totals.lost > 0 ? 'look' : 'ok',
    over[50] + ' 次超过 50 毫秒',
    '其中 ' +
      over[100] +
      ' 次超过 100 毫秒，丢时 ' +
      totals.lost +
      ' 秒' +
      (beside.length
        ? '。逐帧对照 ' +
          beside.length +
          ' 次，浏览器外的采样线程同时迟到 ' +
          lateFrom +
          ' 毫秒以上 ' +
          held.length +
          ' 次，整机忙碌 ' +
          [...new Set([loads[0], loads.at(-1)])].map(percent).join(' 到 ')
        : long.length
          ? '。旧版数据没有逐帧对照，窗口峰值不能说明长帧当时的负载'
          : '')
  )

  const flaws = counter.events.flatMap(flaw)
  add(
    'counter',
    '接触计数器',
    { over: 'bad', rolled: flaws.length ? 'bad' : 'ok', early: 'look', short: 'none', missing: 'none' }[
      counter.state
    ],
    counterStates[counter.state],
    counter.state === 'rolled' || counter.state === 'early'
      ? counter.events.length +
          ' 次归零，' +
          (flaws.length ? flaws.join('、') : '归零处没有旧标记，身体求解正常')
      : counter.state === 'over'
        ? '最大 ' + counter.peak.toLocaleString('zh-CN') + '，去重标记只有 32 位，此后去重失效'
        : counter.state === 'short' && counter.left != null
          ? '按本次速度还要约 ' + round(counter.left / 60, 1) + ' 分钟。这一项没有结论'
          : run.plan.handset
            ? '手持默认关着物理，没有接触求解，计数不会前进。这一项没有结论'
            : ''
  )

  const failed = parts.some(p => p.solver.failed || p.solver.error),
    flipped = top(parts, p => p.solver.flipped),
    queue = top(parts, p => p.solver.queue),
    pending = top(parts, p => p.solver.pending),
    delay = top(parts, p => p.solver.delay)
  add(
    'solver',
    '身体求解',
    failed || flipped ? 'bad' : 'ok',
    failed ? '已停用或线程出错' : flipped ? '翻转 ' + flipped : run.plan.handset ? '手持默认关着' : '正常',
    '每秒抽查体积 ' +
      Math.min(...parts.map(p => p.solver.volume[0])).toFixed(4) +
      ' 到 ' +
      top(parts, p => p.solver.volume[1]).toFixed(4)
  )
  add(
    'queue',
    '姿态队列',
    queue > delay || pending > delay ? 'bad' : 'ok',
    '最长 ' + queue,
    '固定延迟 ' +
      delay +
      ' 步，等待中最多 ' +
      pending +
      '，未赶上 ' +
      sum(parts, p => p.solver.late) +
      ' / ' +
      sum(parts, p => p.clock.ticks).toLocaleString('zh-CN') +
      ' 步'
  )

  const bowls = readBowls(parts)
  result.bowls = new Map(parts.map((p, i) => [p, bowls[i]]))
  const early = sum(bowls, b => b.early)
  const spoilt =
    early ||
    bowls.some(b => !(b.low >= 0 && b.high <= 1 && b.cool >= 0 && b.cool <= bowlPause) || b.drift > slack)
  const now = bowls.at(-1)
  add(
    'bowl',
    '饭碗',
    spoilt ? 'bad' : 'ok',
    '余量 ' + percent(100 * now.left),
    sum(bowls, b => b.bites) +
      ' 口，添满 ' +
      sum(bowls, b => b.refilled) +
      ' 次，' +
      (now.cool > 0 ? '倒计时还剩 ' + round(now.cool, 10) + ' 秒' : '此刻没有倒计时') +
      '，与小院时间最多差 ' +
      top(bowls, b => b.drift) +
      ' 秒' +
      (early ? '。倒计时没走完就添饭 ' + early + ' 次' : '') +
      (bowls.every(b => b.exact) ? '' : '。只有每秒读数的部分，口数是推断')
  )

  const mute = parts.filter(p => !(p.sound.live && p.sound.context === 'running')).length
  add(
    'sound',
    '声音',
    mute ? 'look' : 'ok',
    mute ? mute + ' 段没有声音' : '一直开着',
    '播放 ' +
      sum(parts, p => p.sound.started) +
      ' 次，放弃 ' +
      sum(parts, p => p.sound.skipped) +
      ' 次，样本 ' +
      round(parts.at(-1).sound.bytes / 1048576, 10) +
      ' MiB'
  )
  const errors = sum(parts, p => p.issues.errors.count) + (run.loose?.errors.count ?? 0),
    remote = sum(parts, p => p.issues.remote.count) + (run.loose?.remote.count ?? 0),
    gone = parts.some(p => p.issues.context.gone || p.issues.context.lost)
  add('errors', '页面错误', errors ? 'bad' : 'ok', errors + ' 条')
  add('remote', '远程请求', remote ? 'bad' : 'ok', remote + ' 次')
  add('context', 'WebGL 上下文', gone ? 'bad' : 'ok', gone ? '丢失过' : '没有丢失')

  const series = ['geometries', 'textures', 'programs', 'entries', 'elements'].map(id =>
    trend(parts.map(p => [p.to, p.resources[id]]))
  )
  add(
    'resources',
    '绘制资源',
    series.some(s => s.climbing) ? 'look' : 'ok',
    '几何 ' + series[0].last + '，纹理 ' + series[1].last + '，程序 ' + series[2].last,
    '首末变化 ' +
      series
        .slice(0, 3)
        .map(s => (s.net > 0 ? '+' : '') + s.net)
        .join('、') +
      '。页面元素最多 ' +
      series[4].high +
      '，浏览器计时条目最多 ' +
      series[3].high
  )

  result.memory = memoryRows
    .map(([id, title, unit, get]) => ({ id, title, unit, ...trend(memory.map(m => [m.at, get(m)])) }))
    .filter(r => r.n)
  const climbing = result.memory.filter(r => r.climbing),
    heap = result.memory.find(r => r.id === 'heap'),
    blind = memory.filter(m => !m.chromium.ok)
  add(
    'memory',
    '内存',
    !memory.length ? 'none' : climbing.length || blind.length ? 'look' : memory.length < 2 ? 'none' : 'ok',
    !memory.length ? '没有测' : (heap.net > 0 ? '+' : '') + heap.net + ' MiB',
    !memory.length
      ? '加 --memory 才取证'
      : memory.length +
          ' 组，回收后 JS 堆首末之差。' +
          (climbing.length
            ? climbing.map(r => r.title).join('、') + ' 预热后前后半程都在升，需要加长再看。'
            : '') +
          (blind.length ? blind.length + ' 组没有取到显存自报。' : '') +
          '只是本次观察，不能证明没有泄漏'
  )

  const mixed = [...parts, ...memory].filter(p => p.run !== run.id || p.game !== run.game.sha256).length
  const changed = run.game.after && run.game.after !== run.game.sha256
  add(
    'file',
    '游戏文件',
    mixed || changed ? 'bad' : run.game.after ? 'ok' : 'none',
    run.game.sha256.slice(0, 12),
    mixed
      ? mixed + ' 份检查点来自别的运行或版本'
      : changed
        ? '运行期间文件变了'
        : run.game.after
          ? '开始与结束摘要一致，检查点同出一版'
          : '没有跑到收尾，结束时没有复核'
  )
  return result
}
export const stateNames = {
  running: '尚未跑完',
  complete: '跑完',
  interrupted: '中断',
  failed: '运行失败'
}
// A run with something left to look into is not said to be without fault. Long
// frames and lost time stand there in figures, whatever else the machine did.
export function headline(run, { checks, totals }) {
  const count = level => checks.filter(c => c.level === level).length,
    bad = count('bad'),
    look = count('look'),
    none = count('none')
  const parts = [
    bad ? bad + ' 项异常' : !look && '没有异常',
    totals?.over[50] > 0 && '超过 50 毫秒的长帧 ' + totals.over[50] + ' 次',
    totals?.lost > 0 && '丢时 ' + totals.lost + ' 秒',
    look && look + ' 项需看',
    none && none + ' 项没有结论'
  ].filter(Boolean)
  return stateNames[run.state] + (checks.length ? '，' + parts.join('，') : '，没有检查点')
}
