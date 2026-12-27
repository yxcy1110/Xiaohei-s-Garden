// A bend at the loaded wrist is spread through the original quad
// rings. Filter displacement, never absolute coordinates. This is a
// cage-space correction after terrain IK and before signed subdivision.
import { smooth } from '#game/world/terrain/land.mjs'
export class WristField {
  constructor(r) {
    const ref = (this.ref = r.c0)
    this.a = ref.slice()
    this.b = ref.slice()
    const ids = [],
      items = [],
      columns = [],
      weight = []
    for (const [i, , row] of r.art.smooth) {
      const k = i / 3,
        y = ref[i + 1]
      const w = smooth(0.053, 0.174, y) * smooth(0.573, 0.302, y) * smooth(0.63, 0.04, r.controlInfo[k].tail)
      if (w < 0.0001) continue
      ids.push(i)
      items.push(columns.length)
      columns.push(...row)
      weight.push(0.855 * w)
    }
    items.push(columns.length)
    this.ids = Uint16Array.from(ids)
    this.items = Uint16Array.from(items)
    this.columns = Uint16Array.from(columns)
    // Only these points are ever read, a fraction of the cage.
    this.near = Uint16Array.from([...new Set([...ids, ...columns])].sort((a, b) => a - b))
    this.strength = Float32Array.from(weight)
    this.w = new Float32Array(ids.length)
    this.wY = this.w.slice()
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
    const { ids, items, columns, near, strength, w, wY, ref } = this
    let a = this.a,
      b = this.b
    for (let j = 0; j < near.length; j++)
      for (let i = near[j], end = i + 3; i < end; i++) a[i] = b[i] = ctrl[i] - ref[i]
    for (let j = 0; j < ids.length; j++) {
      const i = ids[j]
      // Compressed skin between the wrists and hocks can touch the ground
      // at full gather. Keep that band supple even when it is as low as
      // the pads. Identify the band on the untouched bind cage.
      const fold = smooth(0.091, 0.202, ref[i + 1]) * smooth(0.406, 0.186, Math.abs(ref[i + 2] + 0.285))
      const compliant = smooth(0.028, 0.109, ctrl[i + 1])
      const crease = passive * fold * smooth(0.34, 0.12, ctrl[i + 1]) * smooth(0.17, 0.34, -ref[i + 2])
      wY[j] = strength[j] * Math.max(crease * 0.9, gain * compliant)
      w[j] = strength[j] * Math.max(crease, gain * Math.max(0.92 * fold, compliant))
    }
    for (let k = 0; k < passes; k++) {
      for (let j = 0, t = 0; j < ids.length; j++) {
        const i = ids[j],
          first = t,
          end = items[j + 1]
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
    for (let j = 0; j < ids.length; j++) {
      const i = ids[j]
      ctrl[i] = a[i] + ref[i]
      ctrl[i + 1] = a[i + 1] + ref[i + 1]
      ctrl[i + 2] = a[i + 2] + ref[i + 2]
    }
  }
}
