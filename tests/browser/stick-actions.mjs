// A phone need not make a click for the second finger. Drive both
// contacts through the browser, including releases in either order.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { bridgeX, bridgeZ, start } from '#game/world/terrain/terrain.mjs'
import { page } from '#tools/lib/paths.mjs'
import { launch, monitor } from '#tools/qa/browser.mjs'

const b = await launch()
try {
  const viewport = { width: 412, height: 915 }
  const context = await b.newContext({
    viewport,
    screen: viewport,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    offline: true,
    reducedMotion: 'reduce'
  })
  const p = await context.newPage()
  const { errors, remote } = monitor(p)
  const cd = await p.context().newCDPSession(p)
  const touch = (type, ...touchPoints) =>
    cd.send('Input.dispatchTouchEvent', { type: 'touch' + type, touchPoints })
  const centre = async (selector, id = 2) => {
    const { x, y, width, height } = await p.locator(selector).boundingBox()
    return { x: x + width / 2, y: y + height / 2, id, radiusX: 2, radiusY: 2, force: 0.56 }
  }
  const tap = selector => p.locator(selector).tap()
  const choose = async mode => {
    await tap('#tuneButton')
    await tap('.leadCard:has(input[value="' + mode + '"])')
    if (await p.locator('#close').isVisible()) await tap('#close')
    assert.equal(await p.evaluate(() => meadow.control.mode), mode)
  }
  const sample = (ticks = 0) =>
    p.evaluate(n => {
      const { kit, input, tape } = meadow
      if (n) meadow.flush(n)
      const { st, d } = kit
      const { u, v, fast, slow } = input.get()
      return {
        pose: [st.id, st.t, st.x, st.y, st.z, st.yaw, st.air],
        id: st.id,
        pending: d.pending,
        u,
        v,
        fast,
        slow,
        t: tape.t,
        actions: tape.run.events.filter(r => r[1] === 'act')
      }
    }, ticks)
  const place = at =>
    p.evaluate(at => {
      meadow.finder.stop()
      meadow.kit.reset(at)
      meadow.rig.reset(at.yaw + Math.PI)
      meadow.flush(12)
    }, at)
  await p.goto(pathToFileURL(page('game')).href + '?test=auto&sync')
  await p.waitForSelector('#stage[data-ready=true]')
  // A steady swipe released at speed must not swallow the next finger's
  // tap. Keep the browser's own click, including its ordinary focus route.
  const tune = await centre('#tuneButton', 1)
  const swipe = i => ({ ...tune, x: 243 - i * 10, y: 403 + i * 4 })
  await p.locator('#tuneButton').evaluate(button => {
    const clicks = []
    const heard = e => clicks.push(e.isTrusted)
    button.addEventListener('click', heard)
    window.settingsTap = () => {
      button.removeEventListener('click', heard)
      return [clicks, meadow.ui.opened, document.activeElement.id]
    }
  })
  await touch('Start', swipe(0))
  for (let i = 1; i <= 18; i++) {
    await touch('Move', swipe(i))
    await p.waitForTimeout(16)
  }
  await touch('End')
  await p.waitForTimeout(85)
  await touch('Start', tune)
  await p.waitForTimeout(65)
  await touch('End')
  await p.waitForSelector('.leadCard', { timeout: 2000 })
  assert.deepEqual(await p.evaluate(() => window.settingsTap()), [[true], 'settings', 'panel'])
  await tap('#close')
  await choose('手动带路')
  await tap('#fast')
  assert.equal(await p.locator('#pace').innerText(), '疾跑')
  const stick = await centre('#stick', 1),
    run = { ...stick, y: stick.y - 43 }
  const jumpButton = '#quick [data-action="跳跃"]'
  const jump = await centre(jumpButton)
  const push = async () => {
    await touch('Start', stick)
    await touch('Move', run)
  }
  const together = async () => {
    await push()
    await touch('Start', run, jump)
  }

  // Record two actual jumps. The first release lifts only the right
  // thumb, the next one releases both. Keep the stick pushed in between.
  await place({ x: bridgeX - 2.1, z: bridgeZ, yaw: Math.atan2(-0.16, -1) })
  await p.keyboard.press('k')
  await tap('#tapeBegin')
  await push()
  const before = await sample(46)
  assert.equal(before.id, '疾跑')
  await touch('Start', run, jump)
  assert.equal((await sample()).pending, '')
  await touch('End', jump)
  const first = await sample(52)
  assert.deepEqual(first.actions, [[46, 'act', '跳跃']])
  assert.ok(first.id === '跳跃' && first.pose[6] > 0 && first.v < -0.9 && first.fast)
  const ahead = await sample(138)
  assert.notEqual(ahead.id, '跳跃')
  assert.ok(ahead.pose[4] < before.pose[4] - 1)
  await touch('Start', run, jump)
  await touch('End')
  const again = await sample(52)
  assert.deepEqual(again.actions, [
    [46, 'act', '跳跃'],
    [ahead.t, 'act', '跳跃']
  ])
  assert.ok(again.id === '跳跃' && again.pose[6] > 0 && again.v === 0)
  const final = await sample(143)
  assert.equal(final.id, '站立')
  await tap('#recEnd')
  await tap('#tapePlay')
  await tap('#recPause')
  assert.equal((await sample(8)).t, 0)
  await tap('#recPause')
  let tick = 0
  for (const state of [before, first, ahead, again, final]) {
    const video = await sample(state.t - tick)
    assert.deepEqual(video.pose, state.pose, '重播第 ' + state.t + ' 步')
    tick = state.t
  }
  assert.equal(await p.evaluate(() => meadow.tape.strays), 0)
  await tap('#recEnd')
  await tap('#close')

  // Start on the button this time. A single tap must also work with no
  // joystick, and a slide off or a system cancellation must do nothing.
  await place(start)
  await p.evaluate(() => meadow.tape.record())
  await touch('Start', jump)
  await touch('Start', jump, stick)
  await touch('Move', jump, run)
  await sample(36)
  await touch('End', jump)
  const reverse = await sample(50)
  assert.deepEqual(reverse.actions, [[36, 'act', '跳跃']])
  assert.ok(reverse.id === '跳跃' && reverse.v < -0.9)
  await touch('End')
  await sample(143)
  await together()
  const away = { ...jump, y: jump.y - 88 }
  await touch('Move', run, away)
  await touch('Move', run, jump)
  await touch('End', jump)
  assert.ok((await sample(2)).v < -0.9)
  await touch('Start', run, jump)
  await touch('Cancel')
  const cancelled = await sample(2)
  assert.equal(cancelled.v, 0)
  assert.deepEqual(cancelled.actions, reverse.actions)

  // No stale press is delivered after the controls reappear.
  for (const keys of [
    ['t', 'Escape'],
    ['p', 'Space', 'p']
  ]) {
    await together()
    for (const key of keys) await p.keyboard.press(key)
    await touch('End')
    const after = await sample(2)
    assert.deepEqual(after.actions, reverse.actions)
    assert.equal(after.v, 0)
  }
  // Let the other tab really take focus. The default test browser
  // otherwise reports a focused game even when another page is on top.
  await cd.send('Emulation.setFocusEmulationEnabled', { enabled: false })
  await together()
  const other = await context.newPage()
  await other.bringToFront()
  assert.equal(await p.evaluate(() => document.hasFocus()), false)
  assert.equal((await sample()).v, 0)
  await p.bringToFront()
  await other.close()
  await touch('End')
  assert.deepEqual((await sample(2)).actions, reverse.actions)

  // Other quick actions and the gait button share the combination.
  await push()
  const pace = await centre('#fast')
  await touch('Start', run, pace)
  await touch('End', pace)
  assert.ok((await sample()).slow)
  const pounce = await centre('#quick [data-action="扑地"]')
  await touch('Start', run, pounce)
  await touch('End', pounce)
  await touch('End')
  const pounced = await sample(12)
  assert.equal(pounced.id, '扑地')
  assert.deepEqual(
    pounced.actions.map(e => e[2]),
    ['跳跃', '扑地']
  )

  // Keep the native click paths for single taps, mouse and keyboard.
  await tap(jumpButton)
  await p.locator(jumpButton).click()
  await p.locator(jumpButton).press('Space')
  assert.equal(await p.locator(jumpButton).evaluate(b => b === document.activeElement), true)
  assert.deepEqual(
    (await sample(1)).actions.map(e => e[2]),
    ['跳跃', '扑地', '跳跃', '跳跃', '跳跃']
  )
  await choose('自主活动')
  assert.equal(await p.locator('#stick').isVisible(), false)
  await choose('手动带路')
  const clear = await sample(2)
  assert.deepEqual([clear.u, clear.v, clear.pending], [0, 0, ''])
  assert.deepEqual(errors, [])
  assert.deepEqual(remote, [])
  console.log('双指跑跳、连续起落、录放、取消和交还通过', first.pose, again.pose)
} finally {
  await b.close()
}
