// Shore ice. Three parts make the picture, and only two of them move:
//   lie    fixed map, how readily a spot freezes: shallow, slow, sheltered
//   frost  one number, the cold the pond has stored so far (0..1)
//   open   sparse map, ice that the kitten or a warm nose has broken
// Thickness follows from them, so the margin grows from the bank outwards,
// thin at its edge, and draws back the same way in a thaw. The deep middle,
// the berth of the boat and the mouth of the spring never close.
// Runs at 60 Hz without WebGL. Lengths of the calls are rig units.
import { earth, water as level, bridgeX } from '#game/world/terrain/land.mjs'
import { nearShore, farShore, pond } from '#game/world/terrain/valley.mjs'
import { currentAt } from '#game/world/water/current.mjs'
import { hullDiscs } from '#game/world/water/hull-profile.mjs'
import { clamp, smooth, height, water } from '#game/world/terrain/terrain.mjs'
import { K } from './surface.mjs'
export const nx = 160,
  nz = 80,
  x0 = -110,
  z0 = -64,
  pitch = 1.3 // drawing units; the whole pond is 208 by 104
const count = nx * nz,
  dt = 1 / 60
const noise = (x, z) =>
  0.5 +
  0.25 * Math.sin(x * 0.131 + 1.7 * Math.sin(z * 0.083)) +
  0.25 * Math.sin(z * 0.173 - x * 0.057 + 1.3 * Math.sin(x * 0.071 + 2))

// How readily a place freezes, 0 never .. 1 first of all.
export function readiness(x, z) {
  const s = pond(x, z)
  if (s > 1.4 || s < -13) return 0
  const depth = level - earth(x, z)
  if (depth > 2.4) return 0
  const [vx, vz] = currentAt(x, z),
    still = smooth(3.4, 1.0, Math.hypot(vx, vz)),
    shallow = smooth(1.75, 0.12, depth)
  // Tree and bank shade the near side; under the arch it is draughty.
  const near = Math.abs(nearShore(x) - z) < Math.abs(farShore(x) - z) ? 1 : 0.86
  let free =
    smooth(16, 30, Math.hypot(x - 88.3, z + 54.1)) * (0.7 + 0.3 * smooth(9, 17, Math.abs(x - bridgeX)))
  for (const [a, b, r] of hull) free = Math.min(free, smooth(r + 0.9, r + 4.2, Math.hypot(x - a, z - b)))
  return clamp(
    (0.36 + 0.64 * shallow) * (shallow > 0 ? 1 : 0) * still * near * (0.46 + 0.68 * noise(x, z)) * free,
    0,
    1
  )
}
const hull = hullDiscs()
let map
export function lieMap() {
  if (map) return map
  map = new Uint8Array(count)
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++)
      map[j * nx + i] = Math.round(255 * readiness(x0 + (i + 0.5) * pitch, z0 + (j + 0.5) * pitch))
  return map
}
// The frost a steady weather leads to. Snowy air is colder than a clear
// winter day; rain and a warm afternoon eat into it.
export function coldness(air) {
  return clamp((air.winter || 0) * (0.7 + 0.24 * (air.snow || 0) - 0.3 * (air.rain || 0)), 0, 1)
}
export const skin = 0.05 // thinner than this is open water
export class IceField {
  constructor() {
    this.open = new Float32Array(count)
    this.list = new Uint16Array(count)
    this.reset()
  }
  reset() {
    this.n = 0
    this.frost = 0
    this.thaw = 0 // rotten ice of a warm spell, 0..1
    this.used = 0
    this.open.fill(0)
    this.cracks = [] // latest breaks: { id, tick, x, z, amount }
    this.serial = 0
    this.fresh = 0
    this.version = (this.version || 0) + 1
  }
  prime(air) {
    this.reset()
    this.frost = coldness(air)
  }
  save() {
    const cells = this.list.slice(0, this.used)
    return {
      n: this.n,
      frost: this.frost,
      thaw: this.thaw,
      serial: this.serial,
      fresh: this.fresh,
      cracks: structuredClone(this.cracks),
      cells,
      values: Float32Array.from(cells, i => this.open[i])
    }
  }
  restore(data) {
    this.reset()
    if (!data) return
    for (const k of ['n', 'frost', 'thaw', 'serial', 'fresh']) this[k] = data[k]
    this.cracks = structuredClone(data.cracks)
    this.used = data.cells.length
    this.list.set(data.cells)
    data.cells.forEach((i, q) => (this.open[i] = data.values[q]))
    this.version++
  }
  // Thickness 0..1 at a place, broken ice counted as open.
  at(x, z) {
    if (this.frost < 0.02) return 0
    const u = (x * K - x0) / pitch - 0.5,
      v = (z * K - z0) / pitch - 0.5,
      i = Math.floor(u),
      j = Math.floor(v)
    if (i < 0 || j < 0 || i >= nx - 1 || j >= nz - 1) return 0
    const a = u - i,
      b = v - j,
      k = j * nx + i,
      lie = lieMap(),
      w00 = (1 - a) * (1 - b),
      w10 = a * (1 - b),
      w01 = (1 - a) * b,
      w11 = a * b
    const l = (lie[k] * w00 + lie[k + 1] * w10 + lie[k + nx] * w01 + lie[k + nx + 1] * w11) / 255,
      o = this.open
    const gone = o[k] * w00 + o[k + 1] * w10 + o[k + nx] * w01 + o[k + nx + 1] * w11
    return thickness(l, this.frost) * (1 - smooth(0.25, 0.8, gone))
  }
  // Break what lies within r of a place. Returns the ice that gave way.
  crush(x, z, r, amount = 1) {
    if (this.frost < 0.02) return 0
    const X = x * K,
      Z = z * K,
      R = r * K,
      lie = lieMap()
    let broke = 0
    const i0 = Math.max(0, Math.ceil((X - R - x0) / pitch - 0.5)),
      i1 = Math.min(nx - 1, Math.floor((X + R - x0) / pitch - 0.5)),
      j0 = Math.max(0, Math.ceil((Z - R - z0) / pitch - 0.5)),
      j1 = Math.min(nz - 1, Math.floor((Z + R - z0) / pitch - 0.5))
    let near = false
    for (let j = j0; j <= j1 && !near; j++)
      for (let i = i0; i <= i1 && !near; i++) near = thickness(lie[j * nx + i] / 255, this.frost) > 0.01
    if (!near) return 0
    // Bare cells at the margin open as well: between two cells the sheet is
    // blended, and a cell left out would keep half of its neighbour's ice.
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * nx + i,
          thick = thickness(lie[k] / 255, this.frost)
        const d = Math.hypot(x0 + (i + 0.5) * pitch - X, z0 + (j + 0.5) * pitch - Z) / R,
          w = amount * smooth(1, 0.62, d),
          old = this.open[k]
        if (w <= old + 0.004) continue
        if (!old) this.list[this.used++] = k
        this.open[k] = w
        this.version++
        // Keeping a hole open is silent, only fresh breaks count.
        if (w - old > 0.02) broke += thick * (w - old)
      }
    return broke
  }
  tick(air, cat) {
    this.n++
    const goal = coldness(air),
      old = this.frost
    if (goal > old) {
      // Ice insulates the water below it, so growth slows down as it goes.
      this.frost = Math.min(goal, old + (dt * 0.0165 * (0.3 + goal - old)) / (0.1 + old * 0.7))
      this.thaw = Math.max(0, this.thaw - dt * 0.2)
    } else if (goal < old) {
      this.frost = Math.max(
        goal,
        old - dt * (0.03 + 0.05 * (air.rain || 0)) * (0.4 + 0.6 * (1 - (air.winter || 0)))
      )
      this.thaw = Math.min(1, this.thaw + dt * 0.25 * (old - goal > 0.02 ? 1 : 0))
    }
    // Open water skins over again within half a minute of hard frost.
    if (this.used) {
      const heal = dt * (0.012 + 0.03 * goal)
      let end = 0
      for (let q = 0; q < this.used; q++) {
        const k = this.list[q],
          v = (this.open[k] -= heal)
        if (v > 0) this.list[end++] = k
        else this.open[k] = 0
      }
      this.used = end
      this.version++
    }
    if (cat && this.frost > 0.02) this.meet(cat)
  }
  // The kitten breaks what it wades through, a stride ahead of its chest, so
  // no paw or belly ever passes through a whole sheet. Where it only bends
  // down from the bank, its breath keeps a drinking hole open.
  meet(cat) {
    const ground = height(cat.x, cat.z, cat.y),
      lead = 0.24
    let broke = 0
    // From the last step on the beach, where the paws reach over the edge.
    if (ground < water + 0.22 && cat.y < water + 0.5) {
      broke = this.crush(cat.x + cat.vx * lead, cat.z + cat.vz * lead, 1.8)
      broke += this.crush(cat.x, cat.z, 1.8)
    }
    if (Math.abs(cat.y - water) < 1.1 && cat.speed < 2.2) {
      const x = cat.x + Math.sin(cat.yaw) * 1.42,
        z = cat.z + Math.cos(cat.yaw) * 1.42
      if (height(x, z, water) < water + 0.03) broke += this.crush(x, z, 0.98)
    }
    this.fresh = Math.min(6, this.fresh + broke)
    if (this.fresh > 0.4 && this.n - (this.cracks.at(-1)?.tick ?? -99) > 11) {
      this.cracks.push({
        id: this.serial++,
        tick: this.n,
        x: cat.x + cat.vx * lead,
        z: cat.z + cat.vz * lead,
        amount: Math.min(1, this.fresh / 4)
      })
      if (this.cracks.length > 8) this.cracks.shift()
      this.fresh = 0
    }
  }
  // Red: how readily a cell freezes. Green: broken open.
  encode(data) {
    const lie = lieMap()
    for (let k = 0; k < count; k++) {
      data[k * 2] = lie[k]
      data[k * 2 + 1] = 0
    }
    for (let q = 0; q < this.used; q++) {
      const k = this.list[q]
      data[k * 2 + 1] = Math.round(255 * clamp(this.open[k], 0, 1))
    }
  }
}
export const thickness = (lie, frost) => clamp((lie - (1 - frost)) * 1.9, 0, 1)
