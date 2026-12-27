import assert from 'node:assert/strict'
import { open } from '#tools/qa/browser.mjs'
import { report, writeJson } from '#tools/lib/paths.mjs'
import { dragWand } from '#tests/support/wand.mjs'
import { rocker } from '#game/world/courtyard/furnishings.mjs'
import { mooring } from '#game/world/water/quay-motion.mjs'
import { stagePoint } from '#game/world/terrain/units.mjs'

const session = await open({
  width: 1100,
  height: 710,
  query: 'test=1&sync=1',
  screens: report('screens', 'outdoors')
})
const { p, b, snap, errors, remote } = session
try {
  const wand = await dragWand(session)
  console.log('连续牵引', wand)
  await p.evaluate(() => {
    window.meadow.ui.photo(true)
    document.getElementById('photo').hidden = true
  })
  const chair = stagePoint(rocker),
    hull = stagePoint(mooring)
  const impacts = []
  for (const [name, centre, angle, distance, view] of [
    ['椅前', chair, 0, 4, 1.37],
    ['椅后', chair, 2.6, 4, -1.28],
    ['船南', hull, 0.42, 4.84, 0.91],
    ['船北', hull, Math.PI, 4.84, -1.31]
  ]) {
    const hit = await p.evaluate(
      ({ name, centre, angle, distance, view }) => {
        const w = window.meadow,
          k = w.kit
        const seat = name.startsWith('椅'),
          x = Math.sin(angle),
          z = Math.cos(angle)
        k.reset({ x: centre.x + x * distance, z: centre.z + z * distance, yaw: Math.atan2(-x, -z) })
        const m = w.env.motion,
          v = seat ? m.seat : m.boat
        let steps = 0
        while (!v.hits && steps < 660) {
          w.step(1, { x: -x, z: -z, fast: true })
          steps++
        }
        w.step(seat ? 51 : 26, {})
        Object.assign(w.rig, {
          hard: true,
          yaw: k.d.a + view,
          zoom: seat ? 9.84 : 12.61,
          angle: 0.315,
          pan: 0.04
        })
        w.flush()
        return { name, steps, hits: v.hits, swing: seat ? m.chair.x : m.roll.x, heave: m.heave.x }
      },
      { name, centre, angle, distance, view }
    )
    impacts.push(hit)
    assert.ok(hit.hits === 1 && Math.abs(hit.swing) > 0.006, JSON.stringify(hit))
    await snap(name)
  }
  assert.ok(impacts[0].swing * impacts[1].swing < 0)
  assert.ok(impacts[2].swing * impacts[3].swing < 0)
  assert.ok(impacts.slice(-2).every(q => q.heave < 0))
  console.log(
    '舟椅',
    impacts.map(h => h.name + ' ' + h.swing.toFixed(3))
  )
  const boughs = []
  for (const preset of ['晴夏', '初雪']) {
    const state = await p.evaluate(preset => {
      const w = window.meadow,
        k = w.kit,
        e = w.env
      e.air.change(
        { preset, season: '随天气', time: '随天气', power: 0.6, direction: 23, cycle: false },
        true
      )
      k.reset({ x: -38 / w.unit, z: 80 / w.unit, yaw: 2.6 })
      w.step(60, {})
      const before = e.canopy.serial
      k.d.request('跳跃')
      let speed = 0
      for (let j = 0; j < 82; j++) {
        w.step(1, {})
        speed = Math.max(speed, ...e.canopy.speed.map(Math.abs))
      }
      Object.assign(w.rig, { hard: true, yaw: 3.6, zoom: 10.4, angle: 0.15, pan: 0.31 })
      w.flush()
      const bare = e.canopy.bare
      return {
        preset,
        speed,
        before,
        after: e.canopy.serial,
        flags: bare,
        flakes: e.canopy.events.filter(n => n.kind === 0).length
      }
    }, preset)
    boughs.push(state)
    assert.ok(state.speed > 0.65)
    await snap(preset === '初雪' ? '起跳震落积雪' : '枫下起跳')
  }
  assert.equal(boughs[0].flakes, 0)
  const winter = boughs[1]
  assert.ok(winter.flakes > 0 && winter.after > winter.before)
  assert.ok(Math.max(...winter.flags) > 0.51 && Math.min(...winter.flags) < 0.05)
  console.log('触落枝雪', winter.before, winter.after, winter.flakes)
  assert.deepEqual([...errors, ...remote], [])
  if (process.argv[2]) writeJson(process.argv[2], { wand, impacts, boughs, errors, remote })
} finally {
  await b.close()
}
