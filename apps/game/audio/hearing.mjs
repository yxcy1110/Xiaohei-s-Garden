// Where the listener is and how a place in the garden reaches it. Pure
// arithmetic in scene units; results go into objects that are used again.
import { K } from '#game/world/terrain/units.mjs'
const { sqrt, min, max } = Math

// The ear floats a third of the way from the kitten to the lens. Backing off
// to the whole tray does not carry it over the hills, the near sounds only
// grow small and dull while the valley stays.
export function earFrom(rig, ear) {
  const c = rig.camera.position,
    p = rig.pivot,
    dx = c.x - p.x,
    dy = c.y - p.y,
    dz = c.z - p.z,
    far = sqrt(dx * dx + dy * dy + dz * dz) || 1,
    k = min(0.3 * far, 40) / far,
    m = rig.camera.matrixWorld.elements
  ear.x = p.x + dx * k
  ear.y = p.y + dy * k
  ear.z = p.z + dz * k
  ear.rx = m[0]
  ear.ry = m[1]
  ear.rz = m[2]
  ear.wide = rig.wide
  return ear
}
// near: full level up to here. reach: distance over which it halves.
export function arrive(ear, x, y, z, near, reach, out) {
  const dx = x - ear.x,
    dy = y - ear.y,
    dz = z - ear.z,
    d = sqrt(dx * dx + dy * dy + dz * dz)
  out.gain = reach / (reach + max(0, d - near))
  out.pan = max(-0.8, min(0.8, (0.92 * (dx * ear.rx + dy * ear.ry + dz * ear.rz)) / (d + 14)))
  out.tone = max(1400, 15000 / (1 + d / 110) / (1 + 1.6 * ear.wide))
  return out
}
// Contacts happen in rig units.
export function touch(ear, x, y, z, out) {
  arrive(ear, x * K, y * K, z * K, 15, 26, out)
  out.gain *= 1 - 0.8 * ear.wide
  return out
}
