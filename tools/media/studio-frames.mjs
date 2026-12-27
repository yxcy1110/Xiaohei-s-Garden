import { screenshot } from '#tools/qa/evidence.mjs'
import { portraitCamera } from './portrait-camera.mjs'
import { openStudio } from '#tools/qa/browser.mjs'
import { studioLibrary } from '#tools/build/content.mjs'
import { artFile } from '#tools/lib/artwork.mjs'
import { asset, isMain, report, mkdir } from '#tools/lib/paths.mjs'
import path from 'node:path'
import assert from 'node:assert/strict'

export async function waitPaint(p) {
  return p.evaluate(
    () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))
  )
}
export async function clean(p) {
  await p.mouse.move(3, 2)
  await p.evaluate(() => {
    kitten.pause()
    document.querySelector('#clean').click()
    document.body.classList.add('dim')
    document.activeElement.blur()
  })
}
export async function renderPoster(p, item, frame, file) {
  const clip = structuredClone(item.clip)
  if (item.group === 'tail') clip.camera = { yaw: frame === 57 ? 90 : 154, elev: 8, zoom: 1.07 }
  if (item.group === 'eyes') clip.camera = { yaw: -10, elev: 4, zoom: 1.25, pan: [0, 0.23, 0] }
  if (item.group === 'lift' && !clip.camera?.gate)
    clip.camera = { yaw: -36, elev: 12, zoom: 1, pan: [0, 0.39, 0] }
  const pose = await p.evaluate(
    ([motion, t]) => {
      kitten.load(motion)
      if (motion.grabEvents?.length) kitten.review(t)
      else kitten.seek(t)
      return { camera: kitten.camera, p: kitten.pose, positions: Array.from(kitten.geometry()) }
    },
    [clip, frame]
  )
  clip.camera = portraitCamera(pose.camera, pose.p, pose.positions, 410 / 222)
  await p.evaluate(
    ([motion, t]) => {
      kitten.load(motion)
      if (motion.grabEvents?.length) kitten.review(t)
      else kitten.seek(t)
      document.querySelector('#toast').hidden = true
    },
    [clip, frame]
  )
  await waitPaint(p)
  await screenshot(p, { path: file, type: 'jpeg', quality: 94 })
}
if (isMain(import.meta.url)) {
  const args = process.argv.slice(2)
  const write = args.includes('--write')
  const selected = args.filter(arg => arg !== '--write')
  const library = studioLibrary({ covers: false })
  const folder = write ? asset('ui', 'studio') : mkdir(report('screens', 'posters'))
  const { page: p, browser, errors, remote } = await openStudio({ width: 410, height: 222 })
  try {
    await clean(p)
    for (const item of library) {
      if (selected.length && !selected.includes(item.id)) continue
      await renderPoster(p, item, item.frame, path.join(folder, artFile('studio', item.id)))
    }
    assert.deepEqual([...errors, ...remote], [])
  } finally {
    await browser.close()
  }
}
