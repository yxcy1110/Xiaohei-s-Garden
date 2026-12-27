// Control changes in the residual displacement across thin attachment
// zones. Pure motion of the animated target, including the 360° roll, has
// zero energy. Project on tetrahedral edges, never on the display surface.
export class Coherence {
  constructor(sim) {
    this.sim = sim
    const { edges: e } = sim.data,
      x = sim.x0,
      m = sim.mass
    const ids = [],
      edge = [],
      area = []
    for (let k = 0; k < e.length; k += 2) {
      const i = e[k],
        j = e[k + 1],
        a = 3 * i,
        b = 3 * j
      const h = 0.5 * (x[a + 1] + x[b + 1]),
        z = 0.5 * (x[a + 2] + x[b + 2])
      const tail = sim.kind[i] === 4 || sim.kind[j] === 4
      const back = h > 0.7 && h < 1.31 && z < -0.31
      const jaw = h > 0.63 && h < 1.27 && z > 0.075
      const ear = h > 1.398 && z < 0.322 && (Math.abs(x[a]) > 0.242 || Math.abs(x[b]) > 0.242)
      // When a foreleg reaches up under the cheek the shoulder folds onto
      // itself before a tetrahedron can turn inside out. Spread that load
      // along the seam. Do not stiffen the rib cage or the palm itself.
      const shoulder = h > 0.41 && h < 1.06 && z > -0.205 && !tail
      if (!ear && !back && !tail && !jaw && !shoulder) continue
      const length = Math.hypot(x[a] - x[b], x[a + 1] - x[b + 1], x[a + 2] - x[b + 2])
      ids.push(a, b)
      area.push(ear ? 2 : back ? 1 : shoulder ? 3 : 0)
      edge.push(
        m[i] / (m[i] + m[j]),
        (ear ? 0.096 : back ? 0.054 : tail ? 0.355 : 0.136) * length,
        ear ? 0.57 : back ? 0.845 : tail ? 0.27 : 0.28
      )
    }
    this.area = Uint8Array.from(area)
    this.ids = new Uint16Array(ids)
    this.edge = Float32Array.from(edge)
  }
  solve(x, g) {
    const { sim, edge, ids, area } = this
    const pinna = sim.authored.p['head.pinna'] * 0.01
    if (!sim.authored.active18 || (!sim.body.override && !pinna && !sim.active)) return
    const extension = Math.min(1, Math.max(0, (sim.authored.p['stride.front'] - 50) / 46))
    const reach = extension * extension * (3 - 2 * extension)
    const picked = sim.active && sim.surfaceHold
    const carry = sim.body.override || picked
    for (let j = 0, k = 0, i = 0; j < ids.length; j += 2, k += 3, i++) {
      const a = ids[j],
        b = ids[j + 1]
      const ear = area[i] === 2
      const shoulder = area[i] === 3
      if (ear ? !pinna : !carry) continue
      const neck = area[i] === 1
      const l =
        edge[k + 1] *
        (neck ? 1 - 0.52 * sim.authored.p['head.module'] * 0.01 : shoulder ? 1 - 0.79 * reach : 1)
      if (sim.detached && (sim.detached.nodes[a / 3] || sim.detached.nodes[b / 3])) continue
      const dx = x[b] - g[b] - x[a] + g[a],
        dy = x[b + 1] - g[b + 1] - x[a + 1] + g[a + 1],
        dz = x[b + 2] - g[b + 2] - x[a + 2] + g[a + 2]
      const l2 = dx * dx + dy * dy + dz * dz
      if (l2 <= l * l) continue
      const w = (1 - l / Math.sqrt(l2)) * (edge[k + 2] + (shoulder ? 0.59 * reach : 0)) * (ear ? pinna : 1),
        p = w * edge[k],
        q = w - p
      x[a] += p * dx
      x[a + 1] += p * dy
      x[a + 2] += p * dz
      x[b] -= q * dx
      x[b + 1] -= q * dy
      x[b + 2] -= q * dz
    }
  }
}
