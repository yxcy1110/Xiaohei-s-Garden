import assert from 'node:assert/strict'
import { node, pool, jobs, batchesByCost } from './run.mjs'
import { tests } from '#tests/support/routes.mjs'
import { json, report, writeJson, isMain } from '#tools/lib/paths.mjs'
import { HZ } from '#core/time.mjs'

function shards(count) {
  return batchesByCost(
    Object.entries(tests).map(([id, [, ...inputs]]) => [id, inputs.reduce((sum, row) => sum + row[0], 0)]),
    count
  )
}

function totals(mode) {
  const rows = Object.keys(tests).map(name => {
    const row = json(report('physics', 'routes', mode, name + '.json')).summary
    assert.equal(row.name, name)
    assert.equal(row.phys, mode === 'soft')
    assert.equal(row.every, 1)
    assert.equal(row.checked, row.steps)
    return row
  })
  const result = { routes: rows.length }
  const worst = {}
  for (const key of ['hits', 'flips', 'failed', 'steps']) {
    result[key] = rows.reduce((n, row) => n + row[key], 0)
  }
  for (const key of ['minJ', 'maxVol', 'maxSlide', 'maxStepSlide', 'minSoleGap', 'maxSoleGap', 'maxDelta']) {
    const extreme = key.startsWith('min') ? Math.min : Math.max
    result[key] = extreme(...rows.map(row => row[key]))
    assert.ok(Number.isFinite(result[key]))
    worst[key] = rows.find(row => row[key] === result[key]).name
  }
  return { ...result, worst }
}
export async function routes({ threads = jobs } = {}) {
  const batches = shards(threads)
  console.log('复测', Object.keys(tests).length, '条路线，进程数', batches.length)
  await pool(batches, threads, async (ids, i) => {
    const { seconds } = await node(['tests/physics/routes.mjs', '--both', ...ids], {
      echo: false,
      log: 'routes-' + (i + 1)
    })
    console.log('路线组', i + 1, '完成', ids.length, '条 × 2 模式', seconds, 's')
  })
  const summary = { hz: HZ, soft: totals('soft'), rig: totals('rig') }
  writeJson(report('physics', 'routes.json'), summary)
  console.table(
    ['soft', 'rig'].map(mode => {
      const { worst: _worst, ...row } = summary[mode]
      return { mode, ...row }
    })
  )
  return summary
}
if (isMain(import.meta.url)) await routes({ threads: Number(process.argv[2] || jobs) })
