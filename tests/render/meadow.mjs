import { screenshot } from '#tools/qa/evidence.mjs'
import { report as resultPath, mkdir } from '#tools/lib/paths.mjs'
const folder = mkdir(resultPath('render'))
const screens = mkdir(resultPath('screens', 'meadow'))
// Actual WebGL perspective, airborne contact, wake and transaction replay.
// Same view, lighting, cat, wind and animation tick. Only the turf texture
// is changed between the pairs of images.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { open, capture } from '#tools/qa/browser.mjs'
import { K } from '#game/world/terrain/units.mjs'
const path = process.argv[2] || folder
const shots = process.argv[3] || screens
for (const dir of [path, shots]) fs.mkdirSync(dir, { recursive: true })
const { p, b, errors, remote } = await open({ width: 1260, height: 840, query: 'test=1&sync=1&clean=1' })
try {
  const rows = await p.evaluate(() => {
    const w = window.meadow,
      r = w.rig,
      k = w.kit,
      t = w.env.turf,
      f = w.field.flora,
      U = w.unit
    const fixed = n => +n.toFixed(4)
    const reset = (x, z, yaw) => {
      k.reset({ x: x / U, z: z / U, yaw })
      r.reset()
      w.env.air.change({ power: 0.35, preset: '晴夏', cycle: false, season: '随天气', time: '随天气' }, true)
    }
    function aim(yaw, angle, zoom) {
      r.yaw = (yaw * Math.PI) / 180
      r.angle = (angle * Math.PI) / 180
      r.zoom = zoom
      w.flush()
    }
    const orbit = []
    reset(-8.89, 93.56, -1.415)
    w.step(52, {})
    for (const zoom of [6.1, 9, 16.46, 24, 34, 43, 67, 84, 117, 138, 164, 199, 235, 265, 304]) {
      aim(-48, 24.5, zoom)
      orbit.push({
        zoom,
        grass: structuredClone(w.turf.stats),
        flowers: structuredClone(f.stats),
        submitted: w.renderer.info.render.triangles
      })
    }
    const stats = () => {
      const values = t.save()
      let max = 0,
        area = 0,
        reach = 0,
        bend = 0,
        pressed = 0
      for (let i = 0; i < values.length; i += 12) {
        const p = values[i + 6],
          v = Math.hypot(...values.subarray(i + 2, i + 4))
        max = Math.max(max, p)
        bend = Math.max(bend, v)
        const d = Math.hypot(values[i] / 12 - k.g.o.x, values[i + 1] / 12 - k.g.o.z)
        if (p > 0.12) {
          area++
          reach = Math.max(reach, d)
        }
        if (v > 0.21) pressed++
      }
      const on = f.plants.filter(a => t.read(a.x / U, a.z / U)[2] > 0.1).length
      return {
        state: k.st.id,
        t: fixed(k.st.t),
        pressure: fixed(max),
        bend: fixed(bend),
        area: fixed(area / 144),
        swept: fixed(pressed / 144),
        reach: fixed(reach),
        flowers: on
      }
    }
    // Keep the original airborne test independent from the companion.
    // With both visible, record whose contact produced the remaining load.
    const rawStamp = t.stamp.bind(t)
    let friendLoad = 0,
      perchedLoad = 0
    t.stamp = (x, z, r, v, ...args) => {
      const b = w.env.buddy
      if (x === b.x && z === b.z) {
        if (b.flight || b.state === '头顶') perchedLoad = Math.max(perchedLoad, v)
        else friendLoad = Math.max(friendLoad, v)
      }
      rawStamp(x, z, r, v, ...args)
    }
    w.ui.buddy('伴行')
    reset(-31, 59, 1.59)
    w.step(55, {})
    k.d.request('跳跃')
    w.step(125, { x: 1, z: 0 })
    w.ui.buddy('头顶')
    w.step(212, {})
    const perched = w.env.buddy.state
    delete t.stamp
    w.ui.buddy('独处')
    reset(-31, 59, 1.59)
    w.step(55, {})
    const feet = w.env.memo.pads.map(({ x, z }) => fixed(t.read(x, z)[2]))
    const ground = stats(),
      jump = [],
      stamp = t.stamp.bind(t)
    let load = 0
    t.stamp = (...args) => {
      load = Math.max(load, args[3])
      stamp(...args)
    }
    k.d.request('跳跃')
    for (let i = 0; i < 140; i += 4) {
      load = 0
      w.step(4, { x: 1, z: 0 })
      const dy = k.s.body.h
      const rec = {
        ...stats(),
        dy: fixed(dy),
        padY: fixed(Math.min(...w.env.memo.pads.map(a => a.y)) - k.g.raise)
      }
      rec.load = fixed(load)
      jump.push(rec)
    }
    delete t.stamp
    reset(-44.45, 59, Math.PI / 2)
    w.step(10, {})
    w.step(94, { x: 1, z: 0, fast: true })
    const run = stats()
    aim(-52, 49, 7.89)
    const wake = t.save()
    const sleepers = []
    for (let i = 0; i < 125; i++) {
      if ([0, 6, 12, 24, 42, 60, 90, 120].includes(i)) sleepers.push({ s: fixed(i / 60), ...stats() })
      t.advance(k.g.o.x, k.g.o.z)
    }
    t.restore(wake)
    w.flush()
    window.goGrass = step => {
      t.restore(wake)
      if (step < 0) t.reset()
      else for (let a = 0; a < step; a++) t.advance(k.g.o.x, k.g.o.z)
      w.flush()
    }
    const gl = w.renderer.getContext()
    // Measure the motion of real blades without the colour change on the soil.
    // The same GPU positions and pressure texture are reused. Red is only the
    // distance from root to tip, green is coverage, no marker or lighting.
    const layer = w.turf.levels[2]
    const pass = new w.scene.constructor()
    const ink = new layer.material.constructor({
      vertexShader: layer.material.vertexShader,
      fragmentShader: 'varying float tip; void main(){gl_FragColor=vec4(tip,1.,0.,1.);}',
      uniforms: layer.material.uniforms,
      side: layer.material.side
    })
    const blade = new layer.constructor(layer.geometry, ink)
    blade.frustumCulled = false
    pass.add(blade)
    const pixels = (isolated = false) => {
      w.flush()
      if (isolated) {
        w.renderer.clear()
        w.renderer.render(pass, w.camera)
      }
      const a = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4)
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, a)
      return a
    }
    const before = pixels(),
      diff = after => {
        let n = 0
        for (let i = 0; i < before.length; i += 4)
          if (
            Math.abs(before[i] - after[i]) +
              Math.abs(before[i + 1] - after[i + 1]) +
              Math.abs(before[i + 2] - after[i + 2]) >
            21
          )
            n++
        return n
      }
    window.goGrass(-1)
    const changed = diff(pixels())
    window.goGrass(0)
    const replay = diff(pixels())
    // Use the very same 3D pose and solver snapshot at every distance.
    const contact = []
    for (const zoom of [12, 27, 48, 85, 137, 206, 304]) {
      aim(-48, 24.5, zoom)
      const image = pixels(),
        tiles = w.turf.stats.tiles.slice()
      const blades = w.turf.stats.blades
      const tips = pixels(true)
      const measure = (image, p = pixels()) => {
        let visible = 0,
          bold = 0,
          energy = 0
        for (let i = 0; i < image.length; i += 4) {
          const v =
            Math.abs(p[i] - image[i]) + Math.abs(p[i + 1] - image[i + 1]) + Math.abs(p[i + 2] - image[i + 2])
          visible += v > 21
          bold += v > 69
          energy += v
        }
        return { visible, bold, energy }
      }
      window.goGrass(-1)
      const relaxed = pixels(),
        upright = pixels(true)
      const gap = measure(image, relaxed),
        tipGap = measure(tips, upright)
      window.goGrass(9)
      const fresh = measure(relaxed)
      window.goGrass(120)
      const back = measure(relaxed),
        tipBack = measure(upright, pixels(true))
      window.goGrass(0)
      const exact = measure(image),
        tipExact = measure(tips, pixels(true))
      contact.push({
        zoom,
        blades,
        tiles,
        tips: { pressed: tipGap, after2s: tipBack, replay: tipExact },
        pressed: gap,
        after150ms: fresh,
        after2s: back,
        replay: exact
      })
    }
    ink.dispose()
    window.goGrass(0)
    aim(-52, 49, 7.89)
    return {
      friendLoad,
      perchedLoad,
      perched,
      orbit,
      ground,
      feet,
      jump,
      run,
      sleepers,
      changed,
      replay,
      contact,
      sizes: f.plants.map(p => fixed(p.s / U)),
      gl: gl.getError()
    }
  })
  for (const [n, label] of [
    [0, '草甸 · 跑过'],
    [-1, '草甸 · 无迹'],
    [25, '草甸 · 抬起'],
    [120, '草甸 · 复原']
  ]) {
    await p.evaluate(n => window.goGrass(n), n)
    if (capture(label)) await screenshot(p, { path: shots + '/' + label + '.png' })
  }
  fs.writeFileSync(path + '/草甸检验.json', JSON.stringify({ unit: K, ...rows }, null, 2) + '\n')
  console.log(
    'zoom / blades / triangles / flowers',
    rows.orbit.map(a => [a.zoom, a.grass.blades, a.grass.triangles, a.flowers.shown].join('/')).join(' ')
  )
  console.log(
    'standing',
    rows.ground,
    rows.feet,
    'run',
    rows.run,
    'visible pixels',
    rows.changed,
    rows.replay
  )
  console.log(
    'air',
    rows.jump
      .filter(q => q.padY > 0.49)
      .map(q => [q.t, q.dy, q.padY, q.pressure, q.load].join('/'))
      .join(' ')
  )
  console.log('wake', rows.sleepers.map(q => [q.s, q.pressure, q.reach, q.bend].join('/')).join(' '))
  console.log(
    '从近景到全景',
    rows.contact
      .map(c => [c.zoom, c.pressed.visible, c.pressed.bold, c.after2s.visible, c.replay.visible].join('/'))
      .join(' ')
  )
  console.log(
    '远景层草叶几何变化',
    rows.contact
      .map(c => [c.zoom, c.tips.pressed.visible, c.tips.after2s.visible, c.tips.replay.visible].join('/'))
      .join(' ')
  )
  for (const r of rows.contact) {
    assert(r.tiles[2] > 0)
    if (r.zoom <= 27) assert(r.tiles[0] > 0 && r.tiles[1] > 0)
    if (r.zoom >= 85) assert(r.tiles[0] === 0 && r.tiles[1] === 0)
    assert(r.replay.visible === 0 && r.pressed.visible > 42 && r.pressed.bold > 100)
    assert(r.tips.pressed.visible > 12 && r.tips.replay.visible === 0)
    assert(r.after2s.visible < r.pressed.visible * 0.05)
    assert(r.tips.after2s.visible < r.tips.pressed.visible * 0.05)
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(remote, [])
  assert.equal(rows.gl, 0)
  assert(rows.orbit.every(q => q.grass.blades > 2000 && q.flowers.shown > 0))
  const overview = rows.orbit.at(-1)
  assert.equal(overview.flowers.shown, overview.flowers.plants)
  assert.equal(overview.flowers.near, 0)
  console.log('伙伴着地 / 上头', rows.friendLoad, rows.perched, rows.perchedLoad)
  assert.ok(rows.friendLoad > 0.81 && rows.perchedLoad === 0 && rows.perched === '头顶')
  const clear = rows.jump.filter(q => q.padY > 1.14)
  assert(clear.length >= 5 && clear.every(q => q.load === 0))
  assert(rows.feet.every(v => v > 0.74))
  assert(rows.ground.flowers > 0)
  assert(rows.sizes.length > 65 && rows.sizes.every(s => s > 0.55 && s < 1.85))
  assert(rows.run.reach > 1.25 && rows.run.swept > 0.25 && rows.changed > 1500 && rows.replay === 0)
  assert(rows.sleepers.at(-1).pressure < 0.02 && rows.sleepers.at(-1).bend < 0.002)
} finally {
  await b.close()
}
