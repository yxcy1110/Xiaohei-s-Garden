// Three landmark trees of the courtyard: willow, red maple and fruit tree.
//   const w=willow(scene,params.u,(x,z)=>groundHeight)
//   solid.push(...w.solid);  each frame: w.update(env.air.elapsed,env.air)
// Wind, season and light come from the shared landUniforms(env).u, which
// the scene already synchronises. trees lists the stems for the camera
// rig; crowns clear only the sight line to the kitten by themselves.
import { mobile } from '#game/mobile.mjs'
import { weeping, willowLeaf } from './willow-weep.mjs'
import { seasonView } from '#game/world/seasons/season-view.mjs'
import { redMaple } from './willow-maple.mjs'
import { fruitTree } from './willow-fruit.mjs'
import { Canopy } from './canopy.mjs'
import { K } from '#game/world/terrain/units.mjs'
export function willow(parent, u, ground) {
  const list = [weeping(u, ground), redMaple(u, ground), fruitTree(u, ground)],
    meshes = list.flatMap(t => t.meshes)
  for (const m of meshes) parent.add(m)
  const some = k => list.flatMap(t => t[k] || [])
  const foliage = some('foliage'),
    whips = some('whips'),
    snow = some('snow'),
    bloom = some('bloom'),
    debris = list.map(t => t.debris).filter(Boolean),
    fallback = new Canopy(),
    [weep, maple, orange] = list,
    yearly = seasonView(
      parent,
      u,
      [maple.litter, { ...willowLeaf(), colours: weep.colours, star: false }, orange.litter],
      orange.harvest
    )
  function season(env, canopy) {
    if (!canopy) fallback.settle(env)
    const { leaf, tender, falling } = (canopy || fallback).leaves(env),
      { bend, bare } = canopy || fallback
    u.leafAge.value.set(leaf, falling, tender, 0)
    u.boughShift.value.forEach((q, i) =>
      q.set(bend[i * 3] * K, bend[i * 3 + 1] * K, bend[i * 3 + 2] * K, 1 - bare[i])
    )
    // Nothing that is folded away reaches the vertex shader.
    for (const [m, stays] of foliage) m.userData.out = leaf > 0 ? 1 : stays
    for (const [m, stems] of whips) {
      // On a phone every pass chooses its own range, see grain.mjs.
      if (mobile) m.userData.bare = !(leaf > 0)
      else m.geometry.setDrawRange(0, leaf > 0 ? Infinity : stems)
    }
    for (const m of snow) m.visible = env.snowPack > 0.004
    for (const m of bloom) m.visible = tender > 0.004
    for (const d of debris) d.update(canopy)
    if (canopy) yearly.update(canopy.seasons)
  }
  return {
    trees: list.map(t => t.trunk),
    crowns: list.flatMap(t => t.crown),
    meshes: [...meshes, ...yearly.meshes],
    solid: list.flatMap(t => t.solid),
    // All motion is a function of the shared uniforms. A caller that keeps a
    // separate weather instance may pass it, and the trees follow that one.
    // canopy: the fixed-step record of bends, snow and leaves. Without it
    // the trees show the weather alone, still a pure function of the state.
    update(time, env, canopy) {
      if (!env) return
      season(env, canopy)
      u.groundWind.value.set(env.windX, env.windZ, env.wind, env.run)
      u.weatherPass.value.set(env.cover, env.rain, env.snow, env.autumn)
      u.airDrift.value.set(env.driftX, env.driftZ, time ?? env.elapsed, env.sunset)
    }
  }
}
