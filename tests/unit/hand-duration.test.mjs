// The long run as a phone would see it: what is asked of the browser, what has
// to be true before it counts, which figures come out of the windows and how
// plainly the report says that no phone was there. No browser is started.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { handheld } from '#game/mobile.mjs'
import { temporary } from '#tools/lib/temporary.mjs'
import { watchGarden } from '#tools/qa/endurance/probe.mjs'
import { digest, headline, judge, processorCost, schema, ticketLimit } from '#tools/qa/endurance/figures.mjs'
import { compact, put } from '#tools/qa/endurance/store.mjs'
import { enter, handsetProblems, parse, rerender } from '#tools/qa/endurance/run.mjs'
import { renderRun } from '#tools/qa/endurance/page.mjs'
import { openPhone, phoneProblems } from '#tests/render/mobile/page.mjs'

const upright = { width: 412, height: 915 },
  sideways = { width: 915, height: 412 },
  narrow = { width: 360, height: 800 }
// What the garden tells of itself on a phone, as detect() reads it.
const phone = (more = {}) => ({
  viewport: [412, 915],
  ratio: 3,
  buffer: [612, 1361],
  userAgent: 'Mozilla/5.0 (Linux; Android 10; K) Chrome/159.0.0.0 Mobile Safari/537.36',
  touches: 1,
  coarse: true,
  threads: 8,
  software: false,
  handset: true,
  physics: false,
  pace: { refresh: 16.7, aim: 16.7, capped: true },
  worker: { workers: 2, prefetch: 480, late: 0, error: '' },
  ...more
})

test('--handset 默认竖屏手机尺寸，可以写明横屏，不写时仍是原来的桌面', () => {
  // Any file will do, nothing opens it here.
  const read = (...args) => {
    const { handset, width, height } = parse(['--file', 'package.json', ...args])
    return [handset, width, height]
  }
  assert.deepEqual(read(), [false, 1440, 900])
  assert.deepEqual(read('--width', '800'), [false, 800, 900])
  assert.deepEqual(read('--handset'), [true, 412, 915])
  assert.deepEqual(read('--handset', '--width', '915', '--height', '412'), [true, 915, 412])
})

// Writes down what is asked of it and answers the three questions of enter().
function browser(found) {
  const asked = [],
    note =
      (name, result) =>
      async (...args) => {
        asked.push([name, ...args])
        return result
      }
  const seen = { auto: true, plain: true, sound: true, ratio: found.ratio, buffer: found.buffer },
    answers = [[49, 604], seen, found]
  const page = {
    on() {},
    setDefaultTimeout() {},
    addInitScript: note('script'),
    setViewportSize: note('size'),
    goto: note('goto'),
    waitForSelector: async () => {},
    waitForFunction: async () => {},
    evaluate: async () => answers.shift(),
    mouse: { click: note('click') },
    touchscreen: { tap: note('tap') }
  }
  const context = { newPage: async () => page, newCDPSession: async () => ({ send: note('cdp') }) }
  return {
    asked,
    version: () => '159.0.8154.113',
    newContext: note('context', context),
    newPage: note('page', page)
  }
}
const file = path.resolve('package.json')
test('手机环境只靠屏幕、触屏、浏览器名字和线程数，用手指点开声音，网址里什么都不加', async () => {
  for (const size of [upright, sideways, narrow]) {
    const b = browser(phone()),
      { seen } = await enter(b, { ...size, handset: true, file }),
      one = name => b.asked.find(a => a[0] === name)?.slice(1)
    const [options] = one('context')
    assert.deepEqual([options.isMobile, options.hasTouch, options.offline], [true, true, true])
    assert.equal(options.deviceScaleFactor, 3)
    assert.ok(handheld({ touch: 1, agent: options.userAgent }), '活动场要能自己认出手机')
    // Settled once, with the context. A later resize would also move the screen.
    assert.deepEqual([options.viewport, options.screen, one('size')], [size, size, undefined])
    assert.deepEqual(one('cdp'), ['Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: 8 }])
    assert.equal(new URL(one('goto')[0]).search, '')
    assert.deepEqual([one('tap'), one('click')], [[49, 604], undefined])
    assert.equal(String(one('script')[0]).replace(/\s/g, ''), '()=>{}', '页面里不能多出脚本')
    assert.deepEqual([seen.phone.handset, seen.phone.physics, seen.phone.worker.workers], [true, false, 2])
  }
  const b = browser(phone()),
    { seen } = await enter(b, { width: 1440, height: 900, handset: false, file })
  assert.deepEqual(
    b.asked.map(a => a[0]),
    ['page', 'goto', 'click']
  )
  assert.deepEqual(b.asked[0][1], { viewport: { width: 1440, height: 900 }, offline: true })
  assert.equal(seen.phone, undefined)
})

// As tests/render/mobile-cost.mjs calls them, which knows nothing of a size.
test('手机成本测试的横竖屏调用照旧，不写尺寸就是原来那部手机', async () => {
  for (const [options, size] of [
    [{}, upright],
    [{ landscape: false }, upright],
    [{ landscape: true }, sideways]
  ]) {
    const b = browser(phone()),
      script = () => {}
    await openPhone(b, { ...options, script, arg: false })
    const [, context] = b.asked.find(a => a[0] === 'context')
    assert.deepEqual([context.viewport, context.screen], [size, size])
    assert.deepEqual(
      b.asked.find(a => a[0] === 'script'),
      ['script', script, false]
    )
  }
  const turned = phone({ viewport: [915, 412] })
  assert.deepEqual([phoneProblems(phone()), phoneProblems(phone(), false)], [[], []])
  assert.deepEqual(phoneProblems(turned, true), [])
  const wrong = '手机屏幕没有模拟成功：'
  assert.deepEqual(phoneProblems(turned, false), [wrong + '915 × 412、像素比 3，应为 412 × 915、像素比 3'])
  assert.deepEqual(phoneProblems(phone(), true), [wrong + '412 × 915、像素比 3，应为 915 × 412、像素比 3'])
  assert.equal(phoneProblems(phone({ viewport: undefined, ratio: undefined })).length, 1)
})

test('手持模式、物理、两条姿势线程、画布有一样不对就说明是哪样', () => {
  const problems = (more, size = upright) => {
    const { ratio, buffer, ...rest } = phone(more)
    return handsetProblems({ ratio, buffer, phone: rest }, size)
  }
  assert.deepEqual(problems(), [])
  assert.deepEqual(problems({ viewport: [915, 412], buffer: [1361, 612] }, sideways), [])
  const small = { viewport: [360, 800], buffer: [535, 1190] }
  assert.deepEqual(problems(small, narrow), [])
  // The usual phone is no excuse where another one was asked for, nor the reverse.
  assert.deepEqual(problems({ ...small, viewport: [412, 915] }, narrow), [
    '手机屏幕没有模拟成功：412 × 915、像素比 3，应为 360 × 800、像素比 3'
  ])
  assert.match(problems(small).join('，'), /360 × 800、像素比 3，应为 412 × 915/)
  assert.match(problems({}, sideways).join('，'), /412 × 915、像素比 3，应为 915 × 412/)
  // No graphics card is a fact for the report, not a reason to stop.
  assert.deepEqual(problems({ software: true }), [])
  for (const [more, said] of [
    [{ handset: false, physics: true }, /没有自动进入手持模式/],
    [{ handset: null, physics: true }, /这一版没有手持模式/],
    [{ physics: true }, /默认关闭物理，实际开着/],
    [{ worker: { workers: 1, error: '' } }, /姿势线程有 1 条，应为 2 条/],
    [{ worker: { workers: 0, error: '初始化失败' } }, /姿势线程出错：初始化失败.*有 0 条/],
    [{ threads: 32 }, /线程数没有模拟成功：32/],
    [{ touches: 0 }, /手机浏览器身份/],
    [{ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159.0.0.0' }, /手机浏览器身份/],
    [{ ratio: 1 }, /屏幕没有模拟成功：412 × 915、像素比 1，应为 412 × 915、像素比 3/],
    [{ viewport: [980, 2176] }, /屏幕没有模拟成功：980 × 2176、像素比 3，应为 412 × 915/],
    [{ buffer: [1361, 612] }, /画布 1361 × 612 与视口不成比例/],
    [{ buffer: [0, 0] }, /画布 0 × 0/]
  ])
    assert.match(problems(more).join('，'), said, JSON.stringify(more))
  // None of them hides another.
  const all = problems({
    ...{ viewport: [1440, 900], ratio: 1, buffer: [1440, 900], touches: 0, threads: 32 },
    ...{ handset: false, physics: true, worker: { workers: 3, error: '' } }
  }).join('\n')
  for (const said of [/手机屏幕/, /浏览器身份/, /线程数/, /手持模式/, /有 3 条，应为 2 条/, /画布/])
    assert.match(all, said)
})

// The least of a garden that the probe can watch, at 40 pictures a second.
function garden(options, enabled) {
  const calls = [],
    st = { tick: 0, x: 0, z: 0, id: '行走' }
  let t = 1000
  const q = {
    ...{ seconds: 0, auto: true, turn: 0, deedNo: 0, wins: {}, task: null },
    ...{ bowl: { left: 1, cool: 0 }, gifts: [], deeds: [], ripples: [] }
  }
  const w = {
    ...{ frames: 0, lost: 0, timeScale: 1, styleName: '绘本', control: { auto: true } },
    env: { life: { q }, air: { preset: '晴夏', season: '夏', time: '白天' } },
    scene: { traverse() {} },
    renderer: {
      info: { memory: { geometries: 9, textures: 4 }, programs: [], render: { calls: 5, triangles: 60 } },
      getContext: () => ({ drawingBufferWidth: 612, drawingBufferHeight: 1361, isContextLost: () => false })
    },
    sound: {
      graph: { ctx: { currentTime: 0 } },
      info: () => ({ context: 'running', live: true, played: 0, dropped: 0, beds: [], bytes: 0 })
    },
    kit: {
      st,
      s: {
        enabled,
        failed: false,
        self: { ticket: 0, serial: 0, count: 0, seen: new Uint32Array(8) },
        volume: () => ({ ratio: 1, min: 0.5, flipped: 0 })
      },
      pipe: {
        ...{ queue: [], pending: new Map(), jobs: [], pool: [], hits: 0, misses: 0, delay: 5 },
        info: { workers: 2, error: '' }
      }
    }
  }
  const box = vm.createContext({
    meadow: w,
    performance: { now: () => t, getEntries: () => [] },
    requestAnimationFrame: f => calls.push(f),
    addEventListener() {},
    document: { hidden: false, querySelectorAll: () => [] }
  })
  box.window = box
  vm.runInContext('(' + watchGarden + ')(' + JSON.stringify({ limit: ticketLimit, ...options }) + ')', box)
  // What a picture has no steps for is time lost.
  const frame = (gap = 25, steps = 3) => {
    t += gap
    st.tick += steps
    st.x += 0.01
    q.seconds += steps / 120
    w.lost += gap / 1000 - steps / 120
    w.sound.graph.ctx.currentTime += gap / 1000
    if (++w.frames % 100 === 0) q.turn++
    for (const f of calls.splice(0)) f(t - 4)
  }
  const cut = kind => {
    const row = box.gardenWatch.cut(kind)
    frame()
    return row
  }
  return { w, frame, cut }
}
const quiet = { count: 0, first: [] }
// `late` pictures come first: how many, milliseconds and steps for each.
async function measure(options, enabled, { act, hosts, late = [0] } = {}) {
  const g = garden(options, enabled)
  await g.cut('window')
  for (let i = 0; i < late[0]; i++) g.frame(late[1], late[2])
  for (let i = 1; i < 400; i++) {
    if (i === 390) act?.(g.w)
    g.frame()
  }
  const raw = JSON.parse(JSON.stringify(await g.cut(null))),
    wall = raw.to - raw.from
  return digest(
    { ...raw, wall },
    {
      ...{ run: '甲', game: 'a'.repeat(64), n: 1, afterEvidence: false, node: wall / 1000 },
      hosts: { mean: 30, peak: 55, own: 12, free: 9000, page: 0.5, gpu: 0.12, ...hosts },
      resources: { heap: 50, buffers: 130, domNodes: 430, listeners: 114 },
      issues: { errors: quiet, remote: quiet }
    }
  )
}
const run = (windows, more = {}) => ({
  ...{ schema, id: '甲', state: 'complete', reason: '', pid: process.pid },
  started: '2026-01-01T00:00:00Z',
  updated: '2026-01-01T00:10:00Z',
  ended: '2026-01-01T00:10:00Z',
  plan: { minutes: 1, window: 10, windows: windows.length, browser: 'chrome', width: 1440, height: 900 },
  game: { name: '活动场.html', sha256: 'a'.repeat(64), after: 'a'.repeat(64), version: '0.6.0' },
  ...more
})
const held = (windows, more = {}) => {
  const { ratio, buffer, ...rest } = phone()
  return run(windows, {
    plan: { ...run(windows).plan, ...upright, handset: true },
    page: { ratio, buffer, auto: true, plain: true, phone: rest },
    ...more
  })
}
const check = (run, windows, id) => judge(run, windows, []).checks.find(c => c.id === id)

test('手持默认关物理不算异常，中途打开才算，桌面的判定照旧', async () => {
  const off = await measure({ soft: false }, false)
  assert.deepEqual(off.issues.odd, {})
  assert.equal(check(held([off]), [off], 'life').level, 'ok')
  assert.deepEqual([off.solver.workers, off.scene.view], [2, [612, 1361]])
  const { level, value, note } = check(held([off]), [off], 'counter')
  assert.deepEqual([level, value], ['none', '还没跑到'])
  assert.match(note, /手持默认关着物理.*没有结论/)
  assert.equal(check(held([off]), [off], 'solver').value, '手持默认关着')

  const lifted = await measure({ soft: false }, false, { act: w => (w.kit.s.enabled = true) })
  assert.deepEqual(lifted.issues.odd, { 打开物理: 11 })
  assert.equal(check(held([lifted]), [lifted], 'life').level, 'bad')

  // Without the option, as the desktop has always been watched.
  const desk = await measure({}, true)
  assert.deepEqual(desk.issues.odd, {})
  assert.equal(check(run([desk]), [desk], 'solver').value, '正常')
  const plain = await measure({}, true, { act: w => (w.kit.s.enabled = false) })
  assert.deepEqual(plain.issues.odd, { 关闭物理: 11 })
  assert.equal(check(run([plain]), [plain], 'life').level, 'bad')
})

test('每秒与每 120 步的处理器用时由已有窗口换算，按时长加权，没有读数就不给', () => {
  const window = (seconds, ticks, page, gpu) => ({ clock: { page: seconds, ticks }, host: { page, gpu } })
  assert.deepEqual(processorCost([window(30, 3600, 0.52, 0.1)]), {
    seconds: 30,
    steps: 3600,
    perSecond: { page: 520, gpu: 100 },
    per120Steps: { page: 520, gpu: 100 }
  })
  // Half of the garden's time was dropped, so each of its seconds cost twice.
  const late = processorCost([window(30, 1800, 0.9, 0.2)])
  assert.deepEqual([late.perSecond.page, late.per120Steps.page, late.per120Steps.gpu], [900, 1800, 400])
  const both = processorCost([window(30, 3600, 1, 0), window(10, 1200, 2, 0.4), window(60, 7200, null, null)])
  assert.deepEqual([both.seconds, both.steps, both.perSecond], [40, 4800, { page: 1250, gpu: 100 }])
  assert.deepEqual(processorCost([window(30, 0, 1, 1)]).per120Steps, { page: null, gpu: null })
  assert.equal(processorCost([]), null)
  assert.equal(processorCost([{ clock: { page: 30, ticks: 3600 }, host: { mean: 60 } }]), null, '1 版数据')
})

const visible = html => html.replace(/<(script|style)>.*?<\/\1>/gs, '')
test('报告开头写明不是真机，处理器用时看得见，软件绘制照实说', async () => {
  const w = await measure({ soft: false }, false)
  const html = visible(renderRun(held([w]), [w], [])),
    top = html.slice(0, html.indexOf('<dl class="cards">'))
  assert.match(top, /桌面浏览器模拟触屏，不是真机.*不能当作手机的帧率、CPU 或 GPU/)
  assert.match(top, /手持模式由网页按设备自动开启，物理关着，姿势线程 2 条就绪，网页看到 8 线程/)
  assert.match(top, /画布 612 × 1361，没有发现软件绘制/)
  assert.match(html, /<h2>处理器用时.*每秒 500 毫秒，每 120 步 500 毫秒.*每秒 120 毫秒，每 120 步 120 毫秒/s)
  assert.match(html, /占用这台电脑处理器的时间，显卡进程这一项也不是显卡工作的时间/)
  assert.doesNotMatch(html, /undefined|NaN|null|Infinity|平时就占 1 核以上/)

  const slow = held([w])
  slow.page.phone.software = true
  assert.match(renderRun(slow, [w], []), /软件绘制，画面的开销也落在处理器上/)

  // It broke off before the page could be asked, or because of the answer.
  const lost = visible(renderRun(held([], { state: 'failed', reason: '打不开', page: undefined }), [], []))
  assert.match(lost, /不是真机/)
  assert.doesNotMatch(lost, /开始时读到|处理器用时<|undefined|NaN|null/)
  const wrong = held([], { state: 'failed', reason: '手机环境没有生效' })
  Object.assign(wrong.page.phone, { handset: false, physics: true })
  assert.match(renderRun(wrong, [], []), /手持模式没有开启，物理开着/)
})

const open = '，2 项没有结论' // the counter and the memory, on every short run
const jam = { late: [125, 162, 6] },
  jammed = '超过 50 毫秒的长帧 125 次，丢时 14 秒，1 项需看' + open
test('标题在有需看的项时不说没有异常，长帧和丢时直接给数字', async () => {
  const say = async (options, said, more) => {
    const w = await measure({}, true, options),
      row = run([w], more),
      result = judge(row, [w], [])
    assert.equal(headline(row, result), said)
    return result.checks
  }
  const mute = w => {
    const info = w.sound.info()
    w.sound.info = () => ({ ...info, live: false })
  }
  const harden = w => (w.kit.s.enabled = false)
  const both = w => {
    harden(w)
    mute(w)
  }

  const checks = await say(jam, '跑完，' + jammed)
  const { level, value, note } = checks.find(c => c.id === 'frames')
  assert.deepEqual([level, value], ['look', '125 次超过 50 毫秒'])
  assert.match(note, /^其中 125 次超过 100 毫秒，丢时 14 秒/)
  assert.ok(
    checks.every(c => c.level !== 'bad'),
    '退出码看的是有没有 bad，不能因此改变'
  )
  // Other work on the machine explains nothing away.
  await say({ ...jam, hosts: { mean: 99, peak: 100, own: 8 } }, '跑完，' + jammed)

  // One without the other, and neither of them.
  await say({ late: [3, 75, 9] }, '跑完，超过 50 毫秒的长帧 3 次，1 项需看' + open)
  await say({ late: [4, 45, 3] }, '跑完，丢时 0.08 秒，1 项需看' + open)
  await say({ act: mute }, '跑完，1 项需看' + open)
  await say({ ...jam, act: mute }, '跑完，' + jammed.replace('1 项需看', '2 项需看'))

  // What is wrong still comes first, and hides none of the rest.
  await say({ act: harden }, '跑完，1 项异常' + open)
  await say({ ...jam, act: harden }, '跑完，1 项异常，' + jammed)
  await say({ act: both }, '跑完，1 项异常，1 项需看' + open)

  await say({}, '跑完，没有异常' + open)
  await say(jam, '中断，' + jammed.replace('2 项没有', '3 项没有'), { state: 'interrupted' })
  // The checks alone will do. Then there are no figures, and still no all-clear.
  assert.equal(headline(run([]), { checks }), '跑完，1 项需看' + open)
  assert.equal(headline(run([]), { checks: [{ level: 'ok' }] }), '跑完，没有异常')
  assert.equal(headline(run([]), judge(run([]), [], [])), '跑完，没有检查点')
})

test('旧运行重出时网页和控制台都换成新标题，磁盘上的数据和当时的标题不动', async () => {
  const w = await measure({}, true, jam),
    // Version 1 knew neither single processes nor the bowl frame by frame.
    first = { ...w, schema: 1, host: { mean: 60, peak: 100, own: 12, free: 9000 }, food: undefined },
    was = '跑完，没有异常，1 项需看' + open,
    said = '跑完，' + jammed
  // Counted in full, though only the first sixty are listed.
  assert.deepEqual([w.frames.over[50], w.frames.long.length], [125, 60])
  for (const window of [w, first])
    await temporary('endurance', folder => {
      const files = [path.join(folder, 'run.json'), path.join(folder, 'windows', '0001.json')],
        read = () => files.map(f => fs.readFileSync(f, 'utf8'))
      put(files[0], compact(run([window], { schema: window.schema, verdict: { headline: was } })))
      put(files[1], compact(window))
      const before = read(),
        result = rerender(folder),
        [, title] = fs.readFileSync(result.file, 'utf8').match(/<h1 class="look">(.*?)<\/h1>/)
      assert.deepEqual([title, headline(result.run, result)], [said, said])
      // And as it is typed.
      const { status, stdout } = spawnSync(
        process.execPath,
        ['tools/qa/endurance/run.mjs', '--report', folder],
        { encoding: 'utf8' }
      )
      assert.deepEqual([status, stdout.startsWith(said + ' ')], [0, true], stdout)
      assert.deepEqual(read(), before)
    })
})

test('没有新字段的旧运行照常重出，桌面报告不提手机，两种都可从磁盘读回', async () => {
  const desk = await measure({}, true),
    hand = await measure({ soft: false }, false),
    old = structuredClone(desk)
  // Version 1 kept no readings of single processes.
  old.schema = 1
  delete old.host.page
  delete old.host.gpu
  const cases = [
    [run([desk]), desk, /每 120 步 500 毫秒/, /不是真机|模拟手机/],
    [run([old], { schema: 1 }), old, /跑完/, /不是真机|处理器用时<|每 120 步 \d/],
    [held([hand]), hand, /不是真机/, /平时就占 1 核以上/]
  ]
  for (const [row, window, shows, hides] of cases)
    await temporary('endurance', folder => {
      put(path.join(folder, 'run.json'), compact(row))
      put(path.join(folder, 'windows', '0001.json'), compact(window))
      const { file, checks } = rerender(folder),
        html = visible(fs.readFileSync(file, 'utf8'))
      assert.ok(checks.every(c => c.level !== 'bad'))
      assert.match(html, shows)
      assert.doesNotMatch(html, hides)
      assert.doesNotMatch(html, /undefined|NaN|null|Infinity/)
    })
})
