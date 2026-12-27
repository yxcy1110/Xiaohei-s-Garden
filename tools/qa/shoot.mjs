import { screenshot } from '#tools/qa/evidence.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { open } from './browser.mjs'
import { report, isMain, json } from '#tools/lib/paths.mjs'
export async function shoot(
  rows,
  {
    width = 970,
    height = 710,
    dir = report('screens', 'scenarios'),
    query = 'test=1&sync=1',
    log = false
  } = {}
) {
  fs.mkdirSync(dir, { recursive: true })
  const { p, b, errors, remote } = await open({ width, height, query, log })
  try {
    // A row names its sky and nothing else. Season and hour go with that sky.
    await p.evaluate(() =>
      window.meadow.env.air.change({ cycle: false, season: '随天气', time: '随天气' }, true)
    )
    for (const [name, s] of rows) {
      const row = await p.evaluate(opts => {
        const w = window.meadow,
          k = w.kit,
          d = k.d,
          rig = w.rig
        if (opts.reset != null) {
          k.reset(opts.reset)
          rig.reset()
          w.fx.clear?.()
        }
        if (opts.friend) {
          w.ui.buddy(opts.friend)
          w.ui.say('')
        }
        if (opts.sky != null) w.env.air.change({ preset: opts.sky }, true)
        if (opts.style != null) w.setStyle(opts.style)
        if (opts.physics != null) k.s.toggle(opts.physics)
        if (opts.mood) d.mood.set(opts.mood)
        for (const [n, yaw, r, act] of opts.steps || []) {
          if (act) d.request(act)
          const a = ((yaw || 0) * Math.PI) / 180
          w.step(n, yaw == null ? {} : { x: Math.sin(a), z: Math.cos(a), fast: r === 1, slow: r === -1 })
        }
        if (opts.view) {
          const [az, el, r, pan = 0, abs = false] = opts.view
          rig.yaw = (az * Math.PI) / 180 + (abs ? 0 : d.a)
          rig.angle = (el * Math.PI) / 180
          rig.zoom = r
          rig.pan = pan
        }
        document.getElementById('hud').style.display = opts.hud ? '' : 'none'
        w.flush()
        if (!opts.hud) document.getElementById('banner')?.replaceChildren()
        const { p, t, id } = k.st
        return [
          id,
          +t.toFixed(1),
          d.mood.focus.focus,
          ...['gaze.x', 'gaze.y', 'eyes.blink', 'head.turn'].map(key => Math.round(p[key])),
          w.renderer.info.render.triangles,
          w.renderer.info.render.calls
        ]
      }, s)
      console.log(name, ...row)
      await screenshot(p, { path: path.join(dir, name + '.png') })
    }
    if (errors.length || remote.length) throw Error(JSON.stringify({ errors, remote }))
  } finally {
    await b.close()
  }
}

if (isMain(import.meta.url))
  await shoot(json(process.argv[2] || 'tests/fixtures/cameras.json'), { width: 1344, height: 896 })
