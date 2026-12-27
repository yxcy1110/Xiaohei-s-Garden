// Site plan for the creekside house. Units are the original neutral
// kitten's units; only the exhibition camera changes magnification.
import { metric } from './pot-line.mjs'
const S = Math.sin,
  C = Math.cos
const sat = t => Math.min(1, Math.max(0, t))
const smooth = (a, b, x) => ((x = sat((x - a) / (b - a))), x * x * (3 - 2 * x))
const mix = (a, b, k) => a + (b - a) * k
export const valleyBounds = [135, 128],
  courtY = 1.65
export const lawn = { x: -8.89, z: 93.56, yaw: -1.415 }
export const zones = [
  { id: 'lawn', name: '溪畔草坡', ...lawn },
  { id: 'hill', name: '红枫树下', x: -27.6, z: 90.1, yaw: -1.3 },
  { id: 'stone', name: '青石小径', x: 7.61, z: 66.6, yaw: 0.68 },
  { id: 'bridge', name: '石拱桥', x: 7.2, z: 4, yaw: -1.06 },
  { id: 'stream', name: '鸢尾浅滩', x: -77, z: 33.5, yaw: 2.59 },
  { id: 'farm', name: '农家小院', x: 4.5, z: -52.6, yaw: -0.447 },
  { id: 'steps', name: '桥边石阶', x: 8.65, z: 42.3, yaw: Math.PI },
  { id: 'ridge', name: '叠石清泉', x: 76.5, z: -26.3, yaw: 2.33 },
  { id: 'pool', name: '睡莲池', x: -44, z: 8.3, yaw: -0.59 },
  { id: 'grove', name: '垂柳荫', x: 40.5, z: 53.45, yaw: -2.221 },
  { id: 'field', name: '篱边菜畦', x: -27.5, z: -56.7, yaw: 1.216 },
  { id: 'bend', name: '小舟埠头', x: -63, z: -21, yaw: 2.73 }
]
// Horizontal cross sections of the two waterlines. A continuous cut at
// the edges is shared by the bottom, walking query and wave solver.
const sections = [
  [-107, 3, 3],
  [-105, -6, 14],
  [-100, -12, 23],
  [-91, -15, 28],
  [-80, -14.14, 34.2],
  [-69, -14.25, 36.7],
  [-55, -15, 34.6],
  [-38, -18, 31.4],
  [-21, -22, 27.6],
  [-10, -24.5, 26],
  [-4, -24.5, 28],
  [7, -24.5, 29],
  [19, -23.7, 26.1],
  [27, -24.4, 18],
  [39, -29, 5],
  [48, -33.3, -6.3],
  [57, -35.16, -10.41],
  [69, -45.2, -18.4],
  [77, -53.6, -25],
  [88, -61, -34.7],
  [93, -60.7, -42.1],
  [96, -55.3, -49.4],
  [96.4, -52, -52]
]
const x0 = -107,
  dx = 0.1,
  n = 2035
const shore = new Float32Array(n * 2)
for (let i = 0, j = 1; i < n; i++) {
  const x = x0 + i * dx
  while (j < sections.length - 1 && x > sections[j][0]) j++
  const a = sections[j - 1],
    b = sections[j]
  const t = sat((x - a[0]) / (b[0] - a[0]))
  for (let k = 0; k < 2; k++) {
    const left = sections[Math.max(0, j - 2)],
      right = sections[Math.min(sections.length - 1, j + 1)]
    const l = ((b[k + 1] - left[k + 1]) / (b[0] - left[0])) * (b[0] - a[0])
    const r = ((right[k + 1] - a[k + 1]) / (right[0] - a[0])) * (b[0] - a[0])
    shore[2 * i + k] = mix(a[k + 1], b[k + 1], t * t * (3 - 2 * t)) + t * (1 - t) * (l * (1 - t) - r * t)
  }
}
function side(x, k) {
  const f = Math.max(0, Math.min(n - 1.01, (x - x0) / dx)),
    i = Math.floor(f)
  return mix(shore[2 * i + k], shore[2 * i + k + 2], f - i)
}
export const watercourse = x => (side(x, 0) + side(x, 1)) * 0.5
export function pond(x, z) {
  if (x < -114 || x > 103) return Math.hypot(x < 0 ? x + 107 : x - 96, z - (x < 0 ? 3 : -52))
  if (z > 46 || z < -71) return Math.max(z - 37, -61 - z)
  const v = side(x, 0) - z,
    u = z - side(x, 1)
  const wave =
    (0.526 * S(0.33 * x + 0.19 * z) + 0.32 * S(0.914 * x - 0.124 * z) + 0.202 * S(1.36 * z + 0.827 * x)) *
    (u > v || x < -83 || x > 18 ? 1 : 0)
  return Math.max(u + wave, v + wave, -107 - x, x - 96.3)
}
export function yard(x, z) {
  if (z > -10 || x < -87 || x > 66) return 0
  return smooth(-87, -76, x) * smooth(66, 59, x) * smooth(-103, -94, z) * smooth(-10, -15, z)
}
export function kitchen(x, z) {
  const u = (x + 53.4) / 22.6,
    v = (z + 49.65) / 19.8
  return Math.pow(Math.abs(u), 3.1) + Math.pow(Math.abs(v), 3.1)
}
export const farShore = x => side(x, 0)
export const nearShore = x => side(x, 1)
export const quayLine = x => mix(-22.08, farShore(x) - 0.36, smooth(-55.73, -52.4, x))
export function paving(x, z) {
  if (z > -11 || z < -96 || x < -77.6 || x > 60.83) return 0
  const front = quayLine(x)
  if (z > front) return 0
  if (x < -27.5 && z < -29.73) return 0
  if (x < -13.01 && z < -76.26) return 0
  if (x > 46 && z < -72) return 0
  return 1
}
export const trail = [
  [7.2, 41.6, 4.2, 2.6],
  [5.9, 47.6, 3.91, 2.36],
  [4.1, 53.4, 3.71, 2.47],
  [4, 59, 3.55, 2.5],
  [6.3, 63.45, 3.36, 2.12],
  [12.5, 66.83, 3.1, 2.3],
  [19.38, 68, 3.14, 2.29],
  [26.05, 67.48, 3.21, 2.51],
  [32.7, 66.76, 3.07, 2.45],
  [39.6, 65.56, 3.23, 2.04],
  [46.1, 63.8, 2.94, 2.29],
  [52.6, 62, 3.04, 2.26],
  [57.56, 57.91, 2.81, 2.31],
  [59.7, 52.6, 2.51, 2.26]
]
export function lane(x, z) {
  if (z < 36 || z > 74 || x < -1 || x > 66) return 8
  let l = 8
  for (let i = 0; i < trail.length; i++) {
    const a = trail[i],
      u = (x - a[0]) / a[2],
      v = (z - a[1]) / a[3]
    l = Math.min(l, u * u + v * v)
  }
  return Math.min(8, 1.15 * l)
}
function mound(x, z, cx, cz, w, d, h) {
  const far = ((x - cx) / w) ** 2 + ((z - cz) / d) ** 2
  return far < 1 ? h * smooth(1, 0, far) : 0
}
// Along the rim of the tray the land follows one gentle line.
const verge = (x, z) => 1.7 + 0.326 * S(0.071 * x + 0.168 * z) + 0.27 * C(x * 0.235 - 0.022 * z)
export function ridge(x, z) {
  const deck = yard(x, z)
  if (deck === 1) return courtY
  const rim = smooth(0.909, 1.012, metric(x, z))
  let y
  // Beyond the tray nothing is left of the hills. Only the height map asks.
  if (rim === 1) y = verge(x, z)
  else {
    y = 1.76 + 0.47 * S(0.065 * x + 0.032 * z) + 0.31 * C(z * 0.114 - x * 0.055)
    y +=
      0.147 * S(x * 0.132 - z * 0.161) + 0.093 * S(x * 0.341 + z * 0.312) + 0.041 * C(z * 0.672 - x * 0.147)
    y +=
      mound(x, z, -57, 69, 52, 32, 5.12) +
      mound(x, z, -10, 78, 34, 20, 1.54) +
      mound(x, z, -93, 53, 33, 27, 1.73)
    y +=
      mound(x, z, 51, 25, 44, 37, 2.34) +
      mound(x, z, 82, 2, 38, 41, 5.31) +
      mound(x, z, 94, -17, 25, 28, 2.44)
    y +=
      mound(x, z, 74, -86, 39, 24, 4.52) +
      mound(x, z, 107, -63, 30, 25, 7.3) +
      mound(x, z, -95, -47, 33, 46, 2.92)
    if (rim) y = mix(y, verge(x, z), rim)
  }
  // Flat centres give a continuous transition out of the arch.
  const heel = smooth(24, 11.5, Math.abs(x - 7.2)) * smooth(51, 38, z) * smooth(25, 32, z)
  return mix(mix(y, courtY, heel), courtY, deck)
}
export function nearZone(x, z) {
  if (Math.abs(x - 7.2) < 11.6 && Math.abs(z - 4) < 33.9) return 3
  if (pond(x, z) < -2.1 && x <= 46) return 8
  let best = Infinity,
    id = 0
  for (let i = 0; i < zones.length; i++) {
    const a = zones[i],
      d = (x - a.x) ** 2 + (z - a.z) ** 2
    if (d < best) {
      best = d
      id = i
    }
  }
  return id
}
export const grade = (x, z, h) => h
