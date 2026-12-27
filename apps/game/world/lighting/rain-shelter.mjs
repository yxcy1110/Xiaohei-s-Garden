// What the sky can reach. One small map holds the highest solid surface of
// every column, so rain, splashes and puddles agree about roofs, the arch
// and the outline of the tray. It is baked once from the site plan.
import { awningGLSL } from '#game/world/courtyard/awning-plan.mjs'
import { airPaceGLSL } from '#game/world/systems/weather.mjs'
import * as T from '#three/three.module.js'
import { height, water, smooth, nearStones, blocks } from '#game/world/terrain/land.mjs'
import { paving, trail } from '#game/world/terrain/valley.mjs'
import { metric } from '#game/world/terrain/pot-line.mjs'
import { roofAt } from '#game/world/courtyard/eaves.mjs'
export { roofAt }
export const shelterSpan = 272,
  shelterSize = 512
const F = T.DataUtils.toHalfFloat
const steppingStone = (x, z) =>
  z > 38 && z < 72 && trail.some(([u, v, w, d]) => ((x - u) / w) ** 2 + ((z - v) / d) ** 2 < 0.8)
// Red: cover height. Green: inside the tray. Blue: flat stone that shows a
// ring. Alpha: how much a drop throws up again; water draws its own rings.
export function shelterAt(x, z) {
  const inside = smooth(1, 0.962, metric(x, z)),
    ground = height(x, z),
    roof = roofAt(x, z)
  if (roof > ground) return [roof, inside, 0, 0.62]
  if (ground <= water + 0.02) return [water, inside, 0, 0]
  const stone =
    paving(x, z) > 0.5 || blocks(x, z) > -Infinity || nearStones(x, z, -0.2) || steppingStone(x, z)
  return [ground, inside, +stone, stone ? 1 : 0.3]
}
export function shelterMap() {
  const n = shelterSize,
    step = shelterSpan / n,
    data = new Uint16Array(n * n * 4)
  for (let j = 0, k = 0; j < n; j++)
    for (let i = 0; i < n; i++, k += 4) {
      const x = (i + 0.5 - n / 2) * step,
        z = (j + 0.5 - n / 2) * step
      // Nothing falls on the paper around the tray.
      if (x * x + z * z > 156 * 156) continue
      const cell = shelterAt(x, z)
      for (let c = 0; c < 4; c++) data[k + c] = F(cell[c])
    }
  const t = new T.DataTexture(data, n, n, T.RGBAFormat, T.HalfFloatType)
  t.magFilter = t.minFilter = T.LinearFilter
  t.needsUpdate = true
  return t
}
export const shelterGLSL =
  awningGLSL +
  `
 uniform sampler2D shelter;
 vec4 coverAt(vec2 x){vec4 h=texture2D(shelter,x/${shelterSpan}.+.5);float edge=oilclothAt(x);return edge>h.r ? vec4(edge,h.g,0.,.42):h;}
 // Planar speed of the integrated drift. Weather.update() advances airDrift
 // by exactly this amount, so a streak always leans along its own path.
 ${airPaceGLSL}
 // Open sky straight above and back along the slanting fall. Lean is the
 // planar distance per unit of height.
 float openSky(vec3 p,vec2 lean){
  vec4 here=coverAt(p.xz);
  float open=smoothstep(-.06,.3,p.y-here.r)*here.g;
  float climb=max(0.,25.-p.y);
  float above=coverAt(p.xz-lean*climb).r;
  return open*(1.-smoothstep(24.7,25.4,above)*step(.01,climb));
 }
`
