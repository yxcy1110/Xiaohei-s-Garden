// A take made while the kitten leads itself: started, finished and saved from
// the settings, with a fish handed over by a real drag, then played by the lead.
// Both panels agree on whether it is in a file, whichever of them saved it.
//   node tests/browser/keepsake.mjs [report.json]
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { writeJson } from '#tools/lib/paths.mjs'
import { offerTools, openOffers } from '#tests/support/offers.mjs'

const ROAM = '自主活动',
  LEAD = '手动带路',
  report = {}
const { p, b, errors, remote, snap } = await openOffers({
  width: 1180,
  height: 760,
  query: 'test=auto&view=near'
})
const { flush, state, card, rest } = offerTools(p)
const tape = () =>
  p.evaluate(() => {
    const { tape, control, env, ui } = window.meadow
    return {
      mode: tape.mode,
      t: tape.t,
      steps: tape.run?.steps ?? 0,
      unsaved: tape.unsaved,
      control: control.mode,
      auto: env.life.q.auto,
      opened: ui.opened
    }
  })
const settings = () =>
  p.evaluate(() => window.meadow.ui.opened === 'settings' || window.meadow.ui.open('settings'))
const button = name => p.locator(`#sheet [data-record="${name}"]`)
const section = () => p.locator('#sheet [data-mount=record]').innerText()
const lead = name => p.locator(`input[value="${name}"]`).click()
const place = () =>
  p.evaluate(() => {
    const { kit, env } = window.meadow,
      { x, z, yaw, id } = kit.st
    return {
      cat: [x, z, yaw, id],
      gifts: env.life.q.gifts
        .filter(g => g.source !== 'tree')
        .map(g => [g.id, g.kind, g.x, g.y, g.z, g.settled])
    }
  })

try {
  assert.ok(
    await p.evaluate(() => typeof window.meadow.tape.save === 'function'),
    '活动场还没有接好自主录制，缺少：Replay.save()'
  )
  assert.equal((await tape()).unsaved, false, '活动场还没有接好自主录制，缺少：Replay.unsaved')
  const files = []
  p.on('download', file => files.push(file))
  await flush(60)

  // The key and the panel of the lead stay locked.
  await p.keyboard.press('k')
  await p.evaluate(() => window.meadow.ui.open('tape'))
  assert.deepEqual([(await tape()).mode, (await tape()).opened], ['', ''], '自主时 K 不应可用')
  await settings()
  assert.ok(await button('start').isVisible())
  assert.equal(await p.locator('#sheet [data-panel="tape"]').count(), 0)
  await button('start').scrollIntoViewIfNeeded()
  await snap('自主录制 开始前')
  await button('start').click()
  let now = await tape()
  assert.deepEqual([now.mode, now.control, now.auto, now.opened], ['rec', ROAM, true, ''], '录制改动了带路方')
  await flush(90)

  await p.evaluate(() =>
    document.addEventListener('offersent', e => (window.lastOffer = e.detail.payload), { once: true })
  )
  await p.mouse.move(...(await card('鱼干')))
  await p.mouse.down()
  await p.mouse.move(820, 520, { steps: 6 })
  await rest(110)
  await p.mouse.up()
  assert.equal((await state()).gifts.length, 1)
  await flush(420)
  const sent = await p.evaluate(() => ({
    events: window.meadow.tape.run.events.filter(e => e[1] === 'offer'),
    payload: window.lastOffer
  }))
  assert.equal(sent.events.length, 1, '一次投放应只记一条，实际 ' + sent.events.length)
  assert.deepEqual(sent.events[0][2], sent.payload)

  await settings()
  assert.match(await section(), /正在记录 0:04/)
  await button('stop').scrollIntoViewIfNeeded()
  await snap('自主录制 进行中')
  await button('stop').click()
  const end = await place()
  now = await tape()
  assert.deepEqual([now.mode, now.control, now.opened], ['', ROAM, 'settings'], '结束后应留在设置里')
  assert.equal(now.steps, 510)
  assert.equal(now.unsaved, true)
  assert.match(await section(), /还没有保存/)
  assert.equal(files.length, 0, '没有点保存就下载了文件')

  // One more recording would replace it. That takes a second press.
  await button('start').click()
  assert.equal((await tape()).mode, '')
  assert.match(await button('start').innerText(), /确定/)
  const [file] = await Promise.all([p.waitForEvent('download'), button('save').click()])
  const saved = JSON.parse(fs.readFileSync(await file.path(), 'utf8'))
  assert.deepEqual(saved, await p.evaluate(() => JSON.parse(JSON.stringify(window.meadow.tape.run))))
  assert.match(file.suggestedFilename(), /\.json$/)
  await rest(60)
  assert.equal((await tape()).unsaved, false)
  assert.match(await section(), /已经保存过/)
  assert.ok((await section()).includes('已保存「' + file.suggestedFilename() + '」'), '文件名没有写对')
  await button('save').scrollIntoViewIfNeeded()
  await snap('自主录制 已保存')
  report.自主录制 = { 步数: now.steps, 事件: saved.events.length, 投放: sent.events.length }
  console.log('✓ 自主录制与保存', JSON.stringify(report.自主录制))

  // The lead plays the very same take, and the fish comes down where it did.
  await lead(LEAD)
  assert.equal((await tape()).steps, 510, '换手时丢了录制')
  assert.equal(await p.locator('#sheet [data-mount=record]').count(), 0)
  await p.locator('#sheet [data-panel="tape"]').click()
  await p.locator('#tapePlay').click()
  assert.equal((await tape()).mode, 'play')
  await p.evaluate(() => {
    const w = window.meadow
    w.step(w.tape.run.steps)
    w.flush()
  })
  const again = await place()
  assert.deepEqual(again, end, '重放结果与录制时不同')
  assert.equal(
    await p.evaluate(() => window.meadow.tape.run.events.filter(e => e[1] === 'offer').length),
    1,
    '重放不应再写事件'
  )
  await p.evaluate(() => window.meadow.tape.stop(false))
  assert.equal(files.length, 1)
  report.重放 = { 小猫: again.cat.slice(0, 2), 物件: again.gifts.length }
  console.log('✓ 手动回放', JSON.stringify(report.重放))

  // A second take, exported by the lead this time. The settings know about it.
  await settings()
  await lead(ROAM)
  await button('start').click()
  assert.equal((await tape()).mode, 'rec', '已经保存过的一段不应再询问')
  await flush(48)
  await settings()
  await button('stop').click()
  assert.deepEqual([(await tape()).steps, (await tape()).unsaved], [48, true])
  await lead(LEAD)
  await p.locator('#sheet [data-panel="tape"]').click()
  await Promise.all([p.waitForEvent('download'), p.locator('#tapeSave').click()])
  assert.match(await p.locator('#tapeNote').innerText(), /[1-9]\d* KB/)
  await settings()
  await lead(ROAM)
  assert.match(await section(), /记下了 0\.4 秒[\s\S]*已经保存过/, '在录制面板导出过，设置里却不知道')

  // Finished before the first step: there is nothing new, so the old one stays.
  await button('start').click()
  assert.equal((await tape()).mode, 'rec')
  await settings()
  await button('stop').click()
  now = await tape()
  assert.deepEqual([now.mode, now.steps, now.unsaved], ['', 48, false], '没录到内容时丢了上一段')
  assert.equal(files.length, 2)
  report.两处一致 = { 导出: files.length, 保留步数: now.steps }
  console.log('✓ 两个面板状态一致', JSON.stringify(report.两处一致))
  assert.deepEqual(errors, [])
  assert.deepEqual(remote, [])
  if (process.argv[2]) writeJson(process.argv[2], report)
  console.log('自主互动的记录通过')
} finally {
  await b.close()
}
