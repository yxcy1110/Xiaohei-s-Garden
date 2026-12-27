import { clamp, mix, smooth } from '#game/world/terrain/land.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { bridgeX, bridgeZ, bridgeHalf, length } from '#game/world/terrain/passage.mjs'
import { spanCurb } from '#game/world/bridge/span.mjs'

// The bridge arch is for a swimmer at water level. A seated cat on a
// dry ledge can face a solid pier. Lift the boom over the curb instead
// of driving it through an opening it can't reach. Never turn the input.
export function bankElevation(spot, yaw, distance) {
  const dx = Math.sin(yaw),
    dz = Math.cos(yaw)
  const x = spot.x * K - bridgeX,
    z = spot.z * K - bridgeZ,
    y = spot.y * K + 0.15 * K
  const back = smooth(0.64, -0.56, Math.cos(yaw - spot.yaw))
  // A long lens can look across a second, raised bank. Lift just
  // enough to see the waterline over the foreground grass.
  const margin = smooth(6 * K, 15 * K, distance)
  let slope = mix(0.175 + 0.27 * margin, 0.798 + 0.12 * margin, back)
  const reach = Math.min(distance + 4, 110)
  for (let d = 1; d <= reach; d += 0.78) {
    const u = Math.abs(x + dx * d),
      v = z + dz * d
    if (u > bridgeHalf + 4 || Math.abs(v) > length + 4) continue
    const k =
      smooth(bridgeHalf + 4, bridgeHalf + 0.65, u) *
      smooth(length + 4, length, Math.abs(v)) *
      smooth(distance + 4, distance - 2, d)
    slope = Math.max(slope, ((spanCurb(v + bridgeZ) + 5.81 - y) / Math.max(0.5, d - 0.64 * K)) * k)
  }
  return Math.min(1.3, Math.atan(slope))
}
export function sipWeight(p, centre, zoom) {
  if (!p) return 0
  return (
    smooth(4.64, 0.95, Math.hypot(centre.x - p.x, centre.z - p.z)) *
    smooth(1.65, 0.74, Math.abs(centre.y - p.y)) *
    smooth(36, 19, zoom)
  )
}

// Both a pier and the shore can steer the boom in the same tick. Limit
// the sum of their corrections. Manual orbit remains outside this filter.
export function bankLift(r, requested, demand, dt, hard) {
  if (hard || r.lensPitch == null) {
    r.lensRate = 0
    return demand
  }
  const current = r.lensPitch + requested - r.lastTilt
  if (dt === 0) return current
  const gap = demand - current
  const want = clamp(gap * 12, -1.43, 1.43)
  const acceleration = 21 * dt
  const rate = clamp(want, r.lensRate - acceleration, r.lensRate + acceleration)
  r.lensRate = rate
  return clamp(current + rate * dt, -0.12, 1.513)
}
