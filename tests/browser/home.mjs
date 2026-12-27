import { screenshot } from '#tools/qa/evidence.mjs'
import {
  page as entryFile,
  output,
  report as resultPath,
  mkdir,
  resolve,
  files,
  shelf
} from '#tools/lib/paths.mjs'
const folder = mkdir(resultPath('browser'))
// Verify both launchers, the page with the works and tools, everything the
// settings of the garden lead to, and the actual local H.264 resources, all
// of it offline and in the folder that is handed out.
import { launch, capture } from '#tools/qa/browser.mjs'
import { filmLibrary, gamePages } from '#tools/build/home.mjs'
import { films } from '#tools/media/reel.mjs'
import { checkFilms } from '#tests/support/film-page.mjs'
import { checkChapterResize } from '#tests/support/chapter-resize.mjs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
const partial = process.argv.includes('--draft'),
  once = process.argv.includes('--quick')
const root = output,
  link = name => pathToFileURL(entryFile(name)).href,
  entry = link('shelf')
const report = { links: [], videos: [], layouts: [], errors: [], remote: [], checked: [] }
const b = await launch()
try {
  report.browser = b.version()
  const p = await b.newPage({
    offline: true,
    viewport: { width: 1440, height: 920 },
    reducedMotion: 'reduce'
  })
  p.on('request', r => {
    if (/^https?:/.test(r.url())) report.remote.push(r.url())
  })
  p.on('pageerror', e => {
    report.errors.push(e.message)
    console.error(e)
  })
  p.on('console', e => {
    if (e.type() === 'error') {
      report.errors.push(e.text())
      console.log(e.text().slice(0, 210))
    }
  })
  p.setDefaultTimeout(15000)
  // A double click ends in the garden, with the kitten on its own. The root of
  // the repository only has a launcher for dist/.
  const doors = [entryFile('home')]
  if (root === resolve('dist')) {
    const launcher = resolve(files.home)
    assert.ok(fs.existsSync(launcher), '根目录双击入口缺失')
    doors.unshift(launcher)
    report.launcher = path.relative(root, launcher)
  }
  for (const door of doors) {
    const url = pathToFileURL(door).href
    await p.goto(url, { waitUntil: 'commit' })
    await p.waitForURL(link('game'), { waitUntil: 'commit' })
    await p.waitForSelector('#stage[data-ready=true]')
    const { control, auto } = await p.evaluate(() => ({
      control: meadow.control.mode,
      auto: meadow.env.life.q.auto
    }))
    assert.deepEqual([control, auto], ['自主活动', true], path.relative(root, door))
    // Bookmarks from the time when this was a page of its own.
    await p.goto(url + '#clips', { waitUntil: 'commit' })
    await p.waitForURL(entry + '#clips')
    await p.waitForSelector('.hero')
  }
  await p.goto(entry)
  await p.waitForSelector('.hero')
  const snap = async (name, opts = {}) =>
    capture('入口 · ' + name) &&
    screenshot(p, { path: folder + '/入口 · ' + name + '.jpg', type: 'jpeg', quality: 92, ...opts })
  for (const [width, height] of [
    [1440, 920],
    [1920, 1080],
    [1060, 700],
    [810, 620],
    [700, 850],
    [666, 500],
    [640, 370],
    [390, 844],
    [320, 680]
  ]) {
    await p.setViewportSize({ width, height })
    const row = await p.evaluate(async () => {
      await Promise.all([...document.images].map(im => im.decode()))
      const errors = []
      for (const e of document.querySelectorAll('a,button,img,section,h1,h2,.tools,figure')) {
        if (!e.offsetWidth) continue
        const r = e.getBoundingClientRect()
        if (r.left < -0.5 || r.right > innerWidth + 0.5)
          errors.push((e.id || e.className) + ' ' + Math.round(r.right))
      }
      return {
        width: innerWidth,
        height: innerHeight,
        body: document.body.scrollHeight,
        images: [...document.images].map(i => i.naturalWidth),
        dx: document.documentElement.scrollWidth - innerWidth,
        errors
      }
    })
    report.layouts.push(row)
    if ([1440, 390, 320, 700].includes(width)) await snap(width, { fullPage: true })
    console.log(row.width, row.dx, row.errors)
    assert.ok(row.dx === 0 && row.images.every(Boolean) && row.errors.length === 0)
  }
  const paths = await p.locator('a[href]').evaluateAll(a => a.map(el => el.href).filter(Boolean))
  for (const u of new Set(paths)) {
    assert.equal(new URL(u).protocol, 'file:')
    const f = fileURLToPath(u)
    if (!partial || !f.endsWith('.md')) assert.ok(fs.existsSync(f), f)
    report.links.push(path.relative(root, f) + new URL(u).hash)
  }
  await p.setViewportSize({ width: 390, height: 844 })
  await p.click('#how')
  await snap('说明')
  await p.keyboard.press('Escape')
  await p.setViewportSize({ width: 1440, height: 871 })
  for (const t of [940, 954, 956]) {
    await p.locator('[data-frame="' + t + '"]').click()
    await p.evaluate(async () =>
      Promise.all([document.getElementById('now').decode(), document.getElementById('old').decode()])
    )
    const d = await p.locator('.readout').innerText()
    assert.ok(d.includes(String(t)))
    assert.ok((await p.locator('#same-c').getAttribute('href')).endsWith('#compare-C-' + t))
    await p.locator('#split').focus()
    await p.keyboard.press('Home')
    assert.equal(await p.locator('#split').inputValue(), '0')
    await p.keyboard.press('End')
    assert.equal(await p.locator('#split').inputValue(), '100')
    assert.equal(await p.locator('.wipe').evaluate(e => e.style.getPropertyValue('--at')), '100%')
  }
  await p.mouse.move(34, 33)
  const r = await p.locator('#split').boundingBox()
  await p.mouse.click(r.x + r.width * 0.32, r.y + r.height * 0.6)
  assert.ok(Math.abs(Number(await p.locator('#split').inputValue()) - 32) < 3)
  await snap('滑动对照')
  // The page has a button for each film that lies next to it, and no other. A
  // film recorded after the last build would otherwise go unseen here.
  const library = filmLibrary(),
    ready = Object.keys(library).filter(id => fs.existsSync(path.join(root, library[id].path))),
    offered = await p.locator('[data-film]').evaluateAll(list => list.map(b => b.dataset.film)),
    garden = films.map(f => f.key).filter(id => ready.includes(id))
  assert.deepEqual(offered.sort(), ready.sort(), '影片与作品页不一致，请重新构建')
  if (!garden.length) {
    // Built from source. The place of the films is taken by the instructions.
    await p.click('.lead [data-guide]')
    assert.ok(await p.locator('#guide').isVisible())
    await p.keyboard.press('Escape')
    assert.ok(!(await p.locator('#guide').isVisible()))
  }
  if (!once) {
    if (offered.length) {
      const longest = offered.reduce((a, b) => (library[a].parts.length >= library[b].parts.length ? a : b))
      await checkChapterResize(b, entry, longest)
    }
    if (garden.length) report.videos.push(...(await checkFilms(p, { snap })))
    for (const id of offered.filter(id => !garden.includes(id))) {
      await p.click('[data-film="' + id + '"]')
      await p.waitForFunction(() => {
        const v = document.querySelector('video')
        return v.readyState >= 2 && v.currentTime > 0
      })
      await p.evaluate(() => document.querySelector('video').pause())
      const parts = p.locator('#chapters button')
      const q = await p.evaluate(() => {
        const v = document.querySelector('video')
        return {
          title: document.querySelector('#film-title').textContent,
          width: v.videoWidth,
          height: v.videoHeight,
          seconds: v.duration,
          n: document.querySelectorAll('#chapters button').length
        }
      })
      assert.deepEqual([q.title, q.n], [library[id].title, library[id].parts.length])
      for (let i = 0; i < q.n; i++) {
        await parts.nth(i).evaluate(e => {
          e.click()
          document.querySelector('video').pause()
        })
        await p.waitForFunction(i => {
          const v = document.querySelector('video')
          return (
            !v.seeking &&
            v.readyState >= 2 &&
            document.querySelectorAll('#chapters button')[i].classList.contains('active')
          )
        }, i)
      }
      if (id === '丙') await snap(id + '视频')
      if (id === '落座') {
        await p.setViewportSize({ width: 340, height: 650 })
        await snap('手机播放')
        await p.setViewportSize({ width: 1440, height: 900 })
      }
      await p.click('#movie .close')
      report.videos.push(q)
    }
    console.log(report.videos)
    // The settings open the other pages in tabs of their own.
    await p.goto(link('game'))
    await p.waitForSelector('#stage[data-ready=true]')
    await p.keyboard.press('t')
    const shown = p.locator('#sheet .pages a')
    assert.equal(await shown.count(), gamePages.length)
    report.pages = []
    for (const [i, [title, file]] of gamePages.entries()) {
      const [tab] = await Promise.all([p.context().waitForEvent('page'), shown.nth(i).click()])
      tab.on('pageerror', e => report.errors.push(title + ' ' + e.message))
      const live = [files.studio, files.stand].includes(file)
      const mark = live ? '#stage[data-ready=true]' : file === shelf ? '.hero' : 'article h1'
      await tab.waitForSelector(mark, { state: 'attached' })
      assert.equal(fileURLToPath(tab.url()), path.join(root, file), title)
      report.pages.push([title, await tab.title()])
      await tab.close()
    }
    await p.keyboard.press('Escape')
    console.log(report.pages)
  }
  if (!partial && !once) {
    for (const hash of [
      '#a',
      '#b',
      '#c',
      '#sit',
      '#air',
      'game',
      '#compare-A',
      '#compare-B',
      '#compare-C',
      '#compare-C-940',
      '#compare-W-31'
    ]) {
      await p.goto(entry)
      await p.click(hash === 'game' ? '.hero a.primary' : 'a[href$="' + hash + '"]')
      await p.waitForSelector('#stage[data-ready=true]', { state: 'attached' })
      if (hash.startsWith('#compare')) {
        // Cold builds intentionally have no cached trajectory. Require real progress
        // and the exact physics tick instead of assuming a warm machine.
        await p.waitForFunction(
          () => {
            if (document.querySelector('#pair').dataset.ready === 'true') return true
            const now = performance.now(),
              tick = document.querySelector('#cpProgress').value
            if (!window.probe || window.probe.tick !== tick) window.probe = { tick, now }
            if (now - window.probe.now > 30000) throw Error('物理复算停止 ' + tick + '%')
            return false
          },
          null,
          { polling: 350, timeout: 210000 }
        )
        await p.waitForSelector('#stage[data-ready=true]')
        const e = await p.evaluate(() => [
          kitten.frame,
          kitten.dynamics.step,
          document.getElementById('stage').dataset.at,
          document.getElementById('pair').dataset.reference,
          document.getElementById('cpPhoto').dataset.at,
          document.getElementById('cpSave').disabled,
          document.querySelector('#pair [data-shade="blend"]').disabled
        ])
        const [_, k, f] = hash.split('-'),
          n = +f || { A: 213, B: 427, C: 956, W: 31 }[k]
        const at = k + '-' + n
        assert.deepEqual(
          e,
          process.env.KITTEN_REFERENCES
            ? [n, n * 5, at, 'frames', at, false, false]
            : [n, n * 5, at, 'none', undefined, true, true]
        )
      }
      const name = await p.evaluate(() => window.kitten?.clip.name || window.meadow?.kit.st.id)
      assert.ok(name)
      report.checked.push([hash, name])
      console.log(hash, name)
    }
  }
  await p.goto(entry)
  await p.click('[data-frame="954"]')
  await p.click('header [data-language-toggle]')
  assert.equal(await p.locator('html').getAttribute('lang'), 'en')
  assert.match(await p.locator('.readout').innerText(), /^Frame 954/)
  assert.equal(await p.locator('#same-c').getAttribute('href'), files.studio + '?lang=en#compare-C-954')
  await p.click('#how')
  assert.equal(await p.locator('#guide-title').innerText(), 'How to play')
  await p.click('#guide [data-language-toggle]')
  assert.ok(await p.locator('#guide').isVisible())
  assert.equal(await p.locator('#guide-title').innerText(), '怎么玩转小院')
  assert.equal(await p.locator('[data-frame="954"]').getAttribute('aria-pressed'), 'true')
  assert.deepEqual([...report.errors, ...report.remote], [])
  if (!partial && !once) fs.writeFileSync(folder + '/入口检查.json', JSON.stringify(report, null, 2))
} finally {
  await b.close()
}
