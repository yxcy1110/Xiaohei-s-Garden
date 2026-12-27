import { feet, eventKey } from './motion.mjs'
import { mix } from '#core/math.mjs'

// Crossfades retain the world goal of the supporting foot, weighted by contact.
export function blendPose(a, b, w) {
  if (w >= 1) return b
  if (w <= 0) return { ...a }
  const p = {}
  for (let k in b) p[k] = eventKey(k) ? (w < 0.5 ? a[k] : b[k]) : mix(a[k], b[k], w)
  for (const f of feet) {
    const u = a[f + '.stance'] * (1 - w),
      v = b[f + '.stance'] * w
    if (u + v > 0.0001)
      for (let axis of ['.groundX', '.groundZ']) {
        const k = f + axis
        p[k] = (u * a[k] + v * b[k]) / (u + v)
      }
  }
  return p
}
export function subtractTravel(p, x, z) {
  p['travel.side'] -= x
  p['travel.forward'] -= z
  for (let id of feet) {
    p[id + '.groundX'] -= x
    p[id + '.groundZ'] -= z
  }
  return p
}
