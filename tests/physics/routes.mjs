// Full-mesh gates compare the 17,574 visible points, not just IK targets.
// Pass one or more route names for focused work. The suite sharder sends
// disjoint route sets to separate processes to isolate mutable rig state.
import assert from 'node:assert/strict'
import { report, writeJson } from '#tools/lib/paths.mjs'
import { traverse } from '#tests/support/traverse.mjs'
import { tests, track } from '#tests/support/routes.mjs'

const args = process.argv.slice(2)
const named = args.filter(k => !k.startsWith('--'))
const substep = args.includes('--sample') ? 5 : 1
const routes = named.length ? named : Object.keys(tests)
const modes = args.includes('--both') ? [true, false] : [!args.includes('--off')]
const failures = []
for (const phys of modes)
  for (const name of routes) {
    const inputs = tests[name]
    assert.ok(inputs, '未知路线 ' + name)
    const mode = phys ? 'soft' : 'rig'
    const geometry = traverse(name, phys, substep, inputs)
    const { summary: q } = geometry
    const movement = track(inputs).summary
    writeJson(report('physics', 'routes', mode, name + '.json'), { ...geometry, movement })
    const reasons = []
    if (!q.checked || !q.steps || q.failed || q.hits || q.flips) reasons.push('接触或四面体方向')
    if (!(q.minJ > 0.18)) reasons.push('四面体最小体积比')
    if (!(q.maxVol < 2)) reasons.push('闭合表面体积偏差')
    if (!(q.maxSlide < 0.007)) reasons.push('着地滑移')
    if (!(q.minSoleGap > -0.009 && q.maxSoleGap < 0.012)) reasons.push('爪垫离地或穿地')
    if (reasons.length) failures.push({ name, mode, reasons, metrics: q, at: geometry.when })
    console.log(
      name,
      mode,
      q.checked,
      '滑移',
      q.maxSlide,
      '体积 %',
      q.maxVol,
      '穿插',
      q.hits,
      '翻转',
      q.flips
    )
  }
assert.deepEqual(failures, [])
