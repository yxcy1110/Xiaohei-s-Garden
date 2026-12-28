import { motionFile } from '#tools/lib/motions.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { open } from '#tools/qa/browser.mjs'
import { output, inside, report, writeJson, files, shelf, asset } from '#tools/lib/paths.mjs'
import { sections } from '#game/movement/library.mjs'
import { validate } from '#animation/motion.mjs'
import { validateTakes } from '#character/interaction/takes.mjs'

const { p, b, remote, errors, snap } = await open({ app: 'shelf' })
const reports = []
// Everything the kitten does in the yard is in the table of the garden, once.
const moves = Object.fromEntries(sections)
const listed = [...moves.反应, ...moves.日常与游戏, ...moves.猫咪百态, '舔爪']
  .map(id => motionFile('game', id))
  .sort()
try {
  for (const name of ['garden', 'studio']) {
    const file = path.join(output, 'help', name + '.html')
    await p.goto(pathToFileURL(file).href)
    const links = await p.locator('a[href]:not([download])').evaluateAll(links => links.map(a => a.href))
    for (const href of links) {
      const url = new URL(href)
      assert.equal(url.protocol, 'file:')
      const target = fileURLToPath(url)
      assert.ok(inside(output, target) && fs.existsSync(target), target)
      if (url.hash && target === file) assert.equal(await p.locator(url.hash).count(), 1)
    }
    for (const target of [files.home, shelf])
      assert.ok(
        links.some(href => path.basename(fileURLToPath(href)) === target),
        name + '手册没有链接到 ' + target
      )
    const clips = p.locator('[data-save]'),
      n = await clips.count()
    const game = name === 'garden'
    if (game) {
      const names = await clips.evaluateAll(list => list.map(a => a.download))
      assert.deepEqual(names.sort(), listed)
    } else assert.ok(n >= 10)
    // Check the exact source bytes for every link. Exercise normal downloads of
    // a long action, a gesture and an editable three-key example separately.
    for (const a of await clips.all()) {
      const name = await a.getAttribute('download')
      const folder = game ? 'game' : name === 'c-crouch-pet.json' ? 'examples' : 'studio'
      const stored = fs.readFileSync(asset('motions', folder, name))
      const raw = Buffer.from((await a.getAttribute('href')).split(',')[1], 'base64')
      assert.ok(raw.equals(stored), name)
      const clip = validate(JSON.parse(raw.toString()))
      validateTakes(clip)
      if (
        ['c-full.json', 'c-crouch-pet.json', 'stand-squat-rise.json', 'drink.json', 'pick-up.json'].includes(
          name
        )
      ) {
        const [download] = await Promise.all([p.waitForEvent('download'), a.click()])
        assert.equal(download.suggestedFilename(), name)
        assert.ok(stored.equals(await fs.promises.readFile(await download.path())))
      }
    }
    await p.evaluate(() => scrollTo(0, 0))
    for (const width of [1360, 768, 390, 320]) {
      await p.setViewportSize({ width, height: 860 })
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      assert.equal(overflow, 0, name + ' ' + width)
      if (width === 1360 || width === 390) await snap(name + '手册-' + width + '.jpg', { quality: 89 })
    }
    const toggle = p.locator('[data-language-toggle]')
    const first = await clips.first().getAttribute('href')
    const label = await p.title()
    await toggle.click()
    assert.equal(await p.locator('html').getAttribute('lang'), 'en')
    assert.doesNotMatch(await p.locator('main').innerText(), /\p{Script=Han}/u)
    assert.equal(await clips.first().getAttribute('href'), first)
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
    assert.equal(
      await p.locator('header .visit').evaluate(a => new URL(a.href).searchParams.get('lang')),
      'en'
    )
    await toggle.click()
    assert.equal(await p.title(), label)
    reports.push({ name, downloads: n, links: links.length })
  }
  assert.deepEqual([...errors, ...remote], [])
  console.table(reports)
  writeJson(report('browser', 'manuals.json'), reports)
} finally {
  await b.close()
}
