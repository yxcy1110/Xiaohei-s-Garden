// Small constrained props yield to an impact, while the obstacle envelope
// stays conservative for navigation. No camera time or render-state feedback.
import { DT } from '#core/time.mjs'
import { clamp } from '#core/math.mjs'
import { stagePoint, stageDiscs } from '#game/world/terrain/units.mjs'
import { hullDiscs } from '#game/world/water/hull-profile.mjs'
import { mooring, surface } from '#game/world/water/quay-motion.mjs'
import { rocker, rockerSolid, facing } from '#game/world/courtyard/furnishings.mjs'

const boatDiscs = stageDiscs(hullDiscs(false))
const chairDiscs = stageDiscs(rockerSolid)
const punt = stagePoint({ ...mooring, y: surface }),
  seat = stagePoint(rocker)
const u = Math.cos(mooring.yaw),
  v = Math.sin(mooring.yaw)
function spring(rate, damping, limit) {
  const e = Math.exp(-DT * damping)
  return Object.freeze({
    rate,
    damping,
    limit,
    c: e * Math.cos(rate * DT),
    s: (e * Math.sin(rate * DT)) / rate
  })
}
const chair = spring(rocker.rate, rocker.settle, 0.127)
const roll = spring(5.84, 1.42, 0.102)
const pitch = spring(4.38, 1.05, 0.042)
const heave = spring(7.12, 1.73, 0.149)
const sway = spring(3.65, 1.33, 0.278)
const channel = () => ({ x: 0, v: 0 })
const latch = () => ({ down: false, hits: 0, cooldown: 0, approach: 0 })
export function freshMotion() {
  return {
    last: null,
    boat: latch(),
    seat: latch(),
    chair: channel(),
    roll: channel(),
    pitch: channel(),
    heave: channel(),
    sway: channel()
  }
}
// Closed-form advance of a damped oscillator with a signed contact impulse.
// Bound both speed and extent under very rapid reversals.
function advance(q, s, force = 0) {
  if (!q.x && !q.v && !force) return
  const { c, rate, damping, limit } = s
  const x = q.x
  const vel = clamp(q.v + force, -rate * limit, rate * limit)
  const pos = c * x + s.s * (vel + damping * x)
  q.v = c * vel - s.s * (damping * vel + (rate * rate + damping * damping) * x)
  q.x = clamp(pos, -limit, limit)
  if (Math.abs(pos) > limit) q.v *= -0.21
  if (Math.abs(q.x) + Math.abs(q.v) < 1e-6) q.x = q.v = 0
}
function touch(state, spots, x, y, z, vx, vy, vz, active) {
  state.cooldown = Math.max(0, state.cooldown - DT)
  state.approach *= 0.965
  if (!active) {
    state.down = false
    state.approach = 0
    return null
  }
  let span = Infinity,
    nx = 0,
    nz = 0
  for (const [a, b, r] of spots) {
    const dx = x - a,
      dz = z - b
    const d = Math.hypot(dx, dz)
    // Same hull clearance as the walking solver, with a little give for fur.
    const separation = d - r - (r < 0.15 ? 0.52 : 0.734)
    if (separation >= span || d < 1e-5) continue
    span = separation
    nx = dx / d
    nz = dz / d
  }
  if (span > 0.29) state.down = false
  if (span < 0.62) state.approach = Math.max(state.approach, -vx * nx - vz * nz, -vy * 0.61)
  if (span > (spots === boatDiscs ? 0.153 : 0.099) || state.down || state.cooldown > 0) return null
  // The swimming solver sheds normal speed early. Even a light brush
  // along the curved hull pushes some water sideways, once per approach.
  if (spots === boatDiscs) state.approach = Math.max(state.approach, 0.23 * Math.abs(vz * nx - vx * nz))
  if (state.approach < 0.103) return null
  state.down = true
  state.hits++
  state.cooldown = 0.4
  const strength = clamp(0.23 + 0.156 * state.approach, 0.23, 1)
  state.approach = 0
  return { x, y, z, nx, nz, strength }
}
export function stepMotion(q, x, y, z, disturb) {
  const p = q.last
  const dx = p ? x - p.x : 0,
    dz = p ? z - p.z : 0,
    dy = p ? y - p.y : 0
  // Starting on a bookmark or leaving a portal is not a collision.
  const live = !!p && dx * dx + dz * dz < 0.49 && Math.abs(dy) < 0.6
  if (!p) q.last = { x, y, z }
  else {
    p.x = x
    p.y = y
    p.z = z
  }
  const a = touch(
    q.seat,
    chairDiscs,
    x,
    y,
    z,
    dx / DT,
    dy / DT,
    dz / DT,
    live && Math.abs(seat.y - y) < 1.46 && Math.abs(x - seat.x) < 4 && Math.abs(z - seat.z) < 4
  )
  let push = 0
  if (a) {
    const dot = a.nx * facing[0] + a.nz * facing[1]
    const side = (x - seat.x) * facing[0] + (z - seat.z) * facing[1]
    push = -Math.sign(dot || side || 1) * (0.36 + 0.64 * Math.abs(dot)) * a.strength * 0.281
  }
  advance(q.chair, chair, push)
  const b = touch(
    q.boat,
    boatDiscs,
    x,
    y,
    z,
    dx / DT,
    dy / DT,
    dz / DT,
    live && Math.abs(y - punt.y) < 1.21 && Math.abs(z - punt.z) < 3.36 && Math.abs(x - punt.x) < 6
  )
  let rock = 0,
    nod = 0,
    sink = 0,
    slide = 0
  if (b) {
    const side = (x - punt.x) * v + (z - punt.z) * u
    const along = (x - punt.x) * u - (z - punt.z) * v
    rock = clamp(side, -1, 1) * 0.621 * b.strength
    nod = -clamp(along / 3.6, -1, 1) * 0.201 * b.strength
    sink = -1.11 * b.strength
    slide = -(b.nx * v + b.nz * u) * b.strength * 1.13
    disturb?.(x - b.nx * 0.34, z - b.nz * 0.34, 0.84, -1.24 * b.strength, 0.29)
  }
  advance(q.roll, roll, rock)
  advance(q.pitch, pitch, nod)
  advance(q.heave, heave, sink)
  advance(q.sway, sway, slide)
}
export function movePunt(pose, q) {
  pose.x += v * q.sway.x
  pose.z += u * q.sway.x
  pose.y += q.heave.x
  pose.roll += q.roll.x
  pose.pitch += q.pitch.x
  return pose
}
