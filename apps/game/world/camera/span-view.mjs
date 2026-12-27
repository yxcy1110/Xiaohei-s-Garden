// The solid of the stone bridge, as it stands between the lens and the kitten.
// The worn centre of the walk is lower than the outer treads, and the curb is
// higher still. The boom, the foreground cutaway and the railing all read the
// section from here. Positions and heights are stage units.
import {
  clamp,
  mix,
  smooth,
  deck,
  bridgeX,
  bridgeZ,
  bridgeHalf,
  length,
  water
} from '#game/world/terrain/land.mjs'
import { spanCurb, spanToe, spanVault } from '#game/world/bridge/span.mjs'
import { K } from '#game/world/terrain/units.mjs'

// Top of the curb. Past either end it keeps the height of its last stone.
export const curbAt = z => spanCurb(clamp(z, bridgeZ - length, bridgeZ + length))
// Visible top of the masonry at a world position.
export function stoneTop(x, z) {
  const u = Math.abs(x - bridgeX),
    curb = curbAt(z)
  return mix(mix(deck(z), curb - 0.5, smooth(8.15, 9.54, u)), curb, smooth(9.45, 9.88, u))
}
// The curb projects a little beyond the faces and the ends.
export const footHalf = bridgeHalf + 0.36,
  footLength = length + 0.35

// Depth of a point below the nearest face of the masonry, negative outside.
export function stoneDepth(x, y, z) {
  const side = Math.min(footHalf - Math.abs(x - bridgeX), footLength - Math.abs(z - bridgeZ))
  return side < -1.5 ? side : Math.min(side, stoneTop(x, z) - y, y - spanVault(z))
}

// The part of a segment inside a box around the bridge axis, or null.
export function clip(a, b, x0, x1, z) {
  let from = 0,
    to = 1
  for (const [p, q, lo, hi] of [
    [a.x, b.x, x0, x1],
    [a.z, b.z, bridgeZ - z, bridgeZ + z]
  ]) {
    const d = q - p
    if (Math.abs(d) < 1e-6) {
      if (p < lo || p > hi) return null
      continue
    }
    from = Math.max(from, Math.min((lo - p) / d, (hi - p) / d))
    to = Math.min(to, Math.max((lo - p) / d, (hi - p) / d))
  }
  return to > from ? [from, to] : null
}

// 0 while the kitten stands on the bridge or swims below it. Its support
// and the vault stay whole. 1 once the body has left the footprint.
export const besideSpan = (x, z) =>
  Math.max(
    smooth(bridgeHalf - 1.1, bridgeHalf + 0.7, Math.abs(x - bridgeX)),
    smooth(length + 0.4, length + 3.4, Math.abs(z - bridgeZ))
  )

// Paws, chest, ears and both flanks. `centre` is the middle of the body and
// `right` the unit vector of the view. What is under water hides itself.
export function bodyPoints(centre, right) {
  return [
    [0, 0],
    [0, -0.8],
    [0, 0.95],
    [0.72, 0],
    [-0.72, 0]
  ].map(([aside, up]) => ({
    x: centre.x + right.x * aside * K,
    y: Math.max(water + 0.2, centre.y + up * K),
    z: centre.z + right.z * aside * K
  }))
}

// Share of the body hidden by the solid stone. Points are cheap, and a soft
// surface keeps the answer continuous while the lens or the kitten moves.
export function spanCover(body, lens) {
  let sum = 0
  for (const p of body) {
    const range = clip(p, lens, bridgeX - bridgeHalf - 0.8, bridgeX + bridgeHalf + 0.8, length + 0.8)
    if (!range) continue
    let deep = -1
    for (let i = 0; i <= 26 && deep < 0.5; i++) {
      const t = mix(range[0], range[1], i / 26)
      deep = Math.max(deep, stoneDepth(mix(p.x, lens.x, t), mix(p.y, lens.y, t), mix(p.z, lens.z, t)))
    }
    sum += smooth(-0.4, 0.45, deep)
  }
  return sum / body.length
}

// The balustrade stands inside the outer face. Test its real thickness from
// the paws, the ears and both flanks. The aim of the lens floats above the
// head, and a fade that waits for the middle of the body starts too late.
const outline = [
  [0, -1.05],
  [0, 0.3],
  [0, 1.05],
  [-0.85, 0.1],
  [0.85, 0.1]
]
export function railCover(face, subject, lens) {
  const centre = face + (face < bridgeX ? 0.72 : -0.72)
  const dx = lens.x - subject.x,
    dz = lens.z - subject.z,
    reach = K / Math.max(0.001, Math.hypot(dx, dz))
  for (const [aside, lift] of outline) {
    const p = {
      x: subject.x + dz * aside * reach,
      y: subject.y + lift * K,
      z: subject.z - dx * aside * reach
    }
    const range = clip(p, lens, centre - 1.35, centre + 1.35, length + spanToe)
    if (!range) continue
    for (let i = 0; i <= 8; i++) {
      const t = mix(range[0], range[1], i / 8),
        above = mix(p.y, lens.y, t) - curbAt(mix(p.z, lens.z, t))
      if (above > -0.6 && above < 6.1) return true
    }
  }
  return false
}
