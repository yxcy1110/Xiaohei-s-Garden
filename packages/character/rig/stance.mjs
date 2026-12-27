import { Vector3 } from '#three/three.module.js'
export const paws = ['FL', 'FR', 'HL', 'HR']
export const pawRegions = ['fore.L', 'fore.R', 'hind.L', 'hind.R']
// Smooth centre of the lowest material band. A hard argmin can jump across
// the paw when the pad rolls onto the toe.
export function footprint(points, ids, to = new Vector3()) {
  let y = 1e6
  for (const i of ids) y = Math.min(y, points[3 * i + 1])
  let x = 0,
    z = 0,
    w = 0
  for (const i of ids) {
    const j = 3 * i,
      h = (points[j + 1] - y) * 45
    if (h > 10) continue
    const a = Math.exp(-h)
    x += a * points[j]
    z += a * points[j + 2]
    w += a
  }
  return to.set(x / w, y, z / w)
}
// The pose and the final sole fit use the same material band. Preserve
// the signed weights and the original order, including around a seam.
function selectRows(r, ids) {
  const mask = new Uint8Array(r.controlInfo.length)
  for (const i of ids) mask[i] = 1
  const { renderOffsets: o, renderColumns: c, renderWeights: w } = r.K
  const rows = []
  for (let i = 0; i < o.length - 1; i++) {
    let s = 0
    for (let j = o[i]; j < o[i + 1]; j++) if (mask[c[j]]) s += w[j]
    if (s > 0.7) rows.push(i)
  }
  return Uint16Array.from(rows)
}

// Evaluate a support probe without modifying the render buffer or re-skinning it.
class ContactSurface {
  constructor(r, rows, leg) {
    const off = [0],
      col = [],
      ws = [],
      gain = []
    const { renderOffsets: o, renderColumns: c, renderWeights: w } = r.K
    for (const i of rows) {
      let g = 0
      for (let j = o[i]; j < o[i + 1]; j++) {
        const q = r.controlInfo[c[j]]
        col.push(c[j] * 3)
        ws.push(w[j])
        g += w[j] * (q.leg === leg ? q.plant : 0)
      }
      off.push(col.length)
      gain.push(g)
    }
    this.cols = Uint16Array.from(col)
    this.offsets = Uint32Array.from(off)
    this.ws = Float64Array.from(ws)
    this.gain = Float64Array.from(gain)
    this.scratch = new Float64Array(3 * gain.length)
  }
  adjust(data, d, x, z, blend) {
    const { cols, offsets, ws, gain, scratch: v } = this
    let lo = 1e4
    for (let i = 0; i < gain.length; i++) {
      let a = 0,
        b = 0,
        c = 0
      for (let j = offsets[i]; j < offsets[i + 1]; j++) {
        const k = cols[j],
          w = ws[j]
        a += w * data[k]
        b += w * data[k + 1]
        c += w * data[k + 2]
      }
      v[3 * i] = a
      v[3 * i + 1] = b += gain[i] * d.y
      v[3 * i + 2] = c
      if (b < lo) lo = b
    }
    let m = 0,
      f = 0,
      px = 0,
      pz = 0
    for (let i = 0; i < gain.length; i++) {
      const b = (v[3 * i + 1] - lo) * 45
      if (b > 10) continue
      const w = Math.exp(-b)
      m += w
      px += v[3 * i] * w
      pz += v[3 * i + 2] * w
      f += w * gain[i]
    }
    if (f < 0.38 * m || !m) return
    d.x += blend * ((m * x - px) / f - d.x)
    d.z += blend * ((m * z - pz) / f - d.z)
    const len = Math.hypot(d.x, d.z)
    if (len > 0.192) {
      d.x *= 0.192 / len
      d.z *= 0.192 / len
    }
  }
}
export class Plant {
  constructor(rig) {
    this.r = rig
    this.ids = pawRegions.map(k => rig.K.regions[k])
    this.move = paws.map(() => new Vector3())
    this.current = new Vector3()
    this.surfaces = []
    this.rows = []
  }
  rowsFor(ids) {
    const leg = this.ids.indexOf(ids)
    if (leg < 0) return selectRows(this.r, ids)
    return (this.rows[leg] ??= selectRows(this.r, ids))
  }
  // True if any paw stands, and the volume was projected again after the shift.
  apply(p, travel) {
    const r = this.r
    let active = false
    for (let i = 0; i < 4; i++) {
      const k = paws[i],
        w = p[k + '.stance'] * 0.01
      const d = this.move[i].set(0, 0, 0)
      if (!w) continue
      active = true
      const c = footprint(r.cPose, this.ids[i], this.current)
      d.set(p[k + '.groundX'] - travel.drift - c.x, 0, p[k + '.groundZ'] - travel.distance - c.z)
      if (d.length() > 0.192 || c.y > 0.12) r.limited = true
      d.clampLength(0, 0.192)
      d.y = -Math.min(0.12, Math.max(0, c.y))
      if (p['stride.grip']) {
        const pad = (this.surfaces[i] ??= new ContactSurface(r, this.rowsFor(this.ids[i]), i))
        pad.adjust(
          r.cPose,
          d,
          p[k + '.groundX'] - travel.drift,
          p[k + '.groundZ'] - travel.distance,
          0.01 * p['stride.grip']
        )
      }
      d.multiplyScalar(w)
    }
    if (!active) return false
    this.shift(r.cPose, r.controlInfo)
    this.shift(r.xPose, r.nodeInfo)
    r.projections += r.project(0.372, 15, true)
    return true
  }
  shift(points, info) {
    for (let i = 0, j = 0; i < info.length; i++, j += 3) {
      const q = info[i],
        w = q.plant
      if (!w) continue
      const d = this.move[q.leg]
      points[j] += w * d.x
      points[j + 1] = Math.max(0, points[j + 1] + w * d.y)
      points[j + 2] += w * d.z
    }
  }
}
