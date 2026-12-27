// First contact can wake audio between pointerdown and click. Hit the
// children as well as the padding on a fresh page for each first gesture.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { page } from '#tools/lib/paths.mjs'
import { launch, monitor } from '#tools/qa/browser.mjs'

const b = await launch()
try {
  const rows = []
  for (const part of ['b', 'svg', 'button']) {
    const p = await b.newPage({ offline: true, viewport: { width: 1008, height: 664 } })
    try {
      const { errors, remote } = monitor(p)
      await p.goto(pathToFileURL(page('game')).href)
      await p.waitForSelector('#stage[data-ready=true]')
      const button = p.locator('#soundButton')
      assert.equal(await button.getAttribute('aria-checked'), 'true')
      assert.equal(await p.evaluate(() => meadow.sound.info().context), 'none')
      await p.evaluate(() => {
        window.firstHit = ''
        window.addEventListener(
          'pointerdown',
          e => {
            window.firstHit = e.target.closest('b,svg,button')?.localName
          },
          { capture: true, once: true }
        )
      })
      if (part === 'button') await button.click({ position: { x: 6, y: 28 } })
      else await button.locator(part).click()
      const row = await p.evaluate(() => [
        window.firstHit,
        meadow.sound.prefs.on,
        meadow.sound.info().live,
        document.getElementById('soundButton').getAttribute('aria-checked')
      ])
      await button.click()
      row.push(await p.evaluate(() => meadow.sound.prefs.on), await button.getAttribute('aria-checked'))
      console.log(part, row)
      rows.push(row)
      assert.deepEqual([...errors, ...remote], [])
    } finally {
      await p.close()
    }
  }
  assert.deepEqual(
    rows,
    ['b', 'svg', 'button'].map(part => [part, false, false, 'false', true, 'true'])
  )
} finally {
  await b.close()
}
