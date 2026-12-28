import { fade, rad } from '#core/math.mjs'

// For a swat the paw backs out to the side before crossing the breast.
// The normal stride arc is sagittal. This second plane passes diagonally
// through the shoulder and is mirrored about the spine.
const across = Math.cos(23 * rad),
  back = -Math.sin(23 * rad)
// Carry the back of the elbow into the shoulder blade. Ending the falloff
// at the armpit would pull the two sides of the crease through each other
// when a paw is curled without a matching turn of the chest.
const rear = -0.38,
  stride = 7
export const sweepZone = sign => ({
  width: stride,
  test: q => q.x * sign > 0.016 && q.y < 0.9 && q.z > rear,
  row({ x, y, z }, w, k) {
    const side = sign * x
    const leg = fade(side, 0.016, 0.222) * fade(z, rear, 0.15) * fade(y, 0.9, 0.575)
    const reach = fade(y, 0.561, 0.112)
    // Let the shoulder blade slide along the ribs. Spread the turn of
    // each joint across adjacent rings to keep the inside elbow open.
    w[k] = 71 * rad * leg * fade(y, 0.705, 0)
    w[k + 1] = 51 * rad * leg * fade(y, 0.46, 0.064)
    w[k + 2] = -11 * rad * leg * fade(y, 0.27, 0.01)
    w[k + 3] = leg * (0.046 + 0.174 * reach)
    w[k + 4] = 0.211 * leg * (0.37 + 0.63 * reach)
    w[k + 5] = -0.137 * leg * (0.41 + 0.59 * reach)
    w[k + 6] =
      0.086 * fade(y, 0.162, 0) * Math.max(0, 1 - ((z - 0.128) / 0.226) ** 2 - ((side - 0.304) / 0.226) ** 2)
  }
})

// An anchored paw can flex the elbow, but the whole limb cannot swing
// until it unloads. The remaining 18% is within Plant's pad correction.
export function sweepAmount(wind, stance) {
  if (!wind) return 0
  return wind * 0.01 * (1 - 0.82 * fade(stance || 0, 0, 100))
}

const pivot = [
  [0.28, 0.53, 0.042],
  [0.307, 0.278, 0.025],
  [0.32, 0.154, 0.101]
]

export function sweepForeleg(u, sign, { count, ids, rest: w }, x) {
  for (let j = 0, k = 0; j < count; j++, k += stride) {
    const i = ids[j]
    let a = sign * x[i],
      b = x[i + 1] - u * w[k + 6],
      c = x[i + 2]
    // Compose distal to proximal so the elbow carries the flexed wrist
    // and the shoulder carries both on the same arc.
    for (let n = 2; n >= 0; n--) {
      const joint = pivot[n],
        angle = u * w[k + n]
      const cos = Math.cos(angle) - 1,
        sin = Math.sin(angle)
      const r = (a - joint[0]) * across + (c - joint[2]) * back,
        y = b - joint[1]
      const dr = cos * r - sin * y
      a += across * dr
      b += sin * r + cos * y
      c += back * dr
    }
    x[i] = sign * (a + u * w[k + 3])
    x[i + 1] = b + u * w[k + 4]
    x[i + 2] = c + u * w[k + 5]
  }
}
