// The on-disk report is marked incomplete until all scheduled checks have
// finished. Stopping the runner cannot leave a false green summary.
import { performance } from 'node:perf_hooks'
import { report, json, mkdir, writeJson, isMain } from './lib/paths.mjs'
import { node, pool } from './qa/run.mjs'
import { schedule, command } from './qa/suites.mjs'
import { pruneEvidence } from './qa/evidence.mjs'
import { makeReport } from './qa/report.mjs'

export async function run(suite = 'fast') {
  const plan = schedule(suite)
  const cleaned = pruneEvidence()
  if (cleaned.expired) console.log('清理过期验收媒体', cleaned.expired, '个文件')
  for (const folder of ['logs', 'integration', 'physics', 'browser', 'render']) mkdir(report(folder))
  const total = plan.reduce((n, s) => n + s.checks.length, 0)
  const results = [],
    start = performance.now(),
    started = new Date().toISOString()
  let stage = 'init'
  const { version } = json('package.json')
  const summary = () => ({
    suite,
    version,
    started,
    stage,
    total,
    seconds: +((performance.now() - start) / 1000).toFixed(2),
    node: process.version,
    ok: stage === 'complete' && results.length === total && results.every(r => r.ok),
    checks: results
  })
  const store = () => writeJson(report('checks', suite + '.json'), summary())
  async function check({ id, args, label }) {
    const log = label.replace('/', '-')
    const entry = { label, ok: false, log: 'logs/' + log + '.log' }
    const verbose = ['unit', 'build', 'routes'].includes(id)
    try {
      const { seconds } = await node(command(id, args), {
        log,
        echo: verbose,
        env: { KITTEN_CAPTURE: process.env.KITTEN_CAPTURE || 'minimal' }
      })
      Object.assign(entry, { seconds, ok: true })
      console.log('✓', label, seconds + ' s')
    } catch (error) {
      entry.error = error.message
      entry.seconds = error.detail?.seconds
      console.error('✗', label, error.message)
    }
    results.push(entry)
    store()
  }

  for (const { group, limit, checks } of plan) {
    stage = group
    store()
    await pool(checks, limit, check)
    if (group === 'build' && !results.find(r => r.label === 'build').ok) break
  }
  stage = 'complete'
  store()
  if (suite === 'all') console.log('验收报告', makeReport(summary()))
  const { seconds, ok } = summary()
  console.log('通过', results.filter(v => v.ok).length, '/', results.length, '耗时', seconds, 's')
  if (!ok)
    throw Error(
      '未通过 ' +
        results
          .filter(v => !v.ok)
          .map(v => v.label)
          .join('、')
    )
  return summary()
}
if (isMain(import.meta.url)) await run(process.argv[2])
