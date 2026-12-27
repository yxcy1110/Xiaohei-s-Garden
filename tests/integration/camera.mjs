// Headless geometric test. A photo can miss a single tick inside a bridge
// pier. Sweep above both ramps and along the centre with the actual rig.
import { sweepBank } from '#tests/support/shore-camera.mjs'
import { sweepSpan } from '#tests/support/span-camera.mjs'
import { CameraRig } from '#game/world/camera/camera-rig.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { bridgeX, bridgeZ, bridgeHalf, length, height, mix } from '#game/world/terrain/land.mjs'
import { spanDeck } from '#game/world/bridge/span.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const r = new CameraRig()
r.camera.aspect = 1.61
const target = r.pivot.clone()
const kit = { g: { o: target }, s: { body: {} }, st: { id: '行走' } }
const display = { centre: target, support: 0 }
const cases = [],
  round = n => +n.toFixed(5)
function check(x, z, deg, dist, hard) {
  const floor = height(x, z)
  display.support = floor / K
  target.set(x / K, display.support, z / K)
  r.yaw = (deg * Math.PI) / 180
  r.zoom = dist
  r.follow(kit, 1 / 60, hard, display)
  const p = r.camera.position
  const bottom = floor + 0.47 * K
  const record = { x, z, deg, dist, hard }
  let low = 100,
    head = 100,
    eye = 100
  for (let i = 1; i <= 64; i++) {
    const t = i / 64,
      X = mix(x, p.x, t),
      Z = mix(z, p.z, t)
    if (Math.abs(X - bridgeX) > bridgeHalf || Math.abs(Z - bridgeZ) > length) continue
    const Y = spanDeck(Z, X)
    low = Math.min(low, mix(bottom, p.y, t) - Y)
    head = Math.min(head, mix(floor + 1.65 * K, p.y, t) - Y)
    if (i === 64) eye = p.y - Y
  }
  cases.push({ ...record, low: round(low), head: round(head), eye: round(eye) })
}
for (const x of [bridgeX, bridgeX - 5.6, bridgeX + 5.6]) {
  for (let deg = 0; deg < 360; deg += 12) {
    for (const dist of [3.5, 7.31, 11.72, 19]) {
      for (let z = -40; z <= 40; z += 2.5) check(x, bridgeZ + z, deg, dist, true)
    }
  }
  for (const direction of [-1, 1]) {
    for (const angle of [-32, 0, 32]) {
      for (let i = 0; i <= 240; i++) {
        const z = bridgeZ + direction * (40 - i / 3)
        check(x, z, angle + (direction === 1 ? 180 : 0), 7.31, i === 0)
      }
    }
  }
}
for (const mode of [true, false]) {
  const batch = cases.filter(q => q.hard === mode)
  for (const key of ['low', 'head', 'eye']) {
    batch.sort((a, b) => a[key] - b[key])
    const q = batch[0]
    console.log(
      mode ? '定点' : '跟随',
      key,
      batch.length,
      batch.filter(q => q[key] <= 0).length,
      q[key],
      q.x,
      q.z,
      q.deg,
      q.dist
    )
  }
}
// At running speed a boom collision can last less than a screenshot.
const motion = { tested: 0, peakChange: 0, peakSecondDifference: 0 }
for (const x of [bridgeX, bridgeX - 5.6, bridgeX + 5.6])
  for (const yaw of [0, 26, -32, 90, 210, 180, 148]) {
    let last = 0,
      rate = 0
    r.reset((yaw * Math.PI) / 180)
    r.zoom = 7.31
    r.angle = 0.16
    for (let i = 0; i <= 260; i++) {
      const z = bridgeZ + 47 - i * 0.372
      display.support = height(x, z) / K
      target.set(x / K, display.support, z / K)
      r.follow(kit, 1 / 60, i === 0, display)
      const p = r.camera.position,
        v = r.pivot
      const angle = (Math.atan2(p.y - v.y, Math.hypot(p.x - v.x, p.z - v.z)) * 180) / Math.PI
      if (i > 0) {
        const d = angle - last
        motion.peakChange = Math.max(motion.peakChange, Math.abs(d))
        if (i > 1) motion.peakSecondDifference = Math.max(motion.peakSecondDifference, Math.abs(d - rate))
        rate = d
        motion.tested++
      }
      last = angle
    }
  }
// A teleported body crosses in one tick. Both portal centres should be
// visible while it is hidden, including at the closest zoom on a phone.
const gates = { tested: 0, edge: 0, increment: 0, magnification: 0 }
for (const aspect of [1.6, 390 / 844])
  for (const zoom of [3.12, 6, 11, 35])
    for (const span of [2.5, 6.4, 16.5]) {
      for (let i = 0; i < 12; i++) {
        r.camera.aspect = aspect
        r.reset((i * Math.PI) / 6)
        r.zoom = zoom
        r.angle = 0.24
        const ground = (x, z) => ({ x, z, y: height(x * K, z * K) / K })
        const a = ground(5, 23),
          b = ground(5 - span, 23)
        const task = { id: '穿梭', frame: 0, home: a, target: b }
        kit.environment = { life: { q: { task } } }
        kit.st.id = '穿梭'
        const last = r.pivot.clone()
        let scale
        for (let n = 0; n <= 134; n++) {
          task.frame = n * 0.4
          const q = task.frame < 14 ? a : b
          target.set(q.x, q.y, q.z)
          display.support = q.y
          r.follow(kit, 1 / 60, !n, display)
          if (n) {
            gates.increment = Math.max(gates.increment, last.distanceTo(r.pivot) / (K * span))
            gates.magnification = Math.max(gates.magnification, Math.abs(Math.log(r.distance / scale)))
          }
          last.copy(r.pivot)
          scale = r.distance
          if (task.frame >= 11 && task.frame < 17)
            for (const p of [a, b]) {
              const ndc = last
                .clone()
                .set(p.x, p.y + 0.21, p.z)
                .multiplyScalar(K)
                .project(r.camera)
              gates.edge = Math.max(gates.edge, Math.abs(ndc.x), Math.abs(ndc.y))
              gates.tested++
            }
        }
        assert.equal(r.zoom, zoom)
      }
    }
const shore = sweepBank()
const span = sweepSpan()
console.log(motion, gates)
assert.ok(gates.edge < 0.92 && gates.increment < 0.03 && gates.magnification < 0.19)
if (process.argv[2])
  fs.writeFileSync(
    process.argv[2],
    JSON.stringify({
      motion,
      shore,
      span,
      gates,
      tested: cases.length,
      worst: cases.sort((a, b) => a.low - b.low).slice(0, 24)
    })
  )
assert.ok(motion.peakChange < 1.55 && motion.peakSecondDifference < 0.48)
assert.ok(cases.every(q => q.head > 0 && q.eye > 0 && q.low > 0))
