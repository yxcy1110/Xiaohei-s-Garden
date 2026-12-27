// The film area of 作品与工具, for a page that is already open. Every button
// has to open its own film, every chapter has to land on its own frames, and
// the garden films have to say where the sound is.
import assert from 'node:assert/strict'
import { films } from '#tools/media/reel.mjs'
import { files } from '#tools/lib/paths.mjs'
import { FPS } from '#core/time.mjs'

export async function checkFilms(p, { snap = async () => {}, all = true } = {}) {
  const report = []
  for (const film of films) {
    const button = p.locator(`.lead [data-film="${film.key}"]`)
    assert.equal(await button.count(), 1, film.title + ' 没有入口')
    assert.ok((await button.innerText()).includes(film.label))
    await button.click()
    await p.waitForFunction(() => document.querySelector('#movie video').readyState >= 2)
    const row = await p.evaluate(() => {
      const v = document.querySelector('#movie video')
      return {
        title: document.querySelector('#film-title').textContent,
        size: [v.videoWidth, v.videoHeight],
        seconds: v.duration,
        muted: v.muted,
        live: document.querySelector('#live').checkVisibility(),
        way: decodeURI(document.querySelector('#live a').getAttribute('href')),
        failed: document.querySelector('#videoError').checkVisibility(),
        names: [...document.querySelectorAll('#chapters button')].map(b => b.textContent)
      }
    })
    assert.equal(row.title, film.title)
    assert.deepEqual(row.size, [film.width, film.height])
    assert.ok(Math.abs(row.seconds - film.count / FPS) < 0.06, film.title + ' 时长 ' + row.seconds)
    assert.ok(row.muted && row.live && !row.failed)
    assert.equal(row.way, files.game)
    assert.deepEqual(
      row.names,
      film.chapters.map(c => c.id)
    )
    let start = 0
    for (const [i, c] of film.chapters.entries()) {
      if (all || i % 6 === 0 || i === film.chapters.length - 1) {
        await p
          .locator('#chapters button')
          .nth(i)
          .evaluate(b => {
            b.click()
            document.querySelector('#movie video').pause()
          })
        await p.waitForFunction(i => {
          const v = document.querySelector('#movie video')
          return (
            !v.seeking &&
            document.querySelectorAll('#chapters button')[i].getAttribute('aria-pressed') === 'true'
          )
        }, i)
        const at = await p.evaluate(() => document.querySelector('#movie video').currentTime * 24)
        assert.ok(at >= start && at < start + c.count, c.id + ' 跳到第 ' + at + ' 帧')
      }
      start += c.count
    }
    await snap('影片 ' + film.key)
    // The dialog also has to fit a narrow phone.
    const before = p.viewportSize()
    await p.setViewportSize({ width: 340, height: 650 })
    const over = await p.evaluate(() => {
      const d = document.querySelector('#movie').getBoundingClientRect()
      return [d.left, innerWidth - d.right, document.documentElement.scrollWidth - innerWidth]
    })
    assert.ok(over[0] >= 0 && over[1] >= 0 && over[2] === 0, film.title + ' 窄屏溢出 ' + over)
    await snap('影片 ' + film.key + ' 窄屏')
    await p.setViewportSize(before)
    await p.keyboard.press('Escape')
    await p.waitForFunction(() => !document.querySelector('#movie').open)
    report.push({ film: film.key, seconds: row.seconds, chapters: row.names.length })
  }
  return report
}
