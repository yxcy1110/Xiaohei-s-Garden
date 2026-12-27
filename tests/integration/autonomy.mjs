// Continuous policy test without the GPU. DailyScene uses the shipped
// steering, obstacles, weather, buddy and butterfly simulators at 120 Hz.
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { dailyScene } from '#tests/support/daily.mjs'
import { offerMinutes } from '#tests/support/offer-day.mjs'
import { corners, fenceRun } from '#tests/support/buddy-corners.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { height, locales } from '#game/world/terrain/terrain.mjs'
import { daily, feeling, validNeeds } from '#game/life/needs.mjs'
import { gap, mealSpot, shelteredRest } from '#game/life/targets.mjs'
import { writeJson } from '#tools/lib/paths.mjs'

const solid = stage()
const scene = dailyScene(solid)
const { step, d, k, environment: env, life, reset } = scene
const banks = [],
  gates = []
for (const [x, z, yaw] of [
  [12.06, -7.88, -3.08],
  [12.48, 7.93, 2.38],
  // The exact end of a recorded drink. Rounding it misses the head-on contact
  // that once invalidated the speed, see tests/unit/shore-exit.test.mjs.
  [20.14540564841723, -4.016609718792821, -2.900554700133684]
]) {
  reset({ x, z, yaw })
  const t = mealSpot(d)
  d.navigate(t.x, t.z, true)
  let i = 0
  while (d.destination && i < 15 * HZ) {
    step()
    i++
  }
  const error = gap(d, t)
  assert.ok(error < 0.16, '上岸后未到达食盆 ' + error)
  banks.push({ x, z, ticks: i, error })
}
// The two characters stand on opposite sides of the vegetable garden fence.
for (const [x, z] of [
  [-21.6, -9.3],
  [-20.2, -9],
  [-9.8, -11.3],
  [-17.9, -8.8]
]) {
  reset({ x: -18.71, z: -15.1, yaw: -1.5 })
  step()
  const b = env.buddy
  Object.assign(b, { x, z, base: height(x, z), y: height(x, z) + 0.28, stay: 0 })
  life.command('玩伴', k)
  let ticks = 0,
    clearance = Infinity,
    touch
  while (life.q.task && ticks < 12 * HZ) {
    step()
    ticks++
    for (const [u, v, r] of solid) {
      if (Math.abs(u - b.x) < 2 && Math.abs(v - b.z) < 2)
        clearance = Math.min(clearance, Math.hypot(u - b.x, v - b.z) - r)
    }
    if (life.q.task?.marker === 1) touch ??= gap(b, d)
  }
  assert.ok(
    clearance > 0.26 && Math.abs(touch - 1.163) < 0.06 && life.q.wins.玩伴,
    JSON.stringify({ x, z, clearance, touch, msg: life.q.message })
  )
  gates.push({ x, z, ticks, clearance, touch })
}
console.log('过河与绕菜地', banks.length, gates.length)

const shelters = []
const policy = life.policy
for (const loc of locales) {
  reset(loc)
  env.air.change({ preset: '山雨', cycle: false }, true)
  life.command('自主', k)
  life.policy = () => '小憩'
  let ticks = 0,
    error = Infinity
  for (; ticks < 58 * HZ && (!life.q.turn || life.q.task); ticks++) {
    step()
    if (d.id === '熟睡') error = gap(d, shelteredRest(d))
  }
  shelters.push({ start: loc.name, error, ticks })
  assert.ok(error < 0.14 && life.q.wins.小憩, loc.name + ' ' + life.q.message)
}
life.policy = policy
function observeMinutes(loc = 0, period = 6 * 60, skies = ['晴夏', '山雨', '夕照', '初雪', '晴夏']) {
  reset(loc)
  life.command('自主', k)
  const q = life.q,
    events = [],
    errors = [],
    feelings = {},
    poses = {}
  let worst = 0,
    idle = 0,
    repeats = 0,
    previous = '',
    turn
  const extremes = { thirst: 0, hunger: 0, energy: 1 }
  const n = skies.length * period * HZ
  for (let i = 0; i < n; i++) {
    if (!(i % (period * HZ)))
      env.air.change({ preset: skies[i / (period * HZ)], cycle: false, direction: 36, power: 0.6 })
    const id = q.task?.id
    if (!id) {
      idle++
      worst = Math.max(worst, idle)
    } else idle = 0
    if (i % HZ === HZ - 1) {
      // An invalid speed or heading leaves the position finite but frozen.
      assert.ok(validNeeds(q.needs) && Number.isFinite(d.x + d.z + d.basis + d.speed + d.a))
      const v = feeling(q.needs)
      feelings[v] = (feelings[v] || 0) + 1
      poses[d.id] = (poses[d.id] || 0) + 1
    }
    extremes.thirst = Math.max(extremes.thirst, q.needs.thirst)
    extremes.hunger = Math.max(extremes.hunger, q.needs.hunger)
    extremes.energy = Math.min(extremes.energy, q.needs.energy)
    const successes = q.wins[id] || 0,
      stage = q.task?.stage
    step()
    if (id === '喝水' && !q.task && (q.wins[id] || 0) > successes) {
      assert.ok(q.bank && gap(d, q.bank) < 1e-6, '抬起头后饮水位置丢失')
      assert.deepEqual(life.save().bank, q.bank)
    }
    if (q.bank) assert.ok(gap(d, q.bank) < 5.1, '离开岸边后仍占用饮水机位')
    if (!id && q.task) turn = { x: d.x, z: d.z, at: i }
    if (id && !q.task) {
      const r = { ...turn, end: i, id, stage, endX: d.x, endZ: d.z, message: q.message }
      if ((q.wins[id] || 0) === successes) errors.push(r)
      if (previous === id) repeats++
      previous = id
      events.push(r)
    }
  }
  return { ticks: n, wins: q.wins, feelings, poses, errors, events, repeats, extremes, maxIdle: worst / HZ }
}

const turns = corners(solid)
console.log('急转避让', turns)
const fence = fenceRun(solid)
console.log('菜园转角', fence)
const summary = observeMinutes()
if (process.argv[2]) writeJson(process.argv[2], { summary, gates, banks, shelters, turns, fence })
const { ticks, wins, errors, feelings, repeats, maxIdle } = summary
console.log({ ticks, wins, feelings, repeats, maxIdle }, errors.slice(0, 3))
assert.equal(errors.length, 0)
assert.ok(daily.every(id => wins[id] > 0))
assert.ok(maxIdle < 10 && repeats === 0)
const seconds = ticks / HZ
assert.ok(Object.keys(feelings).length >= 4 && Math.max(...Object.values(feelings)) < seconds * 0.8)
assert.ok(wins.追蝶 >= 3 && summary.poses.睡醒伸腰 > 0)

// The same free day with something thrown nearby every eighteen seconds, by the
// call that the page makes. Finds fit in between, the needs are still met, and
// nothing is used from afar. offer-day.mjs also checks every single step.
const offers = [0, 4, 6, 9].map(loc => offerMinutes(scene, loc, 4))
for (const r of offers) {
  console.log('途中投放', JSON.stringify(r))
  assert.ok(r.finds >= 4 && r.taken >= 3, r.start)
  assert.ok(r.daily >= 6 && r.wins.喝水 > 0 && r.wins.散步 > 0, r.start)
  assert.ok(r.reach < 1.7 && r.longest < 45 && r.idle < 10, r.start)
  assert.ok(r.senses.看见 > 0 && r.senses.听见 > 0, r.start + ' 有的感官没有用上')
}
const total = key => offers.reduce((n, r) => n + r[key], 0)
const count = act => offers.reduce((n, r) => n + (r.acts[act] || 0), 0)
assert.ok(total('fruit') > 0, '没有吃到真正从树上落下的果子')
const left = key => offers.reduce((n, r) => n + r.open[key], 0)
const dry = offers.reduce((n, r) => n + r.balls.dry, 0)
assert.ok(dry > 0 && total('games') >= 0.75 * dry, '停在干地的球大多没有接 ' + total('games') + '/' + dry)
assert.ok(count('咬一口') > 0 && count('受惊') > 0 && count('闻到跟前') > 0 && count('铜钱归位') > 0)
assert.equal(count('铜钱入场'), count('铜钱归位') + count('铜钱落回') + left('coin'))
assert.equal(count('衔起'), count('放下') + left('ball'))
