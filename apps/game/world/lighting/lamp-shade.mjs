// What the house, the well and the furniture hide from the lamps of the yard.
// The courtyard already knows how solid each cell of its light volume is. From
// every lamp the light runs outwards through the same cells once, while the
// page loads, and what arrives is kept in one small table. A wall shuts it
// out. A chair of bamboo slats is no wall: it takes a part and leaves the
// rest. The lamps do not move, so nothing is worked out again later.
//
//  red    the hall lamp, through the open door
//  green  the lattice window of the west room
//  blue   the two windows of the wing
//  alpha  the enamel lamp below the eave
import * as T from '#three/three.module.js'
// The grid of the courtyard: cells, lowest corner, size of a cell.
export const yard = { n: [78, 42, 56], lo: [-17, 0.6, -99], s: 1.06 }
// Nothing above the lamps matters to them. The upper half is left out.
export const shadeSize = [yard.n[0], 22, yard.n[2]]
const [nx, ny, nz] = shadeSize,
  layer = nx * ny,
  count = layer * nz
const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
export const cellOf = p => p.map((v, k) => (v - yard.lo[k]) / yard.s)
export const centreOf = c => c.map((v, k) => yard.lo[k] + (v + 0.5) * yard.s)
// Share of the light that crosses a cell. `walls` counts the house alone and
// `through` everything, both as courtyard-kit.mjs keeps them: e^(-1.3 a) for
// an area a of surface in a cell. A thin wall already closes its cell. For
// loose pieces the area counts as it blocks a ray, a third of what darkens a
// corner. `round` are upright cylinders of another mesh: [x,z,r,y0,y1].
function openings(through, walls, round) {
  const pass = new Float32Array(count),
    up = nx * yard.n[1]
  for (let z = 0, o = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0, k = y * nx + z * up; x < nx; x++, k++, o++) {
        const w = walls[k],
          t = through[k]
        pass[o] = (w > 0.72 ? 1 : smooth(0.16, 0.72, w)) * (t < w * 0.995 ? Math.cbrt(t / w) : 1)
      }
  for (const [a, b, r, y0, y1] of round) {
    const [i0, , k0] = cellOf([a - r, 0, b - r]).map(v => Math.max(0, Math.floor(v))),
      [i1, , k1] = cellOf([a + r, 0, b + r]).map(Math.ceil)
    for (let z = k0; z < Math.min(nz, k1); z++)
      for (let x = i0; x < Math.min(nx, i1); x++) {
        const [X, , Z] = centreOf([x, 0, z])
        // Part of the cell the cylinder leaves free, on four by four places.
        let free = 0
        for (let i = 0; i < 16; i++)
          if (Math.hypot(X + ((i % 4) - 1.5) * 0.265 - a, Z + ((i >> 2) - 1.5) * 0.265 - b) >= r) free++
        for (let y = 0; y < ny; y++) {
          const Y = yard.lo[1] + (y + 0.5) * yard.s
          if (Y > y0 && Y < y1) pass[x + y * nx + z * layer] *= free / 16
        }
      }
  }
  return pass
}
// Light of one lamp in every cell from the row `front` onwards. A shell of
// cells reads the shell before it, where the line to the lamp crosses it, so
// the cost is one visit per cell. Reading between four cells widens the edge
// of a shadow with its length.
function reach(pass, seat, front, light, onward) {
  const n = shadeSize,
    step = [1, nx, layer],
    low = [0, 0, front],
    c = cellOf(seat).map(Math.floor),
    home = c[0] + c[1] * nx + c[2] * layer,
    last = Math.max(...n.map((v, k) => Math.max(c[k] - low[k], v - 1 - c[k])))
  light[home] = onward[home] = 1
  for (let d = 1; d <= last; d++) {
    const q = (d - 1) / d
    for (let m = 0; m < 3; m++) {
      const e = (m + 1) % 3,
        g = (m + 2) % 3,
        se = step[e],
        sg = step[g],
        k0 = Math.max(-d, low[g] - c[g]),
        k1 = Math.min(d, n[g] - 1 - c[g]),
        j0 = Math.max(-d, low[e] - c[e]),
        j1 = Math.min(d, n[e] - 1 - c[e])
      for (let side = -1; side < 2; side += 2) {
        const at = c[m] + side * d
        if (at < low[m] || at >= n[m]) continue
        const base = (at - side) * step[m]
        for (let k = k0; k <= k1; k++) {
          const v = c[g] + k * q,
            fv = Math.floor(v),
            wv = v - fv,
            up = wv > 0 ? sg : 0
          for (let j = j0; j <= j1; j++) {
            const u = c[e] + j * q,
              fu = Math.floor(u),
              wu = u - fu,
              on = wu > 0 ? se : 0,
              from = base + fu * se + fv * sg,
              o = at * step[m] + (c[e] + j) * se + (c[g] + k) * sg,
              l =
                (onward[from] * (1 - wu) + onward[from + on] * wu) * (1 - wv) +
                (onward[from + up] * (1 - wu) + onward[from + on + up] * wu) * wv
            light[o] = l
            // The shade of a lamp fills the cells around it and is not in its
            // own way; lamps.mjs cuts the light at its rim.
            onward[o] = d < 2 ? l : l * pass[o]
          }
        }
      }
    }
  }
}
// Shells follow the axes of the grid, so along them an edge comes out in steps.
// Neighbours in the open even them out. A wall neither gives nor takes, and so
// no light comes through it this way.
const open_ = 0.3
function soften(light, pass, front, spare) {
  const first = front * layer
  for (const [step, size, low] of [
    [1, nx, 0],
    [layer, nz, front]
  ]) {
    spare.set(light)
    for (let o = first; o < count; o++) {
      if (pass[o] < open_) continue
      const c = Math.floor(o / step) % size
      let sum = 2 * spare[o],
        w = 2
      if (c > low && pass[o - step] >= open_) {
        sum += spare[o - step]
        w++
      }
      if (c < size - 1 && pass[o + step] >= open_) {
        sum += spare[o + step]
        w++
      }
      light[o] = sum / w
    }
  }
}
// `plan` lists the seats of each channel, see lamps.mjs: {at} a lamp, {open} a
// box that is certainly free, {share(x)} its part, {from} the first z it lights.
export function shadeOf(through, walls, plan, round = []) {
  const pass = openings(through, walls, round),
    data = new Uint8Array(count * 4),
    light = new Float32Array(count),
    onward = new Float32Array(count)
  plan.forEach((seats, channel) => {
    const sum = seats.length > 1 ? new Float32Array(count) : light
    let front = 0
    for (const { at, open, share, from = yard.lo[2] } of seats) {
      front = Math.max(0, Math.floor(cellOf([0, 0, from])[2]))
      let free = pass
      if (open) {
        free = pass.slice()
        const [a, b] = [cellOf(open.slice(0, 3)), cellOf(open.slice(3))].map(c => c.map(Math.floor))
        for (let z = a[2]; z <= b[2]; z++)
          for (let y = a[1]; y <= b[1]; y++) {
            const row = y * nx + z * layer
            free.fill(1, row + a[0], row + b[0] + 1)
          }
      }
      reach(free, at, front, light, onward)
      if (!share) continue
      const part = Float32Array.from({ length: nx }, (_, x) => share(centreOf([x, 0, 0])[0]))
      for (let o = front * layer; o < count; o++) sum[o] += light[o] * part[o % nx]
    }
    soften(sum, pass, front, onward)
    // A corner where a wall is thin lets a trace through. It ends here.
    for (let o = front * layer; o < count; o++)
      data[o * 4 + channel] = Math.round(255 * smooth(0.06, 0.96, sum[o]))
  })
  return data
}
export function shadeTexture(data, [x, y, z] = shadeSize) {
  const t = new T.Data3DTexture(data, x, y, z)
  t.format = T.RGBAFormat
  t.type = T.UnsignedByteType
  t.minFilter = t.magFilter = T.LinearFilter
  t.unpackAlignment = 1
  t.needsUpdate = true
  return t
}
// Before the yard is built, and on a page without one, nothing is hidden.
export const clearShade = () => shadeTexture(new Uint8Array([255, 255, 255, 255]), [1, 1, 1])

const vec = a => `vec3(${a.map(v => v.toFixed(3)).join(',')})`,
  low = centreOf([0, 0, 0]),
  high = centreOf(shadeSize.map(v => v - 1))
// Beyond the table a shadow runs on along its line from the door, so the
// point is drawn back towards the middle of the yard until it lies inside.
export const shadeGLSL = `
 #ifndef LAMP_VEIL
 #define LAMP_VEIL
 uniform highp sampler3D lampVeil;
 vec4 lampSeen(vec3 P){
  const vec3 mid=vec3(16.,8.,-68.);
  vec3 d=P-mid;d+=.0001*(step(vec3(0.),d)*2.-1.);
  vec3 k=(mix(${vec(low)},${vec(high)},step(vec3(0.),d))-mid)/d;
  return textureLod(lampVeil,(mid+d*min(1.,min(k.x,min(k.y,k.z)))-${vec(yard.lo)})/${vec(shadeSize.map(v => v * yard.s))},0.);
 }
 #endif
`
