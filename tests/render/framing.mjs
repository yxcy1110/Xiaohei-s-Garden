// Compare the same camera with paper and alpha backgrounds. This distinguishes
// lit geometry from actual empty space even when a close camera sees no horizon.
import assert from 'node:assert/strict'
import { open } from '#tools/qa/browser.mjs'
import { writeJson, report } from '#tools/lib/paths.mjs'
import { renderLooks, skies } from '#game/world/systems/weather.mjs'

const { p, b, remote, errors } = await open({ width: 864, height: 576, query: 'test=1&sync=1&clean=1' })
try {
  const results = await p.evaluate(
    ({ looks, weather }) => {
      const w = window.meadow,
        { kit, rig, renderer, scene, camera, cat } = w
      const gl = renderer.getContext(),
        width = gl.drawingBufferWidth,
        height = gl.drawingBufferHeight
      const paper = new Uint8Array(width * height * 4),
        alpha = new Uint8Array(paper.length)
      if (!gl.getContextAttributes().alpha) throw Error('当前画布不支持透明')
      function pixels(kind, data) {
        rig.halo = kind
        w.flush()
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data)
        if (gl.getError() !== gl.NO_ERROR) throw Error('读取帧失败')
      }
      function box() {
        const v = cat.mesh.position.clone(),
          p = cat.pos
        let x0 = Infinity,
          y0 = Infinity,
          x1 = -Infinity,
          y1 = -Infinity
        for (let i = 0; i < p.length; i += 3) {
          v.fromArray(p, i).applyMatrix4(cat.mesh.matrixWorld).project(camera)
          x0 = Math.min(x0, v.x)
          x1 = Math.max(x1, v.x)
          y0 = Math.min(y0, v.y)
          y1 = Math.max(y1, v.y)
        }
        return { x: (x0 + x1 + 2) * 384, y: (2 - y0 - y1) * 256, w: (x1 - x0) * 768, h: (y1 - y0) * 512 }
      }
      // The plinth casts a translucent table shadow only in paper mode. Omit
      // that single layer when comparing true background pixels.
      const shadow = scene.getObjectByName('小院 · 落影'),
        mask = shadow.layers.mask
      shadow.layers.disableAll()
      const rows = []
      function frame(view, zoom, sky) {
        rig.zoom = zoom
        pixels('留白', paper)
        pixels('透明', alpha)
        let voids = 0,
          blue = 0,
          dim = 0,
          count = 0,
          gray = 0,
          saturation = 0,
          brightness = 0,
          lo = 255,
          hi = 0,
          leak = 0
        for (let i = 0; i < paper.length; i += 16) {
          const r = paper[i],
            g = paper[i + 1],
            b = paper[i + 2]
          const a = alpha[i + 3],
            l = 0.299 * r + 0.587 * g + 0.114 * b
          if (paper[i + 3] !== 255) leak++
          if (a === 0) {
            voids++
            if (b > r + 4) blue++
            if (l < 211) dim++
          } else if (a === 255) {
            count++
            const d = Math.max(r, g, b) - Math.min(r, g, b)
            if (d < 13) gray++
            saturation += d
            brightness += l
            lo = Math.min(lo, l)
            hi = Math.max(hi, l)
          }
        }
        const round = n => +n.toFixed(4)
        rows.push({
          view,
          sky,
          style: w.styleName,
          zoom,
          empty: round((voids * 16) / paper.length),
          blue,
          dim,
          leak,
          count,
          gray: round(gray / count),
          saturation: round(saturation / count),
          mean: round(brightness / count),
          contrast: round(hi - lo),
          background: scene.background?.type || null,
          box: box()
        })
      }
      kit.reset(0)
      rig.reset()
      w.step(48, {})
      rig.exhibit()
      // One light for every picture. The page itself opens with all of it flowing.
      const fixed = { cycle: false, season: '随天气', time: '随天气' }
      w.env.air.change({ ...fixed, preset: '晴夏' }, true)
      frame('概念构图', 304, '晴夏')
      for (const style of looks) {
        w.setStyle(style)
        rig.reset()
        for (const z of [3.12, 4.8, 6.1, 9, 11.72, 21, 42, 70, 118, 163, 205, 248, 304, 438])
          frame('跟拍', z, '晴夏')
      }
      for (const sky of weather) {
        w.env.air.change({ ...fixed, preset: sky }, true)
        rig.reset()
        frame('天气', 9, sky)
        rig.exhibit()
        frame('天气', 304, sky)
      }
      shadow.layers.mask = mask
      return rows
    },
    { looks: renderLooks, weather: Object.keys(skies) }
  )
  const wide = results[0],
    { box } = wide
  const extremes = {
    cases: results.length,
    box,
    empty: wide.empty,
    minContrast: Math.min(...results.map(r => r.contrast)),
    maxGray: Math.max(...results.map(r => r.gray)),
    blue: results.reduce((n, r) => n + r.blue, 0),
    dim: results.reduce((n, r) => n + r.dim, 0)
  }
  writeJson(report('render', 'framing.json'), { extremes, results })
  console.log(extremes)
  assert.equal(blueOrGray(results).length, 0, JSON.stringify(blueOrGray(results).slice(0, 2)))
  assert.ok(wide.empty > 0.12 && wide.empty < 0.69)
  assert.ok(
    Math.abs(box.h - 60) < 7 && Math.abs(box.x - 1188) < 18 && Math.abs(box.y - 746) < 23,
    '总览下猫咪位置或比例偏离红圈'
  )
  assert.deepEqual([...errors, ...remote], [])
} finally {
  await b.close()
}

function blueOrGray(rows) {
  return rows.filter(
    r =>
      r.background ||
      r.leak ||
      r.count < 2500 ||
      r.blue > 4 ||
      r.dim > 20 ||
      !(r.gray < 0.97 && r.mean > 24 && r.contrast > 85)
  )
}
