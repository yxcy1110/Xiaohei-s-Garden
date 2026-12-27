// What one pixel of a leaf costs on a phone. There the picture has more pixels
// than a crown has corners, so whatever is the same all over a leaf moves to
// its corners, and what remains is looked up instead of worked out. Colours,
// strokes, soft shadow edges and the night stay those of the desktop, whose
// shaders never come here.
//
//  wash(material)   five looks at the shadow map for seventeen, one look at a
//                   table for the four hashes of each noise, drifting clouds
//                   at the corners
//
// A shader that no longer contains the text looked for here is left alone: it
// is drawn as before, only slower. hand-grove.test.mjs reports it.
import * as T from '#three/three.module.js'
import { mobile } from '#game/mobile.mjs'

// ---- the shadow map -------------------------------------------------------
// three.js averages 17 places in a square of two shadow radii. These five have
// the same middle and the same spread (.441 r² along either axis), turned so
// that no two of them share a row or a column: the soft edge is as wide.
const [a, b] = [0.996, 0.332]
export const looks = [
  [0, 0],
  [a, b],
  [-b, a],
  [-a, -b],
  [b, -a]
]
const pars = '#include <shadowmap_pars_fragment>',
  square = /(#if defined\( SHADOWMAP_TYPE_PCF \)\n)[\s\S]*?(\t*#elif defined\( SHADOWMAP_TYPE_PCF_SOFT \))/
const fewer = T.ShaderChunk.shadowmap_pars_fragment.replace(
  square,
  (_, first, last) =>
    `${first} vec2 wide=vec2(shadowRadius)/shadowMapSize;
 shadow=.2*(${looks
   .map(([x, y]) => `texture2DCompare(shadowMap,shadowCoord.xy+wide*vec2(${x},${y}),shadowCoord.z)`)
   .join('+')});
${last}`
)
export const fewLooks = source => source.replace(pars, () => fewer)

// The same five looks for a shader that takes its light at the corners.
// It has to follow shadowmap_pars_vertex and to run after shadowmap_vertex.
export const cornerShade = `
 #include <packing>
 uniform bool receiveShadow;
 #if defined(USE_SHADOWMAP)&&NUM_DIR_LIGHT_SHADOWS>0
 uniform sampler2D directionalShadowMap[NUM_DIR_LIGHT_SHADOWS];
 float sunAt(vec2 at,float z){
  float d=unpackRGBAToDepth(texture2D(directionalShadowMap[0],at));
  #ifdef USE_REVERSED_DEPTH_BUFFER
  return step(d,z);
  #else
  return step(z,d);
  #endif
 }
 #endif
 float shadeHere(){
  #if defined(USE_SHADOWMAP)&&NUM_DIR_LIGHT_SHADOWS>0
  if(!receiveShadow)return 1.;
  DirectionalLightShadow s=directionalLightShadows[0];
  vec3 q=vDirectionalShadowCoord[0].xyz/vDirectionalShadowCoord[0].w;
  q.z+=s.shadowBias;
  if(any(lessThan(q.xy,vec2(0.)))||any(greaterThan(q,vec3(1.))))return 1.;
  vec2 wide=vec2(s.shadowRadius)/s.shadowMapSize;
  return mix(1.,.2*(${looks.map(([x, y]) => `sunAt(q.xy+wide*vec2(${x},${y}),q.z)`).join('+')}),s.shadowIntensity);
  #else
  return 1.;
  #endif
 }
`

// ---- hashes ------------------------------------------------------------------
// hash2d() of landscape-shader.mjs at whole numbers, in single precision.
const f = Math.fround,
  fract = x => f(x - Math.floor(x))
export function hash(x, y) {
  let p = fract(f(f(x) * f(0.1209))),
    q = fract(f(f(y) * f(0.1073))),
    r = fract(f(f(x) * f(0.0997)))
  const d = f(f(f(p * f(q + f(33.33))) + f(q * f(r + f(33.33)))) + f(r * f(p + f(33.33))))
  p = f(p + d)
  q = f(q + d)
  r = f(r + d)
  return fract(f(f(p + q) * r))
}
// Rows from `first` on, repeated for ever. The lawn asks for noise between
// -40 and 180: there the table says what the ground beside it works out.
export const noiseSide = 256,
  noiseFirst = -56
function table(side, first, format, offsets) {
  const n = offsets.length,
    data = new Uint8Array(side * side * n)
  for (let y = first; y < first + side; y++)
    for (let x = first; x < first + side; x++) {
      const at = ((y & (side - 1)) * side + (x & (side - 1))) * n
      offsets.forEach((o, i) => (data[at + i] = Math.round(hash(x + o, y + o) * 255)))
    }
  const t = new T.DataTexture(data, side, side, format)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = t.minFilter = T.LinearFilter
  t.needsUpdate = true
  return t
}
// noises: 64 KB, plates: the three numbers of a plate of bark, 16 KB.
export const washUniforms = mobile
  ? {
      noiseMap: { value: table(noiseSide, noiseFirst, T.RedFormat, [0]) },
      plateMap: { value: table(64, -32, T.RGBAFormat, [3.1, 17.7, 9.3, 0]) }
    }
  : {}
// A linear filter mixes the four corners exactly as noise2d() does, once the
// place between them has been eased.
const noise = /float noise2d\(vec2 x\)\{[\s\S]*?\n \}/,
  lookup = `uniform sampler2D noiseMap;
 float noise2d(vec2 x){
  vec2 i=floor(x),u=x-i;
  return texture2D(noiseMap,(i+u*u*(3.-2.*u)+.5)/${noiseSide}.).r;
 }`
export const fewHashes = source => source.replace(noise, lookup)
export const platesGLSL = `
 uniform sampler2D plateMap;
 vec3 plateOf(vec2 c){return texelFetch(plateMap,ivec2(c)&63,0).xyz;}`

// Two strokes of the brush that only show on a leaf several pixels wide.
export const strokes = (pool, hair) =>
  mobile
    ? `float pool=.5,hair=.5;if(near>0.){pool=noise2d(${pool});hair=noise2d(${hair});}`
    : `float pool=noise2d(${pool}),hair=noise2d(${hair});`

// ---- clouds --------------------------------------------------------------------
// Their shadows are some twenty units wide, a leaf is one.
const cloud = /float cloudField\(vec2 x\)\{[\s\S]*?\n \}/,
  corner = '#include <shadowmap_vertex>'
export function wash(material) {
  if (!mobile) return material
  let { vertexShader: vs, fragmentShader: fs } = material
  Object.assign(material.uniforms, washUniforms)
  fs = fewHashes(fewLooks(fs))
  if (cloud.test(vs) && cloud.test(fs) && vs.includes(corner)) {
    vs = 'varying float vCloud;\n' + vs.replace(corner, corner + '\n vCloud=cloudField(worldPosition.xz);')
    fs = fs.replace(cloud, 'varying float vCloud;\n float cloudField(vec2 x){return vCloud;}')
  }
  material.vertexShader = vs
  material.fragmentShader = fs
  return material
}
