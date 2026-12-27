import * as T from '#three/three.module.js'
import { H, mix, clamp, smooth } from './courtyard-kit.mjs'

// The white-walled house in the courtyard: a long hall under barrel tiles
// and a low side wing whose gable looks towards the yard. Art units.
// The yard is at y=1.65 and +z points towards the viewer.
import { courtY as ground } from '#game/world/terrain/valley.mjs'
const floor = 2.65
const X0 = -13,
  X1 = 46,
  FRONT = -70.6,
  BACK = -94,
  MID = -81,
  WX = 32,
  WE = 61,
  WZ = -47,
  RIDGE = 46.5,
  EAVE = 16.6,
  WEAVE = 17.2,
  CUT = 10.667
const lime = new T.Color(0xfbf3e4),
  slate = [0x4f6a76, 0x5b7681, 0x466069, 0x648089, 0x4b656e, 0x5e7579, 0x405963, 0x6c8488]
const stone = [0xb2ada0, 0xc0b8a6, 0xa3a299, 0xcac1ad, 0xa8aba4, 0xb8ae9b],
  seal = 0xe6dcc6,
  board = 0xb28658
const door = [16.4, 1.2, 29.2, 17.9, 1.75],
  lattice = [-7.4, 11.8, 8.4, 18.1, 1.15]
// ---- roof surfaces -------------------------------------------------------
const mainY = (x, z) => {
  const d = Math.abs(z - MID),
    u = Math.abs(x - 16.5) / 31.5
  return (
    33.2 -
    0.605 * d +
    0.0035 * d * d +
    (0.5 * smooth(0.74, 1.02, u) - 0.22 * (1 - Math.min(1, u * u))) * Math.exp(-d * 0.11) +
    0.3 * smooth(0.82, 1, u) * smooth(9, 17, d) +
    0.07 * Math.sin(x * 0.35 + d * 0.3) +
    0.045 * Math.sin(x * 0.9 - d * 0.5)
  )
}
const wingY = (x, z) => {
  const d = Math.abs(x - RIDGE),
    e = smooth(-54, -44.4, z)
  return (
    28.9 -
    0.47 * d +
    0.0032 * d * d +
    0.4 * e * Math.exp(-d * 0.13) +
    0.28 * e * smooth(9, 17, d) +
    0.06 * Math.sin(z * 0.42 + d * 0.3) +
    0.04 * Math.sin(z - d * 0.6 + 1)
  )
}
// Distance from the main ridge at which the two slopes meet, for a given x.
const valley = x => {
  let a = 0,
    b = EAVE
  for (let i = 0; i < 18; i++) {
    const d = (a + b) / 2
    mainY(x, MID + d) > wingY(x, MID + d) ? (a = d) : (b = d)
  }
  return (a + b) / 2
}
const joint = Array.from({ length: 40 }, (_, i) => valley(29 + i * 0.5)),
  cleft = x => {
    const u = clamp((x - 29) / 0.5, 0, 38.999),
      i = Math.floor(u)
    return mix(joint[i], joint[i + 1], u - i)
  }
// Columns of barrel tiles on the main roof and along both sides of the wing.
const tiles = {
  west: { u0: -15, u1: CUT, cols: 9 },
  hall: { u0: CUT, u1: 48, cols: 13 },
  wing: { u0: -79, u1: -44.4, cols: 13 }
}
// Tiles left out where one roof runs under the other.
const skipMain = (x, z) => x > 30 && z > MID && mainY(x, z) < wingY(x, z) - 1.0
const skipWing = (x, z) =>
  x < 49 ? z < -66.4 && (mainY(x, z) > wingY(x, z) + 1.0 || z < MID + 3) : z < -72.7
const front = (b, z, fn) => b.within(0, 0, z, 0, fn),
  rear = (b, z, fn) => b.within(0, 0, z, Math.PI, fn),
  west = (b, x, fn) => b.within(x, 0, 0, -H, fn),
  east = (b, x, fn) => b.within(x, 0, 0, H, fn)

export {
  ground,
  floor,
  X0,
  X1,
  FRONT,
  BACK,
  MID,
  WX,
  WE,
  WZ,
  RIDGE,
  EAVE,
  WEAVE,
  CUT,
  lime,
  slate,
  stone,
  seal,
  board,
  door,
  lattice,
  mainY,
  wingY,
  cleft,
  tiles,
  skipMain,
  skipWing,
  front,
  rear,
  west,
  east
}
