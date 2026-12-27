// Run after building the offline game. The opening ride needs the real clock.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { page } from '#tools/lib/paths.mjs'
import { launch, monitor } from '#tools/qa/browser.mjs'
import { showHints } from '#tests/support/hints.mjs'

const b = await launch()
try {
  const p = await b.newPage({ viewport: { width: 320, height: 640 }, hasTouch: true, offline: true })
  const { errors, remote } = monitor(p)
  const url = pathToFileURL(page('game')).href
  const ready = () => p.waitForSelector('#stage[data-ready=true]')
  const close = () => p.waitForFunction(() => !meadow.finder.ride && meadow.rig.zoom < 20)
  const wide = () => p.waitForFunction(() => !meadow.finder.ride && meadow.rig.wide > 0.3)
  // From above nothing hangs over the kitten and nothing takes a press meant
  // for the garden. Only the fixed controls at the edges may lie on top.
  async function bare(where, told = false) {
    const seen = await p.evaluate(() => {
      const { cat, camera, renderer, rig } = meadow
      const head = cat.display.headWorld.clone().project(camera)
      const x = (head.x * 0.5 + 0.5) * innerWidth,
        y = (0.5 - head.y * 0.5) * innerHeight
      return {
        x,
        y,
        above: rig.wide > 0.3,
        covered: [0, 12, 24, 36]
          .map(up => document.elementFromPoint(x, y - up))
          .filter(el => el !== renderer.domElement && !el?.closest('#nametag, .tools, #basket'))
          .map(el => el?.id || el?.tagName || '画面外'),
        controls: [...document.querySelectorAll('#hud > *')]
          .filter(el => el.checkVisibility())
          .map(el => el.id || el.className),
        marked: document.body.innerText.includes('小猫在这儿')
      }
    })
    const { above, covered, controls, marked } = seen
    assert.deepEqual(
      { above, covered, controls, marked },
      {
        above: true,
        covered: [],
        controls: [...(told ? ['nametag'] : []), 'tools', 'basket'],
        marked: false
      },
      where + ' ' + JSON.stringify(seen)
    )
    return seen
  }

  // A drag that begins on the kitten itself stops the opening where it is.
  await p.goto(url)
  await ready()
  const { x, y } = await bare('开场')
  const [riding, yaw] = await p.evaluate(() => [!!meadow.finder.ride, meadow.rig.yaw])
  assert.ok(riding, '开场镜头没有开始')
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(x + 40, y, { steps: 5 })
  await p.mouse.up()
  const camera = () => p.evaluate(() => [!!meadow.finder.ride, meadow.rig.yaw, meadow.rig.zoom])
  const held = await camera()
  assert.equal(held[0], false, '拖动没有停下开场镜头')
  assert.ok(Math.abs(held[1] - yaw) > 0.1, '从小猫身上拖动应转动镜头')
  await p.waitForTimeout(400)
  assert.deepEqual(await camera(), held, '停下后镜头又自己动了')
  await p.locator('#trayButton').tap()
  await close()

  // Escape skips the ride. The key and the button lead there and back.
  await p.reload()
  await ready()
  await bare('再次开场')
  await p.keyboard.press('Escape')
  await close()
  await p.keyboard.press('o')
  await wide()
  const at = await bare('全景')
  // A tap where the kitten is asks for nothing. The view stays above.
  await p.touchscreen.tap(at.x, at.y)
  await p.waitForTimeout(220)
  assert.ok(await p.evaluate(() => !meadow.finder.ride && meadow.rig.zoom > 140), '点小猫的位置不该返回近景')
  await p.keyboard.press('o')
  await close()
  await p.locator('#trayButton').tap()
  await wide()
  await p.locator('#trayButton').tap()
  await close()

  // A paused page draws just once on resize. Check that very next paint,
  // without a manual flush or a wait for a CSS transition to finish.
  await p.goto(url + '?test=auto&view=bonsai')
  await ready()
  for (const [width, height] of [
    [760, 360],
    [320, 640],
    [390, 844],
    [320, 480]
  ]) {
    await p.evaluate(() => {
      window.nextPaint = new Promise(resolve =>
        addEventListener('resize', () => requestAnimationFrame(resolve), { once: true })
      )
    })
    await p.setViewportSize({ width, height })
    await p.evaluate(() => window.nextPaint)
    await bare(width + '×' + height)
  }
  // The switch for the hints still works from above. The name tag tells what
  // the kitten does, at any length, and nothing else does.
  for (const told of [false, true]) {
    if (told) await showHints(p)
    for (const text of ['喝水', '找个干燥的屋檐歇脚', '等一会儿，小猫会自己挑想做的事']) {
      await p.evaluate(value => {
        const q = meadow.env.life.q
        q.task = null
        q.message = value
        q.until = q.seconds + 10
        meadow.flush()
      }, text)
      await bare(text, told)
      assert.equal(await p.locator('#doing').textContent(), told ? text : '')
    }
  }
  assert.equal(await p.evaluate(() => meadow.frames), 0)
  assert.deepEqual([...errors, ...remote], [])
} finally {
  await b.close()
}
