// The crossing on the real offline page, after the full paint pass: solid
// black in every style and hour, on lawn, slope, step and paving. The body
// passes through the opening, and none of it shows beside or below it.
import assert from 'node:assert/strict'
import { open } from '#tools/qa/browser.mjs'
import { writeJson } from '#tools/lib/paths.mjs'
import { gateRadius, gateOpening, gateDrop } from '#game/life/gate.mjs'

const cases = [
  ['草地', { x: 2.8, z: 21, yaw: -1.84 }, '晴夏', '绘本', 14],
  ['矮坡', { x: -18, z: 12, yaw: 0 }, '金秋', '澄光', 20],
  ['高差', { x: -10, z: 13, yaw: 0 }, '夕照', '水彩', 26],
  ['下坡', { x: -19.2, z: 26.8, yaw: 0 }, '山雨', '赛璐璐', 12],
  ['雪院', { x: 8.4, z: -10, yaw: 0 }, '初雪', '夏日手绘', 34],
  ['院中', { x: -5.4, z: -10, yaw: 0 }, '晴夏', '水彩', 62]
]
const { p, b, errors, remote } = await open({ width: 640, height: 440, query: 'test=1&sync=1&clean=1' })
try {
  const { rows, foliage } = await p.evaluate(crossings, { cases, radius: gateRadius })
  for (const r of rows)
    console.log(
      r.name.padEnd(4, '　'),
      r.preset,
      r.style,
      '最亮',
      r.brightest,
      '彩边',
      r.halo,
      '残留小猫像素',
      r.leftover,
      '露地下',
      r.under,
      '越过洞沿',
      r.beside,
      '开口',
      r.open.map(v => v.toFixed(2)).join(' ')
    )
  const other = await p.evaluate(playback)
  if (process.argv[2]) writeJson(process.argv[2], { rows, foliage, other, errors, remote })
  for (const { frame, pixels, covered } of foliage) {
    assert.ok(pixels > 1600, '晨雾洞面样本不足 ' + pixels)
    assert.ok(covered <= 6, '第 ' + frame + ' 帧有植被穿入洞面 ' + covered)
  }
  assert.equal(rows.length, cases.length)
  for (const r of rows) {
    const at = r.name + ' ' + r.style
    assert.ok(r.pixels > 3000, at + ' 样本不足 ' + r.pixels)
    assert.equal(r.brightest, 0, at + ' 洞口不是纯黑 ' + r.brightest)
    assert.ok(r.halo <= 6, at + ' 洞口外沿发亮 ' + r.halo)
    assert.equal(r.leftover, 0, at + ' 小猫没有完全进洞')
    assert.equal(r.under, 0, at + ' 身体露到地下')
    assert.equal(r.beside, 0, at + ' 身体穿过洞外的地面')
    assert.ok(r.sunk > 4 && r.risen > 4, at + ' 进出过程缺少遮挡')
    // The disc grows and shrinks a little per frame, the two overlap in time.
    assert.ok(r.open[0] < 0.2 && r.open.at(-1) < 0.02 && Math.max(...r.open) > 0.99, at)
    assert.ok(r.leap < 0.31, at + ' 洞口开合有跳变 ' + r.leap)
    assert.ok(r.clean, at + ' 结束后仍有残留')
  }
  assert.deepEqual(other.seek, other.live, '定位到同一步的画面不一致')
  assert.ok(other.live.length === 5 && new Set(other.live.map(r => r.cat)).size === 5)
  // An interruption sets the kitten back on the ground without a jump.
  assert.ok(other.depth < -0.9, '打断时小猫应在洞中 ' + other.depth)
  assert.ok(other.climb.every((v, i) => !i || v >= other.climb[i - 1] - 1e-6))
  assert.ok(Math.max(...other.climb.map((v, i) => (i ? v - other.climb[i - 1] : 0))) < 0.45, '打断后突然弹出')
  assert.ok(Math.abs(other.climb.at(-1)) < 1e-6 && other.closed, '打断后没有收口')
  assert.deepEqual([...errors, ...remote], [])
  // The timetable behind the picture.
  for (let t = 0; t <= 34; t += 0.05) {
    if (gateDrop(t) < 0) assert.ok(gateOpening(t < 14 ? 0 : 1, t) > 0.97, '小猫经过时洞口没有全开 ' + t)
  }
} finally {
  await b.close()
}

function crossings({ cases, radius }) {
  const w = window.meadow,
    { renderer: r, cat } = w,
    gl = r.getContext(),
    rad = Math.PI / 180,
    K = w.unit
  const W = gl.drawingBufferWidth,
    H = gl.drawingBufferHeight
  const ends = []
  w.actors.traverse(o => {
    if (o.name === '墨洞') ends.push(o)
    if (o.name === '投放 · 影与涟漪' && o.isInstancedMesh) return
    if (/涟漪/.test(o.name)) throw Error('旧的彩色门仍在场景里')
  })
  if (ends.length !== 2) throw Error('应有两个墨洞')
  const read = () => {
    const a = new Uint8Array(W * H * 4)
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, a)
    return a
  }
  const paint = () => {
    w.draw(1 / 60, true)
    return read()
  }
  const plain = () => {
    r.setRenderTarget(null)
    r.clear()
    r.render(w.scene, w.camera)
    return read()
  }
  const black = ends[0].material,
    white = black.clone()
  white.fragmentShader = 'void main(){gl_FragColor=vec4(1.);}'
  // Drawn last and without a depth test, so that snow and grass in front of
  // an opening are not mistaken for a tint of its black.
  const dress = (m, front = true) => {
    m.transparent = front
    m.depthTest = !front
    for (const o of ends) {
      o.material = m
      o.renderOrder = front ? 9999 : 0
    }
  }
  const none = black.clone()
  none.fragmentShader = 'void main(){discard;}'
  const rows = cases.map(([name, spot, preset, style, el]) => {
    w.env.life.reset()
    w.kit.reset(spot)
    w.env.air.change({ preset, cycle: false, season: '随天气', time: '随天气' }, true)
    w.setStyle(style)
    w.step(4, {})
    if (!w.env.life.command('穿梭', w.kit)) throw Error(name)
    const row = {
      name,
      preset,
      style,
      pixels: 0,
      brightest: 0,
      halo: 0,
      leftover: -1,
      under: 0,
      beside: 0,
      sunk: 0,
      risen: 0,
      open: [],
      leap: 0
    }
    const seen = [0, 0]
    let last = 0,
      shot = false
    const frame = () => w.env.life.q.task?.frame ?? -1
    for (let i = 0; i < 90 && frame() < 0.8; i++) w.step(1, {})
    if (frame() < 0) throw Error(name + ' 没有就地开门：' + w.env.life.q.message)
    for (; frame() > 0; w.step(1, {})) {
      const t = frame()
      // Both discs are drawn from the state of this very step.
      if (t - last < 0.99 && last) continue
      last = t
      const side = +(t >= 14),
        { home, target } = w.env.life.q.task
      const mid = side ? target : home
      Object.assign(w.rig, { yaw: 0.9 + 0.4 * side, angle: el * rad, zoom: 10, hard: true })
      w.draw(1 / 60, true)
      for (let i = 0; i < 2; i++) {
        const box = ends[i].geometry.attributes.position.array
        const size = ends[i].visible ? box[box.length - 1 - 3 * 71] / radius : 0
        row.leap = Math.max(row.leap, Math.abs(size - seen[i]))
        seen[i] = size
      }
      row.open.push(seen[side])
      // Skin against the disc: nothing below it, nothing out of its rim.
      const m = cat.mesh.matrixWorld.elements,
        disc = ends[side].geometry.attributes.position.array
      const top = ends[side].position.y
      let deep = 0
      if (ends[side].visible && t > 5.5 && t < 25)
        for (let i = 0; i < cat.pos.length; i += 3) {
          const a = cat.pos[i],
            b = cat.pos[i + 1],
            c = cat.pos[i + 2]
          const x = (m[0] * a + m[4] * b + m[8] * c + m[12]) / K - mid.x,
            y = (m[1] * a + m[5] * b + m[9] * c + m[13]) / K - top,
            z = (m[2] * a + m[6] * b + m[10] * c + m[14]) / K - mid.z
          if (y > 0.5) continue
          // The disc lies 0.07 over the soil, in nine rings of 72 points.
          // Take the lowest neighbour, since a point may lie at a step.
          const r = Math.hypot(x, z),
            ring = Math.max(2, Math.min(9, Math.round((9 * r) / radius))),
            ray = Math.round((Math.atan2(x, z) / (2 * Math.PI) + 1) * 72)
          let soil = Infinity
          for (let i = -1; i < 2; i++)
            for (const k of [ring - 1, Math.min(9, ring + 1)])
              soil = Math.min(soil, disc[3 * (1 + (k - 1) * 72 + ((ray + i) % 72)) + 1] - 0.07)
          if (y < soil - 0.32) row.under++
          if (y > soil - 0.02) continue
          deep++
          if (r > radius) row.beside++
        }
      if (deep > 200) row[side ? 'risen' : 'sunk']++
      if (shot || t < 13.4) continue
      shot = true
      // Between the two halves there is no kitten to be seen at all.
      // A few pixels of the courtyard flicker between two equal depths in any
      // two renders. Alternate, and count what follows the kitten every time.
      const pairs = Array.from({ length: 6 }, () =>
        [true, false].map(on => {
          cat.mesh.visible = on
          return plain()
        })
      )
      cat.mesh.visible = true
      const [[full, empty]] = pairs
      row.leftover = 0
      for (let i = 0; i < full.length; i++)
        if (Math.abs(full[i] - empty[i]) > 2 && pairs.every(q => q[0][i] === full[i] && q[1][i] === empty[i]))
          row.leftover++
      // Painted frames: as shipped, with the same discs in white, without.
      Object.assign(w.rig, { yaw: 0.9, angle: el * rad, zoom: 10, hard: true })
      paint()
      dress(black)
      const ink = paint()
      dress(white)
      const chalk = paint()
      dress(none)
      const bare = paint()
      dress(black, false)
      const inside = new Uint8Array(W * H),
        box = [W, 0, H, 0]
      for (let i = 0; i < inside.length; i++) {
        const k = 4 * i
        if (chalk[k] + chalk[k + 1] + chalk[k + 2] - ink[k] - ink[k + 1] - ink[k + 2] <= 330) continue
        inside[i] = 1
        const x = i % W,
          y = (i / W) | 0
        box[0] = Math.min(box[0], x)
        box[1] = Math.max(box[1], x)
        box[2] = Math.min(box[2], y)
        box[3] = Math.max(box[3], y)
      }
      const near = (x, y, d) => {
        let n = 0
        for (let u = -d; u <= d; u += d) for (let v = -d; v <= d; v += d) n += inside[(y + v) * W + x + u]
        return n
      }
      for (let y = Math.max(8, box[2] - 8); y < Math.min(H - 8, box[3] + 8); y++)
        for (let x = Math.max(8, box[0] - 8); x < Math.min(W - 8, box[1] + 8); x++) {
          const k = 4 * (y * W + x)
          const n = near(x, y, 2)
          if (n === 9) {
            row.pixels++
            row.brightest = Math.max(row.brightest, ink[k], ink[k + 1], ink[k + 2])
          } else if (!inside[y * W + x] && !near(x, y, 1) && near(x, y, 6)) {
            // A rim, a glow or sparks would make the surroundings brighter.
            const more = Math.max(ink[k] - bare[k], ink[k + 1] - bare[k + 1], ink[k + 2] - bare[k + 2])
            if (more > 24) row.halo++
          }
        }
    }
    w.flush(4, {})
    row.clean = ends.every(o => !o.visible) && w.params.u.gateAt.value.every(g => g.w === 0)
    return row
  })

  // A fern rooted on the far half of the exit and fresh grass as it closes.
  // Keep the real depth test: a wall, a step or the returning kitten masks
  // the same pixels in both renders. Only the ground cover is switched out.
  const footprint = () => {
    dress(black, false)
    const dark = plain()
    dress(white, false)
    const light = plain()
    dress(black, false)
    const area = new Uint8Array(W * H)
    for (let i = 0; i < area.length; i++) {
      const k = i * 4
      area[i] = +(light[k] + light[k + 1] + light[k + 2] - dark[k] - dark[k + 1] - dark[k + 2] > 580)
    }
    return area
  }
  w.env.air.change({ preset: '晨雾', season: '随天气', time: '清晨', cycle: false }, true)
  w.setStyle('绘本')
  w.kit.reset({ x: 2.8, z: 21, yaw: -1.84 })
  w.env.life.reset()
  w.rig.reset()
  Object.assign(w.rig, { angle: 0.39, pan: -0.2, hard: true, yaw: -3.01, zoom: 11 })
  w.flush(30, {})
  w.env.life.command('穿梭', w.kit)
  const foliage = []
  for (const frame of [13.8, 29]) {
    for (let n = 0; n < 250 && !(w.env.life.q.task?.frame >= frame - 1e-8); n++) w.step(1, {})
    w.flush()
    const live = footprint()
    const plants = [w.field.flora.root, ...w.turf.levels]
    const shown = plants.map(m => m.visible)
    for (const m of plants) m.visible = false
    const bare = footprint()
    plants.forEach((m, i) => (m.visible = shown[i]))
    let pixels = 0,
      covered = 0
    for (let i = 0; i < bare.length; i++)
      if (bare[i]) {
        pixels++
        if (!live[i]) covered++
      }
    foliage.push({ frame, pixels, covered })
  }
  white.dispose()
  none.dispose()
  return { rows, foliage }
}

async function playback() {
  const w = window.meadow,
    t = w.tape,
    holes = []
  w.actors.traverse(o => {
    if (o.name === '墨洞') holes.push(o)
  })
  const sig = a => {
    let h = 0
    for (const v of new Uint8Array(a.buffer, a.byteOffset, a.byteLength)) h = (Math.imul(33, h) ^ v) >>> 0
    return h
  }
  const look = () => {
    w.flush()
    return {
      tick: t.t,
      cat: sig(w.cat.pos),
      at: w.cat.group.position.toArray(),
      holes: holes.map(o => [o.visible, o.visible ? sig(o.geometry.attributes.position.array) : 0])
    }
  }
  w.kit.reset({ x: 2.8, z: 21, yaw: -1.84 })
  t.record()
  w.step(4, {})
  w.ui.play.send('穿梭')
  const live = []
  for (const f of [4, 9, 13.6, 18, 29]) {
    for (let i = 0; i < 700 && !(w.env.life.q.task?.frame >= f); i++) w.step(1, {})
    live.push(look())
  }
  w.step(90, {})
  t.stop(false)
  t.play()
  const seek = []
  for (const i of [3, 0, 4, 2, 1]) {
    await t.seek(live[i].tick)
    seek[i] = look()
  }
  t.stop(false)
  // Step on the walk keys in the middle of the fall.
  w.kit.reset({ x: 2.8, z: 21, yaw: -1.84 })
  w.step(4, {})
  w.env.life.command('穿梭', w.kit)
  for (let i = 0; i < 700 && !(w.env.life.q.task?.frame >= 11); i++) w.step(1, {})
  const height = () => {
    w.draw(1 / 60, true)
    return w.cat.group.position.y - w.kit.g.o.y
  }
  const depth = height()
  w.env.life.interrupt(w.kit)
  const climb = [depth]
  for (let i = 0; i < 50; i++) {
    w.step(1, {})
    climb.push(height())
  }
  return { live, seek, depth, climb, closed: holes.every(o => !o.visible) }
}
