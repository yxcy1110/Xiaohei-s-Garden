// Changing between walk and gallop. The entry phase may only alter the pose:
// travel, heading and speed belong to the steering, and takes from before 0.6
// have to replay as they were.
import test from 'node:test'
import assert from 'node:assert/strict'
import { DT, HZ } from '#core/time.mjs'
import { rad, rot } from '#core/math.mjs'
import { feet, sampleTrack } from '#animation/motion.mjs'
import { footprint, pawRegions } from '#character/rig/stance.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { entryPhase } from '#game/movement/gait-entry.mjs'
import { hub } from '#game/movement/origin.mjs'
import { checkMotion } from '#game/movement/library.mjs'
import { Kit } from '#game/simulation.mjs'
import { height, start } from '#game/world/terrain/terrain.mjs'
import { stagePoint } from '#game/world/terrain/units.mjs'
import { r, rest, cross } from '#tests/support/character.mjs'
import { gameLibrary } from '#tools/build/content.mjs'
import { Vector3 } from '#three/three.module.js'

const lib = gameLibrary()
const flat = stagePoint({ x: 6, z: -43, yaw: Math.PI }),
  slope = stagePoint({ x: -40.85, z: 62.2, yaw: -Math.PI / 2 })
const go = (seconds, deg, fast = false) => ({
  n: Math.round(seconds * HZ),
  axis: { x: Math.sin(deg * rad), z: Math.cos(deg * rad), fast }
})
const stop = seconds => ({ n: Math.round(seconds * HZ), axis: { x: 0, z: 0 } })
const paths = {
  平地走跑走: [flat, go(0.62, 180), go(0.9, 180, true), go(0.6, 180), stop(0.4)],
  反复反打: [flat, go(0.5, 180, true), ...[0, 180, 0, 180].map(a => go(0.72, a, true)), stop(0.5)],
  跑动转弯: [flat, go(0.71, 180), ...[150, 200, 165, 215].map(a => go(0.3, a, true)), go(0.5, 215)],
  上坡下坡: [slope, go(1.4, -90), go(1.2, -90, true), go(0.9, 90), go(1.5, 90, true), stop(0.5)]
}
function run([loc, ...rows], lively, each, clips = lib) {
  const d = new Driver(clips)
  d.reset(loc)
  d.lively = lively
  let i = 0
  for (const { n, axis } of rows) for (let k = 0; k < n; k++) each(d.step(axis), d, i++, axis)
  return d
}

test('0.5 的四个入步相位原样保留，0.6 起步一个、收步按承重分两个', () => {
  for (let i = 0; i < 400; i++) {
    const prev = i / 400
    assert.equal(entryPhase(prev, '疾跑'), prev % 0.5 < 0.23 ? 0.565 : 0.217)
    assert.equal(entryPhase(prev, '疾跑', lib.疾跑), 7 / 12)
    for (const id of ['慢走', '行走']) {
      assert.equal(entryPhase(prev, id), prev > 0.5 ? 0.049 : 0.295)
      assert.equal(entryPhase(prev, id, lib[id]), prev < 0.43 ? 15 / 16 : 13 / 16)
    }
  }
})

// Imported gaits keep their length and travel, but may land on other feet.
test('导入的步态改了落脚时刻就沿用旧相位，只改姿势的照样用新相位', () => {
  const edit = change =>
    Object.fromEntries(
      ['慢走', '行走', '疾跑'].map(id => {
        const clip = structuredClone(lib[id])
        change(clip.curves, id)
        return [id, checkMotion(lib, id, clip)]
      })
    )
  const posed = edit(c => (c['tail1.up'] = c['tail1.up'].map(([t, v, ...more]) => [t, v + 9, ...more])))
  // The gallop lands on the hind pair first, the walk starts on the other side.
  const landed = edit((c, id) => {
    const pairs = id === '疾跑' ? ['FL HL', 'FR HR'] : ['FL FR', 'HL HR']
    for (const [a, b] of pairs.map(q => q.split(' ')))
      [c[a + '.stance'], c[b + '.stance']] = [c[b + '.stance'], c[a + '.stance']]
  })
  for (const id of ['慢走', '行走', '疾跑'])
    for (let i = 0; i < 40; i++) {
      assert.equal(entryPhase(i / 40, id, posed[id]), entryPhase(i / 40, id, lib[id]))
      assert.equal(entryPhase(i / 40, id, landed[id]), entryPhase(i / 40, id))
    }
  // On the way through the driver, with the player's gaits in its library.
  const mine = { ...lib, ...landed },
    before = []
  run(paths.反复反打, false, st => before.push([st.id, st.t]), mine)
  run(
    paths.反复反打,
    true,
    (st, d, i) => {
      assert.deepEqual([st.id, st.t], before[i], `第 ${i} 步`)
      assert.equal(d.swap, null)
    },
    mine
  )
  // A gait that was only exported and loaded again changes over like the one it
  // came from. Follow-through is off for it, so it is off for both.
  const copies = structuredClone({ 慢走: lib.慢走, 行走: lib.行走, 疾跑: lib.疾跑 }),
    hush = d => Object.defineProperty(d, 'following', { get: () => false, configurable: true })
  for (const [name, path] of Object.entries(paths)) {
    const original = [],
      seen = new Set()
    run(path, true, (st, d, i) => {
      if (!i) hush(d)
      original.push([st.arch, st.p])
    })
    run(
      path,
      true,
      (st, d, i) => {
        if (!i) hush(d)
        if (d.swap) seen.add(st.id === '疾跑')
        assert.deepEqual([st.arch, st.p], original[i], `${name} 第 ${i} 步`)
      },
      { ...lib, ...copies }
    )
    assert.equal(seen.size, 2, name + ' 没有覆盖加速和减速')
  }
})

test('入步相位不改变路程、朝向、速度和换挡时机', () => {
  for (const [name, path] of Object.entries(paths)) {
    const old = []
    let changes = 0,
      other = 0
    run(path, false, st => old.push([st.id, st.x, st.y, st.z, st.yaw, st.speed, st.t]))
    run(path, true, (st, d, i) => {
      const now = [st.id, st.x, st.y, st.z, st.yaw, st.speed]
      assert.deepEqual(now, old[i].slice(0, 6), `${name} 第 ${i} 步`)
      if (i && old[i][0] === '疾跑' && old[i - 1][0] !== '疾跑') changes++
      if (st.t !== old[i][6]) other++
    })
    assert.ok(changes > 0 && other > 0, name + ' 没有覆盖换挡')
  }
})

test('混合到一半存下状态，再继续时逐步相同', () => {
  const skip = new Set([
    'lib',
    'solid',
    'trail',
    'event',
    'ready',
    'base',
    'strides',
    'plants',
    'mood',
    'motor'
  ])
  let saved = 0
  for (const [name, path] of Object.entries(paths)) {
    const rows = [],
      marks = new Map()
    let last = ''
    run(path, true, (st, d, i, axis) => {
      rows.push({ axis, p: st.p, t: st.t })
      if (st.id !== last && (st.id === '疾跑' || last === '疾跑'))
        for (const k of [0, 1, 9]) marks.set(i + k, null)
      last = st.id
      if (!marks.has(i)) return
      const own = Object.entries(d).filter(([k, v]) => !skip.has(k) && typeof v !== 'function')
      marks.set(
        i,
        structuredClone({
          own: Object.fromEntries(own),
          pads: d.plants.pads,
          offset: d.plants.offset,
          motor: { ...d.motor },
          mood: { ...d.mood }
        })
      )
    })
    for (const [i, q] of marks) {
      if (!q) continue
      saved++
      const d = new Driver(lib)
      d.reset(path[0])
      Object.assign(d, q.own)
      Object.assign(d.plants, { pads: q.pads, offset: q.offset })
      Object.assign(d.motor, q.motor)
      Object.assign(d.mood, q.mood)
      for (let k = i + 1; k < Math.min(rows.length, i + 60); k++) {
        const st = d.step(rows[k].axis),
          at = `${name} 从第 ${i} 步继续到 ${k}`
        assert.equal(st.t, rows[k].t, at)
        assert.deepEqual(st.p, rows[k].p, at)
      }
    }
  }
  assert.ok(saved >= 18, '换挡太少 ' + saved)
})

// The gallop is nudged along its stride first, to leave it at every phase.
const ways = { 直走: go(0.45, 180), 慢走: go(0.45, 180), 转弯: go(0.45, 145), 折返: go(0.45, 330, true) }
ways.慢走.axis.slow = true
function slowDowns(each, tune = () => {}, skip = 1) {
  for (const [name, way] of Object.entries(ways))
    for (let nudge = 0; nudge < 40; nudge += skip) {
      const path = [flat, go(0.55, 180), go(0.6, 180, true), way]
      const at = each(name)
      run(path, true, (st, d, i) => {
        at(st, d)
        if (!i) tune(d)
        if (i === 100) d.phase = (d.phase + nudge / 40) % 1
      })
    }
}
// The crossfade of before, with the same phases.
const plain = d => Object.defineProperty(d, 'swap', { get: () => null, set() {}, configurable: true })

// The support plane lets go of a print once the weight falls below 70, and pulls
// at a pad that has left its print with the weight still on it. So a loaded pad
// stays where it was put down in the world, and lets go before the change ends.
test('减速换成行走时，每只承重的爪子都先松开旧落点，松开之前不离开脚印', () => {
  const seen = new Set()
  let longest = 0
  slowDowns(name => {
    let last = null,
      held = [],
      age = -1,
      exit = 0
    return st => {
      const now = feet.map(f => {
        const [u, v] = rot(st.p[f + '.groundX'], st.p[f + '.groundZ'] + hub, st.yaw)
        return { load: st.p[f + '.stance'], x: st.x + u, z: st.z + v }
      })
      if (last?.id === '疾跑' && st.id !== last.id) {
        age = 0
        exit = last.t / lib.疾跑.end
        held = feet.map((_, j) => ({ j, ...last.now[j] })).filter(q => q.load >= 99.95)
        for (const { j } of held) seen.add(feet[j] + Math.floor(exit * 40))
      }
      held = held.filter(({ j }) => now[j].load >= 70)
      // The crossfade takes 20 steps.
      if (age >= 0 && ++age <= 21) {
        const at = `${name}，在疾跑的 ${exit.toFixed(3)} 处减速`
        for (const { j, x, z } of held) {
          const off = Math.hypot(now[j].x - x, now[j].z - z)
          assert.ok(off < 0.005, `${at}，${feet[j]} 承着重离开了脚印 ${off.toFixed(3)}`)
          longest = Math.max(longest, age)
        }
        if (age === 21)
          assert.deepEqual(
            held.map(q => feet[q.j]),
            [],
            at + '，旧落点一直没有松开'
          )
      }
      last = { id: st.id, t: st.t, now }
    }
  })
  assert.ok(seen.size >= 32, '没有覆盖支撑中的换挡 ' + seen.size)
  // Four steps is what the weights alone would take.
  assert.ok(longest >= 8, '没有爪子留在原地撑着 ' + longest)
})

// The height the driver asks for, before any contact. The crossfade froze it at
// the change, so a kitten coming down from a bound stopped in mid-air.
test('减速那一步身体升降的速度不断开', () => {
  const worst = (tune, skip) => {
    let most = 0
    slowDowns(
      () => {
        let a = null,
          b = null
        return st => {
          if (b?.id === '疾跑' && st.id !== '疾跑')
            most = Math.max(most, Math.abs(st.arch - 2 * b.arch + a.arch) / DT)
          a = b
          b = { id: st.id, arch: st.arch }
        }
      },
      tune,
      skip
    )
    return most
  }
  const now = worst(),
    before = worst(plain, 5)
  assert.ok(before > 1.5, '对照没有突变，这项检查失效 ' + before)
  // Turning about at full cadence, the gallop alone comes to 0.4.
  assert.ok(now < 0.5, `换挡那一步速度突变 ${now.toFixed(2)}`)
})

// Between the poses of two gaits the skin stays clear of itself. Beyond them,
// where a pose with a speed of its own would go, the chin sinks into the neck.
test('折返减速时身体不穿过自己', () => {
  const kit = new Kit(r, rest, lib, { physics: false }),
    skin = rest.slice(),
    rows = [go(0.55, 180), go(0.6, 180, true), ways.折返]
  let changes = 0
  for (let nudge = 0; nudge < 40; nudge += 4) {
    kit.reset(flat)
    let i = 0,
      since = -1,
      last = ''
    for (const { n, axis } of rows)
      for (let k = 0; k < n && since < 8; k++) {
        const st = kit.tick(axis)
        if (i++ === 100) kit.d.phase = (kit.d.phase + nudge / 40) % 1
        if (since >= 0 || (last === '疾跑' && st.id !== last)) since++
        last = st.id
        // The first step still shows the gallop, which folds the chin in on its own.
        if (since < 2 || since % 2) continue
        kit.skin(skin)
        assert.equal(cross(skin).length, 0, `疾跑挪动 ${nudge / 40}，换挡后第 ${since} 步`)
      }
    if (since >= 0) changes++
  }
  assert.equal(changes, 10)
  kit.reset(start)
})

test('换挡途中身体被整个挪走，脚印跟着走；步态被换掉就照旧淡入', () => {
  const path = [flat, go(0.55, 180), go(0.6, 180, true), go(0.45, 180)]
  const ride = act => {
    const rows = []
    let age = -1,
      last = ''
    run(path, true, (st, d) => {
      if (last === '疾跑' && st.id !== last) age = 0
      last = st.id
      if (age < 0 || age > 24) return
      rows.push({ p: st.p, swap: d.swap })
      if (age++ === 6) act?.(d)
    })
    return rows
  }
  // Whoever moves the kitten also clears the anchors, which take the next print
  // they are given. That alone changes the pose, so both do it.
  const still = ride(d => d.plants.clear()),
    moved = ride(d => {
      d.x += 0.2
      d.z += 0.2
      d.plants.clear()
    })
  assert.ok(still[6].swap && !still.at(-1).swap, '混合结束后没有放下旧步态')
  for (const [i, q] of still.entries())
    for (const f of feet)
      if (q.p[f + '.stance'] > 1)
        for (const k of [f + '.groundX', f + '.groundZ'])
          assert.ok(Math.abs(q.p[k] - moved[i].p[k]) < 1e-6, `挪动后第 ${i} 步 ${k} 甩开了`)
  // As the panel for motion files does it.
  const swapped = ride(d => {
    d.lib = { ...d.lib, [d.id]: structuredClone(d.lib[d.id]) }
    d.from = d.lastBody
    d.mixTime = 0
    d.duration = 0.18
  })
  assert.ok(swapped[6].swap && !swapped[7].swap)
  // A bookmark from an earlier build doesn't know about the old gait.
  const older = ride(d => (d.swap = undefined))
  for (const rows of [swapped, older])
    for (const { p } of rows) assert.ok(Object.values(p).every(Number.isFinite))
})

// Final pads on the real rig, not the authored targets. A pad within 0.02 of
// the ground (3 mm) looks as if it was standing there.
test('走进疾跑时贴地的爪子少滑，身体不再突然下沉', () => {
  const kit = new Kit(r, rest, lib, { physics: false }),
    ids = pawRegions.map(k => r.K.regions[k])
  const change = (lead, lively) => {
    kit.reset(flat)
    const { d } = kit
    d.lively = lively
    const walk = go(lead / HZ, 180),
      sprint = go(1, 180, true)
    for (let i = 0; i < walk.n; i++) d.step(walk.axis)
    let slide = 0,
      jump = 0,
      since = -1,
      prev = null,
      rise = null
    while (since < 20) {
      const st = kit.tick(sprint.axis)
      if (since >= 0 || st.id === '疾跑') since++
      const pads = ids.map(k => {
        const v = kit.g.toWorld(footprint(r.cPose, k))
        return { x: v.x, z: v.z, low: v.y - height(v.x, v.z, st.y) < 0.02 }
      })
      let y = 0
      for (const i of r.K.regions.body) y += r.cPose[3 * i + 1]
      y /= r.K.regions.body.length
      if (since >= 0)
        for (let j = 0; j < feet.length; j++)
          if (pads[j].low && prev.pads[j].low)
            slide += Math.hypot(pads[j].x - prev.pads[j].x, pads[j].z - prev.pads[j].z)
      const v = prev && (y - prev.y) / DT
      if (since >= 0) jump = Math.max(jump, Math.abs(v - rise))
      rise = v
      prev = { pads, y }
    }
    return { slide, jump }
  }
  const total = { false: 0, true: 0 },
    worst = { false: 0, true: 0 }
  // One walking stride takes 57 steps. Cover all of it.
  for (let lead = 60; lead < 117; lead += 8)
    for (const lively of [false, true]) {
      const q = change(lead, lively)
      total[lively] += q.slide
      worst[lively] = Math.max(worst[lively], q.jump)
    }
  const detail = JSON.stringify({ total, worst })
  assert.ok(total.true < total.false * 0.75, '滑移没有减少 ' + detail)
  assert.ok(worst.true < worst.false * 0.75, '身体突变没有减少 ' + detail)
  kit.reset(start)
})

// Once the walk has lifted a paw, the print it stood on is history. Weight left
// over from the old pose would jerk the paw back to it for a step.
test('减速时留在脚印上的爪子，行走一抬脚就不再承重', () => {
  let lifted = 0
  slowDowns(name => {
    let last = null,
      held = [],
      age = -1
    return st => {
      const { curves, interpolation } = lib[st.id],
        walk = f => sampleTrack(curves[f + '.stance'], st.t, f + '.stance', interpolation)
      if (last?.id === '疾跑' && st.id !== last.id) {
        age = 0
        held = feet.filter(f => last.p[f + '.stance'] >= 99.95 && walk(f) >= 99)
      }
      if (age >= 0 && age++ < 20)
        for (const f of held.filter(f => walk(f) < 1)) {
          const load = st.p[f + '.stance']
          assert.ok(load < 1, `${name}，换挡后第 ${age} 步，${f} 已经抬起，还承重 ${load.toFixed(1)}`)
          lifted++
        }
      last = st
    }
  })
  assert.ok(lifted > 100, '没有覆盖抬脚 ' + lifted)
})

// The skin as it is drawn, contact and all. Better on average is not enough, no
// single slowdown may get worse. With the body coming down, the paws were once
// pressed on the ground and dragged, on a grade above all.
test('减速时爪子不被下沉的身体压着拖，折返和上坡也一样，身体和头不顿', () => {
  const kit = new Kit(r, rest, lib, { physics: false }),
    skin = rest.slice(),
    { renderOffsets: o, renderColumns: c, renderWeights: w } = r.K
  const gather = (name, min) => {
    const own = new Set(r.K.regions[name]),
      ids = []
    for (let i = 0; i < o.length - 1; i++) {
      let sum = 0
      for (let j = o[i]; j < o[i + 1]; j++) if (own.has(c[j])) sum += w[j]
      if (sum > min) ids.push(i)
    }
    return ids
  }
  const soles = pawRegions.map(k => gather(k, 0.7)),
    parts = ['body', 'head'].map(k => gather(k, 0.95))
  const look = st => {
    kit.skin(skin)
    const pads = soles.map(ids => {
      const v = kit.g.toWorld(footprint(skin, ids))
      return { x: v.x, z: v.z, low: v.y - height(v.x, v.z, st.y) < 0.02 }
    })
    const rise = parts.map(ids => {
      const v = new Vector3()
      for (const i of ids) v.add(new Vector3().fromArray(skin, 3 * i))
      return kit.g.toWorld(v.divideScalar(ids.length)).y - st.y
    })
    return { pads, rise }
  }
  const change = ([loc, ...rows], nudge, old) => {
    const { d } = kit,
      axes = rows.flatMap(({ n, axis }) => Array(n).fill(axis)),
      eased = rows[0].n + rows[1].n,
      seen = []
    let since = -1,
      slide = 0,
      jolts = 0
    delete d.swap
    kit.reset(loc)
    if (old) plain(d)
    for (const [i, axis] of axes.entries()) {
      if (i === eased - 20) d.phase = (d.phase + nudge) % 1
      // Slowing down takes 30 steps. Contact needs a few of them to settle.
      if (i < eased + 20) {
        d.step(axis)
        continue
      }
      if (i === eased + 20) kit.g.reset()
      const last = d.id,
        st = kit.tick(axis)
      seen.push(look(st))
      if (since >= 0 || (last === '疾跑' && st.id !== last)) since++
      if (since < 0) continue
      assert.ok(seen.length > 5, '换挡太早')
      const [a, b, now] = seen.slice(-3)
      for (const [j, p] of now.pads.entries())
        if (p.low && b.pads[j].low) slide += Math.hypot(p.x - b.pads[j].x, p.z - b.pads[j].z)
      // A steady gallop comes to 1.5 at most.
      for (const [j, y] of now.rise.entries()) if (Math.abs(y - 2 * b.rise[j] + a.rise[j]) / DT > 1.5) jolts++
      if (since === 24) return { slide, jolts }
    }
    assert.fail('没有换挡')
  }
  const rides = {
    折返: [flat, go(0.55, 180), go(0.6, 180, true), go(0.6, 330, true)],
    上坡: [slope, go(0.9, -90), go(0.5, -90, true), go(0.6, -90)]
  }
  for (const [name, path] of Object.entries(rides)) {
    const total = { slide: [0, 0], jolts: [0, 0] }
    for (let nudge = 0; nudge < 40; nudge += 4) {
      const old = change(path, nudge / 40, true),
        now = change(path, nudge / 40, false),
        more = now.slide - old.slide
      assert.ok(more < 0.05, `${name}，疾跑挪动 ${nudge / 40}，多滑了 ${more.toFixed(3)}`)
      for (const k in total) for (const [i, q] of [old, now].entries()) total[k][i] += q[k]
    }
    const detail = `${name} ${JSON.stringify(total)}`
    assert.ok(total.slide[1] < total.slide[0] * 0.8, '滑移没有减少 ' + detail)
    assert.ok(total.jolts[0] >= 4, '对照没有突变，这项检查失效 ' + detail)
    assert.ok(total.jolts[1] <= 1, '身体或头顿了一下 ' + detail)
  }
  delete kit.d.swap
  kit.reset(start)
})
