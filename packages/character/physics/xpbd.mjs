import { BIND_FORMAT } from '#core/formats.mjs'
import { DT } from '#core/time.mjs'
// Shared XPBD loop. With no pose hooks the 14 baseline stays numerically unchanged.
// Contacts act through the signed render → control → node stencil.
// Keep the solver at 120 Hz regardless of the display refresh rate.
function makeGround(K, rest, heightLimit = 0.08) {
  const rows = []
  const { renderOffsets: off, renderColumns: col, renderWeights: w } = K
  for (let r = 0; r < off.length - 1; r++) {
    const h = rest[3 * r + 1]
    if (h > heightLimit) continue
    const terms = new Map()
    for (let j = off[r]; j < off[r + 1]; j++) {
      const c = col[j]
      for (let k = 0; k < K.bindIds[c].length; k++) {
        const i = K.bindIds[c][k]
        terms.set(i, (terms.get(i) || 0) + w[j] * K.bindW[c][k])
      }
    }
    rows.push({ h, ids: Uint16Array.from(terms.keys()), a: Float64Array.from(terms.values()) })
  }
  rows.sort((u, v) => u.h - v.h)
  return function solve(x, x0, invMass) {
    for (const { h, ids, a } of rows) {
      let gap = h,
        denom = 0
      for (let k = 0; k < ids.length; k++) {
        const i = ids[k],
          y = 3 * i + 1
        gap += a[k] * (x[y] - x0[y])
        denom += invMass[i] * a[k] * a[k]
      }
      if (gap >= 0 || denom < 1e-12) continue
      for (let k = 0; k < ids.length; k++) {
        const i = ids[k]
        x[3 * i + 1] += invMass[i] * a[k] * (-gap / denom)
      }
    }
  }
}

const sat = v => Math.min(1, Math.max(0, v))
function fade(t) {
  t = sat(t)
  return t * t * (3 - 2 * t)
}
const sq = x => x * x
function six(x, a, b, c, d) {
  const ux = x[b] - x[a],
    uy = x[b + 1] - x[a + 1],
    uz = x[b + 2] - x[a + 2],
    vx = x[c] - x[a],
    vy = x[c + 1] - x[a + 1],
    vz = x[c + 2] - x[a + 2],
    wx = x[d] - x[a],
    wy = x[d + 1] - x[a + 1],
    wz = x[d + 2] - x[a + 2]
  return ux * (vy * wz - vz * wy) + uy * (vz * wx - vx * wz) + uz * (vx * wy - vy * wx)
}

// Root, pelvis, chest, head, ears, tail, then the paired limb bones.
const bodyPart = [0, 0, 0, 1, 2, 3, 4, 4, 4, 5, 5, 7, 7, 6, 6, 8, 8]
export class SoftCat {
  constructor(K, rest) {
    if (K.schema !== BIND_FORMAT || rest.length !== 3 * (K.renderOffsets.length - 1))
      throw new Error('中性模型和形变绑定不匹配')
    const kind = (this.kind = Uint8Array.from(K.nodeJoints, (joints, i) => {
      const w = K.nodeWeights[i]
      return bodyPart[joints[w.indexOf(Math.max(...w))]]
    }))
    const edges = Uint16Array.from(K.edges.flat()),
      tetra = Uint16Array.from(K.tets.flat())
    const boundary = [...new Set(K.boundary.flat())].sort((a, b) => a - b)
    this.data = { kind, edges, tetra }
    this.n = kind.length
    this.nv = rest.length / 3
    this.nc = K.bindIds.length
    this.surfaceRest = new Float32Array(rest)
    this.ids = Uint16Array.from(K.bindIds.flat())
    this.weights = Float64Array.from(K.bindW.flat())
    this.bindOffsets = new Uint32Array(this.nc + 1)
    for (let i = 0; i < this.nc; i++) this.bindOffsets[i + 1] = this.bindOffsets[i] + K.bindIds[i].length
    this.offsets = Uint32Array.from(K.renderOffsets)
    this.cols = Uint16Array.from(K.renderColumns)
    this.coeff = Float64Array.from(K.renderWeights)
    const n = this.n
    this.def = new Float32Array(this.nc * 3)
    this.safetySteps = 0
    // Keep the solver's shape stable when the first grip is attached.
    this.source = undefined
    for (const k of ['p', 'goal', 'vel', 'prev', 'off', 'start']) this[k] = new Float32Array(n * 3)
    for (const k of ['mass', 'speed', 'grab', 'contact', 'sole']) this[k] = new Float32Array(n)
    for (const k of ['rest', 'alpha', 'lam']) this[k] = new Float32Array(edges.length / 2)
    for (const k of ['vol', 'compliance', 'accum']) this[k] = new Float32Array(tetra.length / 4)
    this.strain = 0
    this.soft = 0.54

    this.goal.set(K.nodes.flat())
    this.prepare(boundary)
    this.floor = makeGround(K, this.surfaceRest)
    this.home()
  }
  prepare(boundary) {
    const { edges: e, tetra: t, kind } = this.data
    const g = this.goal
    for (let i = 0; i < this.n; i++) {
      const k = kind[i],
        h = g[3 * i + 1]
      this.mass[i] = k === 1 ? 0.79 : k === 4 ? 1.5 : k === 2 || k === 3 ? 1.2 : 1
      const support = fade(1 - h / 0.21)
      this.contact[i] = support
      // Keep a compressible pad under the bearing surface; the toe can
      // flatten against the ground without crushing every layer to y=0.
      this.sole[i] = k >= 5 ? Math.min(0.125, h * 0.54) : k === 0 ? Math.min(0.07, h * 0.31) : 0
      this.speed[i] = (k === 1 ? 10.7 : k === 4 ? 9 : 12) + 33 * support
    }

    // Sparse chin-to-forepaw support, not full self-collision.
    this.pairs = []
    for (const i of boundary) {
      if (kind[i] !== 1 || g[3 * i + 1] > 1.06 || g[3 * i + 2] < -0.12) continue
      for (const j of boundary) {
        if (kind[j] !== 5 && kind[j] !== 6) continue
        const a = i * 3,
          b = j * 3,
          h = g[a + 1] - g[b + 1]
        const d = sq(g[a] - g[b]) + sq(g[a + 2] - g[b + 2])
        if (h > 0.095 && d < 0.63 * 0.63) this.pairs.push(a, b, Math.min(h * 0.64, 0.1 + h * 0.25))
      }
    }
    for (let k = 0, j = 0; k < e.length; k += 2, j++) {
      const i = e[k] * 3,
        b = e[k + 1] * 3
      this.rest[j] = Math.sqrt(sq(g[b] - g[i]) + sq(g[b + 1] - g[i + 1]) + sq(g[b + 2] - g[i + 2]))
      const ca = kind[e[k]],
        cb = kind[e[k + 1]]
      this.alpha[j] =
        ca === 1 && cb === 1
          ? this.rest[j] > 0.45
            ? 0.027
            : 0.067
          : ca === 4 || cb === 4
            ? 0.7
            : ca === 2 || ca === 3 || cb === 2 || cb === 3
              ? 0.31
              : 0.22
    }
    for (let i = 0, j = 0; i < t.length; i += 4, j++) {
      const v = (this.vol[j] = six(g, 3 * t[i], 3 * t[i + 1], 3 * t[i + 2], 3 * t[i + 3]))
      this.compliance[j] = Math.pow(Math.abs(v), 4 / 3) * 0.43
    }

    if (this.vol.some(v => !(v > 0))) throw new Error('四面体方向不一致')
  }
  home() {
    this.p.set(this.goal)
    this.prev.set(this.goal)
    this.vel.fill(0)
    this.grab.fill(0)
    this.off.fill(0)
    this.failed = false
    this.active = false
    this.delta = [0, 0, 0]
    this.strain = 0
    this.moving = false
  }
  hold(point, radius = 0) {
    const { kind } = this.data,
      k = kind[point]
    const g = this.goal,
      a = 3 * point
    this.active = true
    this.moving = true
    this.delta = [0, 0, 0]
    this.start.set(this.p)
    this.source = point
    radius = radius || (k === 1 ? 0.48 : k === 4 ? 0.27 : k === 2 || k === 3 ? 0.285 : k === 0 ? 0.39 : 0.29)
    for (let i = 0; i < this.n; i++) {
      const j = i * 3
      const d2 = (sq(g[j] - g[a]) + sq(g[j + 1] - g[a + 1]) + sq(g[j + 2] - g[a + 2])) / (radius * radius)
      const mask = kind[i] === k ? 1 : k === 1 ? 0.73 : k === 0 ? 0.55 : 0.22
      this.grab[i] = Math.exp(-d2 * 2.82) * mask
      if (this.grab[i] < 0.009) this.grab[i] = 0
    }
  }
  pull(dx, dy, dz) {
    const q = Math.max(1, Math.sqrt(dx * dx + dz * dz + dy * dy) / 1.05)
    this.delta[0] = dx / q
    this.delta[1] = dy / q
    this.delta[2] = dz / q
  }
  release() {
    this.active = false
    this.grab.fill(0)
    this.moving = true
  }
  step() {
    const dt = DT,
      n = this.n,
      x = this.p,
      g = this.goal,
      u = this.vel,
      old = this.prev,
      m = this.mass,
      { tetra: t } = this.data,
      soft = this.soft
    const isolated = this.detached
    const relax = 0.54 + 2.55 * soft * soft
    const dragDamping = Math.exp(-dt * (this.active ? 12.0 : 7.4 + 1.9 * soft))
    old.set(x)
    const amt = this.active ? Math.hypot(...this.delta) : 0
    const anchor = 0.18 + 0.095 * soft
    const flex = 0.25 + (1 - soft) * 0.8
    const grip = 1 - 0.83 * fade((amt - 0.28) / 0.61)
    for (let i = 0, j = 0; i < n; i++, j += 3) {
      if (isolated?.nodes[i]) continue
      const freq = this.speed[i] * (1.28 - 0.49 * soft)
      const acc = freq * freq * dt
      for (let k = j; k < j + 3; k++) {
        u[k] = (u[k] + (g[k] - x[k]) * acc) * dragDamping
        x[k] += dt * u[k]
      }
    }
    const lam = this.lam,
      accum = this.accum
    lam.fill(0)
    accum.fill(0)
    for (let iter = 0; iter < 4; iter++) {
      for (let i = 0, j = 0; i < n; i++, j += 3) {
        if (isolated?.nodes[i]) continue
        const w = this.grab[i] * anchor
        const foot = this.contact[i] * 0.059 * flex * grip * (1 - this.grab[i])
        if (foot > 0) for (let k = j; k < j + 3; k++) x[k] += (g[k] - x[k]) * foot
        if (w > 0) {
          const s = this.start
          x[j] += w * (s[j] + this.delta[0] - x[j])
          x[j + 1] += w * (s[j + 1] + this.delta[1] - x[j + 1])
          x[j + 2] += w * (s[j + 2] + this.delta[2] - x[j + 2])
        }
      }
      const dir = iter & 1 ? -1 : 1
      if (this.constraints) this.constraints.solve(dir, relax, isolated)
      else this.projectConstraints(dir, relax)
      const pairs = this.rig?.active18 ? [] : this.pairs
      for (let k = 0; k < pairs.length; k += 3) {
        const a = pairs[k],
          b = pairs[k + 1]
        const r = sq(x[b] - x[a]) + sq(x[b + 2] - x[a + 2])
        if (r > 0.44 * 0.44) continue
        const gap = pairs[k + 2] * fade((0.44 * 0.44 - r) / 0.153) - (x[a + 1] - x[b + 1])
        if (gap <= 0) continue
        const lower = Math.min(Math.max(0, x[b + 1]) * 0.41, gap * 0.24)
        x[a + 1] += gap * 0.88 - lower
        x[b + 1] -= lower
      }
      this.floor(x, g, m)
      for (let j = 1, i = 0; j < x.length; j += 3, i++) if (x[j] < this.sole[i]) x[j] = this.sole[i]
    }
    // Unilateral volume barrier, applied after floor contact. Near the floor
    // only allow a positive vertical correction. If a violent pull compresses
    // several neighbouring cells simultaneously, repeat on their new positions.
    let safe = false
    for (let pass = 0; pass < 8; pass++) {
      let weak = 0
      for (let k = 0, l = 0; k < t.length; k += 4, l++) {
        if (isolated?.tet[l]) continue
        const a = 3 * t[k],
          b = 3 * t[k + 1],
          c = 3 * t[k + 2],
          d = 3 * t[k + 3]
        const v = six(x, a, b, c, d)
        if (v >= (this.poseVolumes ? 0.26 : 0.215) * this.vol[l]) continue
        weak++
        const ux = x[b] - x[a],
          uy = x[b + 1] - x[a + 1],
          uz = x[b + 2] - x[a + 2],
          vx = x[c] - x[a],
          vy = x[c + 1] - x[a + 1],
          vz = x[c + 2] - x[a + 2],
          wx = x[d] - x[a],
          wy = x[d + 1] - x[a + 1],
          wz = x[d + 2] - x[a + 2]
        const bx = vy * wz - vz * wy,
          bz = vx * wy - vy * wx,
          cx = wy * uz - wz * uy,
          cz = wx * uy - wy * ux,
          dx = uy * vz - uz * vy,
          dz = ux * vy - uy * vx
        let by = vz * wx - vx * wz,
          cy = wz * ux - wx * uz,
          dy = uz * vx - ux * vz
        const ax = -bx - cx - dx,
          az = -bz - cz - dz
        let ay = -by - cy - dy
        if (x[a + 1] < 0.0001 && ay < 0) ay = 0
        if (x[b + 1] < 0.0001 && by < 0) by = 0
        if (x[c + 1] < 0.0001 && cy < 0) cy = 0
        if (x[d + 1] < 0.0001 && dy < 0) dy = 0
        const factor =
          ((this.poseVolumes ? 0.293 : 0.255) * this.vol[l] - v) /
          (ax * ax +
            ay * ay +
            az * az +
            bx * bx +
            by * by +
            bz * bz +
            cx * cx +
            cy * cy +
            cz * cz +
            dx * dx +
            dy * dy +
            dz * dz +
            1e-14)
        x[a] += factor * ax
        x[a + 1] = Math.max(0, x[a + 1] + factor * ay)
        x[a + 2] += factor * az
        x[b] += factor * bx
        x[b + 1] = Math.max(0, x[b + 1] + factor * by)
        x[b + 2] += factor * bz
        x[c] += factor * cx
        x[c + 1] = Math.max(0, x[c + 1] + factor * cy)
        x[c + 2] += factor * cz
        x[d] += factor * dx
        x[d + 1] = Math.max(0, x[d + 1] + factor * dy)
        x[d + 2] += factor * dz
      }
      if (!weak) {
        safe = true
        break
      }
    }
    if (!safe) {
      // Conservative line search from the preceding valid step. No discontinuous reset.
      for (let it = 0; it < 12; it++) {
        let ok = true
        for (let k = 0, l = 0; k < t.length; k += 4, l++)
          if (
            !isolated?.tet[l] &&
            six(x, 3 * t[k], 3 * t[k + 1], 3 * t[k + 2], 3 * t[k + 3]) < 0.135 * this.vol[l]
          ) {
            ok = false
            break
          }
        if (ok) break
        this.safetySteps++
        for (let i = 0; i < x.length; i++) x[i] = 0.5 * (x[i] + old[i])
        if (it === 11) x.set(old)
      }
    }
    if (this.finishGround) this.finishGround(x, g, m)
    let biggest = 0,
      maxv = 0
    for (let k = 0; k < x.length; k++) {
      u[k] = Math.max(-10, Math.min(10, (x[k] - old[k]) / dt))
      const o = (this.off[k] = x[k] - g[k])
      biggest = Math.max(biggest, Math.abs(o))
      maxv = Math.max(maxv, Math.abs(u[k]))
    }
    this.strain = biggest
    if (!Number.isFinite(biggest + maxv) || biggest > 3) {
      this.home()
      this.failed = true
    }
    if (!this.active && biggest < 0.0009 && maxv < 0.009 && !this.tracking) this.home()
  }

  // Reference path for the stand, unavailable WebAssembly, or other topologies.
  projectConstraints(dir, relax) {
    const {
      p: x,
      mass: m,
      lam,
      accum,
      detached: isolated,
      data: { edges: e, tetra: t }
    } = this
    const rest = this.rest,
      flexes = this.alpha,
      targets = this.poseVolumes || this.vol,
      compliance = this.compliance,
      skipEdges = isolated?.edge,
      skipCells = isolated?.tet
    for (let l = dir === 1 ? 0 : lam.length - 1; l >= 0 && l < lam.length; l += dir) {
      if (skipEdges?.[l]) continue
      const ai = e[l * 2],
        bi = e[l * 2 + 1],
        a = 3 * ai,
        b = 3 * bi
      // Reuse the reads within one constraint only. The next one must
      // see the rounded positions written back to the Float32 array.
      const pax = x[a],
        pay = x[a + 1],
        paz = x[a + 2],
        pbx = x[b],
        pby = x[b + 1],
        pbz = x[b + 2]
      const ma = m[ai],
        mb = m[bi]
      const dx = pbx - pax,
        dy = pby - pay,
        dz = pbz - paz
      const r = Math.sqrt(dx * dx + dy * dy + dz * dz + 1e-16)
      const alpha = relax * flexes[l]
      const dl = (rest[l] - r - alpha * lam[l]) / (ma + mb + alpha)
      lam[l] += dl
      const s = (ma * dl) / r,
        r2 = (mb * dl) / r
      x[a] = pax - dx * s
      x[a + 1] = pay - dy * s
      x[a + 2] = paz - dz * s
      x[b] = pbx + dx * r2
      x[b + 1] = pby + dy * r2
      x[b + 2] = pbz + dz * r2
    }
    for (let l = dir === 1 ? 0 : accum.length - 1; l >= 0 && l < accum.length; l += dir) {
      if (skipCells?.[l]) continue
      const k = l * 4,
        ai = t[k],
        bi = t[k + 1],
        ci = t[k + 2],
        di = t[k + 3],
        a = ai * 3,
        b = bi * 3,
        c = ci * 3,
        d = di * 3
      const pax = x[a],
        pay = x[a + 1],
        paz = x[a + 2],
        pbx = x[b],
        pby = x[b + 1],
        pbz = x[b + 2],
        pcx = x[c],
        pcy = x[c + 1],
        pcz = x[c + 2],
        pdx = x[d],
        pdy = x[d + 1],
        pdz = x[d + 2]
      const ux = pbx - pax,
        uy = pby - pay,
        uz = pbz - paz,
        vx = pcx - pax,
        vy = pcy - pay,
        vz = pcz - paz,
        wx = pdx - pax,
        wy = pdy - pay,
        wz = pdz - paz
      const bx = vy * wz - vz * wy,
        by = vz * wx - vx * wz,
        bz = vx * wy - vy * wx,
        cx = wy * uz - wz * uy,
        cy = wz * ux - wx * uz,
        cz = wx * uy - wy * ux,
        dx = uy * vz - uz * vy,
        dy = uz * vx - ux * vz,
        dz = ux * vy - uy * vx
      const ax = -bx - cx - dx,
        ay = -by - cy - dy,
        az = -bz - cz - dz
      const vol = ux * bx + uy * by + uz * bz
      const target = targets[l],
        alpha = (vol < target * 0.45 ? 0.002 : relax) * compliance[l]
      const ma = m[ai],
        mb = m[bi],
        mc = m[ci],
        md = m[di]
      const denom =
        ma * (ax * ax + ay * ay + az * az) +
        mb * (bx * bx + by * by + bz * bz) +
        mc * (cx * cx + cy * cy + cz * cz) +
        md * (dx * dx + dy * dy + dz * dz) +
        alpha +
        1e-12
      const dl = (target - vol - alpha * accum[l]) / denom
      accum[l] += dl
      const sa = ma * dl,
        sb = mb * dl,
        sc = mc * dl,
        sd = md * dl
      x[a] = pax + ax * sa
      x[a + 1] = pay + ay * sa
      x[a + 2] = paz + az * sa
      x[b] = pbx + bx * sb
      x[b + 1] = pby + by * sb
      x[b + 2] = pbz + bz * sb
      x[c] = pcx + cx * sc
      x[c + 1] = pcy + cy * sc
      x[c + 2] = pcz + cz * sc
      x[d] = pdx + dx * sd
      x[d + 1] = pdy + dy * sd
      x[d + 2] = pdz + dz * sd
    }
  }
  skin(out) {
    // Bind displacements only. Never clip signed coefficients or clamp
    // final surface heights — contact belongs to the projected solve.
    const { off, def, ids, weights, bindOffsets, offsets, cols, coeff, surfaceRest } = this
    for (let c = 0; c < this.nc; c++) {
      let x = 0,
        y = 0,
        z = 0
      for (let j = bindOffsets[c]; j < bindOffsets[c + 1]; j++) {
        const a = 3 * ids[j],
          w = weights[j]
        x += w * off[a]
        y += w * off[a + 1]
        z += w * off[a + 2]
      }
      def[3 * c] = x
      def[3 * c + 1] = y
      def[3 * c + 2] = z
    }
    for (let r = 0; r < this.nv; r++) {
      let x = 0,
        y = 0,
        z = 0
      for (let j = offsets[r]; j < offsets[r + 1]; j++) {
        const c = 3 * cols[j],
          w = coeff[j]
        x += w * def[c]
        y += w * def[c + 1]
        z += w * def[c + 2]
      }
      const i = 3 * r
      out[i] = surfaceRest[i] + x
      out[i + 1] = surfaceRest[i + 1] + y
      out[i + 2] = surfaceRest[i + 2] + z
    }
    return out
  }
  volume() {
    const t = this.data.tetra
    let sum = 0,
      min = 1e10,
      rest = 0,
      flipped = 0
    for (let k = 0; k < t.length; k += 4) {
      const value = six(this.p, 3 * t[k], 3 * t[k + 1], 3 * t[k + 2], 3 * t[k + 3])
      sum += value
      rest += this.vol[k / 4]
      min = Math.min(min, value / this.vol[k / 4])
      if (value <= 0) flipped++
    }
    return { ratio: sum / rest, min, flipped }
  }
}
