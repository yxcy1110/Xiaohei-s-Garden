// A damped shallow wave equation in a rolling world-space window.
// Cells on land reflect their neighbour. A sponge absorbs waves at
// the outer edge of the simulated patch so it can move with the cat.
//
// Still water costs nothing: every row knows the stretch that moves, and a
// step only visits that stretch and its neighbours. Whatever lies outside is
// zero, stays zero, and is drawn as zero already. The operations and their
// order are those of the full sweep, so the bits are the same.
import { waveBed, water, clamp, smooth, blocks, deckHeight } from '#game/world/terrain/terrain.mjs'
export const waveSize = 128,
  wavePitch = 0.178,
  waveSpan = waveSize * wavePitch
const N = waveSize,
  H = N / 2,
  M = N - 1,
  n = N * N,
  step = wavePitch
// Rounding may leave -0. "| 0" below keeps cells whole numbers for the engine
// too: with a single -0 it would go on to address the arrays in floating point.
const at = (x, z) => (x & M) + N * (z & M)
const FP = Float32Array,
  f32 = Math.fround
const none = 1 << 30
// The highest and the lowest water, as the arrays hold them.
const high = f32(0.147),
  low = f32(-0.151)
// How much the sponge takes, by the distance from the middle of the window.
const edges = Array.from({ length: H + 1 }, (_, d) => clamp((d - 51) / 12, 0, 1)),
  sponge = Float64Array.from(edges, e => 0.35 * e),
  rim = edges.findIndex(e => e >= 0.99)

// The bed never changes, and working out one cell of it takes far longer than
// moving the water in it. Cells once worked out are kept in tiles of the world,
// shared by every field. NaN marks what nobody has asked for yet.
const T = 32,
  tiles = new Map(),
  most = 640
function tileAt(x, z) {
  const key = (x >> 5) * 65536 + (z >> 5)
  let tile = tiles.get(key)
  if (!tile) {
    // The garden needs 243. More can only come from a damaged bookmark.
    if (tiles.size >= most) tiles.clear()
    tiles.set(key, (tile = new FP(T * T).fill(NaN)))
  }
  return tile
}
function bed(x, z) {
  const u = x * step,
    w = z * step
  let depth = water - waveBed(u, w)
  if (depth > 0 && blocks(u, w) > water && deckHeight(u, w) === -Infinity) depth = 0
  return depth > 0.004 ? 0.26 + 0.74 * smooth(0, 0.71, depth) : 0
}
// One row from x0 to x1, both included. Returns how many cells were new.
function survey(z, x0, x1, out, row) {
  let fresh = 0
  for (let x = x0; x <= x1;) {
    const tile = tileAt(x, z),
      base = T * (z & (T - 1)),
      end = Math.min(x1, x | (T - 1))
    for (; x <= end; x++) {
      const k = base + (x & (T - 1))
      if (tile[k] !== tile[k]) {
        tile[k] = bed(x, z)
        fresh++
      }
      if (out) out[row + (x & M)] = tile[k]
    }
  }
  return fresh
}
export class WaveField {
  constructor() {
    this.v = new FP(n)
    this.h = new FP(n)
    this.foam = new FP(n)
    this.material = new FP(n)
    // 15 in open water. A bit is missing where the bank stands on that side.
    this.open = new Uint8Array(n)
    this.tex = new Uint8Array(4 * n)
    // First and last moving cell of each row, as world cells. A row keeps its
    // place in the arrays, lo > hi says it is still.
    this.lo = new Int32Array(N)
    this.hi = new Int32Array(N)
    this.from = new Int32Array(N)
    this.to = new Int32Array(N)
    this.scout = { x: 0, z: 0, row: 0, left: 0 }
    this.reset()
  }
  reset() {
    this.v.fill(0)
    this.h.fill(0)
    this.foam.fill(0)
    this.material.fill(0)
    this.open.fill(0)
    this.tex.fill(0)
    for (let i = 0; i < n; i++) this.tex[i * 4] = this.tex[i * 4 + 3] = 128
    this.lo.fill(none)
    this.hi.fill(-none)
    this.cx = this.cz = 0
    this.ready = false
    this.dirty = true
    this.live = 0
  }
  save() {
    const { h, v, foam } = this
    let size = 0
    if (this.ready) for (let i = 0; i < n; i++) if (h[i] || v[i] || foam[i]) size++
    const points = new Uint16Array(size),
      values = new FP(3 * size)
    if (size)
      for (let i = 0, j = 0; i < n; i++) {
        if (!(h[i] || v[i] || foam[i])) continue
        points[j] = i
        values[3 * j] = h[i]
        values[3 * j + 1] = v[i]
        values[3 * j + 2] = foam[i]
        j++
      }
    return { points, values, cx: this.cx, cz: this.cz, live: this.live, ready: this.ready }
  }
  restore(q) {
    this.reset()
    if (!q.ready) return
    this.center(q.cx * step, q.cz * step)
    this.live = q.live
    for (let i = 0; i < q.points.length; i++) {
      const j = q.points[i]
      this.h[j] = q.values[3 * i]
      this.v[j] = q.values[3 * i + 1]
      this.foam[j] = q.values[3 * i + 2]
      this.encode(j)
    }
    // Replay may lay an older picture over this one. The next step draws all of it.
    this.lo.fill(this.cx - H)
    this.hi.fill(this.cx + H - 1)
  }
  center(x, z) {
    const X = Math.round(x / step),
      Z = Math.round(z / step),
      dx = X - this.cx,
      dz = Z - this.cz
    if (this.ready && Math.abs(dx) < 3 && Math.abs(dz) < 3) return
    const init = !this.ready || Math.abs(dx) >= N || Math.abs(dz) >= N,
      { lo, hi } = this,
      x0 = (X - H) | 0,
      x1 = x0 + N - 1,
      z0 = (Z - H) | 0
    for (let z = z0; z < z0 + N; z++) {
      const prior = z - z0 - H + dz,
        r = z & M
      if (init || prior < -H || prior >= H) {
        this.claim(z, x0, x1)
        lo[r] = none
        hi[r] = -none
      } else {
        if (dx > 0) this.claim(z, (x1 + 1 - dx) | 0, x1)
        else if (dx < 0) this.claim(z, x0, (x0 - 1 - dx) | 0)
        if (lo[r] < x0) lo[r] = x0
        if (hi[r] > x1) hi[r] = x1
      }
    }
    this.cx = X
    this.cz = Z
    this.ready = true
    this.dirty = true
    this.sound()
  }
  // Which neighbours are water, for the whole window: a glance per cell.
  sound() {
    const { material: m, open } = this
    for (let s = 0; s < N; s++) {
      const row = N * s,
        up = N * ((s - 1) & M),
        down = N * ((s + 1) & M)
      for (let k = 0; k < N; k++)
        open[row + k] =
          (m[row + ((k - 1) & M)] ? 1 : 0) |
          (m[row + ((k + 1) & M)] ? 2 : 0) |
          (m[up + k] ? 4 : 0) |
          (m[down + k] ? 8 : 0)
    }
  }
  // New ground under the window: its bed, and calm water on it.
  claim(z, x0, x1) {
    const row = N * (z & M),
      { h, v, foam, tex } = this
    survey(z, x0, x1, this.material, row)
    for (let x = x0; x <= x1; x++) {
      const i = row + (x & M),
        k = 4 * i
      v[i] = h[i] = foam[i] = 0
      tex[k] = tex[k + 3] = 128
      tex[k + 1] = tex[k + 2] = 0
    }
  }
  // On the way to the water, a few rows of the bed at a time. The first window
  // used to be worked out within one step, long enough to miss a picture.
  // Only fills the tiles: no state, nothing to save.
  approach(x, z) {
    const q = this.scout,
      X = Math.round(x / step) | 0,
      Z = Math.round(z / step) | 0
    if (Math.abs(X - q.x) > 2 || Math.abs(Z - q.z) > 2 || !tiles.size) {
      q.x = X
      q.z = Z
      q.left = N
    }
    for (let budget = 384, rows = 32; q.left && budget > 0 && rows; rows--) {
      // The world row in the window around q.z that shares this address.
      const w = q.z - H + ((q.row - q.z + H) & M)
      budget -= survey(w, q.x - H, q.x + H - 1)
      q.row = (q.row + 1) & M
      q.left--
    }
  }
  encode(i) {
    const k = i * 4,
      t = this.tex
    const cell = clamp(128 + 715 * this.h[i], 0, 255)
    t[k] = Math.round(cell)
    t[k + 3] = Math.round(128 + 248 * (cell - t[k]))
    t[k + 1] = Math.round(Math.min(255, 255 * this.foam[i]))
    t[k + 2] = Math.round(Math.min(255, 90 * Math.abs(this.v[i])))
  }
  impact(x, z, r, vy, froth = 0) {
    if (!this.ready || !(r > 0) || !Number.isFinite(x + z + vy)) return
    const { v, foam, material, lo, hi } = this,
      reach = H - 3,
      z0 = Math.max(Math.ceil((z - r) / step), this.cz - reach) | 0,
      z1 = Math.floor(Math.min((z + r) / step, this.cz + reach)) | 0,
      x0 = Math.max(Math.ceil((x - r) / step), this.cx - reach) | 0,
      x1 = Math.floor(Math.min((x + r) / step, this.cx + reach)) | 0
    for (let b = z0; b <= z1; b++) {
      const s = b & M,
        row = N * s
      for (let a = x0; a <= x1; a++) {
        const j = row + (a & M)
        if (!material[j]) continue
        const q = ((a * step - x) ** 2 + (b * step - z) ** 2) / (r * r)
        if (q >= 1) continue
        // The displaced water forms a raised rim around the depression.
        const weight = (1 - q) ** 2
        v[j] = clamp(v[j] + vy * weight * (1 - 4 * q), -2.43, 2.43)
        foam[j] = Math.min(1, foam[j] + froth * weight)
        if (a < lo[s]) lo[s] = a
        if (a > hi[s]) hi[s] = a
        this.live = 188
      }
    }
  }
  advance() {
    if (!this.ready || !this.live) return
    this.push()
    this.live--
    this.lift()
    this.dirty = true
  }
  // dt=1/60, maximum wave speed 4.9 units/s. The 2D CFL number
  // is 0.46. Update all velocities before committing any heights.
  push() {
    const { h, v, material: m, open, lo, hi, from, to } = this,
      cx = this.cx | 0,
      cz = this.cz | 0,
      x0 = cx - H,
      x1 = cx + H - 1
    for (let b = -H; b < H; b++) {
      const z = cz + b,
        s = z & M,
        above = (z - 1) & M,
        below = (z + 1) & M,
        first = Math.max(x0, Math.min(lo[s] - 1, lo[above], lo[below])),
        last = Math.min(x1, Math.max(hi[s] + 1, hi[above], hi[below]))
      from[s] = first
      to[s] = last
      const row = N * s,
        up = N * above,
        down = N * below,
        far = Math.abs(b)
      for (let x = first; x <= last; x++) {
        const k = x & M,
          i = row + k,
          c = m[i]
        if (!c) continue
        const w = h[i],
          l = h[row + ((x - 1) & M)] - w,
          r = h[row + ((x + 1) & M)] - w,
          u = h[up + k] - w,
          d = h[down + k] - w,
          q = open[i]
        const lap =
          q === 15 ? l + r + u + d : (q & 1 ? l : 0) + (q & 2 ? r : 0) + (q & 4 ? u : 0) + (q & 8 ? d : 0)
        const side = x < cx ? cx - x : x - cx,
          off = side > far ? side : far
        v[i] = off >= rim ? 0 : (v[i] + c * 12.61 * lap - 0.069 * w) * (0.957 + 0.019 * c - sponge[off])
      }
    }
  }
  // Heights, foam and their picture, and how far the motion reaches now.
  lift() {
    const { h, v, foam, material: m, tex, lo, hi, from, to, live } = this
    let energy = 0
    for (let s = 0; s < N; s++) {
      const first = from[s],
        last = to[s]
      let left = none,
        right = -none
      // In the order of the arrays, so the sum of the energy rounds alike.
      const turn = (last | M) + 1 - N
      for (let part = 0; part < 2; part++) {
        const a = part ? first : Math.max(first, turn),
          e = part ? Math.min(last, turn - 1) : last
        for (let x = a; x <= e; x++) {
          const i = N * s + (x & M)
          if (!m[i]) continue
          let w = v[i],
            y = h[i] + w / 60
          y = y > 0.147 ? high : y < -0.151 ? low : f32(y)
          if (y > 0.146 || y < -0.146) w = f32(w * 0.72)
          let f = foam[i] * 0.933 - 0.001 + (y > 0.058 ? (y - 0.058) * 0.62 : 0)
          f = f > 0 ? f32(f) : 0
          if (!live) y = w = f = 0
          else if (y < 0.000004 && y > -0.000004 && w < 0.000081 && w > -0.000081) y = w = 0
          h[i] = y
          v[i] = w
          foam[i] = f
          if (y || w || f) {
            if (x < left) left = x
            if (x > right) right = x
          }
          energy += y * y + w * w * 0.0006
          // As in encode(). None of these is negative, so cutting off after
          // adding a half rounds them; heights stay well inside the range.
          const k = 4 * i,
            cell = 128 + 715 * y,
            whole = (cell + 0.5) | 0,
            fast = 90 * Math.abs(w)
          tex[k] = whole
          tex[k + 1] = f > 1 ? 255 : (255 * f + 0.5) | 0
          tex[k + 2] = fast > 255 ? 255 : (fast + 0.5) | 0
          tex[k + 3] = (128 + 248 * (cell - whole) + 0.5) | 0
        }
      }
      lo[s] = left
      hi[s] = right
    }
    this.energy = energy
  }
  read(x, z) {
    const a = x / step,
      b = z / step
    if (!this.ready || Math.abs(a - this.cx) >= H - 2 || Math.abs(b - this.cz) >= H - 2) return 0
    const i = Math.floor(a),
      j = Math.floor(b),
      dx = a - i,
      dz = b - j,
      h = this.h
    return (
      (1 - dz) * ((1 - dx) * h[at(i, j)] + dx * h[at(i + 1, j)]) +
      dz * ((1 - dx) * h[at(i, j + 1)] + dx * h[at(i + 1, j + 1)])
    )
  }
}
