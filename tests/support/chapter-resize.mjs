// Follow the current chapter across the wrap breakpoint on the offline
// shelf. A paused film cannot rely on another timeupdate to scroll it.
import assert from 'node:assert/strict'
import { monitor } from '#tools/qa/browser.mjs'

export async function checkChapterResize(b, entry, id) {
  for (const touch of [false, true]) {
    const p = await b.newPage({
      offline: true,
      viewport: { width: 1440, height: 920 },
      hasTouch: touch,
      isMobile: touch
    })
    const { errors, remote } = monitor(p)
    const hit = el => (touch ? el.tap() : el.click())
    try {
      await p.goto(entry)
      const open = p.locator('[data-film="' + id + '"]').first()
      const video = p.locator('#movie video')
      const target = p.locator('#chapters button').last()
      await hit(open)
      await p.waitForFunction(() => document.querySelector('video').readyState >= 2)
      await hit(target)
      await p.waitForFunction(() => !document.querySelector('video').seeking)
      const resize = async (width, height) => {
        await p.setViewportSize({ width, height })
        const visible = await target.evaluate(async el => {
          await new Promise(requestAnimationFrame)
          await new Promise(requestAnimationFrame)
          const r = el.getBoundingClientRect(),
            box = el.parentElement.getBoundingClientRect()
          return (
            el.matches('.active[aria-pressed="true"]') &&
            r.width > 0 &&
            r.left >= box.left - 1 &&
            r.right <= box.right + 1
          )
        })
        assert.ok(visible, id + ' 当前章节不可见 ' + width + '×' + height)
      }
      await resize(340, 650)
      const at = await video.evaluate(v => {
        v.pause()
        return v.currentTime
      })
      for (const [w, h] of [
        [1440, 920],
        [1440, 640],
        [844, 390],
        [390, 844],
        [1440, 920]
      ]) {
        await resize(w, h)
        assert.deepEqual(await video.evaluate(v => [v.paused, v.currentTime]), [true, at])
      }
      await hit(p.locator('#movie .close'))
      await p.waitForFunction(() => !document.querySelector('video').hasAttribute('src'))
      await hit(open)
      assert.equal(await p.locator('#chapters button').first().getAttribute('aria-pressed'), 'true')
      await p.keyboard.press('Escape')
      await p.waitForFunction(() => !document.querySelector('#movie').open)
      assert.deepEqual([...errors, ...remote], [])
      console.log('章节转屏', id, touch ? '触屏' : '鼠标')
    } finally {
      await p.close()
    }
  }
}
