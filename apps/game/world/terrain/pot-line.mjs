// Orthographic registration of the supplied 1536 x 1024 composition.
// Both the landscape and the photo preset use this same coordinate frame.
// Positive z goes from the farmhouse across the bridge towards the meadow.
export const plan = {
  width: 1536,
  height: 1024,
  u: 768,
  v: 599,
  scale: 6.55,
  yaw: (-48 * Math.PI) / 180,
  angle: (24.5 * Math.PI) / 180
}
const { sin: S, cos: C, atan2: atan, sqrt } = Math
const ca = C(plan.yaw),
  sa = S(plan.yaw),
  se = S(plan.angle),
  ce = C(plan.angle),
  K = plan.scale
export function photoPoint(x, y, z) {
  return [plan.u + K * (ca * x - sa * z), plan.v + K * ((sa * x + ca * z) * se - ce * y)]
}
export function onPlane(u, v, h = 1.65) {
  const l = (u - plan.u) / K,
    r = ((v - plan.v) / K + ce * h) / se
  return [l * ca + r * sa, -l * sa + r * ca]
}
// The silhouette follows the turf, not the shadow. The western notch,
// stepping-stone shelf and the lobes on the right are intentional.
export const outline = [
  [76, 632],
  [96, 578],
  [118, 540],
  [126, 491],
  [178, 449],
  [206, 391],
  [286, 356],
  [426, 313],
  [561, 284],
  [679, 248],
  [785, 235],
  [892, 229],
  [999, 237],
  [1105, 281],
  [1216, 340],
  [1270, 396],
  [1351, 438],
  [1390, 487],
  [1381, 519],
  [1429, 550],
  [1453, 597],
  [1438, 626],
  [1410, 653],
  [1437, 684],
  [1429, 724],
  [1394, 766],
  [1404, 790],
  [1371, 818],
  [1313, 841],
  [1252, 853],
  [1201, 884],
  [1116, 908],
  [1063, 927],
  [986, 948],
  [913, 950],
  [844, 940],
  [790, 950],
  [702, 959],
  [622, 949],
  [551, 927],
  [474, 926],
  [404, 914],
  [338, 897],
  [246, 875],
  [204, 846],
  [187, 817],
  [136, 801],
  [115, 772],
  [108, 734],
  [129, 700],
  [154, 685],
  [127, 669],
  [96, 662]
]
const tau = Math.PI * 2,
  N = 4096,
  turn = N / tau
const knots = outline.map(([x, z]) => onPlane(x, z))
const n = knots.length,
  table = new Float32Array(N)
export const width = 134,
  depth = 127,
  foot = -5.49
const spline = (a, b, c, d, t) =>
  b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
for (let i = 0; i < n; i++) {
  const [a, b, c, d] = [-1, 0, 1, 2].map(j => knots[(i + j + n) % n])
  for (let s = 0; s < 1056; s++) {
    const t = s / 1056
    const x = spline(a[0], b[0], c[0], d[0], t),
      z = spline(a[1], b[1], c[1], d[1], t)
    const j = Math.round(atan(z, x) * turn) & (N - 1)
    table[j] = Math.max(table[j], sqrt(x * x + z * z))
  }
}
for (let i = 0; i < N; i++) if (!table[i]) table[i] = (table[(i + 1) % N] + table[(i + N - 1) % N]) * 0.5
for (let s = 0; s < 6; s++) {
  const old = table.slice()
  for (let i = 0; i < N; i++) table[i] = 0.24 * (old[(i + N - 2) % N] + old[(i + 2) % N]) + 0.52 * old[i]
}
for (let i = 0; i < N; i++)
  table[i] += 0.72 * S((i / turn) * 31) + 0.366 * S((i / turn) * 71 + 1.23) + 0.217 * C((i / turn) * 133)
// No direction reaches less far or farther than these.
export const nearest = table.reduce((a, b) => Math.min(a, b)),
  farthest = table.reduce((a, b) => Math.max(a, b))
export function radius(angle) {
  const k = angle * turn + N * 2,
    i = Math.floor(k),
    t = k - i
  return table[i & (N - 1)] * (1 - t) + table[(i + 1) & (N - 1)] * t
}
export function point(angle, r = 1) {
  const d = radius(angle) * r
  return [d * C(angle), d * S(angle)]
}
export const metric = (x, z) => sqrt(x * x + z * z) / radius(atan(z, x))
export function movable(x, z) {
  const d = x * x + z * z
  return d < 89 * 89 || sqrt(d) < radius(atan(z, x)) - 4.32
}
export function bounded(x, z, r = 4.32) {
  const d = x * x + z * z
  if (d < 89 * 89) return [x, z]
  const k = (radius(atan(z, x)) - r) / sqrt(d)
  return k < 1 ? [x * k, z * k] : [x, z]
}
