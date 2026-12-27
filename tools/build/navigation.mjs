import { Trail } from '#game/movement/path.mjs'
import { inArch, nearStones, unit } from '#game/world/terrain/terrain.mjs'

// One bit for an ordinary upper cell whose eight neighbours and midpoints
// all fit on the bare ground. Never bake heights, props or a route.
export function plainGround() {
  const t = new Trail([]),
    layer = t.cells.length / 2,
    words = Array(Math.ceil(layer / 32)).fill(0)
  const arch = v => inArch(v.x, v.z, -Infinity)
  for (let i = 0; i < layer; i++) {
    const a = t.get(i)
    // Keep both bridge lanes and the stone tests on the live path. The
    // stone collar covers roomAt's 2.1 margin plus a full diagonal step.
    if (!a || arch(a) || nearStones(a.x, a.z, 3)) continue
    const edges = t.adjacent(a)
    if (edges.length === 8 && !edges.some(arch)) words[i >>> 5] |= 1 << (i & 31)
  }
  // Keep the original pair order. A stone-to-stone jump is entered from
  // its first endpoint only, since connect() installs both directions.
  t.connect()
  const jumps = t.rocks.map((a, i) =>
    (t.hops.get(a.key) || []).filter(b => b.stone < 0 || b.stone > i).map(b => b.key)
  )
  return { unit, words, jumps }
}
