export const rad = Math.PI / 180
export const mix = (a, b, t) => a + (b - a) * t
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
// Local +Z is forward. Positive yaw turns the local forward vector towards +X.
export const rot = (x, z, a) => [Math.cos(a) * x + Math.sin(a) * z, -Math.sin(a) * x + Math.cos(a) * z]

// A smoothstep with the coordinate first, also supports reversed endpoints.
export function fade(x, a, b) {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
