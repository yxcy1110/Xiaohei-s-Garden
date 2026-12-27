// Validate the water that actually ships in the stand-alone HTML.
// node tests/render/water.mjs            all views, motion and cost
// node tests/render/water.mjs plan near  selected views
// node tests/render/water.mjs --measure  motion and cost only
import { K } from '#game/world/terrain/units.mjs'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { page as entry, report as resultPath, mkdir, resolve, writeJson } from '#tools/lib/paths.mjs'
import { caseNames } from '#tests/support/cases.mjs'
import { registerEvidence } from '#tools/qa/evidence.mjs'
import { launch } from '#tools/qa/browser.mjs'

// ---- views ---------------------------------------------------------------
// Land coordinates: kitten x, z, heading, then camera yaw, tilt, zoom.
const views = {
  plan: { plan: true, crop: [290, 500, 620, 350] },
  near: { at: [-77, 33.5], yaw: 2.6, cam: [-0.3, 0.3, 12] },
  beach: { at: [-84, 31], yaw: 2.4, cam: [0.1, 0.62, 10] },
  bridge: { at: [-14, 31], yaw: -1.1, cam: [-0.95, 0.16, 14] },
  lotus: { at: [-46, 34], yaw: 3.1, cam: [-0.2, 0.42, 16] },
  over: { at: [-55, 36], yaw: 3.1, cam: [-0.2, 0.9, 34] },
  boat: { at: [-61, -20], yaw: 0.2, cam: [3.0, 0.24, 15] },
  wade: { at: [-70, 30.5], yaw: 3.1, cam: [-0.4, 0.34, 11], walk: 150 },
  turned: { plan: true, turn: 2.6, crop: [640, 300, 360, 510] },
  swim: { at: [-66, 20], yaw: 1.9, cam: [-0.5, 0.5, 12], walk: 240 },
  ring: { at: [-66, 20], yaw: 1.9, cam: [-0.5, 0.5, 14], splash: [-77, 19], crop: [60, 440, 760, 440, 1.8] },
  coarse: { at: [-46, 34], yaw: 3.1, cam: [-0.2, 0.42, 16], quality: 0.42 },
  late: { plan: true, late: true, crop: [290, 500, 620, 350] },
  quay: { plan: true, crop: [470, 560, 240, 150, 6] },
  rain: { at: [-77, 33.5], yaw: 2.6, cam: [-0.3, 0.42, 14], sky: '山雨', crop: [60, 300, 560, 330] },
  dusk: { at: [-46, 34], yaw: 3.1, cam: [-0.2, 0.42, 16], sky: '夕照' },
  snow: { at: [-46, 34], yaw: 3.1, cam: [-0.2, 0.42, 16], sky: '初雪' },
  fall: { plan: true, sky: '金秋' },
  plandusk: { plan: true, sky: '夕照' },
  planrain: { plan: true, sky: '山雨' },
  paint: { at: [-46, 34], yaw: 3.1, cam: [-0.2, 0.42, 16], style: '夏日手绘' },
  cel: { at: [-46, 34], yaw: 3.1, cam: [-0.2, 0.42, 16], style: '赛璐璐' },
  clear: { plan: true, style: '澄光' },
  wash: { plan: true, style: '水彩' }
}
const args = process.argv.slice(2),
  requested = args.filter(a => a !== '--measure'),
  selected = caseNames(views, requested),
  measureOnly = args.includes('--measure'),
  names = measureOnly ? [] : selected,
  measure = measureOnly || !args.length
const measurements = { motion: {}, wakes: {}, cost: {} }
const shots = mkdir(resultPath('screens', 'water')),
  shipped = entry('game'),
  began = performance.now(),
  faults = []
const lap = s => console.log(s, ((performance.now() - began) / 1000).toFixed(1) + 's')
// ---- page ----------------------------------------------------------------
const mine = fs.readFileSync(resolve('apps/game/world/water/water.mjs'), 'utf8')
assert.ok(
  !/https?:|fetch\(|TextureLoader|Math\.random|Date\.now|performance\./.test(mine),
  '含外部资源或随机'
)
// ---- numbers -------------------------------------------------------------
{
  const M = await import('#game/world/water/water.mjs'),
    { bank } = await import('#game/world/terrain/land.mjs'),
    T = await import('#three/three.module.js')
  bank(0, 0)
  const t = performance.now(),
    scene = new T.Scene(),
    v = () => ({ value: new T.Vector3() }),
    W = M.waters(scene, { focusAt: v(), overlook: { value: 0 } }),
    ms = performance.now() - t
  assert.deepEqual(Object.keys(W).sort(), ['calls', 'mirror', 'sheet', 'update'])
  assert.equal(scene.children.length, 1)
  assert.equal(W.sheet.name, '溪流与荷塘')
  assert.equal(W.sheet.renderOrder, 1)
  const p = W.sheet.geometry.attributes.position,
    f = W.sheet.geometry.attributes.current
  let back = 0
  for (let i = 0; i < f.array.length; i++) assert.ok(Number.isFinite(f.array[i]), '水流坏值')
  for (let i = 0; i < f.count; i++) if (!(f.getX(i) < 0)) back++
  const speed = (x, z) => Math.hypot(...M.currentAt(x, z).slice(0, 2)),
    kb =
      Object.values(W.sheet.material.uniforms).reduce(
        (s, u) => s + (u.value?.isDataTexture ? u.value.image.data.length : 0),
        0
      ) / 1024
  console.log(
    '构建',
    ms.toFixed(0) + 'ms',
    '顶点',
    p.count,
    '贴图',
    kb + ' KiB',
    '逆流',
    back,
    '流速 荷塘',
    speed(-60, 10).toFixed(2),
    '桥下',
    speed(7, 2).toFixed(2),
    '后溪',
    speed(60, -24).toFixed(2)
  )
  if (back) faults.push('水流反向 ' + back)
  if (!(speed(60, -24) > speed(7, 2) && speed(7, 2) > speed(-60, 10))) faults.push('窄处不快')
}
const browser = await launch()
const errors = [],
  remote = []
async function open() {
  const p = await browser.newPage({ viewport: { width: 1536, height: 1024 }, offline: true })
  p.on('pageerror', e => errors.push(String(e).slice(0, 900)))
  p.on('console', m => {
    if (['error', 'warning'].includes(m.type()) && !/ReadPixels|GPU stall/.test(m.text()))
      errors.push(m.text().slice(0, 2400))
  })
  p.on('request', r => {
    if (/^https?:/.test(r.url())) remote.push(r.url())
  })
  p.setDefaultTimeout(90000)
  await p.goto(pathToFileURL(shipped).href + '?test=1&sync=1&clean=1')
  await p.waitForSelector('#stage[data-ready=true]').catch(e => {
    for (const x of errors) console.log(x)
    throw e
  })
  await p.evaluate(
    ({ K, views }) => {
      const w = window.meadow,
        el = w.renderer.domElement
      window.setup = n => {
        const v = views[n],
          [x, z] = v.at || [-9, 93],
          rig = w.rig
        w.env.air.change({ preset: v.sky || '晴夏', cycle: false, season: '随天气', time: '随天气' }, true)
        w.setStyle(v.style || '绘本')
        const rough = v.quality || 1
        if (window.rough !== rough) w.resize((window.rough = rough))
        w.kit.reset({ x: x / K, z: z / K, yaw: v.yaw || 0 })
        rig.reset(0)
        // Two and a half hours of wind: do the scrolling tiles stay sharp?
        if (v.late) Object.assign(w.env.air, { elapsed: 9000, run: 6700, driftX: 6200, driftZ: 2600 })
        if (v.plan) {
          rig.zoom = 20
          rig.exhibit()
          rig.yaw += v.turn || 0
        } else {
          rig.yaw = v.cam[0]
          rig.angle = v.cam[1]
          rig.zoom = v.cam[2]
        }
        w.flush(v.walk || 60, { x: 0, z: v.walk ? 1 : 0, cam: v.cam?.[0] || 0, fast: false })
        for (let i = 0; i < 3; i++) w.flush()
        if (v.splash) {
          w.env.waves.impact(v.splash[0] / K, v.splash[1] / K, 0.62, -2.2, 0.5)
          w.step(16)
        }
        return {
          波高: +(K * w.env.waves.h.reduce((m, h) => Math.max(m, Math.abs(h)), 0)).toFixed(3),
          位置: [w.kit.g.o.x * K, w.kit.g.o.z * K].map(v => +v.toFixed(1)),
          gl: w.renderer.getContext().getError(),
          calls: w.renderer.info.render.calls,
          mirrors: w.land.pond.calls
        }
      }
      // The canvas keeps nothing between frames, so draw and copy in one go.
      const copy = (x, y, cw, ch, k) => {
        const o = document.createElement('canvas'),
          g = o.getContext('2d', { willReadFrequently: true })
        o.width = cw * k
        o.height = ch * k
        g.imageSmoothingQuality = 'high'
        w.draw(0, true)
        g.drawImage(el, x, y, cw, ch, 0, 0, o.width, o.height)
        return o
      }
      window.photo = c =>
        copy(...(c || [0, 0, el.width, el.height]).slice(0, 4), c ? c[4] || 2.4 : 1).toDataURL('image/png')
      const grey = () => {
        const o = copy(0, 0, el.width, el.height, 1),
          d = o.getContext('2d').getImageData(0, 0, o.width, o.height).data,
          g = new Float32Array(d.length / 4)
        for (let i = 0; i < g.length; i++) g[i] = 0.3 * d[4 * i] + 0.59 * d[4 * i + 1] + 0.11 * d[4 * i + 2]
        return { g, d }
      }
      // Water pixels: those that change when the sheet is hidden.
      window.motion = n => {
        window.setup(n)
        const W = el.width,
          H = el.height,
          sheet = w.land.pond.sheet,
          A = grey()
        sheet.material.visible = false
        const bare = grey()
        sheet.material.visible = true
        const mask = []
        for (let i = 0; i < A.g.length; i++)
          if (
            Math.abs(A.d[4 * i] - bare.d[4 * i]) +
              Math.abs(A.d[4 * i + 1] - bare.d[4 * i + 1]) +
              Math.abs(A.d[4 * i + 2] - bare.d[4 * i + 2]) >
            14
          )
            mask.push(i)
        let white = 0
        for (const i of mask) if (Math.min(A.d[4 * i], A.d[4 * i + 1], A.d[4 * i + 2]) > 196) white++
        // One display frame: only sparkle changes a pixel by much.
        w.step(2)
        const B = grey()
        let jump = 0
        for (const i of mask) if (Math.abs(B.g[i] - A.g[i]) > 22) jump++
        w.step(46)
        const C = grey()
        let diff = 0
        for (const i of mask) diff += Math.abs(C.g[i] - A.g[i])
        // Follow small blocks over two fifths of a second.
        const inside = new Uint8Array(W * H)
        for (const i of mask) inside[i] = 1
        const track = ([x0, y0, x1, y1], bw = 26, bh = 14) => {
          const X = [],
            Y = []
          for (let y = y0; y < y1; y += bh)
            for (let x = x0; x < x1; x += bw) {
              let ok = true
              for (const [a, b] of [
                [-12, -7],
                [bw + 12, -7],
                [-12, bh + 7],
                [bw + 12, bh + 7],
                [bw >> 1, bh >> 1]
              ])
                ok &&= !!inside[(y + b) * W + x + a]
              if (!ok) continue
              let best = 1e9,
                still = 0,
                at = [0, 0]
              for (let v = -7; v <= 7; v++)
                for (let u = -12; u <= 12; u++) {
                  let e = 0
                  for (let b = 0; b < bh; b++)
                    for (let a = 0; a < bw; a++)
                      e += Math.abs(C.g[(y + b + v) * W + x + a + u] - A.g[(y + b) * W + x + a])
                  if (!u && !v) still = e
                  if (e < best) {
                    best = e
                    at = [u, v]
                  }
                }
              if (best <= still * 0.95) {
                X.push(at[0])
                Y.push(at[1])
              }
            }
          const mid = a => (a.length ? +(2.5 * a.sort((s, v) => s - v)[a.length >> 1]).toFixed(1) : 0)
          return { 块: X.length, 每秒像素: [mid(X), mid(Y)] }
        }
        return {
          水面像素: mask.length,
          泛白: ((100 * white) / mask.length).toFixed(2) + '%',
          单帧闪烁: ((100 * jump) / mask.length).toFixed(3) + '%',
          四成秒变化: +(diff / mask.length).toFixed(2),
          荷塘流向: track([330, 560, 860, 830]),
          桥洞流向: track([640, 560, 850, 650], 16, 10)
        }
      }
      // Same instant with and without the wave field: does a wake show?
      window.wake = n => {
        const s = window.setup(n),
          A = grey()
        w.env.waves.reset()
        const B = grey()
        let seen = 0,
          sum = 0
        for (let i = 0; i < A.g.length; i++) {
          const d = Math.abs(A.g[i] - B.g[i])
          if (d > 8) {
            seen++
            sum += d
          }
        }
        return { 波高: s.波高, 可见像素: seen, 平均明暗差: +(sum / Math.max(1, seen)).toFixed(1) }
      }
      // Graphics time from the driver; the clock on this side only sees the
      // processor, which is busy with the other hundred and fifty draws.
      window.cost = async n => {
        w.renderer.setPixelRatio(2)
        w.renderer.setSize(innerWidth, innerHeight, false)
        window.setup(n)
        const gl = w.renderer.getContext(),
          ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'),
          sheet = w.land.pond.sheet,
          time = { on: [], off: [] }
        if (!ext) return { 显卡计时: '不可用' }
        // Frames follow without pause, so the chip keeps its speed. Even frames
        // time everything, odd ones only the draw of the sheet itself.
        const before = sheet.onBeforeRender,
          after = sheet.onAfterRender,
          asked = []
        let q = null
        for (let k = 0; k < 72; k++) {
          const whole = k % 2 === 0
          q = gl.createQuery()
          let used = whole
          if (whole) gl.beginQuery(ext.TIME_ELAPSED_EXT, q)
          else {
            sheet.onBeforeRender = () => {
              if (!used) {
                used = true
                gl.beginQuery(ext.TIME_ELAPSED_EXT, q)
                sheet.onAfterRender = () => {
                  gl.endQuery(ext.TIME_ELAPSED_EXT)
                  sheet.onAfterRender = after
                }
              }
            }
          }
          w.draw(0.016, false)
          if (whole) gl.endQuery(ext.TIME_ELAPSED_EXT)
          sheet.onBeforeRender = before
          if (k > 11 && used) asked.push([whole ? 'on' : 'off', q])
          if (k % 4 === 3) await new Promise(r => setTimeout(r, 0))
        }
        for (const [kind, q] of asked) {
          for (let i = 0; i < 400 && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); i++)
            await new Promise(r => setTimeout(r, 2))
          if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE))
            time[kind].push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6)
          gl.deleteQuery(q)
        }
        const lost = gl.getParameter(ext.GPU_DISJOINT_EXT),
          part = (a, f) => +(a.sort((x, y) => x - y)[Math.floor(a.length * f)] ?? NaN).toFixed(2)
        return {
          像素: el.width + '×' + el.height,
          次数: [time.on.length, time.off.length],
          中断: lost,
          显卡整帧ms: part(time.on, 0.5),
          水面自身ms: [0.25, 0.5, 0.75].map(f => part(time.off, f))
        }
      }
    },
    { K, views }
  )
  return p
}
const save = (n, d) => {
  const file = path.join(shots, '湖光-' + n + '.png')
  fs.writeFileSync(file, Buffer.from(d.split(',')[1], 'base64'))
  registerEvidence(file)
}
try {
  // Three pages share the views. Timing waits until they are closed.
  const hands = Math.min(3, Math.max(measure ? 1 : 0, names.length)),
    queue = [...names]
  const pages = await Promise.all(
    Array.from({ length: hands }, async (_, i) => {
      const p = await open()
      if (!i) lap('页面就绪')
      while (queue.length && !errors.length) {
        const n = queue.shift(),
          r = await p.evaluate(n => window.setup(n), n)
        save(n, await p.evaluate(() => window.photo()))
        if (views[n].crop) save(n + '-细', await p.evaluate(c => window.photo(c), views[n].crop))
        if (r.gl) faults.push(n + ' WebGL ' + r.gl)
        console.log(n, JSON.stringify(r))
      }
      if (i) await p.close()
      return p
    })
  )
  lap('出图')
  if (measure && !errors.length) {
    const p = pages[0]
    for (const n of ['plan', 'lotus']) {
      const m = await p.evaluate(n => window.motion(n), n)
      measurements.motion[n] = m
      console.log('动态', n, JSON.stringify(m))
      if (!(m.水面像素 > 5000)) faults.push(n + ' 没有量到水面')
      if (parseFloat(m.单帧闪烁) > 0.4) faults.push(n + ' 闪烁')
      if (parseFloat(m.泛白) > 1.5) faults.push(n + ' 泛白')
    }
    for (const n of ['ring', 'swim']) {
      const m = await p.evaluate(n => window.wake(n), n)
      measurements.wakes[n] = m
      console.log('涟漪', n, JSON.stringify(m))
      if (m.可见像素 < 4000) faults.push(n + ' 看不出涟漪')
    }
    for (const n of ['plan', 'near', 'beach']) {
      measurements.cost[n] = await p.evaluate(n => window.cost(n), n)
      console.log('耗时', n, JSON.stringify(measurements.cost[n]))
    }
    lap('测量')
  }
  for (const e of errors.slice(0, 5)) console.log('页面信息', e)
  if (errors.length) faults.push('页面报错 ' + errors.length)
  if (remote.length) faults.push('有外部请求')
} finally {
  await browser.close()
}
if (measure) writeJson(resultPath('render', 'water.json'), { ...measurements, errors, faults, remote })
for (const f of faults) console.log('问题', f)
console.log(faults.length ? '未通过' : '通过', ((performance.now() - began) / 1000).toFixed(1) + 's')
process.exitCode = faults.length ? 1 : 0
