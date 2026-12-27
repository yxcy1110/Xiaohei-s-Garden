import fs from 'node:fs'
import path from 'node:path'
import { PNG } from 'pngjs'
import { isMain, resolve, json, report, writeJson } from '#tools/lib/paths.mjs'

export function difference(a, b) {
  if (a.equals(b)) return { changed: 0, strong: 0, maximum: 0, mean: 0 }
  const left = PNG.sync.read(a),
    right = PNG.sync.read(b)
  if (left.width !== right.width || left.height !== right.height) throw Error('对比图尺寸不一致')
  let changed = 0,
    strong = 0,
    maximum = 0,
    total = 0
  for (let i = 0; i < left.data.length; i += 4) {
    let peak = 0
    for (let j = i; j < i + 4; j++) {
      const d = Math.abs(left.data[j] - right.data[j])
      total += d
      peak = Math.max(peak, d)
    }
    if (peak > 0) changed++
    if (peak > 8) strong++
    maximum = Math.max(maximum, peak)
  }
  return { changed, strong, maximum, mean: total / left.data.length }
}
if (isMain(import.meta.url)) {
  const [folder, other = report('screens', 'scenarios')] = process.argv.slice(2)
  if (!folder) throw Error('用法 node tools/qa/compare.mjs <基准目录> [待测目录]')
  const rows = {}
  for (const [name] of json('tests/fixtures/cameras.json')) {
    const load = dir => fs.readFileSync(path.join(resolve(dir), name + '.png'))
    rows[name] = difference(load(folder), load(other))
  }
  writeJson(report('render', 'comparison.json'), rows)
  console.table(rows)
}
