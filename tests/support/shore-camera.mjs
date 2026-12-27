// The same station may be reached while walking or already occupied when
// the player taps Drink. Follow the arm, including release of the action,
// departure on the sloping bank and a small manual orbit in mid-clip.
import assert from 'node:assert/strict'
import { CameraRig } from '#game/world/camera/camera-rig.mjs'
import { shore } from '#game/life/targets.mjs'
import { height } from '#game/world/terrain/terrain.mjs'
import { K } from '#game/world/terrain/units.mjs'
const deg = 180 / Math.PI
export function sweepBank() {
  const row = {
    tested: 0,
    orbit: 0,
    eye: Infinity,
    pitch: 0,
    curvature: 0,
    swing: 0,
    release: 0,
    magnification: 0
  }
  const r = new CameraRig(),
    target = r.pivot.clone(),
    display = { centre: target, support: 0 }
  const q = {}
  const kit = { g: { o: target }, s: { body: {} }, st: { id: '行走' }, environment: { life: { q } } }
  r.camera.aspect = 1.61
  const run = (spot, az, zoom, standing, manual) => {
    r.reset(az / deg)
    r.zoom = zoom
    q.task = q.bank = null
    let last,
      rate = 0,
      start,
      size,
      bearing,
      heading = r.yaw
    for (let i = 0; i <= 412; i++) {
      const d = standing ? 0 : Math.min(5.2, Math.max(0, 96 - i, i - 245) * 0.082)
      const x = spot.x - Math.sin(spot.yaw) * d,
        z = spot.z - Math.cos(spot.yaw) * d
      display.support = height(x, z, spot.y)
      target.set(x, display.support, z)
      if (i === 10) q.task = { id: '喝水', spot }
      if (i === 220) {
        q.bank = spot
        q.task = null
      }
      if (d > 5) q.bank = null
      if (manual && i === 180) {
        heading = (r.assist > 0.001 ? r.viewYaw : r.yaw) + 0.0128
        r.orbit(-2, 1)
        row.orbit++
      }
      r.follow(kit, 1 / 60, i === 0, display)
      const p = r.camera.position,
        v = r.pivot
      const angle = Math.atan2(p.y - v.y, Math.hypot(p.x - v.x, p.z - v.z)) * deg
      const radius = p.distanceTo(v) / r.distance
      row.eye = Math.min(row.eye, p.y / K - height(p.x / K, p.z / K, display.support))
      if (i > 0) {
        const delta = angle - last
        const turn = r.viewYaw - bearing
        row.pitch = Math.max(row.pitch, Math.abs(delta))
        if (!manual || i < 180 || i > 181) row.curvature = Math.max(row.curvature, Math.abs(delta - rate))
        row.swing = Math.max(row.swing, Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) * deg)
        row.magnification = Math.max(row.magnification, Math.abs(radius - size))
        rate = delta
      }
      if (i === 219) start = angle
      if (!manual && i === 245) row.release = Math.max(row.release, Math.abs(angle - start))
      last = angle
      size = radius
      bearing = r.viewYaw
    }
    assert.ok(Math.hypot(Math.sin(r.yaw) - Math.sin(heading), Math.cos(r.yaw) - Math.cos(heading)) < 1e-6)
    assert.equal(r.zoom, zoom)
    row.tested++
  }
  for (const spot of shore)
    for (const zoom of [3.12, 6, 11.72, 18, 25])
      for (let az = 0; az < 360; az += 10)
        for (const standing of [false, true]) run(spot, az, zoom, standing, az % 20 !== 0)
  console.log('河岸跟拍', row)
  assert.ok(row.eye > 0.14 && row.pitch < 1.55 && row.swing < 1.55 && row.curvature < 0.48)
  assert.ok(row.release < 0.04 && row.magnification < 0.035)
  return row
}
