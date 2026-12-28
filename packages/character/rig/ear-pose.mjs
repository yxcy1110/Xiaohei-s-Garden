// The crown and both pinnae share the original 40-edge rims. The ear
// controllers operate in the rigid head frame on BOTH sets of material
// points, ahead of the volume guard and XPBD. A point on the cranium
// keeps its resting radius. No extra draw call, no second skin.
import { fade } from '#core/math.mjs'
const rad = Math.PI / 180
const ease = (t, a, b) => {
  t = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const cy = 1.595,
  ry = 0.895,
  rz = 0.91,
  N = 5
const M = 96,
  ds = 0.94 / M,
  base = 0.84
const d1 = 0.548,
  d2 = 0.596,
  d3 = -Math.sqrt(1 - d1 * d1 - d2 * d2)
const f2 = 0.036,
  B = Math.sqrt(1 - d2 * d2 - f2 * f2)
const f1 = (-d2 * f2 * d1 - B * d3) / (1 - d2 * d2),
  f3 = (-d2 * f2 * d3 + B * d1) / (1 - d2 * d2)
const w1 = d2 * f3 - d3 * f2,
  w2 = d3 * f1 - d1 * f3,
  w3 = d1 * f2 - d2 * f1
const at = (a, i, u) => a[i] + u * (a[i + 1] - a[i])
function prepare(q) {
  const x = Math.abs(q.x),
    y = (q.y - cy) / ry,
    z = q.z / rz
  const r = Math.hypot(x, y, z)
  // Evaluate by rest distance rather than skinning weight. The ear cavity
  // crosses from 99% ear to 7% ear on a single ring of the neutral asset.
  q.pinna = ease(x, 0.124, 0.422) * ease(q.y, 1.16, 1.5) * (1 - ease(z, 0.12, 0.49))
  q.pinR = r
  q.pinWall = ease(r, 0.973, 1.227)
  q.pinTip = ease(r, 1.064, 1.628)
  return q
}
const inner = q => q.pinna !== 0 && !(q.pinWall > 0)
export const earZones = {
  // Below the wall of the ear a point stays at rest within the skull.
  still: {
    width: 4,
    test: inner,
    row(q, w, k) {
      w[k] = q.pinna
      w[k + 1] = q.sign * Math.abs(q.x)
      w[k + 2] = ry * ((q.y - cy) / ry)
      w[k + 3] = rz * (q.z / rz)
    }
  },
  wall: [0, 1].map(side => ({
    width: 10,
    test: q => q.pinna !== 0 && q.pinWall > 0 && (q.x < 0 ? 1 : 0) === side,
    row(q, w, k) {
      const x = Math.abs(q.x),
        y = (q.y - cy) / ry,
        z = q.z / rz,
        r = q.pinR
      const a = ease(r, 1.019, 1.184),
        b = ease(r, 0.968, 1.063)
      w[k] = q.pinna
      w[k + 1] = x
      w[k + 2] = y
      w[k + 3] = z
      w[k + 4] = q.pinWall * (0.3 + 0.7 * q.pinTip)
      w[k + 5] = x * f1 + y * f2 + z * f3 - 0.269
      w[k + 6] = 0.24 + 0.76 * q.pinTip
      w[k + 7] = a
      w[k + 8] = b
      w[k + 9] = (1 - a) * r
    }
  }))
}
const controls = ['fold', 'tilt', 'turn', 'flop', 'stand', 'bulk', 'sweep']
class Pinna {
  constructor(sign) {
    this.sign = sign
    this.inputs = new Float64Array(controls.length)
    this.curves = new WeakMap()
    this.single = new Float64Array(3)
    this.revision = 0
    for (const k of ['D', 'F', 'sin', 'cos']) this[k] = new Float64Array(M + 1)
  }
  setup(p, id) {
    const v = k => p[id + '.' + k] || 0
    // A change of head pose alone leaves the local ear curve intact.
    let changed = !this.revision
    for (let i = 0; i < controls.length; i++) {
      const value = v(controls[i])
      if (value !== this.inputs[i]) changed = true
      this.inputs[i] = value
    }
    if (!changed) return
    this.revision++
    this.fold = v('fold') * rad
    this.tilt = v('tilt') * rad
    this.turn = v('turn') * rad
    this.flop = v('flop') * 0.01
    this.stand = v('stand')
    this.bulk = v('bulk') * 0.01
    // The longitudinal curve is integrated instead of blending two matrices.
    // A separate angle controls the direction the lobe falls over the crown.
    this.sweep = v('sweep') * 0.01
    const h = this.flop
    const pinch = v('fold') - v('tilt') - 0.21 * v('turn')
    const safe = pinch > 0 ? 1 - 0.51 * ease(pinch, 17, 45) : 1 - 0.24 * ease(-pinch, 32, 47)
    const cf = (1 - 0.46 * h) * safe
    this.x = (this.tilt * 0.82 * cf) / N
    this.y = (this.turn * 0.78 * cf) / N
    this.z = (-this.fold * 0.94 * cf) / N
    if (h) {
      let D = base,
        F = 0,
        theta = 0
      for (let i = 0; i <= M; i++) {
        this.D[i] = D
        this.F[i] = F
        this.cos[i] = Math.cos(theta)
        this.sin[i] = Math.sin(theta)
        const s = (i + 0.5) * ds,
          t = s / 0.834
        const k = (2.79 + 1.75 * t * t) * h * ease(s, 0.032, 0.186)
        const da = k * ds,
          len = ds + (0.268 + 0.205 * (1 - ease(s, 0.2, 0.53))) * da
        D += Math.cos(theta + da * 0.5) * len
        F += Math.sin(theta + da * 0.5) * len
        theta += da
      }
    }
  }
  // Pull the points of one ear towards their pose in the frame of the head.
  shape(zone, blend, head, v) {
    if (!zone.count) return
    // Single-point editor zones are rewritten in place for every handle.
    if (zone.count === 1) {
      this.spread(zone, this.single)
      this.swing(zone, this.single)
      this.settle(zone, this.single, blend, head, v)
      return
    }
    let curve = this.curves.get(zone)
    if (!curve) {
      curve = { points: new Float64Array(3 * zone.count), revision: -1 }
      this.curves.set(zone, curve)
    }
    if (curve.revision !== this.revision) {
      this.spread(zone, curve.points)
      this.swing(zone, curve.points)
      curve.revision = this.revision
    }
    this.settle(zone, curve.points, blend, head, v)
  }
  // Thickness, fold and hang, from the rest position to the packed points p.
  spread({ count, rest }, p) {
    const { flop: h, sweep, bulk } = this,
      thick = bulk + 0.348 * h
    // Beyond the soft base each angle is the same for the rest of the ear.
    let phi = 0,
      sinPhi = 0,
      cosPhi = 1,
      warp = 0,
      sinWarp = 0,
      cosWarp = 1,
      turn = 0,
      sinTurn = 0,
      cosTurn = 1
    for (let n = 0, k = 0; n < count; n++, k += 10) {
      const x0 = rest[k + 1],
        y0 = rest[k + 2],
        z0 = rest[k + 3]
      // Increase the distance between the two walls along the local normal.
      // Both sides of a pinna use the same arc, even on impact.
      const pad = rest[k + 4] * thick * rest[k + 5]
      let x = x0 + f1 * pad,
        y = y0 + f2 * pad,
        z = z0 + f3 * pad
      if (h) {
        let s = x * d1 + y * d2 + z * d3
        // Spread the rounded tip across the fold, compensating axial compression.
        const tip = ease(s, 1.048, 1.67)
        const rim = 0.56 * h * tip * (x * w1 + y * w2 + z * w3 + 0.04)
        const pull = 0.077 * h * tip
        x += w1 * rim - d1 * pull
        y += w2 * rim - d2 * pull
        z += w3 * rim - d3 * pull
        s -= pull
        if (s > base) {
          const f = x * f1 + y * f2 + z * f3
          const active = ease(s, 0.896, 1.452) * (1 - ease(f, 0.14, 0.389))
          const protrude = h * 0.142 * active
          s -= h * 0.032 * ease(s, 1.1, 1.686)
          const v = Math.min(M, (s - base) / ds),
            j = Math.min(M - 1, Math.floor(v)),
            a = v - j
          const D = at(this.D, j, a) - (f - protrude) * at(this.sin, j, a) - (x * d1 + y * d2 + z * d3)
          const F = at(this.F, j, a) + (f - protrude) * at(this.cos, j, a) - f
          x += d1 * D + f1 * F
          y += d2 * D + f2 * F
          z += d3 * D + f3 * F
        }
        // Roll the upper wall forward along a parallel of the crown. The
        // bending phase sets thickness. The second rotation sets the hang.
        const l = Math.sqrt(x * x + y * y + z * z)
        const roll = h * (0.245 + 0.069 * sweep) * ease(l, 0.965, 1.35)
        if (roll !== phi) {
          phi = roll
          sinPhi = Math.sin(roll)
          cosPhi = Math.cos(roll)
        }
        const D = x * d1 + y * d2 + z * d3,
          F = x * f1 + y * f2 + z * f3
        const u = D * (cosPhi - 1) - F * sinPhi
        const v = F * (cosPhi - 1) + D * sinPhi
        const c = 1 - ((h * 0.249 * Math.max(0, l - 1.014)) / l) * ease(l, 1.014, 1.215)
        const q = (0.138 - 0.245 * sweep) * h * ease(l, 0.971, 1.4)
        if (q !== warp) {
          warp = q
          sinWarp = Math.sin(q)
          cosWarp = Math.cos(q)
        }
        const X = x + d1 * u + f1 * v,
          Y = y + d2 * u + f2 * v
        x = (X * cosWarp - Y * sinWarp) * c
        y = (Y * cosWarp + X * sinWarp) * c
        z = (z + d3 * u + f3 * v) * c
        const t = (0.037 + 0.472 * sweep) * h * ease(l, 0.96, 1.39)
        if (t !== turn) {
          turn = t
          sinTurn = Math.sin(t)
          cosTurn = Math.cos(t)
        }
        const side = x * cosTurn + z * sinTurn
        z = z * cosTurn - x * sinTurn
        x = side
      }
      p[3 * n] = x
      p[3 * n + 1] = y
      p[3 * n + 2] = z
    }
  }
  // Turn around the base of the ear in small steps, all points at a time.
  swing({ count, rest }, p) {
    const { x: rx, y: turnY, z: rollZ } = this,
      stand = this.stand * (1 - 0.89 * this.flop),
      ox = 0.703,
      oy = 0.565,
      oz = -0.399
    for (let i = 0; i < N; i++)
      for (let n = 0, k = 0; n < 3 * count; n += 3, k += 10) {
        const x = p[n],
          y = p[n + 1],
          z = p[n + 2],
          d = x * x + y * y + z * z
        // Outside of a radius of 1.27 the turn is complete and needs no
        // correction towards the skull. This is most of the ear.
        const outer = d > 1.613,
          l = outer ? 0 : Math.sqrt(d),
          u = outer ? 1 : ease(l, 0.967, 1.258)
        if (!u) continue
        const A = rx * u,
          B = turnY * u,
          C = rollZ * u,
          lift = (stand * rest[k + 6]) / N
        const dx = B * (z - oz) - C * (y - oy),
          dy = C * (x - ox) - A * (z - oz),
          dz = A * (y - oy) - B * (x - ox)
        const X = x + dx + 0.5 * (B * dz - C * dy)
        const Y = y + dy + 0.5 * (C * dx - A * dz) + lift * u
        const Z = z + dz + 0.5 * (A * dy - B * dx)
        let gain = 1
        if (!outer) {
          const h1 = Math.sqrt(X * X + Y * Y + Z * Z)
          gain += Math.max(0, (l - h1) / h1) * (1 - ease(l, 0.984, 1.27))
        }
        p[n] = X * gain
        p[n + 1] = Y * gain
        p[n + 2] = Z * gain
      }
  }
  // Keep the radius of the wall at rest near the skull, then follow the head.
  settle({ count, ids, rest }, p, blend, head, v) {
    const { sign } = this,
      e = head.elements,
      unit = 1 / e[15]
    for (let n = 0, k = 0; n < count; n++, k += 10) {
      let x = p[3 * n],
        y = p[3 * n + 1],
        z = p[3 * n + 2]
      const R = Math.sqrt(x * x + y * y + z * z)
      const a = rest[k + 7],
        b = rest[k + 8],
        t = b * (a + rest[k + 9] / R),
        u = 1 - b
      x = sign * (x * t + rest[k + 1] * u)
      y = ry * (y * t + rest[k + 2] * u)
      z = rz * (z * t + rest[k + 3] * u)
      const i = ids[n],
        g = rest[k] * blend
      v[i] += ((e[0] * x + e[4] * y + e[8] * z + e[12]) * unit - v[i]) * g
      v[i + 1] += ((e[1] * x + e[5] * y + e[9] * z + e[13]) * unit - v[i + 1]) * g
      v[i + 2] += ((e[2] * x + e[6] * y + e[10] * z + e[14]) * unit - v[i + 2]) * g
    }
  }
}
export class PinnaPair {
  constructor() {
    this.pair = [new Pinna(1), new Pinna(-1)]
  }
  prepare(q) {
    return prepare(q)
  }
  setup(p) {
    this.blend = (p['head.pinna'] || 0) * 0.01
    if (!this.blend) return
    this.pair[0].setup(p, 'earL')
    this.pair[1].setup(p, 'earR')
  }
  shape(field, head, x) {
    if (!this.blend) return
    const { count, ids, rest: w } = field.still,
      e = head.elements,
      unit = 1 / e[15]
    for (let n = 0, k = 0; n < count; n++, k += 4) {
      const i = ids[n],
        g = w[k] * this.blend,
        a = w[k + 1],
        b = w[k + 2],
        c = w[k + 3]
      x[i] += ((e[0] * a + e[4] * b + e[8] * c + e[12]) * unit - x[i]) * g
      x[i + 1] += ((e[1] * a + e[5] * b + e[9] * c + e[13]) * unit - x[i + 1]) * g
      x[i + 2] += ((e[2] * a + e[6] * b + e[10] * c + e[14]) * unit - x[i + 2]) * g
    }
    for (let side = 0; side < 2; side++) this.pair[side].shape(field.wall[side], this.blend, head, x)
  }
}

// Ears that still follow their skinning, for clips below full head.pinna.
// Differential fold in the local space of the head. Transport the outer
// rim over the scalp. Points on each concentric layer share an angle.
export function standEars(state, points, v) {
  const { pinna, flop, stand, headLocal, headInv } = state
  if (pinna.blend >= 1 || !(flop[0] || flop[1] || stand[0] || stand[1])) return
  const local = headInv.elements,
    head = headLocal.elements,
    scale = 1 / local[15],
    unit = 1 / head[15]
  for (let n = 0, i = 0; n < points.length; n++, i += 3) {
    const q = points[n],
      side = q.x < 0 ? 1 : 0
    let a = v[i],
      b = v[i + 1],
      c = v[i + 2]
    if (q.y > 1.3 && flop[side]) {
      const x = (local[0] * a + local[4] * b + local[8] * c + local[12]) * scale,
        y = ((local[1] * a + local[5] * b + local[9] * c + local[13]) * scale - 1.58) / 0.86,
        z = ((local[2] * a + local[6] * b + local[10] * c + local[14]) * scale) / 0.93
      const r = Math.sqrt(x * x + y * y + z * z)
      const u = flop[side] * fade(Math.abs(x), 0.06, 0.56) * fade(y, -0.13, 0.6) * (1 - fade(z, 0.29, 0.86))
      const s = u * fade(r, 0.965, 1.57)
      if (s > 0) {
        const theta = s * 0.936,
          si = Math.sin(theta),
          co = Math.cos(theta)
        const k = 1 - (0.52 * u * Math.max(0, r - 1)) / r
        const X = x * (1 + (k - 1) * 0.94),
          Y = 1.58 + (y * co - z * si) * 0.86 * k,
          Z = (y * si + z * co) * 0.93 * k
        a = (head[0] * X + head[4] * Y + head[8] * Z + head[12]) * unit
        b = (head[1] * X + head[5] * Y + head[9] * Z + head[13]) * unit
        c = (head[2] * X + head[6] * Y + head[10] * Z + head[14]) * unit
      }
    }
    if (q.ear && stand[side]) {
      const h = stand[side] * q.ear * fade(q.y, 1.89, 2.55)
      a += head[4] * h
      b += head[5] * h
      c += head[6] * h
    }
    v[i] = a
    v[i + 1] = b
    v[i + 2] = c
  }
}
