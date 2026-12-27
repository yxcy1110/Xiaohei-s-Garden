// Real UI test. The pointer must hit an actual projected handle in the HTML.
import assert from 'node:assert/strict'
import { openStudio } from '#tools/qa/browser.mjs'
import { loadClip } from '#tools/build/content.mjs'
import { writeJson, report, motion, json } from '#tools/lib/paths.mjs'
import { dataset, stageState, drag } from '#tests/support/pointer.mjs'
import { validate, sample } from '#animation/motion.mjs'
import { validateTakes } from '#character/interaction/takes.mjs'
import { checkPanel } from '#tests/support/controller-panel.mjs'
import { TICKS_PER_FRAME } from '#core/time.mjs'

const { page: p, browser, errors, remote, snap } = await openStudio({ width: 1472, height: 940 })
const stage = p.locator('#stage')
const reportData = {}
const current = () => p.evaluate(() => ({ clip: kitten.clip, frame: kitten.frame, pose: kitten.pose }))
async function setFrame(t) {
  await p.fill('#frame', String(t))
  await p.press('#frame', 'Enter')
  await stageState(p, { frame: t })
}
async function load(path) {
  await p.setInputFiles('#file', path)
  await p.waitForFunction(() => document.querySelector('#status').textContent === '已载入')
}
async function saved(name) {
  const promise = p.waitForEvent('download')
  await p.click('#save')
  const item = await promise
  const f = report('browser', name + '.json')
  await item.saveAs(f)
  const clip = json(f)
  validate(clip)
  validateTakes(clip)
  return { f, clip }
}
try {
  const source = '站立-下蹲-起身'
  await load(motion('studio', source))
  assert.equal((await current()).clip.name, loadClip('studio', source).name)
  await setFrame(12)
  await p.click('[data-category="躯干"]')
  if ((await p.getAttribute('#handles', 'aria-pressed')) !== 'true') await p.click('#handles')
  const before = await current()
  const handle = p.locator('[data-handle="body"]:visible').first()
  await drag(p, handle, 0, -13, { steps: 6 })
  const changed = await current()
  const at = t => sample(changed.clip, t)['body.depth']
  assert.notEqual(at(12), sample(before.clip, 12)['body.depth'])
  for (const t of [0, 24]) assert.equal(at(t), sample(before.clip, t)['body.depth'])
  await p.click('#undo')
  assert.deepEqual((await current()).clip.curves, before.clip.curves)
  await p.click('#redo')
  assert.deepEqual((await current()).clip.curves, changed.clip.curves)
  reportData.depth = { initial: before.pose['body.depth'], changed: at(12) }
  console.log('手柄改帧、撤销重做', reportData.depth)
  const modified = await saved('调整中间帧')
  await p.click('#undo')
  await load(modified.f)
  assert.deepEqual((await current()).clip.curves, changed.clip.curves)
  await setFrame(12)
  await p.click('#physics')
  await stageState(p, { physics: false })
  const still = await current()
  assert.equal(still.pose['body.depth'], at(12))
  await p.click('#play')
  await stageState(p, { playing: true })
  await p.waitForFunction(() => kitten.frame > 14)
  await p.click('#play')
  await setFrame(12)
  await p.click('#physics')
  await stageState(p, { physics: true, blend: 1 })
  assert.equal((await current()).pose['body.depth'], at(12))
  await p.click('#triple')
  await stageState(p, { view: 'three' })
  await p.click('#handles')
  await snap('调整下蹲三视图', stage)
  await p.click('#triple')
  await p.click('#handles')
  await p.click('#lift')
  await p.click('#record')
  await p.waitForFunction(() => kitten.recording)
  const held = await drag(p, stage, 15, -114, {
    y: 0.45,
    steps: 5,
    pressed: async () => {
      await stageState(p, { active: true, playing: true })
      await p.waitForFunction(() => kitten.frame > 5)
      return dataset(p)
    }
  })
  assert.equal(held.flipped, '0')
  await p.waitForFunction(() => !kitten.recording)
  const rec = await saved('现场提起与接回')
  assert.equal(rec.clip.grabEvents.length, 1)
  const event = rec.clip.grabEvents[0]
  assert.equal(event.type, 'lift')
  assert.equal(event.releaseStep - event.startStep, event.targets.length)
  assert.ok(event.targets.some(v => v[1] > 0.09))
  await load(rec.f)
  const replay = await p.evaluate(() => {
    const capture = () => {
      kitten.review(kitten.clip.end)
      const pos = kitten.geometry()
      return { tick: kitten.dynamics.step, frame: kitten.frame, pos }
    }
    const a = capture()
    kitten.seek(0)
    const b = capture()
    if (a.pos.length !== b.pos.length || !a.pos.every((v, i) => Number.isFinite(v) && v === b.pos[i]))
      throw Error('手势复算几何不一致')
    return [a, b].map(q => ({ tick: q.tick, frame: q.frame, vertices: q.pos.length / 3 }))
  })
  assert.equal(replay[0].tick, rec.clip.end * TICKS_PER_FRAME)
  assert.equal(replay[0].vertices, 17574)
  assert.deepEqual(replay[0], replay[1])
  reportData.gesture = { type: event.type, start: event.startStep, end: event.releaseStep, replay }
  console.log('实录、保存、载入并复算', reportData.gesture)
  const invalid = { ...rec.clip, bind: 'obsolete' }
  await p.setInputFiles('#file', {
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(invalid))
  })
  await p.waitForFunction(() => document.querySelector('#toast').textContent.includes('载入失败'))
  assert.deepEqual((await current()).clip.curves, rec.clip.curves)
  await p.click('#pose')
  await load(motion('studio', source))
  await setFrame(12)
  reportData.panel = await checkPanel(p)
  console.log('控制面板', reportData.panel)
  assert.deepEqual([...errors, ...remote], [])
  writeJson(report('browser', 'studio.json'), reportData)
} catch (error) {
  console.log(await dataset(p).catch(() => null))
  await snap('studio-failure').catch(() => {})
  throw error
} finally {
  await browser.close()
}
