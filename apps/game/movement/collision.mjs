// The bridge has two independent corridors. A cat coming from a stair
// meets the parapet. One arriving along the creek meets the abutments.
import { nearby } from './obstacles.mjs'
import {
  clamp,
  smooth,
  height,
  earth,
  blocks,
  stairs,
  stones,
  bridgeX,
  bridgeHalf,
  bridgeZ,
  length,
  inArch,
  bounded,
  movable,
  unit,
  archFloor,
  archHalf
} from '#game/world/terrain/terrain.mjs'
export const railZ = length,
  railX = bridgeHalf - 0.715 / unit
export const rim = rise => 0.671 + 0.678 * smooth(0.274, 0.751, rise)
// A sloping approach can hide a vertical face. Test the ground right
// beside the stone. If the ordinary rim already sees the wall, leave
// that approach alone. Otherwise let the margin grow with the descent.
// y is the supporting ground, not the height of a jump or of a grasp.
export function groundRim(x, z, y, stone) {
  const [a, b, r, top] = stone
  if (top <= y) return 0
  if (top > y + 0.326) return rim(top - y)
  const dx = x - a,
    dz = z - b,
    length = Math.sqrt(dx * dx + dz * dz)
  if (length <= r) return 0
  const edge = r / length
  const rise = top - earth(a + dx * edge, b + dz * edge)
  if (rise <= 0.326) return 0
  const reach = rim(rise),
    outer = (r + reach) / length
  if (top > earth(a + dx * outer, b + dz * outer) + 0.326) return 0
  return reach * smooth(0, 0.25, top - y)
}
export const portal = 13.27 / unit,
  curb = 3.11 / unit + 0.244
export function roomAt(x, z, margin, level = Infinity) {
  if (!movable(x, z)) return false
  const ax = Math.abs(x - bridgeX),
    az = Math.abs(z - bridgeZ)
  if (ax < bridgeHalf + 2.09) {
    if (level < archFloor && az < archHalf) {
      if (az > portal - 0.21 - margin) return false
    } else if ((ax - railX) ** 2 + Math.max(0, az - railZ) ** 2 < (curb + 0.089 + margin) ** 2) return false
  }
  // Only a nearby step needs the ground height. Most corridor samples
  // are nowhere near one, including all the midpoints across the bridge.
  let h
  for (const stone of stones) {
    const dx = x - stone[0],
      dz = z - stone[1],
      r = stone[2]
    if (Math.abs(dx) > r + 2.1 || Math.abs(dz) > r + 2.1) continue
    h ??= height(x, z, level)
    const w = stone[3] > h + 0.326 ? rim(stone[3] - h) : 0.51
    if (dx * dx + dz * dz < (r + w + margin) ** 2) return false
  }
  return true
}
export function constrain(px, pz, x, z, h, base, flight, solid, contact, onFoot = false) {
  if (!movable(x, z)) [x, z] = bounded(x, z)
  const disc = (a, b, rad, edge = false) => {
    const dx = x - a,
      dz = z - b,
      r2 = dx * dx + dz * dz
    if (r2 >= rad * rad) return
    const sx = px - a,
      sz = pz - b,
      limit = Math.min(rad * rad, sx * sx + sz * sz)
    if (r2 >= limit) return
    // A start probe shares one origin across both headings. Repeated
    // pushes from the same post or a nearly parallel face count as one.
    if (contact) {
      if (edge) contact.edge = true
      if (contact.x === undefined) {
        contact.x = sx
        contact.z = sz
      } else {
        const length = Math.sqrt((sx * sx + sz * sz) * (contact.x ** 2 + contact.z ** 2))
        if (sx * contact.x + sz * contact.z < 0.91 * length) contact.corner = true
      }
    }
    if (r2 < 1e-14) {
      x = px
      z = pz
      return
    }
    const gain = Math.sqrt(limit / r2)
    x = a + dx * gain
    z = b + dz * gain
  }
  const low = inArch(px, pz, h)
  if (Math.abs(x - bridgeX) < bridgeHalf + 2.9 && Math.abs(z - bridgeZ) < length + 2.65) {
    const lowLane = h < archFloor && Math.abs(pz - bridgeZ) <= portal + 0.21
    if (lowLane || (low && Math.abs(px - bridgeX) < bridgeHalf - 0.1)) {
      // Allow tangential sliding along the inner springing line.
      if (Math.abs(x - bridgeX) < bridgeHalf + 1.38) {
        // Follow the diminishing headroom of the semicircular soffit.
        // Block only the outward part of a move, retaining tangent motion.
        const rise = clamp((2.332 + Math.max(0, flight)) / (12.08 / unit), 0, 0.999)
        const reach = Math.min(portal, (22 / unit) * Math.sqrt(1 - rise * rise) - 1.08)
        const span = Math.min(portal, Math.max(reach, Math.abs(pz - bridgeZ)))
        z = clamp(z, bridgeZ - span, bridgeZ + span)
      }
    } else {
      const v = clamp(z, bridgeZ - railZ, bridgeZ + railZ)
      disc(bridgeX - railX, v, curb)
      disc(bridgeX + railX, v, curb)
    }
  }
  const allowed = Math.max(base, h) + 0.326 + flight
  for (const stone of stones) {
    const [a, b, r, top] = stone
    if (Math.abs(x - a) > r + 1.51 || Math.abs(z - b) > r + 1.51) continue
    if (top > allowed) disc(a, b, r + rim(top - h))
    else if (onFoot) {
      const reach = groundRim(x, z, h, stone)
      if (reach) disc(a, b, r + reach, true)
    }
  }
  const local = nearby(solid, x, z)
  for (let i = 0; i < local.length; i++) {
    const [a, b, r] = local[i]
    if (Math.abs(x - a) > r + 0.78 || Math.abs(z - b) > r + 0.78) continue
    disc(a, b, r + (r < 0.15 ? 0.52 : 0.734))
  }
  // Crossing a stair nose is allowed along the bridge, never through
  // its side. Ordinary slopes do not have vertical walls.
  const clear = (a, b) => {
    const ht = blocks(a, b, h)
    if (ht <= allowed) return true
    if (
      Math.abs(a - bridgeX) < bridgeHalf - 1 &&
      Math.abs(b - bridgeZ) <= length + 0.001 &&
      Math.abs(px - bridgeX) < bridgeHalf - 1
    ) {
      return h >= 1.34 / unit || Math.abs(pz - bridgeZ) > length - 0.023
    }
    if (Math.abs(a - stairs.x) < stairs.w * 0.5 && b >= stairs.top && b <= stairs.z) return true
    return false
  }
  if (!clear(x, z)) {
    if (clear(x, pz) && Math.abs(px - x) > 1e-7) z = pz
    else if (clear(px, z) && Math.abs(pz - z) > 1e-7) x = px
    else {
      x = px
      z = pz
    }
  }
  return [x, z]
}
