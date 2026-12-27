import { artPath } from '#tools/lib/artwork.mjs'
// Generate the launch photo from the same offline runtime as the game.
import assert from 'node:assert/strict'
import { open } from '#tools/qa/browser.mjs'
const { p, b, errors, remote } = await open({ width: 1984, height: 874, query: 'test=1&sync=1&clean=1' })
try {
  const view = [-15.5, 22.29, -58, -48, 11, 7.45, 0.21, -0.184, 162]
  await p.addStyleTag({ content: '#banner,#hud,#transport{display:none!important}' })
  await p.evaluate(([x, z, turn, yaw, angle, distance, pan, shift, tick]) => {
    const w = window.meadow,
      { kit: k, rig: r } = w,
      rad = Math.PI / 180
    // Always the same clear summer noon. The page itself opens with all of it flowing.
    w.env.air.reset({ preset: '晴夏', cycle: false, season: '随天气', time: '随天气' })
    k.reset({ x, z, yaw: rad * turn })
    w.ui.buddy('头顶')
    r.yaw = yaw * rad
    r.angle = angle * rad
    r.zoom = distance
    r.pan = pan
    r.tx = innerWidth * shift
    w.step(tick, {})
    w.flush()
  }, view)
  await p.screenshot({ path: artPath('home', '小岛'), type: 'jpeg', quality: 95 })
  assert.deepEqual([...errors, ...remote], [])
} finally {
  await b.close()
}
