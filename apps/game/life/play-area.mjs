// Find both ends of a game before throwing. A player-selected spot is
// exact. Only the one-tap activity may move from water or a cramped place.
import { bridgeX, bridgeZ, bridgeHalf, length, water, locales } from '#game/world/terrain/terrain.mjs'
import { ahead, clearing, faceSpot, gap, heading, point, receivePass, safeLanding } from './targets.mjs'

function strip(p, end) {
  const n = Math.ceil(gap(p, end) / 0.48)
  for (let i = 1; i < n; i++) {
    const u = i / n
    const q = point(p.x + (end.x - p.x) * u, p.z + (end.z - p.z) * u, p.y)
    if (q.y < water + 0.03 || Math.abs(q.y - p.y - (end.y - p.y) * u) > 0.3) return false
  }
  return true
}
export function playArea(d, id, turn, aim) {
  const origin = point(d.x, d.z, d.basis)
  if (!safeLanding(d, origin, 0.025)) return null
  const wand = id === '逗猫'
  const angle = wand ? (turn % 2 === 0 ? -1.21 : 1.08) : turn % 2 === 0 ? 0.19 : -0.16
  const reach = aim ? 10.6 : wand ? 3.35 : 5.47
  let near
  const target = clearing(d, aim, reach, angle, true, p => {
    if (!strip(origin, p)) return false
    near = id === '传球' ? receivePass(d, p, origin) : faceSpot(d, p, wand ? 0.988 : 1.447)
    return near && (id !== '衔回' || faceSpot(d, origin, 1.447, heading(near, origin)))
  })
  return target && { target, near }
}

// A full ring extends 1.895 units from the centre. Trail.room
// already includes the paw/trunk margin (at least 0.52). Keep an
// additional gap for the rim and for the last fraction of a step.
export function gateTarget(d, aim = null) {
  const origin = point(d.x, d.z, d.basis)
  if (!safeLanding(d, origin, 1.41)) return null
  return clearing(
    d,
    aim,
    aim ? 17 : 6.4,
    0,
    false,
    p => gap(d, p) >= 3.85 && d.trail.room(p.x, p.z, 1.41, -1, p.y)
  )
}

// Prefer a short unobstructed route. Keep a bank or an end of the stone
// bridge as a fallback when a direct line passes through a railing.
export function playStart(d, id, turn, toy) {
  const origin = point(d.x, d.z, d.basis)
  const test = p => {
    if (!safeLanding(d, p, 0.39) || gap(d, p) < 1.1) return false
    if (Math.abs(p.x - bridgeX) < bridgeHalf + 0.32 && Math.abs(p.z - bridgeZ) < length) return false
    // The companion lands outside the paw footprint. Test that ring
    // too, since one short step off the creek bank can be a steep drop.
    if (id === '玩伴') {
      for (let i = 0; i < 12; i++) {
        const q = ahead(p, (Math.PI * i) / 6, 1.23)
        if (Math.abs(q.y - p.y) > 0.19 || q.y < water + 0.06 || !d.trail.room(q.x, q.z, 0, -1, q.y))
          return false
      }
    }
    const from = { x: p.x, z: p.z, basis: p.y, a: heading(d, p), trail: d.trail }
    if (id === '穿梭') return !!gateTarget(from)
    if (!toy) return true
    return !!playArea(from, id, turn, null)
  }
  const indirect = []
  for (const reach of [2.23, 3.84, 5.7, 8.22, 10.6]) {
    for (let i = 0; i < 16; i++) {
      const a = d.a + (Math.PI / 8) * (i % 2 === 0 ? -i / 2 : (i + 1) / 2)
      const p = ahead(d, a, reach)
      if (p.y < water + 0.16) continue
      if (!d.trail.line(origin, p, 0.043, true)) {
        if (indirect.length < 12 && safeLanding(d, p, 0.42)) indirect.push(p)
        continue
      }
      if (test(p)) return p
    }
  }
  const choice = locales
    .map(p => point(p.x, p.z))
    .concat(indirect)
    .sort((a, b) => gap(a, d) - gap(b, d))
  return choice.find(test)
}
