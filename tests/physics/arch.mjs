import { report as resultPath, mkdir } from '#tools/lib/paths.mjs'
const folder = mkdir(resultPath('physics'))
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { Replay } from '#game/replay/replay.mjs'
import { Kit } from '#game/simulation.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { K, rest, idx, inverses, out, V, cross } from '#tests/support/character.mjs'
import { lib } from '#tests/support/traverse.mjs'
import { signedVolume } from '#character/mesh/measure.mjs'
import { nearestVertex } from '#character/interaction/grip.mjs'
import { bridgeX, bridgeZ, bridgeHalf, water, unit } from '#game/world/terrain/terrain.mjs'
import { spanOpening } from '#game/world/bridge/span.mjs'
import { Environment } from '#game/world/environment.mjs'
import { stage } from '#tests/support/geometry.mjs'
const noop = () => {},
  bind = nearestVertex(rest, [0, 1.85, -0.35])
const clock = { reset: noop, yaw: Math.PI / 2, angle: 0.22, zoom: 10.9, pan: 0 }
globalThis.requestAnimationFrame = f => setImmediate(f)
const solid = stage(),
  summary = []
for (const [where, y, off, drag] of [
  ['桥面', 4.5, 0, 0.13],
  ['桥洞', -0.28, 0, 0.13],
  ['近拱脚', -0.29, 3.36, 0.82],
  ['近另一拱脚', -0.29, -3.51, -0.82]
]) {
  if (process.argv.includes('--trace') && where !== '近拱脚') continue
  const k = new Kit(new Rig(K, inverses), rest, lib, { solid }),
    s = k.s,
    d = k.d
  k.environment = new Environment()
  const w = {
    kit: k,
    rig: { ...clock },
    input: { clear: noop },
    ui: { close: noop, say: noop, moodIcon: noop, refresh: noop },
    flush: noop,
    fx: { mark: noop }
  }
  const tape = new Replay(w)
  k.reset({ x: bridgeX, z: bridgeZ + off, y, yaw: Math.PI / 2 })
  tape.record()
  const initial = tape.run.start
  const row = {
    where,
    base: initial.y,
    vol: 0,
    hits: 0,
    flips: 0,
    highest: 0,
    maxLevel: -10,
    minLevel: 10,
    roof: 0,
    replay: 0
  }
  const sample = () => [...k.g.o.toArray(), s.body.h, k.st.t, k.st.x, k.st.y, k.st.z, ...k.g.q.toArray()]
  const ref = [],
    actors = []
  const vec = k.g.o.clone()
  for (let j = 0; j < 348; j++) {
    if (j === 48) k.attach(bind, true)
    if (j >= 48 && j < 129) {
      const a = Math.sin(Math.min(1, (j - 48) / 56) * Math.PI * 0.5)
      k.pull(-drag * a, 1.68 * a, 0.062 * a)
    }
    if (j === 129) k.release()
    if (j === 265) d.point(bridgeX + 1.26, bridgeZ + off, false, y)
    tape.tick({ x: 0, z: 0, cam: 1.57, fast: false })
    k.skin(out)
    ref.push(sample())
    actors.push(k.st.id)
    row.vol = Math.max(row.vol, Math.abs(signedVolume(out, idx) / V - 1) * 100)
    row.hits += cross(out).length
    row.flips += s.volume().flipped
    row.highest = Math.max(row.highest, s.body.h)
    row.maxLevel = Math.max(row.maxLevel, k.st.y)
    row.minLevel = Math.min(row.minLevel, k.st.y)
    let minimum = 10,
      max = -10
    if (y < 0)
      for (let i = 0; i < out.length; i += 3) {
        if (out[i + 1] < 1.32) continue
        k.g.toWorld(vec.fromArray(out, i))
        if (Math.abs(vec.x - bridgeX) >= bridgeHalf || vec.y <= water) continue
        const bad = Math.abs(vec.z - bridgeZ) - spanOpening(vec.y * unit) / unit
        const height =
          water + (12.08 * Math.sqrt(Math.max(0, 1 - (((vec.z - bridgeZ) * unit) / 22) ** 2))) / unit
        minimum = Math.min(minimum, height - vec.y)
        max = Math.max(max, vec.y)
        if (bad > 0 || vec.y * unit > 11.8) row.roof++
      }
    if (process.argv.includes('--trace') && j % 14 === 0)
      console.log(
        j,
        ...[
          d.z - bridgeZ,
          k.st.y,
          d.basis,
          k.g.raise,
          s.body.h,
          s.body.low,
          s.body.grab?.ceiling || 0,
          s.body.grab?.target.y || 0,
          s.body.vy,
          max,
          minimum,
          s.body.override ? 1 : 0
        ].map(v => +v.toFixed(3))
      )
  }
  tape.stop(false)
  row.end = actors.at(-1)
  row.drop = Math.abs(s.body.h - s.body.low)
  row.override = s.body.override
  tape.play()
  for (let i = 0; i < ref.length; i++) {
    tape.tick({})
    k.skin(out)
    row.replay = Math.max(row.replay, ...sample().map((v, j) => Math.abs(v - ref[i][j])))
    if (actors[i] !== k.st.id) row.different = i
  }
  summary.push(row)
  console.log(JSON.stringify(row))
}
fs.writeFileSync(process.argv[2] || folder + '/拱下提放.json', JSON.stringify(summary, null, 2) + '\n')
for (const r of summary) {
  assert(!r.flips && !r.hits && r.vol < 2.5)
  assert(r.base > 1 ? r.minLevel > 3.7 : r.maxLevel < 0.23)
  assert(!r.roof && r.highest > 0.19 && r.drop < 0.12 && !r.override)
  assert(r.replay < 1e-6 && r.different == null)
}
