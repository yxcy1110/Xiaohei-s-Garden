// Started by hand, never part of the regular suites. See README.md.
// node tools/qa/endurance/run.mjs --minutes 160 --window 60 --memory --every 10
// node tools/qa/endurance/run.mjs --handset --minutes 10
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { launch, monitor } from '#tools/qa/browser.mjs'
import { page as entry, fileHash, isMain, json } from '#tools/lib/paths.mjs'
import { detect, modeOf, openPhone, phone, phoneProblems } from '#tests/render/mobile/page.mjs'
import { Host, now } from './host.mjs'
import { watchGarden } from './probe.mjs'
import { takeEvidence, toMiB } from './memory.mjs'
import { digest, headline, judge, marks, readable, schema, ticketLimit } from './figures.mjs'
import { createStore, load, pageName, runId, scrub } from './store.mjs'
import { renderRun } from './page.mjs'

const settle = 1200 // milliseconds from the evidence to the next ordinary window
const patience = 45000
const desk = { width: 1440, height: 900 }
const poseWorkers = 2 // which the garden starts where a page is told of 8 threads

export class Usage extends Error {}
export function parse(args) {
  let values
  try {
    values = parseArgs({
      args,
      options: {
        minutes: { type: 'string', default: '3' },
        window: { type: 'string', default: '30' },
        browser: { type: 'string', default: process.env.BROWSER || 'chrome' },
        handset: { type: 'boolean', default: false },
        width: { type: 'string' },
        height: { type: 'string' },
        memory: { type: 'boolean', default: false },
        every: { type: 'string', default: '5' },
        file: { type: 'string', default: entry('game') },
        name: { type: 'string', default: '' },
        report: { type: 'string' }
      }
    }).values
  } catch (error) {
    throw new Usage(error.message)
  }
  if (values.report !== undefined) return { report: path.resolve(values.report) }
  for (const side of ['width', 'height']) values[side] ??= (values.handset ? phone : desk)[side]
  const number = (id, low, high, whole = false) => {
    const n = Number(values[id])
    if (!(n >= low && n <= high) || (whole && !Number.isInteger(n)))
      throw new Usage('--' + id + ' 需要 ' + low + ' 到 ' + high + ' 之间的' + (whole ? '整数' : '数'))
    return n
  }
  const options = {
    minutes: number('minutes', 0.1, 1440),
    window: number('window', 10, 900),
    width: number('width', 320, 3840, true),
    height: number('height', 320, 2160, true),
    every: number('every', 0.5, 240),
    browser: values.browser,
    handset: values.handset,
    memory: values.memory,
    name: values.name,
    file: path.resolve(values.file)
  }
  if (!['chrome', 'msedge'].includes(options.browser)) throw new Usage('--browser 只认 chrome 或 msedge')
  if (!fs.existsSync(options.file)) throw new Usage('没有找到活动场文件，先构建或检查 --file')
  return options
}

// ---- the page -------------------------------------------------------------------------
async function visit(browser, { handset, width, height }) {
  const size = { width, height }
  if (!handset) {
    const page = await browser.newPage({ viewport: size, offline: true })
    return { page, log: monitor(page) }
  }
  // The phone of tests/render/mobile, without a script of ours in the page. Only
  // the device may tell the garden that somebody holds it.
  const { p, errors, remote } = await openPhone(browser, { size, script: () => {} })
  return { page: p, log: { errors, remote } }
}
export async function enter(browser, options) {
  const { page, log } = await visit(browser, options)
  await page.goto(pathToFileURL(options.file).href)
  await page.waitForSelector('#stage[data-ready=true]')
  await page.waitForFunction(() => window.meadow?.frames > 60)
  // The first press on an empty spot of the garden, like anybody's, wakes the sound.
  const spot = await page.evaluate(() => {
    for (const x of [0.04, 0.12, 0.25, 0.7])
      for (const y of [0.66, 0.5, 0.35]) {
        const at = [Math.round(x * innerWidth), Math.round(y * innerHeight)]
        if (document.elementFromPoint(...at) === window.meadow.renderer.domElement) return at
      }
    return null
  })
  if (!spot) throw Error('画面上没有找到空白处')
  if (options.handset) await page.touchscreen.tap(...spot)
  else await page.mouse.click(...spot)
  await page
    .waitForFunction(() => window.meadow.sound.live && window.meadow.sound.info().sounds > 0, null, {
      timeout: 20000
    })
    .catch(() => console.warn('声音没有打开，继续测其余项目'))
  await page.waitForFunction(() => window.meadow.frames > 240)
  const seen = await page.evaluate(() => {
    const w = window.meadow,
      gl = w.renderer.getContext(),
      ext = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      card: gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
      buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      ratio: devicePixelRatio,
      seed: w.env.life.q.seed,
      control: w.control.mode,
      auto: w.control.auto && w.env.life.q.auto,
      plain: !w.paused && !w.freeze && w.timeScale === 1 && w.running === true,
      quality: w.graphics.values,
      sound: w.sound.live
    }
  })
  if (!seen.auto || !seen.plain) throw Error('活动场没有以正常的自主活动开始')
  if (options.handset) {
    // handsetProblems() reports workers that are still missing after this.
    await page
      .waitForFunction(n => window.meadow.kit.pipe.info.workers >= n, poseWorkers, { timeout: 20000 })
      .catch(() => {})
    const { viewport, userAgent, touches, coarse, threads, software, handset, physics, pace, worker } =
      await detect(page)
    seen.phone = { viewport, userAgent, touches, coarse, threads, software, handset, physics, pace, worker }
  }
  return { page, log, seen }
}
// What has to be true before a minute of it counts as a phone. An empty list
// means that the garden found all of this out by itself.
export function handsetProblems(seen, { width, height }) {
  const found = { ...seen, ...seen.phone },
    { buffer, handset, worker } = found
  const [across, down] = [buffer[0] / width, buffer[1] / height]
  return [
    ...phoneProblems(found, width > height, { width, height }),
    handset === null && '这一版没有手持模式',
    ...modeOf(found).problems,
    worker.workers !== poseWorkers &&
      '就绪的姿势线程有 ' + worker.workers + ' 条，应为 ' + poseWorkers + ' 条',
    // Each side is cut to whole pixels, so the two differ by less than one.
    !(across > 0 && Math.abs(across - down) < 1 / Math.min(width, height)) &&
      '画布 ' + buffer.join(' × ') + ' 与视口不成比例'
  ].filter(Boolean)
}

// The page and this process each count milliseconds from a start of their own.
// A question answered at once ties the two together. The quickest answer of the
// run is the best, and each later one shows whether they have drifted apart.
class Tie {
  constructor(page) {
    this.page = page
    this.best = null
  }
  async ask(times = 1) {
    let slip = 0
    for (let i = 0; i < times; i++) {
      const sent = now(),
        there = await this.page.evaluate(() => performance.now()),
        within = (now() - sent) / 2,
        offset = sent + within - there
      if (this.best) slip = Math.max(0, Math.abs(offset - this.best.offset) - within - this.best.within)
      if (!this.best || within < this.best.within) this.best = { offset, within }
    }
    return { within: +this.best.within.toFixed(1), slip: +slip.toFixed(1) }
  }
}

const signals = ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']
export async function endure(options) {
  const { minutes, window: length, memory: wanted, every } = options
  const id = runId(options.name),
    store = createStore(id)
  const run = {
    schema,
    id,
    state: 'running',
    reason: '',
    pid: process.pid,
    started: new Date().toISOString(),
    updated: null,
    ended: null,
    plan: {
      minutes,
      window: length,
      windows: Math.max(1, Math.round((minutes * 60) / length)),
      memory: wanted,
      every: wanted ? every : null,
      browser: options.browser,
      width: options.width,
      height: options.height,
      ...(options.handset && { handset: true })
    },
    game: {
      name: path.basename(options.file),
      bytes: fs.statSync(options.file).size,
      sha256: fileHash(options.file),
      after: null,
      // Only the page of this tree carries the version of this tree.
      version: options.file === entry('game') ? json('package.json').version : null
    },
    host: {
      cpu: os.cpus()[0].model.trim(),
      cores: os.cpus().length,
      memory: Math.round(toMiB(os.totalmem()))
    },
    loose: null,
    verdict: null
  }
  const windows = [],
    memory = []
  let open = null, // since when nothing has been written
    leave
  const gone = new Promise((_, reject) => (leave = reject))
  gone.catch(() => {})
  const guard = (work, what, ms = patience) => {
    let timer
    const late = new Promise(
      (_, reject) => (timer = setTimeout(() => reject(Error(what + ' ' + ms / 1000 + ' 秒没有回应')), ms))
    )
    return Promise.race([work, gone, late]).finally(() => clearTimeout(timer))
  }
  function save() {
    run.updated = new Date().toISOString()
    const result = judge(run, windows, memory)
    const { checks, totals, counter } = result
    run.verdict = {
      headline: headline(run, result),
      totals,
      counter: { ...counter, events: counter.events.length },
      checks
    }
    store.run(run)
    store.page(renderRun(run, windows, memory))
    return result
  }
  // Synchronous, so it also completes inside a signal handler.
  function finish(state, reason = '') {
    if (run.state !== 'running') return
    Object.assign(run, { state, reason: scrub(reason).slice(0, 400), ended: new Date().toISOString() })
    if (open !== null) run.unwritten = +((performance.now() - open) / 1000).toFixed(1)
    save()
  }
  const halt = signal => {
    finish('interrupted', '收到 ' + signal + '，由人停下')
    leave(Error(signal))
  }
  for (const s of signals) process.on(s, halt)

  store.run(run)
  console.log('长测', id, '·', run.plan.windows, '窗 ×', length, '秒 · 游戏', run.game.sha256.slice(0, 12))
  let browser, host
  try {
    process.env.BROWSER = options.browser
    browser = await launch()
    run.browser = options.browser + ' ' + browser.version()
    browser.on('disconnected', () => leave(Error('浏览器退出了')))
    const { page, log, seen } = await guard(enter(browser, options), '打开活动场', 120000)
    page.on('crash', () => leave(Error('页面崩溃')))
    page.on('close', () => leave(Error('页面被关闭')))
    run.page = seen
    if (options.handset) {
      const wrong = handsetProblems(seen, options)
      if (wrong.length) throw Error('手机环境没有生效：' + wrong.join('，'))
      console.log('桌面浏览器模拟触屏，不是真机 · 手持模式自动开启 · 画布', seen.buffer.join(' × '))
    }
    const cdp = await page.context().newCDPSession(page),
      system = await browser.newBrowserCDPSession()
    const { processInfo } = await system.send('SystemInfo.getProcessInfo')
    run.gpuProcess = processInfo.find(p => p.type === 'GPU')?.id ?? null
    console.log(seen.card, '· 显卡进程', run.gpuProcess, '· 种子', seen.seed)

    let read = { errors: 0, remote: 0 }
    const fresh = (key, all) => {
      const rows = all.slice(read[key])
      read[key] = all.length
      return { count: rows.length, first: rows.slice(0, 12).map(text => scrub(text).slice(0, 400)) }
    }
    const issues = () => ({ errors: fresh('errors', log.errors), remote: fresh('remote', log.remote) })
    host = new Host(system)
    await guard(page.evaluate(watchGarden, { limit: ticketLimit, soft: !options.handset }), '安装采样')
    const tie = new Tie(page)
    await guard(tie.ask(8), '对时')
    let stamp
    const cut = async (kind, extra) => {
      const raw = await guard(
        page.evaluate(k => window.gardenWatch.cut(k), kind),
        '等待下一帧'
      )
      const at = performance.now(),
        node = (at - stamp) / 1000
      stamp = open = at
      if (!raw) return null
      const tied = await guard(tie.ask(), '对时')
      const zero = tie.best.offset + raw.origin,
        there = t => (t === null ? null : Math.round(t - zero) / 1000)
      await host.reach(zero + raw.to)
      const { samples, columns, ...hosts } = host.cut(zero + raw.from, zero + raw.to)
      const during = r => {
        const end = zero + r.at * 1000,
          near = host.during(end - r.gap, end)
        return { ...near, from: there(near.from), to: there(near.to) }
      }
      const heap = await guard(cdp.send('Runtime.getHeapUsage'), '读取堆')
      const dom = await guard(cdp.send('Memory.getDOMCounters'), '读取节点')
      return digest(raw, {
        run: id,
        game: run.game.sha256,
        ...extra,
        node,
        during,
        hosts: {
          ...hosts,
          tied,
          columns,
          samples: samples.map(([from, to, ...rest]) => [there(from), there(to), ...rest])
        },
        issues: issues(),
        resources: {
          heap: toMiB(heap.usedSize),
          buffers: toMiB(heap.backingStorageSize ?? 0),
          domNodes: dom.nodes,
          listeners: dom.jsEventListeners
        }
      })
    }
    // From the last cut on, whatever was read and written since.
    const pause = ms => {
      const left = Math.max(0, ms - (performance.now() - stamp))
      return guard(new Promise(r => setTimeout(r, left)), '等待', left + patience)
    }

    let taken = 0,
      afterEvidence = false
    async function evidence(next) {
      const evidence = await guard(takeEvidence(page, cdp, system), '取内存证据', 90000)
      await guard(new Promise(r => setTimeout(r, settle)), '等待')
      const stretch = await cut(next, { n: memory.length })
      const row = {
        schema,
        run: id,
        game: run.game.sha256,
        n: memory.length,
        at: stretch.from,
        ...evidence,
        stretch
      }
      taken = stretch.to
      afterEvidence = true
      memory.push(row)
      store.memory(row)
      const { heap, chromium } = row
      console.log(
        '取证 ' + row.n,
        'JS 堆 ' + heap.used + ' MiB',
        '缓冲 ' + heap.buffers + ' MiB',
        chromium.ok ? '显卡进程自报 ' + chromium.gpu.parts.gpu + ' MiB' : '显存自报不可得：' + chromium.reason
      )
    }

    await cut(wanted ? 'evidence' : 'window')
    // Errors while loading and entering belong to no window, but to the run.
    run.loose = issues()
    save()
    if (wanted) await evidence('window')
    const { windows: count } = run.plan
    for (let i = 1; i <= count; i++) {
      await pause(length * 1000)
      const last = i === count,
        elapsed = windows.length ? windows.at(-1).to + length : length,
        due = wanted && (last || elapsed - taken >= every * 60 - 1)
      const w = await cut(due ? 'evidence' : last ? null : 'window', {
        n: i,
        afterEvidence
      })
      afterEvidence = false
      windows.push(w)
      store.window(w)
      const { interval, over } = w.frames
      console.log(
        '窗口 ' + i + '/' + count,
        w.frames.count + ' 帧',
        'P95 ' + interval?.p95 + ' P99 ' + interval?.p99 + ' 最长 ' + interval?.max + ' 毫秒',
        '>50 ' + over[50],
        '忙碌 ' + w.host.mean + '%',
        '计数 ' + w.counter.to?.toLocaleString('zh-CN'),
        marks(w).join('、')
      )
      if (due) await evidence(last ? null : 'window')
      if (!last) save()
      // Nothing after this would be the garden any more.
      if (w.issues.context.gone) throw Error('WebGL 上下文丢失后没有恢复')
    }
    run.game.after = fileHash(options.file)
    open = null
    finish('complete')
  } catch (error) {
    finish('failed', String(error.message).split('\n')[0])
  } finally {
    await host?.stop()
    for (const s of signals) process.off(s, halt)
    await browser?.close().catch(() => {})
  }
  console.log(run.verdict.headline + (run.reason ? '。' + run.reason : ''))
  for (const c of run.verdict.checks.filter(c => c.level !== 'ok')) console.log(' ', c.title, c.value, c.note)
  console.log(path.join(store.folder, pageName))
  return { run, folder: store.folder }
}

export function rerender(folder) {
  if (!fs.existsSync(path.join(folder, 'run.json'))) throw new Usage('目录里没有 run.json')
  const { run, windows, memory } = load(folder)
  if (!readable.includes(run.schema))
    throw new Usage('这份数据的格式是 ' + run.schema + '，本工具只认 ' + readable.join('、'))
  const file = path.join(folder, pageName)
  fs.writeFileSync(file, renderRun(run, windows, memory))
  return { file, run, ...judge(run, windows, memory) }
}
if (isMain(import.meta.url)) {
  try {
    const options = parse(process.argv.slice(2))
    if (options.report) {
      const result = rerender(options.report)
      console.log(headline(result.run, result), result.file)
    } else {
      const { run } = await endure(options)
      const bad = run.verdict.checks.some(c => c.level === 'bad')
      process.exitCode = run.state === 'interrupted' ? 2 : run.state !== 'complete' || bad ? 1 : 0
    }
  } catch (error) {
    if (!(error instanceof Usage)) throw error
    console.error(error.message)
    process.exitCode = 3
  }
}
