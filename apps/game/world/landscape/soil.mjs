import * as T from '#three/three.module.js'
import { earth, paths, bank, water, blocks, smooth, random } from '#game/world/terrain/land.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { metric } from '#game/world/terrain/pot-line.mjs'
import { paving, kitchen } from '#game/world/terrain/valley.mjs'
import { Batch } from './sculpt.mjs'
import { mobile } from '#game/mobile.mjs'
import { carpet } from './relief.mjs'
import { parcel } from './parcels.mjs'
import { slim } from './slim.mjs'
import { meadowLight } from '#game/world/lighting/meadow-light.mjs'
import {
  fieldGLSL,
  shadowVert,
  shadowFrag,
  shaded,
  soilSample
} from '#game/world/lighting/landscape-shader.mjs'
// Only shaders and the choice of the grass tiles read this map. Half a unit
// between two samples is enough on the small screen of a telephone.
const N = mobile ? 544 : 1088,
  L = 272,
  step = L / N
const F = T.DataUtils.toHalfFloat
// Height, worn trail distance, free vegetation and moisture. Sample the
// same atlas at the foot of a blade, a wave vertex and a ground pixel.
export function atlas() {
  const field = new Uint16Array(N * N * 4)
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = (i + 0.5 - N * 0.5) * step,
        z = (j + 0.5 - N * 0.5) * step,
        k = (i + N * j) * 4
      const h = earth(x, z),
        w = paving(x, z)
      // Nothing grows in the water, on the paving or beyond the edge.
      let v = w === 1 ? 0 : smooth(water - 0.05, water + 0.256, h)
      if (v) v *= smooth(1, 0.985, metric(x, z))
      if (
        v &&
        ((z > -23 && z < -13.35 && x > -79.08 && x < -54.58) ||
          blocks(x, z) >= h - 0.029 ||
          kitchen(x, z) < 1.04)
      )
        v = 0
      field[k] = F(h)
      field[k + 1] = F(w > 0.5 ? -3 : Math.min(5, paths(x, z)))
      field[k + 2] = F(v)
      field[k + 3] = F(smooth(water + 1.16, water, h))
    }
  const t = new T.DataTexture(field, N, N, T.RGBAFormat, T.HalfFloatType)
  t.magFilter = t.minFilter = T.LinearFilter
  t.needsUpdate = true
  return t
}
const vert =
  shadowVert +
  fieldGLSL +
  `
 varying vec3 pos,norm;
 void main(){
  pos=position;norm=normal;
  vec4 mark=footprint(pos.xz);
  pos.y+=.142*climateState.y*(1.-mark.a*.98)*smoothstep(-.274,-.08,pos.y);
  vec4 worldPosition=vec4(pos,1.);
  vec3 transformedNormal=mat3(viewMatrix)*normal;
  gl_Position=projectionMatrix*viewMatrix*worldPosition;
  #include <shadowmap_vertex>
 }`
const frag =
  shadowFrag +
  fieldGLSL +
  soilSample +
  meadowLight +
  `
 varying vec3 pos,norm;
 void main(){
  vec2 p=pos.xz;
  float d=length(pos-cameraPosition);
  vec4 info=soil(p);
  vec4 brush=footprint(p);
  float fringe=0.;
  float road=mix(info.g,4.,fringe);
  float wet=info.a;
  float h=pos.y;
  float wide=noise2d(p*.183+30.);
  float fine=noise2d(p*1.694+31.);
  float grain=noise2d(p*9.82);
  float stroke=noise2d(p*vec2(.565,1.3)+12.);
  float tilt=clamp(dot(normalize(norm),sunVector)*1.22,0.,1.);
  float bright=clamp(.19+.66*wide+.41*(fine-.5)+.15*(grain-.5),.03,.98);
  vec3 c=turfColour(p,mix(wide,stroke,.4),bright,weatherPass.w);
  vec3 front=rush(p),patches=heath(p);
  float longShot=smoothstep(39.,113.,d);
  vec3 sheen=turfColour(p*vec2(-.65,.41)+24.,.61*wide+.39*fine,bright,weatherPass.w);
  c=mix(c,sheen,longShot*.55);
  // Overhead, broad painted patches and tapered blade marks take over
  // from the near geometric sward. They are anchored in the turf.
  vec2 brushUV=vec2(p.x*.948+p.y*.319,p.y*.948-p.x*.319);
  vec2 bend=vec2(.613,.289)*sin(.361*brushUV.x-.142*brushUV.y);
  brushUV+=bend+vec2(.15,.24)*noise2d(p*.46);
  vec2 pen=brushUV*vec2(.373,1.41);
  float swatch=noise2d(p*.049+83.);
  float mid=noise2d(brushUV*vec2(.124,.327)+31.6);
  float flick=noise2d(pen+.105*groundWind.xy*flutter(p*.34));
  float blade=noise2d(pen*1.93+12.);
  float body=.27*swatch+.23*mid+.25*patches.x+.25*patches.y;
  float sunlit=smoothstep(.32,.69,body+.11*(flick-.43));
  vec3 meadow=mix(vec3(.15,.27,.042),vec3(.51,.603,.11),sunlit);
  meadow+=vec3(.122,.108,.046)*smoothstep(.652,.711,flick)*(.38+.76*mid);
  meadow-=vec3(.079,.071,.029)*(1.-smoothstep(.194,.282,blade));
  meadow+=vec3(.106,.099,.051)*smoothstep(.759,.809,blade)*sunlit;
  meadow*=.813+.148*mid+.212*wide;
  meadow=mix(meadow,meadow*vec3(1.54,.693,.496),weatherPass.w);
  c=mix(c,meadow,smoothstep(18.,77.,d)*.95);
  float plush=smoothstep(.17,.83,patches.x*.33+patches.y*.45+patches.z*.22);
  c*=mix(vec3(.51,.659,.837),vec3(.923,.954,.803),plush);
  c*=.957-.20*front.x+.43*front.y+.28*front.z;
  c+=vec3(.10,.089,.028)*front.x*smoothstep(.54,.806,patches.z);
  c*=mix(.71,1.,smoothstep(8.,52.,d));
  c=mix(c,vec3(.064,.228,.099),wet*.44);
  float walk=1.-smoothstep(.637,1.393,road+.57*(fine-.45)+.31*(grain-.51)+.33*(wide-.44));
  vec3 soil=mix(vec3(.272,.16,.079),vec3(.726,.494,.235),bright);
  soil*=.78+.31*stroke+.126*grain;
  float pebbles=smoothstep(.774,.836,grain)*smoothstep(.4,.89,wide);
  soil=mix(soil,vec3(.64,.565,.419),pebbles*.72);
  c=mix(c,soil,walk*.94);
  float pavingArea=1.-smoothstep(-1.9,-.78,road);
  c=mix(c,vec3(.309,.245,.169)*(.8+.29*wide+.15*grain),pavingArea);
  vec3 bank=mix(vec3(.10,.24,.173),vec3(.584,.422,.204),bright);
  c=mix(c,bank,(1.-smoothstep(-.37,-.084+fine*.11,h))*.91);
  c=mix(c,vec3(.022,.134,.136),1.-smoothstep(-1.776,-.27,h));
  vec3 dry=c;
  // Bare earth drinks more than turf. Water stands only where the path is
  // level; a basin fills from its middle and leaves a dark rim as it dries.
  float rain=climateState.x;
  float level=smoothstep(.955,.992,normalize(norm).y),bare=walk*(1.-pavingArea);
  c*=1.-rain*(.13+bare*(.24+.09*stroke));
  float basin=.55*wide+.27*fine+.18*stroke-mix(.83,.55,smoothstep(.08,.95,rain));
  float seam=.02+fwidth(basin),pools=bare*level*smoothstep(0.,seam,basin);
  float brim=bare*level*rain*exp(-pow(basin/(.024+seam*.5),2.));
  float glint=pow(clamp(1.-normalize(cameraPosition-pos).y,0.,1.),3.);
  c*=1.-.3*pools-.2*brim;
  c=mix(c,mix(vec3(.30,.41,.44),vec3(.53,.625,.655),glint)*(.45+.55*lightLevel),pools*(.16+.6*glint));
  vec3 powder=mix(vec3(.611,.725,.834),vec3(1.,.989,.96),.47+wide*.35+.14*grain);
  powder*=1.-brush.a*.427;
  c=mix(c,powder,smoothstep(-.22,-.03,h)*climateState.y);
  float shade=getShadowMask()*(.24+.76*tilt);
  float close=length(p-focusAt.xz)/${K.toFixed(4)};
  float contact=(1.-smoothstep(.18,1.49,close))*(1.-smoothstep(.12,1.31,(focusAt.y-h)/${K.toFixed(4)}));
  c*=(1.-.29*contact)*(1.-.59*brush.b*(1.-climateState.y));
  c=dayLight(c,p,shade);
  c*=mix(vec3(.896,1.027,.978),vec3(1.),shade);
  c=airlight(c,pos);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
 }`
export function grounds(parent, u, { batch = mobile } = {}) {
  u.terra.value = atlas()
  const mat = shaded(u, vert, frag)
  const tiles = []
  // Adapt tessellation to distance from the walking area. Adjacent
  // tiles share identical boundary vertices. Rays can pick the surface.
  const breaks = [-134, -102, -75, -48, -21, 4, 31, 58, 85, 110, 136]
  const counts = [70, 63, 59, 63, 65, 65, 63, 60, 64, 68]
  for (let a = 0; a < counts.length; a++)
    for (let b = 0; b < counts.length; b++) {
      const x0 = breaks[a],
        z0 = breaks[b],
        dx = breaks[a + 1] - x0,
        dz = breaks[b + 1] - z0
      const I = counts[a],
        J = counts[b]
      const g = new T.PlaneGeometry(dx, dz, I, J).rotateX(-Math.PI * 0.5).deleteAttribute('uv')
      const p = g.attributes.position,
        n = g.attributes.normal,
        roam = new Uint8Array(p.count)
      for (let j = 0; j <= J; j++)
        for (let i = 0; i <= I; i++) {
          const X = x0 + (i * dx) / I,
            Z = z0 + (j * dz) / J,
            k = i + j * (I + 1)
          const f = 1 / Math.max(1, metric(X, Z)),
            x = X * f,
            z = Z * f
          roam[k] = +(f < 1)
          p.setXYZ(k, x, earth(x, z) - 0.091 * paving(x, z), z)
        }
      if (Math.abs(x0) > 53 || Math.abs(z0) > 53 || x0 + dx > 53 || z0 + dz > 53) {
        const index = [],
          old = g.index.array
        for (let j = 0; j < old.length; j += 3) {
          const a = old[j],
            b = old[j + 1],
            c = old[j + 2]
          if (roam[a] && roam[b] && roam[c]) continue
          index.push(a, b, c)
        }
        if (!index.length) {
          g.dispose()
          continue
        }
        g.setIndex(index)
      }
      g.computeVertexNormals()
      for (let j = 0; j <= J; j++)
        for (let i = 0; i <= I; i++) {
          if (i && j && i !== I && j !== J) continue
          const k = i + (I + 1) * j,
            x = p.getX(k),
            z = p.getZ(k),
            f = 0.148
          const gx = earth(x - f, z) - earth(x + f, z),
            gz = earth(x, z - f) - earth(x, z + f),
            s = 1 / Math.hypot(gx, gz, 2 * f)
          n.setXYZ(k, gx * s, 2 * f * s, gz * s)
        }
      tiles.push({ geometry: g, a, b, I, J, fixed: roam })
    }
  const meshes = batch
    ? carpet(tiles, mat, water, u)
    : tiles.map(({ geometry: g }) => {
        g.computeBoundingBox()
        g.computeBoundingSphere()
        return new T.Mesh(g, mat)
      })
  for (const mesh of meshes) {
    mesh.receiveShadow = true
    mesh.name = '小院 · 草坡'
    parent.add(mesh)
  }
  return meshes
}
export function gravel(parent) {
  const r = random(77),
    b = new Batch()
  for (let i = 0; i < 47642; i++) {
    const x = 153 * (r() - 0.5),
      z = 158 * (r() - 0.5),
      a = r() * 6.283
    const shore = bank(x, z),
      trail = paths(x, z)
    if ((Math.abs(shore) > 1.54 && trail > 1.55) || paving(x, z) > 0.32 || blocks(x, z) > -Infinity) continue
    const h = earth(x, z)
    if (h < water - 0.067) continue
    const w = (0.029 + r() ** 2 * 0.133) * (Math.abs(shore) < 1.27 ? 1.46 : 0.91)
    const c = r() > 0.36 ? (r() > 0.47 ? 0xb7a57e : 0x817968) : 0xe5cf9a
    b.ball(c, x, h - 0.004, z, w, 0.21 * w, w * (0.461 + 0.361 * r()), [0.07, a, -0.03], 5, 0.226)
  }
  const mesh = b.send(parent, { name: '溪沙', cast: false })
  return mobile ? slim(parcel(mesh)) : mesh
}
