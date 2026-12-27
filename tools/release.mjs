// Prepare the portable folder. Git, a network connection and previous QA
// screenshots are never inputs. Reuse compatible simulation state only.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { build, compilePage } from './build.mjs'
import { studioLibrary, loadClip } from './build/content.mjs'
import { bookmarks, solverSignature } from './build/bookmarks.mjs'
import { bookmarked, markers } from './bake/frames.mjs'
import { filmLibrary } from './build/home.mjs'
import { previews } from './media/studio-film.mjs'
import { inspectMovie } from './media/encoder.mjs'
import { films } from './media/reel.mjs'
import { json, files, fileHash, page, output, report, writeJson, isMain } from './lib/paths.mjs'
import { node } from './qa/run.mjs'
import { run } from './test.mjs'
import { TICKS_PER_FRAME } from '#core/time.mjs'

export function missingBookmarks() {
  const signature = solverSignature(compilePage('studio').graph)
  const list = studioLibrary({ covers: false })
  const saved = bookmarks(list, signature)
  return bookmarked.filter(id => {
    const { clip } = list.find(item => item.id === id)
    const at = markers(id, clip).map(t => t * TICKS_PER_FRAME)
    return !saved[id] || at.length !== Object.keys(saved[id]).length || at.some(t => !saved[id][t])
  })
}
function verifyFilms(required) {
  const specs = previews.map(v => ({ ...v, count: loadClip('studio', v.id).end + 1 }))
  specs.push(...films)
  const results = {}
  for (const { path: name } of Object.values(filmLibrary())) {
    const f = path.join(output, name)
    if (!required && !fs.existsSync(f)) continue
    const spec = specs.find(v => path.basename(name) === v.name + '.mp4')
    assert.ok(spec, name)
    const stream = inspectMovie(f, spec)
    results[name] = { stream, sha256: fileHash(f), bytes: fs.statSync(f).size }
  }
  return results
}
export async function release({ media = false, quick = false } = {}) {
  const pending = missingBookmarks()
  if (pending.length) await node(['tools/bake/bookmarks.mjs', ...pending])
  assert.deepEqual(missingBookmarks(), [])
  let summary = build()
  if (media) {
    await node(['tools/media/film.mjs'])
    await node(['tools/media/studio-film.mjs'])
    summary = build()
  }
  const movies = verifyFilms(media)
  const shelfHash = fileHash(page('shelf'))
  const checks = await run(quick ? 'fast' : 'all')
  for (const key of Object.keys(files))
    assert.equal(fileHash(page(key)), summary[key].sha256, key + ' 复测中发生变化')
  const help = {}
  for (const name of ['studio', 'garden']) help[name] = fileHash(path.join(output, 'help', name + '.html'))
  assert.equal(fileHash(page('shelf')), shelfHash, '作品页在复测中发生变化')
  const result = {
    version: json('package.json').version,
    pages: summary,
    shelf: shelfHash,
    movies,
    help,
    checks
  }
  writeJson(report('release.json'), result)
  console.log(
    '已核对',
    Object.keys(files).length,
    '个页面、',
    Object.keys(movies).length,
    '段演示和两本手册。离线目录',
    output
  )
  return result
}
if (isMain(import.meta.url)) {
  const args = process.argv.slice(2)
  assert.ok(
    args.every(v => ['--media', '--quick'].includes(v)),
    '用法 pnpm release [--media] [--quick]'
  )
  await release({ media: args.includes('--media'), quick: args.includes('--quick') })
}
