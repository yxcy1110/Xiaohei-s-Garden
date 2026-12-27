// Sound on the page people really open: silence before the first real touch,
// one context for good, quiet when nobody listens, nothing told twice, and a
// mix that never clips. Levels are read from the page's own graph.
// node tests/browser/sound.mjs [result.json]
/* global made, asked, heard, level */
import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdir, page as entry, report as resultPath, writeJson } from '#tools/lib/paths.mjs'
import { capture, launch, monitor } from '#tools/qa/browser.mjs'
import { screenshot } from '#tools/qa/evidence.mjs'
import { showHints } from '#tests/support/hints.mjs'

const report = {}
const say = (name, value) => console.log(name, JSON.stringify((report[name] = value)))
const b = await launch()

// Counts what a page must not do on its own.
function guard() {
  window.made = 0
  window.asked = 0
  const Real = window.AudioContext
  window.AudioContext = class extends Real {
    constructor(...a) {
      super(...a)
      window.made++
    }
  }
  if (navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = () => {
      window.asked++
      return Promise.reject(Error('不应请求麦克风'))
    }
}
// Runs in the page: a meter behind the last gain, and a list of what started.
function meter() {
  const { ctx, mixer } = meadow.sound.graph,
    eye = ctx.createAnalyser(),
    data = new Float32Array((eye.fftSize = 4096))
  mixer.door.connect(eye)
  window.level = () => {
    eye.getFloatTimeDomainData(data)
    return Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length)
  }
  window.heard = []
  meadow.sound.listen(id => heard.push(id))
}
const url = pathToFileURL(entry('game'))
async function visit(context, query = '') {
  const p = await context.newPage()
  const seen = monitor(p)
  url.search = query
  await p.goto(url.href)
  await p.waitForSelector('#stage[data-ready=true]')
  return { p, ...seen }
}
const info = p => p.evaluate(() => meadow.sound.info())
const loud = p => p.waitForFunction(() => meadow.sound.live && level() > 2e-5)
async function quiet(p, name) {
  await p.waitForTimeout(650)
  const state = await p.evaluate(() => ({ ...meadow.sound.info(), level: level() }))
  assert.ok(!state.live && state.context !== 'running', name + ' ' + JSON.stringify(state))
  return state
}
const foley = list => list.filter(id => !['山雀', '麻雀', '画眉', '竹碰', '檐滴'].includes(id))

try {
  const context = await b.newContext({ viewport: { width: 1280, height: 800 }, offline: true })
  await context.addInitScript(guard)
  const { p, errors, remote } = await visit(context)
  const snap = async name =>
    capture(name) && screenshot(p, { path: path.join(mkdir(resultPath('screens', 'sound')), name + '.png') })

  // ---- unlocking ----------------------------------------------------------
  await p.waitForTimeout(500)
  await p.evaluate(() => {
    for (const id of ['pointerdown', 'pointerup'])
      document.body.dispatchEvent(new PointerEvent(id, { bubbles: true }))
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, code: 'F9', key: 'F9' }))
  })
  assert.equal(await p.evaluate(() => made), 0, '脚本事件不能解锁')
  assert.equal((await info(p)).context, 'none')
  const threads = p.workers().length
  const start = Date.now()
  await p.mouse.click(640, 140)
  await p.waitForFunction(() => meadow.sound.info().sounds === 64)
  const ready = Date.now() - start
  await p.evaluate(meter)
  await loud(p)
  const first = await info(p)
  assert.equal(first.source, 'worker')
  assert.ok(first.bytes < 16.5 * 2 ** 20)
  await p.waitForTimeout(100)
  assert.equal(p.workers().length, threads, '合成线程用完即退')
  say('解锁', {
    备齐毫秒: ready,
    样本兆字节: +(first.bytes / 2 ** 20).toFixed(1),
    新增常驻线程: p.workers().length - threads
  })

  // ---- quiet and back -------------------------------------------------------
  await p.locator('#soundButton').click()
  assert.equal(await p.locator('#soundButton').getAttribute('aria-checked'), 'false')
  await quiet(p, '静音')
  await snap('静音')
  await p.locator('#soundButton').click()
  await loud(p)
  const fire = (target, id) =>
    p.evaluate(([t, e]) => (t === 'window' ? window : document).dispatchEvent(new Event(e)), [target, id])
  await fire('window', 'blur')
  await quiet(p, '失焦')
  await fire('window', 'focus')
  await loud(p)
  await p.evaluate(() => Object.defineProperty(document, 'hidden', { value: true, configurable: true }))
  await fire('document', 'visibilitychange')
  await quiet(p, '后台')
  await p.evaluate(() => delete document.hidden)
  await fire('document', 'visibilitychange')
  await loud(p)
  await p.evaluate(() => meadow.ui.photo(true))
  await p.waitForTimeout(150)
  assert.ok((await info(p)).live, '摄影模式照常有声')
  await p.evaluate(() => meadow.ui.freeze(true))
  await quiet(p, '定格')
  await p.evaluate(() => meadow.ui.photo(false))
  await loud(p)
  await p.evaluate(() => (meadow.paused = true))
  await quiet(p, '暂停')
  await p.evaluate(() => {
    meadow.paused = false
    meadow.clearClock()
  })
  await loud(p)
  assert.equal(await p.evaluate(() => made), 1, '始终只有一个音频上下文')
  say('安静与恢复', ['静音', '失焦', '后台', '定格', '暂停'])

  // ---- once is once -----------------------------------------------------------
  const once = await p.evaluate(async () => {
    const { sound, kit } = meadow,
      { x, y, z } = kit.g.o,
      out = {}
    const played = () => sound.info().played
    let n = played()
    out.keyed = [
      sound.cue('拨球', x, y, z, 1, 0, '测试-1'),
      sound.cue('拨球', x, y, z, 1, 0, '测试-1'),
      played() - n
    ]
    meadow.timeScale = 0
    await new Promise(f => setTimeout(f, 120))
    heard.length = 0
    for (let i = 0; i < 40; i++) meadow.flush()
    out.redraw = heard.slice()
    // Forty wishes at once: the row stays inside its size and drops the rest.
    n = sound.info().dropped
    for (const id of [
      '步草',
      '步石',
      '步土',
      '步沙',
      '步雪',
      '步水',
      '落草',
      '落石',
      '落土',
      '落沙',
      '落雪',
      '弹球',
      '羽毛',
      '纸团',
      '响豆',
      '鱼干',
      '咀嚼',
      '舔水',
      '入水',
      '划水',
      '摇枝',
      '落雪团',
      '抖水',
      '踏叶',
      '铜钱',
      '铜钱散',
      '铜钱翻',
      '铜钱叠',
      '入洞',
      '出洞'
    ])
      sound.cue(id, x, y, z, 1)
    out.busy = sound.info().busy
    out.dropped = sound.info().dropped - n
    out.voiceStillFits = ((heard.length = 0), sound.cue('受惊', x, y + 1, z, 1))
    return out
  })
  assert.deepEqual(once.keyed, [true, false, 1])
  assert.deepEqual(foley(once.redraw), [])
  assert.ok(once.busy <= 18 && once.dropped > 5 && once.voiceStillFits, JSON.stringify(once))
  // A reset cuts what still rings and tells nothing of the way there.
  const cut = await p.evaluate(async () => {
    const { mixer, ctx } = meadow.sound.graph
    heard.length = 0
    meadow.kit.reset(3)
    meadow.flush()
    const until = Math.max(...mixer.row.map(c => c.until)) - ctx.currentTime
    return { until, heard: heard.slice() }
  })
  assert.ok(cut.until < 0.12, '复位后仍有余声 ' + cut.until)
  assert.deepEqual(foley(cut.heard), [])
  say('去重与并发', { 同时发声: once.busy, 舍弃: once.dropped, 复位余声秒: +cut.until.toFixed(3) })

  // ---- replays ------------------------------------------------------------------
  const replay = await p.evaluate(async () => {
    const wait = ms => new Promise(f => setTimeout(f, ms)),
      { tape, control } = meadow
    control.change('手动带路')
    meadow.timeScale = 1
    meadow.clearClock()
    meadow.kit.reset(0)
    tape.record()
    meadow.kit.d.request('跳跃')
    await wait(2300)
    tape.stop(false)
    const steps = tape.run.steps
    const lands = () => heard.filter(id => id.startsWith('落') && id !== '落雪团').length,
      out = { steps, seeks: [], plays: [] }
    for (let i = 0; i < 2; i++) {
      heard.length = 0
      tape.play()
      await wait((steps / 120) * 1000 + 350)
      out.plays.push(lands())
      tape.stop(false)
    }
    tape.play()
    for (const share of [0.95, 0.1, 0.9]) {
      heard.length = 0
      await tape.seek(steps * share)
      await wait(80)
      out.seeks.push(heard.length)
    }
    tape.stop(false)
    control.change('自主活动')
    return out
  })
  assert.deepEqual(replay.plays, [1, 1], '每次播放一声着地')
  assert.deepEqual(replay.seeks, [0, 0, 0], '拖轴不补播')
  say('回放', replay)

  // ---- settings, by hand ---------------------------------------------------------
  await loud(p)
  await p.locator('#tuneButton').click()
  const voice = p.locator('[data-sound=voice]')
  await voice.scrollIntoViewIfNeeded()
  await voice.focus()
  for (let i = 0; i < 5; i++) await p.keyboard.press('ArrowLeft')
  assert.equal(await voice.inputValue(), '75')
  await snap('设置')
  await p.locator('[data-sound=on]').click()
  assert.equal(await p.locator('#soundButton').getAttribute('aria-checked'), 'false')
  assert.equal(await p.evaluate(() => meadow.control.mode), '自主活动', '调音量不影响带路')
  await p.locator('#close').click()

  // Remembered, and a muted visit never opens the device.
  await p.reload()
  await p.waitForSelector('#stage[data-ready=true]')
  await p.mouse.click(640, 140)
  await p.waitForTimeout(300)
  const again = await p.evaluate(() => ({ made, asked, ...meadow.sound.prefs }))
  assert.deepEqual([again.made, again.asked, again.on, again.voice], [0, 0, false, 75])
  await p.locator('#soundButton').click()
  await p.waitForFunction(() => meadow.sound.info().sounds === 64)
  assert.ok((await info(p)).live)
  say('记忆', { 静音访问未创建上下文: true, 小猫音量: again.voice })

  // ---- small screens -----------------------------------------------------------------
  const layouts = []
  // With everything on the page that may take room there.
  await showHints(p)
  for (const mode of ['自主活动', '手动带路']) {
    await p.evaluate(m => meadow.control.change(m), mode)
    for (const [width, height] of [
      [390, 844],
      [375, 667],
      [360, 740],
      [320, 640],
      [760, 360],
      [1280, 800]
    ]) {
      await p.setViewportSize({ width, height })
      await p.waitForTimeout(120)
      const found = await p.evaluate(() => {
        const box = s => document.querySelector(s)?.getBoundingClientRect()
        const buttons = [...document.querySelectorAll('.tools button')].filter(el => el.offsetWidth),
          rects = buttons.map(el => el.getBoundingClientRect()),
          others = ['#nametag', '#placebar', '.tray', '#stick', '#dock']
            .filter(s => document.querySelector(s)?.offsetWidth)
            .map(s => [s, box(s)])
        const hit = (a, o) =>
          a.left < o.right - 0.5 && o.left < a.right - 0.5 && a.top < o.bottom - 0.5 && o.top < a.bottom - 0.5
        const clash = []
        rects.forEach((a, i) => {
          if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight)
            clash.push(buttons[i].id + ' 出界')
          rects.forEach((o, j) => i < j && hit(a, o) && clash.push(buttons[i].id + ' × ' + buttons[j].id))
          for (const [name, o] of others) if (hit(a, o)) clash.push(buttons[i].id + ' × ' + name)
        })
        const s = box('#soundButton')
        return {
          clash,
          size: [Math.round(s.width), Math.round(s.height)],
          dx: document.documentElement.scrollWidth - innerWidth
        }
      })
      await snap(mode + ' · ' + width)
      assert.deepEqual([found.clash, found.dx], [[], 0], mode + ' ' + width + '×' + height)
      layouts.push([mode, width, height, ...found.size])
    }
  }
  say('窄屏', layouts)

  // ---- the mix, rendered offline -------------------------------------------------------
  const mix = await p.evaluate(async () => {
    const { Mixer } = await import('kitten/game/audio/mixer.mjs'),
      { sounds, renderSound, looped } = await import('kitten/game/audio/catalog.mjs'),
      { balance, linear } = await import('kitten/game/audio/balance.mjs')
    const rate = 32000,
      db = v => +(20 * Math.log10(v + 1e-9)).toFixed(1)
    const full = { master: 100, voice: 100, foley: 100, nature: 100 }
    async function render(seconds, plan, volumes = full) {
      const ctx = new OfflineAudioContext(2, seconds * rate, rate),
        m = new Mixer(ctx)
      const buffer = (id, take = 0) => {
        const wave = renderSound(id, take),
          a = ctx.createBuffer(1, wave.length, rate)
        a.copyToChannel(wave, 0)
        return a
      }
      m.volumes(volumes, 0.001)
      m.shut(false)
      plan(m, buffer, ctx)
      const out = await ctx.startRendering(),
        l = out.getChannelData(0),
        r = out.getChannelData(1)
      return { l, r }
    }
    const measure = ({ l, r }, from = 0, to = l.length) => {
      let peak = 0,
        sum = 0,
        jump = 0,
        finite = true
      for (let i = from; i < to; i++) {
        finite &&= Number.isFinite(l[i] + r[i])
        peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]))
        sum += (l[i] * l[i] + r[i] * r[i]) / 2
        if (i > from) jump = Math.max(jump, Math.abs(l[i] - l[i - 1]), Math.abs(r[i] - r[i - 1]))
      }
      return { peak: +peak.toFixed(3), rms: db(Math.sqrt(sum / (to - from))), jump: +jump.toFixed(4), finite }
    }
    const row = id => ({ group: balance[id][0], gain: linear(balance[id][1]), rank: 3 })
    const out = {}
    // Every loud thing in the garden in the same instant, all sliders up.
    const loudest = [...sounds.keys()]
      .filter(id => !looped.has(id))
      .sort((a, b) => balance[b][1] - balance[a][1])
      .slice(0, 18)
    out.crowd = measure(
      await render(2, (m, buffer) => {
        for (const id of loudest) m.play(buffer(id), row(id))
        for (const id of looped) m.bed(id, buffer(id), balance[id][0], linear(balance[id][1]), 0, 9000)
      })
    )
    // One call at the usual volumes, and the brook alone at its bank.
    const usual = { master: 80, voice: 80, foley: 80, nature: 75 }
    const call = await render(
      1.5,
      (m, buffer) => m.play(buffer('开饭'), { ...row('开饭'), delay: 0.05 }),
      usual
    )
    out.call = measure(call, 0.1 * rate, 0.6 * rate)
    const brook = await render(
      4,
      (m, buffer) => m.bed('溪流', buffer('溪流'), 'nature', linear(balance.溪流[1]), 0, 12000),
      usual
    )
    out.brook = measure(brook, 2 * rate)
    const stack = await render(
      1.5,
      (m, buffer) => m.play(buffer('铜钱叠'), { ...row('铜钱叠'), delay: 0.05 }),
      usual
    )
    out.stack = measure(stack, 0.1 * rate, 0.6 * rate)
    // Closing the door in the middle of a sound must not click.
    const calm = await render(3, (m, buffer) => m.bed('溪流', buffer('溪流'), 'nature', 0.4, 0, 12000))
    const shut = await render(3, (m, buffer, ctx) => {
      m.bed('溪流', buffer('溪流'), 'nature', 0.4, 0, 12000)
      ctx.suspend(1.5).then(() => {
        m.shut(true)
        m.clear()
        ctx.resume()
      })
    })
    out.before = measure(calm, 1.3 * rate, 1.7 * rate)
    out.door = measure(shut, 1.3 * rate, 1.7 * rate)
    out.after = measure(shut, 2.2 * rate)
    // A cleared one-shot fades within a tenth of a second.
    const gone = await render(1.5, (m, buffer, ctx) => {
      m.play(buffer('入水'), row('入水'))
      ctx.suspend(0.2).then(() => {
        m.clear()
        ctx.resume()
      })
    })
    out.cleared = measure(gone, 0.75 * rate)
    // A second reset must not push the first stop past channel reuse.
    // Give that same channel silence and check the dry output for its old signal.
    let reused = false
    const swapped = await render(0.4, (m, buffer, ctx) => {
      const signal = ctx.createBuffer(1, rate, rate)
      signal.getChannelData(0).fill(0.02)
      m.play(signal, { group: 'nature' })
      for (const t of [0.05, 0.09, 0.13])
        ctx.suspend(t).then(() => {
          m.clear()
          ctx.resume()
        })
      ctx.suspend(0.17).then(() => {
        const silence = ctx.createBuffer(1, rate, rate)
        m.play(silence, { group: 'nature' })
        reused = m.row[0].source?.buffer === silence
        ctx.resume()
      })
    })
    if (!reused) throw Error('清除后原声道未按时释放')
    out.original = measure(swapped, 0.025 * rate, 0.045 * rate)
    out.fading = measure(swapped, 0.075 * rate, 0.085 * rate)
    out.reused = measure(swapped, 0.19 * rate, 0.215 * rate)
    return out
  })
  for (const [name, m] of Object.entries(mix)) assert.ok(m.finite, name)
  assert.ok(mix.crowd.peak < 0.98, '最拥挤时峰值 ' + mix.crowd.peak)
  assert.ok(
    mix.call.rms > -30 && mix.call.rms < -14 && mix.call.peak < 0.7,
    '叫声 ' + JSON.stringify(mix.call)
  )
  assert.ok(mix.brook.rms > -42 && mix.brook.rms < -26, '溪声 ' + JSON.stringify(mix.brook))
  assert.ok(mix.stack.rms < mix.call.rms - 8, '铜钱叠不能盖过猫 ' + JSON.stringify(mix.stack))
  assert.ok(mix.door.jump <= mix.before.jump * 1.25, '关门爆音 ' + mix.door.jump)
  assert.ok(mix.after.rms < -80 && mix.cleared.rms < -55, JSON.stringify([mix.after, mix.cleared]))
  assert.ok(
    mix.original.rms > -60 && mix.fading.rms < mix.original.rms && mix.fading.rms > -80,
    JSON.stringify([mix.original, mix.fading])
  )
  assert.ok(mix.reused.rms < -100, JSON.stringify(mix.reused))
  say('离线混音', mix)
  assert.equal(await p.evaluate(() => asked), 0)
  assert.deepEqual([errors, remote], [[], []])
  await p.close()

  // ---- without Web Audio, and without threads -------------------------------------------
  const bare = await b.newContext({ viewport: { width: 800, height: 600 }, offline: true })
  await bare.addInitScript(() => {
    delete window.AudioContext
    delete window.webkitAudioContext
  })
  const plain = await visit(bare)
  await plain.p.mouse.click(400, 120)
  await plain.p.waitForFunction(() => meadow.frames > 20)
  assert.equal(await plain.p.locator('#soundButton').isVisible(), false)
  assert.equal((await info(plain.p)).context, 'none')
  await plain.p.locator('#tuneButton').click()
  assert.ok((await plain.p.locator('[data-mount=sound]').innerText()).includes('不能播放'))
  const byHand = await plain.p.evaluate(async () => {
    const { Bank } = await import('kitten/game/audio/bank.mjs')
    const bank = new Bank({ createBuffer: (n, length) => ({ length, copyToChannel() {} }) })
    bank.byHand()
    await bank.ready
    return [bank.source, bank.waves.size]
  })
  assert.deepEqual(byHand, ['page', 64])
  assert.deepEqual([plain.errors, plain.remote], [[], []])
  say('缺少条件时', { 无音频仍可玩: true, 无线程时样本: byHand[1] })
  if (process.argv[2]) writeJson(process.argv[2], report)
} finally {
  await b.close()
}
