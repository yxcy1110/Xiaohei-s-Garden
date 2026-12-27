// Real UI writes the take. Compare it with linear playback and random
// seeks, including a wet-weather change during swimming.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { open } from '#tools/qa/browser.mjs'
const { b, p, remote, errors } = await open({ width: 1280, height: 782, query: 'test=1' })
try {
  await p.keyboard.press('y')
  await p.waitForSelector('#panel[data-name=weather]:visible')
  await p.click('[data-sky="初雪"]')
  await p.click('[data-look="夏日手绘"]')
  await p.locator('[data-key=power]').fill('115')
  await p.locator('[data-key=direction]').fill('309')
  const result = await p.evaluate(async () => {
    const w = window.meadow,
      k = w.kit,
      d = k.d,
      t = w.tape,
      e = w.env
    const click = (key, val) => document.querySelector('[data-' + key + '="' + val + '"]').click()
    const sig = arr => {
      const b = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength)
      let h = 0
      for (const v of b) h = Math.imul(33, h) ^ v
      return h >>> 0
    }
    const state = () => {
      w.flush()
      return {
        t: t.t,
        action: k.st.id,
        sky: e.air.preset,
        wind: e.air.wind,
        style: w.styleName,
        buddy: sig(new TextEncoder().encode(JSON.stringify(e.buddy))),
        mode: e.buddy.mode,
        swarm: sig(new TextEncoder().encode(JSON.stringify(e.butterflies))),
        rice: e.grain ? sig(e.grain.save().spring) : 0,
        grass: sig(e.turf.data),
        water: sig(e.waves.tex),
        seed: e.memo.seed,
        tick: e.memo.n,
        air: e.air.elapsed,
        focus: d.mood.focus.focus,
        cat: sig(w.cat.pos),
        x: k.st.x,
        z: k.st.z,
        volume: k.s.volume().ratio
      }
    }
    t.record()
    const captured = [],
      linear = [],
      seeks = []
    const step = (n, input = {}) => {
      w.step(n, input)
      captured.push(state())
    }
    step(52, { z: -0.45, slow: true })
    step(96, { x: 0.6, z: -0.44 })
    w.ui.open('weather')
    click('sky', '山雨')
    click('look', '赛璐璐')
    w.ui.open('settings')
    click('buddy', '头顶')
    step(69, { z: 1 })
    w.ui.go(8)
    step(30, { x: 1 })
    step(50, { x: 1, z: 0.26 })
    w.ui.act('跳跃')
    step(60, { x: 1, z: -0.26, fast: true })
    w.ui.open('weather')
    click('sky', '夕照')
    click('look', '水彩')
    step(82, { x: 0.4, z: -0.6 })
    step(67)
    w.ui.buddy('独处')
    w.ui.go(5)
    step(54)
    t.stop(false)
    const take = JSON.parse(JSON.stringify(t.run))
    t.run = take
    t.play()
    for (const { t: tick } of captured) {
      w.step(tick - t.t, {})
      linear.push(state())
    }
    for (const i of [6, 1, 5, 7, 3, 0, 8, 2, 4]) {
      await t.seek(captured[i].t)
      seeks[i] = state()
    }
    return { captured, linear, seeks, take, hits: t.review.hits }
  })
  const { take, seeks, captured, linear, hits } = result
  console.log('ticks', take.steps, 'checkpoints', hits, 'events', take.events.length)
  assert.equal(take.start.buddy, '伴行')
  assert.equal(captured[2].mode, '头顶')
  assert.equal(captured.at(-1).mode, '独处')
  assert.equal(take.start.weather.direction, 309)
  assert.equal(take.start.weather.power, 1.15)
  assert.equal(take.start.style, '夏日手绘')
  assert.ok(hits > 0 && captured.some(q => q.action === '游泳'))
  assert.deepEqual(linear, captured)
  assert.deepEqual(seeks, captured)
  assert.deepEqual(errors, [])
  assert.deepEqual(remote, [])
  if (process.argv[2])
    fs.writeFileSync(
      process.argv[2],
      JSON.stringify({ hits, captured, take, errors, remote }, null, 2) + '\n'
    )
  console.log('录制、回放和随机定位一致')
} finally {
  await b.close()
}
