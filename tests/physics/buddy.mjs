// Headless locomotion and contact audit for the same companion used in WebGL.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { proximity } from '#tests/support/companion-probe.mjs'
import { nearestVertex } from '#character/interaction/grip.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { r, rest } from '#tests/support/character.mjs'
import { lib } from '#tests/support/traverse.mjs'
import { Kit } from '#game/simulation.mjs'
import { Environment } from '#game/world/environment.mjs'
import { crown, changeBuddy, half, companions } from '#game/world/fauna/buddy.mjs'
import {
  height,
  water,
  dist,
  bridgeX,
  bridgeZ,
  bridgeHalf,
  unit,
  deck,
  archHalf
} from '#game/world/terrain/terrain.mjs'
const k = new Kit(r, rest, lib, { solid: stage() }),
  env = (k.environment = new Environment())
const grip = nearestVertex(rest, [0, 1.85, -0.35])
// Approaches either side of a steep shoreline, from the route that
// brought the downhill ear into the companion's arc in the long run.
const bank = z => [
  {
    x: 20.8 - 0.38 * (z + 12.4),
    z,
    yaw: (159 * Math.PI) / 180,
    buddy: [-2.0955, -0.71],
    stay: 0.093,
    bank: true
  },
  [12],
  [68, 159],
  [58]
]
// Short sprints that once drove the cat through a landing friend. Each
// begins with the friend on one flank, then turns or doubles back while it
// is between two hops, with a shore, a wall or a rail close by.
const sprint = (x, z, yaw, buddy, ...legs) => [
  { x, z, yaw, buddy, side: Math.sign(buddy[0]), stay: 0.2, rush: true },
  ...legs
]
// A drink ends, a butterfly crosses the bank and the cat springs after it.
const flutter = (stay, dx, dz) => [
  {
    x: 14.4775,
    z: -0.516,
    yaw: -2.411,
    buddy: [2.07, -0.32],
    side: 1,
    stay: stay + 0.1,
    rush: true,
    fly: {
      x: 10.828 + dx,
      y: 2.315,
      z: 10.064 + dz,
      yaw: -1.104,
      vx: -1.925,
      vz: 0.236,
      speed: 2.154,
      gx: 8.628,
      gy: 1.224,
      gz: 13.301,
      mode: 0,
      perch: -1,
      clock: 3.05,
      hold: 3.51
    }
  },
  [12],
  [200, '追蝶']
]
function placeBuddy(spot) {
  const [l, f] = spot.buddy
  const u = Math.sin(spot.yaw),
    v = Math.cos(spot.yaw)
  const x = spot.x + v * l + u * f,
    z = spot.z - u * l + v * f
  const base = Math.max(water - 0.147, height(x, z, k.d.basis))
  Object.assign(env.buddy, {
    x,
    z,
    base,
    y: base + half,
    side: spot.side ?? -1,
    stay: spot.stay ?? 1.905,
    delay: spot.stay ? 0 : 2,
    wet: base < water,
    state: base < water ? '漂浮' : '落地',
    yaw: spot.stay ? -2.908 : env.buddy.yaw,
    ...(spot.bank || spot.rush ? { flight: null, ready: 0, t: 0.12 } : {}),
    // Set down before the first tick, so skip the usual arrival.
    ...(spot.rush ? { visible: 1, yaw: spot.yaw } : {})
  })
}
const routes = {
  斜岸浅滩: bank(-12.1),
  斜岸水线: bank(-12.29),
  斜岸上坡: bank(-12.405),
  斜岸转弯: bank(-12.56),
  上岸追蝶: flutter(0.18, 0, 0),
  上岸转身追蝶: flutter(0.18, 0, 0.8),
  上岸近处追蝶: flutter(0.14, -0.8, 0),
  桥心折返: sprint(2.2222, 1.2346, -1.06, [2.07, 0.24], [30], [150, 119.27, 1], [240, -0.73, 1]),
  桥上往返: sprint(1.6222, 10.2346, 3.1416, [2.07, 0.24], [30], [110, 180, 1], [130, 0, 1], [200, 180, 1]),
  折返甲: sprint(
    -19.5292,
    -6.5046,
    2.49,
    [-2.026, 0.256],
    [59],
    [170, 18, 1],
    [89, -82, 1],
    [84, 150, 1],
    [148, 21, 1]
  ),
  折返乙: sprint(
    -23.0813,
    -4.2433,
    0.2896,
    [-2.016, 0.139],
    [41],
    [76, -137.3, 1],
    [187, 17.27, 1],
    [119, -147.24, 1],
    [112, 95.9, 1]
  ),
  折返丙: sprint(
    -7.1634,
    8.6201,
    -2.3544,
    [-1.956, -0.087],
    [33],
    [115, -59, 1],
    [93, 169, 1],
    [183, 34, 1],
    [107, -157, 1]
  ),
  折返丁: sprint(
    -7.9607,
    26.9485,
    -1.7397,
    [-2.091, -0.003],
    [22],
    [67, -108],
    [176, 119],
    [176, -35, 1],
    [164, -107]
  ),
  折返戊: sprint(11.3791, 3.512, -2.9813, [2.054, 0.185], [184], [99, -34, 1], [185, -33, 1]),
  急提: [0, [196, '头顶'], [124, '快抓'], [221, '放']],
  提起: [0, [191, '头顶'], [143, '抓'], [372, '放']],
  低拱: [
    { x: bridgeX - 7, z: bridgeZ + 1.2, y: -0.35, yaw: Math.PI / 2 },
    [142, '头顶'],
    [688, 90],
    [214, 91, 1],
    [156]
  ],
  平静: [0, [260], [814, '坐下'], [250, '站立'], [360]],
  陪睡: [0, [93], [560, '入睡'], [529], [257, '睡醒伸腰']],
  井边陪睡: [
    { x: 1.3834, z: -16.2374, yaw: -0.2382, buddy: [-0.528, 1.491] },
    [12],
    [578, '入睡'],
    [423, '睡醒伸腰']
  ],
  院中陪睡: [
    { x: 1.731, z: -14.516, yaw: 0.148, buddy: [-1.078, -1.181] },
    [12],
    [578, '入睡'],
    [423, '睡醒伸腰']
  ],
  椅边进食: [
    { x: 6.97114, z: -20.4259, yaw: -1.57, buddy: [1.895, 0.452], stay: 0.188, side: 1 },
    [45],
    [962, '进食']
  ],
  水边让路: [
    { x: 14.46898, z: -0.55921, yaw: 0.195, buddy: [-2.1, -0.84], stay: 0.18, side: -1 },
    [45],
    [610, '喝水']
  ],
  跟跑: [0, [116], [192, -92, 1], [177, -126, 1], [125, -210, 1], [260], [84, '跳跃'], [197]],
  横转: [0, [109, 21, 1], [81, -93, 1], [82, 83, 1], [145, 0], [141, 180], [177]],
  过桥: [3, [115], [758, 180, 1], [266]],
  戏水: [8, [90], [267, 91, 1], [247, 182, 1], [160]],
  洞底: [{ x: bridgeX - 9, z: bridgeZ, y: -0.35, yaw: Math.PI / 2 }, [89], [976, 90, 1], [95]],
  转跑: [3, [35], [106, 180, 1], [129, 0, 1], [93, 180, 1], [146, 0, 1], [89, 93, 1], [120]],
  回廊: [5, [130], [148, -74], [202, -109, 1], [155, 62, 1], [133, 41], [275]],
  起落: [0, [150, '头顶'], [141, '左翻滚'], [389], [133, '跳跃'], [269], [73, '伴行'], [99]]
}
const names = process.argv.slice(3)
let report = {}
for (const name of names.length ? names : Object.keys(routes)) {
  const [spot, ...parts] = routes[name]
  env.air.reset()
  env.life.reset()
  k.reset(spot)
  changeBuddy(env.buddy, '伴行')
  let topTicks = 0,
    underTicks = 0,
    roof = 0,
    overlap = 0,
    crownDepth = 0,
    hits = 0,
    sleep = 0,
    tick = 0,
    maxStep = 0,
    floor = 0,
    near = 999,
    far = 0,
    clear = 0,
    bad = 0,
    states = {},
    seq = [],
    when = {},
    ground = 0,
    placed = false
  for (const [ticks, a, fast = false] of parts) {
    const angle = typeof a === 'number' ? (a * Math.PI) / 180 : null
    if (
      spot.buddy &&
      !placed &&
      (spot.rush || typeof a === 'number' || a === '入睡' || a === '喝水' || a === '进食')
    ) {
      placeBuddy(spot)
      placed = true
    }
    if (typeof a === 'string') {
      if (companions.includes(a)) changeBuddy(env.buddy, a)
      else if (a === '抓' || a === '快抓') k.attach(grip, true)
      else if (a === '放') k.release()
      else {
        if (a === '追蝶') Object.assign(env.butterflies[4], spot.fly)
        if (a === '喝水' || a === '进食' || a === '追蝶') assert.equal(env.life.command(a, k), true)
        else k.d.request(a)
      }
    }
    for (let i = 0; i < ticks; i++) {
      let b = env.buddy
      const { x, y, z, state, visible } = b
      if (a === '快抓') k.pull(-0.19, Math.min(3.16, i / 10), 0.237)
      if (a === '抓') k.pull(0.25, Math.min(2.6, i / 24), 0.36)
      const st = k.tick(angle == null ? {} : { x: Math.sin(angle), z: Math.cos(angle), fast: !!fast })
      const at = crown(k),
        h = height(b.x, b.z, st.y),
        p = Math.max(water - 0.147, h)
      const d = dist(k.g.o.x - b.x, k.g.o.z - b.z)
      const step = visible ? Math.hypot(b.x - x, b.y - y, b.z - z) : 0
      if (visible && state !== b.state) seq.push([tick, b.state, st.id, Math.round(d * 100)])
      const q = () =>
        [tick, b.state, st.id, st.t, b.flight?.mode, b.flight?.duration, b.t, b.x, b.y, b.z, h, d].map(x =>
          typeof x === 'number' ? +x.toFixed(3) : x
        )
      if (d > far) {
        far = d
        when.far = q()
      }
      if (!b.flight && b.state !== '头顶') {
        if (d < near) {
          near = d
          when.near = q()
        }
        if (b.t > 0.1 && state === b.state) ground = Math.max(ground, dist(b.x - x, b.z - z))
      }
      if (b.state === '头顶') {
        clear = Math.max(clear, Math.abs(at.y - b.base - 0.019))
      }
      if (step > maxStep) {
        maxStep = step
        when.step = q()
      }
      if (p - b.base > floor) {
        floor = p - b.base
        when.floor = q()
      }
      // The cat may already have reached a bank while its companion is
      // still on the span. Test the solid interval between soffit and deck
      // at the companion, independent of the leading actor's elevation.
      if (Math.abs(b.x - bridgeX) < bridgeHalf && Math.abs(b.z - bridgeZ) < archHalf) {
        const apex = water + (12.08 * Math.sqrt(1 - (((b.z - bridgeZ) * unit) / 22) ** 2)) / unit
        const top = b.y + half * b.stretch * 1.13,
          undershoot = deck(b.z) - b.base
        const violation = Math.min(undershoot, top - apex)
        if (violation > roof) {
          roof = violation
          when.roof = [...q(), b.base, deck(b.z), apex, top]
        }
        if (undershoot < 0.003) topTicks++
        else underTicks++
      }
      if (d < 2.6) {
        const [depth, idx] = proximity(k, b)
        if (b.perch > 0.01) {
          if (depth > crownDepth) {
            crownDepth = depth
            when.crown = [...q(), idx]
          }
        } else {
          if (depth > overlap) {
            overlap = depth
            when.hit = [...q(), idx]
          }
          if (depth > 0.012) hits++
        }
      }
      if (b.doze > 0.97) sleep++
      if (!Number.isFinite(d + step + b.stretch + b.yaw + b.blink) || b.stretch < 0.5 || b.stretch > 1.55)
        bad++
      states[b.state] = (states[b.state] || 0) + 1
      tick++
    }
  }
  let b = env.buddy
  const f = n => +n.toFixed(4)
  const data = {
    tick,
    wins: { ...env.life.q.wins },
    states,
    bad,
    topTicks,
    underTicks,
    roof: f(roof),
    sleep,
    overlap: f(overlap),
    hits,
    crownDepth: f(crownDepth),
    hops: b.hops,
    visits: b.visits,
    swims: b.swims,
    missed: b.missed,
    near: f(near),
    far: f(far),
    maxStep: f(maxStep),
    ground: f(ground),
    floor: f(floor),
    seatErr: f(clear)
  }
  console.log(name, JSON.stringify(data))
  report[name] = { ...data, when, seq }
}
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(report, null, 1) + '\n')
for (const [name, q] of Object.entries(report)) {
  assert.equal(q.bad + q.hits + q.missed, 0, name + ' invalid state, missed path or unwanted contact')
  assert.ok(q.maxStep < 0.191 && q.ground < 1e-4 && q.floor < 0.003 && q.roof < 0.003, name + ' trajectory')
  assert.ok(q.far < 5.3 && q.crownDepth < 0.064 && q.seatErr < 1e-4, name + ' offset')
  if (['提起', '急提', '起落'].includes(name)) assert.ok(q.visits >= 2)
  if (name === '过桥') assert.ok(q.topTicks > 0 && !q.underTicks)
  if (name === '洞底' || name === '低拱') assert.ok(q.underTicks > 0 && !q.topTicks)
  if (name.startsWith('斜岸')) assert.ok(q.maxStep < 0.119 && q.hops > 0, name + ' 离岸跟随')
  if (name === '平静') assert.ok(q.visits === 1 && q.states['头顶'] > 370)
  if (name === '井边陪睡' || name === '院中陪睡') {
    assert.ok(q.sleep > 140 && q.hops <= 4 && q.overlap === 0, name + ' ' + JSON.stringify(q))
    assert.ok(
      !q.seq.some(([tick, state, id]) => tick > 315 && id === '熟睡' && state === '腾起'),
      name + ' 睡中重复跳跃'
    )
  }
  if (name === '椅边进食') assert.equal(q.wins.进食, 1, name)
  if (name === '水边让路') assert.equal(q.wins.喝水, 1, name)
  if (name === '陪睡') assert.ok(q.sleep > 610 && q.hops > 0)
  if (['低拱', '洞底', '戏水'].includes(name)) assert.ok(q.swims > 0)
}
