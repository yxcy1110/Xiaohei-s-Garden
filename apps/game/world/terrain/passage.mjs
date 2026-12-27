export const bridgeX = 7.2,
  bridgeHalf = 11.5,
  length = 34,
  bridgeZ = 4,
  deckY = 15.11
export const stairs = { x: -66.8, z: -14.1, w: 21.6, n: 6, d: 1.33, h: 0.32, r: 11, top: -22.08 }
const courtY = 1.65
// The worn centre of the crossing meets both flat banks with zero slope.
// Integrate a trapezoid in distance, so velocity is continuous through
// the transition and the spine can follow the surface without stair kicks.
function easedWalk(t, n, inset, outset) {
  if (t <= 0) return 0
  if (t >= n) return 1
  const scale = 1 / (n - 0.5 * (inset + outset))
  if (t < inset) return (scale * 0.5 * t * t) / inset
  if (t > n - outset) return 1 - (scale * 0.5 * (n - t) * (n - t)) / outset
  return (t - 0.5 * inset) * scale
}
export function deck(z) {
  return courtY + (deckY - courtY) * easedWalk(length - Math.abs(z - bridgeZ), 28.92, 6.42, 4.69)
}
export const dock = z => -0.369 + 2.019 * easedWalk(stairs.z - z, stairs.z - stairs.top, 1.31, 1.67)
