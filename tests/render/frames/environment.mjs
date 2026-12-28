// node tests/render/frames/environment.mjs [--baseline old-garden.html] [--file dist/garden-zh.html]
// Add --lens to compare depth of field on and off in the same build.
// Use --no-lens to compare with older builds that lack this effect.
// WebGL calls are wrapped to count submissions. Run timing tests separately.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { PNG } from 'pngjs'
import { locales } from '#game/world/terrain/terrain.mjs'
import { fileHash, page, report, resolve, write, writeJson } from '#tools/lib/paths.mjs'
import { launch, monitor } from '#tools/qa/browser.mjs'
import { registerEvidence } from '#tools/qa/evidence.mjs'
import { namePasses, recordCommands } from '../mobile/commands.mjs'

const { values } = parseArgs({
  options: {
    baseline: { type: 'string' },
    file: { type: 'string', default: page('game') },
    lens: { type: 'boolean' },
    'no-lens': { type: 'boolean' }
  }
})
assert.ok(!(values.lens && values['no-lens']), '--lens 与 --no-lens 不能同时使用')
const viewport = { width: 2008, height: 1443 },
  order = [0, 1, 8, 4, 5, 3, 2, 7, 6, 9],
  output = (...parts) => report('render', values.lens ? 'lens' : 'environment', ...parts)

// Each stop continues the preceding one. Advance the simulation by 45 ticks,
// then capture the third draw of the same pose, after shadows and reflections settle.
function capture(i) {
  const w = window.meadow,
    gl = w.renderer.getContext()
  w.ui.go(i === 1 ? 0 : i)
  if (i === 1) w.rig.exhibit()
  const preset = [1, 8, 5].includes(i) ? '山雨' : i === 4 ? '晨雾' : i === 2 ? '初雪' : '晴夏',
    time = [1, 5].includes(i) ? '夜晚' : '白天'
  if (!w.env.air.change({ preset, time, cycle: false, season: '随天气' }, true)) throw Error('天色设置失败')
  w.flush(45, {})
  w.draw(1 / 60)
  w.draw(1 / 60)
  window.glRecord.start()
  w.draw(1 / 60)
  const { draws, triangles, passes } = window.glRecord.stop()
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
  return { preset, time, draws, triangles, passes, pixels: w.renderer.domElement.toDataURL().split(',')[1] }
}

async function visit(p, file, kind) {
  const url = pathToFileURL(file)
  url.search = 'test=1&sync=1'
  await p.goto(url.href)
  await p.waitForSelector('#stage[data-ready=true]')
  const lens = values.lens ? kind === 'current' : values['no-lens'] ? false : undefined
  const depthOfField = await p.evaluate(enabled => {
    const w = window.meadow
    if (enabled !== undefined) w.graphics.setDepthOfField?.(enabled)
    return !!w.depthOfField
  }, lens)
  if (lens !== undefined) assert.equal(depthOfField, lens)
  await p.evaluate(namePasses)
  const rows = []
  for (const i of order) {
    const { pixels, ...frame } = await p.evaluate(capture, i)
    const image = write(output(kind, i + '.png'), Buffer.from(pixels, 'base64'))
    registerEvidence(image)
    const name = i === 1 ? '全景' : locales[i].name
    assert.ok(frame.draws && frame.triangles, name + ' 没有绘制')
    rows.push({ i, name, image, ...frame })
  }
  return { file, hash: fileHash(file), depthOfField, rows }
}

// SSIM on non-overlapping 8×8 luma blocks. Include the short bottom row
// with weight proportional to its area. MAE is in 8-bit luma levels.
const luma = (data, i) => 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
function compare(first, second) {
  const { width, height } = viewport
  const [a, b] = [first, second].map(file => {
    const png = PNG.sync.read(fs.readFileSync(file))
    assert.deepEqual([png.width, png.height], [width, height], file)
    return png.data
  })
  let error = 0,
    score = 0
  const c1 = (0.01 * 255) ** 2,
    c2 = (0.03 * 255) ** 2
  for (let y = 0; y < height; y += 8)
    for (let x = 0; x < width; x += 8) {
      let u = 0,
        v = 0,
        squares = 0,
        product = 0,
        n = 0
      for (let j = y; j < Math.min(y + 8, height); j++)
        for (let k = x; k < Math.min(x + 8, width); k++) {
          const p = 4 * (j * width + k),
            m = luma(a, p),
            r = luma(b, p)
          u += m
          v += r
          squares += m * m + r * r
          product += m * r
          error += Math.abs(m - r)
          n++
        }
      u /= n
      v /= n
      const light = (2 * u * v + c1) / (u * u + v * v + c1)
      score += (n * light * (2 * (product / n - u * v) + c2)) / (squares / n - u * u - v * v + c2)
    }
  return { ssim: score / (width * height), mae: error / (width * height) }
}

const browser = await launch()
try {
  const p = await browser.newPage({ viewport, offline: true })
  const { errors, remote } = monitor(p)
  await p.addInitScript(recordCommands)
  const reference = values.lens ? values.file : values.baseline
  const baseline = reference && (await visit(p, resolve(reference), 'baseline'))
  const current = await visit(p, resolve(values.file), 'current')
  assert.deepEqual([...errors, ...remote], [])
  const rows = current.rows.map((row, j) => {
    const before = baseline?.rows[j]
    if (before) row.diff = compare(before.image, row.image)
    return {
      场景: row.name,
      基准绘制: before?.draws,
      绘制: row.draws,
      基准三角形: before?.triangles,
      三角形: row.triangles,
      SSIM: row.diff?.ssim.toFixed(6),
      亮度平均绝对误差: row.diff?.mae.toFixed(4)
    }
  })
  console.table(rows)
  console.log(writeJson(output('report.json'), { browser: browser.version(), viewport, baseline, current }))
} finally {
  await browser.close()
}
