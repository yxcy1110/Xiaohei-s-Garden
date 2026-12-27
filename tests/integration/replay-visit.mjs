// A take borrows the garden. The visit keeps its seed, its memory of places, its
// policy and the choice of who leads. A file that can't be read costs nothing.
import assert from 'node:assert/strict'
import { copy, garden, look, prove } from '#tests/support/replay-garden.mjs'
import { maxPerTick, maxTicks, originVersion, validateRun } from '#game/replay/schema.mjs'
import { examples } from '#game/replay/examples.mjs'
import { flow, openingClimate } from '#game/world/systems/weather.mjs'

const g = garden({ seed: 2024, idle: 60, open: true }),
  { life, tape, k } = g
const mine = (q = life.q) => ({
  seed: q.seed,
  auto: q.auto,
  sip: q.roam.sip,
  // How long ago, on whatever clock is running.
  seen: Object.fromEntries(
    Object.entries(q.roam.seen).map(([id, m]) => [id, [(q.seconds - m.at).toFixed(3), m.n]])
  )
})

// ---- the visit -------------------------------------------------------------
g.step(150)
life.q.roam.seen.桥顶 = { at: life.q.seconds - 30, n: 2, miss: 0 }
life.q.roam.sip = 3
life.q.turn = 9
const { policy } = life
const home = mine()
tape.record()
assert.deepEqual(mine(), home, '开始录制不换种子，也不忘记去过哪里')
g.step(60)
const known = mine()
tape.stop(false)
assert.deepEqual(mine(), known)
const own = copy(tape.run)
assert.equal(own.start.life.seed, 2024)
assert.ok(tape.unsaved)

tape.play()
assert.notEqual(life.policy, policy)
g.step(40)
await tape.seek(20)
tape.stop(false)
assert.equal(life.policy, policy)
assert.deepEqual(mine(), known, '看完回放')
assert.equal(life.q.turn, 9)

// A take of somebody else, led by hand, while this kitten is on its own.
const theirs = copy(own)
theirs.origin = null
Object.assign(theirs.start.life, { seed: 5, auto: false, turn: 2, roam: undefined })
tape.run = theirs
tape.play()
assert.deepEqual([life.q.seed, life.q.auto, life.q.turn], [5, false, 2])
g.step(12)
tape.stop(false)
assert.deepEqual([life.q.seed, life.q.auto, life.q.turn], [2024, true, 9])
assert.deepEqual(mine(), known)

// An example is taken over in the middle, or left. Both ways lead home.
for (const takeOver of [false, true]) {
  const before = mine()
  tape.preview(0)
  assert.equal(life.q.seed, null)
  g.step(9)
  tape.stop(false, takeOver)
  assert.deepEqual(mine(), before, takeOver ? '接管示范' : '退出示范')
  assert.equal(tape.run, theirs)
}

// ---- files -----------------------------------------------------------------
tape.run = copy(own)
const live = look(g)
const broken = change => {
  const run = copy(own)
  change(run.origin.data, run)
  return run
}
for (const [name, run] of Object.entries({
  缺了身体: broken(o => delete o.sim),
  网格不同: broken(o => (o.sim.residual.p = { $f64: '' })),
  数值坏了: broken(o => (o.state.o[1] = { $: 'nan' })),
  陌生的标签: broken(o => (o.state.o[1] = { $date: 1 })),
  没有动作: broken(o => delete o.state.kit)
})) {
  tape.run = run
  assert.throws(() => tape.play(), /记录的起点无法读取/, name)
  assert.equal(tape.mode, '', name)
  assert.equal(life.policy, policy, name)
  assert.deepEqual(look(g), live, name + '：现场不变')
}
// Another build of the solver. Its scene is closed to this one, the rest isn't.
const later = broken((o, run) => (run.origin.v = originVersion + 1))
tape.run = validateRun(later, tape.factory)
tape.play()
assert.equal(k.st.id, '站立')
assert.equal(life.q.gifts.filter(v => v.source === 'player').length, 0)
g.step(20)
tape.stop(false)

// ---- limits ----------------------------------------------------------------
tape.run = own
tape.record()
tape.stop(false)
assert.equal(tape.run, own, '一步都没录到，不替换原来的记录')

// A slider dragged for a while in a frozen picture.
tape.record()
g.step(3)
for (let i = 0; i < 400; i++) {
  g.env.air.change({ power: 0.2 + i / 1000 })
  tape.note('weather', { ...g.env.air.options })
  tape.note('soft', 0.3 + i / 1000)
}
tape.note('weather', { ...g.env.air.options, preset: '山雨' })
g.step(2)
tape.stop(false)
validateRun(copy(tape.run), tape.factory)
const at3 = tape.run.events.filter(e => e[0] === 3 && ['weather', 'soft'].includes(e[1]))
assert.deepEqual(
  at3.map(e => +(e[2].power ?? e[2]).toFixed(3)),
  [0.599, 0.699, 0.599],
  '同一步只留最后的位置，换天气另记一行'
)

// So many different orders in one step that the file would be refused.
tape.record()
g.step(2)
for (let i = 0; i < maxPerTick + 40; i++) tape.note('face', i % 2 ? '自然' : '开心')
assert.equal(tape.mode, '', '自己停下')
validateRun(copy(tape.run), tape.factory)
assert.equal(tape.run.steps, 2)

// Three minutes are the end of a take, and it is kept.
tape.record()
tape.t = maxTicks - 3
g.step(8)
assert.equal(tape.mode, '')
assert.equal(tape.run.steps, maxTicks)
validateRun(copy(tape.run), tape.factory)
assert.deepEqual(g.opened, ['tape', 'tape'], '只有自己停下的两次打开面板')
assert.ok(examples.every(({ take }) => take.motionSet === undefined))

// ---- the flowing sky -------------------------------------------------------
// The garden as it is opened, a second before autumn. Rows of the panel are
// changed and set flowing again, some of them several times within one step.
const sky =
  args =>
  ({ env, tape }) => {
    assert.ok(env.air.change(args))
    tape.note('weather', { ...env.air.options })
  }
const passed = []
const tell = ({ env }) => passed.push(env.air.season)
const { run: turning } = await prove('跨过换季', {
  options: { seed: 31, idle: 60, open: true, weather: openingClimate },
  setup({ env, step }) {
    for (let i = 0; i < 112 * 120; i++) env.air.update()
    step(40)
  },
  during: [
    [0, tell],
    [30, sky({ season: '冬' })],
    [30, sky({ season: flow })],
    [190, tell],
    [200, sky({ preset: '初雪', cycle: false })],
    [200, sky({ preset: '晴夏' })],
    [200, sky({ preset: '初雪' })],
    [270, tell],
    [280, sky({ time: '夜晚' })],
    [280, sky({ time: flow })],
    [280, sky({ preset: '晴夏', cycle: true })]
  ],
  steps: 360,
  every: 40
})
assert.deepEqual(passed, ['夏', '秋', '冬'])
assert.deepEqual(turning.start.weather, openingClimate)
assert.deepEqual(
  turning.events.filter(e => e[1] === 'weather').map(e => [e[0], e[2].preset, e[2].season, e[2].time]),
  [
    [30, '晴夏', flow, flow],
    [200, '初雪', flow, flow],
    [200, '晴夏', flow, flow],
    [200, '初雪', flow, flow],
    [280, '初雪', flow, flow],
    [280, '晴夏', flow, flow]
  ],
  '同一步里只合并同一种天气下的改动'
)

// An example lends its own sky and gives this one back, wherever it had got to.
const flowing = garden({ seed: 9, idle: 60, open: true, weather: openingClimate }),
  { air } = flowing.env
for (let i = 0; i < 150 * 120; i++) air.update()
flowing.step(10)
const there = air.save()
flowing.tape.preview(0)
flowing.step(90)
assert.deepEqual([air.options.cycle, air.options.season, air.options.time], [false, '随天气', '随天气'])
flowing.tape.stop(false)
assert.deepEqual(air.save(), there, '看完示范，天色从原处继续')

// Takes from before the flow know nothing of a year. They keep their own sky.
const watch = change => {
  const take = copy(own)
  change(take)
  flowing.tape.run = validateRun(take, flowing.tape.factory)
  flowing.tape.play()
  flowing.step(take.steps)
  assert.deepEqual(
    [air.options.season, air.options.time, air.season, air.time, air.hour, air.autumn, air.night],
    ['随天气', '随天气', '夏', '白天', 1, 0, 0]
  )
  const end = look(flowing)
  flowing.tape.stop(false)
  return end
}
const whole = watch(() => {})
assert.deepEqual(
  watch(take => delete take.origin.data.scene.air.year),
  whole,
  '旧起点没有四季的进度'
)
watch(take => {
  take.origin = null
  delete take.start.weather.season
  delete take.start.weather.time
})
console.log('种子、去处、带路人、坏文件、上限与流转的天色通过')
