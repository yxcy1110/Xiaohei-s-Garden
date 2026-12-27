// One paper backdrop from close follow to the whole diorama. Weather
// affects sunlight and the objects, never a camera-sized sky shell. The same
// lamp of the sky is the sun and, once dusk has run out, the moon. How dark
// it is belongs to nightfall.mjs, which dims every finished colour alike.
import * as T from '#three/three.module.js'
import { clamp, smooth } from '#game/world/terrain/land.mjs'
import { mobile } from '#game/mobile.mjs'
import { latticeGap } from './shade-hand.mjs'
export function atmosphere(scene) {
  const temp = new T.Color(),
    tone = new T.Color()
  const fog = scene.fog,
    aim = new T.Vector3(),
    sunDir = new T.Vector3(),
    up = new T.Vector3(0, 1, 0)
  const u = new T.Vector3(),
    v = new T.Vector3(),
    // Behind the house, on the side where the sun went down: it silvers tree
    // tops and ripples and leaves the front of the house to its lamps.
    moon = new T.Vector3(-31, 45, -25).normalize(),
    early = new T.Vector3(47, 19, 21).normalize()
  const state = { direct: 1 }
  function update(air, hemi, sun, rim, focus, wide = 0, distance = 38, lighting = 1) {
    const { sunset, rain, snow, winter, spring, autumn, night = 0, dawn = 0 } = air
    // The sun is down before the moon takes over. In between there is no
    // direct light, so nobody sees the shadows swing round.
    const turned = smooth(0.36, 0.64, night),
      direct = (state.direct = 1 - 0.94 * smooth(0.12, 0.4, night) * smooth(0.95, 0.6, night))
    const diffuse = clamp(air.mist * 0.69 + rain * 0.38 + snow * 0.32, 0, 1)
    // Centre the wide shadow on the island before the orbit reveals the
    // opposite shore. Otherwise the shadow-map edge tracks the kitten.
    const framing = Math.max(smooth(0, 0.74, wide), smooth(40, 112, distance))
    // Maintain the texel grid in light space, independently of movement
    // in X, Z and up the stairs. Camera framing changes its span gradually.
    const scale = 1.25 + framing * 2.01
    const reach = 54 + framing * 87,
      cam = sun.shadow.camera
    const unit = (2 * reach) / sun.shadow.mapSize.x
    sunDir
      .set(42 - sunset * 78, 41 - sunset * 22 - 8 * winter + 2 * spring - 4 * autumn, 18 - 46 * sunset)
      .normalize()
    if (dawn > 0) sunDir.lerp(early, 0.86 * dawn).normalize()
    if (turned > 0) sunDir.lerp(moon, turned).normalize()
    u.crossVectors(up, sunDir).normalize()
    v.crossVectors(sunDir, u)
    aim.copy(focus).multiplyScalar(1 - framing)
    // A phone blends between a few fixed texels, which have to stay put too.
    const grid = mobile ? unit * latticeGap(sun.shadow.mapSize.x) : unit
    for (const axis of [u, v]) {
      const d = axis.dot(aim)
      aim.addScaledVector(axis, Math.round(d / grid) * grid - d)
    }
    if (Math.abs(cam.right - reach) > 0.01) {
      Object.assign(cam, { left: -reach, right: reach, top: reach, bottom: -reach, far: 153 * scale })
      cam.updateProjectionMatrix()
    }
    sun.position.copy(aim).addScaledVector(sunDir, 83 * scale)
    sun.target.position.copy(aim)
    sun.shadow.radius = 2.48 + 0.32 * framing + diffuse * 1.71
    sun.shadow.normalBias = unit * 0.418
    sun.shadow.bias = -0.000159
    sun.intensity = (3.151 - 0.71 * sunset) * air.sun * (0.73 + 0.27 * lighting) * direct
    sun.shadow.intensity = (0.974 - diffuse * 0.51) * (0.76 + 0.24 * lighting) * (0.25 + 0.75 * direct)
    sun.color.set(0xfff1d1).lerp(temp.set(0xffa25a), sunset).lerp(tone.set(0xf2f5ff), diffuse)
    if (dawn > 0) sun.color.lerp(temp.set(0xffd3a4), 0.8 * dawn * (1 - 0.6 * rain))
    if (night > 0) sun.color.lerp(temp.set(0xe6eeff), night)
    hemi.color.set(0xc6e2fc).lerp(temp.set(0xbfa0db), sunset)
    if (dawn > 0) hemi.color.lerp(temp.set(0xcfd6f0), 0.6 * dawn)
    hemi.groundColor
      .set(0xa3b096)
      .lerp(temp.set(0xc8aa78), autumn * 0.78)
      .lerp(temp.set(0xaecc87), spring * 0.54)
      .lerp(temp.set(0xbac7df), Math.max(air.snowPack, winter * 0.47))
    hemi.intensity = 1.413 + snow * 0.265 - 0.18 * rain - 0.295 * sunset + (1 - lighting) * 0.23
    rim.intensity = (0.439 - 0.238 * rain + 0.092 * sunset) * (0.55 + 0.45 * lighting)
    fog.color.set(0x9dccdf).lerp(temp.set(0xfbc1a1), sunset).lerp(tone.set(0xb8cde3), snow)
    fog.color.lerp(temp.set(0x8199ae), rain).lerp(tone.set(0xb5cfdb), air.mist * 0.67)
    // Camera pullback is a framing change, not a change of optical depth.
    fog.density =
      (0.00019 + 0.0028 * air.mist ** 2 + 0.00062 * rain + 0.00045 * snow) / (1 + distance * 0.005 + wide * 7)
  }
  return Object.assign(state, { update })
}
