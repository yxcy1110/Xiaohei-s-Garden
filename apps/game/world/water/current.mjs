// Surface current of the creek, for the ripples and for all that floats.
// The spring feeds the narrow stream, passes the arch and slows down in the
// pond. Between the two waterlines the same water crosses every section, so
// the narrows run fast. x of the table; travel time makes streaks advect.
import { bridgeX, bridgeHalf, bridgeZ, smooth, clamp, mix } from '#game/world/terrain/land.mjs'
import { nearShore, farShore } from '#game/world/terrain/valley.mjs'
const x0 = -110,
  step = 0.5,
  span = Array.from({ length: 425 }, (_, i) => {
    const x = x0 + i * step,
      open = farShore(x),
      end = nearShore(x)
    // The channel is narrower at the stone abutments than at the grass.
    // Contract streamlines on the way in, spread them into the pond again.
    const constriction = 1 - smooth(bridgeHalf - 2, bridgeHalf + 18, Math.abs(x - bridgeX))
    const far = mix(open, Math.max(open, bridgeZ - 21.86), constriction)
    const near = mix(end, Math.min(end, bridgeZ + 21.86), constriction),
      w = Math.max(9, near - far)
    return { far, w, v: Math.min(4.6, 96 / w) * (0.28 + 0.72 * smooth(-106, -72, x)), t: 0 }
  })
for (let i = 1; i < span.length; i++) span[i].t = span[i - 1].t + (step * 2) / (span[i].v + span[i - 1].v)
export function currentAt(x, z) {
  const f = clamp((x - x0) / step, 1, span.length - 2.01),
    i = Math.floor(f),
    g = f - i,
    a = span[i],
    b = span[i + 1]
  const w = mix(a.w, b.w, g),
    side = clamp((z - mix(a.far, b.far, g)) / w, -0.1, 1.1),
    v = mix(a.v, b.v, g)
  const lean = clamp((b.far - a.far + side * (b.w - a.w)) / step, -1.1, 1.1),
    slow = 0.35 + 0.65 * smooth(0, 0.16, Math.min(side, 1 - side))
  return [-v * slow, -v * slow * lean, mix(a.t, b.t, g), side]
}
