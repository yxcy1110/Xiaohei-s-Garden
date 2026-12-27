// M1 local interaction. Prevent an externally deflected tail passing through
// a hock or the floor. Corrections go to the 905 physical nodes, not to the
// rendered vertices. The full dynamic body-contact problem is separate.
import { reserveMarks } from './marks.mjs'

export function makeTailContact(rig, sim) {
  const { K } = rig,
    tail = K.regions.tail
  const hocks = [...K.regions['hind.L'], ...K.regions['hind.R'], ...K.regions.body].filter(i => {
    const [, y, z] = K.controls[i]
    return z < -0.55 && y < 0.54
  })
  const ids = sim.ids,
    B = sim.weights,
    actual = new Float64Array(K.controls.length * 3)
  // Signed differential stencil for a material point or a pair of points.
  const touched = new Uint16Array(48),
    coeff = new Float64Array(sim.n),
    marks = new Uint32Array(sim.n)
  let count = 0,
    stamp = 0
  function begin() {
    stamp = reserveMarks(marks, stamp) + 1
    count = 0
  }
  function add(i, sign) {
    for (let k = i * 24, end = k + 24; k < end; k++) {
      const t = ids[k]
      if (marks[t] !== stamp) {
        marks[t] = stamp
        touched[count++] = t
        coeff[t] = 0
      }
      coeff[t] += sign * B[k]
    }
  }
  function position(i, x, g, base) {
    const a = 3 * i
    let px = base[a],
      py = base[a + 1],
      pz = base[a + 2]
    for (let k = i * 24, end = k + 24; k < end; k++) {
      const t = 3 * ids[k],
        w = B[k]
      px += w * (x[t] - g[t])
      py += w * (x[t + 1] - g[t + 1])
      pz += w * (x[t + 2] - g[t + 2])
    }
    actual[a] = px
    actual[a + 1] = py
    actual[a + 2] = pz
  }
  function project(x, m, gap, nx, ny, nz) {
    let denom = 0
    for (let k = 0; k < count; k++) {
      const i = touched[k]
      denom += m[i] * coeff[i] * coeff[i]
    }
    const scale = Math.min(0.045, (0.86 * gap) / (0.00025 + denom * (nx * nx + ny * ny + nz * nz)))
    for (let k = 0; k < count; k++) {
      const i = touched[k],
        a = i * 3,
        f = scale * m[i] * coeff[i]
      x[a] += nx * f
      x[a + 1] += ny * f
      x[a + 2] += nz * f
    }
  }
  function ground(x, m, i) {
    const gap = 0.007 - actual[i * 3 + 1]
    if (gap <= 0) return
    begin()
    add(i, 1)
    project(x, m, gap, 0, 1, 0)
  }
  function solve(x, g, m) {
    const c = rig.cPose,
      p = actual,
      e = rig.matrices[1].elements
    // The axis follows the pelvis, including the root's world-space yaw.
    const u = e[8],
      v = e[9],
      w = e[10]
    let rear = Infinity
    for (let k = 0; k < hocks.length; k++) {
      const i = hocks[k],
        j = 3 * i
      position(i, x, g, c)
      rear = Math.min(rear, u * p[j] + v * p[j + 1] + w * p[j + 2])
    }
    for (let k = 0; k < tail.length; k++) {
      const i = tail[k],
        a = i * 3
      position(i, x, g, c)
      const ax = p[a],
        ay = p[a + 1],
        az = p[a + 2]
      if (ay < 0.007) ground(x, m, i)
      if (u * ax + v * ay + w * az < rear - 0.022) continue
      let id = -1,
        max = 0.00001,
        goal = 0
      for (let j = 0; j < hocks.length; j++) {
        const b = hocks[j] * 3,
          dx = p[b] - ax,
          dy = p[b + 1] - ay,
          dz = p[b + 2] - az
        const h = u * dx + v * dy + w * dz
        if (h > 0.022) continue
        // Concave envelope of the rear leg in the tail direction. The reference
        // limits the gap at the common root so touching poses stay equilibria.
        const sep = h + 4 * (dx * dx + dy * dy + dz * dz - h * h)
        if (sep >= 0.022 - max) continue
        const x0 = c[b] - c[a],
          y0 = c[b + 1] - c[a + 1],
          z0 = c[b + 2] - c[a + 2]
        const h0 = u * x0 + v * y0 + w * z0
        const base = h0 + 4 * (x0 * x0 + y0 * y0 + z0 * z0 - h0 * h0)
        const limit = Math.min(0.022, base - Math.max(0.001, base * 0.22))
        if (limit - sep > max) {
          max = limit - sep
          id = hocks[j]
          goal = limit
        }
      }
      if (id === -1) continue
      // Re-evaluate the active pair after earlier Gauss-Seidel updates.
      position(id, x, g, c)
      position(i, x, g, c)
      const b = id * 3,
        dx = p[b] - p[a],
        dy = p[b + 1] - p[a + 1],
        dz = p[b + 2] - p[a + 2]
      const h = u * dx + v * dy + w * dz
      const gap = goal - h - 4 * (dx * dx + dy * dy + dz * dz - h * h)
      if (gap <= 0) continue
      begin()
      add(i, -1)
      add(id, 1)
      project(x, m, gap, u + 8 * (dx - u * h), v + 8 * (dy - v * h), w + 8 * (dz - w * h))
    }
  }
  return solve
}
