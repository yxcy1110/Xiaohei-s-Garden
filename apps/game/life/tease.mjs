// A drag records only world targets. Movement on the string, the kitten's
// decisions and the eventual swat all advance at the fixed simulation rate.
import { DT } from '#core/time.mjs'
import { fade, clamp, mix, wrap } from '#core/math.mjs'
import { free, rest } from '#game/movement/actions.mjs'
import { water } from '#game/world/terrain/terrain.mjs'
import { point, ahead, gap, heading, safeLanding, faceSpot } from './targets.mjs'
import { feather } from './toys.mjs'

export const handleEvents = ['牵羽', '松羽']
export function handle(q, k, name, target) {
  if (q.mode !== '逗猫' || k.s?.active || k.d.held) return false
  if (name === '松羽') {
    if (!q.lead?.held) return false
    q.lead.held = false
    k.event?.('life', name)
    return true
  }
  if (!target || !Number.isFinite(target.x + target.z)) return false
  const p = point(target.x, target.z, target.y)
  q.lead = { goal: p, held: true, fresh: true }
  k.event?.('life', name, p.x, p.z, p.y)
  return true
}

export function startTease(q, d) {
  if (q.task?.stage === '逗引') return
  // Take over an existing toy in flight. Finishing a swat stays possible
  // until the next drag, even if the user taps repeatedly.
  const b = q.toy
  if (q.task?.id === '逗猫' && d.id === '扑蝶') d.start('站立', 0.16)
  if (!q.task) q.turn++
  d.pending = ''
  d.demo = d.destination = null
  const a = (q.task = {
    id: '逗猫',
    stage: '逗引',
    home: point(d.x, d.z, d.basis),
    age: 0,
    time: 0,
    seek: 0,
    turns: 0
  })
  if (b?.kind === '羽毛') {
    b.resume = { x: b.x, y: b.y, z: b.z, t: b.age }
    if (b.hit) b.origin = point(b.x, b.z, d.basis)
    b.hit = 0
    b.strike = null
    a.target = { ...b.origin }
  }
  q.until = 0
}

// Shorten the string at a wall, bank or tree, preserving the direction
// of the drag. Each candidate must be reachable from both ends.
function find(d, origin, goal) {
  if (d.basis < water + 0.01) return null
  const from = point(d.x, d.z, d.basis),
    yaw = heading(d, goal)
  const range = clamp(gap(d, goal), 1.13, 10.54)
  for (let i = 0; i < 6; i++) {
    const p = ahead(d, yaw, mix(range, 1.13, i / 5))
    if (!safeLanding(d, p, 0.066) || !d.trail.line(from, p, 0.011, true)) continue
    if (origin && gap(origin, p) > 0.6 && !d.trail.line(origin, p, 0, true)) continue
    const station = faceSpot(d, p, 0.988, yaw)
    if (station && d.trail.line(from, station, 0.01, true)) return station
  }
  return null
}

export function tease(q, d, a) {
  const lead = q.lead
  if (!lead) return '逗猫棒收好了'
  if (rest[d.id] && !d.pending) d.pending = '站立'
  if (!free(d.id) || d.pending) return
  let b = q.toy
  if (lead.fresh) {
    lead.fresh = false
    const next = find(d, b?.origin, lead.goal)
    if (next) {
      a.next = next
      a.target = next.target
      if (!b) {
        b = q.toy = feather(a.target, q.turn)
        b.bearing = heading(d, b)
      }
    }
  }
  if (!b || !a.target || !a.next) {
    if (!lead.held || a.age > 12) return '换一块平坦的空地吧'
    return
  }
  const p = b.origin,
    g = a.target,
    dist = gap(p, g)
  const w = dist < 0.012 ? 1 : Math.min(0.167, (DT * 13) / dist)
  p.x = mix(p.x, g.x, w)
  p.z = mix(p.z, g.z, w)
  p.y = mix(p.y, g.y, w)
  // Lift the tip if the player sweeps it across the ears.
  const lift = lead.held ? 1.78 * fade(gap(d, p), 1.96, 0.76) : 0
  b.lift = mix(b.lift ?? 0, lift, 0.126)
  b.bearing += clamp(wrap(heading(d, p) - b.bearing), -6 * DT, 6 * DT)
  if (!lead.held && dist < 0.045) {
    b.origin = { ...g }
    return a.next
  }
  // Spend the final stride watching the tip. Do not turn a change in
  // pointer rate into a change of gait or restart a route every frame.
  if (a.time >= a.seek) {
    a.seek = a.time + 0.159
    const r = gap(d, p)
    if (r < 1.46) d.destination = null
    else if (r > 1.82) {
      const near = faceSpot(d, p, 1.2)
      if (near && (!d.destination || gap(near, d.destination) > 0.42))
        d.navigate(near.x, near.z, r > 4.14, near.y)
    }
  }
}
