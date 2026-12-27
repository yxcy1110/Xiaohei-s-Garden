// A sparse spring grid fixed to the landscape. Texture addresses wrap,
// but every cell owns its signed world-space location. No stamping on
// redraw, no feedback from a display-frame-dependent mesh.
import { clamp, smooth, sat } from '#game/world/terrain/land.mjs'
export const turfSize = 256,
  turfPitch = 1 / 12,
  turfSpan = turfSize * turfPitch
const pitch = turfPitch,
  N = turfSize,
  M = N - 1,
  count = N * N
const cell = (x, z) => (x & M) + N * (z & M)
const FP = Float32Array,
  f32 = Math.fround
const stride = 12
// Covers the last bit of a power that was rounded up.
const slack = 1 + 1e-12
// state: grid-x/z, planar bend and velocity, crush and velocity,
// snow depth, maximum contact load and goal x/z for the next 60 Hz tick.
export class TurfField {
  constructor() {
    this.cells = new FP(count * stride)
    this.alive = new Uint8Array(count)
    this.active = new Uint16Array(count)
    this.data = new Uint8Array(count * 4)
    // The same bytes, for a stalk that bends beyond what they can say.
    this.paint = new Uint8ClampedArray(this.data.buffer)
    this.reset()
  }
  reset() {
    this.minU = this.minV = -Infinity
    this.maxU = this.maxV = Infinity
    this.alive.fill(0)
    this.cells.fill(0)
    this.n = 0
    this.data.fill(0)
    for (let i = 0; i < count; i++) this.data[i * 4] = this.data[i * 4 + 1] = 128
    this.dirty = true
  }
  save() {
    const values = new FP(this.n * stride)
    for (let i = 0; i < this.n; i++) {
      const k = this.active[i] * stride
      values.set(this.cells.subarray(k, k + stride), stride * i)
    }
    return values
  }
  restore(values) {
    this.reset()
    for (let i = 0; i < values.length; i += stride) {
      const j = cell(values[i], values[i + 1])
      this.active[this.n++] = j
      this.alive[j] = 1
      this.cells.set(values.subarray(i, i + stride), j * stride)
      this.encode(j)
    }
  }
  encode(j) {
    const k = j * stride,
      t = j * 4,
      s = this.cells,
      a = this.data
    a[t] = clamp(Math.round(128 + 117 * s[k + 2]), 0, 255)
    a[t + 1] = clamp(Math.round(128 + 117 * s[k + 3]), 0, 255)
    a[t + 2] = Math.round(255 * sat(s[k + 6]))
    a[t + 3] = Math.round(255 * sat(s[k + 8]))
  }
  // The second gate, a distant toy or falling snow can be farther
  // away than a whole tile. Clip before wrapping, so those cells can
  // never replace fresh paw prints on the other side of the kitten.
  center(x, z) {
    const half = turfSpan * 0.496
    this.minU = Math.ceil((x - half) / pitch)
    this.maxU = Math.floor((x + half) / pitch)
    this.minV = Math.ceil((z - half) / pitch)
    this.maxV = Math.floor((z + half) / pitch)
  }
  stamp(x, z, r, pressure, dx, dz, sole = 0) {
    if (pressure <= 0.0005) return
    const f = this.cells
    const x0 = Math.max(this.minU, Math.ceil((x - r) / pitch)),
      x1 = Math.min(this.maxU, Math.floor((x + r) / pitch)),
      z0 = Math.max(this.minV, Math.ceil((z - r) / pitch)),
      z1 = Math.min(this.maxV, Math.floor((z + r) / pitch))
    // Also leaves with a place that is no number.
    if (!(x1 >= x0 && z1 >= z0)) return
    // Whole numbers for the engine: a corner at -0 would have it count in
    // floating point. The cell itself goes on to hold that -0, as saves do.
    const u0 = x0 | 0,
      u1 = x1 | 0,
      v0 = z0 | 0,
      v1 = z1 | 0
    for (let v = v0; v <= v1; v++)
      for (let u = u0; u <= u1; u++) {
        const a = (u * pitch - x) / r,
          b = (v * pitch - z) / r,
          r2 = a * a + b * b
        if (r2 >= 1) continue
        const j = cell(u, v),
          k = j * stride
        if (!this.alive[j]) {
          this.active[this.n++] = j
          this.alive[j] = 1
        }
        if (f[k] !== u || f[k + 1] !== v) {
          f.fill(0, k, k + stride)
          f[k] = u === u0 ? x0 : u
          f[k + 1] = v === v0 ? z0 : v
        }
        // The power only makes a number below one smaller. Where even the bare
        // number is under the load already there, it need not be worked out.
        if (pressure * (1 - r2) * slack > f[k + 9]) {
          const w = pressure * (1 - r2) ** 1.13
          if (w > f[k + 9]) {
            f[k + 9] = w
            f[k + 10] = w * (2.48 * a + dx)
            f[k + 11] = w * (2.48 * b + dz)
          }
        }
        if (sole) f[k + 8] = Math.max(f[k + 8], sole * smooth(1, 0.26, r2))
      }
  }
  advance(cx, cz, snow = 0) {
    if (!this.n) return
    this.dirty = true
    const { cells: s, active, alive, paint, n } = this,
      reach = turfSpan * 0.496,
      melt = snow > 0.12 ? 0.00093 : 0.069
    let end = 0
    for (let a = 0; a < n; a++) {
      const j = active[a],
        k = j * stride,
        t = j * 4
      const nearby = Math.abs(s[k] * pitch - cx) < reach && Math.abs(s[k + 1] * pitch - cz) < reach
      const weight = s[k + 9]
      // The elastic response away from a contact has a small overshoot.
      // A loaded stalk bends quickly but is never teleport-rotated.
      // A paw leaving a cell should not pull that cell upright behind it.
      // Loading bends the stem quickly. On unloading the fibre relaxes
      // under its own spring, including the lighter trailing edge of a pad.
      const px = s[k + 2],
        pz = s[k + 3],
        down = s[k + 6]
      const loading = weight > down - 0.024 && weight > 0.0001
      const f = loading ? 15.14 : 1.31,
        d = loading ? 0.371 : 0.824
      // The new speed goes on at full precision. Everything else is read back
      // from the cell, where it has been rounded.
      const vx = s[k + 4] * d + (s[k + 10] - px) * f
      const vz = s[k + 5] * d + (s[k + 11] - pz) * f
      const vc = s[k + 7] * (loading ? 0.341 : 0.701) + (weight - down) * (loading ? 14.6 : 0.786)
      const x = px + vx / 60,
        z = pz + vz / 60
      const press = Math.max(0, down + vc / 60)
      const depth = f32(Math.max(0, s[k + 8] - melt))
      if (
        nearby &&
        (depth > 0.002 ||
          press + Math.abs(x) + Math.abs(z) + 0.051 * (Math.abs(vx) + Math.abs(vz) + Math.abs(vc)) > 0.003)
      ) {
        active[end++] = j
        s[k + 2] = x
        s[k + 3] = z
        s[k + 4] = vx
        s[k + 5] = vz
        s[k + 6] = press
        s[k + 7] = vc
        s[k + 8] = depth
        s[k + 9] = s[k + 10] = s[k + 11] = 0
        // As in encode(): cutting off after adding a half rounds, the array clips.
        paint[t] = (128 + 117 * f32(x) + 0.5) | 0
        paint[t + 1] = (128 + 117 * f32(z) + 0.5) | 0
        paint[t + 2] = (255 * f32(press) + 0.5) | 0
        paint[t + 3] = (255 * depth + 0.5) | 0
      } else {
        alive[j] = 0
        for (let i = k; i < k + stride; i++) s[i] = 0
        paint[t] = paint[t + 1] = 128
        paint[t + 2] = paint[t + 3] = 0
      }
    }
    this.n = end
  }
  read(x, z) {
    const u = Math.round(x / pitch),
      v = Math.round(z / pitch),
      k = cell(u, v) * stride,
      f = this.cells
    return f[k] === u && f[k + 1] === v ? [f[k + 2], f[k + 3], f[k + 6], f[k + 8]] : [0, 0, 0, 0]
  }
}
