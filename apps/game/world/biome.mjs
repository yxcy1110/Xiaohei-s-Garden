import { bankGreens } from '#game/world/plants/bankside.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { brook } from '#game/world/plants/brook.mjs'
import { printGLSL } from '#game/world/lighting/landscape-shader.mjs'
import { hedge } from '#game/world/plants/hedge.mjs'
import { bamboo } from '#game/world/trees/bamboo.mjs'
import { sources } from '#game/world/landscape/spring.mjs'
import { blooms } from '#game/world/plants/flora.mjs'
import { willow } from '#game/world/trees/willow.mjs'
import { random, earth } from '#game/world/terrain/land.mjs'
export function meadow(parent, u) {
  const grove = u ? willow(parent, u, earth) : null,
    trees = grove?.trees || [],
    solid = grove?.solid || [
      [-16, -83, 2.1],
      [45, 42, 3.1],
      [-24, 94, 1.2]
    ],
    low = [],
    seed = random(664)
  const thickets = u ? hedge(parent, u) : null,
    bamboos = u ? bamboo(parent, u) : null,
    pools = u ? sources(parent, u) : null,
    flowers = u ? brook(parent, u) : null
  if (u) solid.push(...thickets.solid, ...bamboos.solid, ...pools.solid, ...flowers.solid)
  const banks = u ? bankGreens(parent, u) : null
  // Snow heaps on the evergreens cost nothing while none is lying.
  const heaps = [...(bamboos?.meshes || []), ...(thickets?.meshes || [])].filter(m => m.userData.snow)
  const patches = []
  function patch(x, z, kind, scale, radius, count) {
    patches.push({ x, z, kind, scale: scale * K, radius, count, seed: Math.floor(seed() * 110587) })
  }
  for (const row of [
    [-31, 59, 10, 1.06, 5.35, 17],
    [-17, 52, 10, 1.24, 4.6, 11],
    [-15, 61, 7, 1.03, 4.2, 3],
    [-61, 94, 0, 1.12, 4.28, 10],
    [-69, 89, 10, 1.07, 5.2, 12],
    [-86, 79, 3, 1.32, 3.5, 5],
    [18, 75, 10, 0.97, 3.6, 6],
    [-21, 98, 1, 1.06, 4.25, 7],
    [57, 38, 0, 1.17, 4.55, 9],
    [-41, 110, 0, 1.22, 3.56, 8],
    [-47, 111, 3, 0.94, 2.95, 5],
    [-92, 93, 0, 1.28, 3.73, 8],
    [-102, 54, 0, 1.05, 3.1, 5],
    [-61, 65, 3, 0.83, 6, 5],
    [-6, 82, 0, 1.08, 3.33, 5],
    [-80, 36, 3, 1.1, 4.3, 6],
    [9, 109, 0, 1.11, 4.11, 7],
    [-30, 89, 3, 0.91, 4, 4]
  ])
    patch(...row)
  const flora = blooms(parent, patches, {
    unit: K,
    footprints: !!u,
    uniforms: u
      ? { turfMap: u.turfMap, focusAt: u.focusAt, gateAt: u.gateAt, sightAt: u.sightAt, overlook: u.overlook }
      : {},
    glsl: u ? 'uniform sampler2D turfMap; uniform vec3 focusAt;\n' + printGLSL : ''
  })
  return {
    grove,
    thickets,
    bamboos,
    pools,
    banks,
    flowers,
    trees,
    solid,
    low,
    flora,
    // canopy: Environment.canopy, the fixed-step record of the red maple.
    update(time, env, cat, canopy) {
      grove?.update(time, env, canopy)
      for (const m of heaps) m.visible = env.snowPack > 0.004
      flora.update(time, env, cat)
    }
  }
}
