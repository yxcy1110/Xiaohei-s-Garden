// Sweep actual visible vertices. Use independent world-space distances for
// yarn and the oriented contact ellipsoid for the companion. The closest
// vertex must belong to the right forepad in the original bind.
import assert from 'node:assert/strict'
import { Vector3 } from '#three/three.module.js'
import { Kit } from '#game/simulation.mjs'
import { Environment } from '#game/world/environment.mjs'
import { height, locales } from '#game/world/terrain/terrain.mjs'
import { ballRadius } from '#game/life/toys.mjs'
import { r, rest, out } from '#tests/support/character.mjs'
import { lib } from '#tests/support/traverse.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { proximity } from '#tests/support/companion-probe.mjs'
import { report, writeJson } from '#tools/lib/paths.mjs'

const solid = stage(),
  v = new Vector3()
const all = process.argv.includes('--all')
const rows = []
const round = n => +n.toFixed(5)
const file =
  process.argv[2] && !process.argv[2].startsWith('--')
    ? process.argv[2]
    : report('physics', all ? 'swat-all.json' : 'swat.json')
function yarn(k, b) {
  k.skin(out)
  let min = Infinity,
    vertex = -1
  for (let i = 0; i < out.length; i += 3) {
    const d = k.g.toWorld(v.fromArray(out, i)).distanceToSquared(b)
    if (d < min) {
      min = d
      vertex = i / 3
    }
  }
  return [ballRadius - Math.sqrt(min), vertex]
}
// The approach succeeds from both of these invitation poses. One
// needs a shorter reach uphill. The other lacks an outbound lane.
const corners = [
  { name: '清泉陡坡', x: 24.28374, z: -2.79924, yaw: 2.22632, bx: 26.32232, bz: -3.55617 },
  { name: '桌椅间隙', x: 4.88415, z: -20.11406, yaw: -2.56035, bx: 4.50082, bz: -21.44094, move: true }
]
function check(k, id, i, physics) {
  const env = k.environment,
    { life } = env
  life.reset()
  k.d.time = k.d.total = 0
  k.reset(i)
  for (let j = 0; j < 25; j++) k.tick({})
  if (i.name) {
    const b = env.buddy
    const base = height(i.bx, i.bz, k.d.basis)
    Object.assign(b, {
      x: i.bx,
      z: i.bz,
      base,
      y: base + 0.278,
      side: -1,
      stay: 0.9,
      flight: null,
      state: '落地',
      visible: 1,
      delay: 3
    })
  }
  life.command(id, k)
  const q = life.q,
    ball = id === '传球',
    expected = ball ? 11 : 10
  const row = { start: i.name ?? locales[i].name, physics, id }
  let at = -1,
    peak = -Infinity,
    closed = false,
    opened = false
  for (let j = 0; j < 2200 && q.task; j++) {
    const a = q.task
    const st = k.tick({})
    if (a.stage !== '动作' || st.id !== '拨球') continue
    if (st.t < 5) continue
    const [depth, vertex] = ball ? yarn(k, q.toy) : proximity(k, env.buddy)
    peak = Math.max(peak, depth)
    if (!a.marker) {
      if (env.buddy.blink > 0.9) closed = true
      continue
    }
    if (at === -1) {
      at = j
      Object.assign(row, { frame: round(st.t), gapMm: round(-depth * 160), vertex })
      assert.ok(Math.abs(st.t - expected) < 1e-6, JSON.stringify(row))
      assert.ok(
        vertex >= 0 && rest[vertex * 3] < -0.1 && rest[vertex * 3 + 1] < 0.15 && rest[vertex * 3 + 2] > -0.13,
        JSON.stringify(row)
      )
      if (ball) assert.ok(q.toy.pass)
      else {
        assert.ok(closed && env.buddy.blink > 0.95, JSON.stringify(row))
        assert.equal(env.buddy.flight?.mode, '追随', JSON.stringify(row))
        if (i.name) {
          row.relocated = !!a.moved
          row.distance = Math.hypot(st.x - env.buddy.x, st.z - env.buddy.z)
          assert.equal(row.relocated, !!i.move, JSON.stringify(row))
          if (!i.move) assert.ok(row.distance < 1.14, JSON.stringify(row))
        }
      }
    }
    if (j - at > 18 && env.buddy.blink < 0.4) opened = true
    if (j - at >= 64) break
  }
  row.peakMm = round(160 * peak)
  assert.ok(at >= 0 && (ball || opened), JSON.stringify(row))
  rows.push(row)
  console.log(id, row.start, physics ? '软体' : '骨骼', row.gapMm, row.peakMm)
}
for (const physics of [true, false]) {
  const k = new Kit(r, rest, lib, { physics, solid })
  k.environment = new Environment()
  for (const i of corners) check(k, '玩伴', i, physics)
  for (const i of all ? locales.keys() : [4, 11]) for (const id of ['玩伴', '传球']) check(k, id, i, physics)
}
const worst = Math.max(...rows.map(e => Math.abs(e.gapMm)))
const peak = Math.max(...rows.map(e => e.peakMm))
writeJson(file, { rows, worst, peak })
assert.ok(worst <= 1.92 && peak <= 1.92, JSON.stringify({ worst, peak }))
