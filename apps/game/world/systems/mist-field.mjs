// How the low fog is pushed about. A flat, incompressible flow on a coarse
// window around the kitten: bodies drag and part the air, the wind carries it
// off, and the gap fills in again from its edges. The drawn fog only reads
// `data`. Stable backtracing after Stam, a few relaxed sweeps for pressure.
//
//  const mist=new MistField()
//  mist.center(x,z)                      once per 60 Hz step, rig units
//  mist.stir(x,z,radius,vx,vz,share)     a body in the fog, 60 Hz
//  mist.advance(air)                     30 Hz
//
// No randomness and no display time: the same steps leave the same fog.
// Pressure and wind, the expensive part, are in mist-flow.mjs.
import { K } from '#game/world/terrain/units.mjs'
import { airPace } from '#game/world/systems/weather.mjs'
import { carry, cells, pitch, settle, tint } from '#game/world/systems/mist-flow.mjs'
export const mistSize = cells,
  mistPitch = pitch,
  mistSpan = mistSize * mistPitch
// Art units the fog travels per unit of wind travel. The drawn wisps use the
// same number, so a trail stays in the wisps it was cut into.
export const mistDrift = 1.7
const N = mistSize,
  M = N - 1,
  half = N / 2,
  count = N * N,
  h = mistPitch,
  edge = 3
const f32 = Math.fround
// Layers: share cleared (below zero: piled up), velocity, displacement of
// the wisps, pressure of the last step as a warm start.
const layers = ['gap', 'u', 'v', 'sx', 'sz', 'p']
// Chest, hips, four paws and a friend between two pictures.
const room = 8
export class MistField {
  constructor() {
    for (const k of layers) this[k] = new Float32Array(count)
    this.data = new Uint8Array(count * 4)
    // The same bytes, clipping numbers that lie beyond black or white. Cutting
    // off after adding a half is Math.round() for all that is not clipped.
    this.paint = new Uint8ClampedArray(this.data.buffer)
    this.wait = new Int32Array(room * 4)
    this.reset()
  }
  reset() {
    this.cu = this.cv = 0
    this.clear()
  }
  clear() {
    this.live = false
    this.box = null
    this.waiting = 0
    for (const k of layers) this[k].fill(0)
    const a = this.data
    a.fill(128)
    for (let t = 3; t < a.length; t += 4) a[t] = 0
    this.dirty = true
  }
  encode(k) {
    const a = this.paint,
      t = k * 4
    a[t] = (128 + 110 * this.gap[k] + 0.5) | 0
    a[t + 1] = (128 + 50 * this.sx[k] + 0.5) | 0
    a[t + 2] = (128 + 50 * this.sz[k] + 0.5) | 0
    a[t + 3] = tint(this.u[k], this.v[k])
  }
  wipe(k) {
    const a = this.data,
      t = k * 4
    this.gap[k] = this.u[k] = this.v[k] = this.sx[k] = this.sz[k] = this.p[k] = 0
    a[t] = a[t + 1] = a[t + 2] = 128
    a[t + 3] = 0
  }
  // The window follows the kitten cell by cell. Whatever it leaves behind is
  // gone, so an address can never show the fog of another place.
  center(x, z) {
    const cu = Math.round(x / h),
      cv = Math.round(z / h),
      du = cu - this.cu,
      dv = cv - this.cv
    if (!du && !dv) return
    this.cu = cu
    this.cv = cv
    if (!this.live) return
    if (Math.abs(du) >= N || Math.abs(dv) >= N) return this.clear()
    for (let s = 0; s < Math.abs(du); s++) {
      const i = (du > 0 ? cu + half - 1 - s : cu - half + s) & M
      for (let k = i; k < count; k += N) this.wipe(k)
    }
    for (let s = 0; s < Math.abs(dv); s++) {
      const j = N * ((dv > 0 ? cv + half - 1 - s : cv - half + s) & M)
      for (let k = j; k < j + N; k++) this.wipe(k)
    }
    this.box = this.trim(this.box)
    this.dirty = true
  }
  // Cells of the window, with an empty rim that keeps the wrap harmless.
  trim(b) {
    if (!b) return null
    const c = [
      Math.max(b[0], this.cu - half + edge),
      Math.min(b[1], this.cu + half - 1 - edge),
      Math.max(b[2], this.cv - half + edge),
      Math.min(b[3], this.cv + half - 1 - edge)
    ]
    return c[0] <= c[1] && c[2] <= c[3] ? c : null
  }
  // `later`: more follows within the same step. The caller ends it with either
  // advance() or show(), so a cell under several bodies is only drawn once.
  stir(x, z, r, vx = 0, vz = 0, share = 1, later = false) {
    if (share <= 0.001) return
    const R = r * 2.1,
      b = this.trim([
        Math.ceil((x - R) / h),
        Math.floor((x + R) / h),
        Math.ceil((z - R) / h),
        Math.floor((z + R) / h)
      ])
    if (!b) return
    const speed = Math.hypot(vx, vz),
      pace = Math.min(1, speed / 1.7),
      // A sitting body only keeps a small hollow open.
      clear = share * (1 - Math.exp(-(0.75 + 8.5 * pace) / 60)),
      drag = share * (1 - Math.exp(-(2 + 22 * pace) / 60)),
      push = 0.12 + 0.62 * speed,
      fx = speed > 0.02 ? vx / speed : 0,
      fz = speed > 0.02 ? vz / speed : 0,
      ux = 0.62 * vx,
      uz = 0.62 * vz
    // Whole numbers for the engine as well, see mist-flow.mjs.
    const { gap, u, v } = this,
      i0 = b[0] | 0,
      i1 = b[1] | 0,
      j0 = b[2] | 0,
      j1 = b[3] | 0
    for (let j = j0; j <= j1; j++) {
      const row = N * (j & M),
        dz = (j * h - z) / r
      for (let i = i0; i <= i1; i++) {
        const dx = (i * h - x) / r
        // The corners of the square are out of reach by any measure.
        if (dx * dx + dz * dz > 4.4101) continue
        const q = Math.hypot(dx, dz)
        if (q > 2.1) continue
        const k = row + (i & M),
          core = Math.exp(-1.5 * q * q),
          rim = Math.exp(-(((q - 1.42) / 0.34) ** 2)),
          nx = q > 0.05 ? dx / q : 0,
          nz = q > 0.05 ? dz / q : 0,
          ahead = 0.55 + 0.45 * (nx * fx + nz * fz)
        const g = f32(gap[k] + (1 - gap[k]) * core * clear)
        // What makes way is heaped up beside the flanks and before the chest.
        gap[k] = Math.max(-0.75, g - 0.5 * rim * clear * pace * ahead)
        const w = drag * Math.min(1, core + 0.55 * rim)
        u[k] += (ux * core + nx * push - u[k]) * w
        v[k] += (uz * core + nz * push - v[k]) * w
      }
    }
    // Drawn at once, so a bookmark taken between two steps looks the same.
    if (!later) this.draw(i0, i1, j0, j1)
    else this.queue(i0, i1, j0, j1)
    this.dirty = true
    const a = this.box
    if (a) {
      a[0] = Math.min(a[0], i0)
      a[1] = Math.max(a[1], i1)
      a[2] = Math.min(a[2], j0)
      a[3] = Math.max(a[3], j1)
    } else this.box = b
    this.live = true
  }
  // Paws are mostly under the chest. Where one box around two of them is no
  // larger than both, they are drawn as one.
  queue(i0, i1, j0, j1) {
    const { wait } = this,
      area = (a, b, c, d) => (b - a + 1) * (d - c + 1),
      own = area(i0, i1, j0, j1)
    for (let t = 0; t < 4 * this.waiting; t += 4) {
      const a = Math.min(i0, wait[t]),
        b = Math.max(i1, wait[t + 1]),
        c = Math.min(j0, wait[t + 2]),
        d = Math.max(j1, wait[t + 3])
      if (area(a, b, c, d) > own + area(wait[t], wait[t + 1], wait[t + 2], wait[t + 3])) continue
      wait[t] = a
      wait[t + 1] = b
      wait[t + 2] = c
      wait[t + 3] = d
      return
    }
    if (this.waiting === room) this.show()
    const t = 4 * this.waiting++
    wait[t] = i0
    wait[t + 1] = i1
    wait[t + 2] = j0
    wait[t + 3] = j1
  }
  draw(i0, i1, j0, j1) {
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.encode(N * (j & M) + (i & M))
  }
  // Everything stirred since the last picture, where no advance() follows.
  show() {
    const { wait } = this
    for (let n = 0; n < this.waiting; n++)
      this.draw(wait[4 * n], wait[4 * n + 1], wait[4 * n + 2], wait[4 * n + 3])
    this.waiting = 0
  }
  settle(b) {
    settle(this, b)
  }
  advance(air) {
    if (!this.live) return
    const b = this.box && this.trim([this.box[0] - 3, this.box[1] + 3, this.box[2] - 3, this.box[3] + 3])
    if (!b) {
      this.live = false
      this.box = null
      return
    }
    this.settle(b)
    const pace = (airPace(air.wind) * mistDrift) / K
    this.box = carry(this, b, air.windX * pace, air.windZ * pace)
    // The whole box is drawn anew, with whatever was stirred in it.
    this.waiting = 0
    this.live = !!this.box
    if (!this.live) this.p.fill(0)
    this.dirty = true
  }
  read(x, z) {
    const i = Math.round(x / h),
      j = Math.round(z / h)
    if (Math.abs(i - this.cu) >= half || Math.abs(j - this.cv) >= half)
      return { gap: 0, u: 0, v: 0, sx: 0, sz: 0 }
    const k = (i & M) + N * (j & M)
    return { gap: this.gap[k], u: this.u[k], v: this.v[k], sx: this.sx[k], sz: this.sz[k] }
  }
  // Only disturbed cells are kept. Calm fog costs a bookmark nothing.
  save() {
    if (!this.live) return { at: [this.cu, this.cv], cells: null }
    const { gap, u, v, sx, sz, p } = this,
      kept = k => gap[k] !== 0 || u[k] !== 0 || v[k] !== 0 || sx[k] !== 0 || sz[k] !== 0 || p[k] !== 0
    let size = 0
    for (let k = 0; k < count; k++) if (kept(k)) size++
    const cells = new Float32Array(size * (layers.length + 1))
    for (let k = 0, i = 0; k < count; k++) {
      if (!kept(k)) continue
      cells[i++] = k
      cells[i++] = gap[k]
      cells[i++] = u[k]
      cells[i++] = v[k]
      cells[i++] = sx[k]
      cells[i++] = sz[k]
      cells[i++] = p[k]
    }
    return { at: [this.cu, this.cv], box: this.box && [...this.box], cells }
  }
  restore(state) {
    this.reset()
    if (!state) return
    ;[this.cu, this.cv] = state.at
    const { cells } = state
    if (!cells) return
    const { gap, u, v, sx, sz, p } = this
    for (let i = 0; i < cells.length; i += layers.length + 1) {
      const k = cells[i]
      gap[k] = cells[i + 1]
      u[k] = cells[i + 2]
      v[k] = cells[i + 3]
      sx[k] = cells[i + 4]
      sz[k] = cells[i + 5]
      p[k] = cells[i + 6]
      this.encode(k)
    }
    this.box = state.box && [...state.box]
    this.live = true
    this.dirty = true
  }
}
