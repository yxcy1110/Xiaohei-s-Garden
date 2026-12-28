// 同一姿势拍原瞳孔和极小瞳孔，两张之差就是瞳孔区域。
// 再分别在保留和隐藏花粉粒子时统计区域里的亮点。
import assert from 'node:assert/strict'
import { writeJson, report } from '#tools/lib/paths.mjs'
import { PNG } from 'pngjs'
import { open } from '#tools/qa/browser.mjs'
const { p, b, errors, remote, snap } = await open({
  screens: report('screens', 'face'),
  width: 640,
  height: 520,
  query: 'test=1&sync=1'
})
const lum = (img, i) => 0.2126 * img.data[i] + 0.7152 * img.data[i + 1] + 0.0722 * img.data[i + 2]
// Measure the turn of the upper contour between two adjacent chords.
// A hard corner where the lid crosses the pupil used to pass the area test.
function pupilTurn(dark, light, side) {
  const width = dark.width,
    contour = []
  const signal = i => lum(light, i) - lum(dark, i)
  const start = Math.floor((side * width) / 2)
  for (let x = start; x < start + width / 2; x++) {
    for (let y = 1; y < dark.height; y++) {
      const i = 4 * (y * width + x)
      const above = signal(i - 4 * width),
        here = signal(i)
      if (here < 82 || above >= 82) continue
      contour.push({ x, y: y - 1 + (82 - above) / (here - above) })
      break
    }
  }
  const n = contour.length
  assert.ok(n > 50, '可测量的瞳孔太小')
  const h = Math.max(3, Math.round(n * 0.036)),
    border = Math.ceil(0.09 * n)
  let peak = 0
  for (let j = border; j < n - border; j++) {
    const a = contour[j - h],
      b = contour[j],
      c = contour[j + h]
    if (c.x - a.x !== 2 * h) continue
    const bend = Math.abs(Math.atan((b.y - a.y) / h) - Math.atan((c.y - b.y) / h))
    peak = Math.max(peak, (bend * 180) / Math.PI)
  }
  return +peak.toFixed(2)
}
const shot = async () => PNG.sync.read(await p.screenshot())
const paint = (size, dust, blink = null) =>
  p.evaluate(
    ([size, dust, blink]) => {
      const w = window.meadow,
        mat = w.cat.skin.uniforms
      w.flush()
      if (size) mat.face_look.value.x = size
      if (blink != null) {
        mat.face_eyeL.value.x = mat.face_eyeR.value.x = blink
        mat.face_lashes.value.x = 0.96
      }
      const hidden = []
      if (!dust)
        w.scene.traverse(o => {
          if (o.name === '花粉与落叶' && o.visible) hidden.push(o)
        })
      for (const o of hidden) o.visible = false
      w.renderer.render(w.scene, w.rig.camera || w.camera)
      for (const o of hidden) o.visible = true
      return hidden.length
    },
    [size, dust, blink]
  )
// A closing eye is one silhouette. Sweep the closure on a frozen scene and read
// each column of the eye from top to bottom: white, pupil, white. A third light
// band is a line drawn across the pupil. The old lash faded in there.
const closing = ([mood, angle]) => {
  const w = window.meadow,
    u = w.cat.skin.uniforms,
    gl = window.eyeRenderer.getContext()
  w.kit.reset({ x: 0, z: 18, yaw: 0 })
  w.kit.d.mood.set(mood)
  w.step(164, {})
  Object.assign(w.rig, { hard: true, yaw: (angle * Math.PI) / 180, zoom: 5.6, angle: 0.061, pan: 0.22 })
  w.flush()
  const W = gl.drawingBufferWidth,
    H = gl.drawingBufferHeight,
    px = new Uint8Array(4 * W * H)
  // Tears are light as well and hang in the same columns.
  u.face_rim.value.y = u.face_rim.value.z = 0
  u.face_lashes.value.x = 0.96
  const draw = (left, right = left) => {
    u.face_eyeL.value.x = left
    u.face_eyeR.value.x = right
    window.eyeRenderer.render(w.scene, w.rig.camera || w.camera)
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px)
    return Float32Array.from(
      { length: W * H },
      (_, i) => 0.2126 * px[4 * i] + 0.7152 * px[4 * i + 1] + 0.0722 * px[4 * i + 2]
    )
  }
  const shut = draw(1),
    wide = draw(0)
  // Only the span of the column that differs between open and shut is eye. The
  // garden behind the head and the ears take no part.
  const sockets = Array.from({ length: W }, (_, x) => {
    let a = -1,
      b = -1
    for (let y = 0; y < H; y++)
      if (Math.abs(wide[y * W + x] - shut[y * W + x]) > 25) {
        if (a < 0) a = y
        b = y
      }
    return a < 0 ? null : [Math.max(0, a - 4), Math.min(H, b + 5)]
  })
  const bands = (image, x) => {
    const [a, b] = sockets[x]
    let count = 0,
      low = Infinity,
      high = 0,
      rising = true
    for (let y = a; y < b; y++) {
      // The pose is fixed. Skip partially covered pixels at the silhouette
      // where MSAA mixes the very edge of the head with the background.
      if (px[4 * (y * W + x) + 3] !== 255) continue
      const v = image[y * W + x]
      low = Math.min(low, v)
      high = Math.max(high, v)
      if (rising && v > low + 20) [rising, high] = [false, v]
      else if (!rising && v < high - 20) [rising, low, count] = [true, v, count + 1]
    }
    return count
  }
  const columns = sockets.flatMap((s, x) => (s && bands(shut, x) < 2 ? [x] : []))
  const rows = []
  for (let level = 0.3; level < 1.001; level += 0.02) {
    const image = draw(Math.min(1, level))
    let area = 0,
      white = 0
    for (const x of columns)
      for (let y = sockets[x][0]; y < sockets[x][1]; y++) {
        const v = image[y * W + x]
        white = Math.max(white, v)
        area += v > 95
      }
    const crossed = columns.filter(x => bands(image, x) > 2).length
    rows.push({ level: +level.toFixed(2), crossed, area, white: +white.toFixed(1) })
  }
  // A wink must not leak light along the middle of the face either.
  const wink = draw(0, 1),
    used = sockets.flatMap((s, x) => (s ? [x] : []))
  let leak = 0
  for (let x = used[0]; x < used.at(-1); x++) {
    if (sockets[x]) continue
    for (let i = x + W * Math.floor(0.25 * H); i < W * Math.floor(0.62 * H); i += W)
      if (wide[i] < 60 && wink[i] > Math.max(wide[i], wink[i - 3], wink[i + 3]) + 8) leak++
  }
  // The open eye keeps perfectly still. The first gap separates the two. At
  // three quarters they touch in the picture, and only the front view decides.
  const gap = used.findIndex((x, i) => i && x - used[i - 1] > 4),
    halves = [used.slice(0, gap), used.slice(gap)]
  let still = gap < 0 ? Infinity : 0
  for (const level of [0.5, 0.84, 1]) {
    const image = draw(0, level)
    const change = halves.map(xs => {
      let most = 0
      for (const x of xs)
        for (let i = x + W * sockets[x][0]; i < W * sockets[x][1]; i += W)
          most = Math.max(most, Math.abs(image[i] - wide[i]))
      return most
    })
    still = Math.max(still, Math.min(...change))
  }
  // A single tear used to leave a dotted vertical line on the forehead
  // where the two sides of the face met. Change only the tear, and also
  // check it is actually visible under the closed lid.
  let forehead = 0,
    drops = 0
  if (mood === '自然') {
    for (const left of [true, false]) {
      u.face_rim.value.y = left ? 0.63 : 0
      u.face_rim.value.z = left ? 0 : 0.83
      const wet = draw(0),
        closed = draw(1)
      for (let i = 0; i < W * H; i++) {
        if (i > W * H * 0.57 && wet[i] > wide[i] + 6) forehead++
        if (closed[i] > shut[i] + 40) drops++
      }
    }
  }
  return { mood, angle, columns: columns.length, leak, still: +still.toFixed(1), forehead, drops, rows }
}
const cases = [
  ['近景站立', {}, [0, 3, 4.2]],
  ['中景', {}, [15, 6, 12]],
  ['远景', {}, [0, 8, 30]],
  ['跳跃空中', { act: '跳跃', steps: 55 }, [0, 2, 6]],
  ['好奇', { mood: '好奇', steps: 90 }, [0, 3, 4.2]],
  ['委屈', { mood: '委屈', steps: 150 }, [0, 3, 4.2]]
]
try {
  // Brightness is compared from one picture to the next, so the light stays.
  await p.evaluate(() =>
    window.meadow.env.air.change({ cycle: false, season: '随天气', time: '随天气' }, true)
  )
  const rows = []
  for (const [name, o, view] of cases) {
    await p.evaluate(
      ([o, [az, el, r]]) => {
        const w = window.meadow,
          d = w.kit.d
        w.kit.reset({ x: 0, z: 18, yaw: 0 })
        w.rig.reset()
        d.mood.set(o.mood || '自然')
        w.step(60, {})
        if (o.act) d.request(o.act)
        if (o.steps) w.step(o.steps, {})
        document.getElementById('hud').style.display = 'none'
        w.rig.yaw = (az * Math.PI) / 180 + d.a
        w.rig.angle = (el * Math.PI) / 180
        w.rig.zoom = r
      },
      [o, view]
    )
    await paint(0, true)
    const full = await shot()
    if (name === '委屈' || name === '近景站立' || name === '跳跃空中') await snap(name)
    const n = await paint(0, false)
    assert.equal(n, 1, name)
    const clean = await shot()
    await paint(0.05, false)
    const tiny = await shot()
    const W = full.width,
      H = full.height,
      inside = new Uint8Array(W * H)
    for (let i = 0; i < W * H; i++) inside[i] = +(lum(tiny, 4 * i) - lum(clean, 4 * i) > 70)
    const stat = () => {
      let count = 0,
        max = 0,
        sum = 0,
        change = 0
      for (let y = 2; y < H - 2; y++)
        for (let x = 2; x < W - 2; x++) {
          let ok = true
          for (let v = -2; v <= 2 && ok; v++)
            for (let u = -2; u <= 2 && ok; u++) ok = !!inside[(y + v) * W + x + u]
          if (!ok) continue
          const at = 4 * (y * W + x)
          const l = lum(full, at)
          change = Math.max(change, Math.abs(l - lum(clean, at)))
          count++
          sum += l
          max = Math.max(max, l)
        }
      return { name, count, change, max, mean: sum / count }
    }
    const row = stat()
    rows.push(row)
    console.log(
      name,
      '内部采样',
      row.count,
      '亮度上界',
      row.max.toFixed(1),
      '花粉差值',
      row.change.toFixed(1)
    )
    assert.ok(row.count > 95, name + ' 眼区过小')
    assert.ok(row.mean < 35 && row.max < 79 && row.change < 3, name + ' 瞳孔内有亮点')
    // Looking down puts the upper limit of the face shader across the dark
    // forehead. A broken white arc here on Metal missed the pupil tests.
    if (name === '近景站立') {
      await p.evaluate(() => {
        const w = window.meadow
        Object.assign(w.rig, { hard: true, yaw: 0.28, angle: 0.56, zoom: 5, pan: 0.28 })
        w.flush()
      })
      const forehead = await shot()
      await snap('俯视额头')
      let leaks = 0
      for (let y = 185; y < 240; y++)
        for (let x = 245; x < 350; x++) if (lum(forehead, 4 * (y * W + x)) > 120) leaks++
      assert.equal(leaks, 0, '额头出现白线')
    }
  }
  // Isolate the ink through a blink. When the signed distance to a
  // rounded lid was lost at 66%, the whole pupil flashed white.
  const blinks = []
  for (const mood of ['自然', '委屈'])
    for (const angle of [0, 44]) {
      await p.evaluate(
        ([mood, angle]) => {
          const w = window.meadow
          w.kit.reset({ x: 0, z: 18, yaw: 0 })
          w.kit.d.mood.set(mood)
          w.step(164, {})
          Object.assign(w.rig, {
            hard: true,
            yaw: (angle * Math.PI) / 180,
            zoom: 4.43,
            angle: 0.061,
            pan: 0.22
          })
        },
        [mood, angle]
      )
      const area = [],
        turns = []
      for (const level of [0, 0.32, 0.51, 0.66, 0.8, 0.93, 1]) {
        await paint(0, false, level)
        const dark = await shot()
        if (level === 0.66 && !angle) await snap(mood + ' · 半闭眼')
        await paint(0.05, false, level)
        const tiny = await shot()
        let pixels = 0
        for (let i = 0; i < dark.data.length; i += 4) if (lum(tiny, i) - lum(dark, i) > 70) pixels++
        area.push(pixels)
        if (!angle && level >= 0.32 && level <= 0.8)
          turns.push([level, pupilTurn(dark, tiny, 0), pupilTurn(dark, tiny, 1)])
      }
      console.log(mood, angle, area.join('/'))
      blinks.push({ mood, angle, area, turns })
      if (!angle) {
        const peak = Math.max(...turns.flatMap(t => t.slice(1)))
        console.log(mood, '上轮廓相邻弦的最大转角', peak)
        assert.ok(peak > 0 && peak < 21, mood + ' 瞳孔折角 ' + JSON.stringify(turns))
      }
      assert.ok(
        area[0] > 9000 && area[2] > 0.46 * area[0] && area[3] > 0.26 * area[0] && area[4] > 0.085 * area[0],
        mood + ' 瞳孔过早消失'
      )
      assert.ok(
        area.at(-1) < 6 && area.every((n, i) => !i || n <= area[i - 1] + 5),
        mood + ' 眨眼中途亮度突变'
      )
    }
  // At 44° the far eye reaches the silhouette. Keep the lights but isolate
  // the mesh so the four-pixel margin can't count grass as another eyelid.
  await p.evaluate(() => {
    const w = window.meadow
    // This sweep draws geometry directly without the garden's multisample
    // target and grading pass. Give the isolated mesh its own MSAA canvas.
    const gl = w.renderer.getContext()
    const r = (window.eyeRenderer = new w.renderer.constructor({
      alpha: true,
      premultipliedAlpha: false,
      antialias: true
    }))
    r.setSize(gl.drawingBufferWidth, gl.drawingBufferHeight, false)
    r.shadowMap.enabled = true
    r.shadowMap.type = w.renderer.shadowMap.type
    w.scene.traverse(o => {
      if (!o.isLight && o !== w.cat.mesh) o.layers.disableAll()
    })
  })
  const sweeps = []
  for (const mood of ['自然', '委屈', '开心'])
    for (const angle of [-14, 44]) {
      const s = await p.evaluate(closing, [mood, angle])
      const at = level => s.rows.find(r => r.level === level)
      const crossed = Math.max(...s.rows.map(r => r.crossed))
      const veil = Math.min(at(0.84).white, at(0.86).white) / at(0.76).white
      // Light that comes back on the way down is a flash. A narrow eye may end
      // in a longer line, so only what exceeds the finished line counts.
      let lowest = Infinity,
        flash = 0
      for (const { area } of s.rows) {
        lowest = Math.min(lowest, area)
        flash = Math.max(flash, area - Math.max(lowest, s.rows.at(-1).area))
      }
      console.log(
        mood,
        angle,
        '横线列数',
        crossed,
        '眼白保持',
        veil.toFixed(3),
        '回亮',
        flash,
        '中缝',
        s.leak,
        '另一只眼变化',
        angle < 0 ? s.still : '不适用'
      )
      sweeps.push({ ...s, crossed, veil, flash })
    }
  await p.evaluate(() => window.eyeRenderer.dispose())
  for (const s of sweeps) {
    const label = s.mood + ' ' + s.angle
    assert.ok(s.columns > 90, label + ' 眼区过小')
    assert.equal(s.crossed, 0, label + ' 瞳孔上有第二条线')
    assert.ok(s.veil > 0.95, label + ' 眼白半透明')
    assert.ok(s.flash < 40, label + ' 闭合途中眼白又变亮')
    assert.equal(s.leak, 0, label + ' 单眼眨时脸中缝漏光')
    if (s.mood === '自然') {
      assert.equal(s.forehead, 0, label + ' 单侧泪滴在额头留下亮线')
      assert.ok(s.drops > 20, label + ' 闭眼时看不到泪滴')
    }
    if (s.angle < 0) assert.ok(s.still <= 1, label + ' 单眼眨牵动了另一只眼')
  }
  assert.deepEqual([...errors, ...remote], [])
  if (process.argv[2]) writeJson(process.argv[2], { rows, blinks, sweeps, errors, remote })
} finally {
  await b.close()
}
