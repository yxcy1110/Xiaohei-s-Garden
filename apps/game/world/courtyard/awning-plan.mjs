// One plan in drawing units. Rain, surface wetness and the mesh all read
// the same leading edge. The board on the washing line is over its right end.
import { courtY } from '#game/world/terrain/valley.mjs'
import { fade } from '#core/math.mjs'
import { lineLength, poles } from './cloth-wind.mjs'

const [[x0, z0], [x1, z1]] = poles
const turn = -Math.atan2(z1 - z0, x1 - x0)
export const washHeight = 17.2
export const washCentre = lineLength - 1.59
export const rack = { x: -21.2, z: -63.2, turn: 0.42 }
export const rackSize = { length: 11.2, depth: 5.4, height: 4.1 }
export const overLine = {
  x: x0 + washCentre * Math.cos(turn),
  z: z0 - washCentre * Math.sin(turn),
  turn,
  width: 4.87,
  depth: 4.88,
  back: courtY + washHeight + 1.5,
  pitch: 0.167,
  roll: 0.14
}
export const overFood = {
  ...rack,
  width: 11.96,
  depth: 6.06,
  back: courtY + rackSize.height + 1.92,
  pitch: 0.122,
  roll: 0.076
}
// Pull in at the first shower. Leave the cloth under cover until the
// rain has drained or snow on the rails has thawed.
export function awningPull(air) {
  const coming = Math.max((air.rain || 0) * 1.37, (air.snow || 0) * 1.74)
  const staying = Math.max((air.wetness || 0) * 1.54, (air.snowPack || 0) * 3.9)
  return Math.max(fade(coming, 0.012, 0.84), fade(staying, 0.15, 0.95))
}
const fix = x => x.toFixed(6)
function query(p) {
  const { turn, x, z, width, depth, back, pitch, roll } = p
  return `{
   vec2 delta=point-vec2(${fix(x)},${fix(z)});
   vec2 along=vec2(${fix(Math.cos(turn))},${fix(-Math.sin(turn))});
   float d=dot(delta,vec2(-along.y,along.x))+${fix(depth * 0.5)};
   if(abs(dot(delta,along))<${fix(width * 0.5)}&&d>=0.&&d<${fix(depth)}*mix(${fix(roll)},1.,shelterPull))
    return ${fix(back)}-d*${fix(pitch)};
  }`
}
export const awningGLSL = `
 uniform float shelterPull;
 float oilclothAt(vec2 point) {
  if(point.x< -30.||point.x> -12.||point.y< -80.||point.y> -56.)return -100.;
  ${query(overLine)}
  ${query(overFood)}
  return -100.;
 }
`
