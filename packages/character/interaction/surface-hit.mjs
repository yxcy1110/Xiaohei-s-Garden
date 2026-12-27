import { DISPLAY_VERTICES } from '#core/formats.mjs'
const triple = v => Array.isArray(v) && v.length === 3
// Only triangle indices and barycentrics persist across playback. A position in world
// or camera space cannot identify the same point after a new pose has been evaluated.
export function validSurfaceHit(hit) {
  if (!hit || !triple(hit.tri) || !triple(hit.bary)) return false
  if (!hit.tri.every(i => Number.isInteger(i) && i >= 0 && i < DISPLAY_VERTICES)) return false
  if (!hit.bary.every(w => Number.isFinite(w) && w >= -0.001 && w <= 1.001)) return false
  return Math.abs(hit.bary.reduce((a, w) => a + w, 0) - 1) <= 0.001
}
