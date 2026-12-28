// A self-contact proxy on the original control quads. The display surface is
// tested independently in validation. Vertices are evaluated as cPose+B·off,
// every correction goes to the inner mesh through the same signed stencil.
import { reserveMarks } from './marks.mjs'

const names = ['body', 'head', 'ear.L', 'ear.R', 'tail', 'fore.L', 'fore.R', 'hind.L', 'hind.R']
const pairs = [
  [4, 7],
  [4, 8],
  [4, 0],
  [1, 5],
  [1, 6],
  [5, 7],
  [6, 8],
  [5, 6],
  [7, 8],
  [0, 5],
  [0, 6],
  [0, 7],
  [0, 8],
  [5, 8],
  [6, 7]
]
const gap = 0.017,
  cell = 8
const clamp = t => (t < 0 ? 0 : t > 1 ? 1 : t)
const hash = (x, y, z) => ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) & 32767
const fresh = () => new Float64Array([1e4, 1e4, 1e4, -1e4, -1e4, -1e4])
function overlap(s, a, t, b, p = gap) {
  return (
    s[a] < t[b + 3] + p &&
    s[a + 3] + p > t[b] &&
    s[a + 1] < t[b + 4] + p &&
    s[a + 4] + p > t[b + 1] &&
    s[a + 2] < t[b + 5] + p &&
    s[a + 5] + p > t[b + 2]
  )
}
function addBox(s, a, x, y, z) {
  if (x < s[a]) s[a] = x
  if (y < s[a + 1]) s[a + 1] = y
  if (z < s[a + 2]) s[a + 2] = z
  if (x > s[a + 3]) s[a + 3] = x
  if (y > s[a + 4]) s[a + 4] = y
  if (z > s[a + 5]) s[a + 5] = z
}
// The swept boxes can overlap just because both triangles travelled in
// the same direction. An axis that separates all vertices in the same
// order at both ends separates their linear interpolants throughout.
// Keep borderline pairs for the full solver, including round-off in
// the weighted differences used by check().
function dot(p, a, x, y, z) {
  return p[a] * x + p[a + 1] * y + p[a + 2] * z
}
function across(p, a, b, c, d, e, f, x, y, z, pad) {
  const low = Math.min(dot(p, a, x, y, z), dot(p, b, x, y, z), dot(p, c, x, y, z))
  const high = Math.max(dot(p, d, x, y, z), dot(p, e, x, y, z), dot(p, f, x, y, z))
  return low - high > pad
}
function separated(p, old, a, b, c, d, e, f) {
  const margin = gap + 1e-9
  for (let k = 0; k < 3; k++) {
    if (
      Math.min(p[a + k], p[b + k], p[c + k]) > Math.max(p[d + k], p[e + k], p[f + k]) + margin &&
      Math.min(old[a + k], old[b + k], old[c + k]) > Math.max(old[d + k], old[e + k], old[f + k]) + margin
    )
      return true
    if (
      Math.min(p[d + k], p[e + k], p[f + k]) > Math.max(p[a + k], p[b + k], p[c + k]) + margin &&
      Math.min(old[d + k], old[e + k], old[f + k]) > Math.max(old[a + k], old[b + k], old[c + k]) + margin
    )
      return true
  }
  // Often a paw and the belly are only separated diagonally. Project
  // onto the line joining the current triangle centres. The same axis
  // must separate both endpoints, with the gap scaled by its length.
  const x = p[a] - p[d] + p[b] - p[e] + p[c] - p[f],
    y = p[a + 1] - p[d + 1] + p[b + 1] - p[e + 1] + p[c + 1] - p[f + 1],
    z = p[a + 2] - p[d + 2] + p[b + 2] - p[e + 2] + p[c + 2] - p[f + 2]
  const pad = margin * Math.sqrt(x * x + y * y + z * z)
  return across(p, a, b, c, d, e, f, x, y, z, pad) && across(old, a, b, c, d, e, f, x, y, z, pad)
}
// Invert the immutable 24-node stencil once. A floor or self-contact
// projection between solve() and finish() usually moves just a few nodes.
function readback(s, members) {
  const first = new Uint32Array(s.n + 1),
    rows = new Uint16Array(members.length * 24)
  for (const i of members) for (let j = 24 * i; j < 24 * i + 24; j++) first[s.ids[j] + 1]++
  for (let j = 1; j <= s.n; j++) first[j] += first[j - 1]
  const next = first.slice()
  for (const i of members) for (let j = 24 * i; j < 24 * i + 24; j++) rows[next[s.ids[j]]++] = i
  // Group adjacent control indices for the dense kernel (five runs in this mesh).
  const ranges = []
  for (const i of members.slice().sort()) {
    if (ranges.at(-1) === i) ranges[ranges.length - 1]++
    else ranges.push(i, i + 1)
  }
  return { ranges, first, rows, dirty: new Uint8Array(s.nc), base: s.rig.cPose.slice(), valid: false }
}
export class SelfContact {
  #generation = 0
  constructor(s) {
    this.s = s
    const K = s.K,
      kind = new Uint8Array(s.nc)
    for (let g = 0; g < names.length; g++) for (const j of K.regions[names[g]]) kind[j] = g
    const tri = [],
      regions = names.map((_, id) => ({ id, tri: [], list: new Set(), box: fresh(), ready: false }))
    const include = new Set()
    // Restrict the head group to its underside, and the belly to below the shoulders.
    for (const q of K.quads) {
      const kinds = q.map(j => kind[j])
      const k = kinds.includes(4) ? 4 : (kinds.find(k => k >= 5) ?? (kinds.includes(1) ? 1 : kinds[0]))
      if (k === 2 || k === 3 || q.every(j => K.controls[j][1] > (k === 1 ? 1.33 : k === 0 ? 0.74 : 2)))
        continue
      const region = regions[k]
      region.tri.push(tri.length / 3, tri.length / 3 + 1)
      tri.push(q[0], q[1], q[2], q[2], q[3], q[0])
      for (const j of q) {
        include.add(j)
        region.list.add(j)
      }
    }
    this.t = Uint16Array.from(tri)
    for (const x of regions) x.list = Uint16Array.from(x.list)
    this.members = Uint16Array.from(include)
    this.readback = readback(s, this.members)
    this.r = regions
    this.p = new Float64Array(3 * s.nc)
    this.old = this.p.slice()
    this.delta = new Float64Array(3 * s.n)
    this.rest = Float64Array.from(K.controls.flat())
    this.seams = new Float64Array(8192)
    this.box = new Float64Array(2 * tri.length)
    this.mark = new Int32Array(s.n)
    this.coeff = new Float64Array(s.n)
    this.ids = new Uint16Array(96)
    // A head packs a positive generation and a 16-bit link. Chains
    // still hold at most 32000 entries with -1 for the end.
    this.head = new Int32Array(32768)
    this.nodes = new Uint16Array(32000)
    this.next = new Int16Array(32000)
    this.seen = new Uint32Array(tri.length / 3)
    this.serial = 0
    this.ticket = 0
    this.totals = new Uint32Array(pairs.length)
    this.touch = {}
    this.reset()
  }
  reset() {
    this.steps = 0
    this.calls = 0
    this.count = 0
    this.swept = 0
    this.edges = 0
    this.vertices = 0
    this.totals.fill(0)
    // A legacy checkpoint can restore older counters after the seek.
    this.mark.fill(0)
    this.seen.fill(0)
    this.readback.valid = false
    this.ready = false
    this.move = 0
  }
  read(finish = false) {
    const { p, old, members, s } = this,
      { p: x, goal: g, ids, weights } = s,
      base = s.rig.cPose
    const { readback, delta } = this,
      { first, rows, dirty, base: previous } = readback,
      reuse = finish && readback.valid
    // Only a read followed by finish() can reuse controls. Compare exact
    // doubles (including signed zero), then sum every affected row afresh.
    if (reuse) {
      for (let i = 0, node = 0; i < x.length; i += 3, node++) {
        const dx = x[i] - g[i],
          dy = x[i + 1] - g[i + 1],
          dz = x[i + 2] - g[i + 2]
        if (Object.is(dx, delta[i]) && Object.is(dy, delta[i + 1]) && Object.is(dz, delta[i + 2])) continue
        delta[i] = dx
        delta[i + 1] = dy
        delta[i + 2] = dz
        for (let j = first[node]; j < first[node + 1]; j++) dirty[rows[j]] = 1
      }
    } else {
      for (let i = 0; i < x.length; i++) delta[i] = x[i] - g[i]
    }
    readback.valid = !finish
    if (!finish) {
      previous.set(base)
      dirty.fill(0)
    }
    const mask = s.detached?.mask
    // A full sweep uses the same precision and signed weights as skinning.
    // Keep the sparse finish pass and its masked controls on the plain loop.
    const sampled = !reuse && s.binding?.sample(delta, base, readback.ranges)
    let shift = 0
    for (let k = 0; k < members.length; k++) {
      const i = members[k],
        j = 3 * i
      if (mask && mask[i]) {
        dirty[i] = 1
        continue
      }
      let a = base[j],
        b = base[j + 1],
        c = base[j + 2]
      if (
        reuse &&
        !dirty[i] &&
        Object.is(a, previous[j]) &&
        Object.is(b, previous[j + 1]) &&
        Object.is(c, previous[j + 2])
      ) {
        a = p[j]
        b = p[j + 1]
        c = p[j + 2]
      } else if (sampled) {
        p[j] = a = sampled[j]
        p[j + 1] = b = sampled[j + 1]
        p[j + 2] = c = sampled[j + 2]
      } else {
        for (let l = i * 24, n = l + 24; l < n; l++) {
          const t = 3 * ids[l],
            w = weights[l]
          a += w * delta[t]
          b += w * delta[t + 1]
          c += w * delta[t + 2]
        }
        p[j] = a
        p[j + 1] = b
        p[j + 2] = c
      }
      if (this.ready)
        shift = Math.max(shift, Math.abs(old[j] - a), Math.abs(old[j + 1] - b), Math.abs(old[j + 2] - c))
    }
    this.move = shift
    if (!this.ready || shift > 0.28) {
      old.set(p)
      this.ready = true
    }
  }
  finish() {
    this.read(true)
    this.old.set(this.p)
    this.steps++
  }
  boxes(r) {
    if (r.ready) return
    r.ready = true
    const { t, p, old, box: b } = this
    // Each quad contributes consecutive (u,v,w), (w,q,u) triangles.
    // Reuse the swept interval of their common diagonal for both boxes.
    for (let l = 0; l < r.tri.length; l += 2) {
      const i = r.tri[l],
        a = 6 * i,
        j = 3 * i
      const u = 3 * t[j],
        v = 3 * t[j + 1],
        w = 3 * t[j + 2],
        q = 3 * t[j + 4]
      for (let k = 0; k < 3; k++) {
        const x = p[u + k],
          y = p[w + k],
          x0 = old[u + k],
          y0 = old[w + k]
        const low = Math.min(x, y, x0, y0),
          high = Math.max(x, y, x0, y0)
        const left = p[v + k],
          left0 = old[v + k],
          right = p[q + k],
          right0 = old[q + k]
        b[a + k] = Math.min(low, left, left0)
        b[a + k + 3] = Math.max(high, left, left0)
        b[a + k + 6] = Math.min(low, right, right0)
        b[a + k + 9] = Math.max(high, right, right0)
      }
    }
  }
  // The hash holds swept triangle boxes. Duplicate candidates are filtered
  // by an incrementing query ticket and the exact boxes, including hash aliases.
  scan(ra, rb, which) {
    if (!overlap(ra.box, 0, rb.box, 0)) return
    this.boxes(ra)
    this.boxes(rb)
    const { head, nodes, next, box: b, seen } = this
    this.which = which
    // Start an empty grid without clearing all 32768 buckets per pair.
    if (this.#generation === 0x7fff) {
      head.fill(0)
      this.#generation = 0
    }
    const stamp = ++this.#generation << 16
    let n = 0,
      total = 0
    for (let k = 0; k < rb.tri.length; k++) {
      const i = rb.tri[k],
        u = 6 * i,
        x0 = Math.floor(b[u] * cell),
        y0 = Math.floor(b[u + 1] * cell),
        z0 = Math.floor(b[u + 2] * cell),
        x1 = Math.floor(b[u + 3] * cell),
        y1 = Math.floor(b[u + 4] * cell),
        z1 = Math.floor(b[u + 5] * cell)
      // Count even the rejected boxes. Overflow must switch to the same
      // mesh-order scan as before, rather than enumerate by hash order.
      total += (x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1)
      if (total > nodes.length) {
        for (const p of ra.tri)
          for (const q of rb.tri) if (overlap(b, 6 * p, b, 6 * q)) this.pair(p * 3, q * 3)
        return
      }
      // No triangle inside ra can overlap a box outside its swept region.
      if (!overlap(ra.box, 0, b, u)) continue
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++)
          for (let z = z0; z <= z1; z++) {
            const a = hash(x, y, z)
            nodes[n] = i
            next[n] = head[a] >= stamp ? head[a] & 0xffff : -1
            head[a] = stamp | n++
          }
    }
    // Reserve once per region, outside the hot triangle loop.
    let ticket = reserveMarks(seen, this.ticket, ra.tri.length)
    this.ticket = ticket + ra.tri.length
    if (!n) return
    for (let k = 0; k < ra.tri.length; k++) {
      const i = ra.tri[k],
        u = 6 * i,
        tick = ++ticket
      // The region encloses all its triangles at both ends of the sweep.
      // Apply the same gap before walking the grid for this query.
      if (!overlap(b, u, rb.box, 0)) continue
      // Keep the fixed half of overlap() in registers while walking the
      // bucket. The six comparisons are independent, with a strict gap.
      const x0 = b[u],
        y0 = b[u + 1],
        z0 = b[u + 2],
        x1 = b[u + 3] + gap,
        y1 = b[u + 4] + gap,
        z1 = b[u + 5] + gap
      const left = Math.floor((x0 - gap) * cell),
        right = Math.floor(x1 * cell),
        down = Math.floor((y0 - gap) * cell),
        up = Math.floor(y1 * cell),
        back = Math.floor((z0 - gap) * cell),
        front = Math.floor(z1 * cell)
      for (let x = left; x <= right; x++)
        for (let y = down; y <= up; y++)
          for (let z = back; z <= front; z++) {
            const start = head[hash(x, y, z)]
            if (start < stamp) continue
            for (let l = start & 0xffff; l !== -1; l = next[l]) {
              const j = nodes[l]
              if (seen[j] === tick) continue
              seen[j] = tick
              const v = 6 * j
              if (
                (x0 < b[v + 3] + gap) &
                (x1 > b[v]) &
                (y0 < b[v + 4] + gap) &
                (y1 > b[v + 1]) &
                (z0 < b[v + 5] + gap) &
                (z1 > b[v + 2])
              )
                this.pair(i * 3, j * 3)
            }
          }
    }
  }
  pair(i, j) {
    const { t, rest: r } = this
    // Only cache rejected pairs, with the entire key to disambiguate
    // collisions. The rest mesh never changes during the simulation.
    const key = i * t.length + j + 1,
      slot = key & (this.seams.length - 1)
    if (this.seams[slot] === key) return
    // Exclude shared topology, attachment seams and their immediate neighbours.
    for (let a = i; a < i + 3; a++)
      for (let b = j; b < j + 3; b++) {
        const u = t[a] * 3,
          v = t[b] * 3,
          x = r[u] - r[v],
          y = r[u + 1] - r[v + 1],
          z = r[u + 2] - r[v + 2]
        if (x * x + y * y + z * z < 0.0121) {
          this.seams[slot] = key
          return
        }
      }
    const a = t[i],
      b = t[i + 1],
      c = t[i + 2],
      d = t[j],
      e = t[j + 1],
      f = t[j + 2]
    this.best = 0
    if (separated(this.p, this.old, 3 * a, 3 * b, 3 * c, 3 * d, 3 * e, 3 * f)) return
    this.vf(a, d, e, f)
    this.vf(b, d, e, f)
    this.vf(c, d, e, f)
    this.vf(d, a, b, c)
    this.vf(e, a, b, c)
    this.vf(f, a, b, c)
    this.ee(a, b, d, e)
    this.ee(a, b, e, f)
    this.ee(a, b, f, d)
    this.ee(b, c, d, e)
    this.ee(b, c, e, f)
    this.ee(b, c, f, d)
    this.ee(c, a, d, e)
    this.ee(c, a, e, f)
    this.ee(c, a, f, d)
    if (this.best > 0) this.project()
  }
  vf(i, j, k, l) {
    const p = this.p,
      a = i * 3,
      b = j * 3,
      c = k * 3,
      d = l * 3
    const x = p[a] - p[b],
      y = p[a + 1] - p[b + 1],
      z = p[a + 2] - p[b + 2]
    const u = p[c] - p[b],
      v = p[c + 1] - p[b + 1],
      w = p[c + 2] - p[b + 2]
    const h = p[d] - p[b],
      f = p[d + 1] - p[b + 1],
      g = p[d + 2] - p[b + 2]
    const aa = u * u + v * v + w * w,
      ab = u * h + v * f + w * g,
      bb = h * h + f * f + g * g
    const qa = x * u + y * v + z * w,
      qb = x * h + y * f + z * g,
      det = aa * bb - ab * ab
    if (det < 1e-16) return
    const s = (qa * bb - qb * ab) / det,
      t = (qb * aa - qa * ab) / det
    if (s < 0 || t < 0 || s + t > 1) return
    this.check(
      i,
      j,
      k,
      l,
      1,
      s + t - 1,
      -s,
      -t,
      x - s * u - t * h,
      y - s * v - t * f,
      z - s * w - t * g,
      true
    )
  }
  ee(i, j, k, l) {
    const p = this.p,
      a = i * 3,
      b = j * 3,
      c = k * 3,
      d = l * 3
    const x = p[a] - p[c],
      y = p[a + 1] - p[c + 1],
      z = p[a + 2] - p[c + 2]
    const u = p[b] - p[a],
      v = p[b + 1] - p[a + 1],
      w = p[b + 2] - p[a + 2]
    const h = p[d] - p[c],
      f = p[d + 1] - p[c + 1],
      g = p[d + 2] - p[c + 2]
    const aa = u * u + v * v + w * w,
      ab = u * h + v * f + w * g,
      bb = h * h + f * f + g * g
    const qa = x * u + y * v + z * w,
      qb = x * h + y * f + z * g,
      det = aa * bb - ab * ab
    if (aa < 1e-14 || bb < 1e-14) return
    let s = det > 1e-16 ? clamp((ab * qb - qa * bb) / det) : 0
    const t = clamp((ab * s + qb) / bb)
    if (t === 0 || t === 1) s = clamp((ab * t - qa) / aa)
    this.check(
      i,
      j,
      k,
      l,
      1 - s,
      s,
      t - 1,
      -t,
      x + u * s - h * t,
      y + v * s - f * t,
      z + w * s - g * t,
      false
    )
  }
  check(i, j, k, l, a, b, c, d, x, y, z, vf) {
    const old = this.old,
      u = i * 3,
      v = j * 3,
      w = k * 3,
      h = l * 3
    let len2 = x * x + y * y + z * z
    if (len2 > (gap + 2 * this.move) ** 2) return
    // Continuous closest approach of the material pair along its linear
    // sweep. Keep the entry normal if it has crossed during the step.
    const X = old[u] * a + old[v] * b + old[w] * c + old[h] * d
    const Y = old[u + 1] * a + old[v + 1] * b + old[w + 1] * c + old[h + 1] * d
    const Z = old[u + 2] * a + old[v + 2] * b + old[w + 2] * c + old[h + 2] * d
    const crossed = x * X + y * Y + z * Z <= 0
    if (!crossed && len2 >= gap * gap) return
    const dx = x - X,
      dy = y - Y,
      dz = z - Z
    const s = clamp(-(X * dx + Y * dy + Z * dz) / (dx * dx + dy * dy + dz * dz + 1e-16))
    const dist2 = (X + dx * s) ** 2 + (Y + dy * s) ** 2 + (Z + dz * s) ** 2
    if (dist2 > gap * gap) return
    let nx = crossed ? X : x,
      ny = crossed ? Y : y,
      nz = crossed ? Z : z
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz)
    if (len < 1e-8) return
    nx /= len
    ny /= len
    nz /= len
    const depth = gap - x * nx - y * ny - z * nz
    if (depth <= this.best) return
    this.best = depth
    this.i = i
    this.j = j
    this.k = k
    this.l = l
    this.a = a
    this.b = b
    this.c = c
    this.d = d
    this.nx = nx
    this.ny = ny
    this.nz = nz
    this.vtx = vf
    this.cross = crossed
  }
  add(i, w) {
    const s = this.s
    if (Math.abs(w) < 1e-8) return
    for (let k = 24 * i; k < 24 * i + 24; k++) {
      const j = s.ids[k]
      if (this.mark[j] !== this.serial) {
        this.mark[j] = this.serial
        this.coeff[j] = 0
        this.ids[this.n++] = j
      }
      this.coeff[j] += s.weights[k] * w
    }
  }
  project() {
    const { s, nx, ny, nz, ids, coeff } = this,
      { p: x, goal: g, mass: m } = s
    this.serial = reserveMarks(this.mark, this.serial) + 1
    this.n = 0
    this.add(this.i, this.a)
    this.add(this.j, this.b)
    this.add(this.k, this.c)
    this.add(this.l, this.d)
    // Re-evaluate against already projected neighbours to avoid overcorrection.
    const base = s.rig.cPose
    const i = this.i * 3,
      j = this.j * 3,
      k = this.k * 3,
      l = this.l * 3
    let err =
      gap -
      (base[i] * this.a + base[j] * this.b + base[k] * this.c + base[l] * this.d) * nx -
      (base[i + 1] * this.a + base[j + 1] * this.b + base[k + 1] * this.c + base[l + 1] * this.d) * ny -
      (base[i + 2] * this.a + base[j + 2] * this.b + base[k + 2] * this.c + base[l + 2] * this.d) * nz
    let denom = 0.0006
    for (let t = 0; t < this.n; t++) {
      const u = ids[t],
        a = u * 3,
        w = coeff[u]
      err -= w * ((x[a] - g[a]) * nx + (x[a + 1] - g[a + 1]) * ny + (x[a + 2] - g[a + 2]) * nz)
      denom += m[u] * w * w
    }
    if (err <= 0.00001) return
    const step = Math.min(0.025, (0.76 * err) / denom)
    for (let t = 0; t < this.n; t++) {
      const u = ids[t],
        a = u * 3,
        q = m[u] * coeff[u] * step
      x[a] += q * nx
      x[a + 1] += q * ny
      x[a + 2] += q * nz
    }
    this.count++
    this.totals[this.which]++
    if (this.vtx) this.vertices++
    else this.edges++
    if (this.cross) this.swept++
  }
  solve() {
    this.calls++
    this.read()
    const { r, p, old } = this
    for (const a of r) {
      if (!a.list.length) continue
      const b = a.box
      b[0] = b[1] = b[2] = 1e4
      b[3] = b[4] = b[5] = -1e4
      a.ready = false
      for (let i = 0; i < a.list.length; i++) {
        const j = a.list[i] * 3
        addBox(b, 0, p[j], p[j + 1], p[j + 2])
        addBox(b, 0, old[j], old[j + 1], old[j + 2])
      }
    }
    for (let k = this.s.detached ? 3 : 0; k < pairs.length; k++) this.scan(r[pairs[k][0]], r[pairs[k][1]], k)
  }
  report() {
    return {
      steps: this.steps,
      passes: this.calls,
      count: this.count,
      vertexFace: this.vertices,
      edgeEdge: this.edges,
      swept: this.swept,
      regions: Object.fromEntries(pairs.map(([a, b], k) => [names[a] + ' / ' + names[b], this.totals[k]]))
    }
  }
}
