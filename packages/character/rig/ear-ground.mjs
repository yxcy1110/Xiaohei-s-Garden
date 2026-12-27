// Rest the outside pinna against a plane while rolling. Measure clearance
// from the skull shell rather than a bone origin. Preserve a soft space
// between the two ear walls by converting part of the compression into
// horizontal spread. The cranium, neck and paws are not moved.
import { Vector3 as V } from '#three/three.module.js'
const ease = (v, a, b) => {
  let t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
export class EarRest {
  constructor(art) {
    this.art = art
    const r = art.r,
      reg = r.K.regions
    this.head = reg.head.filter(i => r.controlInfo[i].y > 0.96)
    this.ears = [reg['ear.L'], reg['ear.R']]
    this.points = [r.controlInfo, r.nodeInfo].map(info => {
      const list = [[], []]
      for (let i = 0; i < info.length; i++) {
        const q = info[i],
          a = q.pinna * ease(q.pinR, 0.95, 1.138)
        if (a > 0) list[q.x < 0 ? 1 : 0].push([i * 3, a])
      }
      return list
    })
    this.hub = new V()
    this.pressure = [0, 0]
  }
  solve(p) {
    const w = (p['touch.ear'] || 0) * 0.01,
      a = this.art,
      r = a.r
    this.pressure.fill(0)
    if (!w) return
    const c = r.cPose,
      h = this.hub.copy(a.hubT)
    h.x *= a.comp
    h.y = h.y * a.scale + 0.57
    h.z = h.z * a.comp - 0.316
    let chin = Infinity
    for (let j of this.head) chin = Math.min(chin, c[3 * j + 1])
    for (let n = 0; n < 2; n++) {
      let y0 = Infinity
      for (let j of this.ears[n]) y0 = Math.min(y0, c[3 * j + 1])
      const amount = Math.max(0, chin - y0 - 0.024)
      const d = (this.pressure[n] = w * Math.min(0.357, amount) * ease(amount, 0, 0.042))
      if (!d) continue
      for (let s = 0; s < 2; s++) {
        const data = s ? r.xPose : c
        for (const [k, mask] of this.points[s][n]) {
          const y = data[k + 1]
          const t = Math.max(0, y - y0)
          const f = mask * d * Math.exp(-t / (0.108 + 1.12 * d))
          if (f < 0.00001) continue
          const x = data[k] - h.x,
            z = data[k + 2] - h.z
          const rr = x * x + z * z
          const gain = 0.59 * (Math.sqrt(1 + Math.max(0, f * (2 * (h.y - y) - f)) / (rr + 0.035)) - 1)
          data[k] += gain * x
          data[k + 1] += f
          data[k + 2] += gain * z
        }
      }
    }
  }
}
