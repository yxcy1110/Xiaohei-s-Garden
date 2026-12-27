// Cover fast reversals just before and after a companion leaves the ground.
// The full coat-to-body contact probe also runs the central route with XPBD.
import assert from 'node:assert/strict'
import { gameLibrary } from '#tools/build/content.mjs'
import { dailyScene } from './daily.mjs'
import { height } from '#game/world/terrain/terrain.mjs'
import { nearby } from '#game/movement/obstacles.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { stepBuddy, seedBuddy } from '#game/world/fauna/buddy.mjs'

export function corners(solid) {
  const d = new Driver(gameLibrary(), solid),
    k = { d, s: { body: {} }, g: {} }
  const row = (inAngle, outAngle, offset = 0) => {
    d.time = d.total = 0
    d.reset(5)
    const b = seedBuddy()
    let min = 9,
      bad = 0,
      far = 0,
      j = 0,
      at,
      dx = 0
    for (const [ticks, angle, fast = false] of [
      [130],
      [148, -74],
      [202 + offset, inAngle, true],
      [155, outAngle, true],
      [133, 41],
      [130]
    ]) {
      const a = (angle * Math.PI) / 180
      const input = angle ? { x: Math.sin(a), z: Math.cos(a), fast } : {}
      for (let i = 0; i < ticks; i++, j++) {
        const st = d.step(input)
        k.g.o = st
        stepBuddy(b, k, st)
        const gap = Math.hypot(st.x - b.x, st.z - b.z)
        if (gap < min) {
          min = gap
          at = j
        }
        if (gap < 1.35) bad++
        if (gap > far) far = gap
        if (j > 0) dx = Math.max(dx, Math.hypot(b.x - b.last.x, b.z - b.last.z))
      }
    }
    return { inAngle, outAngle, offset, min, at, bad, far, miss: b.missed, step: +dx.toFixed(5) }
  }
  const results = []
  for (const i of [-109, -103, -115]) {
    for (const o of [62, 48, 55, 70, 81]) {
      for (const t of [0, -15, 15]) results.push(row(i, o, t))
    }
  }

  for (const r of results)
    assert.ok(r.min > 1.35 && r.far < 5.5 && !r.miss && r.step < 0.18, JSON.stringify(r))
  return {
    paths: results.length,
    min: Math.min(...results.map(q => q.min)),
    max: Math.max(...results.map(q => q.far)),
    step: Math.max(...results.map(q => q.step))
  }
}

// The path to the water skirts two sides of the kitchen garden.
// If the companion cuts the first corner inside the fence, it has
// to turn around and can end up fifteen body units behind.
export function fenceRun(solid) {
  const { reset, step, d, k, life, environment } = dailyScene(solid)
  let far = 0,
    near = Infinity,
    clearance = Infinity,
    paths = 0
  for (let i = -2; i <= 2; i++) {
    for (let j = -3; j <= 3; j++) {
      reset({ x: -8.666, z: -14.322, yaw: -0.94 + 0.2 * i })
      for (let t = 0; t < 50; t++) step()
      const b = environment.buddy
      const x = -9.232 + 0.11 * j,
        z = -16.509 + 0.04 * j,
        base = height(x, z)
      Object.assign(b, { x, z, y: base + 0.278, base, side: -1, stay: 0.105, delay: 0, yaw: 0.1 })
      life.command('喝水', k)
      for (let t = 0; t < 1500 && life.q.task; t++) {
        step()
        const gap = Math.hypot(b.x - d.x, b.z - d.z)
        far = Math.max(far, gap)
        near = Math.min(near, gap)
        for (const [u, v, r] of nearby(solid, b.x, b.z)) {
          clearance = Math.min(clearance, Math.hypot(u - b.x, v - b.z) - r)
        }
      }
      paths++
      assert.ok(!b.missed && life.q.wins.喝水 === 1, '菜园转角未跟上')
    }
  }
  const data = { paths, far, near, clearance }
  assert.ok(far < 5.4 && near > 1.4 && clearance > 0.26, JSON.stringify(data))
  return data
}
