import { report as resultPath, mkdir, page } from '#tools/lib/paths.mjs'
const folder = mkdir(resultPath('render'))
// Interactive frame timings. Run with no other rendering benchmark active.
// Twelve fixed places first, comparable since 0.4, then the page as it is
// opened by a double click, with the kitten on its own.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import { HZ } from '#core/time.mjs'
import { profiles } from '#game/world/lighting/quality.mjs'
import { launch, monitor, open } from '#tools/qa/browser.mjs'
const file = process.argv[2] || folder + '/图形耗时.json'
const width = +(process.argv[3] || 1536),
  height = +(process.argv[4] || 900)
const duration = +(process.argv[5] || 3800)

// Real pointers and keys on the shipping page, in a browser of its own. The
// gaps are taken from one loop that starts right after the first picture.
async function visit() {
  const b = await launch()
  try {
    const p = await b.newPage({ viewport: { width, height }, offline: true })
    const { errors, remote } = monitor(p)
    await p.goto(pathToFileURL(page('game')).href)
    await p.waitForSelector('#stage[data-ready=true]')
    await p.evaluate(() => {
      const pace = (window.__pace = { gaps: [], last: 0, sent: [] })
      // Fired only once the garden has accepted the toy. What lies there later
      // proves nothing, the kitten may have eaten it or carried it off.
      document.addEventListener('offersent', e => pace.sent.push(e.detail.kind))
      requestAnimationFrame(function tick() {
        const now = performance.now()
        if (pace.last) pace.gaps.push(now - pace.last)
        pace.last = now
        requestAnimationFrame(tick)
      })
    })
    const parts = []
    async function part(name, act = () => {}, done = () => p.waitForTimeout(duration)) {
      const from = await p.evaluate(() => {
        const { kit, lost } = meadow,
          { gaps, sent } = window.__pace
        return { n: gaps.length, sent: sent.length, time: kit.st.time, x: kit.d.x, z: kit.d.z, lost }
      })
      await act()
      await done()
      const row = await p.evaluate(from => {
        const { kit, lost, control } = meadow,
          gaps = window.__pace.gaps.slice(from.n).sort((a, b) => a - b)
        const fix = x => +x.toFixed(2),
          at = r => fix(gaps[Math.floor((gaps.length - 1) * r)] ?? 0)
        return {
          frames: gaps.length,
          p50: at(0.5),
          p95: at(0.95),
          p99: at(0.99),
          worst: at(1),
          elapsed: fix(kit.st.time - from.time),
          moved: fix(Math.hypot(kit.d.x - from.x, kit.d.z - from.z)),
          lost: fix(lost - from.lost),
          auto: control.auto,
          sent: window.__pace.sent.slice(from.sent)
        }
      }, from)
      parts.push({ name, ...row })
      console.log(name, JSON.stringify(row))
      return row
    }
    // From the card into the yard, a little below the middle of the picture.
    const hand = async kind => {
      const r = await p.locator(`#basket [data-offer="${kind}"]`).boundingBox()
      await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2)
      await p.mouse.down()
      await p.mouse.move(width * 0.58, height * 0.6, { steps: 14 })
      await p.waitForTimeout(120)
      await p.mouse.up()
    }
    await part('开场', undefined, () =>
      p.waitForFunction(() => !meadow.finder.ride && meadow.rig.zoom < 20, null, { timeout: 20000 })
    )
    await part('自己逛')
    const fed = await part('递鱼干', () => hand('鱼干')),
      thrown = await part('抛球', () => hand('衔回'))
    assert.deepEqual([fed.sent, thrown.sent], [['鱼干'], ['衔回']], '玩具没有投进院子')
    await part('入夜', async () => {
      await p.keyboard.press('y')
      await p.locator('#sheet [data-hour="夜晚"]').click()
      await p.keyboard.press('Escape')
    })
    assert.ok(
      parts.every(r => r.auto),
      '自主时不该换人带路'
    )
    await p.keyboard.press('t')
    await p.locator('input[name=control][value="手动带路"]').click()
    await p.keyboard.press('Escape')
    await p.keyboard.down('Shift')
    await p.keyboard.down('w')
    const run = await part('手动疾跑')
    await p.keyboard.up('w')
    await p.keyboard.up('Shift')
    assert.ok(!run.auto && run.moved > 1, '按键没有带动小猫 ' + run.moved)
    assert.deepEqual([...errors, ...remote], [])
    return { url: 'file:// 正式入口', browser: b.version(), parts }
  } finally {
    await b.close()
  }
}

const start = performance.now()
const { p, b, errors, remote } = await open({ width, height })
const record = { width, height, load: Math.round(performance.now() - start), duration, places: [] }
try {
  record.info = await p.evaluate(() => {
    const w = meadow,
      gl = w.renderer.getContext(),
      ext = gl.getExtension('WEBGL_debug_renderer_info')
    const top = []
    w.scene.traverseVisible(m => {
      if (!m.geometry) return
      const g = m.geometry,
        n = g.instanceCount || m.count || 1,
        f = g.index?.count || g.attributes.position.count
      top.push([m.name || m.type, Math.round((f / 3) * n), m.castShadow])
    })
    const info = [
      gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
      Object.keys(w.kit.d.lib).length,
      top.sort((a, b) => b[1] - a[1]).slice(0, 15)
    ]
    w.play()
    return info
  })
  console.log(record.load, record.info.slice(0, 2))
  await p.waitForFunction(() => meadow.frames >= 24)
  record.marks = await p.evaluate(() =>
    performance.getEntriesByType('mark').map(e => [e.name, Math.round(e.startTime)])
  )
  // One lake view, weather and viewport across all presets. Keep the
  // original 70% pair to compare against the 0.4 baseline.
  const cases = [
    [0, '晴夏', '精细', true],
    [0, '晴夏', '精细'],
    [5, '夕照', '精细'],
    [3, '金秋', '精细'],
    [0, '晴夏', '70%'],
    [8, '初雪', '70%'],
    ...Object.keys(profiles).map(name => [8, '山雨', name]),
    [0, '初雪', '精细', false, '衔回'],
    [1, '晴夏', '精细', false, '进食']
  ]
  for (const [i, weather, profile, plan = false, activity = ''] of cases) {
    const values = profiles[profile] ?? { ...profiles.精细, quality: 70 }
    const row = await p.evaluate(
      async ({ i, weather, profile, values, plan, activity, duration }) => {
        const w = meadow
        w.ui.go(i)
        w.ui.say('')
        if (plan && w.rig.zoom < 140) w.rig.exhibit()
        w.flush()
        w.env.air.change({ preset: weather, cycle: false, season: '随天气', time: '随天气' }, true)
        w.graphics.apply(values, false)
        const quality = w.quality
        w.paused = false
        const t = () => performance.now(),
          raf = () => new Promise(requestAnimationFrame)
        for (let j = 0; j < 17; j++) await raf()
        if (activity) w.env.life.command(activity, w.kit)
        const start = [w.kit.d.x, w.kit.d.z]
        const sim = w.kit.st.time,
          v = w.lost,
          clock = t(),
          run = w.kit.pipe.info
        const a = []
        let then = clock,
          travel = 0
        while (t() - clock < duration) {
          await raf()
          const now = t()
          a.push(now - then)
          then = now
          travel = Math.max(travel, Math.hypot(w.kit.d.x - start[0], w.kit.d.z - start[1]))
        }
        const real = then - clock
        w.paused = true
        a.sort((a, b) => a - b)
        const fix = x => +x.toFixed(2)
        const percentile = r => fix(a[Math.floor(a.length * r)])
        const counts = w.kit.pipe.info
        return {
          i,
          weather,
          profile,
          quality,
          activity,
          travel: fix(travel),
          blades: w.turf.stats.blades,
          buffer: [w.renderer.getContext().drawingBufferWidth, w.renderer.getContext().drawingBufferHeight],
          style: w.styleName,
          zoom: w.rig.zoom,
          plan,
          real: fix(real),
          fps: fix((a.length * 1000) / real),
          p50: percentile(0.5),
          p95: percentile(0.95),
          worst: fix(a.at(-1)),
          elapsed: fix(w.kit.st.time - sim),
          lost: fix(w.lost - v),
          hits: counts.prefetch - run.prefetch,
          miss: counts.late - run.late,
          calls: w.renderer.info.render.calls,
          triangles: w.renderer.info.render.triangles,
          stats: w.renderer.info.memory
        }
      },
      { i, weather, profile, values, plan, activity, duration }
    )
    console.log(JSON.stringify(row))
    record.places.push(row)
  }
  // Keep the deliberate main-thread stall outside the twelve normal
  // samples. Measure delivered pose ticks as well as presentation time.
  record.recovery = await p.evaluate(
    async ({ hz, delay, profile }) => {
      const w = meadow,
        raf = () => new Promise(requestAnimationFrame)
      w.ui.go(0)
      w.ui.say('')
      w.flush()
      w.env.air.change({ preset: '初雪', cycle: false, season: '随天气', time: '随天气' }, true)
      w.graphics.apply(profile, false)
      w.paused = false
      for (let j = 0; j < 24; j++) await raf()
      w.env.life.command('衔回', w.kit)
      for (let j = 0; j < 18; j++) await raf()
      const started = await raf(),
        initial = w.kit.st.tick,
        pipe = w.kit.pipe.info,
        lost = w.lost
      let now = started,
        prev = initial,
        ticks = 0,
        maxSteps = 0,
        frames = 0,
        recovered = null
      const t = performance.now()
      while (performance.now() - t < delay) {
        /* test one busy UI task */
      }
      const blocked = performance.now() - t
      while (now - started < 1750) {
        now = await raf()
        const tick = w.kit.st.tick
        maxSteps = Math.max(maxSteps, tick - prev)
        frames++
        ticks = tick - initial
        prev = tick
        if (
          now - started >= delay &&
          recovered === null &&
          Math.abs((ticks / hz) * 1000 - (now - started)) < 14
        )
          recovered = now - started
      }
      w.paused = true
      const end = w.kit.pipe.info
      return {
        delay,
        blocked,
        frames,
        maxSteps,
        ticks,
        recovered,
        lag: now - started - (ticks / hz) * 1000,
        lost: w.lost - lost,
        miss: end.late - pipe.late,
        hits: end.prefetch - pipe.prefetch,
        workers: end.workers
      }
    },
    { hz: HZ, delay: 90, profile: profiles.精细 }
  )
  console.log('UI 停顿恢复', JSON.stringify(record.recovery))
  assert.deepEqual(errors, [])
  assert.deepEqual(remote, [])
  // One garden at a time on the graphics card.
  await b.close()
  record.visit = await visit()
  fs.writeFileSync(file, JSON.stringify(record, null, 2) + '\n')
  const budget = Number(process.env.KITTEN_FRAME_BUDGET_MS || Infinity)
  assert.ok(budget > 0, 'KITTEN_FRAME_BUDGET_MS 应为正数')
  const rec = record.recovery
  assert.ok(rec.ticks > 0 && rec.frames > 0 && rec.maxSteps <= 4, '补算步数越界')
  if (Number.isFinite(budget)) {
    assert.ok(
      rec.recovered !== null && rec.recovered <= 750 && Math.abs(rec.lag) < 35 && rec.lost === 0,
      '停顿后未及时追上动作'
    )
    if (rec.workers > 0) assert.ok(rec.miss < rec.ticks * 0.08, '停顿后反复同步回退')
  }
  for (const scene of record.places) {
    const { weather, fps, p50, p95, worst, elapsed, calls, triangles } = scene
    assert.ok(fps > 0 && Number.isFinite(fps) && elapsed > 0, weather + ' 场景时钟未前进')
    if (scene.activity) assert.ok(scene.travel > 0.35 || duration < 2100, scene.activity + ' 小猫没有移动')
    assert.ok(calls > 0 && triangles > 0, weather + ' 没有绘制几何体')
    assert.ok(0 < p50 && p50 <= p95 && p95 <= worst, weather + ' 帧间隔数据无效')
    assert.ok(p95 <= budget, weather + ' 帧间隔 P95 超过本机目标 ' + budget + ' ms')
  }
  for (const { name, frames, p50, p95, worst, elapsed } of record.visit.parts) {
    assert.ok(frames > 5 && elapsed > 0, name + ' 时画面没有前进')
    assert.ok(0 < p50 && p50 <= p95 && p95 <= worst, name + ' 帧间隔数据无效')
    assert.ok(p95 <= budget, name + ' 帧间隔 P95 超过本机目标 ' + budget + ' ms')
  }
} finally {
  await b.close()
}
