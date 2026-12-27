// No shader program may be linked, nor checked for the first time, once the
// loading screen is gone. The shipping page is played with a real wheel and
// keyboard, then every climate and the staged tricks are visited in test mode.
// The gate counts driver calls, which do not depend on the speed or the load
// of the machine. Frame times are recorded next to them for the reader.
import assert from 'node:assert/strict'
import { launch, monitor } from '#tools/qa/browser.mjs'
import { page, writeJson } from '#tools/lib/paths.mjs'
import { climates } from '#tools/qa/climate.mjs'
import { profiles } from '#game/world/lighting/quality.mjs'
import { renderLooks } from '#game/world/systems/weather.mjs'
import { coinActs } from '#game/life/coin-acts.mjs'
import { pathToFileURL } from 'node:url'
const browser = await launch()
const round = n => +n.toFixed(1)
try {
  const p = await browser.newPage({ viewport: { width: 1264, height: 790 }, offline: true })
  const { errors, remote } = monitor(p)
  await p.addInitScript(() => {
    const log = (window.__warm = { part: '开局', late: [], frames: [], bar: [] })
    const gl = WebGL2RenderingContext.prototype
    const open = () => performance.getEntriesByName('材质就绪').length > 0
    for (const method of ['linkProgram', 'getProgramInfoLog']) {
      const call = gl[method]
      gl[method] = function (...args) {
        const t = performance.now(),
          answer = call.apply(this, args)
        if (open()) log.late.push({ part: log.part, method, ms: performance.now() - t, mesh: log.mesh })
        return answer
      }
    }
    // Names the mesh behind a late program.
    let w
    Object.defineProperty(window, 'meadow', {
      get: () => w,
      set(value) {
        w = value
        const draw = w.renderer.renderBufferDirect
        w.renderer.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
          log.mesh = (scene === null ? '影 · ' : '') + (object.name || object.type) + ' · ' + material.type
          // Count actual colour draws, not just enabled actors or a shadow pass.
          if (scene && log.effect) {
            if (object.name === '墨洞') log.effect.ends.add(object.id)
            if (object.name === '七枚铜钱' && w.kit.st.id === log.effect.id) log.effect.coins = object.count
            if (material === w.mist.material) log.effect.mist++
          }
          return draw.call(this, camera, scene, geometry, material, object, group)
        }
      }
    })
    const raf = window.requestAnimationFrame.bind(window)
    let last = 0
    window.requestAnimationFrame = fn =>
      raf(now => {
        const before = w?.frames,
          t = performance.now()
        fn(now)
        // Exclude animation callbacks from the controls and automation.
        if (w?.running && w.frames !== before) {
          const { rig, kit } = w
          if (last)
            log.frames.push({
              part: log.part,
              gap: now - last,
              task: performance.now() - t,
              zoom: rig.zoom,
              wide: rig.wide,
              yaw: rig.viewYaw,
              x: kit.d.x,
              z: kit.d.z,
              action: kit.st.id
            })
          last = now
        }
      })
    const look = () => {
      const el = document.getElementById('loading')
      if (el) log.bar.push(+el.style.getPropertyValue('--built') || 0)
      if (el || !w) raf(look)
    }
    raf(look)
  })
  const visit = async query => {
    const url = pathToFileURL(page('game'))
    url.search = query
    await p.goto(url.href)
    await p.waitForSelector('#stage[data-ready=true]')
  }
  const part = name => p.evaluate(name => void (window.__warm.part = name), name)
  const read = () =>
    p.evaluate(() => ({
      late: window.__warm.late,
      frames: window.__warm.frames,
      bar: window.__warm.bar,
      programs: window.meadow.renderer.info.programs.length,
      glazes: window.meadow.nearby.veils
        .filter(m => m.material.colorWrite)
        .map(m => window.meadow.renderer.properties.get(m.material).programs?.size || 0),
      diagnostics: window.meadow.renderer.debug.checkShaderErrors,
      marks: performance.getEntriesByType('mark').map(e => [e.name, Math.round(e.startTime)])
    }))

  // The way a player comes in: overview, wheel to the yard, a look round and
  // a run. The same once more, for comparison with programs in place.
  await visit('')
  await p.waitForTimeout(600)
  // A roaming kitten may move by itself. Check the actual input axes while
  // holding W and the trusted key event after the game's handler has run.
  await p.evaluate(() =>
    addEventListener(
      'keydown',
      e => {
        window.__warm.key = { code: e.code, trusted: e.isTrusted, prevented: e.defaultPrevented }
      },
      { once: true }
    )
  )
  await p.keyboard.down('KeyW')
  await p.waitForTimeout(150)
  const blocked = await p.evaluate(() => {
    const { x, z, u, v, fast } = meadow.input.get()
    return { ...window.__warm.key, mode: meadow.control.mode, auto: meadow.env.life.q.auto, x, z, u, v, fast }
  })
  await p.keyboard.up('KeyW')
  assert.deepEqual(blocked, {
    code: 'KeyW',
    trusted: true,
    prevented: true,
    mode: '自主活动',
    auto: true,
    x: 0,
    z: 0,
    u: 0,
    v: 0,
    fast: false
  })
  await p.keyboard.press('t')
  assert.ok(await p.locator('input[name=control][value="自主活动"]').isChecked())
  const manual = p.locator('input[name=control][value="手动带路"]')
  await manual.click()
  assert.ok(await manual.isChecked())
  await p.keyboard.press('Escape')
  assert.ok(await p.evaluate(() => !meadow.control.auto && !meadow.env.life.q.auto && !meadow.ui.opened))
  await p.mouse.move(632, 380)
  for (const lap of ['第一轮', '第二轮']) {
    await part(lap + ' 推近')
    for (let i = 0; i < 14; i++) {
      await p.mouse.wheel(0, -250)
      await p.waitForTimeout(50)
    }
    await p.waitForTimeout(700)
    await part(lap + ' 环视')
    await p.mouse.move(300, 500)
    await p.mouse.down({ button: 'right' })
    await p.mouse.move(1240, 490, { steps: 50 })
    await p.mouse.up({ button: 'right' })
    await part(lap + ' 奔跑')
    await p.keyboard.down('KeyW')
    await p.waitForTimeout(700)
    await p.keyboard.up('KeyW')
    await p.keyboard.down('ShiftLeft')
    for (const key of ['KeyW', 'KeyD', 'KeyS']) {
      await p.keyboard.down(key)
      await p.waitForTimeout(1000)
      await p.keyboard.up(key)
    }
    await p.keyboard.up('ShiftLeft')
    await part(lap + ' 拉远')
    await p.mouse.move(632, 380)
    for (let i = 0; i < 14; i++) {
      await p.mouse.wheel(0, 250)
      await p.waitForTimeout(50)
    }
    await p.waitForTimeout(500)
  }
  const play = await read()
  const parts = [...new Set(play.frames.map(f => f.part))].map(name => {
    const rows = play.frames.filter(f => f.part === name)
    let path = 0,
      turn = 0
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1],
        b = rows[i],
        delta = b.yaw - a.yaw
      path += Math.hypot(b.x - a.x, b.z - a.z)
      turn += Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta)))
    }
    return {
      name,
      frames: rows.length,
      worstGap: round(Math.max(...rows.map(f => f.gap))),
      worstTask: round(Math.max(...rows.map(f => f.task))),
      zoom: round(rows.at(-1).zoom),
      wide: round(rows.at(-1).wide),
      turn: round(turn),
      path: round(path),
      actions: [...new Set(rows.map(f => f.action))]
    }
  })
  console.log('正式入口 程序', play.programs, play.marks.map(m => m.join(' ')).join(' · '))
  for (const r of parts) console.log(' ', r.name, r.frames, '帧 最长间隔', r.worstGap, '主线程', r.worstTask)
  console.log(
    '自主拦截',
    blocked,
    '手动走跑',
    parts.filter(r => r.name.endsWith('奔跑'))
  )

  // Hidden casters, faded walls and rails, rain, snow and gold.
  await visit('test=1&sync=1&view=bonsai')
  const coverage = await p.evaluate(
    async ({ names, profiles, coinActs, renderLooks }) => {
      const w = window.meadow,
        log = window.__warm
      const spots = [
        [4, -58],
        [26, -63],
        [-27.5, -56.7],
        [-80, -27],
        [49.7, -23.9],
        [74, 26],
        [7.2, 4]
      ]
      for (const preset of names) {
        w.env.air.change({ preset, cycle: false, season: '随天气', time: '随天气' }, true)
        for (const [x, z] of spots) {
          log.part = preset + ' ' + x + ',' + z
          w.kit.reset({ x: x / 3.24, z: z / 3.24, yaw: 0 })
          w.step(6, {})
          for (const zoom of [150, 40, 11.7, 5])
            for (let i = 0; i < 4; i++) {
              Object.assign(w.rig, {
                zoom,
                angle: 0.107 + 0.15 * (i % 2),
                yaw: (i * Math.PI) / 2,
                hard: true
              })
              w.draw(1 / 60, true)
            }
        }
        await new Promise(resolve => setTimeout(resolve))
      }
      w.kit.reset({ x: 0, z: 0, yaw: 0 })
      for (const id of ['引金', '传球', '逗猫', '玩伴', '进食']) {
        log.part = '互动 ' + id
        w.env.life.command(id, w.kit)
        for (let i = 0; i < 24; i++) {
          w.step(7, {})
          w.draw(1 / 60, true)
        }
        w.env.life.reset()
      }
      // Keep the ordinary interaction above. Audition each actual coin clip
      // too, so a random performance cannot leave the other two untested.
      const tricks = [],
        lights = []
      const track = id => (log.effect = { id, ends: new Set(), coins: 0, mist: 0 })
      w.env.air.change({ preset: '晴夏', season: '随天气', time: '白天', cycle: false }, true)
      for (const id of ['穿梭', ...coinActs]) {
        log.part = '演出 ' + id
        w.kit.reset({ x: 2.8, z: 21, yaw: -1.84 })
        w.step(4, {})
        Object.assign(w.rig, { yaw: 0.9, angle: 0.3, zoom: 10, hard: true })
        const effect = track(id)
        if (id === '穿梭') w.env.life.command(id, w.kit)
        else w.kit.d.preview(id)
        for (let i = 0; i < 24; i++) {
          w.step(7, {})
          w.draw(1 / 60, true)
        }
        tricks.push({ id, ends: effect.ends.size, coins: effect.coins })
        w.env.life.reset()
      }
      const { air } = w.env,
        { u } = w.params
      for (const [key, values] of Object.entries(profiles)) {
        log.part = '画质 ' + key
        w.graphics.apply(values, false)
        for (const [time, preset, x, z] of [
          ['清晨', '晨雾', -84, 40],
          ['夜晚', '晴夏', 6, -40]
        ]) {
          log.part = key + ' ' + time + ' ' + preset
          air.change({ preset, season: '随天气', time, cycle: false }, true)
          w.kit.reset({ x: x / w.unit, z: z / w.unit, yaw: 0.2 })
          Object.assign(w.rig, { yaw: 0.21, angle: 0.59, zoom: 20, hard: true })
          const effect = track(time)
          w.step(6, {})
          w.draw(1, true)
          lights.push({
            key,
            time,
            quality: w.graphics.values.quality,
            dawn: air.dawn,
            night: air.night,
            haze: air.haze,
            mist: effect.mist,
            on: u.lampOn.value,
            lamps: u.lampRow.value.filter(v => v.x > 0).length
          })
        }
      }
      // Revisit a furnished room at night. A change of style must reuse
      // the glaze prepared during the first pass over the house.
      const looks = []
      w.kit.reset({ x: 4 / w.unit, z: -58 / w.unit, yaw: 0 })
      Object.assign(w.rig, { yaw: 0, angle: 0.107, zoom: 11.7, hard: true })
      w.step(6, {})
      for (const name of renderLooks) {
        log.part = '室内 ' + name
        w.setStyle(name)
        w.draw(1 / 60, true)
        looks.push(w.styleName)
      }
      return { names, tricks, lights, looks }
    },
    { names: [...climates.map(c => c.preset), '金秋', '云涌', '晨雾'], profiles, coinActs, renderLooks }
  )
  const tour = await read()
  if (process.argv[2])
    writeJson(process.argv[2], {
      parts,
      blocked,
      coverage,
      play: { ...play, frames: undefined },
      tour,
      errors,
      remote
    })
  console.log('天气', coverage.names, '演出', coverage.tricks, '雾与灯光', coverage.lights)
  const late = [...play.late, ...tour.late]
  for (const r of late.slice(0, 40)) console.log('  迟到', r.part, r.method, round(r.ms) + ' ms', r.mesh)
  console.log('加载画面撤下后首次链接或检查', late.length, '巡查后程序', tour.programs)
  assert.equal(late.length, 0, '仍有着色程序在游玩中首次链接或检查')
  assert.equal(tour.programs, play.programs)
  assert.deepEqual(coverage.looks, renderLooks)
  for (const { glazes } of [play, tour])
    assert.ok(glazes.length > 0 && glazes.every(n => n === 1), '室内让位材质重复编译或未预热')
  assert.ok(play.diagnostics && tour.diagnostics, '着色器诊断应保持开启')
  // The bar moves while the programs are prepared and never runs backwards.
  for (const { bar } of [play, tour]) {
    assert.ok(
      bar.every((v, i) => !i || v >= bar[i - 1]),
      '加载进度倒退'
    )
    assert.ok(new Set(bar.filter(v => v > 0.75 && v < 0.875)).size >= 2, '上色阶段没有进度')
  }
  assert.ok(parts.length === 9 && parts.every(r => r.frames > 5))
  for (const r of parts) {
    const detail = JSON.stringify(r)
    if (r.name.endsWith('推近')) assert.ok(r.zoom < 30 && r.wide < 0.1, detail)
    if (r.name.endsWith('环视')) assert.ok(r.turn > 4.5, detail)
    if (r.name.endsWith('奔跑'))
      assert.ok(r.path > 1 && r.actions.includes('行走') && r.actions.includes('疾跑'), detail)
    if (r.name.endsWith('拉远')) assert.ok(r.zoom > 140 && r.wide > 0.7, detail)
  }
  assert.deepEqual(coverage.tricks, [
    { id: '穿梭', ends: 2, coins: 0 },
    ...['引金', '翻金', '聚金'].map(id => ({ id, ends: 0, coins: 7 }))
  ])
  assert.equal(coverage.lights.length, 2 * Object.keys(profiles).length)
  for (const r of coverage.lights) {
    assert.equal(r.quality, profiles[r.key].quality)
    assert.ok(
      r.mist > 0 && (r.time === '清晨' ? r.dawn > 0 && r.haze > 0 : r.night > 0 && r.on > 0 && r.lamps === 6),
      JSON.stringify(r)
    )
  }
  assert.deepEqual([...errors, ...remote], [])
} finally {
  await browser.close()
}
