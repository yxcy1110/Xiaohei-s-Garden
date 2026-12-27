import {
  height,
  water,
  dist,
  bridgeX,
  bridgeZ,
  length,
  locales,
  movable
} from '#game/world/terrain/terrain.mjs'
import { dish as bowl } from '#game/world/courtyard/furnishings.mjs'
import { roofAt } from '#game/world/courtyard/eaves.mjs'
import { K, stagePoint } from '#game/world/terrain/units.mjs'
import { wrap } from '#core/math.mjs'

export const gap = (a, b) => dist(a.x - b.x, a.z - b.z)
export const point = (x, z, level = Infinity) => ({ x, z, y: height(x, z, level) })
export function ahead(p, yaw, reach) {
  return point(p.x + Math.sin(yaw) * reach, p.z + Math.cos(yaw) * reach, p.y ?? p.basis)
}
export function heading(a, b) {
  return Math.atan2(b.x - a.x, b.z - a.z)
}

export const shore = [
  // Keep a dry landing between the two clumps of irises.
  [-7.98, 9.17, -2.94],
  [-12, 10.09, 3.1],
  [-18, 11.1, -3.03],
  [-24, 10.82, 2.88],
  [-27, 9.34, 2.85],
  [8, 6.1, -2.73],
  [11, 2.77, -2.45],
  [14, -1.05, -2.41],
  [17, -2.87, -2.92],
  [20, -4.61, -2.9],
  [-22, -4.33, 0.07],
  [20, -12.89, 0.34]
].map(([x, z, yaw]) => {
  // Start at the waterline and find a dry ledge for all four pads.
  // Steep banks need less of a step back than the pebbles in the shallows.
  const p = point(x, z)
  let edge = p
  for (let i = 1; i <= 8; i++) {
    const q = ahead(p, yaw, -i * 0.102)
    if (q.y > water + 0.146) break
    edge = q
  }
  return { ...edge, yaw }
})
export const sipReach = 1.417

// Coordinates in the same drawing space as the flagstones. The bowl is
// below the swing of a forepaw. Only the kitten's muzzle reaches its rim.
export const dish = stagePoint(bowl)
const mealReach = 1.312,
  rim = bowl.radius / K
// Is the mouth of this pose over the food? A kitten turned aside by its friend,
// lifted or on another floor bites at thin air.
export const overDish = pose =>
  gap(ahead(pose, pose.yaw, mealReach), dish) < rim && Math.abs(pose.y - dish.y) < 0.42
// A dry patch in front of the hall, near the eastern doorpost. Lie
// across the sill so both ends stay tucked in below the eaves.
export function shelteredRest(d) {
  const p = point(22.6 / K, -66.18 / K)
  if (roofAt(p.x * K, p.z * K) < (p.y + 2.5) * K || !d.trail.room(p.x, p.z, 0.113, -1, p.y)) return null
  return { ...p, yaw: -1.57 }
}
// `taste` adds a detour in units to a ledge, so a free kitten doesn't lap at
// the very same stone all day. Without it the nearest one is used.
export function drinkSpot(d, taste = null) {
  let best = Infinity,
    found = null
  for (let i = 0; i < shore.length; i++) {
    const p = shore[i],
      cost = gap(d, p) + (taste ? taste(i) : 0)
    if (cost > best || !d.trail.room(p.x, p.z, 0.067, -1, p.y)) continue
    const lip = ahead(p, p.yaw, sipReach)
    if (lip.y > water + 0.01) continue
    best = cost
    found = { ...p, target: { ...lip, y: water } }
    if (taste) found.ledge = i
  }
  return found
}
export function faceSpot(d, target, reach, yaw = heading(d, target), wet = false) {
  for (const offset of [
    0,
    0.32,
    -0.32,
    0.66,
    -0.66,
    1.05,
    -1.05,
    1.57,
    -1.57,
    2.1,
    -2.1,
    2.62,
    -2.62,
    Math.PI
  ]) {
    const a = wrap(yaw + offset)
    const p = ahead(target, a, -reach)
    if ((!wet && p.y <= water + 0.045) || !d.trail.room(p.x, p.z, 0.055, -1, p.y)) continue
    if (Math.abs(p.y - target.y) > 0.27) continue
    return { ...p, yaw: a, target }
  }
  return null
}
// Is there a way to it at all, on foot and round the obstacles?
export function movableTo(d, p) {
  const end = gap(d, p) < 0.11 ? p : d.trail.find(d.x, d.z, p.x, p.z, d.basis, p.y).at(-1)
  return !!end && gap(end, p) < 0.2 && Math.abs(end.y - p.y) < 0.4
}
// Like faceSpot, but one that can be walked to. A free patch behind a fence is
// no use, and the next side of the thing may do.
export function reachSpot(d, target, reach, yaw = heading(d, target)) {
  for (let i = 0; i < 12; i++) {
    const side = (i % 2 ? 1 : -1) * Math.ceil(i / 2)
    const p = faceSpot(d, target, reach, yaw + (side * Math.PI) / 6)
    if (!p) return null
    if (movableTo(d, p)) return p
  }
  return null
}
export function mealSpot(d) {
  const target = point(dish.x, dish.z)
  return faceSpot(d, target, mealReach, bowl.approach)
}
export function nearestFly(d, states) {
  let best = Infinity,
    index = -1
  for (let i = 0; i < states.length; i++) {
    const b = states[i]
    if (b.visible < 0.36 || !Number.isFinite(b.x + b.y + b.z)) continue
    const cost = gap(b, d) + 0.48 * Math.abs(b.y - d.basis - 1.45)
    if (cost < best) {
      best = cost
      index = i
    }
  }
  return index
}
const slots = [0, 0.54, -0.54, 1.13, -1.13, 1.68, -1.68, 2.25, -2.25, 2.86, -2.86, Math.PI]
export function safeLanding(d, p, margin = 0.21) {
  if (!p || !Number.isFinite(p.x + p.y + p.z) || !movable(p.x, p.z) || p.y < water + 0.085) return false
  if (!d.trail.room(p.x, p.z, margin, -1, p.y)) return false
  for (const a of [0, 1.571, 3.142, 4.712]) if (Math.abs(ahead(p, a, 0.63).y - p.y) > 0.195) return false
  return true
}

// Prefer real clearings in the selected direction. Refuse a click on another
// floor or across a solid wall instead of throwing the toy through it.
export function clearing(d, aim, range = 5, phase = 0, direct = true, usable = () => true) {
  const origin = point(d.x, d.z, d.basis)
  if (aim) {
    if (gap(d, aim) > range || gap(d, aim) < 1.94 || !safeLanding(d, aim)) return null
    return (!direct || d.trail.line(origin, aim, 0.03, true)) && usable(aim) ? aim : null
  }
  for (const r of [range, 0.73 * range, 0.54 * range, 2.12]) {
    for (const a of slots) {
      const p = ahead(d, d.a + a + phase, r)
      if (!safeLanding(d, p)) continue
      if ((!direct || d.trail.line(origin, p, 0.045, true)) && usable(p)) return p
    }
  }
  return null
}

export function walkingSpot(d, turn) {
  const p = clearing(d, null, 4.36 + (turn % 3), wrap(turn * 2.399))
  if (p) return p
  const locations = locales.filter(
    q => height(q.x, q.z) > water + 0.15 && gap(d, q) > 2 && d.trail.room(q.x, q.z)
  )
  const q = locations.sort((a, b) => gap(a, d) - gap(b, d))[0]
  return q ? point(q.x, q.z) : null
}

export function waypoints(d, target) {
  const points = []
  const across = (d.z - bridgeZ) * (target.z - bridgeZ) < 0
  // For an errand between banks, use the stone crossing instead of swimming
  // straight through the pond. Each leg still uses the driver's nav graph.
  if (
    across &&
    Math.abs(target.z - bridgeZ) > length - 0.6 &&
    Math.abs(d.z - bridgeZ) > length - 0.6 &&
    Math.max(d.x, target.x) > -14 &&
    Math.min(d.x, target.x) < 14 &&
    d.basis >= water - 0.02
  ) {
    const sign = Math.sign(d.z - bridgeZ)
    for (const z of [length + 1.1, -length - 1.1]) {
      const p = point(bridgeX, bridgeZ + sign * z)
      if (gap(p, d) > 1.6 && gap(p, target) > 1.4) points.push(p)
    }
  }
  return [...points, target]
}

// A return pass must travel away from the chest. Approach the back of the
// ball on a tangent chosen on the fly, checking both flanks against walls.
export function receivePass(d, ball, home) {
  const yaw = heading(ball, home)
  const station = faceSpot(d, ball, 1.051, yaw)
  if (!station || Math.abs(wrap(station.yaw - yaw)) > 1.07) return null
  for (const side of [-1, 1]) {
    const bypass = ahead(ball, yaw + side * 1.71, 1.97)
    if (!safeLanding(d, bypass, 0.04)) continue
    if (!d.trail.line(bypass, station, 0.014, true) || !d.trail.line(home, bypass, 0.014, true)) continue
    return { ...station, bypass }
  }
  return null
}
