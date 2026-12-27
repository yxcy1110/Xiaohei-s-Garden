// Build-time landmarks and headless checks use the same four obstacle sources
// and ordering as the live scene. Keep the resulting list immutable.
import { Scene } from '#three/three.module.js'
import { Environment } from '#game/world/environment.mjs'
import { landUniforms } from '#game/world/lighting/landscape-shader.mjs'
import { stageDiscs } from '#game/world/terrain/units.mjs'
import { village } from '#game/world/village.mjs'
import { meadow } from '#game/world/biome.mjs'
import { yardPaving } from '#game/world/bridge/paving.mjs'
import { quay } from '#game/world/water/quay.mjs'
let solid
export function stage() {
  if (solid) return solid
  const scene = new Scene(),
    { u } = landUniforms(new Environment())
  const all = [meadow(scene, u), village(scene, u), yardPaving(scene, u), quay(scene, u)]
  return (solid = stageDiscs(all.flatMap(part => part.solid)))
}
