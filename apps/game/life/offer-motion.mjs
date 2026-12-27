// Flight, bounces and rolling of one small thing at the fixed 120 Hz step. The
// aiming arc runs these very steps ahead of time, there is no second formula
// for the preview. A body is plain data and survives structuredClone.
import { bounded, bridgeX, clamp, height, movable, unit, water } from '#game/world/terrain/terrain.mjs'
import { stoneTop } from '#game/world/camera/span-view.mjs'
import { nearby } from '#game/movement/obstacles.mjs'
import { DT } from '#core/time.mjs'
import { offerSpecs } from './offer-kinds.mjs'
import {
  floorAt,
  isLow,
  onSpan,
  inVault,
  rail,
  railTop,
  roofOver,
  slopeAt,
  topsOf,
  vaultAt,
  wetAt
} from './offer-ground.mjs'

export const gravity = 14.8
const patience = 9
export function newBody(from, v = [0, 0, 0]) {
  return {
    x: from.x,
    y: from.y,
    z: from.z,
    vx: v[0],
    vy: v[1],
    vz: v[2],
    low: isLow(from.x, from.z, from.y),
    wet: false,
    roof: false,
    grounded: false,
    age: 0,
    calm: 0,
    q: [0, 0, 0, 1],
    still: false
  }
}
// Orientation of a round thing after it has travelled (dx, dz) on its rim.
// Turning a stored quaternion keeps the pattern in place when a wall or a slope
// changes the direction of the roll.
export function rollOver(q, dx, dz, r) {
  const d = Math.sqrt(dx * dx + dz * dz)
  if (d < 1e-7) return
  const half = (0.5 * d) / r,
    s = Math.sin(half) / d,
    w = Math.cos(half),
    ax = dz * s,
    az = -dx * s
  const [x, y, z, e] = q
  q[0] = w * x + ax * e - az * y
  q[1] = w * y + az * x - ax * z
  q[2] = w * z + az * e + ax * y
  q[3] = w * e - ax * x - az * z
  const n = 1 / Math.hypot(q[0], q[1], q[2], q[3])
  for (let i = 0; i < 4; i++) q[i] *= n
}
// Speed and kind of the last impact, or null. One object per step at most.
const strike = (v, on) => ({ v, on })
const surfaceName = (b, x, z) => (b.wet ? '水' : b.roof ? '瓦' : onSpan(x, z) && !b.low ? '石' : '地')

export function stepBody(b, spec, solid) {
  if (b.still) return null
  const r = spec.size
  let hit = null
  b.age += DT
  b.vy -= gravity * DT
  let x = b.x + b.vx * DT,
    y = b.y + b.vy * DT,
    z = b.z + b.vz * DT
  if (!movable(x, z)) {
    // Just inside. The limit itself no longer counts as part of the garden.
    ;[x, z] = bounded(x, z).map(v => v * 0.999)
    b.vx *= -0.3
    b.vz *= -0.3
  }

  // The bridge is entered from above, through the arch or not at all.
  if (onSpan(x, z)) {
    if (!onSpan(b.x, b.z)) {
      b.low = inVault(x, z) && y + 2 * r < vaultAt(z)
      if (!b.low && y < stoneTop(x * unit, z * unit) / unit - 0.24) {
        // An end or a side of the masonry.
        if (onSpan(x, b.z)) b.vx *= -0.38
        else b.vz *= -0.38
        hit = strike(Math.hypot(b.vx, b.vz), '石')
        x = b.x
        z = b.z
      }
    }
    if (b.low) {
      const roof = vaultAt(z) - 2 * r
      if (y > roof) {
        if (inVault(x, z) && roof > floorAt(x, z, true) + 0.05 && Math.abs(b.y - roof) < 0.4) {
          y = roof
          b.vy = Math.min(0, -0.3 * b.vy)
        } else {
          z = b.z
          b.vz *= -0.38
        }
      }
    } else if (onSpan(x, z)) {
      const side = Math.sign(x - bridgeX) || 1,
        u = Math.abs(x - bridgeX)
      if (u + r > rail.inner && u - r < rail.outer && y < railTop(z)) {
        const inside = Math.abs(b.x - bridgeX) < (rail.inner + rail.outer) / 2
        x = bridgeX + side * (inside ? rail.inner - r : rail.outer + r)
        if (b.vx * side > 0 === inside) {
          if (Math.abs(b.vx) > 0.8) hit = strike(Math.abs(b.vx), '石')
          b.vx *= -0.42
        }
      }
    }
  } else b.low = false

  // Tiles carry whatever comes down on them and shed it over the eaves.
  const tile = roofOver(x, z)
  b.roof = tile > -Infinity && b.y > tile - 0.4
  if (!b.roof) {
    const list = nearby(solid, x, z)
    const tall = list.length ? topsOf(solid) : null
    for (let i = 0; i < list.length; i++) {
      const [a, c, rad] = list[i],
        lim = rad + r,
        dx = x - a,
        dz = z - c,
        d2 = dx * dx + dz * dz
      if (d2 >= lim * lim) continue
      const top = height(a, c) + tall.get(list[i])
      if (y >= top) continue
      const d = Math.sqrt(d2) || 1e-6,
        nx = dx / d,
        nz = dz / d
      if (b.y >= top - 0.03 && b.vy <= 0) {
        // Came down on top of a jar or a table. Let it slip off the edge, and
        // across a group of rocks in one direction instead of to and fro.
        y = top
        if (b.vy < -0.8) hit = strike(-b.vy, '木')
        b.vy = Math.max(0.55, -0.3 * b.vy)
        if (Math.hypot(b.vx, b.vz) < 1) {
          b.vx += nx * 1.25
          b.vz += nz * 1.25
        }
        continue
      }
      const inward = b.vx * nx + b.vz * nz
      if (inward < 0) {
        if (inward < -0.8) hit = strike(-inward, '木')
        b.vx -= 1.36 * inward * nx
        b.vz -= 1.36 * inward * nz
      }
      // One that started inside is eased out, never thrown to the rim.
      const out = Math.min(lim - d, d < lim - 0.12 ? 3 * DT : lim - d)
      x += nx * out
      z += nz * out
    }
  }

  const ground = (u, v) => (b.roof ? Math.max(roofOver(u, v), floorAt(u, v)) : floorAt(u, v, b.low))
  // A quay, a terrace or a boulder stands in the way like a wall.
  if (!b.roof && ground(x, z) - b.y > 0.27) {
    const alongX = ground(x, b.z) - b.y <= 0.27,
      alongZ = ground(b.x, z) - b.y <= 0.27
    const speed = Math.hypot(b.vx, b.vz)
    if (!alongX || !alongZ || speed < 0.3) {
      if (!alongX) {
        x = b.x
        b.vx *= -0.4
      }
      if (!alongZ) {
        z = b.z
        b.vz *= -0.4
      }
    }
    if (ground(x, z) - b.y > 0.27) {
      x = b.x
      z = b.z
    }
    if (speed > 0.9) hit = strike(speed, '石')
  }

  const wasWet = b.wet
  b.wet = !b.roof && wetAt(x, z, b.low)
  // What sinks knows no surface, not even in a finger's breadth of water.
  let f = spec.floats || b.roof ? ground(x, z) : height(x, z, b.low ? -Infinity : Infinity)
  // In the shallows it sits on the bed.
  if (b.wet && spec.floats) f = Math.max(water - 0.55 * r, height(x, z, b.low ? -Infinity : Infinity))
  b.grounded = false
  // How deep it sits decides how hard the water pushes. In balance at `f`.
  const draught = 0.05 + 0.5 * r
  if (b.wet && y <= (spec.floats ? f + draught : water)) {
    if (!wasWet || (b.y > water && y <= water)) hit = strike(Math.max(0.4, -b.vy), '水')
    if (spec.floats) {
      const sunk = clamp((f + draught - y) / draught, 0, 3)
      b.vy += (gravity * sunk - b.vy * 8.4 * Math.min(1, sunk)) * DT
      if (y < f - 0.5) y = f - 0.5
    } else b.vy = Math.max(b.vy, -1.1)
    const slow = 1 - 1.9 * DT
    b.vx *= slow
    b.vz *= slow
  }
  if (b.wet && spec.floats) {
    // Afloat, the push of this step cancels the weight of the next one.
    const idle = Math.hypot(b.vx, b.vz) < 0.07 && Math.abs(b.vy - gravity * DT) < 0.05
    b.calm = idle && Math.abs(y - f) < 0.02 ? b.calm + 1 : 0
    if (b.calm > 12 || b.age > patience) {
      y = f
      b.still = true
    }
  } else if (y <= f || (y - f < 0.055 && b.vy <= 0 && b.vy > -0.75)) {
    let [gx, gz] = slopeAt(x, z, b.low)
    if (b.roof) {
      gx = clamp((roofOver(x + 0.1, z) - roofOver(x - 0.1, z)) * 5, -1.2, 1.2) || 0
      gz = clamp((roofOver(x, z + 0.1) - roofOver(x, z - 0.1)) * 5, -1.2, 1.2) || 0
    }
    if (b.wet) gx = gz = 0
    const m = 1 / Math.sqrt(1 + gx * gx + gz * gz)
    const vn = (b.vy - b.vx * gx - b.vz * gz) * m
    y = f
    if (vn < -0.82) {
      hit = strike(-vn, surfaceName(b, x, z))
      const k = (1 + spec.bounce) * vn * m
      b.vx += k * gx
      b.vy -= k
      b.vz += k * gz
      b.vx *= 1 - spec.grip
      b.vz *= 1 - spec.grip
    } else {
      b.grounded = true
      if (vn < 0) {
        b.vx += vn * m * gx
        b.vy -= vn * m
        b.vz += vn * m * gz
      }
      const v = Math.hypot(b.vx, b.vz),
        steep = Math.hypot(gx, gz)
      const drag = b.roof ? 0.6 : spec.drag * (b.age > patience - 3 ? 2.5 : 1)
      const slow = Math.max(0, v - drag * DT)
      if (!b.roof && steep < spec.hold && slow < 0.13) b.vx = b.vz = 0
      else if (v > 1e-6) {
        b.vx *= slow / v
        b.vz *= slow / v
      }
      // Nothing may come to rest up there, not even between two gables.
      if (b.roof) b.vz += (steep < 0.2 ? 4 : 1.2) * DT
      b.vy = b.vx * gx + b.vz * gz
    }
    b.calm = b.grounded && !b.roof && Math.hypot(b.vx, b.vz) < 0.05 ? b.calm + 1 : 0
    if (b.calm > 9 || (b.age > patience && !b.roof)) b.still = true
  } else b.calm = 0

  if (spec.round) rollOver(b.q, x - b.x, z - b.z, r)
  b.x = x
  b.y = y
  b.z = z
  if (b.still) b.vx = b.vy = b.vz = 0
  return hit
}

// Solve the discrete flight, so the thing passes through the chosen point on a
// whole step. A stronger throw is flatter and quicker.
export function aimVelocity(from, to, power = 0.5, loft = 0) {
  const d = Math.hypot(to.x - from.x, to.z - from.z)
  const rise = Math.max(0, to.y - from.y)
  const T = clamp(0.5 + d * 0.085, 0.5, 1.6) * (1.13 - 0.26 * power) + 0.13 * rise + loft
  const n = Math.max(24, Math.round(T / DT)),
    t = n * DT
  return [(to.x - from.x) / t, (to.y - from.y) / t + (gravity * (t + DT)) / 2, (to.z - from.z) / t]
}

// Runs the coming flight. `path` holds a point every few steps, `land` where it
// first meets the ground or the water, `rest` where it stops.
export function forecast(body, spec, solid, { every = 4, path = null, limit = 1080 } = {}) {
  const b = { ...body, q: [0, 0, 0, 1] }
  let land = null,
    bumped = false
  if (path) path.push({ x: b.x, y: b.y, z: b.z, u: 0 })
  for (let i = 1; i <= limit && !b.still; i++) {
    const hit = stepBody(b, spec, solid)
    if (!land && (b.grounded || (hit && hit.on !== '木' && b.y <= floorAt(b.x, b.z, b.low) + 0.06)))
      land = { x: b.x, y: b.y, z: b.z, at: i }
    else if (hit && !land) bumped = true
    if (path && (i % every === 0 || (land && land.at === i) || b.still))
      path.push({ x: b.x, y: b.y, z: b.z, u: land ? 1 : 0 })
  }
  return { land: land ?? { x: b.x, y: b.y, z: b.z, at: 0 }, rest: b, bumped }
}

// Lofts from flat to steep. The first that comes down where it was aimed wins.
// If a wall is in the way of all of them, the closest result is shown and
// thrown as it is, instead of passing through the wall.
export function launch(kind, from, to, power, solid) {
  const spec = offerSpecs[kind]
  let best = null,
    miss = Infinity
  for (const loft of [0, 0.22, 0.5, 0.85]) {
    const v = aimVelocity(from, to, power, loft),
      body = newBody(from, v)
    const { land, bumped } = forecast(body, spec, solid, { limit: 300 })
    const off = Math.hypot(land.x - to.x, land.z - to.z) + (Math.abs(land.y - to.y) > 0.6 ? 3 : 0)
    if (off < miss - 0.02) {
      miss = off
      best = body
    }
    if (!bumped && off < 0.3) break
  }
  return best
}
