// The garden without a page: the real kitten, solver, terrain, senses, things
// and recorder. Only what draws is left out.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { gameLibrary, loadClip } from '#tools/build/content.mjs'
import { validateRun } from '#game/replay/schema.mjs'
import { K, rest, inverses } from '#tests/support/character.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { Kit } from '#game/simulation.mjs'
import { Environment } from '#game/world/environment.mjs'
import { Replay } from '#game/replay/replay.mjs'
import { saveField } from '#game/replay/seek.mjs'
import { pack } from '#game/replay/pack.mjs'

const noop = () => {}
globalThis.requestAnimationFrame ??= f => setImmediate(f)

// `delay` is the look-ahead of the page. `auto` is who leads.
// `idle` keeps it from plans of its own for so many seconds, things aside.
export function garden({ seed = 7, auto = true, delay = 5, idle = 0.3, weather, at, open = false } = {}) {
  const k = new Kit(new Rig(K, inverses), rest, gameLibrary(), { solid: open ? [] : stage() })
  k.pipe.delay = delay
  const env = (k.environment = new Environment()),
    { life } = env
  const said = [],
    opened = []
  const w = {
    kit: k,
    env,
    control: { auto },
    input: { clear: noop },
    rig: { reset: noop, yaw: -0.835, angle: 0.107, zoom: 11.72, pan: 0 },
    ui: {
      close: noop,
      say: text => text && said.push(text),
      moodIcon: noop,
      refresh: noop,
      open: name => opened.push(name)
    },
    fx: { mark: noop },
    flush: noop
  }
  if (weather) env.air.reset(weather)
  if (at) k.reset(at)
  life.begin(seed, auto)
  life.q.wait = idle
  const tape = (w.tape = new Replay(w, loadClip('legacy', '引金-64帧')))
  const step = (n = 1, keys = {}) => {
    for (let i = 0; i < n; i++) tape.tick(keys)
  }
  // Steps until it is so. Says what the kitten was up to if it never is.
  const until = (what, ok, limit = 1500, keys = {}) => {
    for (let i = 0; i < limit; i++) {
      if (ok(life.q, k)) return i
      tape.tick(keys)
    }
    const { task, message } = life.q
    throw Error([what, '没有出现', task?.id, task?.stage, k.st.id, message].join(' '))
  }
  // Somewhere the kitten looks at: ahead of it and to its side.
  const near = (ahead, side = 0) => {
    const { x, y, z, yaw } = k.st
    return {
      x: x + ahead * Math.sin(yaw) + side * Math.cos(yaw),
      y,
      z: z + ahead * Math.cos(yaw) - side * Math.sin(yaw)
    }
  }
  const offer = (kind, p, extra = {}) => {
    const gift = life.offer(k, { kind, ...p, power: 0.3, source: 'player', ...extra })
    if (!gift) throw Error('没有放下 ' + kind)
    return gift
  }
  return { k, d: k.d, w, env, life, tape, step, until, near, offer, said, opened }
}

// A field without a value is as good as none.
const sig = v =>
  createHash('sha1')
    .update(JSON.stringify(pack(v), (key, x) => (x?.$ === 'none' ? undefined : x)))
    .digest('base64')
    .slice(0, 12)
const round = v => +v.toFixed(5)
// All that a later step depends on, bit by bit, next to a few plain words that
// tell what differs.
export function look({ k, life, tape }) {
  const { q } = life,
    { state, sim, scene, coin } = saveField(tape)
  const { life: mind, ...world } = scene
  delete state.tape
  return {
    tick: tape.t,
    act: k.st.id,
    frame: round(k.st.t),
    at: [k.st.x, k.st.y, k.st.z].map(round),
    task: q.task ? [q.task.id, q.task.stage, q.task.clip ?? '', q.task.gift ?? ''].join('/') : '',
    says: q.message,
    toy: q.toy ? [q.toy.x, q.toy.y, q.toy.z].map(round) : null,
    // The ball in the game is the one in the yard, not its twin.
    same: q.gifts.map(g => !!g.ball && g.ball === q.toy),
    gifts: q.gifts.map(g => [
      g.id,
      g.kind,
      ...[g.x, g.y, g.z, g.lift].map(round),
      g.left ?? 1,
      g.knock?.n ?? 0
    ]),
    seed: q.seed,
    mind: sig(mind),
    body: sig(sim),
    pose: sig({ state, coin: coin && [coin.timing, coin.clip.end] }),
    world: sig(world)
  }
}
// The file as another page gets it.
export const copy = run => JSON.parse(JSON.stringify(run))

// Record from the moment `setup` leads up to, then watch the file three ways: in
// one go, by jumping about, and in a garden that never saw any of it. `during`
// is what the player does meanwhile, as [step, action] in order.
export async function prove(name, { options, setup, during = [], steps = 300, every = 50 }) {
  const live = garden(options)
  setup(live)
  const { tape, life } = live,
    before = look(live)
  tape.record()
  const seen = [look(live)]
  // Pressing the button changes nothing in the garden.
  assert.deepEqual({ ...seen[0], tick: 0 }, { ...before, tick: 0 }, name + ' 开始录制')
  const todo = [...during]
  while (tape.t < steps) {
    while (todo[0]?.[0] === tape.t) todo.shift()[1](live)
    live.step(1, live.push)
    if (tape.t % every === 0) seen.push(look(live))
  }
  tape.stop(false)
  const auto = life.q.auto,
    text = JSON.stringify(tape.run),
    run = validateRun(JSON.parse(text), tape.factory)

  const watch = (g, way) => {
    g.tape.run = run
    g.tape.play()
    for (const [i, frame] of seen.entries()) {
      g.step(frame.tick - g.tape.t)
      assert.deepEqual(look(g), frame, `${name} ${way} ${frame.tick}（第 ${i} 处）`)
    }
    assert.equal(g.tape.strays, 0, name + ' ' + way + '：没有一处要校正')
  }
  watch(live, '连续')
  const jumps = seen.map((_, i) => i).sort((a, b) => ((a * 5 + 3) % 11) - ((b * 5 + 3) % 11) || b - a)
  for (const i of jumps) {
    assert.equal(await tape.seek(seen[i].tick), true)
    assert.deepEqual(look(live), seen[i], `${name} 跳转 ${seen[i].tick}`)
  }
  tape.stop(false)
  assert.equal(JSON.stringify(run), text, name + '：播放不改动记录')

  const elsewhere = garden({ ...options, seed: 99, at: undefined, weather: undefined })
  watch(elsewhere, '另一页')
  elsewhere.tape.stop(false)
  assert.equal(elsewhere.life.q.seed, 99, name + '：种子属于这次游玩')
  assert.equal(elsewhere.life.q.auto, elsewhere.w.control.auto, name + '：谁带路不变')
  return { run, seen, live, auto, kb: Math.round(text.length / 1024) }
}
