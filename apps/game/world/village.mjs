import { earth } from '#game/world/terrain/land.mjs'
import { kitchenGarden } from '#game/world/garden/kitchen.mjs'
import { courtyard } from '#game/world/courtyard/courtyard.mjs'
export function village(scene, u) {
  const house = courtyard(scene, u),
    plot = kitchenGarden(scene, u, earth)
  return {
    house,
    plot,
    walls: house.walls,
    solid: [...house.solid, ...plot.solid],
    update(air, motion) {
      house.update(air.elapsed, air, motion?.chair.x)
    }
  }
}
