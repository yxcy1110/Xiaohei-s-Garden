// Run manually on an idle host. The regular release gate stays in ../performance.mjs.
// node tests/render/frames/run.mjs --route hours --seconds 2 --trace
import assert from 'node:assert/strict'
import os from 'node:os'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { launch, monitor } from '#tools/qa/browser.mjs'
import { fileHash, page, report, writeJson } from '#tools/lib/paths.mjs'
import { observeFrames } from './probe.mjs'
import { summarize } from './report.mjs'
import { checkRoute, reviews, visit } from './visit.mjs'

const { values } = parseArgs({
  options: {
    route: { type: 'string', default: 'yard' },
    trace: { type: 'boolean', default: false },
    seconds: { type: 'string', default: '6' },
    file: { type: 'string', default: page('game') },
    out: { type: 'string' },
    width: { type: 'string', default: '1536' },
    height: { type: 'string', default: '900' }
  }
})
const { route, trace, file } = values
const width = +values.width,
  height = +values.height,
  seconds = +values.seconds
checkRoute(route)
assert.ok(Number.isFinite(seconds) && seconds > 0)
const out = values.out || report('render', 'frames-' + route + (trace ? '-trace' : '') + '.json')
const hash = fileHash(file)
const b = await launch()
const loads = []
function times() {
  let total = 0,
    idle = 0
  for (const cpu of os.cpus()) {
    for (const t of Object.values(cpu.times)) total += t
    idle += cpu.times.idle
  }
  return { total, idle }
}
let prev = times()
const load = setInterval(() => {
  const t = times()
  if (t.total > prev.total)
    loads.push([Date.now(), +(100 * (1 - (t.idle - prev.idle) / (t.total - prev.total))).toFixed(1)])
  prev = t
}, 500)
try {
  const p = await b.newPage({ viewport: { width, height }, offline: true })
  const { errors, remote } = monitor(p)
  await p.addInitScript(observeFrames, trace)
  await p.goto(pathToFileURL(file).href)
  await p.waitForSelector('#stage[data-ready=true]')
  await p.waitForFunction(() => window.meadow?.frames > 180)
  const settings = await p.evaluate(() => {
    const w = meadow,
      gl = w.renderer.getContext(),
      ext = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      gpu: gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
      buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      dpr: devicePixelRatio,
      quality: w.graphics.values,
      style: w.styleName,
      worker: w.kit.pipe.info
    }
  })
  await visit(p, route, seconds, trace)
  const data = await p.evaluate(() => window.frameProbe.finish())
  const { result } = data
  const summary = summarize(data.rows, loads, data.origin, data.initial)
  const review = reviews[route],
    detail = review?.read(data)
  const info = {
    hash,
    route,
    seconds,
    trace,
    width,
    height,
    browser: b.version(),
    cpu: os.cpus()[0].model,
    ...settings
  }
  writeJson(out, { info, summary, detail, loads, ...data, errors, remote })
  console.log(info)
  console.table(
    summary.map(r => ({
      阶段: r.phase,
      帧数: r.frames,
      P95: r.interval?.p95,
      P99: r.interval?.p99,
      最长: r.interval?.worst,
      峰值帧: r.peak,
      连续超20: r.consecutive,
      至少50: r.long,
      回调P95: r.main.p95,
      回调外最长: r.outside?.worst,
      GPU峰值: r.gpu?.worst,
      CPU占用峰值: r.host?.worst,
      回退: r.misses,
      丢时秒: r.lost
    }))
  )
  if (review) console.table(review.show(detail))
  console.log(out)
  assert.deepEqual([...errors, ...remote], [])
  assert.ok(result.physics && !result.failed && !result.worker.error)
  assert.ok(
    summary.length > 1 && summary.every(r => r.frames > 0 && r.main && r.interval),
    '实际帧数据不完整'
  )
  if (route === 'front') {
    assert.equal(data.opening.filter(attempt => attempt.advanced).length, 1)
    assert.equal(data.opening.at(-1).end, data.rows[0].end)
    assert.equal(data.rows[0].interval, null)
  }
  if (route === 'yard' && trace)
    assert.ok(
      data.first.some(x => x.size),
      '没有绘制分组前景'
    )
  if (route === 'lift' || route === 'controls')
    for (const phase of ['首次提放', '再次提放']) {
      const rows = data.rows.filter(r => r.phase === phase)
      assert.ok(rows.some(r => r.carried && r.steps) && !rows.at(-1).carried, phase + '没有完成提放')
      if (trace)
        assert.ok(
          data.grabs.some(g => g.phase === phase && g.whole),
          phase + '没有抓取记录'
        )
    }
  review?.check(detail, trace)
} finally {
  clearInterval(load)
  await b.close()
}
