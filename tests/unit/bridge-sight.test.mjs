// The lens is tested against the real cut stones, not against the analytical
// profile that steers it. After drinking on the east bank it used to stop
// inside the parapet, with the whole kitten behind a tread and the curb.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '#three/three.module.js'
import { span } from '#game/world/bridge/span.mjs'
import { height } from '#game/world/terrain/land.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { CameraRig } from '#game/world/camera/camera-rig.mjs'

const { base, deck } = span(new T.Group(), {})
const ray = new T.Raycaster()
function look(x, z, yaw, zoom, angle) {
  const rig = new CameraRig(),
    floor = height(x, z),
    centre = new T.Vector3(x / K, floor / K, z / K)
  rig.camera.aspect = 1024 / 708
  Object.assign(rig, { yaw, zoom, angle })
  rig.follow({ g: { o: centre }, s: { body: {} }, st: { id: '行走' } }, 1, true, {
    centre,
    support: floor / K
  })
  const lens = rig.camera.position
  // Paws, chest and ears.
  const hits = [0.35, 1.2, 2.2].map(up => {
    const to = new T.Vector3(x, floor + up * K, z)
    ray.near = 0
    ray.far = to.distanceTo(lens)
    ray.set(lens, to.sub(lens).normalize())
    return ray.intersectObjects([base, deck], false).length
  })
  return { lens, hits, pitch: rig.lensPitch }
}

test('喝水后回院子，东岸镜头越过路缘与外侧石阶', () => {
  for (const yaw of [-1.02, -1.092, -1.24, -1.45, -0.83, -2.02]) {
    const { hits, pitch } = look(12.809 * K, -9.038 * K, yaw, 9.38, 0.2)
    assert.deepEqual(hits, [0, 0, 0], '石桥挡住小猫，方位 ' + yaw)
    assert.ok(pitch < 0.4, '镜头不应跳到高处 ' + pitch)
  }
})

test('桥面与桥头镜头仍从石阶上方看清小猫', () => {
  for (const z of [-36, -22, -8, 4, 16, 30, 44])
    for (const yaw of [0, 0.5, Math.PI, Math.PI - 0.5])
      assert.deepEqual(look(7.2, z, yaw, 9.38, 0.2).hits, [0, 0, 0], [z, yaw].join(' / '))
})
