// Regenerate the optional four studio previews from editable curves.
// Every frame is evaluated with continuous 120 Hz dynamics at a fixed camera.
import assert from 'node:assert/strict'
import { movie } from './encoder.mjs'
import { loadClip } from '#tools/build/content.mjs'
import { openStudio } from '#tools/qa/browser.mjs'
import { isMain, page, report, writeJson } from '#tools/lib/paths.mjs'
import { clean, waitPaint } from './studio-frames.mjs'

export const previews = [
  { id: '甲-完整动作', name: 'motion-a', width: 680, height: 900 },
  { id: '乙-完整动作', name: 'motion-b', width: 680, height: 900 },
  { id: '丙-完整动作', name: 'motion-c', width: 676, height: 914 },
  { id: '丙-落座与星星眼', name: 'sitting', width: 920, height: 704, view: 'side' }
]
export async function preview(spec) {
  const { id, view, width, height } = spec
  const clip = loadClip('studio', id)
  const { page: p, browser, remote, errors } = await openStudio({ width, height })
  try {
    await clean(p)
    await p.evaluate(
      ({ clip, view }) => {
        kitten.load(clip)
        if (view) kitten.view(view)
        document.querySelector('#toast').hidden = true
        document.activeElement.blur()
      },
      { clip, view }
    )
    const info = await movie(
      { ...spec, png: true, crf: 16, count: clip.end + 1, source: page('studio') },
      async write => {
        for (let n = 0; n <= clip.end; n++) {
          const t = await p.evaluate(n => {
            kitten.advanceTo(n)
            return kitten.frame
          }, n)
          assert.equal(t, n)
          await waitPaint(p)
          await write(await p.screenshot({ type: 'png' }))
        }
        assert.deepEqual([...errors, ...remote], [])
      }
    )
    writeJson(report('media', spec.name + '.json'), info)
    console.log(id, info.frames, '帧', Math.round(info.bytes / 1024), 'KiB')
  } finally {
    await browser.close()
  }
}
if (isMain(import.meta.url)) {
  const selected = process.argv.slice(2)
  if (selected.some(name => !previews.some(item => item.id === name)))
    throw Error('请选择甲-完整动作、乙-完整动作、丙-完整动作或丙-落座与星星眼')
  for (const item of previews) if (!selected.length || selected.includes(item.id)) await preview(item)
}
