// Compare the posed display vertices to the companion's oriented,
// volume-preserving ellipsoid. Return the deepest contact and vertex id.
// Keep one scratch buffer per worker, well away from simulation state.
import { Vector3, Quaternion, Euler } from '#three/three.module.js'
import { rest } from '#tests/support/character.mjs'
import { hub } from '#game/movement/origin.mjs'
import { half, radius } from '#game/world/fauna/buddy.mjs'
const out = rest.slice(),
  p = new Vector3(),
  v = new Vector3(),
  inv = new Quaternion(),
  rot = new Quaternion(),
  spin = new Euler()
export function proximity(k, b) {
  const g = k.g
  inv.copy(g.q).invert()
  p.set(b.x, b.y, b.z).sub(g.o).applyQuaternion(inv)
  p.x += g.ox
  p.z += g.oz - hub
  const scale = radius / Math.sqrt(b.stretch)
  const a = scale * scale,
    c = (b.stretch * half) ** 2
  rot
    .setFromEuler(spin.set(b.pitch, b.yaw, -b.tilt, 'YXZ'))
    .invert()
    .multiply(g.q)
  let min = 9,
    id = -1
  k.skin(out)
  for (let i = 0; i < out.length; i += 3) {
    const x = out[i] - p.x,
      z = out[i + 2] - p.z,
      y = out[i + 1] - p.y
    if (x * x + y * y + z * z > 0.28) continue
    v.set(x, y, z).applyQuaternion(rot)
    const d = (v.x * v.x + (v.z * v.z) / 0.8836) / a + (v.y * v.y) / c
    if (d < min) {
      min = d
      id = i
    }
  }
  return [(1 - Math.sqrt(min)) * radius, id < 0 ? -1 : id / 3]
}
