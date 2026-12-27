// Optional Chromium diagnostic. Run after building the game, e.g.
// node tests/render/frames/threads.mjs --seconds 2 --trace
// node tests/render/frames/threads.mjs --route hours --seconds 2 --trace
// Frame, event and interval times are in milliseconds. Only this command
// enables browser tracing. Its samples do not replace the release benchmark.
import assert from 'node:assert/strict'
import os from 'node:os'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { launch, monitor } from '#tools/qa/browser.mjs'
import { fileHash, isMain, page, report, writeJson } from '#tools/lib/paths.mjs'
import { observeFrames } from './probe.mjs'
import { checkRoute, visit } from './visit.mjs'
import { distribution } from './report.mjs'

const begin = 'kitten-trace-start',
  finish = 'kitten-trace-end'
const ms = x => +x.toFixed(3)

// Sample independently of the browser. A late Node timer can corroborate
// broad contention, but it cannot prove which process or driver is at fault.
function watchHost() {
  const loads = [],
    timers = []
  let last = performance.now(),
    previous
  const timer = setInterval(() => {
    const now = performance.now(),
      end = Date.now()
    timers.push({ end, interval: ms(now - last) })
    last = now
    if (previous && now - previous.now < 100) return
    let idle = 0,
      total = 0
    for (const { times } of os.cpus()) {
      idle += times.idle
      for (const v of Object.values(times)) total += v
    }
    if (previous && total > previous.total) {
      const busy = 1 - (idle - previous.idle) / (total - previous.total)
      loads.push({ end, interval: ms(now - previous.now), busy: ms(100 * busy) })
    }
    previous = { now, idle, total }
  }, 10)
  return { loads, timers, stop: () => clearInterval(timer) }
}

function timeline(session) {
  const marks = {},
    names = new Map(),
    events = []
  session.on('Tracing.dataCollected', ({ value }) => {
    for (const { ts, dur, tdur, tid, name, ph, args } of value) {
      if (name === begin || name === finish) marks[name] = ts / 1000
      if (name === 'thread_name') names.set(tid, args.name)
      // The very first AudioContext is created inside a trusted key handler,
      // outside the frame callback. Its event includes all keyboard handlers.
      const key = name === 'EventDispatch' && args?.data?.type === 'keydown'
      if (ph === 'X' && (name === 'FireAnimationFrame' || name === 'HandlePostMessage' || key))
        events.push({ ts: ts / 1000, wall: dur / 1000, cpu: tdur > 0 ? tdur / 1000 : null, tid, name })
    }
  })
  return { marks, names, events }
}

// Match by containment. FireAnimationFrame includes the probe's bookkeeping
// and may be slightly longer than row.main. Thread clocks can be absent or
// approximate. Keep missing CPU as null and never infer CPU from wall time.
export function alignThreads(data, trace, host) {
  const marks = Object.fromEntries(data.marks)
  const start = marks[begin],
    end = marks[finish],
    origin = data.origin
  // A circular trace can lose the first marker. Retain the aligned suffix.
  const first = trace.marks[begin] - start,
    last = trace.marks[finish] - end,
    offset = Number.isFinite(first) ? first : last,
    skew = last - first
  const rows = data.rows.filter(r => r.end - r.main >= start && r.end <= end && r.phase !== '首屏')
  const during = ({ end: t, interval }) => t >= origin + start && t - interval <= origin + end
  const loads = host.loads.filter(during),
    timers = host.timers.filter(during)
  const callbacks = [],
    keys = [],
    workers = []
  for (const e of trace.events.sort((a, b) => a.ts - b.ts)) {
    const at = e.ts - offset
    if (!Number.isFinite(at) || at < start - 0.2 || at > end) continue
    const item = { start: ms(at), wall: e.wall, cpu: e.cpu, tid: e.tid }
    if (e.name === 'FireAnimationFrame') callbacks.push(item)
    else if (e.name === 'EventDispatch') keys.push(item)
    else if (trace.names.get(e.tid)?.includes('DedicatedWorker')) workers.push(item)
  }
  let c = 0,
    h = 0,
    t = 0
  for (const r of rows) {
    const at = r.end - r.main
    while (c < callbacks.length && callbacks[c].start + callbacks[c].wall < r.end - 0.2) c++
    const event = callbacks[c]
    r.callback = event && event.start <= at + 0.2 ? callbacks[c++] : null
    // Host load is from the window containing the callback start. The longest
    // overlapping timer interval can span several consecutive frames.
    while (h < loads.length && loads[h].end < origin + at) h++
    r.host = loads[h]?.busy ?? null
    while (t < timers.length && timers[t].end < origin + r.end - r.interval) t++
    let longest = 0
    for (let j = t; j < timers.length && timers[j].end - timers[j].interval <= origin + r.end; j++)
      longest = Math.max(longest, timers[j].interval)
    r.timer = longest || null
  }
  const slow = rows.filter(r => r.interval >= 50)
  const initial = data.rows[data.rows.indexOf(rows[0]) - 1] || data.initial
  const total = key => (rows.length ? rows.at(-1)[key] - initial[key] : null)
  const summary = {
    frames: rows.length,
    long: slow.length,
    matched: rows.filter(r => r.callback).length,
    interval: distribution(rows.map(r => r.interval)),
    callbackWall: distribution(rows.map(r => r.callback?.wall)),
    callbackCpu: distribution(rows.map(r => r.callback?.cpu)),
    // All dedicated workers. On the hours route one of these also builds
    // the audio bank. Keep the thread IDs so each can be checked separately.
    workerWall: distribution(workers.map(e => e.wall)),
    workerCpu: distribution(workers.map(e => e.cpu)),
    host: distribution(loads.map(x => x.busy)),
    timer: distribution(timers.map(x => x.interval)),
    misses: total('misses'),
    lost: total('lost')
  }
  return {
    origin,
    start,
    end,
    skew: Number.isFinite(skew) ? ms(skew) : null,
    summary,
    rows,
    keys,
    workers,
    loads,
    timers
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      file: { type: 'string', default: page('game') },
      route: { type: 'string', default: 'play' },
      seconds: { type: 'string', default: '6' },
      trace: { type: 'boolean', default: false },
      out: { type: 'string' }
    }
  })
  const { file, trace, route } = values,
    seconds = +values.seconds
  checkRoute(route)
  const out = values.out || report('render', route === 'play' ? 'threads.json' : 'threads-' + route + '.json')
  assert.ok(Number.isFinite(seconds) && seconds > 0)
  const viewport = { width: 1536, height: 900 }
  const hash = fileHash(file),
    b = await launch()
  const host = watchHost()
  try {
    const p = await b.newPage({ viewport, offline: true })
    const { errors, remote } = monitor(p)
    await p.addInitScript(observeFrames, trace)
    await p.goto(pathToFileURL(file).href)
    await p.waitForFunction(() => window.meadow?.frames > 180)
    const settings = await p.evaluate(() => {
      const w = window.meadow,
        gl = w.renderer.getContext()
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      return {
        gpu: gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
        buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
        quality: w.graphics.values,
        workers: w.kit.pipe.info.workers
      }
    })
    const session = await b.newBrowserCDPSession(),
      events = timeline(session)
    await session.send('Tracing.start', {
      categories: '-*,devtools.timeline,blink.user_timing',
      options: 'record-continuously'
    })
    await p.evaluate(name => {
      performance.mark(name)
    }, begin)
    await visit(p, route, seconds)
    await p.evaluate(async name => {
      performance.mark(name)
      window.threadResult = await window.frameProbe.finish()
    }, finish)
    host.stop()
    const complete = new Promise(resolve => session.once('Tracing.tracingComplete', resolve))
    await session.send('Tracing.end')
    const { dataLossOccurred } = await complete
    const data = await p.evaluate(() => window.threadResult)
    const result = alignThreads(data, events, host)
    const info = {
      hash,
      route,
      viewport,
      browser: b.version(),
      cpu: os.cpus()[0].model,
      seconds,
      trace,
      ...settings,
      gpuSupported: data.gpuSupported,
      disjoint: data.disjoint,
      skipped: data.skipped,
      dataLossOccurred
    }
    writeJson(out, {
      info,
      ...result,
      events: data.events,
      input: data.input,
      game: data.result,
      errors,
      remote
    })
    console.log(info, result.summary, out)
    if (!result.summary.callbackCpu) console.warn('未获得线程 CPU 时钟，保留墙钟和主机采样。')
    if (dataLossOccurred || result.skew === null || result.summary.matched !== result.rows.length)
      console.warn('跟踪记录不完整，请检查匹配数。')
    assert.deepEqual([...errors, ...remote], [])
    assert.ok(result.rows.length && data.result.physics && !data.result.failed && !data.result.worker.error)
  } finally {
    host.stop()
    await b.close()
  }
}
if (isMain(import.meta.url)) await main()
