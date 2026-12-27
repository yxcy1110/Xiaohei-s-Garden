// Final pass after local volume protection. Look at all current material
// heights, including ear, chin, belly and tail. No vertex is clipped for display.
import { six } from '#character/mesh/binding.mjs'
export function finishFloor(s) {
  const { ids, weights, offsets: off, cols, coeff } = s
  const lift = new Float64Array(s.n),
    y = new Float64Array(s.nc),
    rows = new Array(s.nv),
    saved = new Float32Array(s.n)
  const minDepth = 0.000045
  const t = s.data.tetra,
    vol = s.vol
  const tests = new Uint16Array(s.nv)
  // The fixed binding can have negative weights. Bound any row's vertical
  // displacement by its absolute weight sum times the largest node lift.
  let norm = 0
  for (let i = 0; i < s.nc; i++) {
    let sum = 0
    for (let k = i * 24; k < i * 24 + 24; k++) sum += Math.abs(weights[k])
    norm = Math.max(norm, sum)
  }
  function height(c, i) {
    if (s.detached?.mask[i]) return 1
    let v = c[3 * i + 1]
    for (let k = i * 24; k < i * 24 + 24; k++) v += weights[k] * lift[ids[k]]
    return v
  }
  function row(r) {
    const q = new Map()
    for (let j = off[r]; j < off[r + 1]; j++) {
      const a = 24 * cols[j]
      for (let k = a; k < a + 24; k++) q.set(ids[k], (q.get(ids[k]) || 0) + weights[k] * coeff[j])
    }
    const keys = Uint16Array.from(q.keys()),
      w = Float64Array.from(q.values())
    let sum = 1e-12
    for (let k = 0; k < w.length; k++) sum += s.body.inv[keys[k]] * w[k] * w[k]
    return (rows[r] = { keys, w, sum })
  }
  function safe(x) {
    for (let i = 0, j = 0; i < t.length; i += 4, j++) {
      if (six(x, 3 * t[i], 3 * t[i + 1], 3 * t[i + 2], 3 * t[i + 3]) < 0.239 * vol[j] && !s.detached?.tet[j])
        return false
    }
    return true
  }
  return (x, g, m) => {
    if (s.body.h > 0.36 && !s.active) return
    const c = s.rig.cPose
    // All 24-term stencils see the same nodes until the first projection.
    let reach = 0
    for (let i = 0, j = 1; i < s.n; i++, j += 3) {
      lift[i] = x[j] - g[j]
      reach = Math.max(reach, Math.abs(lift[i]))
    }
    // Double the bound to stay clear of round-off. If a low control
    // penetrates, fill the remaining heights before evaluating the display
    // rows. Each control is evaluated at most once, even on a deep grab.
    const clear = 2 * norm * reach
    let min = 10
    for (let i = 0; i < s.nc; i++) {
      if (c[3 * i + 1] >= clear) continue
      const v = height(c, i)
      y[i] = v
      min = Math.min(min, v)
    }
    if (min >= -minDepth) return
    for (let i = 0; i < s.nc; i++) if (c[3 * i + 1] >= clear) y[i] = height(c, i)
    let n = 0,
      lowest = 0
    for (let r = 0; r < s.nv; r++) {
      let v = 0
      for (let j = off[r]; j < off[r + 1]; j++) v += y[cols[j]] * coeff[j]
      lowest = Math.min(lowest, v)
      if (v < 0.001) tests[n++] = r
    }
    if (lowest >= -minDepth) return
    for (let j = 0; j < s.n; j++) saved[j] = x[j * 3 + 1]
    for (let pass = 0; pass < 3; pass++) {
      let changed = false
      for (let h = 0; h < n; h++) {
        const r = tests[pass === 1 ? n - 1 - h : h]
        const { keys, w, sum } = rows[r] || row(r)
        let v = 0
        for (let j = off[r]; j < off[r + 1]; j++) v += c[3 * cols[j] + 1] * coeff[j]
        for (let j = 0; j < keys.length; j++) {
          const k = keys[j] * 3 + 1
          v += w[j] * (x[k] - g[k])
        }
        if (v >= -2e-6) continue
        let denom = sum
        if (s.detached) {
          denom = 1e-12
          for (let j = 0; j < keys.length; j++) denom += m[keys[j]] * w[j] * w[j]
        }
        const lambda = (-v + 0.000002) / denom
        for (let j = 0; j < keys.length; j++) {
          const a = keys[j],
            k = a * 3 + 1
          x[k] = Math.max(0, x[k] + lambda * m[a] * w[j])
        }
        changed = true
      }
      if (!changed) break
    }
    for (let it = 0; it < 6 && !safe(x); it++) {
      for (let i = 0; i < s.n; i++) x[3 * i + 1] = 0.5 * (x[3 * i + 1] + saved[i])
    }
  }
}
