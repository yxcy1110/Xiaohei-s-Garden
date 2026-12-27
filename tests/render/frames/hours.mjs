// Real first input on the shipping page. Keep the first fog on dry grass
// separate from the first water window and the camera by the house.
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'

const stops = [
  ['草地清晨', '晨雾', '清晨'],
  ['初到浅滩', '晨雾', '清晨', [-84, 40]],
  ['浅滩黄昏', '夕照', '黄昏'],
  ['小院夜灯', '晴夏', '夜晚', [6, -40]],
  ['屋前夜雨', '山雨', '夜晚', [4, -58]],
  ['雪地白天', '初雪', '白天'],
  ['重返浅滩', '晨雾', '清晨', [-84, 40]]
]

export async function hours(p, seconds) {
  const context = await p.evaluate(() => {
    const probe = window.frameProbe
    probe.mark('首次开声')
    addEventListener('keydown', e => probe.events.push(['首个按键', performance.now(), e.isTrusted]), {
      once: true
    })
    return meadow.sound.info().context
  })
  assert.equal(context, 'none')
  await p.keyboard.press('KeyW')
  assert.ok(
    await p.evaluate(() => window.frameProbe.events.some(([id, , trusted]) => id === '首个按键' && trusted))
  )
  await p.waitForFunction(() => meadow.sound.live)
  await p.evaluate(() => {
    const { sound } = meadow
    sound.graph.bank.ready.then(() => {
      window.frameProbe.events.push(['声音就绪', performance.now(), sound.info()])
    })
  })
  await p.waitForFunction(
    () => window.frameProbe.events.some(([id]) => id === '声音就绪') && meadow.sound.info().beds.length > 0
  )
  for (const stop of stops) {
    const tick = await p.evaluate(([name, preset, time, spot]) => {
      const w = meadow,
        probe = window.frameProbe
      probe.mark(name)
      // Record the synchronous staging outside animate(), including any
      // reset. A jump to another bank is separate from changing the sky.
      const start = performance.now()
      if (!w.env.air.change({ preset, season: '随天气', time, cycle: false }, true)) throw Error(name)
      const changed = performance.now()
      if (spot) {
        w.kit.reset({ x: spot[0] / w.unit, z: spot[1] / w.unit, yaw: 0.2 })
        Object.assign(w.rig, { zoom: 20, angle: 0.245, yaw: 0.21, hard: true, pan: 0 })
      }
      probe.events.push(['切换', start, name, changed - start, spot ? performance.now() - changed : null])
      return w.env.memo.n
    }, stop)
    await wait(seconds * 1000)
    // Even a short sample needs the first 60 Hz water and 30 Hz fog steps.
    await p.waitForFunction(n => meadow.env.memo.n >= n + 4, tick)
    const state = await p.evaluate(name => {
      const w = meadow,
        { air, waves } = w.env
      const view = {
        preset: air.preset,
        time: air.time,
        dawn: air.dawn,
        night: air.night,
        mist: w.mist.active,
        lights: w.params.u.lampOn.value,
        water: waves.ready,
        sound: w.sound.info()
      }
      window.frameProbe.events.push(['现场', performance.now(), name, view])
      return view
    }, stop[0])
    const [name, preset, time, spot] = stop
    assert.equal(state.preset, preset, name)
    assert.equal(state.time, time, name)
    assert.ok(state.sound.context === 'running' && state.sound.live && state.sound.sounds > 0, name)
    if (time === '清晨') assert.ok(state.dawn > 0 && state.mist, name)
    if (time === '夜晚') assert.ok(state.night > 0 && state.lights > 0, name)
    if (spot && time === '清晨') assert.ok(state.water, name)
  }
}
