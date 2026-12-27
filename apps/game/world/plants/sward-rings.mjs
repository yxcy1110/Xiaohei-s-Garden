// Where the blades of each layer stand. No WebGL here, so the reach of the
// layers can be checked headlessly.
//
// The layers are cumulative. The sparse one covers the whole garden and
// never hands a blade over to another layer. Two finer ones only ADD
// blades towards the kitten, each blade growing at its own distance. Width,
// tone and habit follow the local density, so there is no line at which a
// coarse lawn is exchanged for a fine one.
import * as T from '#three/three.module.js'
import { clamp, smooth } from '#game/world/terrain/land.mjs'
import { K } from '#game/world/terrain/units.mjs'
export const tileSide = 2.89 * K
// Blades along a tile edge and segments, in the order near, middle, whole
// garden. The pond leaves the last one out of its reflection.
export const layers = [
  { name: '足边', n: 25, steps: 3 },
  { name: '中景', n: 15, steps: 2 },
  { name: '远坡', n: 17, steps: 2 }
]
// apparent: lens distance as seen on screen, in rig units. budget: the view
// distance factor of the frame budget. It moves the finer layers only: the
// far slopes keep their blades on the slowest machine.
export function swardZones(apparent, quality = 1, budget = 1) {
  const far = smooth(17, 52, apparent),
    wide = smooth(35, 88, apparent),
    res = smooth(0.47, 1, quality),
    k = K * clamp(budget, 0.62, 1.35)
  const close = (4.55 + 3.2 * res) * (1 - 0.407 * far) * k,
    middle = (10.51 + 5.5 * res) * (1 - 0.29 * wide) * k
  // Each blade picks a distance between the two limits of its layer. A lens
  // pulled back sees the whole span: spread the growth over all of it. A
  // close one looks across the front lawn, which must stay thick and fine.
  const near = [(0.62 - 0.44 * far) * close, (1.24 - 0.12 * far) * close],
    mid = [0.55 * close, 1.2 * middle * (1 - 0.3 * wide)],
    horizon = (62 + 26 * res + 42 * wide) * K
  // Below a pixel per fine blade, keep only the continuous garden
  // layer. Width, shading and motion blend away with the extra area.
  // The lens owns this blend: walking past the lens cannot pump density.
  const detail = 1 - smooth(14, 32 * clamp(budget, 0.87, 1.13), apparent)
  return { near, mid, detail, whole: [0.66 * horizon, horizon], overview: Math.max(0.63 * far, wide) }
}
// Growth of one blade happens over this part of the span of its layer.
export const growth = 0.3
export const outer = ([a, b]) => b + (b - a) * growth * 0.5
// Average share of a layer that stands at distance d, as in the shader.
export const share = ([a, b], d) => 1 - clamp((d - a) / (b - a), 0, 1)
export function density(zones, d) {
  const [near, mid, whole] = layers.map(l => l.n * l.n)
  return 1 + (zones.detail ** 2 * (near * share(zones.near, d) + mid * share(zones.mid, d))) / whole
}
// Each tile is a fixed part of the garden in all three layers.
// Group instances by tile, so a culled tile costs two floats, never n²
// blades. A tile without a single plantable sample is omitted altogether.
export function patches(texture, side = tileSide) {
  const { data, width: n } = texture.image,
    step = 272 / n
  const list = []
  const lim = Math.ceil(135 / side)
  for (let j = -lim; j < lim; j++)
    for (let i = -lim; i < lim; i++) {
      const a = i * side,
        b = j * side
      const x0 = Math.max(0, Math.floor(n * 0.5 + a / step) - 1),
        z0 = Math.max(0, Math.floor(n * 0.5 + b / step) - 1)
      const x1 = Math.min(n, Math.ceil(n * 0.5 + (a + side) / step) + 1),
        z1 = Math.min(n, Math.ceil(n * 0.5 + (b + side) / step) + 1)
      let max = 0,
        min = 20,
        count = 0
      for (let z = z0; z < z1; z++)
        for (let x = x0; x < x1; x++) {
          const k = 4 * (z * n + x)
          if (data[k + 2] < 0x2100) continue // half-float mask < .01
          const y = T.DataUtils.fromHalfFloat(data[k])
          max = Math.max(max, y)
          min = Math.min(min, y)
          count++
        }
      if (!count) continue
      list.push({
        i,
        j,
        x: a + 0.5 * side,
        z: b + 0.5 * side,
        box: new T.Box3(
          new T.Vector3(a - K * 1.25, min - 0.76, b - K * 1.25),
          new T.Vector3(a + side + K * 1.25, max + K * 1.35, b + side + K * 1.25)
        )
      })
    }
  return list
}
// The same tiles, ordered front to back for eight directions of view. Near
// blades then hide the ones behind before those are shaded.
export function sorted(tiles, turns = 8) {
  const orders = Array.from({ length: turns }, (_, k) => {
    const a = (k * 2 * Math.PI) / turns,
      x = Math.cos(a),
      z = Math.sin(a)
    return tiles.slice().sort((p, q) => p.x * x + p.z * z - q.x * x - q.z * z)
  })
  return (x, z) => orders[((Math.round((Math.atan2(z, x) * turns) / (2 * Math.PI)) % turns) + turns) % turns]
}
