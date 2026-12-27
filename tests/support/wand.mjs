// Exercise actual pointer capture. Three OS samples per sim step must
// reduce to one gesture each, with exactly the same result after a seek.
import assert from 'node:assert/strict'
import { gameLibrary } from '#tools/build/content.mjs'
import { validateRun } from '#game/replay/schema.mjs'

export async function dragWand({ p, snap }) {
  await p.evaluate(() => {
    const w = window.meadow
    w.ui.go(0)
    Object.assign(w.rig, { hard: true, yaw: 0, zoom: 11.4, angle: 0.62, pan: 0.04 })
    w.flush()
    w.tape.record()
  })
  await p.click('#lifeButton')
  await p.click('[data-life="逗猫"]')
  await p.evaluate(() => window.meadow.flush(40, {}))
  await p.mouse.move(256, 419)
  await p.mouse.down()
  const state = async ({ steps, tick }) => {
    const w = window.meadow
    if (tick != null) await w.tape.seek(tick)
    w.flush(steps || 0, {})
    const d = w.kit.d,
      q = w.env.life.q
    const mesh = w.actors.getObjectByName('竹柄逗猫棒')
    return {
      tick: w.tape.t,
      stage: q.task?.stage,
      id: d.id,
      x: d.x,
      z: d.z,
      a: d.a,
      yaw: w.rig.yaw,
      held: q.lead?.held,
      toy: q.toy,
      visible: mesh.visible,
      position: mesh.position.toArray(),
      wins: q.wins.逗猫
    }
  }
  const frames = []
  const visits = [
    [198, 438],
    [176, 395],
    [238, 313],
    [357, 302],
    [480, 367],
    [632, 406],
    [756, 464],
    [826, 499],
    [888, 511],
    [908, 411],
    [760, 354],
    [736, 276],
    [665, 221]
  ]
  for (const [x, y] of visits) {
    await p.mouse.move(x, y, { steps: 3 })
    const f = await p.evaluate(state, { steps: 21 })
    assert.ok(f.held && f.stage === '逗引' && f.visible && f.yaw === 0 && f.toy.hit === 0)
    frames.push(f)
    if (frames.length === 8) await snap('跟随羽毛')
  }
  await p.mouse.up()
  const take = await p.evaluate(() => {
    const w = window.meadow,
      t = w.tape,
      l = w.env.life
    for (let i = 0; i < 1480 && l.q.task; i++) w.step(1, {})
    w.flush(62, {})
    if (!l.q.wins.逗猫 || l.q.lead) throw Error(l.q.message || '没扑到羽毛')
    t.stop(false)
    t.play()
    return t.run
  })
  validateRun(take, gameLibrary())
  const count = name => take.events.filter(a => a[1] === 'life' && a[2] === name).length
  assert.equal(count('牵羽'), visits.length)
  assert.equal(count('松羽'), 1)
  const span = key => Math.max(...frames.map(f => f.toy[key])) - Math.min(...frames.map(f => f.toy[key]))
  assert.ok(span('x') > 4 && span('z') > 4)
  const peaks = frames.map(f => f.toy.lift)
  assert.ok(Math.max(...peaks) > 0.6, '没有抬杆')
  for (const i of [11, 3, 0, 9, 4, 6, 12]) {
    const f = frames[i]
    const copy = await p.evaluate(state, { tick: f.tick })
    assert.deepEqual(copy, f, '拖动回放 ' + f.tick)
  }
  const end = await p.evaluate(state, { tick: take.steps - 2 })
  assert.ok(!end.held && end.wins === 1)
  await p.evaluate(() => window.meadow.tape.stop(false))
  return { moves: count('牵羽'), span: [span('x'), span('z')], lift: Math.max(...peaks), ticks: take.steps }
}
