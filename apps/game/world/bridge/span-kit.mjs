// Cut stone for the arched bridge. Every stone is real geometry: a rounded
// profile drawn along a line, a polygon set in a wall, or a carved plate.
// Each vertex knows how far the nearest joint is (rim), whether it lies on an
// exposed arris, how open it is to the sky and how much moss it may carry.
import * as T from '#three/three.module.js'
export const tau = Math.PI * 2
export const kinds = { wall: 0, tread: 1, carved: 2, joint: 3, vault: 4, leaf: 5, moss: 6, fallen: 7 }
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const mix = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export function random(seed) {
  let a = Math.imul(seed, 2654435761) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const hash = (x, y, z) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
export function noise(x, y = 0, z = 0) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z)
  let u = x - i,
    v = y - j,
    w = z - k
  u *= u * (3 - 2 * u)
  v *= v * (3 - 2 * v)
  w *= w * (3 - 2 * w)
  const row = (b, c) => mix(hash(i, b, c), hash(i + 1, b, c), u)
  return mix(mix(row(j, k), row(j + 1, k), v), mix(row(j, k + 1), row(j + 1, k + 1), v), w)
}
const value = (f, ...a) => (typeof f === 'function' ? f(...a) : f)
const hues = new Map()
export const hue = c => (c.isColor ? c : hues.get(c) || (hues.set(c, new T.Color(c)), hues.get(c)))
// Distances from an edge at which a rounded border is sampled, and how far
// the surface has dropped there.
const border = (b, ring) => [
  [0, b],
  [0.293 * b, 0.293 * b],
  [b, 0],
  [ring, 0]
]
// A polyline [a,b,{r,t}] becomes rows of a surface. The outside is on the left
// of the direction of travel. t:'j' marks a joint, t:'e' an exposed arris;
// skirts are the first and the last stretch when they only close a joint.
export function profile(points, { step = 1.2, skirts = [true, true] } = {}) {
  const rows = [],
    n = points.length,
    dirs = [],
    lens = []
  for (let k = 0; k + 1 < n; k++) {
    const [a, b] = points[k],
      [c, d] = points[k + 1],
      l = Math.hypot(c - a, d - b)
    lens.push(l)
    dirs.push([(c - a) / l, (d - b) / l])
  }
  const cuts = points.map((p, k) => {
    if (!k || k === n - 1) return 0
    const [a, b] = dirs[k - 1],
      [c, d] = dirs[k],
      turn = Math.atan2(a * d - b * c, a * c + b * d)
    return Math.min((p[2]?.r ?? 0) * Math.tan(Math.abs(turn) / 2), lens[k - 1] * 0.45, lens[k] * 0.45)
  })
  let run = 0
  const marks = [],
    turns = []
  const put = (a, b, na, nb, o = {}) => {
    const last = rows[rows.length - 1]
    if (last) run += Math.hypot(a - last.a, b - last.b)
    const l = Math.hypot(na, nb) || 1
    rows.push({ a, b, na: na / l, nb: nb / l, s: run, ...o })
  }
  for (let k = 0; k + 1 < n; k++) {
    const [a, b] = points[k],
      [da, db] = dirs[k],
      from = cuts[k],
      to = lens[k] - cuts[k + 1],
      skirt = (k === 0 && skirts[0]) || (k === n - 2 && skirts[1]),
      at = [from]
    if (!skirt) {
      const free = to - from,
        ring = Math.min(0.3, free * 0.3),
        inner = [from + (k ? ring : 0), to - (k < n - 2 ? ring : 0)],
        m = Math.max(1, Math.round((inner[1] - inner[0]) / step))
      for (let i = 0; i <= m; i++) {
        const w = mix(inner[0], inner[1], i / m)
        if (w > from + 0.02 && w < to - 0.02) at.push(w)
      }
    }
    at.push(to)
    for (const w of at) put(a + da * w, b + db * w, -db, da, { skirt })
    if (k + 2 < n) {
      const [c, d] = dirs[k + 1],
        p = points[k + 1],
        na = -db - d,
        nb = da + c,
        l = Math.hypot(na, nb),
        t = cuts[k + 1],
        convex = da * d - db * c < 0
      // The middle of the arc, seen from the corner itself.
      const turn = Math.abs(Math.atan2(da * d - db * c, da * c + db * d)),
        r = t / Math.max(0.001, Math.tan(turn / 2)),
        back = r / Math.cos(turn / 2) - r
      put(
        p[0] - (((convex ? 1 : -1) * na) / l) * back,
        p[1] - (((convex ? 1 : -1) * nb) / l) * back,
        na,
        nb,
        { corner: true }
      )
      if (p[2]?.t) marks.push([rows[rows.length - 1].s, p[2].t])
      // Where the inward offsets of both sides meet: p-m*depth.
      if (convex) {
        const g = 1 / (1 + db * d + da * c)
        turns.push({
          s: rows[rows.length - 1].s,
          a: p[0],
          b: p[1],
          ma: na * g,
          mb: nb * g,
          reach: Math.tan(turn / 2)
        })
      }
    }
  }
  const joints = marks.filter(m => m[1] === 'j').map(m => m[0]),
    edges = marks.filter(m => m[1] === 'e').map(m => m[0])
  for (const q of rows) {
    q.rim = q.skirt ? 0 : Math.min(2, ...joints.map(s => Math.abs(s - q.s)))
    q.arris = Math.max(0, ...edges.map(s => 1 - Math.abs(s - q.s) / 0.34))
    q.turns = turns
  }
  return rows
}
// Keep the part of a convex outline where a*u+b*v<=d.
export function trim(poly, [a, b, d]) {
  const out = []
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length],
      s = a * p[0] + b * p[1] - d,
      t = a * q[0] + b * q[1] - d
    if (s <= 0) out.push(p)
    if (s * t < 0) {
      const k = s / (s - t)
      out.push([mix(p[0], q[0], k), mix(p[1], q[1], k)])
    }
  })
  return out
}
export const area = poly =>
  poly.reduce((s, p, i) => {
    const q = poly[(i + 1) % poly.length]
    return s + p[0] * q[1] - q[0] * p[1]
  }, 0) / 2
export class Quarry {
  constructor(seed) {
    this.r = random(seed)
    this.p = []
    this.n = []
    this.t = []
    this.s = []
    this.k = []
    this.i = []
  }
  get size() {
    return this.p.length / 3
  }
  vert(p, c, seed, rim, arris, ao, moss, kind) {
    const k = this.p.length / 3
    this.p.push(p[0], p[1], p[2])
    this.n.push(0, 0, 0)
    this.t.push(c.r, c.g, c.b, seed)
    this.s.push(rim, arris, ao, moss)
    this.k.push(kind)
    return k
  }
  // Area-weighted normals keep large faces flat and roll only the borders.
  finish(v0, i0, out = null) {
    const { p, n, i: ix } = this
    const normal = i => {
      const a = ix[i] * 3,
        b = ix[i + 1] * 3,
        c = ix[i + 2] * 3,
        ux = p[b] - p[a],
        uy = p[b + 1] - p[a + 1],
        uz = p[b + 2] - p[a + 2],
        vx = p[c] - p[a],
        vy = p[c + 1] - p[a + 1],
        vz = p[c + 2] - p[a + 2]
      return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    }
    if (out) {
      // Mirrored sides would turn inside out; one vote decides for the stone.
      let vote = 0
      for (const [i, d] of out)
        for (const j of [i, i + 3])
          if (j < ix.length) {
            const q = normal(j)
            vote += q[0] * d[0] + q[1] * d[1] + q[2] * d[2]
          }
      if (vote < 0)
        for (let i = i0; i < ix.length; i += 3) {
          const a = ix[i + 1]
          ix[i + 1] = ix[i + 2]
          ix[i + 2] = a
        }
    }
    for (let i = i0; i < ix.length; i += 3) {
      const q = normal(i)
      for (let h = 0; h < 3; h++) {
        const v = ix[i + h] * 3
        n[v] += q[0]
        n[v + 1] += q[1]
        n[v + 2] += q[2]
      }
    }
    for (let v = v0 * 3; v < n.length; v += 3) {
      const l = Math.hypot(n[v], n[v + 1], n[v + 2]) || 1
      n[v] /= l
      n[v + 1] /= l
      n[v + 2] /= l
    }
    return this
  }
  // A profile drawn from u0 to u1. Both ends are rounded and tucked into the
  // joint; place(u,a,b) bends the whole stone along any curve.
  stone({
    u0,
    u1,
    rows,
    place,
    c,
    seed = this.r(),
    b = 0.1,
    depth = 0.3,
    step = 1.2,
    gap = 0.1,
    wob = 0.04,
    skew = [0, 0],
    rough = 0.03,
    sunk = false,
    kind = 0,
    ao = 1,
    moss = 0,
    ends = [true, true],
    grain = 0.9
  }) {
    const col = hue(c),
      L = u1 - u0 - gap,
      ring = Math.min(0.36, L * 0.24),
      list = [],
      v0 = this.size,
      i0 = this.i.length
    b = Math.min(b, L * 0.2)
    if (ends[0]) list.push([0, depth, 1], ...border(b, ring))
    else list.push([0, 0])
    const n = Math.max(1, Math.round((L - 2 * ring) / step)),
      lo = ends[0] ? ring : 0,
      hi = ends[1] ? L - ring : L
    for (let k = 1; k < n; k++) list.push([mix(lo, hi, k / n), 0])
    if (ends[1])
      list.push(
        ...border(b, ring)
          .reverse()
          .map(([d, e]) => [L - d, e]),
        [L, depth, 1]
      )
    else list.push([L, 0])
    const w = rows.length,
      wave = rows.map(q => [
        wob * 2 * (noise(q.a * 1.7 + seed * 91, q.b * 1.7, 3) - 0.5) + skew[0] * q.a,
        wob * 2 * (noise(q.a * 1.7, q.b * 1.7 + seed * 71, 9) - 0.5) + skew[1] * q.a
      ])
    for (const [d, sink, skirt] of list)
      rows.forEach((q, j) => {
        let drop = sink
        // Where two skirts meet there is nothing left to tuck in.
        if (skirt && q.skirt) drop = b
        // Close to a corner the inward offsets would cross; they share its mitre.
        const fold = skirt && !q.skirt && q.turns?.find(t => Math.abs(t.s - q.s) < depth * t.reach + 0.01)
        const f = d / L,
          u = u0 + gap / 2 + d + mix(wave[j][0], wave[j][1], f),
          at = fold
            ? place(u, fold.a - fold.ma * depth, fold.b - fold.mb * depth)
            : place(u, q.a - q.na * drop, q.b - q.nb * drop)
        let h =
          rough *
          (1.5 * noise(at[0] * grain + seed * 31, at[1] * grain, at[2] * grain) +
            0.7 * noise(at[0] * 3.1, at[1] * 3.1 + seed * 13, at[2] * 3.1) -
            1.1)
        if (sunk) h = -Math.abs(h) * 0.6
        const p = skirt || q.skirt ? at : place(u, q.a + q.na * (h - drop), q.b + q.nb * (h - drop)),
          end = Math.min(ends[0] ? d : 9, ends[1] ? L - d : 9)
        this.vert(
          p,
          col,
          seed,
          skirt || q.skirt ? 0 : Math.min(q.rim, end),
          skirt ? 0 : q.arris,
          (skirt || q.skirt ? 0.45 : 1) * value(ao, p, q),
          value(moss, p, q),
          kind
        )
      })
    for (let i = 1; i < list.length; i++)
      for (let j = 1; j < w; j++) {
        const e = v0 + i * w + j
        this.i.push(e - w - 1, e - w, e, e - w - 1, e, e - 1)
      }
    // Vote with the widest open stretch in the middle of the stone.
    const votes = [],
      mid = Math.floor(list.length / 2)
    for (let j = 1; j < w; j++) {
      const q = rows[j],
        o = rows[j - 1]
      if (q.skirt || o.skirt) continue
      const A = place(u0 + L / 2, q.a, q.b),
        B = place(u0 + L / 2, q.a + (q.na + o.na) * 0.05, q.b + (q.nb + o.nb) * 0.05)
      votes.push([i0 + ((mid - 1) * (w - 1) + j - 1) * 6, [B[0] - A[0], B[1] - A[1], B[2] - A[2]]])
    }
    return this.finish(v0, i0, votes)
  }
  // A convex polygon with worn corners, set on place(u,v,h).
  tile({
    poly,
    place,
    c,
    seed = this.r(),
    b = 0.1,
    depth = 0.3,
    gap = 0.1,
    corner = 0.2,
    step = 1.1,
    wob = 0.05,
    rough = 0.04,
    kind = 0,
    ao = 1,
    moss = 0,
    sunk = false,
    skirt = true
  }) {
    if (area(poly) < 0) poly = [...poly].reverse()
    const col = hue(c),
      pts = [],
      v0 = this.size,
      i0 = this.i.length
    const size = Math.abs(area(poly)),
      round = poly.reduce((s, p, i) => {
        const q = poly[(i + 1) % poly.length]
        return s + Math.hypot(q[0] - p[0], q[1] - p[1])
      }, 0),
      inner = (2 * size) / round
    b = Math.min(b, inner * 0.3)
    gap = Math.min(gap, inner * 0.3)
    // A mason knocks off a sharp point before he dresses the edge.
    const least = Math.min(0.32, inner * 0.55)
    for (let i = 0; i < poly.length && poly.length > 3;) {
      const p = poly[i],
        q = poly[(i + 1) % poly.length]
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) < least) poly = poly.filter((_, k) => k !== i)
      else i++
    }
    poly = poly.flatMap((p, i) => {
      const o = poly[(i + poly.length - 1) % poly.length],
        q = poly[(i + 1) % poly.length],
        l0 = Math.hypot(p[0] - o[0], p[1] - o[1]),
        l1 = Math.hypot(q[0] - p[0], q[1] - p[1]),
        sharp = ((o[0] - p[0]) * (q[0] - p[0]) + (o[1] - p[1]) * (q[1] - p[1])) / (l0 * l1)
      if (sharp < 0.55) return [p]
      const t = Math.min(1.5 * (b + gap) * Math.sqrt((1 + sharp) / (1 - sharp)), l0 * 0.46, l1 * 0.46)
      return [
        [mix(p[0], o[0], t / l0), mix(p[1], o[1], t / l0)],
        [mix(p[0], q[0], t / l1), mix(p[1], q[1], t / l1)]
      ]
    })
    const m = poly.length
    if (m < 3) return this
    poly.forEach((p, i) => {
      const o = poly[(i + m - 1) % m],
        q = poly[(i + 1) % m],
        l0 = Math.hypot(p[0] - o[0], p[1] - o[1]),
        l1 = Math.hypot(q[0] - p[0], q[1] - p[1])
      // The worn corner must be wider than the bevel that runs round it.
      const open = ((o[0] - p[0]) * (q[0] - p[0]) + (o[1] - p[1]) * (q[1] - p[1])) / (l0 * l1 || 1),
        need =
          1.35 *
          (b + gap / 2 + Math.min(wob, inner * 0.16)) *
          Math.sqrt((1 + open) / Math.max(0.02, 1 - open))
      const r = Math.min(Math.max(corner * (0.6 + 0.8 * this.r()), need), l0 * 0.42, l1 * 0.42),
        A = [mix(p[0], o[0], r / l0), mix(p[1], o[1], r / l0)],
        B = [mix(p[0], q[0], r / l1), mix(p[1], q[1], r / l1)]
      pts.push(A, [0.25 * A[0] + 0.5 * p[0] + 0.25 * B[0], 0.25 * A[1] + 0.5 * p[1] + 0.25 * B[1]], B)
      const rest = l1 - r - Math.min(Math.max(corner, need), l1 * 0.42),
        k = Math.round(rest / step)
      for (let j = 1; j < k; j++)
        pts.push([mix(p[0], q[0], (r + (rest * j) / k) / l1), mix(p[1], q[1], (r + (rest * j) / k) / l1)])
    })
    const M = pts.length,
      cx = pts.reduce((s, p) => s + p[0], 0) / M,
      cy = pts.reduce((s, p) => s + p[1], 0) / M
    const into = pts.map((p, i) => {
      const a = pts[(i + M - 1) % M],
        q = pts[(i + 1) % M],
        x = q[0] - a[0],
        y = q[1] - a[1],
        l = Math.hypot(x, y) || 1
      return [-y / l, x / l]
    })
    // Small insets follow the edge; the wide one shrinks towards the middle,
    // because a sharp corner would otherwise turn over.
    const eat = pts.map(
        p => gap / 2 + Math.min(wob, inner * 0.16) * noise(p[0] * 1.9 + seed * 50, p[1] * 1.9, 5)
      ),
      ring = Math.min(0.36, inner * 0.5),
      part = ring / inner
    const loops = [
      ...(skirt ? [[0, -depth, 0, 1]] : []),
      [0, -b, 0],
      [0.293 * b, -0.293 * b, 0.293 * b],
      [b, 0, b]
    ]
    const add = (u, v, h, rim, dark) => {
      const at = place(u, v, h)
      let e = 0
      if (!dark) {
        e =
          rough *
          (1.5 * noise(at[0] * 0.9 + seed * 31, at[1] * 0.9, at[2] * 0.9) +
            0.7 * noise(at[0] * 3.1, at[1] * 3.1 + seed * 13, at[2] * 3.1) -
            1.1)
        if (sunk) e = -Math.abs(e) * 0.6
      }
      const p = dark ? at : place(u, v, h + e)
      return this.vert(p, col, seed, rim, 0, (dark ? 0.45 : 1) * value(ao, p), value(moss, p), kind)
    }
    for (const [d, h, rim, dark] of loops)
      pts.forEach((p, i) =>
        add(p[0] + into[i][0] * (d + eat[i]), p[1] + into[i][1] * (d + eat[i]), h, rim, dark)
      )
    for (const f of inner > 0.7 ? [part, 0.5 + part * 0.5] : [part]) {
      loops.push(0)
      pts.forEach((p, i) =>
        add(
          mix(p[0] + into[i][0] * (b + eat[i]), cx, f),
          mix(p[1] + into[i][1] * (b + eat[i]), cy, f),
          0,
          Math.min(1.2, b + inner * f)
        )
      )
    }
    const hub = add(cx, cy, 0, Math.min(1.5, inner)),
      last = v0 + (loops.length - 1) * M
    for (let l = 1; l < loops.length; l++)
      for (let i = 0; i < M; i++) {
        const a = v0 + (l - 1) * M + i,
          e = v0 + (l - 1) * M + ((i + 1) % M)
        this.i.push(a, e, e + M, a, e + M, a + M)
      }
    const fan = this.i.length
    for (let i = 0; i < M; i++) this.i.push(last + i, last + ((i + 1) % M), hub)
    const A = place(cx, cy, 0),
      B = place(cx, cy, 0.1),
      d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]],
      votes = []
    for (let i = 0; i + 1 < M; i += 2) votes.push([fan + i * 3, d])
    return this.finish(v0, i0, votes)
  }
  // Loops of equal length, joined one after another. Each loop is a list of
  // points plus its own rim, arris, shade and moss.
  loops(list, { c, seed = this.r(), kind = 2, ao = 1, moss = 0, cap = null, closed = true, out }) {
    const col = hue(c),
      v0 = this.size,
      i0 = this.i.length,
      M = list[0].pts.length,
      E = closed ? M : M - 1
    for (const l of list)
      for (const p of l.pts)
        this.vert(
          p,
          col,
          seed,
          l.rim ?? 1,
          l.arris ?? 0,
          (l.ao ?? 1) * value(ao, p, l),
          value(moss, p, l),
          l.kind ?? kind
        )
    for (let l = 1; l < list.length; l++)
      for (let i = 0; i < E; i++) {
        const a = v0 + (l - 1) * M + i,
          e = v0 + (l - 1) * M + ((i + 1) % M)
        this.i.push(a, e, e + M, a, e + M, a + M)
      }
    if (cap) {
      const o = list[list.length - 1],
        hub = this.vert(cap, col, seed, 1.5, 0, value(ao, cap, o), value(moss, cap, o), kind),
        last = v0 + (list.length - 1) * M
      for (let i = 0; i < E; i++) this.i.push(last + i, last + ((i + 1) % M), hub)
    }
    // out(p) gives the outward direction near any point.
    const votes = []
    for (let i = i0; i < this.i.length; i += 6 * 3) {
      const v = this.i[i] * 3
      votes.push([i, out([this.p[v], this.p[v + 1], this.p[v + 2]], Math.floor((i - i0) / 6 / E))])
    }
    return this.finish(v0, i0, votes)
  }
  // Packed earth and lime behind the stones. Rows of points, seen in joints.
  sheet(rows, { c = 0x5b4c38, ao = 0.55, moss = 0.12, out, kind = kinds.joint, rim = 0, seed = this.r() }) {
    const col = hue(c),
      v0 = this.size,
      i0 = this.i.length,
      w = rows[0].length
    for (const row of rows)
      for (const p of row) this.vert(p, col, seed, rim, 0, value(ao, p), value(moss, p), kind)
    for (let j = 1; j < rows.length; j++)
      for (let i = 1; i < w; i++) {
        const e = v0 + j * w + i
        this.i.push(e - w - 1, e - w, e, e - w - 1, e, e - 1)
      }
    const votes = []
    for (let i = i0; i < this.i.length; i += 6) {
      const v = this.i[i] * 3
      votes.push([i, out([this.p[v], this.p[v + 1], this.p[v + 2]])])
    }
    return this.finish(v0, i0, votes)
  }
  // A pillow of moss that sits in a corner or on a ledge.
  // slope lets it lie on the falling curb instead of sticking out of it.
  cushion(x, y, z, a, h, { b = a, turn = 0, ao = 0.95, m = 9, slope = 0 } = {}) {
    const col = hue(0x7c8a38),
      seed = this.r(),
      v0 = this.size,
      i0 = this.i.length,
      cs = Math.cos(turn),
      sn = Math.sin(turn)
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < m; i++) {
        const t = ((i + j * 0.5) / m) * tau,
          w = [1.05, 0.84, 0.46][j],
          g = 0.45 + 1.1 * noise(Math.cos(t) * 2.3 + x * 3, j * 0.4, Math.sin(t) * 2.3 + z * 3),
          u = Math.cos(t) * a * w * g,
          v = Math.sin(t) * b * w * g
        this.vert(
          [
            x + cs * u - sn * v,
            y + h * [-0.4, 0.5, 0.9][j] * (0.75 + 0.45 * g) + slope * (sn * u + cs * v),
            z + sn * u + cs * v
          ],
          col,
          seed,
          1,
          0,
          ao * [0.6, 0.9, 1][j],
          1,
          kinds.moss
        )
      }
    const top = this.vert([x, y + h, z], col, seed, 1, 0, ao, 1, kinds.moss)
    for (let i = 0; i < m; i++) {
      const e = (i + 1) % m
      for (let j = 0; j < 2; j++) {
        const p = v0 + j * m
        this.i.push(p + i, p + m + i, p + e, p + e, p + m + i, p + m + e)
      }
      this.i.push(v0 + 2 * m + i, top, v0 + 2 * m + e)
    }
    return this.finish(v0, i0)
  }
  blade(p, n, c, seed, s, t, flex, ao) {
    const k = this.vert(p, c, seed, s, t, ao, flex, kinds.leaf),
      l = Math.hypot(...n) || 1
    this.n[k * 3] = n[0] / l
    this.n[k * 3 + 1] = n[1] / l
    this.n[k * 3 + 2] = n[2] / l
    return k
  }
  // Bent grass. dir is the way it leans, drop lets it hang from a wall joint.
  tuft(
    x,
    y,
    z,
    {
      n = 7,
      len = 0.9,
      wide = 0.075,
      spread = 0.16,
      dir = 0,
      fan = 2.4,
      lean = 0.6,
      drop = 0.3,
      tones = [0x5a7834, 0xabba5c]
    } = {}
  ) {
    const r = this.r,
      lo = hue(tones[0]),
      hi = hue(tones[1])
    for (let k = 0; k < n; k++) {
      const yaw = dir + (r() - 0.5) * fan,
        L = len * (0.55 + 0.7 * r()),
        b = lean * (0.5 + r()),
        seed = r(),
        ux = Math.cos(yaw),
        uz = Math.sin(yaw),
        px = x + (r() - 0.5) * spread,
        pz = z + (r() - 0.5) * spread,
        w = wide * (0.7 + 0.6 * r()),
        h = this.size
      const at = (t, s) => {
        const f = L * b * t ** 1.35
        return [
          px + ux * f - uz * s,
          y - 0.04 + L * (t * (1 - 0.25 * b) - drop * b * t * t * 1.5),
          pz + uz * f + ux * s
        ]
      }
      for (const t of [0, 0.35, 0.7])
        for (const s of [-1, 1])
          this.blade(
            at(t, s * w * (1 - 0.75 * t * t)),
            [ux * 0.35 - uz * s * 0.3, 1, uz * 0.35 + ux * s * 0.3],
            lo.clone().lerp(hi, 0.1 + 0.8 * t),
            seed,
            s,
            t,
            L * 0.35 * t * t,
            0.55 + 0.45 * t
          )
      this.blade(at(1, 0), [ux * 0.35, 1, uz * 0.35], hi, seed, 0, 1, L * 0.35, 1)
      for (const q of [h, h + 2]) this.i.push(q, q + 1, q + 2, q + 1, q + 3, q + 2)
      this.i.push(h + 4, h + 5, h + 6)
    }
    return this
  }
  // A small wall fern with paired leaflets.
  fern(x, y, z, size, { n = 5, pairs = 7, dir = 0, fan = 2.7 } = {}) {
    const r = this.r,
      ramp = [hue(0x41682f), hue(0x7a9a3c), hue(0xbfca66)],
      tone = t => {
        const f = clamp(t) * 2,
          i = Math.min(1, Math.floor(f))
        return ramp[i].clone().lerp(ramp[i + 1], f - i)
      }
    for (let k = 0; k < n; k++) {
      const yaw = dir + ((k + 0.5) / n - 0.5) * fan + (r() - 0.5) * 0.3,
        L = size * (0.7 + 0.5 * r()),
        seed = r(),
        ux = Math.cos(yaw),
        uz = Math.sin(yaw),
        up = 0.62 + 0.4 * r()
      const at = t => [
        x + ux * L * (0.45 * t + 0.42 * t * t),
        y + L * up * (1.15 * t - 1.25 * t * t),
        z + uz * L * (0.45 * t + 0.42 * t * t)
      ]
      for (let j = 0; j < pairs; j++) {
        const t = mix(0.14, 0.97, j / (pairs - 1)),
          p = at(t),
          l = L * 0.3 * Math.sin(Math.PI * mix(0.2, 0.96, t)) ** 0.8 + 0.02 * size,
          w = L * 0.062 * (1.1 - 0.4 * t)
        for (const s of [-1, 1]) {
          const h = this.size,
            ax = [-uz * s * 0.92 + ux * 0.4, -0.12, ux * s * 0.92 + uz * 0.4],
            N = [-uz * s * 0.2, 1, ux * s * 0.2],
            f = L * 0.25 * t * t
          this.blade(p, N, tone(0.12 + 0.3 * t), seed, 0, t, f, 0.6 + 0.3 * t)
          for (const e of [-1, 1])
            this.blade(
              [
                p[0] + ax[0] * l * 0.45 + ux * w * e,
                p[1] + ax[1] * l * 0.45,
                p[2] + ax[2] * l * 0.45 + uz * w * e
              ],
              N,
              tone(0.35 + 0.35 * t),
              seed,
              e,
              t,
              f,
              0.75 + 0.2 * t
            )
          this.blade(
            [p[0] + ax[0] * l, p[1] + ax[1] * l - 0.1 * l, p[2] + ax[2] * l],
            N,
            tone(0.55 + 0.4 * t),
            seed,
            0,
            t,
            f,
            1
          )
          this.i.push(h, h + 1, h + 2, h + 1, h + 3, h + 2)
        }
      }
    }
    return this
  }
  // A fallen leaf that only opens in autumn: its centre is kept as colour.
  leaf(x, y, z, size, { lobes = 5 } = {}) {
    const seed = this.r(),
      turn = this.r() * tau,
      h = this.size,
      n = lobes * 2,
      c = { r: x, g: y, b: z },
      tilt = (this.r() - 0.5) * 0.5
    const put = (p, t) => {
      const k = this.vert(p, c, seed, t, 0, 1, 0, kinds.fallen)
      this.n[k * 3 + 1] = 1
      return k
    }
    put([x, y + 0.02, z], 0)
    for (let k = 0; k < n; k++) {
      const a = turn + (k / n) * tau,
        q = size * (k % 2 ? 0.42 : 0.82 + 0.25 * Math.cos((k / n) * tau))
      put(
        [
          x + Math.cos(a) * q,
          y + 0.02 + (k % 2 ? 0 : 0.05 * size) + tilt * 0.2 * q * Math.sin(a),
          z + Math.sin(a) * q
        ],
        k % 2 ? 0.45 : 1
      )
    }
    for (let k = 0; k < n; k++) this.i.push(h, h + 1 + ((k + 1) % n), h + 1 + k)
    return this
  }
  geometry() {
    const g = new T.BufferGeometry()
    for (const [k, a, w] of [
      ['position', this.p, 3],
      ['normal', this.n, 3],
      ['tone', this.t, 4],
      ['info', this.s, 4],
      ['kind', this.k, 1]
    ])
      g.setAttribute(k, new T.Float32BufferAttribute(a, w))
    g.setIndex(
      new T.BufferAttribute(this.size > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1)
    )
    return g
  }
}
