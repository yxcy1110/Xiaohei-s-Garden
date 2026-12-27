// The walking surface ends in vertical faces at the bridge, the quay and the
// stepping stones. A lens that turns past such a face would have to climb it in
// one tick. Give every face a slope on its open side, for the camera only. The
// boom then starts to rise before the face, by an amount fixed by the place and
// the heading. A still and a moving camera agree, and no filter has to lag.
import { bridgeX, bridgeZ, bridgeHalf, length, deck, stairs, dock } from '#game/world/terrain/passage.mjs'
import { clamp, mix, stones, earth } from '#game/world/terrain/land.mjs'
import { quayLine, courtY } from '#game/world/terrain/valley.mjs'
import { spanOpening, spanVault } from '#game/world/bridge/span.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { clip, curbAt, footHalf, footLength } from './span-view.mjs'

// Height lost per unit of distance. At arm's length one degree of heading then
// moves the pitch by at most about 1.4 degrees, along a sloping deck as well.
export const fall = 1.2
const archEnd = 21.86,
  archTop = 4.68,
  far = 14
// The same rule as the walking query. A low actor passes below the crown.
export const below = hint => hint < archTop

// The section of the bridge for a lens, at a distance `off` from its axis. The
// raised treads start at 8.15. Reach them along a slope from the worn middle, so
// this lies on or above the visible stone everywhere.
export const crest = (z, off) => Math.max(deck(z), curbAt(z) - fall * Math.max(0, 8.6 - off))
function spanSlope(x, z, low, top) {
  const u = Math.abs(x - bridgeX),
    d = Math.abs(z - bridgeZ)
  if (low && u < bridgeHalf && d < archEnd) return -Infinity
  const near = low ? clamp(d, archEnd, length) : Math.min(d, length)
  // Keep the mouth of the arch free. A lens about to enter it must stay low.
  const off = Math.hypot(Math.max(0, u - bridgeHalf), d < near ? 4 * (near - d) : d - near)
  if (off > far) return -Infinity
  return top(bridgeZ + (z < bridgeZ ? -near : near), Math.min(u, bridgeHalf)) - fall * off
}
function ledges(x, z) {
  let h = -Infinity
  if (z < -8 && z > -52 && x > -92 && x < 68) {
    const along = clamp(x, -55.41, 59.96),
      over = Math.max(0, z - quayLine(along))
    if (over || x > along) h = courtY - fall * Math.hypot(over, x - along)
    // The bank stands beside the descending steps.
    if (x < along && x > -58) h = Math.max(h, earth(-55.4, z) - fall * (along - x))
    const a = clamp(x, stairs.x - stairs.w / 2, stairs.x + stairs.w / 2),
      b = clamp(z, stairs.top, stairs.z)
    h = Math.max(h, dock(b) - fall * Math.hypot(x - a, z - b))
  }
  // The head of the pond ends in a steep bank.
  const head = 96.5
  if (x < head && x > head - 8 && z < -38 && z > -66) h = Math.max(h, earth(head, z) - fall * (head - x))
  if (z > 90 && x < -20 && x > -65)
    for (const [a, b, r, top] of stones)
      h = Math.max(h, top - fall * Math.max(0, Math.hypot(x - a, z - b) - r))
  return h
}
// Ground under the line of sight. `floor` is the walking surface at x, z.
export const sightSlope = (floor, x, z, hint) =>
  Math.max(floor, ledges(x, z), spanSlope(x, z, below(hint), deck))
// Ground under the lens itself. It must also clear the masonry beside the worn
// path, which stands up to three units above it.
export const lensSlope = (floor, x, z, hint, clear, curb) =>
  Math.max(sightSlope(floor, x, z, hint) + clear, spanSlope(x, z, below(hint), crest) + curb)
// Fraction of the way from z0 to z1 where a low line of sight passes from the
// opening to the ramp on one side. Zero if it doesn't, or right at the actor.
export function vaultEnd(z0, z1, hint, side) {
  const w = (bridgeZ + side * (archEnd + 0.01) - z0) / (z1 - z0)
  return below(hint) && w > 3 / 16 && w < 1 ? w : 0
}
// A low actor keeps its view through the opening. Where the lens itself no
// longer fits below the vault, the only free place is above the curb. `spare` is
// the extra room asked of a lens that is above already. Without it a floating
// cat could send the view up and down at the limit.
export function vaultLift(x, y, z, hint, curb, spare) {
  const u = Math.abs(x - bridgeX),
    d = Math.abs(z - bridgeZ)
  if (!below(hint) || u > bridgeHalf + 0.5 || d > archEnd) return y
  if (d < spanOpening(y + 0.25 + spare) - 0.25) return y
  return Math.max(y, crest(z, Math.min(u, bridgeHalf)) + curb)
}
// The greatest height for the lens at which its line to the chest stays below
// the vault, with room to spare for both rules here. Infinity if there is none.
// The arch guide bends down to it instead of leaving for the deck.
export function vaultRoom(chest, lens) {
  const inside = clip(chest, lens, bridgeX - footHalf, bridgeX + footHalf, archEnd)
  let top = Infinity
  if (inside)
    for (let i = 0; i <= 8; i++) {
      const t = mix(inside[0], inside[1], i / 8)
      if (t > 0.05) top = Math.min(top, chest.y + (spanVault(mix(chest.z, lens.z, t)) - 1.5 - chest.y) / t)
    }
  return top > 1.4 ? top : Infinity
}
// Maximum of a line and the ground, with a rounded corner of width k.
export function rounded(a, b, k) {
  const gap = Math.max(0, k - Math.abs(a - b))
  return Math.max(a, b) + (gap * gap) / (4 * k)
}

// From a bank or open water the stone may hide the body although the lens itself
// is free. Returns the height for the lens at which the body shows above the curb,
// or -Infinity. It is a wish and ends at a view of about 45 degrees. That limit
// and the slope beside the stone count per unit of distance from the body, so a
// wall right next to it leaves the headings along the wall alone. A line from the
// chest that fits below the vault needs nothing.
const steepest = 1.1
export function sightOver(body, chest, lens, low, spare) {
  const dx = lens.x - body.x,
    dz = lens.z - body.z,
    far = Math.max(0.001, Math.hypot(dx, dz))
  // A face seen at a slant covers a flank long before the middle of the body.
  const half = footHalf + (0.4 * K * Math.abs(dz)) / far,
    end = footLength + (0.4 * K * Math.abs(dx)) / far
  let grade = 0,
    blocked = !low
  const test = t => {
    const s = t * far
    if (s < 0.5) return
    const x = body.x + dx * t,
      z = body.z + dz * t,
      X = clamp(x, bridgeX - half, bridgeX + half),
      Z = clamp(z, bridgeZ - end, bridgeZ + end)
    const rise = (crest(Z, Math.min(bridgeHalf, Math.abs(X - bridgeX))) + 0.1 - body.y) / s
    const now = -rounded(-rise, -steepest, 0.2) - (fall * Math.hypot(x - X, z - Z)) / s
    if (now <= 0) return
    grade = Math.max(grade, now)
    blocked ||= mix(chest, lens.y, t) > spanVault(Z) - 0.8 - spare
  }
  // The nearest edge decides. Meet it exactly, or the view ripples as the fixed
  // samples slide over it.
  const inside = clip(body, lens, bridgeX - half, bridgeX + half, end)
  if (inside) for (let i = 0; i <= 12; i++) test(mix(inside[0], inside[1], i / 12))
  else
    for (const a of [-half, half])
      for (const b of [-end, end])
        test(clamp(((bridgeX + a - body.x) * dx + (bridgeZ + b - body.z) * dz) / (far * far), 0, 1))
  test(1)
  return blocked && grade ? body.y + grade * far : -Infinity
}

// The route below the arch and the route above it have no path between them that
// is free of stone. The same holds when the actor changes sides. Cross at a
// bounded speed. `turn` is the change explained by the heading as the lens runs
// along a slope, `stride` includes the walk of the actor. A tilt by the player is
// never held back. `sole` is the lowest pitch that keeps the lens off the stone.
const quick = 1.3
export function swing(boom, aim, demand, sole, turn, stride, dt, hard) {
  const { pitch, demand: before, sole: ground } = boom,
    tilt = aim - boom.aim
  Object.assign(boom, { aim, demand, sole })
  if (hard || pitch == null) {
    boom.rate = boom.step = 0
    return (boom.pitch = demand)
  }
  const from = clamp(demand, pitch + Math.min(0, tilt), pitch + Math.max(0, tilt))
  const rest = demand - from
  // A step beyond the pace of the lens is a new layer, not a slope.
  const moved = demand - before - tilt
  const along = Math.abs(moved) <= stride ? clamp(moved, Math.min(0, rest), Math.max(0, rest)) : 0
  const want = clamp((rest - along) * 12, -quick, quick)
  const rate = clamp(want, boom.rate - 21 * dt, boom.rate + 21 * dt)
  const cap = Math.max(turn, quick * dt),
    gain = Math.max(21 * dt * dt, 0.4 * turn)
  const eased = clamp(along + rate * dt, boom.step - gain, boom.step + gain)
  const step = clamp(eased, Math.max(-cap, Math.min(0, rest)), Math.min(cap, Math.max(0, rest)))
  boom.step = step
  boom.rate = clamp(dt > 0 ? step / dt : 0, -quick, quick)
  // Running into a slope, the lens rides on it however slow the rest may be.
  const riding = pitch >= ground - 0.001 && sole - ground <= stride
  return (boom.pitch = riding ? Math.max(from + step, Math.min(sole, demand)) : from + step)
}
