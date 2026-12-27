// Measure the actual rendered contribution, not the instance count. Compare
// the same scene twice with the six falling layers enabled and disabled.
import assert from 'node:assert/strict'
import { open } from '#tools/qa/browser.mjs'
import { climates } from '#tools/qa/climate.mjs'
import { writeJson, report, sha256 } from '#tools/lib/paths.mjs'
const { p, b, errors, remote, snap } = await open({
  width: 960,
  height: 600,
  query: 'test=1&sync=1&clean=1',
  screens: report('screens', 'climate')
})
try {
  const result = await p.evaluate(() => {
    const w = window.meadow,
      r = w.rig,
      gl = w.renderer.getContext(),
      rad = Math.PI / 180
    const drops = []
    w.scene.traverse(node => {
      if (node.geometry?.isInstancedBufferGeometry && node.material.uniforms?.snow) drops.push(node.material)
    })
    function pixels() {
      w.flush()
      const data = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4)
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, data)
      return data
    }
    function view(yaw, angle, zoom, density = 1) {
      Object.assign(r, { yaw: yaw * rad, angle: angle * rad, zoom })
      w.params.u.renderBudget.value.z = density
      w.flush()
      const full = pixels()
      drops.forEach(m => (m.visible = false))
      const base = pixels()
      drops.forEach(m => (m.visible = true))
      const W = gl.drawingBufferWidth,
        H = gl.drawingBufferHeight,
        cells = new Array(12).fill(0)
      let count = 0,
        black = 0,
        harsh = 0
      for (let i = 0, k = 0; i < full.length; i += 4, k++) {
        const v =
          Math.abs(full[i] - base[i]) +
          Math.abs(full[i + 1] - base[i + 1]) +
          Math.abs(full[i + 2] - base[i + 2])
        if (v < 12) continue
        count++
        if (v > 240) harsh++
        if (full[i] + full[i + 1] + full[i + 2] < 24 && base[i] + base[i + 1] + base[i + 2] > 150) black++
        cells[Math.floor(((k % W) * 4) / W) + 4 * Math.floor((Math.floor(k / W) * 3) / H)]++
      }
      return {
        yaw,
        angle,
        zoom,
        cover: (100 * count) / W / H,
        cells: cells.filter(v => v > ((W * H) / 12) * 0.0008).length,
        harsh: (100 * harsh) / W / H,
        black
      }
    }
    const rows = []
    for (const sky of ['山雨', '初雪']) {
      w.ui.go(0)
      w.env.air.change(
        { preset: sky, cycle: false, season: '随天气', time: '随天气', power: 0.86, direction: 23 },
        true
      )
      w.step(24, {})
      const sweep = [6, 9, 16, 27, 40, 61, 90, 150, 206, 304].map(z => view(-48, 16, z))
      w.ui.go(5)
      w.step(24, {})
      const orbit = []
      for (const z of [12, 52, 304]) {
        for (const a of [0, 60, 120, 180, 240, 300]) orbit.push(view(a, 20, z))
        for (const a of [5, 55, 84]) orbit.push(view(-48, a, z))
      }
      const budget = [1, 0.42, 0].map(level => view(-48, 20, 16, level).cover)
      rows.push({ sky, sweep, orbit, budget })
    }
    w.params.u.renderBudget.value.z = 1
    w.flush()
    const blocked = []
    const rooms = w.town.house.meshes.slice(0, 3)
    for (const zoom of [8, 12, 19]) {
      for (let yaw = 0; yaw < 360; yaw += 6) {
        Object.assign(r, { yaw: yaw * rad, angle: 20 * rad, zoom })
        // Solve the real camera and fades without drawing 180 duplicates.
        r.follow(w.kit, 1, true, w.cat.display)
        r.hide(w.town.walls, 1, [])
        const head = w.cat.display.headWorld,
          aim = head.clone().project(w.camera)
        const ray = w.rayAt(((aim.x + 1) * innerWidth) / 2, ((1 - aim.y) * innerHeight) / 2)
        const room = ray
          .intersectObjects(
            rooms.filter(o => o.visible),
            false
          )
          .find(o => o.distance < head.distanceTo(w.camera.position))
        if (room) blocked.push([yaw, zoom, room.object.name])
      }
    }
    return { rows, blocked, layers: drops.length, gl: gl.getError() }
  })
  assert.equal(result.layers, 6)
  assert.equal(result.gl, 0)
  assert.deepEqual(result.blocked, [])
  for (const r of result.rows) {
    const rows = r.sweep.concat(r.orbit)
    console.log(
      r.sky,
      '覆盖 %',
      rows.map(q => q.cover.toFixed(2)).join(' '),
      '格数下界',
      Math.min(...rows.map(q => q.cells)),
      '预算',
      r.budget
    )
    assert.ok(
      rows.every(q => q.cover > 0.25 && q.cover < 18 && q.cells >= 5 && !q.black),
      r.sky
    )
    assert.ok(r.budget[0] > r.budget[1] && r.budget[1] > 0.12 && r.budget[2] < 0.002)
  }
  result.gallery = {}
  for (const { season, preset, name } of climates) {
    await p.evaluate(
      ([season, preset]) => {
        const w = window.meadow
        w.env.air.change({ season, preset, cycle: false, time: '随天气' }, true)
        w.ui.go(0)
        w.ui.say('')
        w.rig.exhibit()
        w.flush(18, {})
      },
      [season, preset]
    )
    const bytes = await snap(name, { type: 'jpeg', quality: 90 })
    if (bytes) result.gallery[name] = sha256(bytes)
  }
  assert.deepEqual([...errors, ...remote], [])
  if (process.argv[2]) writeJson(process.argv[2], result)
} finally {
  await b.close()
}
