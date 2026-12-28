// The bamboo-fenced kitchen garden beside the well.
//   const plot=kitchenGarden(scene,landUniforms(env).u)
//   solid.push(...plot.solid)          // discs; the game adds its own margin
//   plot.update(env.air.elapsed,env.air)
// Wind, seasons and light come from the shared uniforms. Leaves part round
// focusAt and swing back with turfMap, so replays need no extra state.
import { G, Leaves, Solids, leafPaint, solidPaint, mesh, metric } from './kitchen-kit.mjs'
import { soil, rise } from './kitchen-soil.mjs'
import { fence, trellis } from './kitchen-fence.mjs'
import { plant, beans, pumpkin, flowers, understory, greens, fruits } from './kitchen-plants.mjs'
import { mobile } from '#game/mobile.mjs'
import { parcel } from '#game/world/landscape/parcels.mjs'
import { slim } from '#game/world/landscape/slim.mjs'
// Terrain helpers: the bed relief above 1.65, and a mask for meadow grass.
export { rise as kitchenRise }
export const insideKitchen = (x, z, margin = 0) => metric(x, z) < 1 + margin / 21
export function kitchenGarden(parent, u, ground = () => G) {
  const wood = new Solids(),
    leaves = new Leaves()
  const line = fence(wood, ground),
    poles = trellis(wood, rise)
  const contacts = [
    ...plant(leaves, rise),
    ...beans(leaves, wood, poles),
    ...pumpkin(leaves, wood, rise, ground),
    ...flowers(leaves, rise)
  ]
  understory(leaves, wood, rise, line, ground)
  const shade = (x, z) => {
    let o = 1
    for (const [a, b, r, k] of contacts) {
      const d = ((x - a) ** 2 + (z - b) ** 2) / (r * r)
      if (d < 6) o *= 1 - k * Math.exp(-d * 1.5)
    }
    return o
  }
  const meshes = [
    soil(parent, u, shade),
    mesh(parent, wood.geometry(), solidPaint(u), '菜园·竹木瓜石'),
    mesh(parent, leaves.geometry(), leafPaint(u), '菜园·叶与花')
  ]
  parcel(meshes[1])
  // Wind and the kitten bend the leaves.
  parcel(meshes[2], { margin: 2.5 })
  if (mobile) {
    // Canes count their length in `guide`, which needs the full precision.
    slim(meshes[1], 'tint')
    slim(meshes[2], 'tint', 'guide')
  }
  const round = v => +v.toFixed(3)
  // Only the crowns block; the outer leaves stay within reach of the kitten.
  const crowns = greens.map(([x, z, s]) => [x, z, round(1.05 * s)])
  const bank = [-54.6, -52.3, -50, -47.7, -45.4, -43.1, -40.8, -38.5, -36.3].map(x => [x, -33.7, 0.95])
  const solid = [
    ...line.solid,
    ...poles.solid,
    ...crowns,
    ...bank,
    [-67.4, -43.2, 2.1],
    ...fruits.map(f => [round(f.at[0]), round(f.at[1]), round(f.R * 0.86)])
  ]
  return {
    solid,
    meshes,
    rise,
    inside: insideKitchen,
    brush: greens.map(([x, z, s]) => ({ x, z, r: round(4.4 * s), h: round(4 * s) }))
  }
}
