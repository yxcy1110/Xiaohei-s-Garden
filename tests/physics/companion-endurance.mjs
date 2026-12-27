// Full suite samples one minute. For a long run, one process per location, e.g.
// node tests/physics/companion-endurance.mjs 2 10
// Add --after-meal for the free time after a meal at the door. It has rules of
// its own and keeps every record.
// Uses the real 120 Hz actor, XPBD, skin and non-rendered world state.
import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { HZ } from '#core/time.mjs'
import { Kit } from '#game/simulation.mjs'
import { Environment } from '#game/world/environment.mjs'
import { locales } from '#game/world/terrain/terrain.mjs'
import { gap } from '#game/life/targets.mjs'
import { validNeeds } from '#game/life/needs.mjs'
import { r, rest } from '#tests/support/character.mjs'
import { lib } from '#tests/support/traverse.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { proximity } from '#tests/support/companion-probe.mjs'
import { Outcomes, failed, swayed } from '#tests/support/outcomes.mjs'
import { AfterMeal } from '#tests/support/after-meal.mjs'
import { relative, report, writeJson } from '#tools/lib/paths.mjs'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'after-meal': { type: 'boolean' } }
})
const idx = Number(positionals[0] ?? 2)
const minutes = Number(positionals[1] ?? 10)
const start = locales[idx]
assert.ok(start && Number.isInteger(idx))
assert.ok(Number.isInteger(minutes) && minutes >= 1)
const name = idx + '-' + minutes + 'min',
  stamp = new Date().toISOString().replace(/\D/g, '') + '-' + process.pid
const file = values['after-meal']
  ? report('physics', 'after-meal', name + '-' + stamp + '.json')
  : report('physics', 'endurance', name + '.json')
const k = new Kit(r, rest, lib, { solid: stage() })
const env = (k.environment = new Environment())
const { life, air } = env
const { d } = k
air.reset({})
d.time = d.total = 0
k.reset(start)
life.reset()
const meal = values['after-meal'] ? new AfterMeal(k, idx) : null
const { q } = life
const skies = ['晨雾', '晴夏', '夕照', '山雨', '云涌', '初雪', '金秋']
if (!meal) {
  Object.assign(
    q.needs,
    [{ energy: 0.14 }, { thirst: 0.96, energy: 0.74 }, { hunger: 0.91, play: 0.47 }, {}][idx % 4]
  )
  life.command('自主', k)
}
const log = new Outcomes(q)
const stats = {
  start: start.name,
  idx,
  minutes,
  steps: 0,
  events: log.rows,
  errors: [],
  repeats: 0,
  idle: 0,
  probes: 0,
  hits: 0,
  streaks: [],
  worst: null,
  play: null,
  greetings: [],
  missed: 0
}
const round = n => +n.toFixed(5)
let idle = 0
for (let i = 0; i < minutes * 60 * HZ; i++) {
  if (i % (60 * HZ) === 0) {
    const c = (i / (HZ * 60) + idx) % skies.length
    if (meal) stats.meal = meal.report()
    else
      air.change({
        preset: skies[c],
        direction: ((c + 1) * 131 + idx * 31) % 360,
        power: [0.1, 1, 2.2][idx % 3],
        cycle: false,
        season: ['冬', '春', '夏', '秋'][idx % 4]
      })
    console.log(
      start.name,
      '分钟',
      i / (60 * HZ),
      '活动',
      stats.events.length,
      '意外接触',
      stats.hits,
      '未完成',
      stats.errors.length
    )
    writeJson(file, stats)
  }
  const task = q.task
  const marker = task?.marker
  const st = k.tick({})
  const b = env.buddy
  stats.steps++
  assert.ok(
    Number.isFinite(d.x + d.z + d.basis + b.x + b.y + b.z + b.stretch) && validNeeds(q.needs),
    '无效状态 ' + i
  )
  stats.missed = Math.max(stats.missed, b.missed)
  idle = q.task ? 0 : idle + 1
  stats.idle = Math.max(stats.idle, idle / HZ)
  const ended = log.look(q, d, i)
  if (ended?.state === failed) stats.errors.push([i, ended.id, ended.note])
  stats.repeats = log.repeats
  if (meal && !meal.look(i, log.row, ended)) break
  const dist = gap(k.g.o, b)
  if (!b.visible || dist >= 2.6 || b.perch > 0.01) continue
  const [depth, id] = proximity(k, b)
  stats.probes++
  const info = () => ({
    i,
    dist: round(dist),
    depth: round(depth),
    id,
    act: task?.id,
    stage: task?.stage,
    clip: st.id,
    t: round(st.t),
    x: round(d.x),
    z: round(d.z),
    yaw: round(st.yaw),
    companion: [b.state, b.flight?.mode, round(b.x), round(b.y), round(b.z)]
  })
  // The invited paw contact is measured separately.
  if (task?.id === '玩伴' && (task.invited || task.marker)) {
    if (!marker && task.marker) stats.greetings.push({ ...info(), reach: task.swat })
    if (!stats.play || depth > stats.play.depth) stats.play = info()
    continue
  }
  if (!stats.worst || depth > stats.worst.depth) stats.worst = info()
  if (depth <= 0.012) continue
  const previous = stats.streaks.at(-1)
  if (previous?.end === i - 1) {
    previous.end = i
    if (depth > previous.peak.depth) previous.peak = info()
  } else stats.streaks.push({ at: i, end: i, peak: info() })
  stats.hits++
}
if (meal) stats.meal = meal.report()
writeJson(file, stats)
const { events, streaks, greetings, ...summary } = stats
console.log(
  JSON.stringify({ ...summary, events: events.length, streaks: streaks.length, greetings: greetings.length })
)
if (meal) {
  console.log('记录', relative(file))
  assert.deepEqual(stats.meal.faults, [], start.name)
  // Now and then something doesn't work out. That is no fault of the dish.
  assert.ok(stats.errors.length + stats.repeats <= Math.ceil(minutes / 10), start.name)
} else {
  assert.ok(stats.idle < 8)
  assert.equal(stats.errors.length + stats.hits + stats.repeats + stats.missed, 0, start.name)
}
// An errand given up for a find is one activity with it.
assert.ok(events.filter(e => e.state !== swayed).length >= minutes)
