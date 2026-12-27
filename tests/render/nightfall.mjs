// Hours, lamps and low fog on the real page, measured on rendered pixels and
// on driver calls. No view, preset or moment is treated apart in the game.
import assert from 'node:assert/strict'
import { open } from '#tools/qa/browser.mjs'
import { writeJson } from '#tools/lib/paths.mjs'
import { profiles } from '#game/world/lighting/quality.mjs'
import { renderLooks, skies, times } from '#game/world/systems/weather.mjs'
import { K } from '#game/world/terrain/units.mjs'

const { p, b, errors, remote } = await open({ width: 864, height: 576, query: 'test=1&sync=1&clean=1' })
try {
  await p.evaluate(K => {
    const w = window.meadow,
      { kit, rig, renderer, camera, env } = w,
      gl = renderer.getContext()
    const lum = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2],
      linear = v => (v <= 10 ? v / 3295 : ((v / 255 + 0.055) / 1.055) ** 2.4)
    const lab = (window.lab = {
      lum,
      linear,
      sky(preset, time, more = {}) {
        env.air.reset({ preset, power: 0.5, direction: 23, cycle: false, season: '随天气', time, ...more })
      },
      place(x, z, yaw = 0) {
        kit.reset({ x: x / K, z: z / K, yaw })
        w.ui.buddy('独处')
        rig.reset()
      },
      view(yaw, angle, zoom) {
        rig.reset()
        rig.yaw = (yaw * Math.PI) / 180
        rig.angle = (angle * Math.PI) / 180
        rig.zoom = zoom
      },
      frame() {
        w.draw(1, true)
        w.draw(1, true)
        return this.read()
      },
      read() {
        const width = gl.drawingBufferWidth,
          height = gl.drawingBufferHeight,
          data = new Uint8Array(width * height * 4)
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data)
        if (gl.getError() !== gl.NO_ERROR) throw Error('读取帧失败')
        return { data, width, height, calls: renderer.info.render.calls }
      },
      // Mean colour of a few pixels around a point of the garden.
      at({ data, width, height }, x, y, z, r = 3) {
        const q = w.cat.mesh.position.clone().set(x, y, z).project(camera),
          u = Math.round((q.x * 0.5 + 0.5) * width),
          v = Math.round((q.y * 0.5 + 0.5) * height),
          sum = [0, 0, 0, 0]
        let n = 0
        for (let j = v - r; j <= v + r; j++)
          for (let i = u - r; i <= u + r; i++) {
            if (i < 0 || j < 0 || i >= width || j >= height) continue
            for (let c = 0; c < 4; c++) sum[c] += data[(i + j * width) * 4 + c]
            n++
          }
        return n ? sum.map(s => s / n) : null
      }
    })
    lab.place(-8.89, 93.56)
  }, K)

  // 1. Every object of the garden loses about the same share of its light.
  const dark = await p.evaluate(() => {
    const w = window.meadow,
      { lab } = window,
      { scene, rig } = w
    const rows = new Map(),
      kids = scene.children.filter(o => !o.isLight && o.visible),
      layers = new Map()
    rig.exhibit()
    rig.halo = '透明'
    for (const o of kids) o.traverse(m => layers.set(m, m.layers.mask))
    const only = root => {
      for (const [m] of layers) m.layers.disableAll()
      root.traverse(m => (m.layers.mask = layers.get(m)))
    }
    const mean = f => {
      let n = 0,
        s = 0
      for (let i = 0; i < f.data.length; i += 4)
        if (f.data[i + 3] === 255) {
          n++
          s += lab.linear(lab.lum(f.data, i))
        }
      return { n, mean: s / n }
    }
    for (const time of ['白天', '夜晚']) {
      lab.sky('晴夏', time)
      // Pigment alone: lamps and fog have tests of their own below.
      w.env.air.glow = w.env.air.haze = 0
      kids.forEach((o, i) => {
        only(o)
        const m = mean(lab.frame()),
          // Tiles of the ground share a name and count as one.
          name = o.name || o.type + ' ' + i,
          row = rows.get(name) ?? { name, 白天: [0, 0], 夜晚: [0, 0] }
        if (m.n) row[time] = [row[time][0] + m.n, row[time][1] + m.n * m.mean]
        rows.set(name, row)
      })
    }
    for (const [m, mask] of layers) m.layers.mask = mask
    rig.halo = '留白'
    return [...rows.values()]
      .filter(r => r.白天[0] > 1200 && r.夜晚[0] > 1200)
      .map(({ name, 白天: d, 夜晚: n }) => ({ name, pixels: d[0], share: n[1] / n[0] / (d[1] / d[0]) }))
  })
  const shares = dark.map(r => r.share).sort((a, b) => a - b),
    middle = shares[shares.length >> 1]
  console.log(
    '夜间保留的亮度',
    middle.toFixed(3),
    '最小',
    shares[0].toFixed(3),
    '最大',
    shares.at(-1).toFixed(3)
  )
  for (const r of dark) console.log('  ', r.name, r.pixels, r.share.toFixed(3))
  assert.ok(dark.length >= 8)
  assert.ok(middle > 0.08 && middle < 0.4)
  for (const r of dark)
    assert.ok(r.share > middle / 2.2 && r.share < middle * 2.2, `${r.name} 昼夜明暗与周围不一致 ${r.share}`)

  // 2. The black kitten can be read on the meadow, face and outline.
  const read = await p.evaluate(() => {
    const w = window.meadow,
      { lab } = window
    lab.sky('晴夏', '夜晚')
    lab.place(-8.89, 93.56)
    w.step(30, {})
    lab.view((w.kit.d.a * 180) / Math.PI, 8, 6)
    const f = lab.frame(),
      show = w.cat.mesh.visible
    w.cat.mesh.visible = false
    const g = lab.frame()
    w.cat.mesh.visible = show
    const on = [],
      behind = []
    for (let i = 0; i < f.data.length; i += 4)
      if (Math.abs(lab.lum(f.data, i) - lab.lum(g.data, i)) > 14) {
        on.push(lab.lum(f.data, i))
        behind.push(lab.lum(g.data, i))
      }
    on.sort((a, b) => a - b)
    behind.sort((a, b) => a - b)
    const q = (a, k) => a[Math.floor((a.length - 1) * k)]
    return { pixels: on.length, coat: q(on, 0.3), eye: q(on, 0.95), ground: q(behind, 0.5) }
  })
  console.log('夜里的小猫', read)
  assert.ok(read.pixels > 9000)
  assert.ok(read.eye > 135, '眼白太暗')
  assert.ok(read.coat < 50, '黑毛发灰')
  assert.ok(read.ground - read.coat > 25, '轮廓与背景分不开')

  // 3. Real light from the door on the flagstones: warm, falling off evenly.
  const floor = await p.evaluate(() => {
    const w = window.meadow,
      { lab } = window
    const out = {}
    for (const [name, preset, time] of [
      ['晴夜', '晴夏', '夜晚'],
      ['雨夜', '山雨', '夜晚']
    ]) {
      lab.sky(preset, time)
      lab.place(6, -40, 0.2)
      w.step(20, {})
      lab.view(12, 34, 20)
      const lit = lab.frame()
      w.env.air.glow = 0
      const off = lab.frame()
      out[name] = []
      for (let z = -66; z <= -34; z += 4) {
        const gains = [12, 14.5, 19].map(x => {
          const a = lab.at(lit, x, 1.72, z),
            b = lab.at(off, x, 1.72, z)
          return [0, 1, 2].map(c => lab.linear(a[c]) - lab.linear(b[c]))
        })
        // The middle of three, so that a leg of the chair does not count.
        gains.sort((a, b) => a[0] - b[0])
        out[name].push({ z, gain: gains[1] })
      }
    }
    return out
  })
  for (const [name, row] of Object.entries(floor)) {
    console.log(name + ' 灯光落在石板上', row.map(r => r.gain[0].toFixed(3)).join(' '))
    // Slabs differ in colour, so the reference is the brightest of the row.
    const peak = Math.max(...row.map(r => r.gain[0]))
    assert.ok(row[0].gain[0] > 0.08, name + ' 门前没有被照亮')
    assert.ok(row[0].gain[0] > 2 * row[0].gain[2], name + ' 灯光不暖')
    assert.ok(row.findIndex(r => r.gain[0] === peak) < 5, name + ' 最亮处不在门前')
    assert.ok((row.at(-1).gain[0] + row.at(-2).gain[0]) / 2 < 0.35 * peak, name + ' 远处没有变暗')
    for (let i = 1; i < row.length; i++)
      assert.ok(Math.abs(row[i].gain[0] - row[i - 1].gain[0]) < 0.5 * peak, name + ' 光有断层')
  }

  // 4. A lamp never stays behind when its wall makes way. Its light does.
  const veil = await p.evaluate(() => {
    const w = window.meadow,
      rows = w.params.u.lampRow.value,
      walls = [1, 0, 2, 2, 11].map(i => w.town.house.meshes[i])
    window.lab.sky('晴夏', '夜晚')
    window.lab.place(-8.89, 93.56)
    w.draw(1, true)
    return walls.map((wall, i) => {
      const { opacity } = wall.material,
        full = rows[i].clone(),
        seen = []
      for (const o of [1, 0.5, 0]) {
        wall.material.opacity = o
        w.night.update(w.env.air, w.camera, w.cat, 0, walls)
        seen.push(rows[i].w)
      }
      wall.material.opacity = opacity
      return { seen, light: rows[i].x / full.x }
    })
  })
  for (const { seen, light } of veil) {
    assert.ok(seen[0] > seen[1] && seen[1] > seen[2] && seen[2] === 0, '光晕没有随墙淡出 ' + seen)
    assert.equal(light, 1)
  }

  // 5. A clear background stays clear, by night, in fog and beside a lamp.
  const clear = await p.evaluate(() => {
    const w = window.meadow,
      { lab } = window,
      out = []
    for (const [preset, time] of [
      ['晴夏', '白天'],
      ['晴夏', '夜晚'],
      ['晨雾', '清晨'],
      ['山雨', '夜晚']
    ]) {
      lab.sky(preset, time)
      // It is a switch: without the reset every second call goes back.
      w.rig.reset()
      w.rig.exhibit()
      const shadow = w.scene.getObjectByName('小院 · 落影'),
        { mask } = shadow.layers
      shadow.layers.disableAll()
      w.rig.halo = '透明'
      const { data, width, height } = lab.frame()
      w.rig.halo = '留白'
      const paper = lab.frame()
      // The same moment without lamps and fog is what they are held against.
      w.rig.halo = '透明'
      w.env.air.glow = w.env.air.haze = 0
      const plain = lab.frame().data
      w.rig.halo = '留白'
      shadow.layers.mask = mask
      let tray = 0,
        leak = 0,
        dirty = 0,
        before = 0,
        solid = 0
      for (let j = 0; j < height; j++)
        for (let i = 0; i < width; i++) {
          const k = (i + j * width) * 4
          if (paper.data[k + 3] !== 255) leak++
          if (data[k + 3] === 255) solid++
          if (data[k + 3] > 0) tray++
          else if (data[k] + data[k + 1] + data[k + 2] > 0) dirty++
          if (plain[k + 3] === 0 && plain[k] + plain[k + 1] + plain[k + 2] > 0) before++
        }
      const corner = [0, width - 1, (height - 1) * width, height * width - 1].map(i => data[i * 4 + 3])
      out.push({ name: preset + time, tray, solid, dirty, before, leak, corner })
    }
    return out
  })
  for (const r of clear) {
    console.log('透明背景', r.name, '覆盖', r.tray, '不透明', r.solid)
    assert.deepEqual(r.corner, [0, 0, 0, 0])
    // Only a streak of rain fainter than half a step of alpha may do that.
    assert.ok(r.dirty <= r.before, r.name + ' 透明处带有颜色 ' + r.dirty)
    if (r.name !== '山雨夜晚') assert.equal(r.dirty, 0)
    assert.equal(r.leak, 0)
    // Falling rain is drawn beside the tray, fog must not be.
    if (r.name !== '山雨夜晚') assert.ok(r.tray < clear[0].tray * 1.03, r.name + ' 外沿多出一圈')
  }

  // 6. Fog parts where the kitten runs and closes again. Drawing never moves it.
  const wake = await p.evaluate(K => {
    const w = window.meadow,
      { lab } = window,
      { mist } = w.env
    lab.sky('晨雾', '清晨')
    lab.place(-84, 40, 1.57)
    w.step(40, {})
    const path = []
    lab.view(180, 48, 27)
    for (let i = 0; i < 125; i++) {
      w.step(2, { x: 1, z: 0.12, fast: true })
      if (i % 25 === 4) path.push([w.kit.g.o.x, w.kit.g.o.z])
    }
    lab.view(180, 48, 27)
    const { renderer, mist: fog } = w
    const gl = renderer.getContext()
    // Read the actual fog attachment. Keep half floats as raw bits so
    // even the least significant bit of a single texel is checked.
    const readFog = () => {
      const { target } = fog
      const ArrayType = renderer.extensions.has('EXT_color_buffer_float') ? Uint16Array : Uint8Array
      const pixels = new ArrayType(target.width * target.height * 4)
      renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, pixels)
      if (gl.getError() !== gl.NO_ERROR) throw Error('读取雾图失败')
      return pixels
    }
    const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i])
    // Retain the inputs of the real fog and grading passes, then repeat
    // just those passes on the very same multisampled scene and depth.
    const render = renderer.render
    let source, grade, run
    renderer.render = function (scene, camera) {
      const target = this.getRenderTarget()
      if (target?.depthTexture && scene === w.scene) source = target
      if (!target) grade = [scene, camera]
      return render.call(this, scene, camera)
    }
    try {
      run = lab.frame()
    } finally {
      renderer.render = render
    }
    // The six simulation fields include cells below the 8-bit upload precision.
    const fields = () =>
      [mist.gap, mist.u, mist.v, mist.sx, mist.sz, mist.p].map(f => new Uint32Array(f.buffer))
    const kept = mist.save(),
      bits = fields().map(f => f.slice()),
      bytes = mist.data.slice(),
      image = readFog()
    if (!source || !grade || fog.render(source) !== fog.target) throw Error('缺少雾图或合成步骤')
    renderer.setRenderTarget(null)
    renderer.render(...grade)
    const fixed = same(image, readFog()) && same(run.data, lab.read().data)
    const again = lab.frame()
    const after = mist.save()
    const still =
      same(bytes, mist.data) &&
      same(kept.at, after.at) &&
      same(kept.box, after.box) &&
      fields().every((f, i) => same(f, bits[i]))
    const repeated = same(image, readFog())
    mist.reset()
    const calm = lab.frame()
    const changed = !same(image, readFog())
    mist.restore(kept)
    const back = lab.frame()
    const recovered = same(image, readFog())
    // Redrawing the water can round a blended MSAA sample differently
    // on D3D11. Check every channel, including unchanged alpha.
    const drift = frame => {
      if (run.width !== frame.width || run.height !== frame.height) throw Error('重复绘制改变了画面尺寸')
      let count = 0,
        peak = 0
      for (let i = 0; i < run.data.length; i++) {
        const d = Math.abs(run.data[i] - frame.data[i])
        if (d && i % 4 === 3) throw Error('重复绘制改变了透明度')
        if (d) count++
        peak = Math.max(peak, d)
      }
      return { count, peak }
    }
    const redraw = drift(again),
      restore = drift(back)
    // Fog is paler than the grass, so an open path is darker than calm fog.
    const y = 4
    const opened = path.slice(1, -1).map(([x, z]) => {
      const a = lab.at(calm, x * K, y, z * K, 9),
        b = lab.at(run, x * K, y, z * K, 9)
      return { gap: mist.read(x, z).gap, lighter: a && b ? lab.lum(a, 0) - lab.lum(b, 0) : null }
    })
    let far = 0
    for (let i = 0; i < 4 * run.width * 40; i += 4)
      far = Math.max(
        far,
        Math.abs(
          lab.lum(run.data, i + run.data.length - 160 * run.width) -
            lab.lum(calm.data, i + calm.data.length - 160 * run.width)
        )
      )
    w.step(1560, {})
    const closed = path.slice(1, -1).map(([x, z]) => mist.read(x, z).gap)
    return {
      still,
      fixed,
      repeated,
      changed,
      recovered,
      redraw,
      restore,
      channels: run.data.length,
      restored: restore.peak,
      opened,
      far,
      closed
    }
  }, K)
  console.log('雾中尾迹', JSON.stringify(wake))
  assert.ok(wake.still, '重复绘制推动了雾')
  assert.ok(wake.fixed, '底图不变时，重复雾化与合成的结果不同')
  assert.ok(wake.repeated, '重绘后的雾图不一致')
  assert.ok(wake.changed, '清空尾迹后雾图应有变化')
  assert.ok(wake.recovered, '恢复尾迹后雾图不一致')
  assert.ok(wake.redraw.peak <= 1, '重新绘制后颜色波动过大')
  // Fewer than one channel per 10,000 (at most 199 at 864 × 576 RGBA).
  assert.ok(Math.max(wake.redraw.count, wake.restore.count) * 10000 < wake.channels, '波动通道过多')
  assert.ok(wake.restored <= 1, '恢复后的雾与原来不同 ' + wake.restored)
  const shown = wake.opened.filter(o => o.lighter !== null)
  assert.ok(shown.filter(o => o.gap > 0.3).length >= 2)
  assert.ok(Math.max(...shown.map(o => o.lighter)) > 9, '画面上看不出尾迹')
  assert.ok(
    wake.closed.every((g, i) => Math.abs(g) < 0.3 * Math.max(0.3, wake.opened[i].gap)),
    '没有回填'
  )

  // 7. Pure black, asked for with a colour below zero, stays black.
  const hole = await p.evaluate(() => {
    const w = window.meadow,
      { lab } = window,
      out = []
    const like = w.scene.getObjectByName('萤火虫'),
      Mesh = like.constructor
    const mat = new like.material.constructor({
      vertexShader: 'void main(){gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}',
      fragmentShader: 'void main(){gl_FragColor=vec4(vec3(-.5),1.);}',
      side: 2
    })
    const geo = like.geometry.clone()
    for (const name of Object.keys(geo.attributes)) if (name !== 'position') geo.deleteAttribute(name)
    const plate = new Mesh(new w.cat.mesh.geometry.constructor(), mat)
    plate.geometry.setAttribute('position', geo.attributes.position.clone())
    plate.geometry.setIndex([0, 1, 2, 0, 2, 3])
    plate.frustumCulled = false
    plate.rotation.x = -Math.PI / 2
    plate.scale.setScalar(3)
    w.scene.add(plate)
    w.night.dress(plate)
    for (const [preset, time, at] of [
      ['晨雾', '清晨', [-30, 40]],
      ['晴夏', '夜晚', [-30, 40]],
      ['山雨', '夜晚', [20, -52]]
    ]) {
      lab.sky(preset, time)
      lab.place(at[0] + 11, at[1])
      lab.view(0, 50, 20)
      plate.position.set(at[0], 9, at[1])
      out.push(lab.at(lab.frame(), at[0], 9, at[1], 2).slice(0, 3))
    }
    w.scene.remove(plate)
    return out
  })
  console.log('纯黑洞口', JSON.stringify(hole))
  for (const c of hole) assert.ok(Math.max(...c) <= 3, '洞口被提亮 ' + c)

  // 8. All hours, looks and budgets use what was prepared while loading.
  const cost = await p.evaluate(
    ({ skies, times, looks, budgets }) => {
      const w = window.meadow,
        { lab } = window,
        { renderer } = w,
        gl = Object.getPrototypeOf(renderer.getContext()),
        link = gl.linkProgram
      let late = 0
      gl.linkProgram = function (...a) {
        late++
        return link.apply(this, a)
      }
      const calls = {}
      lab.place(18, -56, 0.2)
      for (const time of ['白天', '清晨', '夜晚']) {
        lab.sky('晴夏', time)
        lab.view(20, 14, 14)
        calls[time] = lab.frame().calls
      }
      for (const v of budgets) {
        w.graphics.apply(v)
        for (const [i, preset] of skies.entries()) {
          lab.sky(preset, times[1 + (i % 4)])
          w.setStyle(looks[i % looks.length])
          lab.frame()
        }
      }
      w.graphics.apply(budgets.at(-1))
      w.setStyle('绘本')
      // Butterflies sleep through the night and come back in the morning.
      lab.sky('晴夏', '夜晚')
      w.step(1500, {})
      const abed = w.env.butterflies.filter(s => s.cover && s.speed < 0.05).length
      gl.linkProgram = link
      return { late, calls, abed, all: w.env.butterflies.length, small: w.mist.target.width }
    },
    {
      skies: Object.keys(skies),
      times,
      looks: renderLooks,
      budgets: [profiles.轻量, profiles.均衡, profiles.精细]
    }
  )
  console.log('开销', JSON.stringify(cost))
  assert.equal(cost.late, 0, '载入后又编译了着色器')
  assert.ok(cost.calls.夜晚 - cost.calls.白天 <= 4)
  assert.ok(cost.calls.清晨 - cost.calls.白天 <= 2)
  assert.ok(cost.abed >= cost.all * 0.8, '蝴蝶夜里还在飞 ' + cost.abed)
  assert.deepEqual(errors, [])
  assert.deepEqual(remote, [])
  if (process.argv[2]) writeJson(process.argv[2], { dark, read, floor, veil, clear, wake, hole, cost })
  console.log('时段、灯火与晨雾通过')
} finally {
  await b.close()
}
