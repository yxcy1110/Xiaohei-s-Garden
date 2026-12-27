// Compare the complete pair of neighbouring surfaces with the actual RAF
// loop. Only supply the timestamps. Input, physics and the draw are live.
import assert from 'node:assert/strict'
import { open } from '#tools/qa/browser.mjs'
import { PresentationClock } from '#game/character/presentation-clock.mjs'
import { bridgeX, bridgeZ } from '#game/world/terrain/terrain.mjs'

const clock = new PresentationClock()
const hold = Array(12).fill(42)
const cadence = [
  ...hold,
  ...Array(33).fill(36),
  275,
  18,
  19,
  22,
  ...Array(12).fill(6),
  12,
  9,
  2,
  6,
  13,
  24,
  8,
  17,
  7,
  14,
  4,
  30,
  7,
  6
]
let lost = 0
const frames = cadence.map((ms, i) => {
  const ticks = clock.advance(ms * 0.001)
  lost += clock.discarded
  return { ms, ticks, alpha: clock.alpha, jump: i === hold.length }
})
const { p, b, errors, remote } = await open({ query: 'test=1&sync', width: 640, height: 416 })
async function run(reference) {
  await p.evaluate(
    ({ x, z }) => {
      const w = meadow,
        yaw = Math.atan2(-0.16, -1)
      w.finder.stop()
      w.kit.pipe.delay = 5
      w.kit.reset({ x, z, yaw })
      Object.assign(w.rig, { yaw: yaw + Math.PI, angle: 0.202, zoom: 9, pan: 0, hard: true })
      w.flush()
    },
    { x: bridgeX - 2.1, z: bridgeZ }
  )
  await p.keyboard.down('ShiftLeft')
  await p.keyboard.down('w')
  const result = await p.evaluate(
    async ({ frames, reference }) => {
      const w = meadow,
        k = w.kit,
        m = w.cat
      const skin = k.skin.bind(k)
      let count = 0,
        stamp = 4000,
        animate
      k.skin = (...args) => {
        count++
        return skin(...args)
      }
      // Drive only the game's loop. No RAF callback from another client is consumed.
      const raf = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = fn => {
        if (fn.name !== 'animate') return raf(fn)
        animate = fn
        return 0
      }
      const anchor = reset => {
        Object.defineProperty(performance, 'now', { value: () => stamp, configurable: true })
        try {
          reset()
        } finally {
          delete performance.now
        }
      }
      w.paused = false
      if (!reference) anchor(w.play)
      const digest = async data =>
        Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data))).join('.')
      const rows = []
      for (const { ticks, alpha, ms, jump } of frames) {
        if (jump) k.d.request('跳跃')
        const before = k.d.time
        count = 0
        if (reference) {
          if (ticks) {
            if (ticks > 1) w.step(ticks - 1)
            m.mark()
            w.step()
          }
          const dt = Math.min(ms * 0.001, 0.084)
          w.input.update(dt)
          w.draw(dt, false, alpha)
        } else {
          stamp += ms
          animate(stamp)
        }
        const st = k.st
        const view = [
          ...m.mesh.matrixWorld.elements,
          ...w.camera.matrixWorld.elements,
          ...m.display.lipWorld.toArray()
        ]
        const aim = m.display.headWorld.clone().project(w.camera)
        const h = m.hit(w.rayAt(((1 + aim.x) * innerWidth) / 2, ((1 - aim.y) * innerHeight) / 2))
        const sig = await Promise.all(
          [m.pos, m.mesh.geometry.attributes.normal.array, k.s.p, k.s.vel, new Float32Array(view)].map(digest)
        )
        rows.push({
          count,
          sig,
          hit: h?.binding,
          alpha: m.display.alpha,
          ticks: Math.round((k.d.time - before) * 120),
          id: st.id,
          pose: [st.tick, st.x, st.y, st.z, st.yaw, st.t]
        })
      }
      const result = { rows, lost: w.lost, failed: !!k.s.failed }
      if (!reference) {
        // A restored tab can have less than one tick available. The last
        // complete surface stays up until another real pose is ready.
        animate((stamp += 90))
        const held = m.pos.slice(),
          st = k.st
        anchor(w.clearClock)
        for (const ms of [2, 3, 2]) {
          animate((stamp += ms))
          if (k.st !== st || m.display.alpha !== 1 || !held.every((v, i) => m.pos[i] === v))
            throw Error('清钟时倒插了旧表面')
        }
        animate((stamp += 4))
        if (k.st.tick !== st.tick + 1 || m.display.alpha === 1) throw Error('未恢复正常插值')
      }
      return result
    },
    { frames, reference }
  )
  await p.keyboard.up('w')
  await p.keyboard.up('ShiftLeft')
  return result
}
try {
  const baseline = await run(true)
  await p.reload()
  await p.waitForSelector('#stage[data-ready=true]')
  const current = await run(false)
  assert.equal(current.failed, false)
  assert.equal(current.lost, lost)
  let saved = 0,
    air = 0,
    interpolated = 0
  for (const [i, row] of current.rows.entries()) {
    const { count: old, ...expected } = baseline.rows[i]
    const { count, ...draw } = row
    assert.equal(draw.ticks, frames[i].ticks)
    assert.ok(draw.hit)
    assert.deepEqual(draw, expected, '第 ' + (i + 1) + ' 帧')
    if (frames[i].ticks > 1 && frames[i].alpha === 1 && old === 2) {
      assert.equal(count, 1)
      saved++
      if (row.id === '跳跃') air++
    } else {
      assert.equal(count, old)
      if (count === 2 && draw.alpha > 0 && draw.alpha < 1) interpolated++
    }
  }
  assert.ok(saved > 40 && air > 24 && interpolated > 2)
  assert.deepEqual([...errors, ...remote], [])
  console.log({ frames: frames.length, saved, air, interpolated, lost })
} finally {
  await b.close()
}
