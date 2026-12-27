// Mass-weighted shape matching. Residual displacements are small in the
// moving target frame, so the inertia tensor solves the three rotational
// degrees of freedom without constraining translation or changing ear lag.
export class Skull {
  constructor(s) {
    this.s = s
    this.index = Uint16Array.from([...s.kind.keys()].filter(i => s.kind[i] === 1 && s.x0[3 * i + 1] > 0.75))
    this.w = new Float64Array(s.n)
    let sum = 0
    for (let i of this.index) {
      const h = s.x0[3 * i + 1],
        q = Math.min(1, (h - 0.75) / 0.57)
      this.w[i] = (0.24 + 0.76 * q * q * (3 - 2 * q)) * s.body.m[i]
      sum += this.w[i]
    }
    for (let i of this.index) this.w[i] /= sum
    this.strength = 0
  }
  solve(x, g) {
    const s = this.s,
      wt = s.authored.p['head.firm'] * 0.01
    if (!wt || !s.authored.active18) return
    let cx = 0,
      cy = 0,
      cz = 0,
      dx = 0,
      dy = 0,
      dz = 0
    const list = this.index,
      m = this.w
    for (let l = 0; l < list.length; l++) {
      const i = list[l],
        j = 3 * i,
        w = m[i]
      cx += g[j] * w
      cy += g[j + 1] * w
      cz += g[j + 2] * w
      dx += (x[j] - g[j]) * w
      dy += (x[j + 1] - g[j + 1]) * w
      dz += (x[j + 2] - g[j + 2]) * w
    }
    if ((s.surfaceHold && s.active) || s.body.override) {
      const support = 1 - (s.body.override ? 0.45 : 0.52) * wt
      dx *= support
      dy *= support
      dz *= support
    }
    let a = 1e-6,
      b = 0,
      c = 0,
      d = 1e-6,
      e = 0,
      f = 1e-6,
      t1 = 0,
      t2 = 0,
      t3 = 0
    for (let l = 0; l < list.length; l++) {
      const i = list[l],
        j = i * 3,
        w = m[i]
      const u = g[j] - cx,
        v = g[j + 1] - cy,
        z = g[j + 2] - cz
      const p = x[j] - g[j] - dx,
        q = x[j + 1] - g[j + 1] - dy,
        r = x[j + 2] - g[j + 2] - dz
      a += w * (v * v + z * z)
      b -= w * u * v
      c -= w * u * z
      d += w * (u * u + z * z)
      e -= w * v * z
      f += w * (u * u + v * v)
      t1 += w * (v * r - z * q)
      t2 += w * (z * p - u * r)
      t3 += w * (u * q - v * p)
    }
    const A = d * f - e * e,
      B = c * e - b * f,
      C = b * e - c * d,
      D = a * f - c * c,
      E = b * c - a * e,
      F = a * d - b * b
    const inv = 1 / (a * A + b * B + c * C)
    const ox = (A * t1 + B * t2 + C * t3) * inv,
      oy = (B * t1 + D * t2 + E * t3) * inv,
      oz = (C * t1 + E * t2 + F * t3) * inv
    this.strength =
      (s.body.override ? 0.297 : 0.18) * wt * wt * (1 + 0.81 * s.authored.p['head.module'] * 0.01)
    for (let l = 0; l < list.length; l++) {
      const i = list[l],
        j = i * 3
      const u = g[j] - cx,
        v = g[j + 1] - cy,
        z = g[j + 2] - cz
      const q =
        this.strength *
        (1 - (s.body.override ? 0.604 : 0.79) * s.grab[i]) *
        Math.min(1, (s.x0[j + 1] - 0.68) * 2.34)
      x[j] += q * (g[j] + dx + oy * z - oz * v - x[j])
      x[j + 1] += q * (g[j + 1] + dy + oz * u - ox * z - x[j + 1])
      x[j + 2] += q * (g[j + 2] + dz + ox * v - oy * u - x[j + 2])
    }
  }
}
