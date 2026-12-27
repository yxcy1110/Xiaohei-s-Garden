import assert from 'node:assert/strict'
import { open } from '#tools/qa/browser.mjs'
import { writeJson, report } from '#tools/lib/paths.mjs'
import { dataset, stageState, drag } from '#tests/support/pointer.mjs'

const { p, b, errors, remote, snap } = await open({ app: 'stand', width: 1320, height: 840 })
try {
  const start = await dataset(p)
  assert.ok(Number(start.restError) < 1e-5)
  assert.equal(Number(start.nodes), 905)
  assert.equal(Number(start.tets), 3804)
  for (const view of ['front', 'side', 'back', 'top', 'home']) {
    await p
      .locator('[data-view="' + view + '"]')
      .first()
      .click()
    await stageState(p, { view })
  }
  for (const mode of ['clay', 'wire', 'nodes', 'skin']) {
    await p
      .locator('button[data-mode="' + mode + '"]')
      .first()
      .click()
    await stageState(p, { mode })
  }
  await p.click('#triple')
  await stageState(p, { view: 'three' })
  const rows = []
  for (let i = 0; i < 3; i++) {
    const held = await drag(p, p.locator('#stage'), 26, 35, {
      x: (i + 0.5) / 3,
      y: 0.41,
      pressed: async () => {
        const held = await stageState(p, { active: true, moving: true }, 4500)
        if (i === 1) await snap('三视图施力.jpg', { quality: 90 })
        return held
      }
    })
    const after = await stageState(p, { active: false, moving: false })
    assert.equal(Number(held.flipped), 0)
    assert.ok(Number(held.minJ) > 0)
    assert.equal(Number(after.flipped), 0)
    assert.ok(Math.abs(Number(after.volume) - 1) < 0.001)
    rows.push({ view: i, pressedVolume: +held.volume, minJ: +held.minJ, releasedVolume: +after.volume })
  }
  assert.deepEqual([...errors, ...remote], [])
  console.table(rows)
  writeJson(report('browser', 'stand.json'), { start, rows })
} finally {
  await b.close()
}
