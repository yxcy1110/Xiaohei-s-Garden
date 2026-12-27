import { report as resultPath, mkdir } from '#tools/lib/paths.mjs'
const folder = mkdir(resultPath('browser'))
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { open, openStudio } from '#tools/qa/browser.mjs'
import { lib } from '#tests/support/traverse.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { sample } from '#animation/motion.mjs'
import { checkMotion } from '#game/movement/library.mjs'
import { audition } from '#game/controls/motion-files.mjs'
function trials() {
  const d = new Driver(lib),
    rows = []
  for (let id of Object.keys(lib)) {
    const native = structuredClone(lib[id])
    checkMotion(lib, id, native)
    d.reset(0)
    assert.ok(audition(d, id, target => d.reset(target)))
    const seq = []
    let n = 0,
      frames = 0,
      hang = false
    while ((d.demo || n < 18) && n < 1600) {
      const st = d.step()
      if (st.id === id) frames++
      if (seq.at(-1) !== st.id) seq.push(st.id)
      n++
    }
    if (!frames || d.demo) {
      hang = true
      console.log('预演失败', id, frames, seq)
    }
    rows.push({ id, n, frames, seq, hang })
  }
  return rows
}
const report = { trials: trials() }
assert.ok(!report.trials.some(q => q.hang))
const { p, b, snap, remote, errors } = await open()
const { page: e, browser, remote: r2, errors: e2 } = await openStudio()
const download = async page => {
  const data = await page.waitForEvent('download')
  return JSON.parse(fs.readFileSync(await data.path(), 'utf8'))
}
const send = (input, clip) =>
  input.setInputFiles({
    name: '动作.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(clip))
  })
const openFiles = async () => {
  await p.locator('#more').click()
  await p.locator('button[data-panel=files]').click()
}
const state = () =>
  p.evaluate(() => {
    let w = meadow
    w.flush(72)
    const q = w.kit.st
    return {
      clip: q.id,
      frame: q.t,
      stars: q.p['accents.stars'],
      mouth: q.p['mouth.open'],
      flip: w.kit.s.volume().flipped
    }
  })
try {
  await openFiles()
  const wait = download(p)
  await p.locator('#saveMove').click()
  const form = await wait
  assert.equal(form.fieldSlot, '跳跃')
  await send(e.locator('#file'), form)
  await e.waitForFunction(n => kitten.clip.name === n, form.name)
  report.edit = await e.evaluate(() => {
    const k = window.kitten,
      before = k.sample(14)['accents.stars']
    k.seek(9)
    k.set({ 'accents.stars': 0 })
    k.seek(14)
    k.set({ 'accents.stars': 100, 'mouth.open': 35 })
    k.seek(20)
    k.set({ 'accents.stars': 0 })
    k.seek(14)
    return { before, after: k.sample(14)['accents.stars'] }
  })
  assert.equal(report.edit.after, 100)
  const out = download(e)
  await e.locator('#save').click()
  const changed = await out
  assert.equal(changed.fieldSlot, '跳跃')
  fs.writeFileSync(folder + '/交换测试 · 星眼跳跃.json', JSON.stringify(changed, null, 2))
  const input = p.locator('#takeFile')
  for (const bad of [
    { ...form, fieldSlot: '慢走' },
    { ...form, bind: '旧母模' },
    { ...form, end: form.end + 1 },
    { ...form, curves: { ...form.curves, unknown: [[0, 9]] } }
  ]) {
    await send(input, bad)
    await p.waitForSelector('#takeStatus.wrong')
    assert.equal(await p.locator('#restoreMove').isDisabled(), true)
  }
  await send(input, changed)
  await p.waitForSelector('#restoreMove:enabled')
  assert.deepEqual(await p.evaluate(() => meadow.kit.d.lib.跳跃), changed)
  await snap('活动场 · 已载入修改')
  await p.locator('#audition').click()
  report.edited = await state()
  assert.equal(report.edited.clip, '跳跃')
  assert.equal(report.edited.stars, sample(changed, report.edited.frame)['accents.stars'])
  assert.ok(report.edited.stars > 94 && report.edited.flip === 0)
  await snap('动作互通 · 修改后')
  await p.evaluate(() => {
    meadow.ui.go(0)
    meadow.ui.say('')
    meadow.flush()
  })
  await openFiles()
  await p.locator('#restoreMove').click()
  await p.locator('#audition').click()
  report.original = await state()
  assert.equal(report.original.stars, 0)
  assert.equal(report.original.frame, report.edited.frame)
  await snap('动作互通 · 原版')

  // Run an edited pose inside a real interaction. A successful solo audition
  // does not prove the activity driver uses the player's replacement.
  await p.evaluate(() => meadow.ui.go(0))
  await openFiles()
  await p.selectOption('#slot', '喝水')
  const original = download(p)
  await p.click('#saveMove')
  const sip = await original
  assert.equal(sip.fieldSlot, '喝水')
  await send(e.locator('#file'), sip)
  await e.waitForFunction(n => kitten.clip.name === n, sip.name)
  await e.evaluate(() => {
    for (const [frame, fold] of [
      [22, 3],
      [31, 17],
      [38, 3]
    ]) {
      kitten.seek(frame)
      kitten.set({ 'earL.fold': fold, 'earR.fold': fold })
    }
    kitten.seek(31)
    kitten.set({ 'mouth.tongue': 33 })
    kitten.seek(33)
    kitten.set({ 'mouth.tongue': 100 })
  })
  const saveSip = download(e)
  await e.click('#save')
  const edited = await saveSip
  assert.deepEqual(edited.contacts, sip.contacts)
  assert.equal(edited.fieldSlot, '喝水')
  await send(p.locator('#takeFile'), edited)
  await p.waitForSelector('#restoreMove:enabled')
  await p.keyboard.press('Escape')
  const playSip = async () => {
    await p.click('#lifeButton')
    await p.click('[data-life=喝水]')
    return p.evaluate(() => {
      const w = window.meadow,
        k = w.kit
      let secondAt, fold, first
      for (let i = 0; i < 1800; i++) {
        w.step(1, {})
        if (k.st.id !== '喝水') continue
        if (w.env.life.q.task?.marker === 2 && secondAt == null) secondAt = k.st.t
        if (k.st.t >= 31 && fold == null) {
          first = w.env.life.q.task.marker
          fold = k.st.p['earL.fold']
        }
        if (k.st.t >= 33.5) {
          w.flush()
          return {
            secondAt,
            first,
            fold,
            ripples: w.env.life.q.task.marker,
            flips: k.s.volume().flipped
          }
        }
      }
      throw Error('未到达饮水站')
    })
  }
  const loaded = await playSip()
  assert.equal(loaded.flips, 0)
  assert.ok(loaded.first === 1 && loaded.ripples === 2 && loaded.fold > 16.5)
  assert.ok(Math.abs(loaded.secondAt - 33) < 1e-8, JSON.stringify(loaded))
  await p.evaluate(() => meadow.ui.go(0))
  await openFiles()
  await p.click('#restoreMove')
  await p.keyboard.press('Escape')
  const restored = await playSip()
  assert.ok(Math.abs(restored.fold - 3) < 0.01 && restored.ripples >= 2)
  assert.equal(restored.first, 2)
  assert.ok(Math.abs(restored.secondAt - 31) < 1e-8, JSON.stringify(restored))
  report.sip = { loaded, restored }
  console.log('喝水第二次接触', report.sip)
  report.remote = [...remote, ...r2]
  report.errors = [...errors, ...e2]
  assert.equal(report.remote.length + report.errors.length, 0)
  report.invalid = 4
  fs.writeFileSync(folder + '/动作互通.json', JSON.stringify(report, null, 1))
  console.log(
    report.trials.length,
    '段，动作室改帧',
    report.edit,
    '实机',
    report.edited,
    '恢复',
    report.original
  )
} finally {
  await b.close()
  await browser.close()
}
