// Orbit on both banks and run past the ends of the stone bridge. A lens that
// meets the parapet has to rise over several frames, never within one, and
// may not climb far beyond the angle chosen by the player.
import assert from 'node:assert/strict'
import { CameraRig } from '#game/world/camera/camera-rig.mjs'
import { height } from '#game/world/terrain/land.mjs'
import { K } from '#game/world/terrain/units.mjs'
const deg = 180 / Math.PI
export const banks = [
  [41.5, -29.28],
  [23.5, -33],
  [-9, -33],
  [23, 41],
  [-9, 41]
]
export function sweepSpan() {
  const r = new CameraRig(),
    target = r.pivot.clone(),
    display = { centre: target, support: 0 },
    kit = { g: { o: target }, s: { body: {} }, st: { id: '行走' } }
  r.camera.aspect = 1.61
  const result = { tested: 0, orbit: [0, 0], crossing: [0, 0], climb: 0 }
  function track(kind, n, move) {
    let last, rate
    for (let i = 0; i <= n; i++) {
      const [x, z] = move(i)
      display.support = height(x, z) / K
      target.set(x / K, display.support, z / K)
      r.follow(kit, 1 / 60, i === 0, display)
      const p = r.camera.position,
        v = r.pivot
      const angle = Math.atan2(p.y - v.y, Math.hypot(p.x - v.x, p.z - v.z)) * deg
      const peak = result[kind]
      if (i) {
        peak[0] = Math.max(peak[0], Math.abs(angle - last))
        if (i > 1) peak[1] = Math.max(peak[1], Math.abs(angle - last - rate))
        rate = angle - last
      }
      if (kind === 'orbit') result.climb = Math.max(result.climb, angle - r.angle * deg)
      last = angle
      result.tested++
    }
  }
  const start = (yaw, zoom, angle) => {
    r.reset(yaw / deg)
    Object.assign(r, { zoom, angle })
  }
  for (const spot of banks)
    for (const zoom of [5.8, 9.38, 14, 19])
      for (const angle of [0.107, 0.2])
        for (const speed of [0.5, 1.5]) {
          start(0, zoom, angle)
          track('orbit', 360 / speed, i => {
            r.yaw = (i * speed) / deg
            return spot
          })
        }
  for (const zoom of [5.8, 9.38, 14])
    for (const yaw of [-90, -60, -30, 0, 30, 60, 90, 180])
      for (const z of [-33, 42]) {
        start(yaw, zoom, 0.16)
        track('crossing', 240, i => [47 - i * 0.372, z])
      }
  console.log('桥边转镜', result)
  assert.ok(result.orbit[0] < 3 && result.orbit[1] < 2.6, '桥边转镜单帧跳变 ' + result.orbit)
  assert.ok(result.crossing[0] < 5 && result.crossing[1] < 3.6, '横穿桥头单帧跳变 ' + result.crossing)
  assert.ok(result.climb < 15, '桥边镜头抬得过高 ' + result.climb)
  return result
}
