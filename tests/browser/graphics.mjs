// Run a user session in an isolated, offline browser profile. Preferences are
// deliberately skipped in ?test=1 sessions, so exercise the shipping URL.
import assert from 'node:assert/strict'
import { open } from '#tools/qa/browser.mjs'
import { report, writeJson } from '#tools/lib/paths.mjs'
import { showHints } from '#tests/support/hints.mjs'
import { profiles, shadowSize } from '#game/world/lighting/quality.mjs'

const width = 1100,
  height = 800
const { p, b, errors, remote, snap } = await open({
  query: '',
  width,
  height,
  screens: report('screens', 'quality')
})
const rows = []
async function choose(auto) {
  await p.keyboard.press('t')
  const radio = mode => p.locator(`input[name=control][value="${mode ? '自主活动' : '手动带路'}"]`)
  assert.ok(await radio(!auto).isChecked())
  await radio(auto).click()
  assert.ok(await radio(auto).isChecked())
  assert.deepEqual(await p.evaluate(() => [meadow.control.auto, meadow.env.life.q.auto]), [auto, auto])
  await p.keyboard.press('Escape')
}
const settings = async () => {
  await p.waitForSelector('#stage[data-ready=true]')
  await p.evaluate(() => {
    meadow.paused = true
  })
  // Each reload starts with the kitten in charge. Repositioning is a manual command.
  await choose(false)
  await p.evaluate(() => {
    const w = window.meadow
    w.ui.go(0)
    w.env.air.change({ preset: '山雨', cycle: false, season: '随天气', time: '随天气' }, true)
    w.flush()
  })
  await p.keyboard.press('t')
}
const read = () =>
  p.evaluate(() => {
    const w = window.meadow,
      r = w.renderer,
      draw = r.renderBufferDirect
    let shadows = 0,
      receivers = 0
    r.renderBufferDirect = function (...args) {
      if (r.getRenderTarget() && r.getRenderTarget() === w.sun.shadow.map) shadows++
      return draw.apply(this, args)
    }
    try {
      w.flush()
    } finally {
      r.renderBufferDirect = draw
    }
    w.scene.traverse(object => {
      if (object.receiveShadow) receivers++
    })
    return {
      values: w.graphics.values,
      depthOfField: w.depthOfField,
      gl: [r.getContext().drawingBufferWidth, r.getContext().drawingBufferHeight],
      enabled: r.shadowMap.enabled && r.shadowMap.autoUpdate,
      shadows,
      receivers,
      map: !!w.sun.shadow.map,
      mist: w.mist.active && !!w.mist.material.uniforms.ray.value.w,
      programs: r.info.programs.length,
      size: w.sun.shadow.mapSize.x,
      mem: { ...r.info.memory },
      budget: w.params.u.renderBudget.value.toArray(),
      blades: w.turf.stats.blades,
      note: document.getElementById('qualityNote').textContent,
      selected: document.querySelector('[data-budget][aria-pressed=true]')?.dataset.budget || '自定义',
      tick: w.kit.st.tick
    }
  })
function verify(row, name, values, viewport = { width, height }) {
  const { quality, distance, lighting, particles, reflections, shade } = values
  assert.deepEqual(row.values, values)
  assert.equal(row.selected, name)
  assert.ok(row.note.startsWith(name))
  assert.equal(row.size, shadowSize(lighting))
  assert.equal(row.enabled, shade)
  assert.equal(row.shadows > 0, shade)
  assert.equal(row.receivers > 0, shade)
  if (!shade) assert.ok(!row.mist)
  assert.deepEqual(
    row.gl,
    [viewport.width, viewport.height].map(n => Math.floor(n * (quality / 100)))
  )
  assert.deepEqual(
    row.budget,
    [distance, lighting, particles, reflections].map(x => x / 100)
  )
}
// Compare the same paused frame with and without shadows. Reading the
// finished canvas includes custom materials and the mist composition.
const compareShadows = () =>
  p.evaluate(() => {
    const w = window.meadow,
      gl = w.renderer.getContext(),
      link = gl.linkProgram,
      width = gl.drawingBufferWidth,
      height = gl.drawingBufferHeight
    let links = 0
    gl.linkProgram = function (...args) {
      links++
      return link.apply(this, args)
    }
    const sample = () => {
      w.draw(0, true)
      const image = new Uint8Array(width * height * 4)
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, image)
      return image
    }
    try {
      const first = sample()
      const difference = shade => {
        w.graphics.apply({ shade }, false)
        const image = sample()
        let delta = 0
        for (let i = 0; i < image.length; i++) delta += Math.abs(image[i] - first[i])
        return delta / image.length
      }
      return { off: difference(false), on: difference(true), links }
    } finally {
      gl.linkProgram = link
    }
  })

async function scrollPanels() {
  const sheet = p.locator('#sheet')
  const top = () => sheet.evaluate(el => el.scrollTop)
  async function wheelDown() {
    await sheet.hover()
    await p.mouse.wheel(0, 2400)
    await p.waitForFunction(() => {
      const el = document.getElementById('sheet')
      return el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1
    })
    return top()
  }
  // The bilingual header puts the language switch before the close button.
  // Refreshing the same panel should keep the reader's scroll position.
  assert.ok(await p.locator('#panel:focus').count())
  await p.keyboard.press('Tab')
  assert.ok(await p.locator('#panel [data-language-toggle]:focus').count())
  await p.keyboard.press('Tab')
  assert.ok(await p.locator('#close:focus').count())
  const wheel = await wheelDown()
  await p.keyboard.press('b')
  assert.equal(await top(), 0)
  const face = await wheelDown()
  await p.locator('#natural').click()
  assert.equal(await top(), face)
  await p.locator('#lifeButton').click()
  assert.equal(await top(), 0)
  await p.keyboard.press('Escape')

  // Turn the same offline page sideways and swipe the list with a finger.
  const cdp = await p.context().newCDPSession(p)
  const touch = (type, x, y) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const tap = async selector => {
    const r = await p.locator(selector).boundingBox()
    await touch('touchStart', r.x + r.width / 2, r.y + r.height / 2)
    await touch('touchEnd')
  }
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true })
  await p.setViewportSize({ width: 844, height: 390 })
  await tap('#lifeButton')
  await p.locator('#sheet .petMood').waitFor()
  assert.equal(await top(), 0)
  const r = await sheet.boundingBox()
  // A tap during momentum stops the scroll instead of activating Close.
  await sheet.evaluate(el => {
    el.addEventListener(
      'scrollend',
      () => {
        window.__swiped = el.scrollTop
      },
      { once: true }
    )
  })
  // Let Chromium pace the touch sequence. A burst of dispatchTouchEvent
  // calls can cancel the pointer without scrolling the compositor layer.
  await cdp.send('Input.synthesizeScrollGesture', {
    gestureSourceType: 'touch',
    x: Math.round(r.x + r.width / 2),
    y: Math.round(r.y + r.height * 0.72),
    yDistance: -Math.round(r.height * 0.5),
    speed: 450
  })
  await p.waitForFunction(() => window.__swiped > 0)
  const swipe = await top()
  await tap('#close')
  await sheet.waitFor({ state: 'hidden' })
  await tap('#lifeButton')
  await sheet.waitFor()
  assert.equal(await top(), 0)
  await snap('互动 · 横屏')
  await cdp.detach()
  await p.setViewportSize({ width: 390, height: 844 })
  return { wheel, face, swipe }
}
try {
  // No test flags on the first visit. Include startup, the real pose
  // workers and the first frames before the other checks pause the clock.
  await p.waitForFunction(() => window.meadow.frames >= 40)
  const boot = await p.evaluate(() => {
    const w = window.meadow
    const first = performance.getEntriesByName('初帧').at(-1)
    return {
      ms: first?.startTime,
      frames: w.frames,
      tick: w.kit.st.tick,
      lost: w.lost,
      worker: w.kit.pipe.info,
      loading: !!document.getElementById('loading'),
      control: w.control.mode,
      auto: w.env.life.q.auto,
      failed: w.kit.s.failed
    }
  })
  assert.ok(boot.ms > 0 && boot.tick > 0 && !boot.loading && boot.auto && !boot.failed, JSON.stringify(boot))
  assert.equal(boot.control, '自主活动')
  assert.ok(!boot.worker.error, boot.worker.error)
  if (boot.worker.workers > 0) assert.ok(boot.worker.prefetch > 0)
  if (process.env.KITTEN_FRAME_BUDGET_MS) assert.ok(boot.lost < 0.04, '冷启动时钟丢失 ' + boot.lost + ' s')
  await settings()
  const initial = await read()
  verify(initial, '精细', profiles.精细)
  const lens = p.locator('#depthOfField')
  assert.ok(initial.depthOfField && (await lens.isChecked()))
  const shadow = await compareShadows()
  assert.equal(shadow.links, 0)
  assert.ok(shadow.off > 0.1 && shadow.off > shadow.on * 5, JSON.stringify(shadow))
  const keys = Object.keys(profiles)
  for (let pass = 0; pass < 3; pass++) {
    for (const key of keys) {
      await p.locator('[data-budget="' + key + '"]').click()
      const row = await read()
      verify(row, key, profiles[key])
      assert.equal(row.tick, initial.tick)
      if (pass > 0) assert.deepEqual(row.mem, rows[keys.indexOf(key)].mem)
      rows.push(row)
    }
  }
  assert.ok(rows.slice(1, 4).every((r, i) => r.blades > rows[i].blades))
  const custom = { quality: 85, distance: 110, lighting: 65, particles: 50, reflections: 80, shade: false }
  for (const [key, value] of Object.entries(custom)) {
    if (key === 'shade') await p.locator('#shade').uncheck()
    else await p.locator('input[data-key="' + key + '"]').fill(String(value))
  }
  const tuned = await read()
  verify(tuned, '自定义', custom)
  assert.ok(tuned.depthOfField && (await lens.isChecked()))
  assert.equal(tuned.programs, initial.programs)
  await snap('分项画质')
  await lens.uncheck()
  await p.reload()
  await settings()
  const saved = await read()
  verify(saved, '自定义', custom)
  assert.equal(saved.depthOfField, false)
  assert.equal(await lens.isChecked(), false)
  assert.equal(saved.map, false)
  assert.equal(saved.programs, initial.programs)
  await p.locator('[data-budget="均衡"]').click()
  const balanced = await read()
  verify(balanced, '均衡', profiles.均衡)
  assert.equal(balanced.depthOfField, false)
  await lens.check()
  assert.ok(await p.evaluate(() => window.meadow.depthOfField))
  assert.equal(balanced.programs, saved.programs)
  assert.equal(balanced.receivers, initial.receivers)
  await p.setViewportSize({ width: 390, height: 844 })
  await p.locator('[data-budget="特写"]').click()
  verify(await read(), '特写', profiles.特写, p.viewportSize())
  const settingsScroll = await p.locator('#sheet').evaluate(el => el.scrollTop)
  assert.ok(settingsScroll > 0)
  await snap('画质 · 竖屏')
  await p.keyboard.press('Escape')
  await p.keyboard.press('Shift+l')
  const phone = await p.evaluate(() => {
    const sheet = document.getElementById('sheet')
    const choices = [...sheet.querySelectorAll('button[data-life]')]
    const first = choices[0].getBoundingClientRect()
    const bounds = sheet.getBoundingClientRect()
    return {
      mode: window.meadow.ui.opened,
      auto: window.meadow.env.life.q.auto,
      scrollTop: sheet.scrollTop,
      firstVisible: first.top >= bounds.top && first.bottom <= bounds.bottom,
      scrollHeight: sheet.scrollHeight,
      clientHeight: sheet.clientHeight,
      buttons: new Set(choices.map(n => n.dataset.life).filter(id => id !== '停下')).size,
      inside: choices.every(n => {
        const r = n.getBoundingClientRect()
        return r.left >= 0 && r.right <= innerWidth + 0.5 && r.height >= 28
      }),
      overflow: sheet.scrollWidth - sheet.clientWidth
    }
  })
  assert.equal(await p.locator('#petMessage').isVisible(), false)
  await snap('互动 · 竖屏')
  assert.equal(phone.mode, 'life')
  assert.ok(phone.scrollTop === 0 && phone.firstVisible, JSON.stringify(phone))
  assert.ok(!phone.auto && phone.inside && phone.buttons >= 11 && phone.overflow <= 1, JSON.stringify(phone))
  phone.scrolling = { settingsScroll, ...(await scrollPanels()) }
  await p.keyboard.press('Escape')
  await choose(true)
  const roam = await p.evaluate(() => {
    const cards = [...document.querySelectorAll('#basket .toy:not([hidden])')]
    return {
      offers: typeof meadow.env.life.offer === 'function',
      toys: cards.map(el => el.dataset.play || el.dataset.offer),
      inside: cards.every(el => {
        const r = el.getBoundingClientRect()
        return (
          r.left >= 0 &&
          r.right <= innerWidth + 0.5 &&
          r.top >= 0 &&
          r.bottom <= innerHeight + 0.5 &&
          r.height >= 28 &&
          document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('button') === el
        )
      })
    }
  })
  const games = ['传球', '衔回', '羽毛']
  assert.deepEqual(roam.toys, roam.offers ? ['鱼干', '纸团', '响豆', '铜钱', ...games] : games)
  assert.ok(roam.inside && !(await p.locator('#dock').isVisible()), JSON.stringify(roam))
  await snap('自主 · 竖屏')
  await p.keyboard.press('Shift+l')
  assert.equal(await p.locator('#panelTitle').innerText(), '和小猫一起玩')
  assert.equal(await p.locator('#sheet :is([data-life], meter)').count(), 0)
  await p.keyboard.press('Escape')
  await showHints(p)
  await p.locator('#nametag').click()
  assert.equal(await p.locator('#panelTitle').innerText(), '小猫近况')
  assert.equal(await p.locator('#sheet [data-life]').count(), 0)
  assert.equal(await p.locator('#sheet meter:visible').count(), 4)
  assert.ok(await p.locator('#sheet').evaluate(el => el.scrollWidth - el.clientWidth <= 1))
  await snap('近况 · 竖屏')
  assert.deepEqual([...errors, ...remote], [])
  if (process.argv[2]) writeJson(process.argv[2], { boot, rows, shadow, tuned, saved, balanced, phone, roam })
  console.log(
    '档位切换',
    rows.length,
    '植被数量',
    rows.slice(0, 4).map(r => r.blades),
    '重载',
    saved.note,
    phone,
    roam
  )
} finally {
  await b.close()
}
