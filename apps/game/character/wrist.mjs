// A bend at the loaded wrist is spread through the original quad
// rings. Filter displacement, never absolute coordinates. This is a
// cage-space correction after terrain IK and before signed subdivision.
import { smooth } from '#game/world/terrain/land.mjs'
export class WristField {
  constructor(r) {
    const ref = (this.ref = r.c0)
    const quad = [],
      other = []
    for (const [i, , row] of r.art.smooth) {
      const k = i / 3,
        y = ref[i + 1]
      const w = smooth(0.053, 0.174, y) * smooth(0.573, 0.302, y) * smooth(0.63, 0.04, r.controlInfo[k].tail)
      if (w < 0.0001) continue
      const list = row.length === 4 ? quad : other
      list.push({ i, row, w })
    }
    // Each Jacobi pass reads only the previous pass. Put the four-neighbour
    // rings first and pack the fixed boundary just after all moving points.
    const rows = quad.concat(other),
      map = new Map(),
      columns = []
    const own = i => {
      if (!map.has(i)) map.set(i, 3 * map.size)
      return map.get(i)
    }
    this.quads = quad.length
    this.ids = Uint16Array.from(rows, ({ i }) => i)
    this.ids.forEach(own)
    this.ends = Uint16Array.from(rows, ({ row }) => {
      for (const i of row) columns.push(own(i))
      return columns.length
    })
    this.columns = Uint16Array.from(columns)
    this.near = Uint16Array.from(map.keys())
    this.a = new Float64Array(3 * map.size)
    this.b = new Float64Array(this.a.length)
    this.strength = Float32Array.from(rows, ({ w }) => 0.855 * w)
    this.w = new Float32Array(rows.length)
    this.wY = this.w.slice()
    this.fold = Float64Array.from(
      this.ids,
      i => smooth(0.091, 0.202, ref[i + 1]) * smooth(0.406, 0.186, Math.abs(ref[i + 2] + 0.285))
    )
    this.hock = Float64Array.from(this.ids, i => smooth(0.17, 0.34, -ref[i + 2]))
  }
  apply(ctrl, amount, jumping, mix) {
    // With XPBD off, even a landing has to spread the short compressive
    // fold behind the elbow. Increase diffusion only around the hock,
    // where a bent leg can otherwise fold back through its own surface.
    const sleeve = Math.max(amount, jumping ? 0.71 * (1 - mix) : 0)
    if (sleeve < 0.0001) return
    const passive = (1 - mix) * Math.min(1, 1.41 * sleeve)
    const passes = 7 + Math.round(9 * passive)
    const gain = (7 / passes) * sleeve
    const { ids, ends, columns, near, strength, w, wY, ref, fold, hock, quads } = this
    let a = this.a,
      b = this.b
    for (let j = 0, k = 0; j < near.length; j++, k += 3) {
      const i = near[j]
      a[k] = ctrl[i] - ref[i]
      a[k + 1] = ctrl[i + 1] - ref[i + 1]
      a[k + 2] = ctrl[i + 2] - ref[i + 2]
      if (j >= ids.length) {
        b[k] = a[k]
        b[k + 1] = a[k + 1]
        b[k + 2] = a[k + 2]
      }
    }
    for (let j = 0; j < ids.length; j++) {
      const y = ctrl[ids[j] + 1]
      const compliant = smooth(0.028, 0.109, y)
      const crease = passive ? passive * fold[j] * smooth(0.34, 0.12, y) * hock[j] : 0
      wY[j] = strength[j] * Math.max(crease * 0.9, gain * compliant)
      w[j] = strength[j] * Math.max(crease, gain * Math.max(0.92 * fold[j], compliant))
    }
    for (let k = 0; k < passes; k++) {
      // Preserve the initial +0 and the order of the stencil, including signed zeros.
      let t = 0,
        i = 0
      for (let j = 0; j < quads; j++, t += 4, i += 3) {
        const p = columns[t],
          q = columns[t + 1],
          r = columns[t + 2],
          s = columns[t + 3]
        const x = 0 + a[p] + a[q] + a[r] + a[s]
        const y = 0 + a[p + 1] + a[q + 1] + a[r + 1] + a[s + 1]
        const z = 0 + a[p + 2] + a[q + 2] + a[r + 2] + a[s + 2]
        b[i] = a[i] + w[j] * (x * 0.25 - a[i])
        b[i + 1] = a[i + 1] + wY[j] * (y * 0.25 - a[i + 1])
        b[i + 2] = a[i + 2] + w[j] * (z * 0.25 - a[i + 2])
      }
      for (let j = quads; j < ids.length; j++, i += 3) {
        const first = t,
          end = ends[j]
        let x = 0,
          y = 0,
          z = 0
        for (; t < end; t++) {
          const u = columns[t]
          x += a[u]
          y += a[u + 1]
          z += a[u + 2]
        }
        const inv = 1 / (end - first)
        b[i] = a[i] + w[j] * (x * inv - a[i])
        b[i + 1] = a[i + 1] + wY[j] * (y * inv - a[i + 1])
        b[i + 2] = a[i + 2] + w[j] * (z * inv - a[i + 2])
      }
      const prev = a
      a = b
      b = prev
    }
    for (let j = 0, k = 0; j < ids.length; j++, k += 3) {
      const i = ids[j]
      ctrl[i] = a[k] + ref[i]
      ctrl[i + 1] = a[k + 1] + ref[i + 1]
      ctrl[i + 2] = a[k + 2] + ref[i + 2]
    }
  }
}
