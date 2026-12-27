import { report as resultPath, mkdir } from '#tools/lib/paths.mjs'
const folder = mkdir(resultPath('browser'))
import { open } from '#tools/qa/browser.mjs'
import assert from 'node:assert/strict'
import { bridgeX, bridgeZ } from '#game/world/terrain/terrain.mjs'
import fs from 'node:fs'
const { p, b, errors, remote, snap } = await open({
  width: 1120,
  height: 714,
  query: 'test=1&sync=1&clean=1'
})
const capture = process.argv.includes('--pictures')
const rows = []
try {
  for (const startUnder of [false, true]) {
    const key = startUnder ? 'w' : 'd'
    await p.evaluate(
      ({ x, z }) => {
        const w = window.meadow
        w.kit.reset({ x, z, y: -0.35, yaw: Math.PI / 2 })
        w.rig.reset(0)
        w.flush(12)
        w.tape.record()
        w.flush()
        window.track = []
      },
      { x: bridgeX - (startUnder ? 0.6 : 12), z: bridgeZ, startUnder }
    )
    await p.keyboard.down('Shift')
    await p.keyboard.down(key)
    for (let i = 0; i < (startUnder ? 10 : 16); i++) {
      const t = await p.evaluate(() => {
        const w = meadow,
          r = w.rig
        for (let j = 0; j < 20; j++) {
          const { x, z } = w.input.get()
          w.step(6)
          w.input.update(0.05)
          w.draw(0.05)
          const st = w.kit.st
          const a = w.camera.position,
            c = r.pivot
          let gap = 100
          for (let j = 1; j <= 48; j++) {
            const t = j / 48,
              h = c.y + (a.y - c.y) * t,
              z = c.z + (a.z - c.z) * t - 4,
              x = c.x + (a.x - c.x) * t - 7.2
            if (Math.abs(x) < 11.5 && Math.abs(z) < 34)
              gap = Math.min(gap, -0.28 + 12.08 * Math.sqrt(Math.max(0, 1 - (z * z) / 484)) - h)
          }
          window.track.push([st.x, st.z, st.y, st.id, x, z, r.viewYaw, r.assist, gap])
          if (st.x > 16 && r.assist < 0.001) break
        }
        return window.track.at(-1)
      })
      if (capture && !startUnder) await snap('游洞' + i + '.png')
      if (t[0] > bridgeX + 13.2 && t[7] < 0.001) break
    }
    await p.keyboard.up(key)
    await p.keyboard.up('Shift')
    const row = await p.evaluate(async () => {
      const w = meadow,
        l = window.track.length,
        t = window.track.at(-1)
      w.tape.stop(false)
      w.tape.play()
      let replay = 0
      for (const v of window.track) {
        w.step(6)
        const s = w.kit.st
        replay = Math.max(replay, Math.hypot(v[0] - s.x, v[1] - s.z, v[2] - s.y))
        if (v[3] !== s.id) replay = Infinity
      }
      w.tape.stop(false)
      return {
        replay,
        n: l,
        minClearance: Math.min(...window.track.map(q => q[8])),
        drift: Math.max(...window.track.map(q => Math.abs(q[1] - t[1]))),
        command: Math.max(...window.track.map(q => Math.hypot(q[4] - 1, q[5]))),
        last: t,
        assist: [Math.min(...window.track.map(q => q[7])), Math.max(...window.track.map(q => q[7]))]
      }
    })
    rows.push({ startUnder, ...row })
    console.log(rows.at(-1))
  }
  fs.writeFileSync(process.argv[2] || folder + '/游洞按键.json', JSON.stringify(rows, null, 2) + '\n')
  assert.equal(errors.length + remote.length, 0)
  for (const r of rows) {
    assert(r.command < 1e-4 && r.drift < 0.035 && r.replay < 1e-5)
    assert(r.minClearance > 1.3)
    assert(r.assist[0] < 0.01 && r.assist[1] > 0.9 && r.last[0] > bridgeX + 10.2)
  }
} finally {
  await b.close()
}
