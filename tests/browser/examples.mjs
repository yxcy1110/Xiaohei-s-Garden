import { page as entry, report as resultPath, mkdir } from '#tools/lib/paths.mjs'
import { artPath } from '#tools/lib/artwork.mjs'
const folder = mkdir(resultPath('browser'))
import { open } from '#tools/qa/browser.mjs'
import { examples } from '#game/replay/examples.mjs'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const bake = process.argv.includes('--covers')
const report = {
  sha256: createHash('sha256')
    .update(fs.readFileSync(entry('game')))
    .digest('hex'),
  tests: []
}
const images = []
const { p, b, errors, remote, snap } = await open({ width: bake ? 896 : 1280, height: bake ? 524 : 800 })
try {
  const click = i => p.locator('#sheet [data-example="' + i + '"]').click()
  const prepare = await p.evaluate(() => {
    const w = meadow,
      d = w.kit.d,
      k = w.kit,
      s = k.s,
      t = w.tape
    k.reset(1)
    s.soft = 0.49
    d.mood.set('开心')
    t.record()
    d.request('坐下')
    w.flush(43, {})
    t.stop(false)
    window.personal = JSON.stringify(t.run)
    window.returnPoint = t.snapshot()
    window.stepTo = target => {
      let row = [],
        before = ''
      while (t.t < target) {
        const q = t.t
        w.step(1, {})
        if (t.t <= q) throw Error('播放停在 ' + t.t)
        if (k.st.id !== before) {
          row.push(k.st.id)
          before = k.st.id
        }
        if (t.t % 17 === 0) k.skin(w.cat.pos)
      }
      w.flush()
      const v = w.cat.pos
      let hash = 2166136261
      for (const a of new Uint32Array(v.buffer, v.byteOffset, v.length)) hash = Math.imul(hash ^ a, 16777619)
      return {
        id: k.st.id,
        t: t.t,
        signature: hash >>> 0,
        ids: row,
        x: d.x,
        z: d.z,
        h: k.s.body.h,
        held: k.s.body.carry,
        failed: !!k.s.failed,
        paused: t.paused
      }
    }
    return t.run.steps
  })
  assert.equal(prepare, 43)
  await p.keyboard.press('k')
  await p.waitForSelector('[data-example]')
  if (bake) await p.addStyleTag({ content: '#transport,#hud,#banner{display:none!important}' })
  else {
    assert.equal(await p.locator('[data-example] img').count(), examples.length)
    await p.evaluate(() =>
      Promise.all([...document.querySelectorAll('[data-example] img')].map(i => i.decode()))
    )
    await snap('内置示范 · 面板')
  }
  for (const [i, { name, take, picture }] of examples.entries()) {
    await click(i)
    const state = await p.evaluate(stepTo => window.stepTo(stepTo), picture)
    let next
    if (bake) {
      images.push(
        await p.evaluate(() => {
          const w = meadow,
            c = document.createElement('canvas')
          c.width = 310
          c.height = 181
          const ctx = c.getContext('2d')
          w.flush()
          ctx.drawImage(w.renderer.domElement, 0, 0, c.width, c.height)
          return c.toDataURL('image/webp', 0.89)
        })
      )
      await snap('示范封面-' + name + '.jpg', { quality: 92 })
    } else {
      await p.click('#recPause')
      await p.click('#recView')
      await p.click('#recNext')
      next = await p.evaluate(() => meadow.tape.t)
      assert.equal(next, picture + 5)
      await snap('内置示范-' + name + '.jpg', { quality: 92 })
      await p.click('#recPause')
      const end = await p.evaluate(t => window.stepTo(t), take.steps)
      assert.ok(end.paused && !end.failed)
      await p.click('#recPause')
      const second = await p.evaluate(t => window.stepTo(t), picture)
      assert.deepEqual(second, state)
      report.tests.push({ name, picture, state, next, end })
      console.log(name, state.id, state.signature, '→', end.id, end.t)
    }
    if (bake) await p.keyboard.press('k')
    else await p.click('#recEnd')
    const check = await p.evaluate(() => {
      const w = meadow,
        t = w.tape
      return {
        run: JSON.stringify(t.run) === window.personal,
        state: JSON.stringify(t.snapshot()) === JSON.stringify(window.returnPoint),
        id: w.kit.st.id
      }
    })
    assert.deepEqual(check, { run: true, state: true, id: '站立' })
  }
  if (bake) {
    for (const [i, data] of images.entries())
      fs.writeFileSync(artPath('replays', examples[i].name), Buffer.from(data.split(',')[1], 'base64'))
    console.log(images.map(q => q.length))
  } else {
    await click(2)
    const start = await p.evaluate(() => {
      window.stepTo(206)
      return meadow.info()
    })
    await p.keyboard.down('w')
    const end = await p.evaluate(() => {
      const w = meadow
      w.flush(1)
      return {
        ...w.info(),
        mode: w.tape.mode,
        run: JSON.stringify(w.tape.run) === window.personal,
        soft: w.kit.s.soft
      }
    })
    await p.keyboard.up('w')
    assert.equal(end.mode, '')
    assert(!Object.hasOwn(end, 'taken') && !!end.focus)
    assert.equal(end.mood, '开心')
    assert.equal(end.soft, 0.49)
    assert.ok(end.run && Math.hypot(start.x - end.x, start.z - end.z) < 0.04)
    report.takeover = { start, end }
  }
  assert.deepEqual([...remote, ...errors], [])
} finally {
  await b.close()
}

if (!bake) {
  report.touch = []
  for (const [width, height] of [
    [320, 680],
    [640, 360],
    [390, 844]
  ]) {
    const { p, b, snap, remote, errors } = await open({ width, height, mobile: true })
    try {
      await p.keyboard.press('k')
      const list = p.locator('[data-example]')
      assert.equal(await list.count(), 6)
      const invalid = await list.evaluateAll(els =>
        els
          .filter(el => {
            const r = el.getBoundingClientRect()
            return r.x < 0 || r.right > innerWidth || r.height < 43 || el.scrollWidth > el.clientWidth + 1
          })
          .map(el => el.innerText)
      )
      assert.deepEqual(invalid, [])
      await list.last().scrollIntoViewIfNeeded()
      await snap('示范触控-' + width)
      await list.last().tap()
      const active = await p.evaluate(() => {
        meadow.flush(185, {})
        return meadow.tape.example?.name
      })
      assert.equal(active, examples.at(-1).name)
      await p.locator('#recPause').tap()
      await p.locator('#recNext').tap()
      assert.equal(await p.evaluate(() => meadow.tape.t), 190)
      await p.locator('#recEnd').tap()
      assert.equal(await p.evaluate(() => meadow.tape.run), null)
      report.touch.push({ width, height, active, next: 190, invalid })
      assert.deepEqual([...remote, ...errors], [])
    } finally {
      await b.close()
    }
  }
  fs.writeFileSync(folder + '/示范回放.json', JSON.stringify(report, null, 1))
  console.log('切换、接管、保留用户记录', report.tests.length, report.touch.length)
}
