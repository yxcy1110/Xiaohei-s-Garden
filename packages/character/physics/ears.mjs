// Inertia fit inspired by the independent ear trial in 独立方案/双耳.
// Project on the *simulation nodes*, before contact and the final volume
// barrier, so the finger, collisions and skin all see the same deformation.
// Project only non-rigid residuals. The moving target contains the K pose.
import { clamp } from '#animation/motion.mjs'
class Cartilage {
  constructor(s, side) {
    this.s = s
    const a = s.authored.nodeInfo
    this.nodes = []
    this.pivot = []
    this.width = []
    for (let i = 0; i < a.length; i++) {
      const q = a[i]
      if (q.sign !== side || q.y < 1.41 || q.z > 0.32 || q.pinna < 0.22) continue
      if (s.kind[i] === 1 && q.pinR > 0.82 && q.pinR < 1.069) this.pivot.push(3 * i)
      if (q.pinWall > 0.075 && q.pinna > 0.66) {
        this.nodes.push(3 * i)
        this.width.push(q.pinWall * q.pinna)
      }
    }
    this.kind = side === 1 ? 2 : 3
    this.pinch = 0
  }
  step() {
    const s = this.s
    const held = s.active && (s.surfaceHold ? s.grip.a.kind === this.kind : s.kind[s.source] === this.kind)
    this.pinch = clamp(this.pinch + (held ? 0.115 : -0.068), 0, 1)
  }
  solve(x, g, weight) {
    const { nodes: n, pivot: p, width: m, s } = this
    let cx = 0,
      cy = 0,
      cz = 0,
      dx = 0,
      dy = 0,
      dz = 0
    for (let k = 0; k < p.length; k++) {
      const j = p[k]
      cx += g[j]
      cy += g[j + 1]
      cz += g[j + 2]
      dx += x[j] - g[j]
      dy += x[j + 1] - g[j + 1]
      dz += x[j + 2] - g[j + 2]
    }
    const inv = 1 / p.length
    cx *= inv
    cy *= inv
    cz *= inv
    dx *= inv
    dy *= inv
    dz *= inv
    // Small proper rotations about the moving patch. A full turn of the cat
    // costs nothing because x and g already include that transform.
    let a = 1e-5,
      b = 0,
      c = 0,
      d = 1e-5,
      e = 0,
      f = 1e-5,
      x1 = 0,
      x2 = 0,
      x3 = 0
    for (let k = 0; k < n.length; k++) {
      const j = n[k],
        w = m[k],
        u = g[j] - cx,
        v = g[j + 1] - cy,
        z = g[j + 2] - cz
      const t = x[j] - g[j] - dx,
        q = x[j + 1] - g[j + 1] - dy,
        r = x[j + 2] - g[j + 2] - dz
      a += w * (v * v + z * z)
      b -= w * u * v
      c -= w * u * z
      d += w * (u * u + z * z)
      e -= w * v * z
      f += w * (u * u + v * v)
      x1 += w * (v * r - z * q)
      x2 += w * (z * t - u * r)
      x3 += w * (u * q - v * t)
    }
    const A = d * f - e * e,
      B = c * e - b * f,
      C = b * e - c * d,
      D = a * f - c * c,
      E = b * c - a * e,
      F = a * d - b * b
    const iw = 1 / (a * A + b * B + c * C)
    const ox = (A * x1 + B * x2 + C * x3) * iw,
      oy = (B * x1 + D * x2 + E * x3) * iw,
      oz = (C * x1 + E * x2 + F * x3) * iw
    const phi = Math.sqrt(ox * ox + oy * oy + oz * oz) + 1e-10,
      turn = Math.min(0.34, phi)
    const st = Math.sin(turn) / phi,
      ct = (1 - Math.cos(turn)) / (phi * phi)
    const keep = weight * (1 - 0.53 * this.pinch)
    for (let k = 0; k < n.length; k++) {
      const j = n[k],
        w = keep * m[k] * (1 - 0.86 * s.grab[j / 3]),
        u = g[j] - cx,
        v = g[j + 1] - cy,
        z = g[j + 2] - cz
      const q = oy * z - oz * v,
        r = oz * u - ox * z,
        t = ox * v - oy * u
      x[j] += w * (g[j] + dx + q * st + (oy * t - oz * r) * ct - x[j])
      x[j + 1] += w * (g[j + 1] + dy + r * st + (oz * q - ox * t) * ct - x[j + 1])
      x[j + 2] += w * (g[j + 2] + dz + t * st + (ox * r - oy * q) * ct - x[j + 2])
    }
  }
}
export class EarPhysics {
  constructor(s) {
    this.s = s
    this.left = new Cartilage(s, 1)
    this.right = new Cartilage(s, -1)
    this.brace = 0
  }
  reset() {
    this.left.pinch = this.right.pinch = this.brace = 0
  }
  step() {
    this.left.step()
    this.right.step()
    const s = this.s,
      p = s.authored.p
    const down = Math.max(0, -Math.cos((p['travel.bank'] * Math.PI) / 180))
    const touch = (p['touch.ear'] || 0) * 0.01
    const support =
      s.active || s.body.override
        ? touch * clamp((down + 0.04) / 0.41, 0, 1) * (1 - clamp(s.body.h / 0.31, 0, 1))
        : 0
    this.brace = clamp(this.brace + clamp(support - this.brace, -0.083, 0.21), 0, 1)
  }
  solve(x, g) {
    const w = (this.s.authored.p['head.pinna'] || 0) * 0.0047
    if (w) {
      this.left.solve(x, g, w)
      this.right.solve(x, g, w)
    }
    // An ear bearing the skull must keep clearance between its inner
    // and outer walls. Apply the extra support on volume nodes during
    // the distance iterations. Keep the tips soft when pinched directly.
    if (w && this.brace > 0) {
      const s = this.s
      for (let j = 0; j < s.n; j++)
        if (s.kind[j] === 2 || s.kind[j] === 3) {
          const k = j * 3,
            near = 1 - clamp((g[k + 1] - 0.135) / 0.465, 0, 1)
          const v = 0.75 * w * this.brace * near * (1 - 0.52 * s.grab[j])
          x[k] += v * (g[k] - x[k])
          x[k + 1] += v * (g[k + 1] - x[k + 1])
          x[k + 2] += v * (g[k + 2] - x[k + 2])
        }
    }
  }
}
