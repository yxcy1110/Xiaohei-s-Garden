// Plain bones owe the solver its load until somebody asks for it. Whoever asks
// must get what a full step would have left there, bit by bit.
import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, sample } from '#animation/motion.mjs'
import { gripSpot } from '#character/interaction/takes.mjs'
import { captureDynamics, restoreDynamics } from '#character/playback/checkpoint.mjs'
import { WorldCat } from '#character/physics/world-cat.mjs'
import { pack, unpack } from '#game/replay/pack.mjs'
import { gameLibrary } from '#tools/build/content.mjs'
import { K, r, rest } from '#tests/support/character.mjs'

const lib = gameLibrary(),
  clips = ['行走', '疾跑', '跳跃', '引金', '站立', '游泳']
const pose = (id, t, extra) => {
  const clip = lib[id]
  r.pose({ ...sample(clip, t % (clip.end + 1)), ...extra })
}
function bones() {
  const s = new WorldCat(r, rest)
  s.toggle(false)
  s.mix = 0
  s.seek()
  return s
}
const warped = b => (from, to) => b.warp(from, to, from === b.rig.xPose ? b.nodeFeet : b.controlFeet)
// The step as it was: everything is worked out again, wanted or not.
function eager() {
  const s = bones()
  s.body.shift = warped(s.body)
  s.follow = function () {
    this.retarget(false)
    this.moving = this.tracking = false
    this.p.set(this.goal)
    this.off.fill(0)
    this.vel.fill(0)
    this.strain = 0
  }
  return s
}
const bits = a => new Uint8Array(a.buffer, a.byteOffset, a.byteLength)
function equal(a, b, what) {
  if (!Buffer.from(bits(a)).equals(bits(b))) assert.fail(what)
}
const text = v => JSON.stringify(v, (k, x) => (Object.is(x, -0) ? '-0' : x))
const nodes = ['p', 'goal', 'off', 'vel', 'velTarget', 'prev', 'start', 'grab']
const owed = ['mass', 'sole', 'contact', 'speed', 'rest', 'poseVolumes']
// Reading the owed fields would not pay for them. Only `poseV` does that.
function same(a, b, what, all) {
  for (const k of nodes) equal(a[k], b[k], what + ' ' + k)
  for (const k of ['xPose', 'cPose']) equal(a.rig[k], b.rig[k], what + ' ' + k)
  const words = s => [s.mix, s.enabled, s.active, s.moving, s.tracking, s.strain, s.failed, s.state()]
  assert.equal(text(words(a)), text(words(b)), what)
  if (!all) return
  assert.equal(text(captureDynamics(a)), text(captureDynamics(b)), what + ' 存档')
  assert.ok(!a.load.due, what)
  for (const k of owed) equal(a[k], b[k], what + ' ' + k)
  equal(floor(a), floor(b), what + ' 接地')
}
// Pressed down, and unevenly so. Each row of the band has something to lift.
const uneven = s => s.goal.map((v, i) => (i % 3 === 1 ? v - 0.16 + 0.09 * Math.sin(i * 0.713) : v))
function floor(s) {
  const x = uneven(s)
  s.ground.solve(x, s.goal, s.mass)
  return x
}
// From the asset itself, without any of the tables of the solver.
function check(s) {
  const { xPose: g, p } = s.rig,
    tail = s.detached,
    at = i => [g[3 * i], g[3 * i + 1], g[3 * i + 2]]
  let sum = 0
  K.tets.forEach((t, l) => {
    const [a, b, c, d] = t.map(at),
      [u, v, w] = [b, c, d].map(q => q.map((x, k) => x - a[k]))
    const V =
      u[0] * (v[1] * w[2] - v[2] * w[1]) +
      u[1] * (v[2] * w[0] - v[0] * w[2]) +
      u[2] * (v[0] * w[1] - v[1] * w[0])
    if (!t.some(i => tail?.nodes[i])) sum += V
    const limit = Math.min(1.95 * s.vol[l], Math.max(0.35 * s.vol[l], V))
    assert.equal(s.poseVolumes[l], Math.fround(limit), '体积 ' + l)
  })
  assert.equal(s.poseV, sum)
  K.edges.forEach(([i, j], l) => {
    const a = at(i),
      b = at(j)
    const d = Math.sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 + (b[2] - a[2]) ** 2)
    assert.equal(s.rest[l], Math.fround(d), '边 ' + l)
  })
  const paws = ['FL', 'FR', 'HL', 'HR']
  for (let i = 0; i < s.n; i++) {
    if (tail?.nodes[i]) continue
    const leg = r.states[s.kind[i] - 5],
      low = Math.min(1, Math.max(0, 1 - at(i)[1] / 0.185))
    if (leg) assert.equal(leg.id, paws[s.kind[i] - 5])
    const load = leg && !leg.fk ? Math.max(leg.weight, p[leg.id + '.stance'] * 0.01) * low * low : 0
    assert.equal(s.contact[i], Math.fround(load), '承重 ' + i)
  }
  const all = K.nodes.some((q, i) => q[1] > 0.47 && at(i)[1] < 0.21 && !tail?.nodes[i])
  return { all, rows: checkFloor(s, all) }
}
// Every row of the surface, near the ground or not.
function checkFloor(s, all) {
  const { cPose: c } = s.rig,
    tail = s.detached,
    rows = []
  for (let i = 0; i < rest.length / 3; i++) {
    if ((!all && rest[3 * i + 1] >= 0.54) || tail?.render[i]) continue
    let h = 0
    for (let j = K.renderOffsets[i]; j < K.renderOffsets[i + 1]; j++)
      h += K.renderWeights[j] * c[3 * K.renderColumns[j] + 1]
    if (h < (s.active ? 0.145 : 0.065)) rows.push([h, i])
  }
  rows.sort((a, b) => a[0] - b[0])
  const x = uneven(s)
  for (const [h, i] of rows) {
    const terms = new Map()
    for (let j = K.renderOffsets[i]; j < K.renderOffsets[i + 1]; j++) {
      const id = K.renderColumns[j]
      K.bindIds[id].forEach((n, k) => terms.set(n, (terms.get(n) ?? 0) + K.renderWeights[j] * K.bindW[id][k]))
    }
    let gap = h,
      den = 0
    for (const [n, w] of terms) {
      gap += w * (x[3 * n + 1] - s.goal[3 * n + 1])
      den += s.mass[n] * w * w
    }
    if (gap >= -1e-9) continue
    const push = -gap / (den + 1e-12)
    for (const [n, w] of terms) x[3 * n + 1] += s.mass[n] * w * push
  }
  equal(floor(s), x, '接地行')
  return rows.length
}

test('骨骼步只跟随姿势，开关、抓放、存取之后与每步全量重算逐位相同', () => {
  const a = bones(),
    b = eager()
  const both = f => [f(a), f(b)]
  const tip = K.controls[K.regions.tail.at(-1)]
  const flip = on => both(s => s.toggle(on))
  let saved
  const plan = {
    40: () => flip(true),
    // Off again before it has faded in, and back before it has faded out.
    44: () => flip(false),
    50: () => flip(true),
    51: () => flip(false),
    90: () => both(s => (s.toggle(true), s.at(gripSpot))),
    // The switch goes off and on under the hand, which then takes hold again.
    110: () => both(s => (s.toggle(false), s.toggle(true), s.at(gripSpot))),
    // Thrown, not just dropped.
    125: () => both(s => (s.body.v.set(0.9, 1.1, -0.5), (s.body.vy = 1.1), s.release())),
    // Still falling.
    130: () => flip(false),
    175: () => both(s => (s.toggle(true), s.at(tip, false))),
    195: () => both(s => (s.release(), s.toggle(false))),
    225: () => (saved = both(s => captureDynamics(s))),
    240: () => both(s => s.sync()),
    // Each one takes up what the other has written.
    250: () => both(s => restoreDynamics(s, structuredClone(saved[s === a ? 1 : 0]))),
    // A check may hold a node without the solver.
    270: () => {
      both(s => s.hold(500))
      assert.ok(!a.load.due, '先按住才补算，会盖掉加宽的接地带')
    },
    276: () => both(s => s.release()),
    290: () => [true, false, true].forEach(flip),
    310: () => both(s => (s.toggle(false), (s.mix = 0))),
    330: () => both(s => s.seek())
  }
  let due = 0,
    aside = 0
  for (let i = 0; i < 360; i++) {
    // The last sixth keeps the tail in the solver.
    pose(clips[Math.floor(i / 60)], i * 0.2, i >= 300 ? { 'tail.unit': 0 } : null)
    const what = '第 ' + i + ' 步'
    if (plan[i]) {
      plan[i]()
      same(a, b, what + ' 操作后', true)
    }
    if (a.active) both(s => s.pull(0.3 * Math.sin(i / 9), 0.8, 0.2))
    both(s => s.tick(true))
    due += a.load.due
    // Set down somewhere else, the kitten stays off its own centre.
    aside += a.load.due && a.body.offset.length() > 0.01
    same(a, b, what, i % 37 === 0)
  }
  assert.ok(due > 150 && aside > 30, '没有走到要查的状态 ' + [due, aside])
})

test('纯骨骼一步也不碰体积、边和接地行，重新开启时只补一次', () => {
  const s = bones(),
    { prepare } = s.ground
  let n = 0
  s.ground.prepare = (...args) => {
    n++
    prepare(...args)
  }
  for (let i = 0; i < 60; i++) {
    pose('行走', i * 0.2)
    s.tick(true)
  }
  assert.deepEqual([n, s.load.due], [0, true])
  // Neither do the readers that a page has at every frame.
  s.state()
  s.volume()
  s.skin(rest.slice())
  assert.equal(n, 0)
  s.toggle(true)
  s.toggle(false)
  s.toggle(true)
  assert.deepEqual([n, s.load.due], [1, false])
  s.tick(true)
  assert.equal(n, 2)
})

test('补算用的是停下时的姿势，骨骼已经摆到下一个也不混用', () => {
  const s = bones()
  for (const [id, t, extra] of [
    ['行走', 3],
    ['疾跑', 6],
    ['引金', 20],
    ['跳跃', 14],
    ['站立', 0, { 'travel.bank': 180 }],
    ['行走', 9, { 'tail.unit': 0 }]
  ]) {
    pose(id, t, extra)
    s.tick(true)
    assert.ok(s.load.due)
    const { mass } = s,
      expected = mass.slice()
    expected.set(s.detached?.inv ?? s.body.inv)
    // Four other paws, a firm head and the other tail.
    r.p = { ...r.p, 'head.firm': 77, 'tail.unit': 1 - r.p['tail.unit'] }
    const { states } = r
    r.states = states.map(q => ({ ...q, fk: !q.fk, weight: 0.5 }))
    s.toggle(true)
    r.states = states
    pose(id, t, extra)
    equal(mass, expected, id + ' 质量')
    const { all, rows } = check(s)
    if (id !== '跳跃') assert.ok(rows > 100, id + ' ' + rows)
    assert.equal(all, extra?.['travel.bank'] === 180, id)
    s.toggle(false)
    s.mix = 0
  }
})

test('存档里的字段、顺序和体积总和不变，也不带出欠账', () => {
  const a = bones(),
    b = eager()
  for (let i = 0; i < 12; i++) {
    pose('疾跑', i * 0.4)
    a.tick(true)
    b.tick(true)
  }
  assert.ok(a.load.due)
  const [one, two] = [a, b].map(s => captureDynamics(s))
  assert.equal(text(one), text(two))
  assert.ok(one.sim.poseV > 0 && !('due' in one.sim) && !('load' in one.sim))
  // The number in the file wins over the one from the pose, as before.
  restoreDynamics(a, { ...one, sim: { ...one.sim, poseV: 1.25 } })
  assert.equal(a.poseV, 1.25)
  a.tick(true)
  assert.equal(a.poseV, (b.tick(true), b.poseV))
})

test('欠账时写入或反复存取体积总和，后写的有效，之后每步照旧', () => {
  const a = bones(),
    b = eager(),
    both = f => [f(a), f(b)]
  a.body.offset.set(0.31, 0, -0.2)
  b.body.offset.copy(a.body.offset)
  let i = 0
  const step = (n = 1) => {
    while (n--) {
      pose('行走', i++ * 0.2)
      both(s => s.tick(true))
    }
  }
  step(5)
  assert.ok(a.load.due)
  both(s => (s.poseV = 1.25))
  assert.deepEqual([a.poseV, a.load.due], [1.25, false])
  same(a, b, '写入后', true)
  step()
  assert.notEqual(a.poseV, 1.25)
  // Only one of the two is saved, over and over. It must not show.
  for (let n = 0; n < 12; n++) {
    step()
    const once = text(captureDynamics(a))
    assert.equal(text(captureDynamics(a)), once)
    same(a, b, '重复存档 ' + n)
  }
  // Through a file, onto a kitten that still owes for a later pose. Twice.
  const files = both(s => JSON.stringify(pack(captureDynamics(s))))
  assert.equal(...files)
  const [p, at] = [r.p, i]
  for (let n = 0; n < 2; n++) {
    step(7)
    assert.ok(a.load.due)
    r.pose(p)
    both(s => restoreDynamics(s, unpack(JSON.parse(files[0]))))
    assert.equal(text(captureDynamics(a)), text(unpack(JSON.parse(files[0]))))
    same(a, b, '还原 ' + n, true)
  }
  // A bookmark from before the sum was kept. The page clears what it lacks.
  const old = unpack(JSON.parse(files[0]))
  delete old.sim.poseV
  i = at
  step(3)
  r.pose(p)
  both(s => ((s.poseV = undefined), restoreDynamics(s, structuredClone(old))))
  assert.ok(a.poseV > 0)
  same(a, b, '旧档', true)
  step(4)
  same(a, b, '旧档之后', true)
})

test('放到别处以后，静止的身体只做平移，与整套变形逐位相同', () => {
  const s = bones(),
    { body: b, rig: f } = s,
    full = warped(b),
    { shift } = b
  let used = 0
  b.shift = (from, to) => {
    used++
    shift.call(b, from, to)
    const out = to.slice()
    full(from, out)
    equal(to, out, '平移')
  }
  const poses = [
    ...clips.flatMap(id => [2, 11, 23].map(t => ({ ...sample(lib[id], t % lib[id].end) }))),
    { ...sample(lib.站立, 0), 'travel.bank': 180 },
    { ...sample(lib.行走, 5), 'travel.bank': -97, 'travel.height': 0.4 },
    { ...sample(lib.疾跑, 5), 'tail.unit': 0 },
    // The plain rig of the editor, with either tail.
    { ...defaults },
    { ...defaults, 'tail.unit': 1 }
  ]
  const places = [
    [0.392, -0.277],
    [-3.1, 0],
    [-0, 1e-9],
    [2 / 3, 41.7]
  ]
  let plain = 0
  for (const p of poses) {
    r.pose(p)
    plain += !r.active18
    for (const [x, z] of places)
      for (const mix of [0, 0.5, 1]) {
        b.reset()
        b.offset.set(x, 0, z)
        used = 0
        b.transform(mix)
        const swings = b.dangling || b.k
        assert.equal(used, swings ? 0 : 2, [x, z, mix].join(' '))
        assert.ok(b.applied && f.cPose.every(Number.isFinite))
      }
  }
  assert.equal(plain, 2)
  // Anything more than a move has to go through the deformation.
  // Each case has one reason only, so that no other check covers for it.
  for (const [what, moves, swing, set] of [
    ['压低', 0, 0, () => (b.h = -0.05)],
    ['拉长', 0, 0, () => ((b.h = 0.3), (b.stretch = 0.02))],
    ['悬空', 0, 100, () => ((b.h = 0.3), b.swing.set(0.02, 0, -0.01))],
    ['摆动', 0, 0, () => ((b.h = 0.3), b.tilt.set(0.1, 0, 0))],
    ['极小的转动', 0, 0, () => ((b.h = 0.3), b.tilt.set(0, 0, 1e-7))],
    ['只是抬高', 2, 0, () => (b.h = 0.3)]
  ]) {
    r.pose({ ...sample(lib.站立, 0), 'touch.swing': swing })
    b.reset()
    b.offset.set(0.392, 0, -0.277)
    set()
    used = 0
    b.transform(1)
    assert.equal(used, moves, what)
    assert.equal(!!b.dangling, !!swing, what)
  }
  // Coordinates that meet the centre, signed zeros and the smallest numbers.
  b.reset()
  const { c } = b
  const odd = Float64Array.from([-0, 0, c.x, c.y, c.z, -c.x, -c.y, -c.z, 5e-324, -5e-324, 1e-17, -1e-17, 1e9])
  const rows = Float64Array.from(
    { length: odd.length * 3 * 3 },
    (_, i) => odd[(i + Math.floor(i / 3)) % odd.length]
  )
  for (const [x, z] of places)
    for (const y of [0, -0, 0.013]) {
      b.offset.set(x, y, z)
      b.pivot.copy(c)
      b.pivot.y += y
      const out = rows.slice()
      b.shift(rows, out)
    }
})

test('脚底停在接地带边缘时，按控制点筛选不少一行', () => {
  const s = bones(),
    { cPose: c } = s.rig
  pose('站立', 0)
  s.tick(true)
  const y = c.slice()
  for (const [held, lifts] of [
    [false, [0.03, 0.055, 0.0648]],
    [true, [0.12, 0.1448]]
  ])
    for (const lift of lifts) {
      for (let i = 1; i < c.length; i += 3) c[i] = y[i] + lift
      s.active = held
      s.ground.prepare(c, held)
      const rows = checkFloor(s, held)
      assert.ok(rows > 40, lift + ' ' + rows)
    }
  for (let i = 1; i < c.length; i += 3) c[i] = y[i] + 0.2
  s.ground.prepare(c, true)
  assert.equal(checkFloor(s, true), 0)
})
