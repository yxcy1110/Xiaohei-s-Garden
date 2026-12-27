// The sky in the real panel. The page as people open it goes through a whole
// year. Two takes, one with changes of the hour, fog and lamps and one that runs
// from summer into autumn, are compared with linear playback and random seeks.
import assert from 'node:assert/strict'
import { open } from '#tools/qa/browser.mjs'
import { writeJson } from '#tools/lib/paths.mjs'

const flow = '流转'
// What is chosen in the three rows, and what is written beside them.
const panel = p =>
  p.evaluate(() => {
    const chosen = key =>
      [...document.querySelectorAll('[data-' + key + '][aria-pressed=true]')].map(e => e.dataset[key]).join()
    const text = id => document.getElementById(id).textContent
    return {
      rows: [chosen('season'), chosen('hour'), chosen('sky')],
      season: text('seasonReadout'),
      hour: text('hourReadout'),
      weather: text('weatherReadout').split('   ')[0]
    }
  })
const opening = {
  rows: [flow, flow, flow],
  season: '流转 · 夏季',
  hour: '流转 · 白天',
  weather: '流转 · 晴日'
}

// ---- the page without any parameter ----------------------------------------
async function visit() {
  const { b, p, remote, errors, snap } = await open({ width: 1280, height: 782, query: '' })
  try {
    await p.click('#weatherButton')
    await p.waitForSelector('#panel[data-name=weather]:visible')
    assert.deepEqual(await panel(p), opening, '新开的小院')
    // The simulated clock alone moves the sky: it runs, and stops with the pause.
    await p.waitForFunction(() => meadow.env.air.elapsed > 1)
    const clock = () =>
      p.evaluate(() => {
        const { elapsed, year, hour } = meadow.env.air
        return [elapsed, year, hour]
      })
    await p.evaluate(() => (meadow.paused = true))
    const paused = await clock()
    assert.ok(Math.abs(paused[1] - 0.1 - paused[0] / 126) < 1e-6 && paused[2] > 1, '四季与时段用同一个时钟')
    await p.waitForTimeout(400)
    assert.deepEqual(await clock(), paused, '暂停时天色不走')

    const seen = { season: [], hour: [], weather: [] },
      most = { leaves: 0, frost: 0 }
    let last
    for (let i = 0; i < 126; i++) {
      last = await p.evaluate(
        draw => {
          const w = meadow,
            { air, canopy } = w.env
          w.step(480, {})
          if (draw) w.flush()
          else w.ui.refresh(true)
          return {
            truth: [air.season + '季', air.time],
            leaves: canopy.seasons.fall.live,
            frost: canopy.seasons.ice.frost
          }
        },
        i % 4 === 0
      )
      const now = await panel(p)
      assert.deepEqual(now.rows, opening.rows)
      assert.deepEqual(
        [now.season, now.hour],
        last.truth.map(v => '流转 · ' + v)
      )
      for (const key of Object.keys(seen)) {
        const word = now[key].replace('流转 · ', '')
        if (seen[key].at(-1) !== word) seen[key].push(word)
      }
      for (const key of Object.keys(most)) most[key] = Math.max(most[key], last[key])
      if (i === 70) await snap('流转 · 冬')
    }
    console.log('一年', seen.season.join(' '), '落叶', most.leaves, '岸冰', most.frost.toFixed(2))
    assert.deepEqual(seen.season, ['夏季', '秋季', '冬季', '春季', '夏季'])
    seen.hour.forEach((name, i) => assert.equal(name, ['白天', '黄昏', '夜晚', '清晨'][i % 4]))
    assert.ok(seen.hour.length > 16)
    assert.deepEqual([...new Set(seen.weather)].sort(), ['云涌', '夕照', '山雨', '晨雾', '晴日'].sort())
    assert.ok(most.leaves > 0 && most.frost > 0.3, '落叶和岸冰没有跟着四季')
    assert.deepEqual([last.leaves, last.frost], [0, 0], '回到夏天')
    // Nothing is written while the words stay the same.
    assert.equal(
      await p.evaluate(() => {
        const watch = new MutationObserver(() => {}),
          all = { attributes: true, childList: true, characterData: true, subtree: true }
        watch.observe(document.getElementById('sheet'), all)
        for (let i = 0; i < 10; i++) meadow.ui.refresh()
        const { length } = watch.takeRecords()
        watch.disconnect()
        return length
      }),
      0
    )

    // Each row is held by itself and flows on from there.
    const pick = async (key, value, steps = 0) => {
      await p.click(`#sheet [data-${key}="${value}"]`)
      const now = await panel(p)
      if (steps) await p.evaluate(n => meadow.step(n, {}), steps)
      return now
    }
    let now = await pick('season', '冬', 240)
    assert.deepEqual([now.rows, now.season], [['冬', flow, flow], '冬季'])
    now = await pick('season', flow)
    assert.deepEqual([now.rows, now.season], [opening.rows, '流转 · 冬季'])
    now = await pick('hour', '夜晚', 120 * 14)
    assert.deepEqual([now.rows, now.hour], [[flow, '夜晚', flow], '夜晚'])
    now = await pick('hour', flow)
    assert.deepEqual([now.rows, now.hour], [opening.rows, '流转 · 夜晚'])
    now = await pick('sky', '山雨', 60)
    assert.deepEqual(now.rows, [flow, flow, '山雨'], '换晴雨不停住四季和时段')
    now = await pick('sky', '初雪', 60)
    assert.deepEqual([now.rows, now.season], [[flow, flow, '初雪'], '流转 · 停在冬季'])
    now = await pick('season', flow)
    assert.deepEqual([now.rows, now.season], [[flow, flow, '晴夏'], '流转 · 冬季'])
    now = await pick('sky', '夕照', 60)
    assert.deepEqual([now.rows, now.hour], [[flow, flow, '夕照'], '流转 · 停在黄昏'])
    now = await pick('hour', flow)
    assert.equal(now.rows[2], '晴夏')
    assert.ok(!now.hour.includes('停在'))
    now = await pick('sky', flow)
    assert.deepEqual([now.rows, now.weather], [opening.rows, opening.weather])
    assert.deepEqual(await p.evaluate(() => meadow.env.air.options), {
      preset: '晴夏',
      power: 0.86,
      direction: 23,
      cycle: true,
      season: flow,
      time: flow
    })
    assert.deepEqual([...errors, ...remote], [])
    return { seen, most }
  } finally {
    await b.close()
  }
}
const year = await visit()

// ---- takes -----------------------------------------------------------------
const { b, p, remote, errors, snap } = await open({ width: 1280, height: 782, query: 'test=1' })
try {
  await p.keyboard.press('y')
  await p.waitForSelector('#panel[data-name=weather]:visible')
  // A check with a stopped clock opens on the very same sky.
  assert.deepEqual(await panel(p), opening)
  const names = key => p.$$eval(`[data-${key}]`, list => list.map(e => e.textContent))
  assert.deepEqual(await names('season'), [flow, '自动', '春', '夏', '秋', '冬'])
  assert.deepEqual(await names('hour'), [flow, '自动', '清晨', '白天', '黄昏', '夜晚'])
  await p.click('[data-hour="夜晚"]')
  assert.deepEqual((await panel(p)).rows, [flow, '夜晚', flow])
  assert.equal(await p.textContent('#hourReadout'), '夜晚')
  // The hour stays when the weather is chosen, and the other way round.
  await p.click('[data-sky="晨雾"]')
  const chosen = await p.evaluate(() => ({ ...window.meadow.env.air.options }))
  assert.equal(chosen.time, '夜晚')
  assert.equal(chosen.preset, '晨雾')
  await p.click('[data-hour="清晨"]')
  await snap('时段面板')

  const result = await p.evaluate(async () => {
    const w = window.meadow,
      t = w.tape,
      { env } = w,
      { air } = env
    const sig = a => {
      const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength)
      let h = 0
      for (const v of bytes) h = Math.imul(33, h) ^ v
      return h >>> 0
    }
    const state = () => {
      w.flush()
      const { mist } = env
      return {
        t: t.t,
        x: w.kit.st.x,
        z: w.kit.st.z,
        sky: air.preset,
        season: air.season,
        year: air.year,
        autumn: air.autumn,
        winter: air.winter,
        time: air.time,
        hour: air.hour,
        night: air.night,
        dawn: air.dawn,
        glow: air.glow,
        haze: air.haze,
        sunset: air.sunset,
        wind: air.wind,
        mist: sig(mist.data),
        flow: sig(mist.u),
        lamps: w.params.u.lampRow.value.map(v => [v.x, v.y, v.z]),
        // Out of sight the buffer keeps its last content and is not drawn.
        flies: w.flies.mesh.visible ? sig(w.flies.mesh.geometry.attributes.spot.array) : 0,
        swarm: JSON.stringify(env.butterflies).length
      }
    }
    const click = (key, value) => document.querySelector(`[data-${key}="${value}"]`).click()
    // Seven stretches each, with orders between them.
    const film = async play => {
      const captured = [],
        linear = [],
        seeks = []
      t.record()
      w.ui.open('weather')
      play((n, input = {}) => {
        w.step(n, input)
        captured.push(state())
      })
      t.stop(false)
      const take = JSON.parse(JSON.stringify(t.run))
      t.run = take
      t.play()
      for (const { t: tick } of captured) {
        w.step(tick - t.t, {})
        linear.push(state())
      }
      for (const i of [4, 1, 6, 2, 0, 5, 3]) {
        await t.seek(captured[i].t)
        seeks[i] = state()
      }
      t.stop(false)
      const events = take.events.filter(e => e[1] === 'weather').map(e => [e[0], e[2]])
      return { captured, linear, seeks, events, start: take.start.weather }
    }
    w.kit.reset({ x: -18, z: 13, yaw: 1.2 })
    const hours = await film(step => {
      step(60)
      step(120, { x: 1, z: 0.2 })
      click('hour', '夜晚')
      // A second press of the same hour leaves no event.
      click('hour', '夜晚')
      step(170, { x: 1, z: 0.1, fast: true })
      step(150)
      step(260, { x: -0.6, z: 0.6 })
      click('hour', '随天气')
      step(150, { x: -1, z: 0.2 })
      step(90)
    })
    // The sky of a fresh page, a second before autumn.
    w.kit.reset({ x: -18, z: 13, yaw: 1.2 })
    air.reset({ preset: '晴夏', power: 0.6, direction: 23, cycle: true, season: '流转', time: '流转' })
    for (let i = 0; i < 112 * 120; i++) air.update()
    w.step(20, {})
    const seasons = await film(step => {
      step(60)
      step(60, { x: 1, z: 0.2 })
      // Held and let go within one step.
      click('season', '冬')
      click('season', '流转')
      step(90)
      click('sky', '初雪')
      step(90, { x: -0.6, z: 0.6 })
      click('sky', '山雨')
      step(60)
      click('hour', '夜晚')
      click('hour', '流转')
      step(60)
      click('sky', '流转')
      step(60)
    })
    return { hours, seasons }
  })
  for (const [name, { captured, linear, seeks }] of Object.entries(result)) {
    console.log(
      name,
      captured.map(s => s.season + s.year.toFixed(2) + ' ' + s.time + s.hour.toFixed(2)).join('，')
    )
    assert.deepEqual(linear, captured, name)
    assert.deepEqual(seeks, captured, name)
  }
  const { hours, seasons } = result
  assert.equal(hours.start.time, '清晨')
  assert.deepEqual(
    hours.events.map(([, o]) => o.time),
    ['夜晚', '随天气']
  )
  assert.ok(hours.captured.some(s => s.night === 1) && hours.captured[0].night === 0)
  assert.ok(new Set(hours.captured.map(s => s.mist)).size > 4, '雾没有被推开')
  assert.deepEqual([seasons.start.cycle, seasons.start.season, seasons.start.time], [true, flow, flow])
  assert.equal(seasons.captured.map(s => s.season).join(''), '夏夏秋冬冬冬冬')
  assert.deepEqual(
    seasons.events.map(([at, o]) => [at, o.preset, o.cycle, o.season, o.time]),
    [
      [120, '晴夏', true, flow, flow],
      [210, '初雪', false, flow, flow],
      [300, '山雨', false, flow, flow],
      [360, '山雨', false, flow, flow],
      [420, '晴夏', true, flow, flow]
    ]
  )

  // Six buttons keep to one row on a phone and stay inside the sheet.
  for (const width of [390, 320]) {
    await p.setViewportSize({ width, height: 780 })
    await p.evaluate(() => {
      window.meadow.ui.open('settings')
      window.meadow.ui.open('weather')
    })
    for (const key of ['season', 'hour']) {
      const row = await p.$$eval(`[data-${key}]`, list =>
        list.map(e => {
          const r = e.getBoundingClientRect()
          return { top: r.top, left: r.left, right: r.right, fits: e.scrollWidth <= e.clientWidth }
        })
      )
      assert.equal(row.length, 6)
      assert.ok(
        row.every(r => Math.abs(r.top - row[0].top) < 1 && r.left >= 0 && r.right <= width && r.fits),
        width + ' ' + key + ' ' + JSON.stringify(row)
      )
    }
    await snap('时段面板 · 窄屏' + (width === 390 ? '' : ' ' + width))
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(remote, [])
  if (process.argv[2]) writeJson(process.argv[2], { ...result, year })
  console.log('默认流转、手选与恢复、录制、顺放和随机跳转一致')
} finally {
  await b.close()
}
