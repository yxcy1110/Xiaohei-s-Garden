// The run as one offline file. Every figure comes from the checkpoints, every
// window has its own sheet in the markup, and the script only turns the sheets.
import { read } from '#tools/lib/paths.mjs'
import {
  counterStates,
  headline,
  judge,
  marks,
  memoryRows,
  percent,
  processorCost,
  stateNames
} from './figures.mjs'
import { scrub } from './store.mjs'

const esc = v =>
  scrub(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const num = (v, digits = 0) =>
  v == null ? '—' : v.toLocaleString('zh-CN', { maximumFractionDigits: digits, minimumFractionDigits: 0 })
const ms = v => (v == null ? '—' : v.toFixed(1))
const signed = v => (v > 0 ? '+' : '') + num(v, 2)
const span = s => {
  s = Math.round(s)
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60)
  return (h ? h + ' 时 ' : '') + (h || m ? m + ' 分 ' : '') + (s % 60) + ' 秒'
}
const clock = s => {
  const m = Math.floor(s / 60)
  return (
    (m >= 60 ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') : m) +
    ':' +
    String(Math.floor(s % 60)).padStart(2, '0')
  )
}
const when = iso =>
  iso
    ? new Date(iso).toLocaleString('zh-CN', { hour12: false, dateStyle: 'medium', timeStyle: 'short' })
    : '—'
const memoryValue = (id, m) => memoryRows.find(r => r[0] === id)[3](m)
const levels = { ok: '正常', bad: '异常', look: '需看', none: '无结论' }
const badge = level => '<span class="badge ' + level + '">' + levels[level] + '</span>'

// ---- plots ---------------------------------------------------------------------------
// The drawing stretches with the page, so all lettering lives outside of it.
function plot({
  title,
  note = '',
  from,
  to,
  low,
  high,
  log = false,
  lines,
  grid,
  bands = [],
  dots = [],
  small
}) {
  const f = log ? Math.log : v => v
  const x = s => (1000 * (s - from)) / (to - from || 1),
    y = v => 100 - (100 * (f(Math.min(high, Math.max(low, v))) - f(low))) / (f(high) - f(low) || 1)
  const at = (s, v) => x(s).toFixed(1) + ' ' + y(v).toFixed(2)
  const shapes = [
    ...bands.map(
      ([a, b]) =>
        `<rect class="band" x="${x(a).toFixed(1)}" y="0" width="${Math.max(1.5, x(b) - x(a)).toFixed(1)}" height="100"/>`
    ),
    ...grid.map(([v, , kind = '']) => `<path class="rule ${kind}" d="M0 ${y(v).toFixed(2)}H1000"/>`),
    ...lines.map(({ points, kind }) => {
      const list = points.filter(p => p[1] != null)
      return list.length > 1
        ? `<path class="line ${kind}" d="M${list.map(p => at(...p)).join('L')}"/>`
        : list.map(p => `<path class="dot ${kind}" d="M${at(...p)}h0"/>`).join('')
    }),
    ...dots.map(([s, v, kind]) => `<path class="dot ${kind}" d="M${at(s, v)}h0"/>`)
  ]
  const names = lines.filter(l => l.name).map(l => `<span class="key ${l.kind}">${l.name}</span>`)
  return `<figure class="plot${small ? ' small' : ''}"><figcaption><b>${title}</b>${names.join('')}${note ? `<small>${note}</small>` : ''}</figcaption>
<div class="field"><div class="ys">${grid.map(([v, text]) => `<span style="top:${y(v).toFixed(1)}%">${text}</span>`).join('')}</div>
<div class="view" data-from="${from}" data-to="${to}"><svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">${shapes.join('')}</svg><i class="pick"></i></div></div>
<div class="xs"><span>${clock(from)}</span><span>${clock((from + to) / 2)}</span><span>${clock(to)}</span></div></figure>`
}

const pairs = rows =>
  '<dl class="pairs">' + rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('') + '</dl>'

// ---- a simulated phone -----------------------------------------------------------------
// Says first what this is not. All figures below it come from this computer.
function handsetNote({ plan, page }) {
  if (!plan.handset) return ''
  const p = page?.phone
  const found = p && [
    '手持模式' + (p.handset ? '由网页按设备自动开启' : '没有开启'),
    '物理' + (p.physics ? '开着' : '关着'),
    '姿势线程 ' + p.worker.workers + ' 条就绪',
    '网页看到 ' + p.threads + ' 线程、' + p.touches + ' 个触点',
    '像素比 ' + page.ratio,
    '画布 ' + page.buffer.join(' × '),
    p.software ? '软件绘制，画面的开销也落在处理器上' : '没有发现软件绘制'
  ]
  return `<p class="reason"><b>桌面浏览器模拟触屏，不是真机。</b>屏幕、触摸、浏览器名字和线程数是模拟的，处理器和显卡都是这台电脑的。帧间隔和进程 CPU 只能与同一台电脑上的另一份报告相比，不能当作手机的帧率、CPU 或 GPU。</p>
${found ? `<p class="facts">开始时读到：${found.join('，')}</p>` : ''}`
}

// ---- processor time --------------------------------------------------------------------
const costText = ({ perSecond, per120Steps }, id) =>
  '每秒 ' + num(perSecond[id]) + ' 毫秒，每 120 步 ' + num(per120Steps[id]) + ' 毫秒'
function processorPart(windows, cost, from, to) {
  if (!cost) return ''
  const rows = windows.map(w => [(w.from + w.to) / 2, processorCost([w])?.perSecond]),
    line = id => rows.map(([at, v]) => [at, v?.[id]]),
    top = Math.max(1, ...rows.flatMap(([, v]) => (v ? [v.page, v.gpu] : []))),
    high = 200 * Math.ceil((1.05 * top) / 200)
  return `<section><h2>处理器用时</h2>${pairs([
    ['页面进程', costText(cost, 'page')],
    ['显卡进程', costText(cost, 'gpu')]
  ])}
${plot({
  title: '每窗每秒',
  note: '毫秒',
  from,
  to,
  low: 0,
  high,
  grid: [0, high / 2, high].map(v => [v, num(v)]),
  lines: [
    { name: '页面进程', kind: 'green', points: line('page') },
    { name: '显卡进程', kind: 'orange', points: line('gpu') }
  ],
  small: true
})}
<p class="hint">两项都是占用这台电脑处理器的时间，显卡进程这一项也不是显卡工作的时间。1,000 毫秒等于一个逻辑处理器忙满一秒，几条线程合计可以超过。</p></section>`
}

// ---- one window -------------------------------------------------------------------------
const exact = s => {
  const t = Math.round(Math.abs(s) * 1000)
  return (s < 0 ? '−' : '') + clock(Math.floor(t / 1000)) + '.' + String(t % 1000).padStart(3, '0')
}
const range = (from, to) => (from == null ? '—' : exact(from) + ' 到 ' + exact(to))
// Long frames beside what the machine did at that very time. The slowest one
// also gets the readings of the second before and after it.
function longFrames({ frames: f, host }) {
  if (!f.long.length) return ''
  const cells = r => [
    exact(r.at),
    ms(r.gap),
    ms(r.work),
    r.script == null ? '—' : ms(r.script) + ' / ' + ms(r.other),
    percent(r.host?.busy),
    ms(r.host?.lag),
    r.host?.page == null ? '—' : r.host.page + ' / ' + r.host.over,
    r.host?.gpu == null ? '—' : r.host.gpu + ' / ' + r.host.over,
    range(r.host?.from, r.host?.to),
    esc(r.task + (r.stage ? ' · ' + r.stage : '') + ' · ' + r.act)
  ]
  const row = (list, kind = '') => '<tr' + kind + '>' + list.map(v => '<td>' + v + '</td>').join('') + '</tr>'
  const head = list => '<tr>' + list.map(v => '<th>' + v + '</th>').join('') + '</tr>'
  const { worst } = f,
    start = worst.at - worst.gap / 1000,
    near = (host.samples ?? []).filter(([from, to]) => to > start - 1 && from < worst.at + 1)
  return `<h4>长帧 <small>毫秒，时刻是画完的一刻${f.over[50] > f.long.length ? '。共 ' + f.over[50] + ' 次，明细只留前 ' + f.long.length + ' 次' : ''}</small></h4>
<div class="scroll"><table>${head(['时刻', '间隔', '主线程', '动画回调 / 其他脚本', '整机忙碌', '采样线程迟到', '页面进程 CPU', '显卡进程 CPU', '整机取样区间', '在做'])}${f.long.map(r => row(cells(r), r.at === worst.at ? ' class="here"' : '')).join('')}</table></div>
${near.length ? `<details><summary>最慢一帧前后各 1 秒的主机读数</summary><div class="scroll"><table>${head(['区间', '整机忙碌', '采样线程迟到', '页面进程', '显卡进程'])}${near.map(([from, to, busy, lag, page, gpu]) => row([range(from, to), percent(busy), ms(lag) + ' 毫秒', num(page, 2) + ' 核', num(gpu, 2) + ' 核'], to > start && from < worst.at ? ' class="here"' : '')).join('')}</table></div></details>` : host.samples ? '' : '<p class="hint">旧版数据，没有逐帧的主机读数。</p>'}`
}
function sheet(w, bowl) {
  const { frames: f, clock: c, host, solver, counter, life, sound, resources: r, issues } = w
  const flags = marks(w)
  const texts = [...issues.errors.first, ...issues.remote.first]
  const { n, kind } = w,
    cost = processorCost([w])
  return `<section class="sheet" id="w${n}" data-from="${w.from}" data-to="${w.to}" ${n > 1 ? 'hidden' : ''}>
<h3>第 ${n} 窗 <small>${clock(w.from)} 到 ${clock(w.to)}${w.afterEvidence ? ' · 紧接取证' : ''}${kind === 'window' ? '' : ' · 取证'}</small></h3>
${flags.length ? `<p class="flags">${flags.map(t => `<span>${esc(t)}</span>`).join('')}</p>` : ''}
${pairs([
  ['实际帧数', num(f.count) + '，每秒 ' + num(f.fps, 1)],
  [
    '间隔 中位 / P95 / P99 / 最长',
    [f.interval?.p50, f.interval?.p95, f.interval?.p99, f.interval?.max].map(ms).join(' / ') + ' 毫秒'
  ],
  [
    '主线程 中位 / P95 / P99 / 最长',
    [f.work?.p50, f.work?.p95, f.work?.p99, f.work?.max].map(ms).join(' / ') + ' 毫秒'
  ],
  ['超过 33.4 / 50 / 100 毫秒', f.over[33] + ' / ' + f.over[50] + ' / ' + f.over[100] + ' 次'],
  ['丢时', c.lost + ' 秒'],
  ...(f.watching ? [['采样自身用时 平均 / 最长', f.watching.mean + ' / ' + f.watching.max + ' 毫秒']] : []),
  [
    '整机忙碌 平均 / 峰值',
    percent(host.mean) + ' / ' + percent(host.peak) + '，其中本浏览器 ' + percent(host.own)
  ],
  ...(host.lag
    ? [
        ['页面 / 显卡进程平均占用', num(host.page, 2) + ' / ' + num(host.gpu, 2) + ' 核'],
        [
          '采样线程迟到 中位 / 最长',
          host.lag.p50 + ' / ' + host.lag.max + ' 毫秒，对时误差 ' + ms(host.tied.within + host.tied.slip)
        ]
      ]
    : []),
  ...(cost
    ? [
        ['页面进程 CPU', costText(cost, 'page')],
        ['显卡进程 CPU', costText(cost, 'gpu')]
      ]
    : []),
  ...(w.scene?.view ? [['画布', w.scene.view.join(' × ')]] : []),
  ['页面 / 小院 / 声音时钟', c.page + ' / ' + c.game + ' / ' + c.audio + ' 秒'],
  ['求解步数', num(c.ticks) + '，姿态未赶上 ' + solver.late],
  ['姿态队列 / 等待 / 作业 / 缓冲', [solver.queue, solver.pending, solver.jobs, solver.pool].join(' / ')],
  ['接触计数', num(counter.from) + ' → ' + num(counter.to)],
  [
    '活动',
    esc(
      Object.entries(life.tasks)
        .map(([id, s]) => id + ' ' + s + ' 秒')
        .join('、')
    )
  ],
  [
    '完成',
    esc(
      Object.entries(life.finished)
        .map(([id, k]) => id + ' ' + k)
        .join('、') || '无'
    ) +
      '，走了 ' +
      num(life.walked, 1) +
      ' 单位'
  ],
  [
    '饭碗',
    '余量 ' +
      percent(100 * bowl.left) +
      '，倒计时 ' +
      num(bowl.cool, 1) +
      ' 秒，吃 ' +
      bowl.bites +
      ' 口' +
      (bowl.exact ? '' : '（由每秒读数推断）') +
      bowl.events.map(e => '；' + exact(e.at) + ' ' + e.what + '，余 ' + percent(100 * e.left[1])).join('')
  ],
  [
    '声音',
    esc(sound.context) +
      '，播放 ' +
      sound.started +
      '，放弃 ' +
      sound.skipped +
      '，环境声 ' +
      sound.beds.length
  ],
  ['几何 / 纹理 / 程序', r.geometries + ' / ' + r.textures + ' / ' + r.programs],
  ['JS 堆（未回收） / 数组缓冲', num(r.heap, 1) + ' / ' + num(r.buffers, 1) + ' MiB'],
  ['DOM 节点 / 监听', num(r.domNodes) + ' / ' + num(r.listeners)]
])}
${longFrames(w)}${texts.length ? '<ul class="texts">' + texts.map(t => `<li>${esc(t)}</li>`).join('') + '</ul>' : ''}</section>`
}

function counterPart({ counter }, parts, from, to) {
  const { limit, events } = counter
  const points = []
  for (const p of parts) {
    points.push([p.from, p.counter.from])
    for (const e of p.counter.events)
      if (e.kind === 'roll') points.push([e.at / 1000, e.from.ticket], [e.at / 1000, e.to.ticket])
    points.push([p.to, p.counter.to])
  }
  const high = Math.max(limit * 1.06, (counter.peak ?? 0) * 1.03)
  const drawn = plot({
    title: '接触去重计数',
    note: counterStates[counter.state] + '，本次最大 ' + num(counter.peak),
    from,
    to,
    low: 0,
    high,
    lines: [{ points, kind: 'green' }],
    grid: [
      [0, '0'],
      [limit / 2, '21 亿'],
      [limit, '上限', 'limit']
    ],
    dots: events.map(e => [e.at / 1000, e.from.ticket, 'orange'])
  })
  const turns = events.map(e => {
    const rows = [...e.before, ...e.after],
      half = (list, i) => ms(Math.max(...list.map(r => r[i])))
    const body = e.settled?.body ?? e.body
    return `<details class="event"><summary>${e.kind === 'roll' ? '归零' : '越过上限'}：${clock(e.at / 1000)}，第 ${num(e.from.tick)} 步 ${num(e.from.ticket)} → 第 ${num(e.to.tick)} 步 ${num(e.to.ticket)}</summary>
${pairs([
  [
    '归零后残留的旧标记',
    e.stale == null
      ? '读不到'
      : num(e.stale) +
        (e.settled?.stale == null ? '' : '，' + e.after.length + ' 帧后 ' + num(e.settled.stale))
  ],
  ['前 / 后最长间隔', half(e.before, 2) + ' / ' + half(e.after, 2) + ' 毫秒'],
  ['前 / 后主线程最长', half(e.before, 3) + ' / ' + half(e.after, 3) + ' 毫秒'],
  ['身体体积 / 翻转', percent(100 * body.ratio) + ' / ' + body.flipped]
])}
<div class="scroll"><table><tr><th>步</th><th>计数</th><th>间隔</th><th>主线程</th><th>接触累计</th></tr>${rows
      .map(
        (r, i) =>
          `<tr${i === e.before.length ? ' class="here"' : ''}><td>${num(r[0])}</td><td>${num(r[1])}</td><td>${ms(r[2])}</td><td>${ms(r[3])}</td><td>${num(r[4])}</td></tr>`
      )
      .join('')}</table></div></details>`
  })
  return drawn + turns.join('')
}

function memoryPart(result, memory, from, to) {
  if (!memory.length) return '<p class="hint">本次没有取内存证据。运行时加 <code>--memory</code>。</p>'
  const cells = result.memory.map(row => {
    const points = memory.map(m => [m.at, memoryValue(row.id, m)])
    const pad = Math.max((row.high - row.low) * 0.25, Math.abs(row.high) * 0.02, 0.5)
    const low = Math.max(0, row.low - pad),
      high = row.high + pad
    return plot({
      title: row.title,
      note: `${num(row.first, 1)} → ${num(row.last, 1)} ${row.unit}（${signed(row.net)}）${row.climbing ? ' · 一直在升' : ''}`,
      from,
      to,
      low,
      high,
      lines: [{ points, kind: row.climbing ? 'orange' : 'green' }],
      grid: [
        [low, num(low)],
        [high, num(high)]
      ],
      dots: points.filter(p => p[1] != null).map(p => [...p, row.climbing ? 'orange' : 'green']),
      small: true
    })
  })
  const blind = memory.find(m => !m.chromium.ok)
  return `<div class="grid">${cells.join('')}</div>
${blind ? `<p class="hint">有几组没有取到 Chromium 自报的显存：${esc(blind.chromium.reason)}</p>` : ''}
<details><summary>各组原始值</summary><div class="scroll"><table><tr><th>时刻</th>${result.memory.map(r => `<th>${r.title}</th>`).join('')}<th>取证用时</th><th>取证段最长帧</th></tr>${memory
    .map(
      m =>
        `<tr><td>${clock(m.at)}</td>${result.memory.map(r => `<td>${num(memoryValue(r.id, m), 2)}</td>`).join('')}<td>${m.took} 毫秒</td><td>${ms(m.stretch.frames.interval?.max)}</td></tr>`
    )
    .join(
      ''
    )}<tr><td>首末</td>${result.memory.map(r => `<td>${r.net == null ? '—' : signed(r.net)}</td>`).join('')}<td></td><td></td></tr><tr><td>预热后</td>${result.memory.map(r => `<td>${r.settled == null ? '—' : signed(r.settled)}</td>`).join('')}<td></td><td></td></tr><tr><td>后半程</td>${result.memory.map(r => `<td>${r.late == null ? '—' : signed(r.late)}</td>`).join('')}<td></td><td></td></tr><tr><td>预热后每小时</td>${result.memory.map(r => `<td>${r.slope == null ? '—' : signed(r.slope)}</td>`).join('')}<td></td><td></td></tr></table></div></details>`
}

// ---- the client --------------------------------------------------------------------------
function client() {
  const sheets = [...document.querySelectorAll('.sheet')],
    slider = document.getElementById('slide')
  if (!sheets.length) return
  const show = i => {
    i = Math.max(0, Math.min(sheets.length - 1, i))
    sheets.forEach((s, k) => (s.hidden = k !== i))
    slider.value = i + 1
    const { from, to } = sheets[i].dataset
    for (const v of document.querySelectorAll('.view')) {
      const a = +v.dataset.from,
        all = v.dataset.to - a || 1,
        mark = v.querySelector('.pick')
      mark.style.left = (100 * (from - a)) / all + '%'
      mark.style.width = (100 * (to - from)) / all + '%'
    }
    for (const r of document.querySelectorAll('[data-go]')) r.classList.toggle('on', +r.dataset.go === i + 1)
  }
  slider.addEventListener('input', () => show(slider.value - 1))
  document.addEventListener('click', e => {
    const go = e.target.closest('[data-go]')
    if (go) {
      show(go.dataset.go - 1)
      if (go.closest('table')) document.getElementById('picked').scrollIntoView({ block: 'nearest' })
      return
    }
    const view = e.target.closest('.view')
    if (!view) return
    const box = view.getBoundingClientRect(),
      s = +view.dataset.from + ((e.clientX - box.left) / box.width) * (view.dataset.to - view.dataset.from)
    let best = 0
    sheets.forEach((q, k) => {
      if (+q.dataset.from <= s) best = k
    })
    show(best)
  })
  const first = document.querySelector('.marked [data-go]')
  show(first ? first.dataset.go - 1 : 0)
}

export function renderRun(run, windows, memory) {
  const result = judge(run, windows, memory)
  const { totals: t, checks, counter } = result
  const parts = [...windows, ...memory.map(m => m.stretch)].sort((a, b) => a.from - b.from)
  const from = parts[0]?.from ?? 0,
    to = parts.at(-1)?.to ?? 1
  const levelsOf = checks.map(c => c.level)
  const tone =
    run.state === 'failed' || levelsOf.includes('bad')
      ? 'bad'
      : run.state !== 'complete'
        ? 'none'
        : levelsOf.includes('look')
          ? 'look'
          : 'ok'
  const tops = windows.map(w => w.frames.interval?.max ?? 0)
  const roof = Math.max(200, 1.25 * Math.max(0, ...tops))
  const mid = w => (w.from + w.to) / 2
  const heap = result.memory?.find(r => r.id === 'heap')
  // The worst comes first and is the one that lies open.
  const marked = windows
    .filter(w => marks(w).length)
    .sort((a, b) => (b.frames.interval?.max ?? 0) - (a.frames.interval?.max ?? 0))
  const cards = [
    [
      '运行',
      span(t.seconds),
      '计划 ' + span(run.plan.minutes * 60) + (t.evidence ? '，另有取证 ' + span(t.evidence) : '')
    ],
    ['实际帧数', num(t.frames), t.seconds ? '每秒 ' + num(t.frames / t.seconds, 1) + ' 帧' : ''],
    [
      '间隔中位',
      ms(t.interval?.p50) + ' 毫秒',
      'P95 ' + ms(t.interval?.p95) + ' · P99 ' + ms(t.interval?.p99)
    ],
    ['最长间隔', ms(t.interval?.max) + ' 毫秒', '正常区间内，含全部长帧'],
    ['超过 50 毫秒', num(t.over[50]) + ' 次', '超过 100 毫秒 ' + num(t.over[100]) + ' 次'],
    ['丢时', num(t.lost, 3) + ' 秒', '小院走过 ' + span(t.garden)],
    ['接触计数器', counterStates[counter.state], '最大 ' + num(counter.peak)],
    [
      '首末 JS 堆',
      heap ? signed(heap.net) + ' MiB' : '没有测',
      memory.length ? memory.length + ' 组取证' : '加 --memory 才取证'
    ]
  ]
  const table = windows.map(
    w =>
      `<tr data-go="${w.n}"><td>${w.n}</td><td>${clock(w.from)}</td><td>${num(w.frames.count)}</td><td>${ms(w.frames.interval?.p50)}</td><td>${ms(w.frames.interval?.p95)}</td><td>${ms(w.frames.interval?.p99)}</td><td>${ms(w.frames.interval?.max)}</td><td>${w.frames.over[50]}</td><td>${w.frames.over[100]}</td><td>${w.clock.lost}</td><td>${percent(w.host.mean)}</td><td>${num(w.counter.to)}</td><td>${esc(marks(w).join('、') || '—')}</td></tr>`
  )
  return `<!doctype html>
<html lang="zh-Hans"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:">
<link rel="icon" href="data:,"><title>小猫长测 · ${run.plan.handset ? '模拟手机 · ' : ''}${stateNames[run.state]}</title><style>${read('tools/qa/endurance/page.css')}</style></head>
<body><main>
<header><p class="eyebrow">溪畔小院 · 长时间运行${run.plan.handset ? ' · 模拟手机' : ''}</p>
<h1 class="${tone}">${esc(headline(run, result))}</h1>
${handsetNote(run)}
${run.reason ? `<p class="reason">原因：${esc(run.reason)}${run.unwritten ? '。最后 ' + span(run.unwritten) + '不足一窗，没有入账' : ''}</p>` : ''}
${run.state === 'running' ? `<p class="reason">最后写入 ${when(run.updated)}</p>` : ''}
<p class="facts">${when(run.started)} 开始${run.ended ? '，' + when(run.ended) + ' 结束' : ''} · 游戏 ${run.game.version ? esc(run.game.version) + ' · ' : ''}摘要 <code>${run.game.sha256.slice(0, 16)}</code> · ${esc(run.browser ?? run.plan.browser)} 无头 · ${run.plan.width} × ${run.plan.height}</p></header>
<dl class="cards">${cards.map(([k, v, s]) => `<div><dt>${k}</dt><dd>${v}</dd><small>${s}</small></div>`).join('')}</dl>
<section><h2>检查</h2><ul class="checks">${checks
    .map(
      c =>
        `<li class="${c.level}">${badge(c.level)}<b>${c.title}</b><strong>${esc(c.value)}</strong><p>${esc(c.note)}</p></li>`
    )
    .join('')}</ul></section>
${processorPart(windows, t.cpu, from, to)}
${
  windows.length
    ? `<section><h2>帧间隔</h2>${plot({
        title: '每窗',
        note: '毫秒，对数刻度' + (memory.length ? '。橙色竖带是取证，单独记账' : ''),
        from,
        to,
        low: 6,
        high: roof,
        log: true,
        bands: memory.map(m => [m.stretch.from, m.stretch.to]),
        grid: [
          [16.7, '16.7'],
          [50, '50', 'limit'],
          [100, '100', 'limit'],
          ...(roof > 1000 ? [[1000, '1000']] : [])
        ],
        lines: [
          { name: '中位', kind: 'pale', points: windows.map(w => [mid(w), w.frames.interval?.p50]) },
          { name: 'P95', kind: 'green', points: windows.map(w => [mid(w), w.frames.interval?.p95]) },
          { name: 'P99', kind: 'ink', points: windows.map(w => [mid(w), w.frames.interval?.p99]) },
          { name: '最长', kind: 'orange', points: [] }
        ],
        dots: windows.map(w => [mid(w), w.frames.interval?.max ?? 6, 'orange'])
      })}
<div id="picked" class="picker"><label for="slide">查看窗口</label><input id="slide" type="range" min="1" max="${windows.length}" value="1"></div>
${
  marked.length
    ? `<p class="marked">有标记的 ${marked.length} 窗，按最长间隔排${marked.length > 24 ? '，先列 24 个' : ''} ${marked
        .slice(0, 24)
        .map(w => `<button type="button" data-go="${w.n}">${w.n}</button>`)
        .join('')}</p>`
    : ''
}
${windows.map(w => sheet(w, result.bowls.get(w))).join('\n')}
<details${windows.length <= 12 ? ' open' : ''}><summary>全部窗口</summary><div class="scroll"><table class="all"><tr><th>窗</th><th>起点</th><th>帧数</th><th>中位</th><th>P95</th><th>P99</th><th>最长</th><th>&gt;50</th><th>&gt;100</th><th>丢时</th><th>整机忙碌</th><th>计数器</th><th>标记</th></tr>${table.join('')}</table></div></details></section>
<section><h2>接触计数器</h2>${counterPart(result, parts, from, to)}</section>`
    : ''
}
<section><h2>内存与绘制资源</h2>${memoryPart(result, memory, from, to)}</section>
<section class="notes"><h2>读数口径</h2><ul>
<li>帧间隔从上一帧画完算到这一帧画完，只数小院真正画出的帧。主线程用时从浏览器开始这一帧算到小院画完。</li>
<li>运行切成首尾相接的区间。每个间隔归它开始时所在的区间，各区间的间隔之和等于区间长度，没有丢掉或改动任何长帧。</li>
<li>取证会强制回收并做内存快照，页面随之停顿。这段时间连同其后约 1 秒自成一段，帧数据在“各组原始值”和 memory 目录里，不混进上面的正常读数。</li>
<li>百分位由 0.1 毫秒一格的直方图算出，这也是页面时钟的精度。合计由各窗直方图相加，不是各窗百分位的平均。</li>
<li>动画回调与其他脚本是浏览器自己给长帧记的脚本用时。小院逐帧计算和绘制在动画回调里，其他脚本多是接收后台线程的结果。单个不足 5 毫秒的脚本不计，浏览器没有记的写“—”。</li>
<li>采样线程在浏览器之外，每 50 毫秒醒一次，Windows 空闲时也会晚 0 到 16 毫秒。它与长帧同时大幅迟到，说明当时浏览器外的进程也在等。它准时，只说明这个线程没有等，不能反推页面为什么慢。</li>
<li>进程 CPU 写作“用掉 / 时长”，时长是把这一帧包住的两次读数之间。${run.plan.handset ? '页面进程含姿势和声音线程，手持默认关着物理，没有身体求解' : '页面进程含身体求解和声音线程，平时就占 1 核以上'}，数值高不等于主线程在算。反过来，整段用掉的明显少于脚本用时，脚本就有一部分时间没有在运行，等的是谁这里分不出来。这些都是同时发生的事实，不是原因。</li>
<li>处理器用时由每窗的进程占用换算，每窗精到每秒 10 毫秒。小院 120 步是它自己的一秒，页面丢时越多，每 120 步的用时就比每秒的高得越多。</li>
<li>整机忙碌是取样区间的平均，Windows 每 16 毫秒左右才记一次账，短帧没有自己的单独读数。</li>
<li>浏览器在后台无头运行，没有真正上屏。整机忙碌率包含同机其他程序，峰值按至少 1 秒算。</li>
<li>WebGL 与显卡进程数值是 Chromium 自己的账目，不等于显卡占用。内存只列本次观察到的变化，不能证明没有泄漏。</li>
<li>计数器没有到上限时，这一项没有结论，不算通过。</li></ul></section>
<footer>编号 ${esc(run.id)} · 原始数据在同目录的 run.json、windows 与 memory</footer>
</main><script>(${client})()</script></body></html>
`
}
