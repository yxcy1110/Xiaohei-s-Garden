// node tests/render/frames/character.mjs --baseline /path/to/old-garden.html
// Add --act 连环拍 to time a complete garden action on the stone bridge.
// Same inputs, number of draws and physics steps in each build, with the
// real pose workers. Use threads.mjs separately for uncapped live frame times.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { TICKS_PER_FRAME } from '#core/time.mjs'
import { fileHash, isMain, page, report, resolve, writeJson } from '#tools/lib/paths.mjs'
import { loadClip } from '#tools/build/content.mjs'
import { launch, monitor } from '#tools/qa/browser.mjs'
import { costOf, look } from '../mobile/cost.mjs'
import { locales } from '#game/world/terrain/terrain.mjs'

export function installRoute({ x, z, act, disableLens }) {
  const w = window.meadow,
    k = w.kit,
    gl = w.renderer.getContext()
  if (disableLens) w.graphics.setDepthOfField?.(false)
  let hidden = document.hidden ? 1 : 0
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hidden++
  })
  async function ready() {
    const start = performance.now()
    do {
      await new Promise(requestAnimationFrame)
      if (performance.now() - start > 10000) throw Error('姿态线程没有就绪')
    } while (k.pipe.readySteps < 3)
  }
  const state = () => ({
    steps: k.st.tick,
    physics: k.s.enabled,
    workers: k.pipe.info,
    hidden,
    buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
    style: w.styleName,
    depthOfField: !!w.depthOfField,
    constraints: !!k.s.constraints,
    binding: !!k.s.binding,
    failed: k.s.failed
  })
  async function setup() {
    w.ui.go(act ? 3 : 0)
    w.ui.say('')
    if (!w.env.air.change({ preset: '晴夏', time: '白天', cycle: false, season: '随天气' }, true))
      throw Error('天色设置失败')
    w.paused = false
    w.flush()
    await ready()
    // Fill the pose queue without charging the first frame for the handoff.
    w.step(k.pipe.delay, {})
    await ready()
    return state()
  }
  async function sample(frames) {
    const pixel = new Uint8Array(4),
      actions = []
    const dt = 3 / 120
    if (act && !k.d.request(act)) throw Error('无法播放 ' + act)
    for (let i = 0; i < frames; i++) {
      await ready()
      // Replan on the way to the quay, take over by hand and jump.
      if (!act && (i === 14 || i === 27 || i === 39)) k.d.point(x + 0.003 * (i - 14), z, true)
      if (!act && i === 55) k.d.request('跳跃')
      const move = act || i < 45 || i > 88 ? {} : { x: 0.3, z: -1, fast: true }
      w.step(2, move)
      w.cat.mark()
      w.step(1, move)
      w.input.update(dt)
      w.finder.update(dt)
      w.fx.update(dt)
      w.sound.hear(dt)
      w.draw(dt, false, 0.5)
      w.ui.refresh(false)
      if (actions.at(-1) !== k.st.id) actions.push(k.st.id)
    }
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
    await ready()
    return { after: state(), actions, x: k.st.x, z: k.st.z, glError: gl.getError() }
  }
  window.characterRoute = { sample, setup }
}

async function run({ baseline, file, out, warmups, act, 'no-lens': disableLens }) {
  assert.ok(Number.isSafeInteger(warmups) && warmups >= 1)
  // Four extra draws include the pose queue and the return to standing.
  const frames = act ? Math.ceil((loadClip('game', act).end * TICKS_PER_FRAME) / 3) + 4 : 100,
    viewport = { width: 1536, height: 900 },
    rows = [],
    browsers = [],
    visits = {}
  try {
    // Only one page advances at a time. Separate processes give each build
    // its own counters even if the idle tab is busy collecting garbage.
    for (const [version, html] of Object.entries({ baseline, current: file })) {
      if (!html) continue
      const hash = fileHash(html)
      const browser = await launch()
      browsers.push(browser)
      const host = await browser.newBrowserCDPSession()
      const p = await browser.newPage({ offline: true, viewport })
      const { errors, remote } = monitor(p)
      const url = pathToFileURL(resolve(html))
      url.search = 'test=1'
      await p.goto(url.href)
      await p.waitForSelector('#stage[data-ready=true]', { timeout: 60000 })
      await p.evaluate(installRoute, { ...locales.find(v => v.id === 'bend'), act, disableLens })
      const tab = await p.context().newCDPSession(p)
      await tab.send('Performance.enable', { timeDomain: 'threadTicks' })
      visits[version] = async (warm = false) => {
        const before = await p.evaluate(() => window.characterRoute.setup())
        const from = await look(host, tab)
        const r = await p.evaluate(n => window.characterRoute.sample(n), frames)
        const to = await look(host, tab)
        const { after } = r
        const cost = costOf({ from: { ...from, tick: before.steps }, to: { ...to, tick: after.steps } })
        assert.deepEqual([...errors, ...remote], [])
        assert.ok(
          before.physics &&
            after.physics &&
            !after.hidden &&
            !after.failed &&
            !r.glError &&
            !after.workers.error
        )
        assert.ok(after.workers.workers > 0)
        if (disableLens) assert.equal(after.depthOfField, false)
        if (act) assert.ok(r.actions.includes(act), r.actions.join(' → '))
        assert.equal(cost.steps, frames * 3)
        assert.equal(after.workers.late, before.workers.late)
        assert.ok(!cost.gone.length && !cost.skipped && cost.milliseconds.main != null)
        if (warm) return
        if (rows.length) {
          const previous = rows.at(-1)
          assert.deepEqual(
            [r.actions, r.x, r.z, after.buffer],
            [previous.actions, previous.x, previous.z, previous.after.buffer]
          )
        }
        rows.push({ version, hash, browser: browser.version(), before, ...r, cost })
        console.log(
          version,
          ...['main', 'threads', 'gpu', 'total'].map(key => (cost.milliseconds[key] / frames).toFixed(2)),
          cost.host.crowded ? 'busy' : ''
        )
      }
      // The background pose threads often tier up after several hundred frames.
      for (let i = 0; i < warmups; i++) await visits[version](true)
    }
    console.log('ms/frame    main  other-page  GPU-process-CPU  whole-browser')
    for (const version of baseline ? 'abba' + 'baab' : 'bbbb')
      await visits[version === 'a' ? 'baseline' : 'current']()
    console.log(writeJson(out, { viewport, frames, warmups, act, rows }))
  } finally {
    for (const browser of browsers) await browser.close()
  }
}
if (isMain(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      baseline: { type: 'string' },
      act: { type: 'string' },
      'no-lens': { type: 'boolean' },
      warmups: { type: 'string', default: '3' },
      file: { type: 'string', default: page('game') },
      out: { type: 'string', default: report('render', 'character-cpu.json') }
    }
  })
  await run({ ...values, warmups: Number(values.warmups) })
}
