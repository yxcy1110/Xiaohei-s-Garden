// The page people really open, without ?test. Build a complete offline folder,
// double-click its door, and make sure nothing but the settings hands over
// the kitten. The clock only stops while forbidden orders are being tried.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from '#tools/build.mjs'
import { gamePages } from '#tools/build/home.mjs'
import { files, mkdir, page, report as resultPath, shelf, writeJson } from '#tools/lib/paths.mjs'
import { temporary } from '#tools/lib/temporary.mjs'
import { capture, launch, monitor } from '#tools/qa/browser.mjs'
import { screenshot } from '#tools/qa/evidence.mjs'
import { defaultSeed } from '#game/life/chance.mjs'
import { toys } from '#tests/support/offers.mjs'
import { reading, showHints, untold } from '#tests/support/hints.mjs'

const ROAM = '自主活动',
  LEAD = '手动带路'
const report = {}
const ready = p => p.waitForSelector('#stage[data-ready=true]')
const say = (name, value) => console.log(name, JSON.stringify((report[name] = value)))

// Runs in the page. Everything a direct order could change, without the camera.
function probe() {
  const { kit, ui, env, input, tape } = meadow,
    { d, s, st } = kit,
    { q } = env.life
  const keys = input.get()
  return {
    pose: [st.id, st.tick, d.x, d.z, d.a, d.pending, d.demo],
    route: d.destination,
    mood: [d.mood.name, JSON.stringify(d.mood.values), d.mood.auto, d.mood.blink > 0.2],
    body: [s.active, s.enabled, s.soft, meadow.press],
    pace: [meadow.slow, meadow.fast, meadow.timeScale],
    life: [q.auto, q.mode, q.task?.id, q.turn],
    tape: [tape.mode, tape.playing],
    keys: [keys.x, keys.z],
    opened: ui.opened,
    control: meadow.control.mode
  }
}
// A point on the kitten, or on open ground a short walk away from it.
function spot(kitten) {
  const { cat, kit } = meadow,
    canvas = meadow.renderer.domElement
  let best = null
  for (let y = 0.2; y < 0.78; y += 0.02)
    for (let x = 0.2; x < 0.8; x += 0.02) {
      const px = innerWidth * x,
        py = innerHeight * y
      if (document.elementFromPoint(px, py) !== canvas) continue
      const hit = !!cat.hit(meadow.rayAt(px, py))
      if (hit !== kitten) continue
      const pt = meadow.landscape(px, py),
        far = pt ? Math.hypot(pt.x - kit.d.x, pt.z - kit.d.z) : 0
      if (!kitten && (!pt || far < 2 || far > 5)) continue
      const score = Math.hypot(x - 0.5, y - 0.55)
      if (!best || score < best.score) best = { x: px, y: py, score }
    }
  return best
}

const b = await launch()
try {
  await temporary('entrance', async door => {
    const out = path.join(door, 'dist')
    build({ only: ['home', 'game'], out, door, manifest: null })
    const url = f => pathToFileURL(f).href
    const c = await b.newContext({ viewport: { width: 1440, height: 900 }, offline: true })
    const errors = [],
      remote = []
    c.on('page', p => monitor(p, { errors, remote }))
    const p = await c.newPage()
    p.setDefaultTimeout(20000)
    const snap = async name =>
      capture(name) &&
      screenshot(p, { path: path.join(mkdir(resultPath('screens', 'entrance')), name + '.png') })
    const settle = () => p.waitForTimeout(120)
    const choose = async mode => {
      await p.locator('#tuneButton').click()
      await p.locator(`input[value="${mode}"]`).click()
      await p.locator('#close').click()
      assert.equal(await p.evaluate(() => meadow.control.mode), mode)
    }

    // Both launchers lead straight into the garden.
    const game = url(page('game', out))
    await p.goto(url(page('home', out)), { waitUntil: 'commit' })
    await p.waitForURL(game, { waitUntil: 'commit' })
    await p.goto(url(path.join(door, files.home)), { waitUntil: 'commit' })
    await p.waitForURL(game, { waitUntil: 'commit' })
    await ready(p)
    const first = await p.evaluate(() => ({
      ...meadow.info(),
      zoom: meadow.rig.zoom,
      auto: meadow.env.life.q.auto
    }))
    assert.ok(
      await p.evaluate(() => typeof meadow.env.life.offer === 'function' && meadow.offers),
      '活动场还没有接好投放，缺少：Life.offer(k, payload)'
    )
    assert.equal(first.control, ROAM)
    assert.ok(first.auto && first.zoom > 140, '应从全景开始')
    // Nothing points at the kitten. The ride leads there without a word.
    assert.equal(await p.locator('#spot').count(), 0, '开场不该有定位纸旗')
    assert.ok(!(await p.locator('body').innerText()).includes('小猫在这儿'), '开场不该提醒小猫的位置')
    await p.waitForFunction(
      ([x, z]) => Math.hypot(meadow.kit.d.x - x, meadow.kit.d.z - z) > 0.6,
      [first.x, first.z]
    )
    await p.waitForFunction(() => !meadow.finder.ride && meadow.rig.zoom < 20)
    say('直达小院', {
      起始镜头: Math.round(first.zoom),
      自己走到: await p.evaluate(() => meadow.info().area)
    })
    untold(await p.evaluate(reading), '首次打开')
    await snap('自主')

    // What is out of sight must be out of reach of the keyboard as well.
    const hidden = await p.evaluate(() =>
      [...document.querySelectorAll('[data-lead]')].map(el => [el.id, el.offsetParent === null && el.hidden])
    )
    assert.ok(hidden.length >= 9 && hidden.every(row => row[1]), JSON.stringify(hidden))
    // Seven cards, and whatever the other parts of the page have added. Once
    // around everything that can be reached, and a little further.
    const round = async () => {
      const stops = await p.evaluate(
        () =>
          [...document.querySelectorAll('button,a[href],input,select,textarea,[tabindex]')].filter(
            el => el.tabIndex >= 0 && !el.disabled && el.offsetParent !== null
          ).length
      )
      const focus = []
      for (let i = 0; i < stops + 3; i++) {
        await p.keyboard.press('Tab')
        focus.push(
          await p.evaluate(() => {
            const el = document.activeElement
            return el.closest('[data-lead]')
              ? '越权 ' + el.id
              : el.id || el.dataset.play || el.dataset.offer || ''
          })
        )
      }
      assert.ok(!focus.some(id => id.startsWith('越权')), focus.join())
      for (const id of [
        'trayButton',
        'weatherButton',
        'photoButton',
        'tuneButton',
        'languageButton',
        ...toys
      ])
        assert.ok(focus.includes(id), '键盘到不了 ' + id)
      return focus
    }
    // The name tag comes with the hints. Without them Tab finds no trace of it.
    assert.ok(!(await round()).includes('nametag'), '默认时键盘能到隐藏的名牌')
    await showHints(p)
    const focus = await round()
    assert.ok(focus.includes('nametag'), '键盘到不了 nametag')
    // The place kept for the sound takes no room while it is empty. Once there
    // is a button in it, Tab finds that as well.
    const sound = await p.evaluate(() => {
      const slot = document.querySelector('[data-slot=sound]'),
        button = slot.querySelector('button:not([hidden])')
      return { width: slot.getBoundingClientRect().width, id: button?.id ?? null }
    })
    if (sound.id == null) assert.equal(sound.width, 0, '空的声音占位撑开了工具栏')
    else assert.ok(focus.includes(sound.id), '键盘到不了声音按钮')
    say('手动控件已移出', { 隐藏: hidden.map(row => row[0]), 可聚焦: [...new Set(focus.filter(Boolean))] })

    // Try every direct order with real events while the clock stands still.
    await p.evaluate(() => {
      document.activeElement.blur()
      meadow.paused = true
    })
    await settle()
    const before = await p.evaluate(probe)
    const same = async name => assert.deepEqual(await p.evaluate(probe), before, name + ' 改动了小猫')
    const keys =
      'Space KeyQ KeyE KeyU KeyR KeyF KeyC KeyX KeyZ KeyV KeyB KeyG KeyJ KeyK KeyL KeyM KeyN'.split(' ')
    for (let i = 0; i < 10; i++) keys.push('Digit' + i)
    for (const key of [...keys, 'Shift+KeyY', 'Escape']) {
      await p.keyboard.press(key)
      await same(key)
    }
    for (const key of ['KeyW', 'ArrowLeft', 'ShiftLeft']) await p.keyboard.down(key)
    await same('按住方向键')
    const ground = await p.evaluate(spot, false),
      kitten = await p.evaluate(spot, true)
    assert.ok(ground && kitten)
    await p.mouse.click(ground.x, ground.y)
    await same('点地')
    await p.mouse.dblclick(ground.x, ground.y)
    await same('双击地面')
    const yaw = await p.evaluate(() => meadow.rig.yaw)
    await p.mouse.move(kitten.x, kitten.y)
    await p.mouse.down()
    await p.mouse.move(kitten.x + 60, kitten.y - 120, { steps: 6 })
    await same('拖动小猫')
    await p.mouse.up()
    assert.notEqual(await p.evaluate(() => meadow.rig.yaw), yaw, '从小猫身上拖动应转动镜头')
    const sideEffects = await p.evaluate(() => {
      const { ui } = meadow
      for (const name of ['actions', 'face', 'map', 'tape', 'files']) ui.open(name)
      ui.act('跳跃')
      ui.face('开心')
      ui.go(3)
      ui.hand()
      ui.slow()
      ui.blink()
      for (const name of ['手动', '自主', '喝水', '穿梭']) ui.play.send(name)
      const opened = []
      for (const el of document.querySelectorAll('[data-lead] button, button[data-lead]')) {
        el.click()
        if (ui.opened || document.body.classList.contains('basket-open')) opened.push(el.id)
      }
      const stick = document.getElementById('stick')
      stick.dispatchEvent(
        new PointerEvent('pointerdown', { pointerId: 1, clientX: 90, clientY: 10, bubbles: true })
      )
      return opened
    })
    assert.deepEqual(sideEffects, [], '隐藏的手动按钮打开了面板或玩具篮')
    await same('旧面板与隐藏按钮')
    for (const key of ['KeyW', 'ArrowLeft', 'ShiftLeft']) await p.keyboard.up(key)
    say('直接操控被拦下', { 按键: keys.length + 5, 点地: 2, 抓取: 1 })

    // Looking around, sky, news and the feather stay open.
    const zoom = await p.evaluate(() => meadow.rig.zoom)
    await p.mouse.move(ground.x, ground.y)
    await p.mouse.wheel(0, 240)
    await settle()
    assert.notEqual(await p.evaluate(() => meadow.rig.zoom), zoom)
    for (const [key, name] of [
      ['KeyY', 'weather'],
      ['KeyT', 'settings'],
      ['KeyH', 'help'],
      ['Shift+KeyL', 'life']
    ]) {
      await p.keyboard.press(key)
      assert.equal(await p.evaluate(() => meadow.ui.opened), name)
      await p.keyboard.press('Escape')
    }
    await p.evaluate(() => {
      meadow.paused = false
      meadow.clearClock()
    })
    await p.locator('[data-play="羽毛"]').click()
    await p.waitForFunction(() => meadow.env.life.q.mode === '逗猫' && meadow.basket.state.kind === '羽毛')
    const from = await p.evaluate(spot, false)
    await p.mouse.move(from.x, from.y)
    await p.mouse.down()
    await p.mouse.move(from.x + 40, from.y + 12, { steps: 5 })
    assert.ok(await p.evaluate(() => meadow.env.life.q.lead?.held), '羽毛没有跟手')
    await snap('自主 · 羽毛')
    await p.mouse.up()
    assert.ok(!(await p.evaluate(() => meadow.env.life.q.lead?.held)))
    await p.keyboard.press('Escape')
    assert.deepEqual(
      await p.evaluate(() => [meadow.env.life.q.mode, meadow.basket.state.kind, meadow.control.auto]),
      ['', '', true]
    )
    say('镜头、天色与羽毛可用', true)

    // The settings are the one way across, by keyboard too.
    await p.keyboard.press('KeyT')
    await p.locator(`input[value="${ROAM}"]`).focus()
    await p.keyboard.press('ArrowDown')
    assert.equal(await p.evaluate(() => meadow.control.mode), LEAD)
    assert.equal(await p.evaluate(() => document.activeElement.value), LEAD, '切换后键盘焦点丢失')
    await p.keyboard.press('Escape')
    assert.ok(await p.locator('#dock').isVisible())
    await p.evaluate(() => meadow.ui.go(0))
    const walked = await p.evaluate(() => [meadow.kit.d.x, meadow.kit.d.z])
    await p.keyboard.down('KeyW')
    await p.waitForFunction(([x, z]) => Math.hypot(meadow.kit.d.x - x, meadow.kit.d.z - z) > 0.6, walked)
    // Another window takes the keyboard. The key never reports its release.
    await p.evaluate(() => dispatchEvent(new Event('blur')))
    assert.deepEqual((await p.evaluate(probe)).keys, [0, 0], '切走窗口后仍在走')
    await p.keyboard.up('KeyW')
    await p.keyboard.down('KeyW')
    assert.notDeepEqual((await p.evaluate(probe)).keys, [0, 0])
    await choose(ROAM)
    assert.deepEqual((await p.evaluate(probe)).keys, [0, 0])
    await choose(LEAD)
    assert.deepEqual((await p.evaluate(probe)).keys, [0, 0], '切换前按住的键又生效了')
    await p.keyboard.up('KeyW')
    await p.evaluate(() => meadow.ui.go(0))
    await p.waitForTimeout(400)
    const cat = await p.evaluate(spot, true)
    await p.mouse.move(cat.x, cat.y)
    await p.mouse.down()
    await p.mouse.move(cat.x, cat.y - 90, { steps: 5 })
    assert.ok(await p.evaluate(() => meadow.kit.s.active), '手动时提不起小猫')
    await p.mouse.up()
    await snap('手动')
    // Physics is the player's own choice and outlives the hand-over.
    await p.keyboard.press('KeyT')
    await p.locator('#phys').click()
    await p.keyboard.press('Escape')
    await choose(ROAM)
    const alone = await p.evaluate(() => [meadow.kit.d.x, meadow.kit.d.z, meadow.kit.s.enabled])
    assert.equal(alone[2], false)
    await p.waitForFunction(([x, z]) => Math.hypot(meadow.kit.d.x - x, meadow.kit.d.z - z) > 0.6, alone)
    say('手动与交还', { 物理保持关闭: true, 交还后继续活动: true })

    // Edges of small screens.
    const layouts = []
    for (const [width, height] of [
      [390, 844],
      [320, 640],
      [760, 360]
    ]) {
      await p.setViewportSize({ width, height })
      await settle()
      const clash = await p.evaluate(() => {
        const list = ['#nametag', '.tools', '.tray'].map(s =>
          document.querySelector(s).getBoundingClientRect()
        )
        const out = list.some(r => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight)
        const over = list.some((a, i) =>
          list.some(
            (o, j) => i < j && a.left < o.right && o.left < a.right && a.top < o.bottom && o.top < a.bottom
          )
        )
        return { out, over, dx: document.documentElement.scrollWidth - innerWidth }
      })
      assert.deepEqual(clash, { out: false, over: false, dx: 0 }, width + '×' + height)
      layouts.push(width + '×' + height)
      await snap('自主 · ' + width)
    }
    say('窄屏', layouts)

    // Links keep the garden where it is. The next visit starts over.
    await p.setViewportSize({ width: 1440, height: 900 })
    await p.locator('#tuneButton').click()
    const hrefs = await p
      .locator('.pages a')
      .evaluateAll(list => list.map(a => decodeURI(a.getAttribute('href'))))
    assert.deepEqual(
      hrefs,
      gamePages.map(row => row[1])
    )
    const [popup] = await Promise.all([
      c.waitForEvent('page'),
      p.locator('.pages a', { hasText: '作品与工具' }).click()
    ])
    await popup.waitForSelector('.hero')
    await popup.close()
    await p.locator('#close').click()
    await choose(LEAD)
    // One seed for one visit. Taking the lead, another place or a take keep it.
    const seed = () => p.evaluate(() => meadow.env.life.q.seed)
    const seeds = [await seed()]
    await p.evaluate(() => {
      meadow.ui.go(3)
      meadow.tape.record()
      meadow.step(30)
      meadow.tape.stop(false)
    })
    assert.equal(await seed(), seeds[0], '换地点或录制换了种子')
    await choose(ROAM)
    assert.equal(await seed(), seeds[0], '换人带路换了种子')
    await choose(LEAD)
    for (let i = 0; i < 2; i++) {
      await p.reload()
      await ready(p)
      seeds.push(await seed())
    }
    assert.ok(seeds.every(Number.isInteger), seeds.join())
    assert.ok(new Set(seeds).size > 1, '每次打开都是同一天 ' + seeds)
    say('每次打开的种子', seeds)
    assert.equal(await p.evaluate(() => meadow.control.mode), ROAM, '手动不该留到下一次')
    assert.ok(await p.locator('#nametag').isVisible(), '行为提示应当留到下一次')
    assert.equal(await p.evaluate(() => meadow.kit.s.enabled), false, '软体物理的选择应当留到下一次')
    for (const hash of ['#top', '#clips', '#compare']) {
      await p.goto(url(path.join(door, files.home)) + hash, { waitUntil: 'commit' })
      await p.waitForURL(url(path.join(out, shelf)) + hash)
      await p.waitForSelector('.hero')
    }
    say('链接与旧书签', hrefs)

    // The garden alone, copied to an empty folder. The clock stands still, the
    // way in is the everyday one.
    const single = path.join(door, '单独拷出', files.game)
    fs.mkdirSync(path.dirname(single))
    fs.copyFileSync(page('game', out), single)
    await p.goto(url(single) + '?test=auto')
    await ready(p)
    assert.equal(await seed(), defaultSeed, '检查页的种子应当固定')
    const lone = await p.evaluate(() => {
      const { x, z } = meadow.kit.d
      meadow.step(1200)
      return [meadow.control.mode, Math.hypot(meadow.kit.d.x - x, meadow.kit.d.z - z)]
    })
    assert.ok(lone[0] === ROAM && lone[1] > 0.6, JSON.stringify(lone))
    say('单独拷出', { 走开: +lone[1].toFixed(2) })
    // The earlier sweep of hidden buttons can happen between tasks. Start
    // another visit on the fixed clock and wait for a real choice on tape.
    await p.reload()
    await ready(p)
    await p.click('#tuneButton')
    await p.click('#sheet [data-record="start"]')
    const stopped = await p.evaluate(() => {
      const { env, kit, tape, ui } = meadow,
        { q } = env.life
      for (let i = 0; !q.task?.chosen && i < 720; i++) meadow.step()
      meadow.flush(50)
      const { task } = q,
        route = kit.d.destination,
        age = task?.age,
        before = JSON.stringify([q, tape.run.events]),
        intact = () =>
          task === q.task && route === kit.d.destination && before === JSON.stringify([q, tape.run.events])
      document.getElementById('petStop').click()
      const hidden = intact()
      ui.play.send('停下')
      const direct = intact()
      meadow.flush(4)
      return {
        task: task?.id,
        chosen: task?.chosen,
        hidden,
        direct,
        continued: q.task === task && task?.age > age
      }
    })
    assert.ok(await p.locator('#petStop').isHidden())
    assert.ok(stopped.chosen && stopped.task, '发出停下前，小猫应当在自主活动')
    assert.deepEqual(
      [stopped.hidden, stopped.direct, stopped.continued],
      [true, true, true],
      JSON.stringify(stopped)
    )
    // Putting away the player's feather and stopping a manual game should
    // each write one stop. The blocked clicks above should write none.
    const stops = () =>
      p.evaluate(() => meadow.tape.run.events.filter(e => e[1] === 'life' && e[2] === '停下').length)
    assert.equal(await stops(), 0)
    await p.click('[data-play="羽毛"]')
    assert.equal(await p.evaluate(() => meadow.env.life.q.mode), '逗猫')
    await p.click('#guideStop')
    assert.deepEqual(await p.evaluate(() => [meadow.env.life.q.mode, meadow.basket.state.kind]), ['', ''])
    assert.equal(await stops(), 1)
    await choose(LEAD)
    await p.click('#lifeButton')
    await p.click('#sheet [data-life="衔回"]')
    await p.evaluate(() => meadow.flush(4))
    assert.equal(await p.evaluate(() => meadow.env.life.q.mode), '衔回')
    await p.click('#petStop')
    await p.evaluate(() => meadow.flush(4))
    await p.keyboard.press('k')
    assert.deepEqual(await p.evaluate(() => [meadow.env.life.q.mode, meadow.env.life.q.task]), ['', null])
    assert.equal(await stops(), 2)
    say('停止互动', { 自主: stopped.task, 继续: stopped.continued, 有效停止: await stops() })
    assert.deepEqual([...errors, ...remote], [])
  })
  if (process.argv[2]) writeJson(process.argv[2], report)
} finally {
  await b.close()
}
