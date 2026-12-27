// Verify the input boundary, autonomous choices, prop and eye state, mesh
// and environment on a normal delayed playback and out-of-order seeks.
import assert from 'node:assert/strict'
import { open } from '#tools/qa/browser.mjs'
import { report, writeJson } from '#tools/lib/paths.mjs'
import { dailyRoutes } from '#tests/support/daily.mjs'
import { showHints } from '#tests/support/hints.mjs'
import { validateRun } from '#game/replay/schema.mjs'
import { gameLibrary } from '#tools/build/content.mjs'

const { p, b, snap, errors, remote } = await open({
  query: 'test=auto',
  width: 1180,
  height: 780,
  mobile: true,
  screens: report('screens', 'life')
})
async function holdStick() {
  const stick = await p.locator('#stick').boundingBox()
  assert.ok(stick)
  await p.mouse.move(stick.x + stick.width / 2, stick.y + stick.height / 2)
  await p.mouse.down()
  await p.mouse.move(stick.x + stick.width * 0.84, stick.y + stick.height / 2)
  const { x, z } = await p.evaluate(() => window.meadow.input.get())
  assert.ok(Math.hypot(x, z) > 0.7, '按住摇杆应有方向输入')
}
try {
  const solid = await p.evaluate(() => window.meadow.kit.d.solid)
  assert.ok(solid.length > 100)
  const routes = dailyRoutes(solid)
  console.log('起点 × 活动', routes.length, '先找空地', routes.filter(r => r.moved).length)
  // K is a manual tool. Use the same recorder as before to observe the
  // autonomous decision, without issuing a command to the kitten.
  assert.ok(await p.isHidden('#stick'))
  await p.keyboard.press('k')
  assert.ok(await p.isHidden('#panel'))
  const choice = await p.evaluate(() => {
    const w = window.meadow
    w.tape.record()
    const q = w.env.life.q
    for (let i = 0; !q.task && i < 720; i++) w.step()
    w.flush()
    return { auto: q.auto, id: q.task?.id, chosen: q.task?.chosen, turn: q.turn, age: q.task?.age }
  })
  const current = choice.id
  assert.ok(choice.auto && choice.chosen && current)
  await showHints(p)
  await p.click('#nametag')
  assert.equal(await p.textContent('#petMode'), '自主活动')
  assert.equal(await p.locator('#sheet button[data-life]').count(), 0)
  await snap('自主活动')
  await p.click('#close')
  // Use the real input filter. Supplying an axis to step() bypasses it.
  await p.keyboard.down('d')
  const autonomous = await p.evaluate(() => {
    const w = window.meadow
    w.flush(12)
    const q = w.env.life.q
    return {
      tick: w.tape.t,
      auto: q.auto,
      id: q.task?.id,
      turn: q.turn,
      age: q.task?.age,
      life: JSON.stringify(q)
    }
  })
  assert.ok(autonomous.auto && autonomous.age > choice.age)
  assert.equal(autonomous.id, current)
  assert.equal(autonomous.turn, choice.turn)
  await p.click('#tuneButton')
  assert.ok(await p.isChecked('input[name=control][value="自主活动"]'))
  await p.click('input[name=control][value="手动带路"]')
  assert.ok(await p.isChecked('input[name=control][value="手动带路"]'))
  await p.click('#close')
  assert.deepEqual(
    await p.evaluate(() => {
      const w = window.meadow,
        { x, z } = w.input.get()
      return [w.env.life.q.auto, w.env.life.q.task, x, z, w.tape.recording]
    }),
    [false, null, 0, 0, true]
  )
  await p.keyboard.up('d')
  await holdStick()
  const manual = await p.evaluate(() => {
    const w = window.meadow,
      d = w.kit.d,
      { x, z } = d
    w.flush(48)
    return { tick: w.tape.t, distance: Math.hypot(d.x - x, d.z - z), life: JSON.stringify(w.env.life.q) }
  })
  await snap('手动带路')
  await p.mouse.up()
  assert.ok(manual.distance > 0.1, '手动带路时摇杆应能带动小猫')
  await p.click('#area')
  await p.click('button[data-go="0"]')
  await p.keyboard.press('Shift+l')
  assert.equal(await p.textContent('#petMode'), '手动带路')
  await p.click('button[data-life="衔回"]')
  const data = await p.evaluate(
    async ticks => {
      const w = window.meadow,
        e = w.env,
        k = w.kit,
        d = k.d,
        t = w.tape
      const gates = []
      w.actors.traverse(o => {
        if (o.name === '墨洞') gates.push(o)
      })
      const sig = arr => {
        const bytes = ArrayBuffer.isView(arr)
          ? new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength)
          : new TextEncoder().encode(JSON.stringify(arr))
        let h = 0
        for (const v of bytes) h = Math.imul(33, h) ^ v
        return h >>> 0
      }
      const frame = () => {
        w.flush()
        const q = e.life.q
        const yarn = w.actors.getObjectByName('橘子毛线球')
        return {
          toy: yarn.visible
            ? [
                ...yarn.position.toArray(),
                ...yarn.quaternion.toArray(),
                ...yarn.children[0].quaternion.toArray()
              ]
            : null,
          gates: gates.map(g =>
            g.visible ? [...g.position.toArray(), sig(g.geometry.attributes.position.array)] : null
          ),
          tick: t.t,
          action: k.st.id,
          at: k.st.t,
          stage: q.task?.stage || '',
          request: q.task?.id || '',
          carried: !!q.toy?.carried,
          focus: d.mood.focus.focus,
          volume: k.s.volume(),
          life: sig(q),
          motion: sig(e.motion),
          tree: sig(e.canopy.save()),
          eyes: sig(d.mood),
          buddy: sig(e.buddy),
          water: sig(e.waves.tex),
          grass: sig(e.turf.data),
          cat: sig(w.cat.pos),
          position: [k.st.x, k.st.y, k.st.z]
        }
      }
      const captured = [],
        linear = [],
        seeks = []
      const step = (n, input = {}) => {
        w.step(n, input)
        captured.push(frame())
      }
      const until = (tag, ok, limit = 1500) => {
        let n = 0
        while (!ok(e.life.q) && n < limit) {
          w.step(1, {})
          n++
        }
        if (n >= limit) throw Error([tag, k.st.id, e.life.q.task?.stage, e.life.q.message].join(' '))
        captured.push(frame())
      }
      step(24)
      until('衔球', q => q.toy?.carried)
      step(85)
      until('回家', q => q.task?.returning && d.speed > 1)
      until('放下', q => !q.toy?.carried)
      until('完成衔回', q => q.wins.衔回)
      w.ui.go(0)
      w.ui.play.send('传球')
      step(36)
      const target = e.life.q.task.target
      w.ui.play.aim(target)
      until('拍回', q => q.toy?.pass)
      step(51)
      until('收球', q => q.wins.传球)
      w.ui.play.send('穿梭')
      until('到达入口', q => q.task?.clip === '穿梭' && q.task.frame >= 13 && !q.task.marker)
      const exit = e.life.q.task.target
      until('抵达出口', q => q.task?.clip === '穿梭' && q.task.marker === 1)
      const error = Math.hypot(d.x - exit.x, d.z - exit.z)
      until('离开墨门', q => q.wins.穿梭)
      w.ui.play.send('停下')
      step(15)
      t.stop(false)
      const take = JSON.parse(JSON.stringify(t.run))
      t.run = take
      // Deliberately change the strategy. No recorded choice may be rerolled.
      let queries = 0
      const policy = e.life.policy
      e.life.policy = () => {
        queries++
        return '进食'
      }
      t.play()
      const control = [],
        controlSeeks = []
      for (const tick of ticks) {
        w.step(tick - t.t, {})
        control.push(JSON.stringify(e.life.q))
      }
      for (const f of captured) {
        w.step(f.tick - t.t, {})
        linear.push(frame())
      }
      for (const i of [3, 0, 10, 2, 8, 6, 1, 4, 9, 5, 7, 12, 11, 13]) {
        if (!captured[i]) continue
        await t.seek(captured[i].tick)
        seeks[i] = frame()
      }
      for (const tick of ticks.toReversed()) {
        await t.seek(tick)
        controlSeeks.unshift(JSON.stringify(e.life.q))
      }
      e.life.policy = policy
      return { take, captured, linear, seeks, hits: t.review.hits, queries, error, control, controlSeeks }
    },
    [autonomous.tick, manual.tick]
  )
  const { take, captured, linear, seeks, hits, queries } = data
  validateRun(take, gameLibrary())
  assert.equal(queries, 0)
  assert.ok(take.start.life.auto)
  assert.deepEqual(data.control, [autonomous.life, manual.life])
  assert.deepEqual(data.controlSeeks, data.control)
  assert.ok(take.events.some(r => r[1] === 'decision' && r[2] === current))
  assert.ok(take.events.some(r => r[0] === autonomous.tick && r[1] === 'life' && r[2] === '手动'))
  const moving = take.events.filter(r => r[1] === 'input' && Math.hypot(r[2], r[3]) > 0.045)
  assert.ok(
    moving.every(r => r[0] >= autonomous.tick),
    '自主活动时不应录入方向'
  )
  assert.ok(
    moving.some(r => r[0] < manual.tick),
    '切到手动后的摇杆移动应被录下'
  )
  assert.ok(take.events.some(r => r[1] === 'life' && r[2] === '落点'))
  const contact = (index, clip, frame) => {
    const sample = captured.at(index)
    assert.equal(sample.action, clip)
    assert.ok(Math.abs(sample.at - frame) < 1e-8, clip + ' ' + sample.at)
  }
  assert.ok(captured[1].carried && !captured[4].carried)
  assert.ok(captured[1].toy && captured[3].toy && captured[7].toy)
  contact(1, '叼起', 20)
  contact(4, '放球', 19)
  contact(7, '拨球', 11)
  contact(-3, '穿梭', 14)
  for (const i of [-4, -3]) {
    const { gates } = captured.at(i)
    assert.ok(gates.length === 2 && gates.every(Boolean), '穿梭时入口和出口都应显示')
  }
  assert.ok(
    captured.at(-1).gates.every(g => !g),
    '穿梭完成后两洞应合上'
  )
  const old = captured.at(-4).position,
    now = captured.at(-3).position
  assert.ok(Math.hypot(now[0] - old[0], now[2] - old[2]) > 3.8)
  assert.ok(data.error < 1e-5, '穿梭到选定落点')
  assert.ok(hits > 0 && captured.every(f => !f.volume.flipped && Math.abs(f.volume.ratio - 1) < 0.05))
  for (let i = 0; i < captured.length; i++) {
    assert.deepEqual(linear[i], captured[i], '线性回放 ' + captured[i].tick)
    assert.deepEqual(seeks[i], captured[i], '随机定位 ' + captured[i].tick)
  }
  // Switch back while the pointer is still down. A held stick must neither
  // issue another order nor interrupt the next autonomous task.
  await p.evaluate(tick => window.meadow.tape.seek(tick), take.steps)
  await p.keyboard.press('k')
  assert.ok(await p.isVisible('#tapeBegin'))
  assert.ok(await p.isEnabled('#tapePlay'))
  await p.click('#close')
  await holdStick()
  await p.keyboard.press('t')
  await p.locator('input[name=control][value="手动带路"]').focus()
  await p.keyboard.press('ArrowUp')
  assert.ok(await p.isChecked('input[name=control][value="自主活动"]'))
  await p.keyboard.press('Escape')
  assert.ok(await p.isHidden('#stick'))
  const handBack = await p.evaluate(() => {
    const w = window.meadow,
      q = w.env.life.q
    for (let i = 0; !q.task && i < 720; i++) w.step()
    const task = q.task,
      { x, z } = w.input.get()
    w.flush(12)
    return { x, z, auto: q.auto, id: task?.id, continued: task?.chosen && q.task === task }
  })
  await p.mouse.up()
  assert.ok(handBack.auto && handBack.continued && handBack.x === 0 && handBack.z === 0)
  assert.deepEqual([...errors, ...remote], [])
  if (process.argv[2])
    writeJson(process.argv[2], {
      routes,
      hits,
      current,
      captured,
      take,
      queries,
      errors,
      remote,
      handBack,
      controlTicks: [autonomous.tick, manual.tick],
      distance: manual.distance
    })
  console.log('操作', take.events.length, '总步数', take.steps, '抽样', captured.length, '命中书签', hits)
} finally {
  await b.close()
}
