// The moored punt with its two posts and lines, and the pair of koi.
//
//  const pier=quay(parent,params.u)
//  solid.push(...pier.solid)                       circles [x,z,r]
//  pier.update(env.air.elapsed,env.air)            the koi follow a fixed loop
//  pier.update(env.air.elapsed,env.air,env.koi)    the koi see the kitten
//
// Minds and motion live in quay-motion.mjs, which needs no WebGL. Nothing is
// remembered between frames here: the same arguments draw the same picture.
import * as T from '#three/three.module.js'
import { boatGeometry, postGeometry, lineGeometry, lineEnds } from './quay-boat.mjs'
import { hullDiscs } from './hull-profile.mjs'
import { timbered, lineShade } from './quay-shader.mjs'
import { shoal } from './quay-koi.mjs'
import { movePunt } from '#game/world/systems/contact-motion.mjs'
import { boatPose, koiDrift, koiSpawn, surface } from './quay-motion.mjs'
const lengths = [1.035, 1.05]
export function quay(parent, u) {
  const put = (g, m, name) => {
    const o = new T.Mesh(g, m)
    o.name = name
    o.castShadow = o.receiveShadow = true
    parent.add(o)
    return o
  }
  const boat = put(boatGeometry(), timbered(u, { hull: true }), '小木舟'),
    stakes = put(postGeometry(), timbered(u), '系舟木桩')
  stakes.position.y = surface
  boat.rotation.order = 'YZX'
  const line = {
    lineA: { value: [new T.Vector3(), new T.Vector3()] },
    lineB: { value: [new T.Vector3(), new T.Vector3()] },
    lineSag: { value: [0.4, 0.6] }
  }
  const ropes = put(lineGeometry(), timbered(u, { line }), '缆绳')
  ropes.customDepthMaterial = lineShade(line)
  ropes.frustumCulled = false
  const koi = shoal(parent, u),
    pose = {},
    spare = koiSpawn(),
    ends = [0, 1].map(lineEnds),
    slack = []
  const hang = () =>
    ends.forEach((e, i) => {
      const a = line.lineA.value[i].set(...e.from),
        b = line.lineB.value[i].set(...e.to).applyMatrix4(boat.matrixWorld)
      const dx = b.x - a.x,
        dz = b.z - a.z,
        l = Math.hypot(dx, dz)
      a.x += (dx / l) * e.r
      a.z += (dz / l) * e.r
      // A fixed length of line: it straightens as the boat drifts away.
      const d = a.distanceTo(b)
      slack[i] ??= d * lengths[i]
      line.lineSag.value[i] = Math.sqrt(Math.max(0.03, 0.375 * d * (slack[i] - d)))
    })
  const place = (air, waves, motion) => {
    boatPose(air, waves, pose)
    if (motion) movePunt(pose, motion)
    boat.position.set(pose.x, pose.y, pose.z)
    boat.rotation.set(pose.roll, pose.yaw, pose.pitch)
    boat.updateMatrixWorld(true)
    hang()
  }
  // The lines are cut to length for a calm day, whatever the first frame is.
  place({ elapsed: 0, wind: 0.6, rain: 0, windX: 0, windZ: 0 }, null)
  return {
    solid: hullDiscs(),
    meshes: [boat, stakes, ropes, ...koi.meshes],
    boat,
    stakes,
    ropes,
    koi,
    pose,
    update(time, env, fish = null, waves = null, motion = null) {
      place(
        env.elapsed === time
          ? env
          : { ...env, elapsed: time, windX: env.windX, windZ: env.windZ, wind: env.wind, rain: env.rain },
        waves,
        motion
      )
      koi.update(fish || koiDrift(time, spare))
    }
  }
}
