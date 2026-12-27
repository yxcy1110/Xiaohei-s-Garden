// Exercise rendered controls and the position buffer, including the first
// frame after switching modes. The caller has loaded the three-pose crouch.
import assert from 'node:assert/strict'
import { feet } from '#animation/motion.mjs'
import { stageState } from './pointer.mjs'

export async function checkPanel(page) {
  const click = selector => page.locator(selector).click({ timeout: 5000 })
  const value = key => page.evaluate(key => kitten.pose[key], key)
  const has = key => page.locator('[data-key="' + key + '"].field:visible').count()
  const choose = (name, id) => click('button[data-' + name + '="' + id + '"]')
  await click('#physics')
  await stageState(page, { physics: false, blend: 0 })
  await choose('category', '四爪')
  const poses = []
  for (const id of feet) {
    await choose('group', id)
    assert.equal(await value(id + '.lock'), 1, id)
    assert.equal(await has(id + '.y'), 1, id)
    await page.evaluate(() => {
      window.beforeFK = kitten.geometry()
    })
    const deltas = []
    for (const [button, fk, lock] of [
      ['modeFK', 1, 0],
      ['modeIK', 0, 0],
      ['lock', 0, 1]
    ]) {
      await click('#' + button)
      assert.equal(await value(id + '.fk'), fk, id)
      assert.equal(await value(id + '.lock'), lock, id)
      assert.equal(await has(id + '.bend'), fk, id)
      assert.equal(await has(id + '.y'), 1 - fk, id)
      const delta = await page.evaluate(() =>
        kitten.geometry().reduce((n, v, i) => Math.max(n, Math.abs(v - window.beforeFK[i])), 0)
      )
      assert.ok(delta < 1e-5, id + ' ' + button + ' 跳点 ' + delta)
      deltas.push(delta)
    }
    poses.push({ id, deltas })
  }
  await page.evaluate(() => {
    delete window.beforeFK
  })
  for (const locked of [0, 1]) {
    assert.equal(await page.getAttribute('#stage', 'aria-pressed'), null)
    await click('#allLock')
    for (const id of feet) assert.equal(await value(id + '.lock'), locked, id)
  }
  await choose('category', '躯干')
  const depth = page.locator('#num-body-depth')
  await depth.fill('0.113')
  await depth.press('Enter')
  assert.equal(await value('body.depth'), 0.113)
  await click('#undo')
  assert.equal(await value('body.depth'), 0.165)
  await click('#redo')
  assert.equal(await value('body.depth'), 0.113)
  await choose('category', '尾巴')
  for (const unit of [0, 1]) {
    await choose('unit', unit)
    assert.equal(await has('tail.width'), unit)
    assert.equal(await has('tail.flow'), 1 - unit)
  }
  for (const arc of [100, -100, 0]) {
    await choose('arc', arc)
    assert.equal(await value('tail.arc'), arc)
  }
  return { poses, typedDepth: await value('body.depth'), arc: await value('tail.arc') }
}
