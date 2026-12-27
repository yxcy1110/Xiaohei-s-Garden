// What the page says about the kitten, and what it keeps to itself. Uses the
// built single file the way people open it. Build first, then
//   node tests/browser/hints.mjs [report.json] [首访|久看|开关|存储|手动|回放|窄屏]
import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdir, page, report as resultPath, writeJson } from '#tools/lib/paths.mjs'
import { capture, launch, monitor } from '#tools/qa/browser.mjs'
import { screenshot } from '#tools/qa/evidence.mjs'
import { reading, setHints, untold } from '#tests/support/hints.mjs'
import { toys } from '#tests/support/offers.mjs'

const all = ['首访', '久看', '开关', '存储', '手动', '回放', '窄屏'],
  args = process.argv.slice(2),
  parts = args.filter(a => all.includes(a)),
  output = args.find(a => a.endsWith('.json')),
  wanted = part => !parts.length || parts.includes(part),
  report = {}
let since = performance.now()
const passed = (name, value) => {
  console.log(
    '✓',
    name,
    JSON.stringify((report[name] = value)),
    Math.round((performance.now() - since) / 1000) + ' 秒'
  )
  since = performance.now()
}
const url = pathToFileURL(page('game')).href,
  LEAD = '手动带路',
  key = 'kitten.hints.06'

const b = await launch()
const errors = [],
  remote = []
async function visit({ query = '', width = 1280, height = 800, touch = false, context, before } = {}) {
  const c =
    context ??
    (await b.newContext({
      viewport: { width, height },
      offline: true,
      hasTouch: touch,
      isMobile: touch,
      reducedMotion: query ? 'reduce' : 'no-preference'
    }))
  if (before) await c.addInitScript(before)
  const p = await c.newPage()
  monitor(p, { errors, remote })
  await p.goto(url + query)
  await p.waitForSelector('#stage[data-ready=true]')
  // Words are the subject. The soft body takes most of the time of a stepped
  // page and changes none of them, so the bones alone lead the way there.
  if (query) await p.evaluate(() => meadow.kit.s.toggle(false))
  return { p, c }
}
const snap = (p, name) =>
  capture(name) && screenshot(p, { path: path.join(mkdir(resultPath('screens', 'hints')), name + '.png') })
const tag = p =>
  p.evaluate(() => ({
    shown: !document.getElementById('nametag').hidden,
    text: document.getElementById('doing').textContent,
    mood: document.getElementById('tagMood').textContent
  }))
const empty = { shown: false, text: '', mood: '' }

// Check the whole toolbar as well as its centre points. Even partial
// occlusion of the first button makes the map controls hard to use.
async function transportFits(p, sizes) {
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height })
    const issues = await p.evaluate(() => {
      const bar = document.getElementById('transport'),
        r = bar.getBoundingClientRect(),
        out = []
      if (!r.width || r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight)
        out.push('回放条出界')
      const controls = document.querySelectorAll('#hud .tools button, #placebar, #petBar button, #petMessage')
      for (const el of controls) {
        const b = el.getBoundingClientRect()
        if (!b.width || !b.height) continue
        if (r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom)
          out.push('遮挡 ' + el.id)
      }
      if (innerHeight > 510 && !document.getElementById('trayButton').checkVisibility()) out.push('全景消失')
      for (const el of document.querySelectorAll('#hud .tools button, #transport button, #transport input')) {
        const b = el.getBoundingClientRect()
        if (!b.width || !b.height) continue
        if (!el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)))
          out.push('点不到 ' + el.id)
      }
      return out
    })
    assert.deepEqual(issues, [], width + '×' + height)
  }
}

// A place name and a refusal can arrive together. Check the actual pixels,
// including visibility:hidden, and leave every toolbar button clear.
async function waterFeedback(p, sizes) {
  const tap = selector => p.locator(selector).tap()
  const flush = n => p.evaluate(n => meadow.flush(n), n)
  const ask = async id => {
    await tap('#more')
    await tap(`#sheet [data-action="${id}"]`)
    await flush(8)
  }
  const check = async (selector, expected) => {
    const answer = await p.locator(selector).evaluate(el => {
      const rect = el.getBoundingClientRect()
      const conflicts = []
      const hud = '#placebar, #hud button, #stick, #transport, #banner.show'
      for (const other of document.querySelectorAll(hud)) {
        if (other === el || !other.checkVisibility({ visibilityProperty: true })) continue
        const b = other.getBoundingClientRect()
        if (rect.left < b.right && rect.right > b.left && rect.top < b.bottom && rect.bottom > b.top)
          conflicts.push(other.id)
      }
      return {
        words: el.checkVisibility({ visibilityProperty: true }) ? el.innerText : '',
        live: el.getAttribute('aria-live'),
        fits: rect.x >= 0 && rect.y >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
        conflicts
      }
    })
    assert.deepEqual(answer, { words: expected, live: 'polite', fits: true, conflicts: [] })
  }
  await setHints(p, false)
  await tap('#area')
  await tap('#sheet [data-go="4"]')
  await flush(18)
  await ask('踩奶')
  const dry = '到干一点的地方再踩'
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height })
    await check('#petMessage', dry)
  }
  await flush(120)
  await check('#petMessage', dry)
  await snap(p, '窄屏 · 浅水踩奶')

  // The answer is still on screen as the take starts. Only a new pose
  // dismisses it. A jump back before the pose should show the reply again.
  await tap('#tuneButton')
  await tap('#sheet [data-panel="tape"]')
  await tap('#tapeBegin')
  await flush(12)
  await check('#petMessage', dry)
  const next = () =>
    p.evaluate(() => {
      const { q } = meadow.env.life
      return [meadow.kit.st.id, q.message, q.seconds < q.until, document.body.innerText.includes(q.message)]
    })
  await ask('探爪')
  const active = await next()
  assert.deepEqual(active, ['探爪', dry, true, false], '新动作只应移除过时的文字，不改变记录')
  await flush(8)
  await tap('#recEnd')
  await tap('#tapePlay')
  await p.setViewportSize({ width: 390, height: 844 })
  for (const at of [20, 12, 20, 12]) {
    await p.evaluate(t => meadow.tape.seek(t), at)
    await flush(4)
    assert.deepEqual(await p.evaluate(() => [meadow.tape.paused, meadow.tape.t]), [true, at])
    if (at === 12) await check('#petMessage', dry)
    else assert.deepEqual(await next(), active)
  }
  await ask('探爪')
  assert.equal(await p.evaluate(() => meadow.tape.playing), false)
  assert.deepEqual(await next(), active)
  await p.setViewportSize({ width: 568, height: 320 })
  await tap('#area')
  await tap('#sheet [data-go="8"]')
  await flush(18)
  await ask('踩奶')
  await check('#banner.show', '游到岸边后可以做这个动作')
}

try {
  if (wanted('首访')) {
    // The real page with its clock running, from the first picture to the walk.
    const { p, c } = await visit()
    const seen = new Set(),
      told = new Set()
    const sample = async where => {
      const now = await p.evaluate(reading)
      untold(now, where)
      seen.add(now.doing)
      for (const line of now.said.split('\n')) if (line.trim()) told.add(line.trim())
    }
    await sample('全景')
    assert.equal(await p.locator('#spot').count(), 0, '全景不该有定位纸旗')
    await snap(p, '首访 · 全景')
    await p.waitForFunction(() => !meadow.finder.ride && meadow.rig.zoom < 20)
    for (let i = 0; i < 14; i++) {
      await sample('近景')
      await p.waitForTimeout(250)
    }
    await snap(p, '首访 · 近景')
    assert.equal(await p.evaluate(k => localStorage.getItem(k), key), null, '没有改动就写入了本机')
    // What a screen reader finds is no more than what the eye finds.
    const tree = await p.locator('body').ariaSnapshot(),
      now = await p.evaluate(reading)
    untold({ ...now, said: tree }, '读屏')
    assert.ok(!tree.includes('小猫近况'))
    const cards = await p.locator('#basket .toy:not([hidden])').allInnerTexts()
    assert.deepEqual(cards, toys)
    for (const name of ['玩具篮', ...cards, '全景', '天色', '设置'])
      assert.ok(tree.includes(name), '读屏里少了 ' + name)
    // The key still opens the panel, which only points at the switch.
    await p.keyboard.press('Shift+KeyL')
    assert.equal(await p.locator('#panelTitle').innerText(), '和小猫一起玩')
    assert.equal(await p.locator('#sheet meter, #sheet .lately').count(), 0)
    await sample('近况面板')
    await snap(p, '首访 · 互动面板')
    await p.locator('#sheet [data-panel="settings"]').click()
    assert.ok(await p.locator('#hints').isVisible())
    assert.match(await p.locator('#sheet .leadNote').innerText(), /记录互动.*手动带路.*回放/)
    assert.ok(await p.locator('#sheet [data-record="start"]').isVisible())
    await p.keyboard.press('Escape')
    await p.keyboard.press('KeyH')
    await sample('玩法说明')
    assert.match(await p.locator('#sheet').innerText(), /行为提示/)
    assert.match(await p.locator('#sheet').innerText(), /记录互动[\s\S]*手动带路.*录制与回放/)
    await p.keyboard.press('Escape')
    await c.close()

    passed('首访', { 实时行为: [...seen], 页面文字: [...told].slice(0, 24) })
  }

  if (wanted('久看')) {
    // Many minutes in both views, without waiting for them.
    const { p: q, c: d } = await visit({ query: '?test=auto' })
    const tasks = await q.evaluate(async read => {
      const now = new Function('return (' + read + ')()'),
        rows = []
      for (let i = 0; i < 150; i++) {
        if (i === 75) meadow.ui.overview()
        meadow.step(240)
        meadow.flush()
        rows.push(now())
      }
      return rows
    }, reading.toString())
    for (const [i, row] of tasks.entries()) untold(row, '第 ' + (i + 1) * 2 + ' 秒')
    const kinds = [...new Set(tasks.map(row => row.doing))]
    assert.ok(kinds.length > 8, '观察到的行为太少 ' + kinds)
    assert.ok(!tasks.some(row => row.said.includes('小猫在这儿')), '近景或全景里出现了位置提醒')
    await d.close()
    passed('久看', { 取样: tasks.length, 五分钟内不同行为: kinds.length })
  }

  if (wanted('开关')) {
    const { p, c } = await visit()
    await p.waitForFunction(() => !meadow.finder.ride && meadow.env.life.q.task)
    // Once around everything Tab can reach, and a little further.
    const round = async () => {
      const ids = new Set()
      for (let i = 0; i < 16; i++) {
        await p.keyboard.press('Tab')
        ids.add(await p.evaluate(() => document.activeElement.id))
      }
      await p.evaluate(() => document.activeElement.blur())
      assert.ok(ids.has('tuneButton'), [...ids].join())
      return ids
    }
    assert.ok(!(await round()).has('nametag'), '默认时键盘能到隐藏的名牌')
    // By keyboard alone, from the garden to the switch.
    await p.keyboard.press('KeyT')
    let steps = 0
    for (; steps < 12; steps++) {
      await p.keyboard.press('Tab')
      if (await p.evaluate(() => document.activeElement.id === 'hints')) break
    }
    assert.ok(steps < 6, '开关太难找，按了 ' + steps + ' 次')
    const box = p.getByRole('switch', { name: '行为提示', exact: true })
    assert.equal(await box.count(), 1)
    assert.ok(!(await box.isChecked()))
    await snap(p, '开关 · 设置')
    await p.keyboard.press('Space')
    assert.ok(await box.isChecked())
    assert.ok(await p.evaluate(() => document.activeElement.id === 'hints'), '拨动后焦点丢失')
    assert.ok((await tag(p)).shown, '面板还开着时名牌就该出现')
    await snap(p, '开关 · 打开后')
    await p.keyboard.press('Escape')
    assert.ok(await p.locator('#nametag').isVisible())
    await snap(p, '开关 · 名牌')
    assert.ok((await round()).has('nametag'), '打开后键盘到不了名牌')

    // Within the same task, whatever frame it is and without any stepping.
    const turns = await p.evaluate(() => {
      meadow.paused = true
      const { hints, ui, basket, kit } = meadow,
        { q } = meadow.env.life,
        $ = id => document.getElementById(id),
        rows = [],
        look = () => [!$('nametag').hidden, $('doing').textContent, $('tagMood').textContent]
      const at = [kit.st.tick, q.turn, JSON.stringify(q)]
      for (let i = 0; i < 6; i++) {
        hints.set(i % 2 === 1)
        rows.push([hints.on, ...look(), ui.play.doing()])
      }
      // The slip of a toy in the hand changes as well, and so does the panel.
      const slips = []
      for (const kind of ['羽毛', '传球', '衔回', '鱼干']) {
        basket.choose(kind)
        const row = [kind]
        for (const on of [false, true, false]) {
          hints.set(on)
          row.push($('guideText').textContent)
        }
        slips.push(row)
        basket.cancel()
      }
      const panels = []
      ui.open('life')
      for (const on of [true, false]) {
        hints.set(on)
        panels.push([$('panelTitle').textContent, document.querySelectorAll('#sheet meter').length])
      }
      ui.close()
      return {
        rows,
        slips,
        panels,
        same: JSON.stringify(at) === JSON.stringify([kit.st.tick, q.turn, JSON.stringify(q)])
      }
    })
    for (const [on, shown, text, mood, doing] of turns.rows) {
      assert.equal(shown, on)
      assert.equal(text, on ? doing : '', '名牌留着旧文字')
      assert.equal(!!mood, on)
    }
    for (const [kind, off, on, again] of turns.slips) {
      assert.equal(off, again)
      assert.ok(off.length > 6 && on.length > 6, kind + ' 没有玩法')
      if (kind === '鱼干') assert.equal(off, on)
      else
        assert.ok(off !== on && !/拍回来|叼回来|让它/.test(off) && /拍回来|叼回来|让它/.test(on), kind + off)
    }
    assert.deepEqual(turns.panels, [
      ['小猫近况', 4],
      ['和小猫一起玩', 0]
    ])
    assert.ok(turns.same, '拨动开关影响了小猫')

    // Feed the paused view four finished activities and a repeat, without
    // reopening the panel or disturbing the next simulation check.
    const recent = await p.evaluate(() => {
      const { ui, hints, env } = meadow
      const { q } = env.life
      const read = () => [...document.querySelectorAll('#sheet .lately li')].map(el => el.textContent)
      const saved = { last: q.last, recent: q.recent }
      q.recent = {}
      q.last = ''
      hints.set(true)
      ui.open('life')
      const first = document.getElementById('petStatus')
      let at = q.seconds
      for (const name of ['进食', '追蝶', '散步', '喝水', '散步']) {
        q.last = name
        q.recent[name] = ++at
        ui.refresh()
      }
      const shown = read()
      const same = first === document.getElementById('petStatus')
      // The first bite leaves q.last alone until the clip finishes.
      q.recent.进食 = ++at
      ui.refresh()
      const bite = read()
      ui.close()
      ui.open('life')
      const again = read()
      hints.set(false)
      const hidden = read()
      ui.close()
      Object.assign(q, saved)
      return { shown, same, bite, again, hidden }
    })
    const bite = ['吃点心', '散散步', '去喝水']
    assert.deepEqual(recent, {
      shown: ['散散步', '去喝水', '追蝴蝶'],
      same: true,
      bite,
      again: bite,
      hidden: []
    })

    // A game that came to nothing is explained without the name tag.
    const why = await p.evaluate(() => {
      const { q } = meadow.env.life,
        slip = document.getElementById('guideText'),
        out = []
      meadow.hints.set(false)
      Object.assign(q, { mode: '逗猫', task: null, message: '换一块平坦的空地吧', until: q.seconds + 2 })
      meadow.ui.refresh()
      out.push(slip.textContent)
      q.until = 0
      meadow.ui.refresh()
      out.push(slip.textContent)
      meadow.basket.cancel()
      return out
    })
    assert.deepEqual(why, ['换一块平坦的空地吧', '按住空地慢慢拖，再松开手'])

    // Remembered in both directions, while the lead is not.
    const memory = []
    for (const on of [true, false]) {
      await setHints(p, on)
      await p.reload()
      await p.waitForSelector('#stage[data-ready=true]')
      const now = await p.evaluate(k => [meadow.hints.on, localStorage.getItem(k), meadow.control.auto], key)
      assert.deepEqual(now, [on, String(on), true])
      if (on) await p.waitForFunction(() => document.getElementById('doing').textContent)
      else assert.deepEqual(await tag(p), empty)
      memory.push(now[1])
    }
    await c.close()
    passed('开关', { 按键次数: steps + 1, 玩具: turns.slips.map(r => r.slice(0, 3)), 重载: memory })
  }

  if (wanted('存储')) {
    const ways = {
      拒绝访问: () =>
        Object.defineProperty(window, 'localStorage', {
          get() {
            throw new DOMException('denied', 'SecurityError')
          }
        }),
      写入已满: () => {
        Storage.prototype.setItem = () => {
          throw new DOMException('full', 'QuotaExceededError')
        }
      }
    }
    for (const [name, before] of Object.entries(ways)) {
      const { p, c } = await visit({ before })
      assert.deepEqual(await tag(p), empty, name)
      await p.waitForFunction(() => !meadow.finder.ride)
      await p.locator('#tuneButton').click()
      assert.doesNotMatch(await p.locator('#hintNote').innerText(), /不让保存/)
      await p.locator('#hints').click()
      assert.match(await p.locator('#hintNote').innerText(), /不让保存/, name + ' 没有说明')
      if (name === '拒绝访问') await snap(p, '存储 · 不能保存')
      assert.ok((await tag(p)).text.length > 1, name + ' 时开关无效')
      await p.reload()
      await p.waitForSelector('#stage[data-ready=true]')
      assert.deepEqual(await tag(p), empty)
      await c.close()
    }
    passed('存储', Object.keys(ways))
  }

  if (wanted('手动')) {
    const { p, c } = await visit({ query: '?test=1' })
    const bar = () =>
      p.evaluate(() => {
        const text = id => {
          const el = document.getElementById(id)
          return el.checkVisibility() ? el.innerText.trim() : ''
        }
        return { state: text('state'), mood: text('petState'), line: text('petMessage'), tag: text('petTag') }
      })
    const flush = n => p.evaluate(n => meadow.flush(n, {}), n)
    const order = async id => {
      await p.locator('#lifeButton').click()
      await p.locator(`#sheet [data-life="${id}"]`).click()
    }
    await flush(30)
    let now = await bar()
    assert.deepEqual([now.mood, now.line, now.tag], ['', '', '互动'])
    assert.ok(now.state.length === 2, '只该留下天色：' + now.state)
    await snap(p, '手动 · 默认')
    // Orders, their list and their marks work as ever.
    await p.locator('#lifeButton').click()
    assert.equal(await p.locator('#sheet .playChoices button').count(), 11)
    assert.equal(await p.locator('#sheet meter').count(), 0)
    assert.equal(await p.locator('#petStatus').innerText(), '选一件事，小猫马上去做。')
    await snap(p, '手动 · 互动面板')
    await p.keyboard.press('Escape')
    await order('喝水')
    await flush(150)
    assert.equal(await p.evaluate(() => meadow.env.life.q.task?.id), '喝水', '指令没有送到')
    assert.equal((await bar()).line, '')
    await p.locator('#lifeButton').click()
    assert.equal(await p.locator('#sheet [data-life="喝水"]').getAttribute('aria-pressed'), 'true')
    await p.keyboard.press('Escape')
    await setHints(p, true)
    now = await bar()
    assert.equal(now.line, '去河边喝水', '打开后要立刻恢复，不等下一步')
    assert.ok(now.mood.length > 1 && now.state.includes(' · '))
    await snap(p, '手动 · 打开')
    await setHints(p, false)
    now = await bar()
    assert.deepEqual([now.line, now.mood], ['', ''])

    // During a game the line is about the hand and never changes by itself.
    await order('传球')
    const lines = new Set()
    for (let i = 0; i < 40; i++) {
      await flush(36)
      lines.add((await bar()).line)
    }
    assert.deepEqual([...lines], ['点空地换个落点'])
    assert.ok(await p.evaluate(() => meadow.env.life.q.wins.传球 > 0), '一局没有玩完')
    await p.keyboard.press('Escape')
    // An order that cannot be carried out says why. The butterflies are gone a
    // few seconds after the first snow.
    await p.evaluate(() => meadow.env.air.change({ preset: '初雪', cycle: false }, true))
    await flush(1200)
    await order('追蝶')
    // It gets back on its feet first. The answer comes when the order is over.
    const waited = await p.evaluate(() => {
      const { q } = meadow.env.life
      let n = 0
      while (q.task && n < 1200) {
        meadow.step(12)
        n += 12
      }
      meadow.flush()
      return { n, task: q.task, message: q.message, flies: meadow.env.butterflies.map(f => f.visible) }
    })
    const reason = (await bar()).line
    assert.equal(reason, '蝴蝶在避雨雪，等天晴再试', JSON.stringify(waited))
    await snap(p, '手动 · 没做成的原因')

    // Poses, faces and the queue answer the player's own key.
    const banner = () => p.locator('#banner').innerText()
    await p.evaluate(() => meadow.ui.go(0))
    await flush(10)
    await p.keyboard.press('KeyF')
    await flush(12)
    await p.keyboard.press('KeyC')
    assert.equal(await banner(), '接下来 · 坐下')
    const seated = await p.evaluate(() => {
      for (let n = 0; n < 2400 && meadow.kit.st.id !== '坐姿'; n += 12) meadow.step(12)
      meadow.flush()
      return meadow.kit.st.id
    })
    assert.equal(seated, '坐姿')
    await p.evaluate(() => meadow.ui.say(''))
    await p.keyboard.press('KeyC')
    await flush(300)
    assert.equal(await banner(), '', '画面上看得到的不必再说')
    await p.keyboard.press('Digit2')
    assert.match(await banner(), /^表情 · /)

    // The name of a photo is part of the page too.
    const photo = async () => {
      await p.keyboard.press('KeyP')
      const [file] = await Promise.all([p.waitForEvent('download'), p.keyboard.press('Enter')])
      await p.keyboard.press('KeyP')
      return file.suggestedFilename()
    }
    const quiet = await photo()
    await p.evaluate(() => meadow.hints.set(true))
    const full = await photo(),
      id = await p.evaluate(() => meadow.kit.st.id)
    assert.ok(!quiet.includes(id) && full.includes(id), quiet + ' / ' + full)
    await c.close()
    passed('手动', { 一局中的提示: [...lines], 没做成: reason, 照片: [quiet, full] })
  }

  if (wanted('回放')) {
    // A day of its own, taken with the hints off and shown while leading.
    const { p, c } = await visit({ query: '?test=auto' })
    await p.evaluate(() => {
      meadow.tape.record()
      meadow.step(2400)
      meadow.tape.stop(false)
    })
    await p.locator('#tuneButton').click()
    await p.locator(`input[value="${LEAD}"]`).click()
    await p.locator('#close').click()
    const run = on =>
      p.evaluate(
        async ({ on, read }) => {
          const now = new Function('return (' + read + ')()'),
            { tape, hints, env } = meadow,
            rows = []
          hints.set(on)
          tape.play()
          let routes = 0
          const radar = document.getElementById('radar'),
            pixels = () => radar.toDataURL()
          while (tape.t < tape.run.steps) {
            meadow.step(60)
            meadow.flush()
            rows.push({ ...now(), line: document.getElementById('petMessage').textContent })
            if (!meadow.kit.d.destination || !env.life.q.task?.chosen) continue
            // The way it has in mind, seen against the same map without one.
            const shown = pixels(),
              way = meadow.kit.d.destination
            meadow.kit.d.destination = null
            meadow.ui.refresh(true)
            if (shown !== pixels()) routes++
            meadow.kit.d.destination = way
            meadow.ui.refresh(true)
          }
          const { end } = tape.run,
            { st } = meadow.kit
          const same =
            [st.x - end.x, st.z - end.z, st.yaw - end.a].every(v => Math.abs(v) < 1e-9) && st.id === end.id
          const life = JSON.stringify(env.life.q),
            events = JSON.stringify(tape.run.events)
          await tape.seek(700)
          meadow.flush()
          rows.push({ ...now(), line: document.getElementById('petMessage').textContent })
          return { rows, routes, same, life, events }
        },
        { on, read: reading.toString() }
      )
    const off = await run(false)
    for (const [i, row] of off.rows.entries()) untold(row, '回放 ' + i)
    assert.deepEqual([...new Set(off.rows.map(r => r.line))], [''])
    await snap(p, '回放 · 默认')
    const on = await run(true)
    assert.ok(on.rows.every(r => r.line === '' || r.said.includes(r.line)))
    assert.ok(new Set(on.rows.map(r => r.line)).size > 2, '打开后回放应恢复原来的提示')
    await snap(p, '回放 · 打开')
    assert.ok(off.same && on.same, '回放终点与录制不同')
    assert.equal(off.life, on.life)
    assert.equal(off.events, on.events)
    assert.ok(off.routes === 0 && on.routes > 5, '小地图路线 ' + [off.routes, on.routes])
    const desktop = [
      [1280, 800],
      [1180, 760],
      [1001, 720],
      [960, 680],
      [1440, 900]
    ]
    await transportFits(p, desktop)
    await p.setViewportSize({ width: 1280, height: 800 })
    await p.locator('#trayButton').click()
    assert.deepEqual(await p.evaluate(() => [meadow.tape.playing, meadow.tape.free, meadow.tape.t]), [
      true,
      true,
      700
    ])
    await p.locator('#recView').click()
    await p.locator('#recPause').click()
    await transportFits(p, desktop)
    await c.close()
    passed('回放', { 取样: off.rows.length, 小地图路线: [off.routes, on.routes], 终点相同: true })
  }

  if (wanted('窄屏')) {
    const { p, c } = await visit({ query: '?test=auto', width: 390, height: 844, touch: true })
    const layouts = []
    for (const [width, height] of [
      [390, 844],
      [320, 640],
      [480, 320],
      [760, 360]
    ]) {
      const size = width + '×' + height
      await p.setViewportSize({ width, height })
      for (const on of [false, true]) {
        await p.evaluate(on => {
          meadow.hints.set(on)
          meadow.basket.choose('响豆')
          meadow.flush(6)
        }, on)
        const row = await p.evaluate(() => {
          const list = ['#nametag', '.tools', '#guide', '.tray']
            .map(s => [s, document.querySelector(s).getBoundingClientRect()])
            .filter(([, r]) => r.width)
          const out = list
            .filter(
              ([, r]) => r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5
            )
            .map(([s]) => s + ' 出界')
          list.forEach(([a, r], i) =>
            list.forEach(([c, o], j) => {
              if (i < j && r.left < o.right && o.left < r.right && r.top < o.bottom && o.top < r.bottom)
                out.push(a + ' × ' + c)
            })
          )
          return { out, parts: list.map(([s]) => s), dx: document.documentElement.scrollWidth - innerWidth }
        })
        assert.deepEqual([row.out, row.dx], [[], 0], size + ' ' + on)
        assert.equal(row.parts.includes('#nametag'), on)
        await snap(p, `窄屏 ${size} · ${on ? '打开' : '默认'}`)
      }
      // The switch can be reached and pressed with a finger at every size.
      await p.evaluate(() => {
        meadow.hints.set(false)
        meadow.basket.cancel()
      })
      await p.locator('#tuneButton').tap()
      const row = p.locator('.hintRow')
      await row.scrollIntoViewIfNeeded()
      const r = await row.boundingBox(),
        fits = await p.locator('#sheet').evaluate(el => el.scrollWidth - el.clientWidth)
      assert.ok(r.height >= 40 && r.x >= 0 && r.x + r.width <= width && fits <= 1, size + JSON.stringify(r))
      await snap(p, `窄屏 ${size} · 设置`)
      await row.tap()
      assert.ok(await p.evaluate(() => meadow.hints.on), size + ' 点整行应能打开')
      await p.locator('#close').tap()
      assert.ok(await p.locator('#nametag').isVisible())
      layouts.push([size, Math.round(r.height)])
    }
    await p.locator('#tuneButton').tap()
    await p.locator(`input[value="${LEAD}"]`).tap()
    await p.locator('#sheet [data-panel="tape"]').tap()
    await p.locator('#sheet [data-example="0"]').tap()
    const mobile = [
      [320, 640],
      [390, 844],
      [480, 320],
      [568, 320],
      [760, 360]
    ]
    await transportFits(p, mobile)
    await p.locator('#recPause').tap()
    await transportFits(p, mobile)
    await p.setViewportSize({ width: 390, height: 844 })
    await p.locator('#trayButton').tap()
    assert.ok(await p.evaluate(() => meadow.tape.playing && meadow.tape.free))
    await p.locator('#recEnd').tap()
    assert.ok(await p.locator('#transport').isHidden())
    await p.locator('#close').tap()
    await waterFeedback(p, mobile)
    await c.close()
    passed('窄屏', layouts)
  }
  assert.deepEqual([errors, remote], [[], []])
  if (output) writeJson(output, report)
  console.log('行为提示通过', Object.keys(report).length, '组')
} finally {
  await b.close()
}
