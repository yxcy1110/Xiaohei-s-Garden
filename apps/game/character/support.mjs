// The four bottom bands are evaluated through the original signed
// stencils. We solve five translations: a common support height and four
// limited pad displacements. The rendered mesh is subdivided only once.
import { makePadKernel } from './pad-kernel.mjs'
import { TailUnit } from '#character/rig/tail-chain.mjs'
import { Matrix4 } from '#three/three.module.js'
import {
  dist,
  mix,
  earth,
  blocks,
  clamp,
  smooth,
  stones,
  nearStones,
  bridgeHalf,
  bridgeX,
  bridgeZ,
  deckY,
  deck,
  water,
  length,
  unit
} from '#game/world/terrain/terrain.mjs'
import { courtY } from '#game/world/terrain/valley.mjs'
import { hub } from '#game/movement/origin.mjs'
const low = -100
const cell = 0.082
const paws = ['FL.stance', 'FR.stance', 'HL.stance', 'HR.stance']
const padTravel = 0.137,
  freeRise = 0.211,
  trunkRise = 0.258
// This rolling bilinear cache covers the expanded valley without
// allocating a dense array for every sample in the landscape.
const samples = new Float32Array(512 * 512),
  tags = new Uint32Array(samples.length)
const sampleKey = (i, j) => ((i + 8192) << 15) + (j + 8192)
function lookup(i, j) {
  const p = (i & 511) + ((j & 511) << 9),
    key = sampleKey(i, j)
  if (tags[p] !== key) {
    samples[p] = earth(i * cell, j * cell)
    tags[p] = key
  }
  return samples[p]
}
// Adjacent skin vertices share the same four grid samples, even across
// the two support passes. Cache only the original Float32 corners in a
// small rolling window. Interpolate afresh at each exact world point.
const cellTags = new Uint32Array(32 * 32),
  corners = new Float32Array(cellTags.length * 4)
function base(x, z) {
  const X = x / cell,
    Z = z / cell,
    i = Math.floor(X),
    j = Math.floor(Z)
  const key = sampleKey(i, j),
    slot = (i & 31) + ((j & 31) << 5),
    p = 4 * slot
  if (cellTags[slot] !== key) {
    corners[p] = lookup(i, j)
    corners[p + 1] = lookup(i + 1, j)
    corners[p + 2] = lookup(i, j + 1)
    corners[p + 3] = lookup(i + 1, j + 1)
    cellTags[slot] = key
  }
  return mix(mix(corners[p], corners[p + 1], X - i), mix(corners[p + 2], corners[p + 3], X - i), Z - j)
}
// The caller has already included the tread in h. Only a rounded
// approach to a climbable stone can raise the anticipated support.
function ledge(x, z, h, bearing) {
  if (!nearStones(x, z, 0.075)) return h
  for (let i = 0; i < stones.length; i++) {
    const stone = stones[i],
      u = x - stone[0],
      v = z - stone[1],
      r = stone[2],
      y = stone[3]
    if (y <= h || Math.abs(u) > r + 0.075 || Math.abs(v) > r + 0.075) continue
    // Anticipate only a climbable step. At the foot of a high rock
    // the vertical wall beside a swinging wrist is not a support plane.
    // The true footprint still collides, including on a jump landing.
    const d = dist(u, v) - r
    if (d <= 0) h = y
    else if (d < 0.075) h = mix(h, y, smooth(0.075, 0, d) * smooth(0.306, 0.219, y - bearing))
  }
  return h
}
// How far anything can stand out above the support plane within a box of the
// body. Most of the skin near the ground is still clear of it, and a point
// above both bounds needs neither its cell nor its tread looked up. Between
// four samples the ground is never higher over the plane than at one of them.
// The bounds hold for blocks() and ledge(), whatever their exact outline. The
// deck slopes like the ground and is measured from the plane as well. It bows
// up between two samples by much less than its sag.
const slack = 1e-6,
  sag = 0.002
const bounds = { rise: 0, tread: 0 }
function survey(e, x, y, z, box, edge) {
  const across = (a, b, c) => {
    const mid = (box.x0 + box.x1) * a + (box.y0 + box.y1) * b + (box.z0 + box.z1) * c
    const half =
      (box.x1 - box.x0) * Math.abs(a) + (box.y1 - box.y0) * Math.abs(b) + (box.z1 - box.z0) * Math.abs(c)
    return [(mid - half) / 2 - slack, (mid + half) / 2 + slack]
  }
  const [u0, u1] = across(e[0], e[4], e[8]),
    [v0, v1] = across(e[2], e[6], e[10])
  const x0 = x + u0,
    x1 = x + u1,
    z0 = z + v0,
    z1 = z + v1
  const i0 = Math.floor(x0 / cell),
    i1 = Math.floor(x1 / cell) + 1,
    j0 = Math.floor(z0 / cell),
    j1 = Math.floor(z1 / cell) + 1
  bounds.rise = bounds.tread = Infinity
  // On its side, or thrown wide open: look every point up as before.
  if (!(e[5] > 0.5) || !((i1 - i0) * (j1 - j0) < 4096)) return bounds
  const a = e[4] / e[5],
    b = e[6] / e[5]
  let rise = -Infinity
  for (let j = j0; j <= j1; j++) {
    const row = b * (j * cell - z) - a * x - y
    for (let i = i0; i <= i1; i++) {
      const h = lookup(i, j) + a * i * cell + row
      if (h > rise) rise = h
    }
  }
  let tread = -Infinity
  if (edge) {
    if (
      x1 > bridgeX - bridgeHalf &&
      x0 < bridgeX + bridgeHalf &&
      z1 > bridgeZ - length &&
      z0 < bridgeZ + length
    ) {
      const side = Math.max(a * u0, a * u1) - y + sag
      for (let j = j0; j <= j1; j++) rise = Math.max(rise, deck(j * cell) + b * (j * cell - z) + side)
    }
    if (x1 * unit > -78 && x0 * unit < 60.1 && z1 * unit > -40 && z0 * unit < -13)
      tread = Math.max(tread, courtY / unit)
    for (const [u, v, radius, top] of stones) {
      const r = radius + 0.08
      if (x1 > u - r && x0 < u + r && z1 > v - r && z0 < v + r) tread = Math.max(tread, top)
    }
  }
  bounds.rise = rise + slack
  bounds.tread = tread + slack
  return bounds
}
const nearBlock = (x, z) =>
  (Math.abs(x - bridgeX) < bridgeHalf + 2.41 && Math.abs(z - bridgeZ) < length + 2.21) ||
  (x * unit < 64 && x * unit > -84 && z * unit < -8 && z * unit > -46) ||
  nearStones(x, z, 2.7)

// A raised slab under a trailing tail should move its twelve-link
// carrier, not act as a fifth load-bearing pad. Read the current socket,
// hind legs and lag, and solve the same length/curvature/contact limits
// as in the studio. The terrain deflection never feeds back into the
// authored channel, the XPBD impulse or the next airborne target.
export class TailClearance {
  constructor(r) {
    this.unit = new TailUnit(r)
    this.cage = r.cPose.slice()
    this.best = new Float64Array(256 * 3)
    this.delta = new Float64Array(36)
    this.angle = 0
    this.active = false
    this.matrix = new Matrix4()
  }
  depth(c, g, e) {
    let high = 0
    for (let k = 3146 * 3; k < 3402 * 3; k += 3) {
      const x = c[k] - g.ox,
        y = c[k + 1],
        z = c[k + 2] + hub - g.oz
      const Y = g.raise + x * e[1] + y * e[5] + z * e[9]
      if (Y > deckY + 0.05) continue
      const X = g.o.x + x * e[0] + y * e[4] + z * e[8],
        Z = g.o.z + x * e[2] + y * e[6] + z * e[10]
      const top = ledge(X, Z, Math.max(g.raise, blocks(X, Z, g.raise)), g.raise)
      if (top > g.raise + 0.006) high = Math.max(high, top - Y + 0.012)
    }
    return high
  }
  track(g, s) {
    if (g.cold) this.angle = 0
    this.active = false
    if (!s.detached || (!nearBlock(g.o.x, g.o.z) && this.angle < 0.001)) {
      this.angle = 0
      return
    }
    const e = this.matrix.makeRotationFromQuaternion(g.q).elements
    const { unit, cage, delta } = this
    const r = s.rig,
      history = s.tailMotion
    let remaining = this.depth(r.cPose, g, e)
    if (!remaining && this.angle < 0.001) {
      this.angle = 0
      return
    }
    let selected = 0,
      next = this.angle * 0.885
    let best = remaining + 0.00002
    cage.set(history.valid && s.mix ? history.cage : r.cPose)
    // Relax on a fixed step rather than on a draw call. Give the base
    // less torque than the free end, including when descending a slope.
    for (let i = 0; i < 6; i++) {
      if ((i || next <= 0.001) && remaining >= 0.0001) next += clamp(1.58 * remaining, 0.013, 0.41)
      if (next < 0.001 || next > 1.95) break
      for (let l of unit.links) {
        const j = 3 * l.i,
          u = next * (0.68 + 0.32 * smooth(0.04, 0.51, l.s))
        const h = history.valid ? history.delta : null
        delta[j] = (h ? h[j] : 0) + u * e[1]
        delta[j + 1] = (h ? h[j + 1] : 0) + u * e[5]
        delta[j + 2] = (h ? h[j + 2] : 0) + u * e[9]
      }
      unit.solve(cage, r.p, r.matrices[1], this)
      remaining = this.depth(cage, g, e)
      if (remaining < best) {
        selected = next
        best = remaining
        this.best.set(cage.subarray(3146 * 3, 3402 * 3))
      }
      if (remaining < 0.0001) break
    }
    this.angle = selected
    this.active = selected > 0
  }
}
// Same reach as collectPaws. A slope in the open needs no change.
function besideLip({ o, raise }) {
  if (!nearStones(o.x, o.z, 0.84)) return false
  for (const [x, z, radius, top] of stones) {
    if (top <= raise + 0.12) continue
    const gap = dist(x - o.x, z - o.z) - radius
    if (gap > 0 && gap < 0.84) return true
  }
  return false
}
export class PadContact {
  constructor(r, lists) {
    const K = r.K,
      n = K.renderOffsets.length - 1
    const region = new Uint8Array(K.controls.length).fill(4)
    for (let i = 0; i < 4; i++) for (const p of lists[i]) region[p] = i
    this.region = region
    const o = K.renderOffsets,
      u = K.renderColumns,
      a = K.renderWeights
    this.kind = new Uint8Array(n)
    const mask = new Float32Array(5)
    this.first = new Uint16Array(n)
    for (let i = 0; i < n; i++) {
      mask.fill(0)
      let best = -1
      for (let j = o[i]; j < o[i + 1]; j++) {
        mask[region[u[j]]] += a[j]
        if (a[j] > best) {
          best = a[j]
          this.first[i] = u[j] * 3
        }
      }
      this.kind[i] = mask.indexOf(Math.max(...mask))
    }
    this.o = o
    this.u = u
    this.a = a
    this.sampler = makePadKernel(this, 3 * K.controls.length)
    this.m = new Matrix4()
    this.need = new Float64Array(5)
    this.low = new Float64Array(5)
    this.field = new Float64Array(K.controls.length * 4)
    this.stance = new Float64Array(4)
    this.legs = new Float64Array(4)
    this.adjust = new Float64Array(12)
    this.planted = new Uint8Array(4)
    this.anchor = new Float64Array(8)
    this.useAlign = false
    this.k = 0
    this.box = { x0: -1.2, x1: 1.2, y0: -0.2, y1: 0.8, z0: -1.4, z1: 1.4 }
    // Temporary inequalities below each sole. Store the altitude only for
    // relevant vertices, while they are still in the uncorrected space.
    this.probeIdx = new Uint16Array(n)
    this.probeY = new Float64Array(n)
    this.limit = new Float64Array(4)
  }
  // A continuous kernel across seams avoids folding the armpit. Use the
  // inverse-rotated global up vector so an adjustment cannot slide an
  // already planted paw down the slope.
  weights(pts, g, shared = 0) {
    const f = this.field,
      q = g.shift
    // Opposite strokes on a step can fold the inner wrist against the
    // belly. Keep each sole independent but let the wrists blend sooner.
    const wrist = mix(0.303, 0.18, shared)
    const sole = mix(0.126, 0.1, shared)
    const squeeze = shared && shared * smooth(padTravel, trunkRise, q[0] + q[1] + q[2] + q[3])
    for (let j = 0, k = 0; j < pts.length; j += 3, k += 4) {
      const y = pts[j + 1]
      if (y > 0.659) {
        f[k] = f[k + 1] = f[k + 2] = f[k + 3] = 0
        continue
      }
      // When several pads push up together, narrow the influence above
      // the sole to about 3/4 radius. The kernel takes squared distances.
      let n = 0,
        outer = 0.2025,
        inner = 0.081
      if (squeeze && y > 0.1) {
        const width = 1 - 0.44 * squeeze * smooth(0.1, 0.18, y)
        outer *= width
        inner *= width
      }
      for (let i = 0; i < 4; i++) {
        const c = g.centres[i],
          x = c.x - pts[j],
          z = c.z - pts[j + 2]
        const dh = Math.max(0, c.y - y - 0.021)
        const far = x * x + z * z + dh * dh
        // Only the rim of a pad's reach needs the curve.
        const t = far >= outer ? 0 : far <= inner ? 1 : smooth(outer, inner, far)
        n += t
        f[k + i] = t
      }
      if (!n) continue
      // A loaded paw and a passing foot can be close during a turn. The
      // steep end of the kernel must stay on its own pad. Cross-fade only
      // above the wrist where the two influences can meet the torso.
      const owner = this.region[j / 3]
      if (owner < 4 && y < wrist) {
        // Separate siblings on a pivot. Keep fore/hind influence continuous
        // through the ventral fold where the gallop gathers all four feet.
        const peer = k + (owner ^ 1)
        const remove = f[peer] * smooth(wrist, sole, y) * smooth(0.15, 0.86, f[k + owner])
        n -= remove
        f[peer] -= remove
      }
      const w = smooth(0.659, 0.123, y) / Math.max(1, n)
      for (let i = 0; i < 4; i++) f[k + i] *= w
    }
  }
  // The input and controller lock the soles in the horizontal plane.
  // Tilting that plane shortens their stride projection by 1-cos(angle).
  // Undo that horizontal component on the load-bearing paw, before looking
  // up the height. A swinging limb and a held kitten must remain free.
  track(g, s, standing) {
    const e = this.m.makeRotationFromQuaternion(g.q).elements
    // The free spring can already be at rest while control is still being
    // handed back. Pin the actual prints before the standing pose takes over.
    const b = s.body,
      resume =
        standing &&
        b.handback &&
        b.grounded &&
        b.h > -0.001 &&
        b.step - b.handback.from >= b.handback.duration &&
        besideLip(g)
    if (g.cold || (b.override && !resume) || b.carry) {
      this.planted.fill(0)
      this.useAlign = false
      return
    }
    const canTilt = g.leanX * g.leanX + g.leanZ * g.leanZ >= 0.0004
    const t = this.adjust,
      c = Math.cos(g.yaw),
      d = Math.sin(g.yaw)
    let max = 0
    for (let i = 0; i < 4; i++) {
      const p = g.centres[i],
        x = p.x - g.ox,
        z = p.z + hub - g.oz
      const y = clamp(p.y, 0, 0.04),
        stance = s.authored.p[paws[i]]
      const wx = x * e[0] + y * e[4] + z * e[8],
        wz = x * e[2] + y * e[6] + z * e[10]
      let dx = canTilt ? c * x + d * z - wx : 0,
        dz = canTilt ? -d * x + c * z - wz : 0
      const w = smooth(24, 98, stance) * (1 - smooth(0.015, 0.115, p.y))
      let u = resume ? 0 : w * Math.min(1, 0.046 / Math.max(0.001, dist(dx, dz)))
      const k = 2 * i
      // Cache a world-space contact on the first loaded 120 Hz step.
      // Maintain it even when the support tangent rotates, and fade the
      // correction as the wrist starts coming up. Never key this to draw().
      const X = g.o.x + wx,
        Z = g.o.z + wz
      if (stance < 70 || w < 0.1) this.planted[i] = 0
      if (stance >= 99.95 && w > 0.9 && !this.planted[i] && (canTilt || g.jumping)) {
        this.anchor[k] = X + dx * u
        this.anchor[k + 1] = Z + dz * u
        this.planted[i] = 1
      }
      if (this.planted[i]) {
        const ax = this.anchor[k] - X,
          az = this.anchor[k + 1] - Z
        const gain = w * Math.min(1, 0.105 / Math.max(0.001, dist(ax, az)))
        const f = smooth(70, 99.95, stance)
        dx = mix(dx * u, ax * gain, f)
        dz = mix(dz * u, az * gain, f)
        u = 1
      }
      max = Math.max(max, dist(dx, dz) * u)
      t[3 * i] = (dx * e[0] + dz * e[2]) * u
      t[3 * i + 1] = (dx * e[4] + dz * e[6]) * u
      t[3 * i + 2] = (dx * e[8] + dz * e[10]) * u
    }
    this.useAlign = max >= 0.00004
  }
  align(g, pts) {
    if (!this.useAlign) return false
    const t = this.adjust
    this.weights(pts, g)
    const f = this.field
    for (let j = 0, k = 0; j < pts.length; j += 3, k += 4) {
      if (!f[k] && !f[k + 1] && !f[k + 2] && !f[k + 3]) continue
      for (let i = 0; i < 3; i++)
        pts[j + i] += f[k] * t[i] + f[k + 1] * t[3 + i] + f[k + 2] * t[6 + i] + f[k + 3] * t[9 + i]
    }
    return true
  }
  fit(g, s, pts, lively) {
    const { o, u, a, first, kind, low: bottom, need, legs, stance } = this
    const e = this.m.makeRotationFromQuaternion(g.q).elements
    const cx = g.o.x,
      cz = g.o.z,
      cy = g.raise
    const edge = nearBlock(cx, cz)
    this.edge = edge
    const wet = lively && cy < water && !s.body.override && !s.body.carry
    let cap = edge ? 0.781 : 0.32
    // A trailing pad can still press against the bank when its stroke
    // lifts it above the usual sole band. Use the ledge search height
    // there, leaving the narrow pass for open water.
    if (wet && !edge) {
      for (const c of g.centres) {
        const x = c.x - g.ox,
          z = c.z + hub - g.oz
        const X = cx + x * e[0] + c.y * e[4] + z * e[8]
        const Z = cz + x * e[2] + c.y * e[6] + z * e[10]
        if (base(X, Z) > cy + 0.12) {
          cap = 0.781
          break
        }
      }
    }
    g.o.y = g.raise
    g.correction = 0
    g.shift.fill(0)
    const aligned = this.align(g, pts)
    // All vertices on a leg use the same load for this pose.
    for (let i = 0; i < 4; i++) stance[i] = s.authored.p[paws[i]]
    // At a stone lip even a tiny horizontal shift can move the contact
    // vertex off the tread. Pre-align the loaded soft pads while the
    // wrist filter is idle. The final lock still follows compression.
    if (lively && g.jumping && !g.sleeve && s.mix === 1 && edge && Math.max(stance[0], stance[1]) >= 99.95) {
      for (const [x, z, radius, top] of stones)
        if (top > cy + 0.08 && dist(cx - x, cz - z) < radius + 0.8) {
          // Only align the pads here. Keep the belly out of the ground
          // search until the final lock has established the actual fold.
          g.soles.fit(g, s, pts, false)
          break
        }
    }
    let probes = 0
    need.fill(low)
    bottom.fill(10)
    const box = this.reach(pts, g, cap)
    const { rise, tread } = survey(e, cx, cy, cz, box, edge)
    // The least a tilt can add to the height of any point of the box.
    const tilt = Math.min(box.x0 * e[1], box.x1 * e[1]) + Math.min(box.z0 * e[9], box.z1 * e[9]),
      steep = 1 / e[5]

    const sampler = this.sampler
    const last = sampler ? sampler.sample(pts, cap) : kind.length
    for (let slot = 0; slot < last; slot++) {
      const i = sampler ? sampler.rows[slot] : slot
      let x = 0,
        y = 0,
        z = 0
      if (sampler) y = sampler.points[3 * slot + 1]
      else {
        if (pts[first[i] + 1] > cap + 0.24) continue
        for (let j = o[i]; j < o[i + 1]; j++) y += a[j] * pts[3 * u[j] + 1]
        if (y > cap) continue
      }
      const leg = kind[i]
      if (y < bottom[leg]) bottom[leg] = y
      // Neither the deepest point of its part nor a probe.
      const most = Math.max(rise - y * steep, tread - cy - y * e[5] - tilt) + 0.00046
      if (
        most <= need[leg] &&
        most <= (leg === 4 ? (edge ? -0.2 : Infinity) : stance[leg] > 64 ? -0.38 : Infinity)
      )
        continue
      if (sampler) {
        x = sampler.points[3 * slot]
        z = sampler.points[3 * slot + 2]
      } else {
        for (let j = o[i]; j < o[i + 1]; j++) {
          const k = 3 * u[j],
            w = a[j]
          x += w * pts[k]
          z += w * pts[k + 2]
        }
      }
      x -= g.ox
      z += hub - g.oz
      const X = cx + x * e[0] + y * e[4] + z * e[8],
        Z = cz + x * e[2] + y * e[6] + z * e[10],
        Y = cy + x * e[1] + y * e[5] + z * e[9]
      const h = base(X, Z)
      // The bridge layer and world point are identical for the swing,
      // the loaded toe and the support inequality. Query the tread once.
      const actual = edge ? Math.max(h, blocks(X, Z, cy)) : h
      let top = edge ? ledge(X, Z, actual, cy) : h
      // A swing toe anticipates the riser. A loaded pad, by contrast,
      // should bear on the actual tread, even as its heel clears the edge.
      if (leg < 4 && top > actual && stance[leg] > 8) {
        top = mix(top, actual, 0.895 * smooth(8, 100, stance[leg]))
      }
      const stroke = top - Y + 0.00046
      if ((leg < 4 && stroke > -0.38 && stance[leg] > 64) || (leg === 4 && edge && stroke > -0.2)) {
        this.probeIdx[probes] = i
        this.probeY[probes++] = actual - Y + 0.00046
      }
      if (stroke > need[leg]) need[leg] = stroke
    }
    // Preserve the free leg's height, including toe-off and the first
    // part of a jump. Let a stair contribute even before the toe plants.
    let n = 0,
      sum = 0,
      mx = low
    const load = s.body.override ? 1 - smooth(0.002, 0.095, s.body.h) : 1 - smooth(0.035, 0.206, s.body.h)
    // The filtered tangent trails a runner going over a steep bank. Let
    // gravity take the centre down with the stance instead of stretching
    // a single leg or allowing it to hover at the old height.
    let bearing = 0
    for (let i = 0; i < 4; i++) bearing = Math.max(bearing, stance[i])
    const descent = 0.027 * load * smooth(16, 99, bearing) * smooth(0.249, 0.4, dist(g.leanX, g.leanZ))
    let down = -0.066 - descent
    let minLift = -1,
      maxLift = 1
    for (let i = 0; i < 4; i++) {
      const active = load * (1 - smooth(0.025, 0.218, bottom[i]))
      // If two paws land on the start of a steep incline, share the
      // additional rise *before* clipping the per-leg correction. Otherwise
      // fixing the deepest toe at the end will lift the opposite one.
      const contact = active * smooth(72, 98, stance[i]) * smooth(-0.375, -0.225, need[i])
      if (contact > 0.06) {
        minLift = Math.max(minLift, mix(-0.4, need[i] - 0.1, contact))
        maxLift = Math.min(maxLift, mix(0.4, need[i] + 0.098, contact))
      }
      const amount =
        need[i] < -1 ? 0 : clamp(need[i], -0.149 - descent - 0.091 * contact, freeRise + 0.142 * contact)
      legs[i] = amount >= 0 ? amount : amount * active
      // A toe near the ground may be finishing a swing. Its clearance is
      // useful for collision, but it should not drag the whole stance plane
      // off a loaded paw on the next tread.
      const share = 0.16 + 0.84 * smooth(0, 94, stance[i])
      const w = active * share + (1 - active) * smooth(0, 0.128, Math.max(0, amount))
      n += w
      sum += w * legs[i]
      mx = Math.max(mx, amount)
    }
    // Preserve the usual stance height away from the limits. A little of
    // the common motion can occur in the pelvis on a downward touchdown.
    down = Math.min(down, Math.max(-0.124, maxLift))
    const preferred = clamp(sum / Math.max(0.91, n), down, 0.151) * load
    // Settle each ankle on its own target before borrowing vertical
    // travel from the trunk. Large steps still take precedence.
    const drive = g.relief
    const mean = mix(preferred, g.ride, drive)
    const raise = Math.max(need[4], mx - 0.132, minLift, Math.min(mean, maxLift))
    let dy = clamp(raise, down, trunkRise)
    // Across a stone edge the lower pads can try to pull the whole
    // kitten down another step. Keep first contact. Ease only that
    // extra pull as the spread exceeds one ankle's reach, up to both
    // ankles' travel. Use the hand and release speed limits in turn.
    const body = s.body
    const onStone = lively && body.override && nearStones(cx, cz)
    if (onStone && body.vy < 0 && dy < 0 && mx > dy) {
      const lowest = Math.min(need[0], need[1], need[2], need[3])
      const amount = smooth(0.098, 0.198, mx - lowest)
      if (amount && blocks(cx, cz, cy) >= cy)
        dy = mix(dy, Math.min(0, mx), amount * smooth(0, body.carry ? -5.3 : -2.6, body.vy))
    }
    g.o.y += dy
    this.k = dy
    const inverted = Math.abs(Math.sin((s.authored.p['travel.bank'] * Math.PI) / 360))
    for (let i = 0; i < 4; i++) {
      const blend = clamp((0.34 - bottom[i]) / 0.218, 0, 1) * load
      const w = Math.max(blend, smooth(-0.016, 0.04, legs[i]))
      // An unloaded heel must not pull the stomach down into a riser.
      // Always lift an intersecting toe. Let only actual stance draw it down.
      const reach = legs[i] - dy
      const planted = smooth(0, 93, stance[i])
      const foot = clamp(reach, -0.124, padTravel) * w * (1 - 0.94 * inverted) * (reach < 0 ? planted : 1)
      // Curl a departing toe before it starts to travel. Do not snap
      // the first passing pad back down to the support plane.
      // A foot already clear on its own needs less added toe roll.
      // Lifting it twice on a steep exit compresses the abdomen.
      const roll =
        0.043 *
        g.relief *
        smooth(21, 67, bearing) *
        smooth(98, 32, stance[i]) *
        smooth(0.087, 0.008, bottom[i])
      // Ending toe roll on entry must not discard a real upward contact
      // and pass the entire correction to the trunk in finish().
      const amount =
        roll > 0 || (wet && need[i] > dy) ? Math.max(foot, Math.min(padTravel, need[i] - dy + roll)) : foot
      g.shift[i] = amount
      g.correction = Math.max(g.correction, Math.abs(amount))
    }
    if (g.correction < 0.00006) return
    if (!aligned) {
      let shared = 0
      if (onStone && mx > padTravel) {
        // Once the highest tread exceeds one pad's travel the trunk
        // must help. Blend up to the free leg's rise limit only while
        // all four feet are taking weight during a lift or handover.
        let lightest = 100
        for (const id of paws) lightest = Math.min(lightest, s.authored.p[id])
        shared = smooth(padTravel, freeRise, mx) * smooth(72, 98, lightest)
      }
      this.weights(pts, g, shared)
    }
    const f = this.field,
      q = g.shift
    if (probes && g.correction > 0.006 && load > 0) {
      const { limit } = this,
        padRise = this.limits(q, dy, probes)
      for (let k = 0; k < 4; k++)
        if (limit[k] > -1) {
          const amount = load * smooth(64, 100, stance[k]) * smooth(0.006, 0.026, g.correction)
          // A planted pad can be a tread below the belly. The final rigid
          // correction will lift that tread contact, so precompensate while
          // the vertex influences are still available. The cap protects the
          // armpit on a high shelf.
          const settle = clamp(padRise - 0.0015, 0, 0.019) * 1.07
          q[k] = clamp(q[k] + amount * clamp(limit[k] - settle, -0.032, 0.029), -0.125, padTravel)
          g.correction = Math.max(g.correction, Math.abs(q[k]))
        }
    }
    for (let j = 0, k = 0; j < pts.length; j += 3, k += 4) {
      const d = q[0] * f[k] + q[1] * f[k + 1] + q[2] * f[k + 2] + q[3] * f[k + 3]
      if (!d) continue
      pts[j] += d * e[1]
      pts[j + 1] += d * e[5]
      pts[j + 2] += d * e[9]
    }
  }
  // The lowest point of a foreleg may be the elbow. Unlike the pad it has
  // only partial influence from a ground adjustment. Solve for the support
  // limit of every leg through the same subdivision weights as the surface.
  // Returns how far the belly would still be in the ground.
  limits(q, dy, probes) {
    const { o, u, a, kind, limit, probeIdx, probeY, field: f } = this
    limit.fill(-1e4)
    // Anything less under the belly is not counted anyway.
    let padRise = 0.0015
    // Take the deepest probe of every part first. Whatever the influence
    // on the others, most of them can then no longer set the limit.
    const deepest = [-1, -1, -1, -1, -1]
    for (let k = 0; k < probes; k++) {
      const leg = kind[probeIdx[k]]
      if (deepest[leg] < 0 || probeY[k] > probeY[deepest[leg]]) deepest[leg] = k
    }
    const sink = Math.min(0, q[0], q[1], q[2], q[3]) - slack
    for (let n = -5; n < probes; n++) {
      const k = n < 0 ? deepest[n + 5] : n
      if (k < 0) continue
      const i = probeIdx[k],
        leg = kind[i],
        room = probeY[k] - dy - sink
      if (leg === 4 ? room <= padRise : (room > 0 ? room / 0.44 : room) <= limit[leg]) continue
      let w = 0,
        rest = 0
      for (let j = o[i]; j < o[i + 1]; j++) {
        const v = 4 * u[j],
          value = a[j]
        if (leg < 4) w += f[v + leg] * value
        rest += value * (f[v] * q[0] + f[v + 1] * q[1] + f[v + 2] * q[2] + f[v + 3] * q[3])
      }
      if (leg === 4) {
        padRise = Math.max(padRise, probeY[k] - dy - rest)
        continue
      }
      if (w < 0.44) continue
      const dz = (probeY[k] - dy - rest) / w
      if (dz > limit[leg]) limit[leg] = dz
    }
    return padRise
  }
  // The box of the cage, in the frame of the support plane. Every weight of
  // the subdivision is positive, so the skin stays inside.
  reach(pts, g, cap) {
    const { box } = this
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = 0,
      z0 = Infinity,
      z1 = -Infinity
    for (let j = 0; j < pts.length; j += 3) {
      const x = pts[j],
        y = pts[j + 1],
        z = pts[j + 2]
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (z < z0) z0 = z
      if (z > z1) z1 = z
    }
    box.x0 = x0 - g.ox - slack
    box.x1 = x1 - g.ox + slack
    box.y0 = y0 - 0.2
    box.y1 = Math.max(cap, 0.776)
    box.z0 = z0 + hub - g.oz - slack
    box.z1 = z1 + hub - g.oz + slack
    return box
  }
  // Any remaining undershoot belongs to the *whole* support plane. It
  // may be a cheek, tail or elbow bearing weight during a tumble. Move
  // the actor as a rigid whole, never clamp individual mesh vertices.
  finish(g, pos) {
    const cx = g.o.x,
      cz = g.o.z
    const { edge, box } = this
    const e = this.m.elements
    const { rise, tread } = survey(e, cx, g.o.y, cz, box, edge),
      clear = Math.max(rise * e[5], box.y0)
    let gap = 0
    for (let j = 0; j < pos.length; j += 3) {
      const y = pos[j + 1]
      if (y > 0.776) continue
      const x = pos[j] - g.ox,
        z = pos[j + 2] + hub - g.oz
      if (
        y >= clear &&
        x >= box.x0 &&
        x <= box.x1 &&
        z >= box.z0 &&
        z <= box.z1 &&
        // On open ground the plane bound alone clears this point.
        (tread === -Infinity || g.o.y + x * e[1] + y * e[5] + z * e[9] >= tread)
      )
        continue
      const X = cx + x * e[0] + y * e[4] + z * e[8],
        Z = cz + x * e[2] + y * e[6] + z * e[10],
        Y = g.o.y + x * e[1] + y * e[5] + z * e[9]
      const u = Math.max(base(X, Z), edge ? blocks(X, Z, g.raise) : low) - Y
      if (u > gap) gap = u
    }
    this.residual = gap
    g.o.y += Math.min(0.27, gap)
  }
}
