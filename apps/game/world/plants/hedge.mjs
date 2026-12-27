// The border breaks into thickets behind the courtyard and the spillway.
// Never run an identical hedge around the whole island: keep an open meadow.
import { undergrowth } from '#game/world/trees/bamboo.mjs'
import { outer } from '#game/world/landscape/shore.mjs'
import { bank, random } from '#game/world/terrain/land.mjs'
const back = [
  [211, 5, 4.7, 6],
  [215, 5.1, 5.9, 7],
  [219, 4.8, 5.3, 9],
  [223.8, 3.5, 4.56, 8.5],
  [227.5, 4, 4.7, 10.1],
  [231, 4.6, 5.27, 11.5],
  [235, 5, 4.68, 9.1],
  [239, 5.7, 5.92, 13],
  [243.4, 4.1, 6.9, 13.8],
  [248.1, 4.7, 5.23, 12.1],
  [252.3, 6.8, 5.34, 11],
  [257, 5.8, 6.4, 14.6],
  [261.4, 5.5, 5.31, 10.8],
  [266.8, 4, 4.9, 10.3],
  [270, 5.4, 4.7, 9.1],
  [274.8, 4.48, 5.2, 10.27],
  [277.8, 5.9, 4.34, 7.31]
]
const ridge = [
  [318.1, 3.3, 4.2, 8.4],
  [320.9, 4.3, 5.34, 12.3],
  [325, 3.9, 4.53, 11.23],
  [330.1, 4.1, 4.5, 11],
  [334.3, 5, 4.44, 10.2],
  [337.8, 5.2, 6.31, 17.3],
  [341.3, 6.6, 6.7, 18.2],
  [345.2, 5.2, 6.82, 15.6],
  [349.3, 4.1, 5.3, 12.5],
  [353.6, 6.2, 6.62, 15.5],
  [357.9, 4.6, 5.8, 13.4],
  [362.7, 5.3, 5.32, 12.8],
  [366.3, 4.2, 5.7, 11.2],
  [370, 5.2, 6, 14.1],
  [374.7, 6.1, 5.5, 10.2],
  [379.9, 4.2, 5.9, 12.54],
  [384.2, 5.1, 5.7, 9.77],
  [388.9, 4.71, 5.6, 6.74],
  [393.6, 4.5, 4.93, 5.6]
]
function band(u, rows, other, base, seed) {
  const r = random(seed)
  const bushes = { low: other, middle: [], tall: [] }
  for (const [a, d, w, h] of rows) {
    const [x, , z] = outer(a, d)
    bushes[h > 8 ? 'middle' : 'low'].push([x, z, w, h])
    if (r() > 0.24) {
      const [x, , z] = outer(a + 1.6, d + 4 + 2.63 * r())
      if (bank(x, z) > 1.9) bushes.low.push([x, z, w * (0.47 + 0.29 * r()), 4.26 + 3.31 * r()])
    }
  }
  return undergrowth(u, bushes, base, seed, 2048)
}
export function hedge(parent, u) {
  const set = [
    band(
      u,
      back,
      [
        [-86, -36, 4.25, 6],
        [-83.3, -31, 4.5, 4.83],
        [-84.15, -22, 3.89, 5.39],
        [-36.75, -68.2, 5.33, 7.61],
        [-44.27, -72.19, 4.2, 6.2],
        [-20.8, -88.8, 4.3, 7.47]
      ],
      [-52, 3, -72, 74],
      94718
    ),
    band(
      u,
      ridge,
      [
        [79.1, 37.91, 4.1, 5.1],
        [59.7, 26.7, 4.5, 5.9],
        [62.17, 34.2, 3.51, 4.21],
        [74.63, 28.38, 5.2, 6.1],
        [59.8, -38.5, 4.76, 5.78],
        [68.2, -51.4, 6.1, 6.63],
        [77, -65, 3.48, 5.62],
        [98.4, -40.4, 5.9, 6.31],
        [87.61, -74, 5.8, 5.7],
        [103.12, -42.43, 5.23, 7.3]
      ],
      [94, 4, -15, 86],
      36711
    )
  ]
  const meshes = set.flatMap(p => p.meshes)
  for (const m of meshes) parent.add(m)
  return { meshes, solid: set.flatMap(p => p.solid) }
}
