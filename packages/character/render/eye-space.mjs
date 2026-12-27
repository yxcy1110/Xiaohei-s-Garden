// Independent face frame. Fit a proper rotation and ONE scale to the broad
// cranium. No eye, ear, jaw or neck joint is used as a deformable UV axis.
// The frame is shared between all views and also works upside-down.
import { Matrix3, Matrix4, Vector3 } from '#three/three.module.js'

export class EyeSpace {
  constructor(rest) {
    const ids = []
    for (let i = 0; i < rest.length; i += 9) {
      const x = rest[i],
        y = rest[i + 1],
        z = rest[i + 2]
      if (y < 1.08 || y > 2.19 || z < -0.56 || (z < 0.17 && y > 1.89) || Math.abs(x) > 0.9) continue
      const rr = x * x + ((y - 1.58) / 0.853) ** 2 + (z / 0.904) ** 2
      if (rr > 0.73 && rr < 1.21) ids.push(i)
    }
    this.ids = Uint16Array.from(ids)
    this.ctr = new Vector3()
    this.center(rest, this.ctr)
    this.src = new Float64Array(ids.length * 3)
    this.norm = 0
    const c = this.ctr
    for (let i = 0; i < ids.length; i++) {
      const k = ids[i],
        x = rest[k] - c.x,
        y = rest[k + 1] - c.y,
        z = rest[k + 2] - c.z
      this.src[3 * i] = x
      this.src[3 * i + 1] = y
      this.src[3 * i + 2] = z
      this.norm += x * x + y * y + z * z
    }
    this.matrix = new Matrix4()
    this.A = new Matrix3()
    this.R = new Matrix3()
    this.inverse = new Matrix3()
    this.moved = new Vector3()
  }
  center(pos, c) {
    let x = 0,
      y = 0,
      z = 0
    for (let k of this.ids) {
      x += pos[k]
      y += pos[k + 1]
      z += pos[k + 2]
    }
    return c.set(x, y, z).multiplyScalar(1 / this.ids.length)
  }
  fit(pos) {
    const { ids, src, A, R, inverse, ctr } = this,
      c = this.center(pos, this.moved)
    let xx = 0,
      xy = 0,
      xz = 0,
      yx = 0,
      yy = 0,
      yz = 0,
      zx = 0,
      zy = 0,
      zz = 0
    for (let j = 0; j < ids.length; j++) {
      const i = ids[j],
        a = src[3 * j],
        b = src[3 * j + 1],
        d = src[3 * j + 2]
      const x = pos[i] - c.x,
        y = pos[i + 1] - c.y,
        z = pos[i + 2] - c.z
      xx += x * a
      xy += x * b
      xz += x * d
      yx += y * a
      yy += y * b
      yz += y * d
      zx += z * a
      zy += z * b
      zz += z * d
    }
    A.set(xx, xy, xz, yx, yy, yz, zx, zy, zz)
    R.copy(A).multiplyScalar(3 / this.norm)
    if (R.determinant() < 1e-8) return this.matrix
    // Polar iteration. Orthogonality protects round pupils through compression.
    const r = R.elements,
      a = A.elements,
      b = inverse.elements
    for (let pass = 0; pass < 6; pass++) {
      inverse.copy(R).invert().transpose()
      for (let j = 0; j < 9; j++) r[j] = (r[j] + b[j]) * 0.5
    }
    let trace = 0
    for (let j = 0; j < 9; j++) trace += a[j] * r[j]
    const s = (this.scale = trace / this.norm)
    R.transpose().multiplyScalar(1 / s)
    this.matrix.setFromMatrix3(R)
    const mapped = c.applyMatrix3(R).negate().add(ctr)
    this.matrix.setPosition(mapped)
    return this.matrix
  }
}
