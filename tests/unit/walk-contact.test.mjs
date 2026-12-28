import test from 'node:test'
import assert from 'node:assert/strict'
import { rad } from '#core/math.mjs'
import { stagePoint } from '#game/world/terrain/units.mjs'
import { Kit } from '#game/simulation.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { checkMotion } from '#game/movement/library.mjs'
import { signedVolume } from '#character/mesh/measure.mjs'
import { footprint } from '#character/rig/stance.mjs'
import { height } from '#game/world/terrain/terrain.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { r, rest, idx, cross, V } from '#tests/support/character.mjs'
import { lib } from '#tests/support/traverse.mjs'

// A run, a turn and a slow walk leave two right paws on the ground.
// Speeding up again goes through a four-beat walk before the next gallop.
const path = [
  [35, 180],
  [94, 180, 1],
  [35, 37.42],
  [71, 37.42, 1],
  [86, -24.21, -1],
  [120, 57.2, 1],
  [43, 138.08, 0, true]
]
const flat = stagePoint({ x: 6, z: -43, yaw: Math.PI })
const axis = (deg, speed) => ({
  x: Math.sin(deg * rad),
  z: Math.cos(deg * rad),
  fast: speed > 0,
  slow: speed < 0
})
for (const physics of [false, true]) {
  test('四拍换速不拖动承重的前爪，收腿时前腕不穿胸腹 · ' + (physics ? '软体' : '骨骼'), () => {
    const k = new Kit(r, rest, lib, { physics })
    k.reset(flat)
    const out = rest.slice(),
      before = rest.slice()
    let prior = null,
      contact = null,
      checked = false,
      compressed = 0
    for (const [steps, deg, speed, inspect] of path) {
      const keys = axis(deg, speed)
      for (let n = 0; n < steps; n++) {
        const st = k.tick(keys)
        const change = prior?.id === '慢走' && st.id === '行走'
        if (st.id === '慢走' || change || inspect) {
          k.skin(out)
          const centre = k.g.toWorld(footprint(out, k.g.soles.rows[1].ids))
          if (change) {
            assert.ok(prior.p['FR.stance'] >= 99.95 && st.p['FR.stance'] >= 99.95)
            assert.ok(centre.distanceTo(contact) < 0.0001, '同一次落脚保持原来的接地点')
            checked = true
          }
          contact = centre
          if (inspect) {
            assert.equal(cross(out).length, 0, '反向减速第 ' + (n + 1) + ' 步')
            assert.ok(Math.abs(signedVolume(out, idx) / V - 1) < 0.02)
            k.g.skin(k.s, before, false)
            let rise = 0
            for (let i = 1; i < out.length; i += 3) {
              if (rest[i] > 0.55) assert.equal(out[i], before[i])
              rise = Math.max(rise, Math.abs(before[i] - out[i]))
            }
            if (rise > 0) compressed++
            assert.ok(rise <= 0.019)
          }
        }
        prior = st
      }
    }
    assert.ok(checked)
    assert.ok(compressed > 0 && compressed < path.at(-1)[0])
  })
}

// Let go of a sprint and turn again just before it would stop. On this
// stretch of level ground the right forepaw has to support the whole
// changeover, until the left hind paw takes the weight.
for (const [physics, wait] of [
  [false, 49],
  [true, 49],
  [false, 44]
]) {
  test('松开疾跑后再转向，交接中不拖脚，离地时不弹回 · ' + (physics ? '软体 ' : '骨骼 ') + wait, () => {
    const k = new Kit(r, rest, lib, { physics, solid: stage() })
    k.reset({ ...flat, x: flat.x + 1, z: flat.z + 1 })
    const out = rest.slice(),
      toes = k.g.soles.rows
    for (let i = 0; i < 68; i++) k.tick(axis(-151.67))
    for (let i = 0; i < 61; i++) k.tick(axis(167.05, 1))
    assert.equal(k.st.id, '疾跑')
    let before = null,
      at = -1,
      print = null,
      supports = 0,
      off = false
    for (let n = 0; n < wait + 35; n++) {
      const prev = k.st
      const st = k.tick(n < wait ? {} : axis(83.65, 1))
      if (prev.id === '疾跑' && st.id === '行走') at = n
      if (at < 0 || n - at > 40) continue
      k.skin(out)
      assert.equal(cross(out).length, 0)
      const pads = toes.map(({ ids }) => k.g.toWorld(footprint(out, ids))),
        foot = pads[1]
      if (st.p['FR.stance'] >= 99.95) {
        print ??= foot
        supports++
        assert.ok(foot.distanceTo(print) < 0.0001, '支撑脚偏离脚印')
      } else if (st.p['FR.stance'] < 1) off = true
      const gap = Math.min(...pads.map(v => v.y - height(v.x, v.z, st.y)))
      assert.ok(gap < 0.012 && gap > -0.009, '交接时至少有一脚贴地 ' + gap)
      if (before) assert.ok(foot.distanceTo(before) < 0.075, '摆爪不应在淡入结束时跳回')
      before = foot
    }
    assert.ok(at >= 0 && supports >= 19, '整段交接都有支撑')
    assert.ok(off, '后爪着地后前爪如常进入摆动')
  })
}

test('导入的落点可以很远，脚印交接不会把手腕拉到身体之外', () => {
  for (const span of [0.03, 0.08, 0.15, 1, 90]) {
    const walk = structuredClone(lib.行走)
    walk.contacts['FR.groundX'][0][1] += span
    const clip = checkMotion(lib, '行走', walk)
    const d = new Driver({ ...lib, 行走: clip })
    d.reset(flat)
    for (let i = 0; i < 68; i++) d.step(axis(-151.67))
    for (let i = 0; i < 61; i++) d.step(axis(167.05, 1))
    let down = 0,
      lifted = false
    for (let i = 0; i < 73; i++) {
      const { p } = d.step(i < 49 ? {} : axis(83.65, 1))
      if (d.swap?.held.includes('FR')) down++
      if (down && p['FR.stance'] < 1) lifted = true
      assert.ok(Math.hypot(p['FR.x'], p['FR.z']) < 0.4, '手腕伸展有界')
    }
    assert.ok(down >= 19 && lifted)
    assert.deepEqual(clip.contacts, walk.contacts)
  }
})

test('坡上疾跑减速，摆爪经过旧脚印时后脚不突然卸力', () => {
  const k = new Kit(r, rest, lib, { physics: false })
  k.reset(stagePoint({ x: -41, z: 63, yaw: -1.73 }))
  for (let i = 0; i < 55; i++) k.tick(axis(-99.12))
  for (let i = 0; i < 73; i++) k.tick(axis(-99.12, 1))
  const out = rest.slice(),
    { ids } = k.g.soles.rows[2]
  let prior = null,
    previous = 100,
    free = false,
    down = false
  for (let i = 0; i < 64; i++) {
    const st = k.tick(axis(-99.12, -1))
    if (st.id !== '慢走') continue
    const load = st.p['HL.stance']
    if (!prior) assert.ok(load > 90, '慢走接过后足的重量')
    if (!free) {
      assert.ok(load <= previous && previous - load < 25, '旧支撑应连续退让')
      if (load < 1) free = true
    } else if (load > 99.95) down = true
    k.skin(out)
    const foot = k.g.toWorld(footprint(out, ids))
    if (prior) assert.ok(foot.distanceTo(prior) < 0.1, '后脚摆动连续')
    prior = foot
    previous = load
  }
  assert.ok(free && down, '先卸力，再接地')
})

test('疾跑急转后颈不折穿，保持脸型和脚掌接触', () => {
  const k = new Kit(r, rest, lib, { physics: false })
  k.reset(flat)
  const out = rest.slice(),
    raw = rest.slice()
  for (const [n, angle, speed] of [
    [76, -139.72827],
    [91, -139.72827, 1],
    [36, -139.72827, -1],
    [132, -127.57399, 1]
  ]) {
    const key = axis(angle, speed)
    for (let i = 0; i < n; i++) k.tick(key)
  }
  assert.equal(k.st.id, '疾跑')
  function checkSkin(label) {
    k.skin(out)
    k.g.skin(k.s, raw, false)
    assert.equal(cross(out).length, 0, label)
    let change = 0
    for (let j = 0; j < out.length; j += 3) {
      if (rest[j + 1] <= 0.55) continue
      const d = Math.hypot(out[j] - raw[j], out[j + 1] - raw[j + 1], out[j + 2] - raw[j + 2])
      if (rest[j + 2] > 0) assert.equal(d, 0, '不应影响脸部')
      change = Math.max(change, d)
    }
    assert.ok(change < 0.001, '后颈的变化应局限在一小段折痕')
    for (const { ids } of k.g.soles.rows) assert.deepEqual(footprint(out, ids), footprint(raw, ids))
    return change
  }
  for (let i = 0; i < 45; i++) {
    k.tick(axis(-15.767, -1))
    assert.equal(checkSkin('减速第 ' + (i + 1) + ' 步'), 0, '脊柱已经分散转头的压力')
    if (i === 30) {
      // The new nape weights keep the original turn clear. Recreate a
      // near-fold on the inside of that turn to exercise the fallback.
      // Move one cage point just past its neighbour on the lower ring.
      const { i: j, a, b } = k.g.collar.find(row => row.i === 3 * 152)
      const cage = k.s.rig.cPose
      const original = cage.slice(j, j + 3)
      for (let axis = 0; axis < 3; axis++)
        cage[j + axis] = cage[a + axis] + 0.1 * (cage[a + axis] - cage[b + axis])
      assert.ok(checkSkin('折回的颈环') > 0, '只在几乎折回时调整')
      cage.set(original, j)
    }
  }
  assert.equal(k.st.id, '慢走')
})
