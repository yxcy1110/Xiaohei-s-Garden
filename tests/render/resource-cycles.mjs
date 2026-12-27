// node tests/render/resource-cycles.mjs --cycles 6 --seconds 24
// Run after "node tools/build.mjs game". One offline page, one WebGL context.
// Compare identical views after GC, including a continuous stretch with no reset.
import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { launch, monitor } from '#tools/qa/browser.mjs'
import { page, fileHash, report, writeJson } from '#tools/lib/paths.mjs'
import { profiles } from '#game/world/lighting/quality.mjs'
import { installProbe } from './resources/probe.mjs'
import { checkResources, checkViews } from './resources/check.mjs'
import { checkRecovery } from './resources/context.mjs'

const { values } = parseArgs({
  options: {
    cycles: { type: 'string', default: '6' },
    seconds: { type: 'string', default: '24' },
    out: { type: 'string', default: report('render', 'resource-cycles.json') }
  }
})
const cycles = Number(values.cycles),
  seconds = Number(values.seconds)
assert.ok(Number.isSafeInteger(cycles) && cycles >= 4)
assert.ok(Number.isSafeInteger(seconds) && seconds >= 12)
const wide = { width: 768, height: 480 },
  tall = { width: 480, height: 704 }
const entry = page('game')
const rows = [],
  walk = []
const browser = await launch()
try {
  const p = await browser.newPage({ offline: true, viewport: wide })
  const { errors, remote } = monitor(p)
  const cdp = await p.context().newCDPSession(p)
  await p.addInitScript(installProbe)
  const url = pathToFileURL(entry)
  url.search = 'test=1&sync=1'
  await p.goto(url.href)
  await p.waitForSelector('#stage[data-ready=true]')
  await p.evaluate(() => {
    window.__resources.attach()
    meadow.flush()
  })
  const result = {
    hash: fileHash(entry),
    channel: process.env.BROWSER || 'chrome',
    browser: browser.version(),
    scope: 'file: test=1&sync=1, forced GC, main page, WebGL handle counts and bufferData bytes only',
    cycles,
    seconds,
    rows,
    walk,
    errors,
    remote
  }

  async function sample(name) {
    await p.evaluate(async () => {
      await new Promise(requestAnimationFrame)
      meadow.renderer.getContext().finish()
    })
    await cdp.send('HeapProfiler.collectGarbage')
    const heap = await cdp.send('Runtime.getHeapUsage')
    const dom = await cdp.send('Memory.getDOMCounters')
    const row = { name, heap, dom, ...(await p.evaluate(() => window.__resources.read())) }
    rows.push(row)
    const { three, handles } = row
    console.log(
      name,
      'Three',
      three,
      'GL',
      Object.values(handles)
        .map(v => v.live)
        .join('/'),
      '目标',
      Object.values(row.retained).flat().length,
      '堆 KiB',
      Math.round(heap.usedSize / 1024),
      '外部 KiB',
      Math.round(heap.backingStorageSize / 1024),
      'DOM',
      dom.nodes,
      dom.jsEventListeners
    )
    writeJson(values.out, result)
    return row
  }
  await sample('刚进入')

  // Positions are in landscape units. Visit the bank at dawn, the foreground
  // inside the house and a distant overview as well as the near grass.
  const anchor = ['晴夏', '夏', '白天', '绘本', '精细', 9, 68, -0.84, 0.28, 11.72]
  const scenes = [
    [
      wide,
      [
        ['晨雾', '春', '清晨', '澄光', '均衡', -77, 33.5, -0.3, 0.3, 12],
        ['山雨', '夏', '夜晚', '水彩', '特写', 4, -58, 3.21, 0.15, 11.72],
        ['初雪', '冬', '随天气', '赛璐璐', '轻量', 74, 26, 0.41, 0.1, 304]
      ]
    ],
    [
      tall,
      [
        ['金秋', '秋', '黄昏', '夏日手绘', '精细', -46, 34, -0.2, 0.42, 16],
        ['云涌', '春', '白天', '绘本', '无阴影', -80, -27, 4.3, 0.16, 8],
        ['夕照', '夏', '黄昏', '水彩', '均衡', 4, -58, 3.21, 0.15, 11.72]
      ]
    ],
    // Include the far end of the run: the first sight of these meshes also
    // fills the renderer's vertex-array cache for their material variants.
    [wide, [['晴夏', '夏', '白天', '绘本', '精细', -31.5, 68, -0.84, 0.28, 11.72], anchor]]
  ]
  const budgets = { ...profiles, 无阴影: { ...profiles.均衡, shade: false } }
  async function visit(group) {
    return p.evaluate(
      ({ group, budgets }) => {
        const w = meadow
        return group.map(([preset, season, time, style, profile, x, z, yaw, angle, zoom]) => {
          w.kit.reset({ x: x / w.unit, z: z / w.unit, yaw: 0 })
          if (!w.env.air.change({ preset, season, time, cycle: false }, true)) throw Error(preset)
          w.graphics.apply(budgets[profile], false)
          w.setStyle(style)
          w.rig.reset(yaw)
          Object.assign(w.rig, { angle, zoom })
          const before = w.land.pond.calls
          w.flush(4, {})
          w.flush(4, {})
          const gl = w.renderer.getContext(),
            air = w.env.air
          return {
            preset: air.preset,
            season: air.season,
            time: air.time,
            style: w.styleName,
            graphics: w.graphics.values,
            pixels: [gl.drawingBufferWidth, gl.drawingBufferHeight],
            shade: w.renderer.shadowMap.enabled && w.renderer.shadowMap.autoUpdate,
            zoom: w.rig.zoom,
            wide: w.rig.wide,
            mist: w.mist.active && air.haze > 0,
            mirrors: w.land.pond.calls - before,
            blades: w.turf.stats.blades,
            flowers: w.field.flora.stats.shown
          }
        })
      },
      { group, budgets }
    )
  }
  async function round(name) {
    const views = []
    for (const [size, group] of scenes) {
      if (p.viewportSize().width !== size.width) {
        await p.setViewportSize(size)
        await p.evaluate(() => new Promise(requestAnimationFrame))
      }
      views.push(...(await visit(group)))
    }
    result.views = views
    await sample(name)
    checkViews(views, scenes, budgets)
  }
  for (let i = 0; i < cycles + 2; i++) {
    await round(i < 2 ? '预热 ' + (i + 1) : '换场 ' + (i - 1))
  }
  // Move back and forth in uninterrupted simulation time. Draw every 12 ticks
  // so real contact, camera, effects and vegetation get refreshed along the way.
  const origin = await p.evaluate(() => [meadow.kit.d.x, meadow.kit.d.z])
  let away = true
  const blocks = Math.min(12, Math.max(4, Math.floor(seconds / 4)))
  for (let i = 0; i < blocks; i++) {
    const elapsed = Math.round((seconds * 120 * (i + 1)) / blocks)
    const ticks = elapsed - Math.round((seconds * 120 * i) / blocks)
    const block = await p.evaluate(
      async ({ origin, away, ticks }) => {
        const w = meadow,
          d = w.kit.d
        let reached = 0,
          returned = 0,
          max = 0,
          distance = 0
        for (let n = 0; n < ticks; n += 12) {
          const x = d.x,
            z = d.z,
            dx = origin[0] - (away ? 12 : 0) - x,
            dz = origin[1] - z
          const length = Math.hypot(dx, dz) || 1
          w.flush(Math.min(12, ticks - n), { x: dx / length, z: dz / length, fast: true, cam: 0 })
          const gap = Math.hypot(d.x - origin[0], d.z - origin[1])
          max = Math.max(max, gap)
          distance += Math.hypot(d.x - x, d.z - z)
          if (away && gap >= 11) {
            away = false
            reached++
          } else if (!away && gap <= 1.5) {
            away = true
            returned++
          }
          if (n % 120 === 0) await new Promise(requestAnimationFrame)
        }
        return { away, reached, returned, max, distance, tick: w.kit.st.tick }
      },
      { origin, away, ticks }
    )
    away = block.away
    walk.push(block)
    await sample('连续 ' + (elapsed / 120).toFixed(1) + 's')
  }
  // A retained water target can have a different size after a walk. Replay
  // the exact route to compare the sizes of all five targets again.
  await round('归位')
  result.summary = checkResources(result)
  result.recovery = await checkRecovery(p, cdp)
  assert.deepEqual([...errors, ...remote], [])
  writeJson(values.out, result)
  console.log('通过。回程次数、行走距离与强制 GC 后的变化（字节）', result.summary)
} finally {
  await browser.close()
}
