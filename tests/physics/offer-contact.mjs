// Do lips, nose and pad really reach the thing? Measured on the skinned mesh with
// soft physics, on the very step that writes the result down. Distances go from
// the nearest visible vertex to the surface of the thing and do not use the
// table in muzzle.mjs. Everything is thrown by life.offer or falls from the tree.
//   node tests/physics/offer-contact.mjs [out.json] [--kinds=鱼干,落果]
import assert from 'node:assert/strict'
import { Vector3 } from '#three/three.module.js'
import { HZ } from '#core/time.mjs'
import { wrap } from '#core/math.mjs'
import { Kit } from '#game/simulation.mjs'
import { Environment } from '#game/world/environment.mjs'
import { height } from '#game/world/terrain/terrain.mjs'
import { offerSpecs } from '#game/life/offer-kinds.mjs'
import { ballRadius } from '#game/life/toys.mjs'
import { biteAt } from '#game/life/offers.mjs'
import { biteReach } from '#game/life/ball-room.mjs'
import { ahead, faceSpot, gap, heading, reachSpot } from '#game/life/targets.mjs'
import { r, rest, out } from '#tests/support/character.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { gameLibrary } from '#tools/build/content.mjs'
import { report, writeJson } from '#tools/lib/paths.mjs'

const args = process.argv.slice(2),
  file = args.find(v => !v.startsWith('--')) ?? report('physics', 'offer-contact.json'),
  only = args
    .find(v => v.startsWith('--kinds='))
    ?.slice(8)
    .split(',')
const round = n => +n.toFixed(4)
const lib = gameLibrary(),
  k = new Kit(r, rest, lib, { physics: true, solid: stage() })
const env = (k.environment = new Environment()),
  { life } = env,
  v = new Vector3()

// Open lawn, a slope beside the spring, next to a fence, and two places where a
// ball comes to rest a hand's breadth from a post. `delay` is how many steps the
// picture runs behind the controller, 6 is the most there is.
const lawn = { x: -2.5, z: 27, yaw: 0.4 },
  slope = { x: 23.2, z: -4.6, yaw: 0.5 },
  fence = { x: -18.71, z: -15.1, yaw: -1.5 },
  yard = 5,
  pier = 11
const cases = [
  ['鱼干', lawn, 0.4, 2.7, 0],
  ['鱼干', slope, -0.3, 2.5, 6],
  ['纸团', lawn, -0.5, 2.5, 6],
  ['纸团', fence, 0.2, 2.5, 0],
  ['响豆', lawn, 0.3, 2.6, 0],
  ['响豆', slope, 0.2, 2.6, 6],
  ['铜钱', lawn, 0.6, 2.6, 6],
  ['铜钱', fence, -0.2, 2.5, 0],
  ['传球', lawn, 0.3, 2.6, 6],
  ['传球', yard, 0, 2.4, 0],
  ['传球', pier, 0.3, 2.8, 6],
  ['衔回', lawn, -0.4, 2.7, 0],
  ['衔回', yard, -0.3, 2.4, 6],
  ['衔回', pier, 0.3, 2.8, 0],
  ['落果', null, 0, 2.6, 0],
  ['落果', null, 1.5, 2.6, 6],
  // Thrown from afar past the kitten. It turns or runs up and stands off its mark,
  // too close in the first and askew in the second. The neck has to make up for it.
  ['衔回', 0, -2.2, 3.2, 6, true],
  ['衔回', yard, -0.9, 3.2, 6, true]
]
  .map(([kind, where, yaw, range, delay, far = false], n) => [kind, where, yaw, range, delay, n, far])
  .filter(([kind]) => !only || only.includes(kind))

// Nearest vertex to a point, and how far that is from the surface around it.
function nearest(p, radius) {
  k.skin(out)
  let min = Infinity
  for (let i = 0; i < out.length; i += 3) {
    const d = k.g.toWorld(v.fromArray(out, i)).distanceToSquared(p)
    if (d < min) min = d
  }
  return Math.sqrt(min) - radius
}
// The thing as it was one step earlier, before the contact moved or used it.
function body(g) {
  const { kind } = g
  if (kind === '落果') return [{ x: g.x, y: g.y + g.lift + g.r, z: g.z }, g.r]
  const spec = offerSpecs[kind],
    at = kind === '鱼干' ? biteAt(g) : g
  return [
    { x: at.x, y: g.y + g.lift + spec.middle, z: at.z },
    spec.ball ? ballRadius : kind === '铜钱' ? 0.04 : spec.size
  ]
}
const touching = ['闻到跟前', '咬一口', '吃完', '碰一碰', '拨开', '衔起', '拍回']
// A fish takes two bites. New paper is touched twice with care, then swatted.
const times = { 鱼干: 2, 纸团: 3 }
const last = {
  鱼干: '吃完',
  落果: '吃完',
  纸团: '拨开',
  响豆: '闻到跟前',
  铜钱: '闻到跟前',
  传球: '拍回',
  衔回: '衔起'
}
// A reset of the kit empties the yard as well, so the weather and the visit come
// after it. The first two windfalls of an autumn day are always the same.
function arrive(where, n, delay, tree) {
  k.reset(where)
  k.pipe.delay = delay
  env.air.change({ preset: tree ? '金秋' : '晴夏', season: tree ? '秋' : '夏', cycle: false }, true)
  life.begin(visits + n, false)
  life.policy = () => '等候'
  life.q.needs.hunger = 0.6
  for (let i = 0; i < 30; i++) k.tick({})
}
// In some visits the kitten only watches a bean from afar. Not in these two.
const visits = 400
const windfalls = () => life.q.gifts.filter(f => f.source === 'tree' && f.settled)

function run([kind, where, yaw, range, delay, n, far]) {
  const tree = kind === '落果'
  arrive(where ?? lawn, n, delay, tree)
  let g
  if (tree) {
    const { id, ...lying } = windfalls()[n % 2]
    const spot = [range, range + 0.7, range + 1.4]
      .flatMap(reach => [0, 1, 2, 3, 4].map(a => faceSpot(k.d, lying, reach, yaw + a)))
      .find(p => p && reachSpot({ ...p, basis: p.y, trail: k.d.trail }, lying, 1.6))
    arrive(spot, n, delay, true)
    g = windfalls().find(f => f.id === id)
  } else {
    const at = ahead(k.d, k.d.a + yaw, range),
      hand = ahead(k.d, k.d.a + yaw + 1, 5)
    const thrown = far ? { power: 0.6, from: { x: hand.x, y: k.d.basis + 1.9, z: hand.z } } : {}
    g = life.offer(k, { kind, ...at, y: height(at.x, at.z, k.d.basis), yaw: (n * 1.3) % 3, ...thrown })
  }
  assert.ok(g, kind + ' 没有放下')
  life.command('自主', k)
  const { q } = life,
    row = { kind, delay, far, contacts: [], seconds: 0 }
  let seen = q.deedNo,
    over = false
  for (let i = 0; i < 20 * HZ && !over; i++) {
    const before = body(g)
    k.tick({})
    row.seconds = round(i / HZ)
    for (const e of q.deeds) {
      if (e.n <= seen || e.id !== g.id) continue
      seen = e.n
      over ||= e.act === last[kind]
      if (!touching.includes(e.act)) continue
      if (far)
        row.stand = [round(gap(k.d, before[0]) - biteReach), round(wrap(heading(k.d, before[0]) - k.d.a))]
      row.contacts.push({
        act: e.act,
        frame: round(q.task?.frame ?? k.st.t),
        off: round(nearest(...before))
      })
    }
  }
  if (!over) row.stuck = [q.task?.id, q.task?.stage, round(gap(k.d, g)), q.message]
  return row
}

const start = performance.now()
const rows = cases.map(c => {
  const t = performance.now(),
    row = run(c)
  console.log(JSON.stringify(row), Math.round(performance.now() - t), 'ms')
  return row
})
writeJson(file, { rows })
console.log('用时', Math.round(performance.now() - start), 'ms')
// One centimetre is 0.0625. Mouth and pad touch, the nose of a sniff hovers above
// a flat coin. Fur and wool give, so a little overlap is a touch as well.
for (const { kind, delay, contacts, stuck } of rows) {
  const label = kind + ' 延迟 ' + delay + ' ' + JSON.stringify(contacts)
  assert.ok(!stuck && contacts.length === (times[kind] ?? 1), label + ' 没有碰到 ' + stuck)
  assert.equal(contacts.at(-1).act, last[kind], label)
  for (const c of contacts)
    assert.ok(c.off < (c.act === '闻到跟前' ? 0.16 : 0.0625) && c.off > -0.125, label + ' 离得太远或陷进去')
}
const stands = rows.filter(row => row.far).map(row => row.stand)
if (stands.length) {
  assert.ok(
    stands.some(([off]) => off < -0.06) && stands.some(([, angle]) => Math.abs(angle) > 0.08),
    '样本要真的站偏 ' + JSON.stringify(stands)
  )
}
