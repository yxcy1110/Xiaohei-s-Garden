// Cached physics is an optional seek accelerator. A new bind, solver, or curve
// invalidates the corresponding cache. Cold builds never need an earlier HTML.
import fs from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { motionKey } from '#character/playback/checkpoint.mjs'
import { fileHash, model, report, sha256, write } from '#tools/lib/paths.mjs'

export const clipHash = clip => sha256(motionKey(clip))
const cacheFile = id => report('cache', 'bookmarks', id + '.gz')
const roots = ['kitten/studio/playback/restore-job.mjs', 'kitten/studio/playback/bookmarks.mjs']

export function solverSignature(graph) {
  const used = new Map(),
    byFile = new Map([...graph.values()].map(m => [m.file, m]))
  function visit(unit) {
    if (used.has(unit.name)) return
    used.set(unit.name, sha256(unit.source))
    for (const dep of unit.dependencies) visit(byFile.get(dep))
  }
  for (const key of roots) visit(graph.get(key))
  return sha256(JSON.stringify([fileHash(model), ...[...used].sort(([a], [b]) => (a < b ? -1 : 1))]))
}
export function saveMarks(id, rows, clip, signature) {
  const record = JSON.stringify({ signature, key: clipHash(clip), id, rows })
  write(cacheFile(id), gzipSync(record, { level: 7 }))
}
export function bookmarks(list, signature) {
  const items = {}
  for (const { id, clip } of list) {
    const file = cacheFile(id)
    if (!fs.existsSync(file)) continue
    try {
      const row = JSON.parse(gunzipSync(fs.readFileSync(file)))
      if (row.id === id && row.signature === signature && row.key === clipHash(clip)) items[id] = row.rows
      else console.info('已忽略过期定位', id)
    } catch {
      console.warn('已忽略损坏的定位缓存', id)
    }
  }
  return items
}
