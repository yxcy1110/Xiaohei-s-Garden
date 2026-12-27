// The ground as a small object meets it. Walking, picking and the flight of a
// ball all have to agree on which of the two floors at the bridge is meant, so
// `low` travels with the object instead of being guessed from its height.
import {
  bounded,
  bridgeHalf,
  bridgeX,
  bridgeZ,
  dist,
  height,
  length,
  movable,
  unit,
  water
} from '#game/world/terrain/terrain.mjs'
import { spanCurb, spanVault } from '#game/world/bridge/span.mjs'
import { roofAt } from '#game/world/courtyard/eaves.mjs'
import { dish } from '#game/world/courtyard/furnishings.mjs'
import { nearby } from '#game/movement/obstacles.mjs'
import { offerSpecs } from './offer-kinds.mjs'

const S = Math.sin,
  C = Math.cos
// The balustrade stands on the outermost treads. Between its two faces there
// is no room for a toy, and above the coping a high throw passes over.
export const rail = { inner: 2.76, outer: 3.7, rise: 5.6 / unit }
const archReach = 22 / unit
export const vaultAt = z => spanVault(z * unit) / unit
export const railTop = z => spanCurb(z * unit) / unit + rail.rise
export const onSpan = (x, z) => Math.abs(x - bridgeX) <= bridgeHalf && Math.abs(z - bridgeZ) <= length
export const inVault = (x, z) => onSpan(x, z) && Math.abs(z - bridgeZ) < archReach
// Below the deck, for a point that may come from a record or from a click.
export const isLow = (x, z, y) => inVault(x, z) && y < height(x, z) - 0.42

export const bedAt = (x, z, low = false) => height(x, z, low ? -Infinity : Infinity)
export const floorAt = (x, z, low = false) => Math.max(water, bedAt(x, z, low))
export const wetAt = (x, z, low = false) => bedAt(x, z, low) < water - 0.07
export const roofOver = (x, z) => roofAt(x * unit, z * unit) / unit

// Discs come without a height. House walls end below their own roof, the food
// bowl is a low rim, and everything else is about as tall as the garden table.
const tops = new WeakMap()
export function topsOf(solid) {
  let list = tops.get(solid)
  if (list?.size === solid.length) return list
  list = new Map()
  for (const disc of solid) {
    const [x, z] = disc
    const bowl = dist(x - dish.x / unit, z - dish.z / unit) < 0.05
    list.set(disc, bowl ? dish.rim / unit : roofOver(x, z) > -Infinity ? Infinity : 2.3)
  }
  tops.set(solid, list)
  return list
}
export function slopeAt(x, z, low = false, d = 0.13) {
  const limit = v => Math.max(-1.3, Math.min(1.3, v / (2 * d)))
  return [
    limit(floorAt(x + d, z, low) - floorAt(x - d, z, low)),
    limit(floorAt(x, z + d, low) - floorAt(x, z - d, low))
  ]
}

// Free of walls, rails and ledges, for something of this size lying still.
export function clearAt(solid, x, z, low, size) {
  if (!movable(x, z)) return false
  for (const [a, b, r] of nearby(solid, x, z))
    if ((x - a) ** 2 + (z - b) ** 2 < (r + size + 0.05) ** 2) return false
  const y = floorAt(x, z, low)
  if (Math.abs(z - bridgeZ) <= length) {
    const u = Math.abs(x - bridgeX)
    if (low && inVault(x, z)) {
      if (vaultAt(z) - y < 0.75) return false
    } else if (u > rail.inner - size - 0.1 && u < rail.outer + size + 0.1) return false
  }
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2
    if (Math.abs(floorAt(x + S(a) * (size + 0.13), z + C(a) * (size + 0.13), low) - y) > 0.29) return false
  }
  return true
}
// Open air, as opposed to the inside of a wall, a rock or a room.
export function openAt(solid, { x, y, z }, margin = 0.1) {
  if (roofOver(x, z) > y) return false
  const tall = topsOf(solid)
  return !nearby(solid, x, z).some(
    disc => dist(x - disc[0], z - disc[1]) < disc[2] + margin && y < height(disc[0], disc[1]) + tall.get(disc)
  )
}
// Somewhere around it the kitten has to find a place to stand or to swim. The
// station is the one used for a bite, a sniff and a swat.
export function reachable(trail, x, z, low) {
  if (!trail) return true
  const y = bedAt(x, z, low)
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6
    for (const r of [1.36, 1.08]) {
      const u = x + S(a) * r,
        v = z + C(a) * r,
        h = bedAt(u, v, low)
      if (Math.abs(Math.max(h, water) - Math.max(y, water)) < 0.4 && trail.room(u, v, 0.055, -1, h))
        return true
    }
  }
  return false
}

const rings = [0.22, 0.45, 0.75, 1.1, 1.5, 1.95, 2.5, 3.1]
// Keep the spot the player pointed at whenever something can lie there. Beside
// a wall, a fence or a table it gives way to the nearest open patch. Among
// patches at the same distance the one on the viewer's side wins, so a toy
// never slips to the back of the obstacle that was pointed at.
export function fitSpot({ solid, trail, cat = null, eye = null }, kind, p) {
  const spec = offerSpecs[kind]
  if (!spec || !p || !Number.isFinite(p.x + p.y + p.z)) return null
  let { x, z } = p
  const low = isLow(x, z, p.y)
  let moved = false
  if (!movable(x, z)) {
    ;[x, z] = bounded(x, z)
    if (dist(x - p.x, z - p.z) > 6.5) return null
    x *= 0.997
    z *= 0.997
    moved = true
  }
  // A treat dropped on the kitten is meant for its mouth.
  const face = cat && inFront(cat, x, z, floorAt(x, z, low))
  if (face) {
    x = face.x
    z = face.z
    moved = true
  }
  const y = floorAt(x, z, low)
  const ok = (u, v) => clearAt(solid, u, v, low, spec.size) && reachable(trail, u, v, low)
  const done = (u, v, shifted) => ({
    x: u,
    y: floorAt(u, v, low),
    z: v,
    low: low && inVault(u, v),
    wet: wetAt(u, v, low),
    moved: shifted
  })
  if (ok(x, z)) return done(x, z, moved)
  for (const r of rings) {
    let best = null,
      cost = Infinity
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8,
        u = x + S(a) * r,
        v = z + C(a) * r
      // Not down a quay wall and not up onto the bridge from beside it.
      if (low !== isLow(u, v, floorAt(u, v, low)) && onSpan(u, v)) continue
      const h = floorAt(u, v, low)
      if (Math.abs(h - y) > 0.42 + r * 0.45) continue
      const away = eye ? 1 - (S(a) * eye.x + C(a) * eye.z) : 0
      const value = Math.abs(h - y) + 0.3 * away
      if (value < cost && ok(u, v)) {
        cost = value
        best = [u, v]
      }
    }
    if (best) return done(...best, true)
  }
  return null
}

// The trunk is a capsule from the haunch to the chest. Its front end leaves the
// muzzle and both forepaws free, or the kitten could never reach its treat.
export const body = { back: -0.62, front: 0.42, radius: 0.6, tall: 1.5 }
export function bodyGap(cat, x, z) {
  const s = S(cat.yaw),
    c = C(cat.yaw),
    dx = x - cat.x,
    dz = z - cat.z
  const along = Math.max(body.back, Math.min(body.front, dx * s + dz * c))
  const nx = dx - along * s,
    nz = dz - along * c,
    d = Math.sqrt(nx * nx + nz * nz)
  return { d, nx: d > 1e-6 ? nx / d : c, nz: d > 1e-6 ? nz / d : -s }
}
function inFront(cat, x, z, y) {
  if (Math.abs(y - cat.y) > 1.1 || bodyGap(cat, x, z).d > 0.78) return null
  return { x: cat.x + S(cat.yaw) * 1.56, z: cat.z + C(cat.yaw) * 1.56 }
}
