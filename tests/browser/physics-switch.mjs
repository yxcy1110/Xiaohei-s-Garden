// The switch for soft physics on the page people open: within reach whoever
// leads, no interruption for the kitten, and only the player's own choice is
// kept. Uses the built single file. Build first, then
//   node tests/browser/physics-switch.mjs [report.json] [自主|手动|回放|存储|窄屏]
import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdir, page, report as resultPath, writeJson } from '#tools/lib/paths.mjs'
import { capture, launch, monitor } from '#tools/qa/browser.mjs'
import { screenshot } from '#tools/qa/evidence.mjs'

const all = ['自主', '手动', '回放', '存储', '窄屏'],
  args = process.argv.slice(2),
  parts = args.filter(a => all.includes(a)),
  output = args.find(a => a.endsWith('.json')),
  wanted = part => !parts.length || parts.includes(part),
  report = {}
const url = pathToFileURL(page('game')).href,
  key = 'kitten.physics.06',
  ROAM = '自主活动',
  LEAD = '手动带路'
const passed = (name, value) => console.log('✓', name, JSON.stringify((report[name] = value)))

const b = await launch(),
  errors = [],
  remote = []
async function visit({ query = '', width = 1280, height = 800, touch = false, before } = {}) {
  const c = await b.newContext({
    viewport: { width, height },
    offline: true,
    hasTouch: touch,
    isMobile: touch
  })
  if (before) await c.addInitScript(before)
  const p = await c.newPage()
  monitor(p, { errors, remote })
  await p.goto(url + query)
  await ready(p)
  return { p, c }
}
const ready = p => p.waitForSelector('#stage[data-ready=true]')
const reload = async p => {
  await p.reload()
  await ready(p)
}
const snap = (p, name) =>
  capture(name) &&
  screenshot(p, { path: path.join(mkdir(resultPath('screens', 'physics-switch')), name + '.png') })
const hold = (p, on) =>
  p.evaluate(on => {
    meadow.paused = on
    meadow.clearClock()
  }, on)
const settings = p => p.evaluate(() => meadow.ui.opened === 'settings' || meadow.ui.open('settings'))
const lead = async (p, mode) => {
  await settings(p)
  await p.locator(`input[value="${mode}"]`).click()
  assert.equal(await p.evaluate(() => meadow.control.mode), mode)
}
const look = p =>
  p.evaluate(k => {
    const { kit, tape, control } = meadow
    return {
      on: kit.s.enabled,
      kept: localStorage.getItem(k),
      tape: tape.mode,
      control: control.mode,
      shown: document.querySelector('#phys')?.checked ?? null
    }
  }, key)
// Everything about the kitten that a mere setting has to leave alone.
const doing = () => {
  const { kit, env, tape, control } = meadow,
    { d, st } = kit,
    { q } = env.life
  return JSON.stringify([
    [st.id, st.t, st.tick, st.x, st.y, st.z, st.yaw],
    [d.x, d.z, d.a, d.pending, d.time, d.destination],
    [q.auto, q.mode, q.turn, q.task, q.gifts],
    [tape.mode, control.mode, d.mood.name]
  ])
}
// What it is up to and where.
const plan = p =>
  p.evaluate(() => {
    const { d, st } = meadow.kit,
      { q } = meadow.env.life
    return [q.task?.id ?? '', q.task?.stage ?? '', q.turn, st.id, d.x, d.z, d.a]
  })
// The spot on the kitten nearest to the middle of the picture.
const kitten = () => {
  let best = null
  for (let y = 0.2; y < 0.78; y += 0.02)
    for (let x = 0.2; x < 0.8; x += 0.02) {
      const px = innerWidth * x,
        py = innerHeight * y
      if (document.elementFromPoint(px, py) !== meadow.renderer.domElement) continue
      if (!meadow.cat.hit(meadow.rayAt(px, py))) continue
      const score = Math.hypot(x - 0.5, y - 0.55)
      if (!best || score < best.score) best = { x: px, y: py, score }
    }
  return best
}

try {
  if (wanted('自主')) {
    const { p, c } = await visit()
    let now = await look(p)
    assert.deepEqual([now.on, now.kept, now.control], [true, null, ROAM], '首次应当开启，且不写入')
    await p.waitForFunction(() => !meadow.finder.ride && meadow.env.life.q.task)
    await p.keyboard.press('KeyT')
    const box = p.getByRole('switch', { name: '软体物理', exact: true })
    assert.equal(await box.count(), 1)
    assert.ok(await box.isChecked())
    // The feel of leading is still for the lead alone.
    for (const part of ['[data-key="soft"]', '[data-key="rate"]', '#home', '[data-panel="actions"]'])
      assert.equal(await p.locator('#sheet ' + part).count(), 0, '自主时出现了 ' + part)
    const order = await p.evaluate(() => {
      const top = s => document.querySelector('#sheet ' + s).getBoundingClientRect().top
      return [top('.budgets'), top('#shade'), top('#phys'), top('[data-mount=sound]')]
    })
    assert.deepEqual(
      order,
      [...order].sort((x, y) => x - y),
      '应当紧接在画质后面'
    )
    await p.locator('[data-budget="均衡"]').click()
    await box.scrollIntoViewIfNeeded()
    await snap(p, '自主 · 开启')

    // With the clock held, the click itself changes nothing but the solver.
    await hold(p, true)
    const before = await p.evaluate(doing)
    await box.click()
    assert.equal(await p.evaluate(doing), before, '拨动开关影响了小猫')
    assert.equal(await p.locator('#banner').innerText(), '软体物理已关闭')
    now = await look(p)
    assert.deepEqual([now.on, now.shown, now.kept, now.control], [false, false, 'false', ROAM])
    // It fades over the usual steps.
    const fade = await p.evaluate(() =>
      Array.from({ length: 16 }, () => {
        meadow.step()
        return meadow.kit.s.mix
      })
    )
    assert.ok(fade[0] > 0.9 && fade[0] < 1 && fade.at(-1) === 0, fade.join())
    assert.ok(fade.every((v, i) => !i || fade[i - 1] - v < 0.072))
    await snap(p, '自主 · 关闭')
    await hold(p, false)
    // Again and again while the page runs on its own.
    for (let i = 0; i < 9; i++) {
      await box.click()
      await p.waitForTimeout(45)
    }
    now = await look(p)
    assert.deepEqual([now.on, now.shown, now.kept], [true, true, 'true'])
    await box.click()
    await p.waitForFunction(() => meadow.kit.s.mix === 0)
    assert.ok(!(await p.evaluate(() => meadow.kit.s.failed)))

    await reload(p)
    now = await look(p)
    assert.deepEqual([now.on, now.kept, now.control], [false, 'false', ROAM], '没有记住关闭')
    const kept = await p.evaluate(() => [meadow.kit.s.mix, meadow.graphics.values.quality])
    assert.deepEqual(kept, [0, 90], '重开时不必再淡出，画质也要还在')
    const from = await p.evaluate(() => [meadow.kit.d.x, meadow.kit.d.z])
    await p.waitForFunction(([x, z]) => Math.hypot(meadow.kit.d.x - x, meadow.kit.d.z - z) > 0.6, from)
    // By keyboard. The focus stays for a second thought.
    await p.keyboard.press('KeyT')
    assert.ok(!(await box.isChecked()))
    await box.focus()
    await p.keyboard.press('Space')
    assert.ok(await box.isChecked())
    assert.ok(await p.evaluate(() => document.activeElement.id === 'phys'), '拨动后焦点丢失')
    await reload(p)
    assert.equal((await look(p)).on, true)
    await c.close()

    // The same day twice, with the switch used in one of them. The kitten goes
    // to the same places for the same reasons, and drops an errand at the same
    // step it would have dropped it anyway.
    const days = []
    for (const flips of [[], [700, 980, 1100]]) {
      const day = await visit({ query: '?test=auto', width: 900, height: 600 }),
        rows = []
      for (let t = 0; t < 1500; t += 20) {
        if (flips.includes(t)) {
          await settings(day.p)
          await day.p.locator('#phys').click()
        }
        await day.p.evaluate(() => meadow.step(20))
        rows.push(await plan(day.p))
      }
      assert.equal(await day.p.evaluate(() => meadow.kit.s.enabled), flips.length % 2 === 0)
      days.push(rows)
      await day.c.close()
    }
    assert.deepEqual(days[1], days[0], '拨动开关改变了小猫接下来做的事')
    const errands = new Set(days[0].map(row => row[0] || '发呆'))
    assert.ok(errands.size > 2, '这段时间里小猫没有换过事情')
    passed('自主', { 淡出步数: fade.indexOf(0) + 1, 重开: ['关闭', '开启'], 同一天做的事: [...errands] })
  }

  if (wanted('手动')) {
    const { p, c } = await visit()
    await p.waitForFunction(() => !meadow.finder.ride)
    await lead(p, LEAD)
    assert.equal(await p.locator('#phys').count(), 1, '手动时应当只有一个开关')
    for (const part of ['[data-key="soft"]', '[data-key="rate"]', '#home'])
      assert.equal(await p.locator('#sheet ' + part).count(), 1, '手动时少了 ' + part)
    await p.locator('#phys').click()
    await p.locator('#phys').scrollIntoViewIfNeeded()
    await snap(p, '手动 · 关闭')
    await p.keyboard.press('Escape')
    await p.evaluate(() => meadow.ui.go(0))
    await p.waitForTimeout(400)
    const at = await p.evaluate(kitten)
    await p.mouse.move(at.x, at.y)
    await p.mouse.down()
    await p.mouse.move(at.x, at.y - 90, { steps: 5 })
    assert.deepEqual(await p.evaluate(() => [meadow.kit.s.active, meadow.kit.s.body.carry]), [true, true])
    assert.equal(await p.locator('#banner').innerText(), '已开启软体物理')
    let now = await look(p)
    assert.deepEqual([now.on, now.kept], [true, 'false'], '提起改了玩家的选择')
    await p.mouse.up()
    await settings(p)
    assert.equal((await look(p)).shown, true, '开关应当显示实际状态')
    await lead(p, ROAM)
    now = await look(p)
    assert.deepEqual([now.on, now.shown, now.kept], [true, true, 'false'])
    await reload(p)
    assert.equal((await look(p)).on, false, '新访问应当照上次手动的选择')
    await c.close()
    passed('手动', { 提起后: '本次开启', 重开: '仍关闭' })
  }

  if (wanted('回放')) {
    const { p, c } = await visit()
    await p.waitForFunction(() => !meadow.finder.ride)
    await hold(p, true)
    await settings(p)
    await p.locator('#phys').click()
    await p.evaluate(() => meadow.step(20))
    // A take of the kitten on its own, with the switch used on the way.
    await p.locator('#sheet [data-record="start"]').click()
    const marks = [
      [60, true],
      [120, false]
    ]
    for (const [, on] of marks) {
      await p.evaluate(() => meadow.step(60))
      await settings(p)
      await p.locator('#phys').setChecked(on)
      const now = await look(p)
      assert.deepEqual([now.tape, now.on, now.control], ['rec', on, ROAM], '拨动中断了录制')
    }
    const live = await p.evaluate(doing => {
      meadow.step(60)
      meadow.tape.stop(false)
      return { end: JSON.parse(new Function('return (' + doing + ')()')())[0], run: meadow.tape.run }
    }, doing.toString())
    assert.equal(live.run.start.enabled, false)
    assert.deepEqual(
      live.run.events.filter(e => e[1] === 'physics'),
      marks.map(([t, on]) => [t, 'physics', on])
    )
    // Leave the opposite choice, so that anything written by the film shows.
    await settings(p)
    await p.locator('#phys').setChecked(true)
    const choice = async (want, where) => assert.equal((await look(p)).kept, String(want), where)
    await lead(p, LEAD)
    await p.locator('#sheet [data-panel="tape"]').click()
    await p.locator('#tapePlay').click()
    const film = await p.evaluate(
      async ({ doing, marks }) => {
        const { tape, kit } = meadow,
          seen = [kit.s.enabled]
        for (const [t] of marks) {
          meadow.step(t + 1 - tape.t)
          seen.push(kit.s.enabled)
        }
        meadow.step(tape.run.steps - tape.t)
        const end = JSON.parse(new Function('return (' + doing + ')()')())[0]
        for (const t of [90, 30, 150, 61]) {
          await tape.seek(t)
          seen.push(kit.s.enabled)
        }
        return { seen, end, run: tape.run }
      },
      { doing: doing.toString(), marks }
    )
    assert.deepEqual(film.seen, [false, true, false, true, false, false, true], '回放没有照文件开关')
    // The kitten's own clock goes on, everything else ends where it did.
    const still = row => row.filter((_, i) => i !== 2)
    assert.deepEqual(still(film.end), still(live.end), '回放终点与录制不同')
    assert.deepEqual(film.run, live.run, '回放改了记录')
    await choice(true, '回放和跳转')
    await p.locator('#recEnd').click()

    // Every way out of a take gives back the switch from before, whatever the
    // film had just then. A hand that lifts the kitten needs the solver.
    const press = key => p.keyboard.press(key)
    const ways = {
      退出按钮: () => p.locator('#recEnd').click(),
      Esc: () => press('Escape'),
      走动接管: async () => {
        await p.keyboard.down('KeyW')
        await p.evaluate(() => meadow.step(1))
        await p.keyboard.up('KeyW')
      },
      动作接管: () => press('KeyC'),
      定位途中退出: async () => {
        const done = await p.evaluate(() => {
          const going = meadow.tape.seek(meadow.tape.run.steps)
          document.getElementById('recEnd').click()
          return going
        })
        assert.equal(done, false, '退出后仍在定位')
      },
      重播后退出: async () => {
        for (let i = 0; i < 2; i++) {
          await p.evaluate(() => meadow.flush(meadow.tape.run.steps - meadow.tape.t))
          assert.equal((await look(p)).on, false)
          await p.locator('#recPause').click()
          assert.deepEqual(await p.evaluate(() => [meadow.tape.playing, meadow.tape.t]), [true, 0])
        }
        await p.evaluate(at => meadow.step(at), 90)
        await p.locator('#recEnd').click()
      },
      提起接管: async () => {
        const at = await p.evaluate(kitten)
        await p.mouse.move(at.x, at.y)
        await p.mouse.down()
        await p.mouse.move(at.x, at.y - 60, { steps: 4 })
        assert.ok(await p.evaluate(() => meadow.kit.s.active), '接管时提不起小猫')
        await p.mouse.up()
      },
      交还小猫: () => lead(p, ROAM)
    }
    for (const mine of [true, false]) {
      await settings(p)
      await p.locator('#phys').setChecked(mine)
      // Where the film has it the other way round.
      const at = mine ? 30 : 90
      const roll = async () => {
        await p.evaluate(at => {
          meadow.timeScale = 0.75
          meadow.tape.play()
          meadow.flush(at)
        }, at)
        const now = await look(p)
        assert.deepEqual([now.tape, now.on, now.kept], ['play', !mine, String(mine)])
      }
      for (const [name, leave] of Object.entries(ways)) {
        await roll()
        await leave()
        const now = await look(p)
        assert.deepEqual([now.tape, now.kept], ['', String(mine)], name)
        assert.equal(now.on, mine || name === '提起接管', name + ' 后没有回到播放前 ' + mine)
        // Handing over has always reset the pace. A film leaves it alone.
        const rate = now.control === ROAM ? 1 : 0.75
        assert.equal(await p.evaluate(() => meadow.timeScale), rate, name + ' 改了动作速度')
        if (now.control === ROAM) await lead(p, LEAD)
        // The hand had turned it on for this visit. Start the next one evenly.
        await settings(p)
        await p.locator('#phys').setChecked(mine)
      }
      // The switch itself has the last word, either way.
      for (const want of [mine, !mine]) {
        await roll()
        await settings(p)
        assert.equal((await look(p)).shown, !mine)
        await p.locator('#phys').click()
        if (want !== mine) await p.locator('#phys').click()
        const now = await look(p)
        assert.deepEqual([now.tape, now.on, now.shown, now.kept], ['', want, want, String(want)])
      }
      await p.locator('#phys').setChecked(mine)
    }
    assert.deepEqual(await p.evaluate(() => meadow.tape.run), live.run, '接管改了记录')

    // At its own speed, to the end and out again.
    await p.evaluate(() => (meadow.timeScale = 1))
    await hold(p, false)
    const ran = await p.evaluate(async () => {
      const { tape } = meadow,
        from = performance.now()
      tape.play()
      while (!tape.paused) await new Promise(requestAnimationFrame)
      return performance.now() - from
    })
    assert.ok(ran > (live.run.steps / 120) * 950, '回放比录制时快 ' + ran)
    await hold(p, true)
    await settings(p)
    await p.locator('#sheet [data-panel="tape"]').click()
    await p.locator('#tapeFinish').click()
    assert.equal((await look(p)).on, false)

    // A file from 0.5, opened the way a player does. It knows no scene.
    const { x, z, yaw, camera } = live.run.start
    const old = {
      format: 'kitten.field.1',
      bind: 'kitten.neutral.1',
      hz: 120,
      clips: {},
      start: { x, z, yaw, camera, enabled: true, soft: 0.5, delay: 5, name: '自然', track: true, values: {} },
      steps: 90,
      events: [
        [0, 'input', 0, 0, false, camera[0], 0, 0, false],
        [40, 'physics', false]
      ]
    }
    // The take in hand is in no file yet, so the first press only asks.
    await p.locator('#tapeLoad').click()
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.locator('#tapeLoad').click()])
    await chooser.setFiles({
      name: '旧记录.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(old))
    })
    await p.waitForFunction(() => /已载入/.test(document.getElementById('tapeNote').textContent))
    for (const mine of [true, false])
      for (const leave of [ways.退出按钮, ways.走动接管]) {
        await settings(p)
        await p.locator('#phys').setChecked(mine)
        await p.locator('#sheet [data-panel="tape"]').click()
        await p.locator('#tapePlay').click()
        const seen = await p.evaluate(
          async at => {
            const { tape, kit } = meadow,
              seen = [tape.aged]
            for (const t of [70, 20, at]) {
              await tape.seek(t)
              seen.push(kit.s.enabled)
            }
            return seen
          },
          mine ? 60 : 30
        )
        assert.deepEqual(seen, [true, false, true, !mine], '0.5 的记录没有照文件开关')
        await leave()
        const now = await look(p)
        assert.deepEqual([now.tape, now.on, now.kept], ['', mine, String(mine)], '0.5 的记录')
      }
    assert.deepEqual(await p.evaluate(() => meadow.tape.run), old, '播放改了 0.5 的记录')
    await p.evaluate(run => (meadow.tape.run = run), live.run)

    // An example brings its own setting and gives back the one before.
    await settings(p)
    await p.locator('#phys').setChecked(false)
    const example = async () => {
      await p.evaluate(() => meadow.ui.open('tape', true))
      await p.locator('#sheet [data-example="4"]').click()
      await p.evaluate(() => meadow.step(170))
      const { on, tape } = await look(p)
      assert.deepEqual([on, tape], [true, 'play'])
    }
    await example()
    await choice(false, '示范')
    await p.locator('#recEnd').click()
    assert.deepEqual([(await look(p)).on, (await look(p)).kept], [false, 'false'], '退出示范后没有还原')
    // The switch used during a film takes over, as any other hand does.
    await example()
    await settings(p)
    assert.equal((await look(p)).shown, true)
    await p.locator('#phys').click()
    let now = await look(p)
    assert.deepEqual([now.tape, now.on, now.shown, now.kept], ['', false, false, 'false'])
    await example()
    await settings(p)
    await p.locator('#phys').click()
    await p.locator('#phys').click()
    now = await look(p)
    assert.deepEqual([now.tape, now.on, now.kept], ['', true, 'true'])
    assert.deepEqual(await p.evaluate(() => meadow.tape.run), live.run, '示范换掉了自己的记录')
    await p.evaluate(() => meadow.flush(30))
    assert.ok(!(await p.evaluate(() => meadow.kit.s.failed)))
    await reload(p)
    assert.equal((await look(p)).on, true)
    await c.close()
    passed('回放', {
      步数: live.run.steps,
      开关记录: marks,
      跳转: [90, 30, 150, 61],
      终点相同: true,
      还原: Object.keys(ways),
      原速用时: +(ran / 1000).toFixed(2) + ' 秒，录制 ' + live.run.steps / 120 + ' 秒'
    })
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
    const state = p => p.evaluate(() => [meadow.kit.s.enabled, document.getElementById('phys').checked])
    for (const [name, before] of Object.entries(ways)) {
      const { p, c } = await visit({ before })
      await settings(p)
      assert.deepEqual(await state(p), [true, true], name)
      assert.doesNotMatch(await p.locator('#physNote').innerText(), /不让保存/)
      await p.locator('#phys').click()
      assert.deepEqual(await state(p), [false, false], name + ' 时开关无效')
      assert.match(await p.locator('#physNote').innerText(), /不让保存/, name + ' 没有说明')
      if (name === '拒绝访问') {
        await p.locator('#phys').scrollIntoViewIfNeeded()
        await snap(p, '存储 · 不能保存')
      }
      // Without a place to write, a film still gives back what holds today.
      await hold(p, true)
      const film = await p.evaluate(() => {
        const { tape, kit } = meadow
        kit.s.toggle(true)
        tape.record()
        meadow.step(30)
        tape.stop(false)
        kit.s.toggle(false)
        tape.play()
        meadow.step(20)
        const during = kit.s.enabled
        tape.stop(false)
        return [during, kit.s.enabled]
      })
      assert.deepEqual(film, [true, false], name + ' 时看完回放没有还原')
      await reload(p)
      await settings(p)
      assert.deepEqual(await state(p), [true, true])
      await c.close()
    }
    const { p, c } = await visit()
    const broken = ['', '{"on":', 'null', '0']
    for (const value of broken) {
      await p.evaluate(([k, v]) => localStorage.setItem(k, v), [key, value])
      await reload(p)
      const now = await look(p)
      assert.deepEqual([now.on, now.kept], [true, value], '不认识的内容应当按开启处理，也不去改它')
    }
    await c.close()
    passed('存储', [...Object.keys(ways), '非法数据 ' + broken.length + ' 种'])
  }

  if (wanted('窄屏')) {
    const { p, c } = await visit({ width: 390, height: 844, touch: true })
    await p.waitForFunction(() => !meadow.finder.ride)
    const layouts = []
    for (const [width, height] of [
      [390, 844],
      [320, 640],
      [480, 320],
      [760, 360]
    ]) {
      await p.setViewportSize({ width, height })
      for (const mode of [ROAM, LEAD]) {
        const size = width + '×' + height + ' ' + mode
        await p.locator('#tuneButton').tap()
        if ((await look(p)).control !== mode) await p.locator(`input[value="${mode}"]`).tap()
        const row = p.locator('#sheet label', { has: p.locator('#phys') })
        await row.scrollIntoViewIfNeeded()
        const r = await row.boundingBox(),
          fits = await p.locator('#sheet').evaluate(el => el.scrollWidth - el.clientWidth)
        assert.ok(r.height >= 40 && r.x >= 0 && r.x + r.width <= width && fits <= 1, size + JSON.stringify(r))
        await snap(p, `窄屏 ${size}`)
        const { on } = await look(p)
        // The name, then the note below it.
        for (const [i, part] of ['#physName', '#physNote'].entries()) {
          await p.locator(part).tap()
          const now = await look(p),
            want = i ? on : !on
          assert.deepEqual([now.on, now.shown, now.kept, now.control], [want, want, String(want), mode], size)
        }
        await p.locator('#close').tap()
        layouts.push([size, Math.round(r.height)])
      }
    }
    await c.close()
    passed('窄屏', layouts)
  }
  assert.deepEqual([errors, remote], [[], []])
  if (output) writeJson(output, report)
  console.log('软体物理开关通过', Object.keys(report).length, '组')
} finally {
  await b.close()
}
