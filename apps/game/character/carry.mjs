// Keep the held animal in the space in which the hand picked it up.
// The floor is a constraint, not a parent of the grab. On release find
// support for a volume including the haunches, the tail and both paws.
import { bearing as height } from '#game/movement/swimming.mjs'
import { nearby } from '#game/movement/obstacles.mjs'
import { groundRim, roomAt } from '#game/movement/collision.mjs'
import { rot, mix } from '#core/math.mjs'
import {
  bridgeX,
  bridgeZ,
  bridgeHalf,
  unit,
  water,
  archFloor,
  blocks,
  stones,
  nearStones,
  movable,
  dist,
  clamp,
  smooth
} from '#game/world/terrain/terrain.mjs'
const offsets = Array.from({ length: 24 }, (_, i) => [
  Math.cos((i * Math.PI) / 12),
  Math.sin((i * Math.PI) / 12)
])
function patch(d, x, z, yaw, altitude) {
  const u = Math.sin(yaw),
    v = Math.cos(yaw),
    level = height(x, z, d.basis),
    base = blocks(x, z, d.basis)
  function cost(a, b) {
    const y = height(a, b, level)
    if (y > altitude + 0.056) return Infinity
    let penalty = 0
    // Keep the lower side of a wall free for the hanging legs. For a
    // support on top, secure the foot pads first, with space to turn.
    for (const [du, dv] of offsets) {
      const dot = du * u + dv * v
      const half = 0.482 + 0.31 * Math.abs(dot)
      const top = blocks(a + du * half, b + dv * half, y)
      if (top > y + 0.29) return Infinity
      if (blocks(a, b, y) > -Infinity && height(a + du * half, b + dv * half, y) < y - 0.327) return Infinity
      for (const r of [1.055, 1.34 + 0.23 * Math.abs(dot)]) {
        const rise = blocks(a + du * r, b + dv * r, y) - y
        if (rise > (r > 1.06 ? 0.523 : 0.292)) return Infinity
        if (rise > 0.22) penalty += 0.015
      }
    }
    for (const [sx, sz, r] of nearby(d.solid, a, b)) if (dist(a - sx, b - sz) < r + 0.59) return Infinity
    return penalty + Math.abs(y - level) * 0.23 + (y < level - 0.33 && base >= level ? 0.4 : 0)
  }
  if (Number.isFinite(cost(x, z))) return null
  let best = null,
    score = Infinity
  const offer = (a, b) => {
    const l = dist(a - x, b - z)
    if (l >= score) return
    const value = l + cost(a, b)
    if (value >= score) return
    best = { x: a, z: b, level: height(a, b, level) }
    score = value
  }
  for (let i = 1; i <= 15 && i * 0.12 < score; i++)
    for (const [du, dv] of offsets) offer(x + i * 0.12 * du, z + i * 0.12 * dv)
  return best
}
// Walking keeps this far from a stone too tall to step onto, see constrain().
// A hand can lower the kitten closer than that. Return the stone that is
// left with too little room, and by how much.
function crowding(x, z, y) {
  let stone = null,
    short = 0.0001
  for (const s of stones) {
    const margin = groundRim(x, z, y, s)
    if (!margin) continue
    const need = s[2] + margin - dist(x - s[0], z - s[1])
    if (need <= short) continue
    stone = s
    short = need
  }
  return stone && { stone, short }
}
// The nearest ground beside the stones that the kitten could also have walked
// to. Step straight out of the closest wall. In the notch between two stones
// the steps alternate and close in on the corner. Null if there is room here
// already, undefined where a stone top or another obstacle needs patch().
function foothold(d, x, z) {
  const level = height(x, z, d.basis)
  let a = x,
    b = z,
    tight = null,
    wall = null
  for (let i = 0; i < 24; i++) {
    const y = height(a, b, d.basis)
    if (blocks(a, b, d.basis) >= y || Math.abs(y - level) > 0.29) return
    tight = crowding(a, b, y)
    if (!tight) break
    wall = tight.stone
    const [u, v] = wall,
      out = (tight.short + 0.012) / dist(a - u, b - v)
    a += (a - u) * out
    b += (b - v) * out
  }
  if (tight || !movable(a, b)) return
  for (const [u, v, r] of nearby(d.solid, a, b))
    if (dist(a - u, b - v) < r + (r < 0.15 ? 0.52 : 0.734)) return
  return a === x && b === z ? null : { x: a, z: b, level, wall }
}
// Ease over to a foothold fixed in the world. Under load the paws go no
// faster than at a walk, a fall leaves more room. A kitten still on its way
// towards the wall is only held off, straight out from it.
const pace = fall => mix(100, 55, smooth(0.07, 0.7, fall))
function approach(d, to, shelf, ticks, fall, walled) {
  const dx = to.x - d.x,
    dz = to.z - d.z
  const [u, v] = walled ? [dx, dz] : [to.x - to.wall[0], to.z - to.wall[1]],
    l = Math.max(1e-6, dist(u, v))
  return {
    u: u / l,
    v: v / l,
    ticks: Math.max(20, ticks, Math.round(pace(fall) * dist(dx, dz))),
    i: 0,
    prev: 0,
    shelf,
    x: to.x,
    z: to.z
  }
}
// A tail or a hock pressed onto a lip carries the drawn body well above its
// own floor, until it slips off and all of that is gone within one step. Turn
// the lift into height of the body first, which leaves the picture alone, and
// hold it until the shift has cleared the lip. Then gravity takes over. Not
// every step is drawn, so measure the lift instead of reading it off.
const exchange = 4
let sheet = null,
  point = null
function drawnLift({ g, s, d }) {
  sheet ??= new Float32Array(3 * (s.K.renderOffsets.length - 1))
  g.skin(s, sheet, d.lively)
  return g.o.y - g.raise
}
function hoist({ s }, dy) {
  s.body.h += dy
  for (const p of [s.goal, s.p, s.rig.cPose]) for (let i = 1; i < p.length; i += 3) p[i] += dy
}
// How far to go until nothing in the sheet is held up by a stone any more.
function overhang({ g }, { u, v }, lift) {
  point ??= g.o.clone()
  let clear = 0
  for (let i = 0; i < sheet.length; i += 3) {
    g.toWorld(point.fromArray(sheet, i))
    for (const [x, z, r, top] of stones) {
      const a = point.x - x,
        b = point.z - z,
        inside = r * r - a * a - b * b
      if (inside <= 0 || point.y - lift > top) continue
      const along = a * u + b * v
      clear = Math.max(clear, Math.sqrt(inside + along * along) - along)
    }
  }
  return clear
}
function perched(kit, shift, seen) {
  const { g, s, d } = kit,
    lift = drawnLift(kit)
  if (lift < 0.03) {
    shift.guard = 12
    return
  }
  const clear = overhang(kit, shift, lift)
  if (!clear) return
  const way = (shift.x - d.x) * shift.u + (shift.z - d.z) * shift.v
  shift.lift = shift.total = Math.max(0.02, seen - g.raise)
  shift.from = shift.at = Math.max(0, s.body.h)
  shift.hold = way - clear - 0.02
  shift.i = -exchange
  // The paws hang free for this part, so it can go at the pace of a fall.
  shift.ticks = Math.max(20, Math.round(pace(lift) * way))
}
function balance(kit, shift, left) {
  const { d, s } = kit,
    b = s.body
  if (!b.override || d.air > 0 || left < shift.hold || shift.i >= shift.ticks) {
    shift.lift = 0
    return
  }
  // Start fast. Just off the ground the legs still bear and add to the lift.
  const part = Math.min(0, shift.i) / exchange
  shift.at = Math.max(shift.at, mix(shift.from, shift.total, 1 - part * part))
  hoist(kit, shift.at - b.h)
  b.vy = b.v.y = 0
  b.grounded = false
  b.handback = null
  if (shift.i > 0) return
  // The body hangs differently once it is up. Follow that, and make up for a
  // tail that swings clear before the exchange is complete.
  const drawn = b.h + drawnLift(kit)
  shift.total = Math.max(shift.total, drawn)
  if (drawn > shift.lift - 0.01) return
  hoist(kit, shift.lift - drawn)
  shift.at = b.h
}
// Let go, the soft forelegs spring forward a little. A toe that gets over the
// lip that way would lift the entire kitten onto it. Give way by as much.
function giveWay(kit, shift) {
  shift.guard = kit.d.air > 0 ? 0 : shift.guard - 1
  const lift = drawnLift(kit)
  if (lift < 0.03) return 0
  const clear = overhang(kit, shift, lift)
  return clear < 0.05 ? clear + 0.006 : 0
}
export function takePlane(g) {
  return {
    origin: g.raise,
    peak: height(g.o.x, g.o.z, g.raise),
    x: g.o.x,
    z: g.o.z,
    level: g.raise,
    leanX: g.leanX,
    leanZ: g.leanZ
  }
}
// A dangling pad can catch the lip before the body reaches the ground.
// Use the four centres from the last fixed step, even if it wasn't drawn.
// Leave room for the swing at a high face and the longer heel at the back.
function clearPaws({ g, d, s, hand }, { x, z, yaw }, level) {
  if (!hand || !nearStones(x, z, 1.1) || blocks(x, z, d.basis) >= level) return
  const wall = crowding(x, z, level)
  if (!wall) return
  const [a, b, r, top] = wall.stone,
    length = dist(x - a, z - b)
  if (length <= r || s.body.h > Math.max(1.1, top - g.raise + 0.62)) return
  const width = Math.max(0.2, (top - level) / 2)
  let gap = Infinity,
    hind = false
  point ??= g.o.clone()
  for (let i = 0; i < g.centres.length; i++) {
    g.toWorld(point.copy(g.centres[i]))
    const space = dist(point.x - a, point.z - b) - r
    if (space < gap) {
      gap = space
      hind = i >= 2
    }
  }
  if (gap >= width) return
  const step = Math.min(wall.short + (hind ? 0.05 : -0.012), width + 0.14 - gap)
  if (step <= 0) return
  // A hand on its way to the top must be free to cross the near edge.
  const [u, v] = rot(hand.to[0], hand.to[2], yaw)
  if (blocks(g.heldPlane.x + u, g.heldPlane.z + v, level) > level + 0.245) return
  const to = { x: x + ((x - a) * step) / length, z: z + ((z - b) * step) / length }
  // Between stones the nearest wall can point straight into the other one.
  const next = crowding(to.x, to.z, height(to.x, to.z, level))
  if (next && next.stone !== wall.stone) return
  return approach(d, to, level, 20, s.body.h, true)
}
// Crossing onto a different stone and putting the kitten down while
// still holding it needs an earlier change of coordinates. Move the
// previous goal, live attachment and hand target into that frame too.
export function clearPlane(kit, st) {
  const { g, s, d } = kit,
    b = s.body,
    H = g.heldPlane,
    level = height(st.x, st.z, d.basis)
  let floor = level
  H.peak = Math.max(H.peak, floor)
  if (H.peak > floor + 0.29) {
    // The lower floor becomes available only after the hanging feet and
    // the tip of the tail have actually cleared the old lip.
    const u = Math.sin(st.yaw),
      v = Math.cos(st.yaw)
    for (const [x, z] of offsets) {
      const along = x * u + z * v
      const r = 0.78 + 0.46 * along * along + (along < 0 ? 0.208 : 0)
      const y = blocks(st.x + x * r, st.z + z * r, d.basis)
      if (y <= H.peak + 0.016 && y > floor + 0.29) floor = y
    }
  }
  H.weight = smooth(0.091, 0.44, dist(H.x - st.x, H.z - st.z))
  floor = H.origin + (floor - H.origin) * H.weight
  // A descending hand can leave a foot perched on the old rim while
  // the centre already points to the lower floor. Start the same landing
  // search before contact. Allow the player to carry on past the assist.
  const descending = b.vy < -0.55 && !H.guiding && H.weight > 0.6
  if (d.lively && descending) {
    const shift = clearPaws(kit, st, level)
    if (shift) {
      H.guiding = true
      kit.landShift = shift
    }
  }
  if (descending && !H.guiding && floor > level + 0.245 && b.h < 0.86) {
    const to = patch(d, st.x, st.z, st.yaw, H.level + Math.max(0, b.h))
    if (to) {
      H.guiding = true
      kit.landShift = {
        u: to.x - st.x,
        v: to.z - st.z,
        ticks: clamp(Math.round(18 + 8 * dist(to.x - st.x, to.z - st.z)), 17, 34),
        i: 0,
        prev: 0,
        shelf: to.level
      }
    }
  }
  // Predict the clearance of a lifted head under the curved masonry.
  // Limit the hand spring at its target before the ears reach the stone.
  const grab = b.grab
  if (grab && kit.hand) {
    H.limit ??= grab.ceiling - H.origin + H.level
    const normal = H.limit + H.origin - H.level
    const across = Math.abs(st.x - bridgeX),
      along = Math.abs(st.z - bridgeZ)
    const low =
      d.basis < archFloor && along < 21 / unit ? smooth(bridgeHalf + 2.57, bridgeHalf + 0.68, across) : 0
    const side = along + 1.018 + 0.23 * smooth(2.1, 3.92, along)
    const roof = water + (12.08 / unit) * Math.sqrt(Math.max(0, 1 - ((side * unit) / 22) ** 2))
    const cap = Math.max(0.323, roof - H.level - 2.92)
    grab.ceiling = normal + low * (Math.min(normal, cap) - normal)
    const wanted = clamp(kit.hand.to[1], -2.8, 2.3)
    const clearance = Math.max(0, cap - (H.limit - 1.31) - 0.092 + H.origin - H.level)
    grab.target.y = grab.start.y + wanted - low * Math.max(0, wanted - clearance)
  }
  const dy = clamp(H.level - floor, -Math.min(0.061, Math.max(0, b.h)), 0.061)
  if (Math.abs(dy) < 0.0002) return
  H.level -= dy
  g.raise -= dy
  b.h += dy
  if (b.h > 0.00001) b.grounded = false
  for (const p of [b.grab.start, b.grab.target, b.grab.cursor]) p.y += dy
  b.grab.ceiling += dy
  for (let i = 1; i < s.rig.cPose.length; i += 3) s.rig.cPose[i] += dy
  for (let i = 1; i < s.goal.length; i += 3) {
    s.goal[i] += dy
    s.p[i] += dy
  }
}
export function releasePlane(kit) {
  const { g, d, s, st } = kit,
    b = s.body,
    plane = g.heldPlane
  g.heldPlane = null
  if (!plane || !b.carry) return null
  const high = g.raise + Math.max(0, b.h),
    level = height(st.x, st.z, d.basis),
    lofty = b.h > 0.069 || g.raise - level > 0.23
  const gravity = b.parameters.gravity,
    airtime = h => (Math.sqrt(b.vy * b.vy + 2 * gravity * Math.max(0.16, h)) + b.vy) / gravity
  let near,
    walled = null
  if (d.lively && nearStones(st.x, st.z, 2.1)) {
    // Even pressed to the ground the kitten can be closer to a stone than its
    // paws have use for. In a fall, look where the swing of the hand ends.
    walled = crowding(st.x, st.z, level)
    const t = lofty ? airtime(high - level) : 0,
      [u, v] = rot(b.v.x * t, b.v.z * t, st.yaw)
    near = foothold(d, st.x + u, st.z + v)
    if (near === null && lofty && !walled) {
      // The wrists can tuck by 0.25 as the hand lets go. Allow for the
      // shoulder's share of that travel. The shift only catches an actual
      // approach, never pulling a kitten back towards the wall.
      const [dx, dz] = rot(0, 0.42 * 0.25, st.yaw)
      const tucked = foothold(d, st.x + u + dx, st.z + v + dz)
      if (tucked) near = { ...tucked, level: height(st.x + u, st.z + v, d.basis) }
    }
    // A throw off the edge can predict open ground even while the body
    // is still over a narrow tread. Keep the search for a safe top there.
    if (near === null && lofty && !walled && !roomAt(st.x, st.z, 0, level)) near = undefined
  }
  let dest = near,
    raised = 0
  if (near === undefined) {
    // Pressed into the crevice between two stones, the kitten is drawn resting
    // on their rims. Let it settle on a top that is no higher than that.
    if (walled && !lofty) raised = drawnLift(kit)
    dest = lofty || walled ? patch(d, st.x, st.z, st.yaw, high + raised) : null
    if (raised && dest?.level > level + 0.28) hoist(kit, raised)
    else raised = 0
  }
  const floor = dest ? dest.level : level,
    resting = dest && walled && !lofty && !raised,
    seen = resting ? g.raise + b.h + drawnLift(kit) : 0
  const delta = clamp(g.raise - floor, -Math.max(0, b.h), 2.1)
  if (Math.abs(delta) > 0.002) {
    // Rebase the local vertical coordinate and its history by equal
    // amounts, leaving world-space velocity, residuals and momentum intact.
    b.h += delta
    if (b.h > 0.00001) b.grounded = false
    for (let j = 1; j < s.goal.length; j += 3) {
      s.goal[j] += delta
      s.p[j] += delta
    }
    g.raise -= delta
  }
  d.basis = height(d.x, d.z, d.basis)
  d.clearance = d.drop = 0
  d.airStart = null
  if (!dest) return null
  // Steer gently toward that patch during free fall. No post-impact snap.
  const ticks = clamp(Math.floor(101 * airtime(b.h)), 14, 49)
  if (near || walled) {
    // Hold off the swing of the hand all the way down. It lasts until the
    // body has met the ground, a step or two after the paws.
    const span = lofty ? Math.ceil(120 * airtime(b.h)) + 3 : ticks
    // A throw can start just inside the margin. Keep the tangential motion
    // along that face even when the predicted foothold lies to one side.
    const straight = walled && (!lofty || near?.wall !== walled.stone)
    const shift = approach(d, dest, floor, span, Math.max(raised, b.h), straight)
    if (resting) perched(kit, shift, seen)
    return shift
  }
  return { u: dest.x - st.x, v: dest.z - st.z, ticks, i: 0, prev: 0, shelf: floor }
}
export function settle(kit) {
  const { d, landShift: shift } = kit
  const w = smooth(0, shift.ticks, ++shift.i)
  const t = w - shift.prev,
    open = 1 - shift.prev
  shift.prev = w
  const { u, v, x, z } = shift
  if (x === undefined) return [t * u, t * v]
  // Whatever the player has walked in the meantime shortens the rest.
  const left = Math.max(0, (x - d.x) * u + (z - d.z) * v)
  let step = open > 1e-9 ? (t / open) * left : 0
  if (shift.lift) balance(kit, shift, left)
  else if (shift.guard) step = Math.min(left, Math.max(step, giveWay(kit, shift)))
  // A pad must not take hold of a place that the body is still leaving.
  kit.g.plane.planted.fill(0)
  return [step * u, step * v]
}
