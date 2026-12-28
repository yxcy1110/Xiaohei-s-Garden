// Use the standalone file, with the same labels, hit targets and input events
// the player sees. The simulation and recordings still use Chinese IDs.
import assert from 'node:assert/strict'
import { gestures } from '#animation/gestures.mjs'
import { page } from '#tools/lib/paths.mjs'
import { open } from '#tools/qa/browser.mjs'

async function review(mobile) {
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 }
  const { p, b, errors, remote } = await open({
    ...viewport,
    mobile,
    file: page('englishGame'),
    // An explicit view skips the arrival greeting above the toy basket.
    query: 'test=auto&sync=1' + (mobile ? '&mobile=1' : '')
  })
  const press = locator => (mobile ? locator.tap() : locator.click())
  const click = selector => press(p.locator(selector))
  const check = async label => {
    const untranslated = await p.evaluate(() => {
      // The language control deliberately names the destination in its language.
      meadow.flush(1)
      const copy = [
        document.body.innerText
          .split('\n')
          .filter(line => line.trim() !== '中文')
          .join('\n')
      ]
      for (const el of document.querySelectorAll(
        '[aria-label],[title],[aria-valuetext],[alt],[placeholder],optgroup,option'
      )) {
        if (!(el.closest('select') || el).getClientRects().length) continue
        if (el.tagName === 'OPTION') copy.push(el.label)
        for (const key of ['aria-label', 'aria-valuetext', 'title', 'alt', 'label', 'placeholder'])
          copy.push(el.getAttribute(key))
      }
      return copy
        .join('\n')
        .split('\n')
        .filter(text => /\p{Script=Han}/u.test(text))
    })
    assert.deepEqual(untranslated, [], label + ' · ' + viewport.width)
  }
  const changeLanguage = async (selector, lang) => {
    const button = p.locator(selector)
    // The compact manual toolbar renders EN in CSS but keeps the full language name.
    assert.equal(await button.locator('span').textContent(), lang === 'en' ? 'English' : '中文')
    await press(button)
    assert.equal(await p.locator('html').getAttribute('lang'), lang)
    assert.equal(await p.title(), lang === 'en' ? "Xiaohei's Garden" : '小黑 · 溪畔小院')
    assert.equal(await p.evaluate(() => localStorage.getItem('xiaohei.language')), lang)
  }
  const roundTrip = async (zh, en) => {
    const button = '#panel [data-language-toggle]'
    const snapshot = () =>
      p.evaluate(() => ({
        mode: meadow.control.mode,
        at: meadow.kit.st.time,
        pose: meadow.info().mood,
        angle: meadow.rig.angle,
        zoom: meadow.rig.zoom,
        yaw: meadow.rig.yaw,
        season: meadow.env.air.options.season,
        hour: meadow.env.air.options.time,
        selected: [...document.querySelectorAll('#sheet input:checked, #sheet select')].map(el => el.value)
      }))
    const before = await snapshot()
    const session = await p.evaluateHandle(() => [meadow, document.querySelector('#sheet').firstElementChild])
    await changeLanguage(button, 'zh-Hans')
    assert.equal(await p.locator('#panelTitle').innerText(), zh)
    assert.equal(await p.locator('[data-offer="衔回"] b').textContent(), '衔回')
    assert.deepEqual(await snapshot(), before)
    await changeLanguage(button, 'en')
    assert.equal(await p.locator('#panelTitle').innerText(), en)
    assert.ok(await session.evaluate(([w, node]) => w === meadow && node.isConnected))
    await session.dispose()
    assert.deepEqual(await snapshot(), before)
    await check(en + ' · switched back')
  }
  const panel = async (button, title) => {
    await click(button)
    assert.equal(await p.locator('#panelTitle').innerText(), title)
    await check(title)
  }
  try {
    await p.evaluate(() => document.fonts.ready)
    assert.equal(await p.locator('html').getAttribute('lang'), 'en')
    assert.equal(await p.title(), "Xiaohei's Garden")
    const greeting = p.locator('#guideText')
    const welcome = 'Pick a toy or watch Xiaohei explore.'
    assert.equal(await greeting.textContent(), welcome)
    await check('Free roam')
    const toolbar = '#languageButton'
    assert.equal(await p.locator('#tuneButton + button').getAttribute('id'), 'languageButton')
    await changeLanguage(toolbar, 'zh-Hans')
    assert.equal(await greeting.textContent(), '挑一样给它玩，或者看它自己逛')
    await changeLanguage(toolbar, 'en')
    assert.equal(await greeting.textContent(), welcome)
    assert.ok(await p.locator('#panel').isHidden())
    await check('Toolbar language')
    if (mobile) {
      // Decorative shadows can extend past the tray. Check the actual controls.
      const cards = await p.locator('#basket .toy').evaluateAll(items =>
        items.map(item => {
          const { left, right, top, bottom } = item.getBoundingClientRect()
          return { left, right, top, bottom, name: item.innerText }
        })
      )
      assert.ok(cards.some(c => c.name === 'Fetch'))
      for (const [i, r] of cards.entries()) {
        assert.ok(
          r.left >= 0 && r.right <= viewport.width && r.top >= 0 && r.bottom <= viewport.height,
          r.name
        )
        assert.ok(r.right - r.left >= 36 && r.bottom - r.top >= 36, r.name)
        if (i) assert.ok(cards[i - 1].right <= r.left + 1, r.name)
      }
    } else {
      // Face the open part of the lawn for an unobstructed throw.
      await p.evaluate(() => {
        Object.assign(meadow.rig, { yaw: 0.76, angle: 0.32, zoom: 14 })
        meadow.flush()
        document.addEventListener(
          'offersent',
          e => {
            window.thrown = e.detail.payload
          },
          { once: true }
        )
      })
      const fetch = p.getByRole('button', { name: 'Fetch', exact: true })
      assert.equal(await fetch.getAttribute('data-offer'), '衔回')
      await press(fetch)
      await p.mouse.move(322, 411)
      await check('Fetch')
      await p.mouse.click(322, 411)
      assert.deepEqual(await p.evaluate(() => [window.thrown?.kind, window.thrown?.source]), [
        '衔回',
        'player'
      ])
      await p.keyboard.press('Escape')
    }
    await panel('#weatherButton', 'Sky & style')
    await press(p.getByRole('button', { name: 'Dusk', exact: true }))
    assert.equal(await p.evaluate(() => meadow.env.air.options.time), '黄昏')
    await check('Dusk')
    await roundTrip('天色与画风', 'Sky & style')
    await click('#close')
    await panel('#tuneButton', 'Settings')
    const lead = p.getByRole('radio', { name: /Take control/ })
    assert.equal(await lead.getAttribute('value'), '手动带路')
    await press(lead)
    await check('Take control')
    await roundTrip('设置', 'Settings')
    const links = await p
      .locator('#sheet .pages a')
      .evaluateAll(items => items.map(el => new URL(el.href).searchParams.get('lang')))
    assert.deepEqual(links, Array(5).fill('en'))
    assert.equal(await p.evaluate(() => meadow.control.mode), '手动带路')
    await click('#close')
    await panel('#feel', 'Faces')
    for (const [name, id] of [
      ['Starry', '星星眼'],
      ['Happy', '开心']
    ]) {
      const face = p.getByRole('button', { name, exact: true })
      assert.equal(await face.getAttribute('data-face'), id)
      await press(face)
      await check(name)
      assert.equal(await p.evaluate(() => meadow.info().mood), id)
    }
    await click('#close')
    await check('Action bar')
    await click('#more')
    await check('Cat antics')
    const tiles = p.locator('#panel [data-action]')
    const names = await tiles.evaluateAll(async (buttons, ids) => {
      const cats = buttons.filter(b => ids.includes(b.dataset.action))
      await Promise.all(cats.map(b => b.querySelector('img').decode()))
      return cats.map(b => b.dataset.action)
    }, gestures)
    assert.deepEqual(names, gestures)
    const swat = p.locator('#panel [data-action="连环拍"]')
    assert.equal(await swat.innerText(), 'Rapid swats')
    await changeLanguage('#panel [data-language-toggle]', 'zh-Hans')
    assert.equal(await swat.innerText(), '连环拍')
    await changeLanguage('#panel [data-language-toggle]', 'en')
    assert.equal(await swat.innerText(), 'Rapid swats')
    await click('#close')
    await click('#photoButton')
    await changeLanguage('#photo [data-language-toggle]', 'zh-Hans')
    assert.ok(await p.locator('#photo').isVisible())
    await changeLanguage('#photo [data-language-toggle]', 'en')
    await check('Photo')
    await click('#exitPhoto')
    await click('#feel')
    await roundTrip('表情', 'Faces')
    if (!mobile) {
      // Every panel should work without going back to Settings, including
      // the motion selector, whose Chinese option values must never change.
      for (const name of ['help', 'map', 'life', 'actions', 'files', 'tape']) {
        await p.evaluate(name => meadow.ui.open(name, true), name)
        const en = await p.locator('#panelTitle').innerText()
        if (name === 'files') await p.selectOption('#slot', '慢走')
        if (name === 'files' || name === 'tape') {
          const take = name === 'files'
          const note = take ? '#takeStatus' : '#tapeNote'
          await p.setInputFiles(take ? '#takeFile' : '#replayFile', {
            name: 'invalid.json',
            mimeType: 'application/json',
            buffer: Buffer.from('{}')
          })
          await p.waitForFunction(id => document.querySelector(id).textContent, note)
          await check(name + ' import error')
        }
        await changeLanguage('#panel [data-language-toggle]', 'zh-Hans')
        assert.match(await p.locator('#panelTitle').innerText(), /\p{Script=Han}/u)
        await changeLanguage('#panel [data-language-toggle]', 'en')
        assert.equal(await p.locator('#panelTitle').innerText(), en)
        if (name === 'files') assert.equal(await p.locator('#slot').inputValue(), '慢走')
        await check(en)
      }
      await click('[data-example="0"]')
      await check('Playing demo')
      await click('#recPause')
      await click('#recNext')
      await check('Review frame')
      await changeLanguage(toolbar, 'zh-Hans')
      assert.equal(await p.locator('#recPosition').getAttribute('aria-label'), '回放位置')
      await changeLanguage(toolbar, 'en')
      await check('Review frame after switch')
      await click('#recEnd')
    }
    assert.deepEqual([...errors, ...remote], [])
    console.log('English garden OK', viewport.width, viewport.height)
  } finally {
    await b.close()
  }
}

await review(false)
await review(true)
