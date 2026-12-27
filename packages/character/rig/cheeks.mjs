// Compliant jaw/pad contacts in material space, before ground contact and
// tetrahedral projection. Broad pressure lobes avoid single-vertex dents.
// Normal XPBD surface contact still handles displacement relative to this pose.
import { Vector3 as V } from '#three/three.module.js'
const sat = n => Math.max(0, Math.min(1, n))
function ease(x) {
  x = sat(x)
  return x * x * (3 - 2 * x)
}
export class Cheeks {
  constructor(art) {
    this.art = art
    this.r = art.r
    const { regions, controls } = this.r.K
    const filter = indices => Uint16Array.from(indices, i => i * 3)
    this.face = filter(
      regions.head.filter(
        i =>
          (controls[i][1] < 1.31 || (controls[i][1] < 1.685 && Math.abs(controls[i][0]) > 0.62)) &&
          controls[i][2] > -0.58
      )
    )
    this.feet = [filter(regions['fore.L']), filter(regions['fore.R'])]
    this.hub = new V()
    this.deformations = [this.r.controlInfo, this.r.nodeInfo].map(info => {
      let ids = []
      for (let i = 0; i < info.length; i++) {
        let q = info[i]
        if (q.y < 1.53 && q.z > -0.73) {
          q.cheek = ease((q.y - 0.5) / 0.28) * ease((1.53 - q.y) / 0.36) * ease((q.z + 0.73) / 0.39)
          q.palm = ease((0.58 - q.y) / 0.31) * ease((q.z + 0.29) / 0.22) * ease((Math.abs(q.x) - 0.01) / 0.13)
          ids.push(i)
        }
      }
      return [info, Uint16Array.from(ids)]
    })
    this.pressure = [0, 0]
    this.springs = 0
  }
  solve(p) {
    this.pressure.fill(0)
    this.springs = 0
    const a = this.art
    if (!p['touch.cheek']) return a.low
    // Material centre after root and whole-body rotation and volume scaling.
    let h = this.hub.copy(a.hub).applyMatrix4(a.root)
    h.y -= 0.57
    h.z += 0.316
    h.applyQuaternion(a.rotate)
    h.x *= a.comp
    h.y = h.y * a.scale + 0.57
    h.z = h.z * a.comp - 0.316
    const r = this.r,
      c = r.cPose
    const soft = p['touch.cheek'] * 0.01
    const dist = 0.04 + 0.016 * (1 - soft) - 0.026 * Math.min(1, a.domeF)
    for (let round = 0; round < 3; round++) {
      let moved = false
      for (let i = 0; i < 2; i++) if (this.resolve(c, i, soft, dist)) moved = true
      if (!moved) break
    }
    if (!this.springs) return a.low
    let y = 1000
    for (let i = 1; i < c.length; i += 3) if (c[i] < y) y = c[i]
    return y
  }
  resolve(c, side, soft, dist) {
    let xn = 0,
      yn = 0,
      zn = 0,
      cx = 0,
      cy = 0,
      cz = 0,
      total = 0,
      need = 0
    const pad = this.feet[side],
      h = this.hub
    const dir = side ? -1 : 1
    let x0 = 1e3,
      y0 = 1e3,
      z0 = 1e3,
      x1 = -1e3,
      y1 = -1e3,
      z1 = -1e3
    for (let k = 0; k < pad.length; k++) {
      let i = pad[k],
        x = c[i],
        y = c[i + 1],
        z = c[i + 2]
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
      z0 = Math.min(z0, z)
      z1 = Math.max(z1, z)
    }
    // A parabolic support around each approximate normal rejects unrelated
    // points on the other side of the paw. Smooth centre, maximum indentation.
    for (let k = 0; k < this.face.length; k++) {
      const i = this.face[k],
        x = c[i],
        y = c[i + 1],
        z = c[i + 2]
      if (
        x < x0 - 0.195 ||
        y < y0 - 0.195 ||
        z < z0 - 0.195 ||
        x > x1 + 0.195 ||
        y > y1 + 0.195 ||
        z > z1 + 0.195
      )
        continue
      const dx = x - h.x,
        dy = y - h.y,
        dz = z - h.z
      const a = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz)
      let pressure = 0
      for (let l = 0; l < pad.length; l++) {
        const j = pad[l],
          u = c[j] - x,
          v = c[j + 1] - y,
          w = c[j + 2] - z,
          d2 = u * u + v * v + w * w
        if (d2 > 0.195 * 0.195) continue
        const n = (u * dx + v * dy + w * dz) * a
        pressure = Math.max(pressure, dist - n - 5.9 * (d2 - n * n))
      }
      if (pressure <= 0) continue
      const weight = pressure ** 3
      xn += dx * a * weight
      yn += dy * a * weight
      zn += dz * a * weight
      cx += x * weight
      cy += y * weight
      cz += z * weight
      total += weight
      need = Math.max(need, pressure)
    }
    if (need < 0.001 || !total) return false
    cx /= total
    cy /= total
    cz /= total
    const length = Math.hypot(xn, yn, zn)
    xn /= length
    yn /= length
    zn /= length
    const depth = Math.min(0.116, need * 0.99)
    this.pressure[side] += depth
    this.springs++
    for (let pass = 0; pass < 2; pass++) {
      const [info, ids] = this.deformations[pass],
        out = pass ? this.r.xPose : c
      for (let l = 0; l < ids.length; l++) {
        const k = ids[l],
          i = 3 * k,
          q = info[k],
          isHead = q.y > 0.54
        const coeff = isHead ? q.cheek : q.x * dir > 0 ? q.palm : 0
        if (!coeff) continue
        const x = out[i] - cx,
          y = out[i + 1] - cy,
          z = out[i + 2] - cz
        const rr = x * x + y * y + z * z
        if (rr > 0.49) continue
        const n = x * xn + y * yn + z * zn
        const d = rr - n * n
        const range = isHead ? 0.064 + 0.033 * soft : 0.16
        const gain = depth * coeff * Math.exp(-(d + (isHead ? 0.86 : 0.45) * n * n) / range)
        const split = (0.196 + 0.186 * soft) * (1 - 0.35 * this.r.art.module)
        const f = gain * (isHead ? -split : 1 - split)
        const bulge = gain * soft * (isHead ? 0.455 : 0.45)
        out[i] += xn * f + (x - xn * n) * bulge
        out[i + 1] += yn * f + (y - yn * n) * bulge
        out[i + 2] += zn * f + (z - zn * n) * bulge
      }
    }
    return true
  }
}
