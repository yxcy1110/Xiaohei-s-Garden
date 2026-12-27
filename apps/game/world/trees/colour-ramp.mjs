import { Color } from '#three/three.module.js'

// Six stops per row, from deepest shade to sunlit tip. Divide out the tint of
// dayLight() and pack the floats Three would otherwise copy for every draw.
// The tables stay fixed. The shader mixes them as the seasons change.
export function ramp(stops) {
  const value = new Float32Array(3 * stops.length)
  for (let i = 0; i < stops.length; i++) {
    const q = new Color(stops[i])
    value[3 * i] = q.r / 1.18
    value[3 * i + 1] = q.g / 1.089
    value[3 * i + 2] = q.b / 0.946
  }
  return { value }
}
