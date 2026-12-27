// Drawing space shared by collision, posing and scene construction.
import { courtY as ground } from '#game/world/terrain/valley.mjs'
const S = Math.sin,
  C = Math.cos
// Outer radius, rim height, inner floor and the level of a full helping.
export const dishShape = { radius: 1.46, height: 0.62, well: 0.14, food: 0.5 }
// It stands in the open, off the way to the door, with room on every side.
export const dish = {
  x: 7,
  y: ground + 0.019, // on the flagstones
  z: -59.4,
  yaw: 0.35,
  radius: dishShape.radius,
  rim: dishShape.height,
  food: dishShape.food,
  // Heading of a kitten that eats: it stands to the west and looks east and a
  // little south, so a camera in the yard or on the bridge sees its face.
  approach: 1.2
}
// Keeps paws out of the food. Small on purpose: with the kitten's own margin
// its origin stops 3.03 from the centre, which is closer than it needs to eat.
export const dishSolid = [[dish.x, dish.z, 0.65]]
// Where to stand. At 3.1 the paw tips (1.12 ahead of the origin) clear the rim
// by half a unit; the lips rest 2.95 ahead and 3.3 up and only have to bow.
export const dishStand = (reach = 3.1, heading = dish.approach) => ({
  x: dish.x - S(heading) * reach,
  y: ground,
  z: dish.z - C(heading) * reach,
  yaw: heading
})

export const rocker = {
  x: 17.2,
  y: ground,
  z: -54.8,
  yaw: 0.42, // it looks towards (sin yaw, cos yaw)
  radius: 9.2,
  rest: -0.035, // empty, it leans back a little
  limit: 0.2, // either way; the runners reach far beyond this
  rate: 2.05, // free swing, radians per second
  settle: 0.42,
  seat: 3.25 // height of the cushion above the yard at rest
}
export const facing = [S(rocker.yaw), C(rocker.yaw)]
// Discs of the footprint, runners and headrest at full tilt included.
export const rockerSolid = [
  [1.9, 2.35],
  [-0.9, 2.35],
  [-3.3, 1.95]
].map(([d, r]) => [rocker.x + facing[0] * d, rocker.z + facing[1] * d, r])

export const table = { x: 26.1, z: -55.6, y: ground + 5.1, half: 4 }
