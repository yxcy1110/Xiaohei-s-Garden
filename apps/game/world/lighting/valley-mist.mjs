// Low fog as a thin body of air, not as cards or a tint. After the garden is
// drawn, a picture of half its size walks each line of sight through the air
// above the ground, up to the depth that is already there. It gathers in the
// hollows and on the water, drifts with the wind, opens where the kitten has
// walked and takes the light of moon and lamps. grading.mjs lays it over the
// finished picture, matched by depth so that no edge gets a halo.
//
//  const mist=valleyMist(renderer,camera,u,env,sun)
//  mist.enqueue()                                 its program, while loading
//  mist.update(air,atmosphere,tint,wide,distance) state of this frame
//  mist.render(target)                            between scene and grading
//
// Time never moves here. A paused garden has paused fog, and a frame that is
// drawn twice is the same frame.
import * as T from '#three/three.module.js'
import { K } from '#game/world/terrain/units.mjs'
import { clamp, earth, height, random, smooth, water } from '#game/world/terrain/land.mjs'
import { mistDrift, mistSize, mistSpan } from '#game/world/systems/mist-field.mjs'
import { metric } from '#game/world/terrain/pot-line.mjs'
import { paving, pond } from '#game/world/terrain/valley.mjs'
import { lampAirGLSL, lampFieldGLSL } from './lamps.mjs'
import { mobile } from '#game/mobile.mjs'
const span = 272,
  cells = 136
// What the fog lies on: height of ground or water, how much gathers there,
// and the rim of the tray, where it thins out before the paper begins.
function hollows() {
  const lie = new Float32Array(cells * cells),
    pool = new Float32Array(cells * cells),
    rim = new Float32Array(cells * cells)
  for (let j = 0, k = 0; j < cells; j++)
    for (let i = 0; i < cells; i++, k++) {
      const x = ((i + 0.5) / cells - 0.5) * span,
        z = ((j + 0.5) / cells - 0.5) * span,
        m = metric(x, z),
        inside = m < 1.02,
        ground = inside ? Math.max(water, earth(x, z)) : water
      const shore = pond(x, z),
        paved = paving(x, z) > 0.1,
        // On the lawn it lies on the tips of the grass, not between the blades.
        turf = paved ? 0 : 0.75 * smooth(-0.5, 3, shore)
      lie[k] = inside ? Math.max(ground, Math.min(ground + 1.5, height(x, z, ground + 1.2))) + turf : water
      rim[k] = smooth(1, 0.87, m)
      const wet = smooth(3, -4, shore),
        low = smooth(9, 0.5, ground),
        yard = paved || (x > -13 && x < 61 && z > -94 && z < -47) ? 0.27 : 1
      // Rooms stay dry: the walls hold the fog out.
      const room =
        (x > -14 && x < 47 && z > -95 && z < -70) || (x > 31 && x < 62 && z > -73 && z < -46) ? 0 : 1
      pool[k] = (0.46 + 0.36 * low + 0.28 * wet) * yard * room
    }
  const soft = a => {
    const b = new Float32Array(a.length)
    for (let j = 0; j < cells; j++)
      for (let i = 0; i < cells; i++) {
        let s = 0,
          w = 0
        for (let v = -1; v <= 1; v++)
          for (let q = -1; q <= 1; q++) {
            const x = clamp(i + q, 0, cells - 1),
              z = clamp(j + v, 0, cells - 1),
              g = (2 - Math.abs(v)) * (2 - Math.abs(q))
            s += a[x + z * cells] * g
            w += g
          }
        b[i + j * cells] = s / w
      }
    return b
  }
  const H = soft(lie),
    P = soft(soft(pool)),
    R = soft(rim),
    data = new Uint16Array(cells * cells * 4),
    half = T.DataUtils.toHalfFloat
  for (let k = 0; k < cells * cells; k++) {
    data[k * 4] = half(H[k])
    data[k * 4 + 1] = half(P[k])
    data[k * 4 + 2] = half(R[k])
    data[k * 4 + 3] = half(1)
  }
  const t = new T.DataTexture(data, cells, cells, T.RGBAFormat, T.HalfFloatType)
  t.magFilter = t.minFilter = T.LinearFilter
  t.needsUpdate = true
  // The fog has run out seven units above the highest ground.
  t.userData.top = H.reduce((a, b) => Math.max(a, b), water) + 7
  return t
}
// A small tile of billows: three octaves of value noise that repeat.
function billows() {
  const n = 128,
    sum = new Float32Array(n * n)
  for (const [size, gain, seed] of [
    [8, 0.54, 51],
    [16, 0.29, 87],
    [32, 0.17, 133]
  ]) {
    const r = random(seed),
      grid = Float32Array.from({ length: size * size }, () => r())
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = (i * size) / n,
          y = (j * size) / n,
          a = Math.floor(x),
          b = Math.floor(y),
          u = smooth(0, 1, x - a),
          v = smooth(0, 1, y - b),
          g = (p, q) => grid[(p % size) + (q % size) * size]
        sum[i + j * n] +=
          gain *
          ((g(a, b) * (1 - u) + g(a + 1, b) * u) * (1 - v) +
            (g(a, b + 1) * (1 - u) + g(a + 1, b + 1) * u) * v)
      }
  }
  const data = new Uint8Array(n * n)
  for (let i = 0; i < data.length; i++) data[i] = Math.round(255 * clamp(sum[i], 0, 1))
  const t = new T.DataTexture(data, n, n, T.RedFormat)
  t.wrapS = t.wrapT = T.RepeatWrapping
  // No smaller levels: the march jumps between depths, so there is no usable
  // derivative to pick one. The finest billow is eight texels long, about
  // three pixels of the half size picture even in the view of the whole tray.
  t.magFilter = t.minFilter = T.LinearFilter
  t.needsUpdate = true
  return t
}
// The centre of a fog texel falls on the seam between texels of the full
// depth, where each driver rounds its own way. Both passes name the same one
// instead: `part` is full size over small size, `pixel` one over full size.
const depthSeatGLSL = `
 vec2 depthSeat(vec2 cell,vec2 part,vec2 pixel){return (ceil((cell+.5)*part)-.5)*pixel;}`
const vertexShader =
  'varying vec2 tex;void main(){tex=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}'
const fragmentShader = `
 #include <packing>
 varying vec2 tex;
 uniform sampler2D depth,lie,field,billow,shade;
 uniform mat4 unlens,shadeAt;
 uniform vec4 state,ray;
 uniform vec3 catAt,ambient,beam,drift;
 uniform vec4 lens,grid;
 uniform float paper;
 ${lampFieldGLSL}${lampAirGLSL}${depthSeatGLSL}
 vec3 place(float z){vec4 p=unlens*vec4(tex*2.-1.,z*2.-1.,1.);return p.xyz/p.w;}
 // Four neighbouring rays start at four depths. The four samples of
 // hazeOver() put them together again, so no grain is left in the picture.
 float start(vec2 p){vec2 i=mod(floor(p),2.);return .125+.25*(i.x+2.*abs(i.x-i.y));}
 float thick(vec3 p){
  vec4 g=textureLod(lie,p.xz/${span.toFixed(1)}+.5,0.);
  float h=max(0.,p.y-g.r);
  if(h>7.||g.b<.004)return 0.;
  vec2 off=abs(p.xz-catAt.xz)/${K.toFixed(5)};
  float here=1.-smoothstep(${(mistSpan * 0.42).toFixed(3)},${(mistSpan * 0.485).toFixed(3)},max(off.x,off.y));
  // Only the small patch following the kitten has a wake. Beyond its
  // fade the field contributes zero to all three terms.
  vec4 f=vec4(0.);
  if(here>0.)f=textureLod(field,p.xz/${(mistSpan * K).toFixed(5)}+.5/${mistSize}.,0.);
  float gap=(f.r*255.-128.)/110.*here,stir=f.a*here;
  vec2 slip=(f.gb*255.-128.)/50.*${K.toFixed(5)}*here,q=p.xz-drift.xy*${mistDrift.toFixed(3)}-slip;
  float n=.60*textureLod(billow,q*.0118+vec2(h*.011,0.),0.).r+.40*textureLod(billow,q*.047-vec2(0.,h*.045)+drift.z*.0016,0.).r;
  float puff=smoothstep(.33,.68,n+.05*stir);
  float body=exp(-h/(.75+1.75*puff+.55*g.g))*(1.-smoothstep(3.,7.,h));
  return g.g*g.b*body*(.52+.90*puff)*clamp(1.-1.45*gap,0.,2.1);
 }
 float sunlit(vec3 p){
  if(ray.w<.5)return 1.;
  vec4 s=shadeAt*vec4(p,1.);s.xyz/=s.w;
  if(max(abs(s.x-.5),abs(s.y-.5))>.499||s.z>1.)return 1.;
  return step(s.z-.002,unpackRGBAToDepth(textureLod(shade,s.xy,0.)));
 }
 // Light scattered towards the lens by clear damp air around a lamp, in
 // closed form. The depth of the picture cuts it off behind a wall.
 float aura(vec3 a,vec3 d,float L,vec3 S,float r){
  vec3 v=S-a;float b=dot(v,d),h=sqrt(max(0.,dot(v,v)-b*b)+r);
  return (atan((L-b)/h)+atan(b/h))/h;
 }
 void main(){
  float z=textureLod(depth,depthSeat(floor(gl_FragCoord.xy),grid.xy,grid.zw),0.).x;
  vec3 a=place(0.),b=place(min(z,.99999)),d=b-a;float L=length(d);d/=L;
  vec3 sum=vec3(0.);float left=1.;
  float t0=0.,t1=L;
  if(state.x>.003){
   // The layer between the water and a little above the highest meadow.
   const float low=-.5;float top=lens.w;
   if(abs(d.y)>1e-4){float s=(top-a.y)/d.y,e=(low-a.y)/d.y;t0=max(t0,min(s,e));t1=min(t1,max(s,e));}
   else if(a.y>top)t1=-1.;
   float A=dot(d.xz,d.xz),B=dot(a.xz,d.xz),C=dot(a.xz,a.xz)-19000.,D=B*B-A*C;
   if(D<0.)t1=-1.;else{D=sqrt(D);t0=max(t0,(-B-D)/A);t1=min(t1,(-B+D)/A);}
   if(t1>t0+.02){
    float n=lens.z,j=start(gl_FragCoord.xy),last=0.,reach=t1-t0;
    vec3 toCat=normalize(catAt-a);
    float mie=dot(d,ray.xyz),phase=.55+.75*pow(max(0.,.5+.5*mie),5.);
    for(float i=0.;i<16.;i++){
     if(i>=n||left<.02)break;
     // Samples close up towards the surface, where the fog lies.
     float s=(i+.47+.16*j)/n,e=(i+1.)/n,at=1.-pow(max(0.,1.-s),1.7),edge=1.-pow(max(0.,1.-e),1.7);
     float t=t0+reach*at,part=reach*(edge-last);last=edge;
     vec3 p=a+d*t;
     float rho=thick(p);
     if(rho<.002)continue;
     // The air right before the lens stays clear, and it is thinner along
     // the sight of the kitten. The rest is as thick as it is, or the path
     // behind the kitten would have no fog to be cut into.
     vec3 o=p-a;float side=length(o-toCat*dot(o,toCat))/${K.toFixed(5)};
     rho*=mix(smoothstep(.10,.50,t/lens.x)*mix(1.,.34+.66*smoothstep(.7,3.2,side),smoothstep(1.10,.82,t/lens.x)),1.,lens.y);
     float gone=1.-exp(-rho*state.x*state.y*part);
     vec3 light=ambient+beam*phase*sunlit(p);
     if(state.z>0.)light+=lampAir(p)*.62;
     sum+=left*gone*light;left*=1.-gone;
    }
   }
  }
  // Paper takes the halo too. A clear background has nothing to shine on.
  if(state.z>0.&&(z<.99999||paper>.5)){
   // Only around the two lamps in the open, and close around them. A glow laid
   // over a door or a window would be a veil in front of the room behind it,
   // and the long tails of the formula a brown film over everything.
   for(int i=4;i<6;i++){
    float seen=lampRow[i].w;
    if(seen<=0.||lampRow[i].r<=0.)continue;
    vec3 S=lampSeat[i];float n=aura(a,d,L,S,i==4?1.4:.9),n3=n*n*n,halo=n3*n/(n3+9.);
    // Its own shade cuts the halo off above, its tank cuts it off below.
    vec3 o=a+d*clamp(dot(S-a,d),0.,L)-S;float r=length(o);
    halo*=i==4?1.6*(1.-smoothstep(-1.,2.,o.y)):1.9*mix(1.,lampCage(-o/max(r,.01)),.6*smoothstep(.2,1.4,r));
    sum+=lampRow[i].rgb*seen*state.w*halo;
   }
  }
  gl_FragColor=vec4(sum,1.-left);
 }`
export function valleyMist(renderer, camera, u, env, sun) {
  const target = new T.WebGLRenderTarget(4, 4, {
    type: renderer.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
    depthBuffer: false,
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter
  })
  const field = new T.DataTexture(env.mist.data, mistSize, mistSize)
  field.wrapS = field.wrapT = T.RepeatWrapping
  field.magFilter = field.minFilter = T.LinearFilter
  field.needsUpdate = true
  const blank = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
  blank.needsUpdate = true
  const uniforms = {
    depth: { value: null },
    lie: { value: hollows() },
    field: { value: field },
    billow: { value: billows() },
    shade: { value: blank },
    unlens: { value: new T.Matrix4() },
    shadeAt: { value: sun.shadow.matrix },
    // Amount of fog, how fast it swallows light, lamps, damp air around them.
    state: { value: new T.Vector4() },
    // Towards the light. The last one says whether shadows may be read.
    ray: { value: new T.Vector4(0, 1, 0, 0) },
    ambient: { value: new T.Color() },
    beam: { value: new T.Color() },
    drift: { value: new T.Vector3() },
    catAt: u.focusAt,
    lampRow: u.lampRow,
    lampCat: u.lampCat,
    flyAt: u.flyAt,
    lampSeat: u.lampSeat,
    lampVeil: u.lampVeil,
    // Distance of the kitten, overview, samples, top of the fog.
    lens: { value: new T.Vector4(40, 0, 12, 11) },
    // Full size over small size, then one over full size: see depthSeat().
    grid: { value: new T.Vector4(2, 2, 1, 1) },
    paper: { value: 1 }
  }
  const { top } = uniforms.lie.value.userData
  const material = new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    blending: T.NoBlending
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  const plane = new T.Mesh(g, material),
    scene = new T.Scene(),
    flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  plane.frustumCulled = false
  scene.add(plane)
  const white = new T.Color(1, 1, 1),
    size = new T.Vector2()
  const mist = {
    target,
    material,
    active: false,
    enqueue() {
      const before = renderer.getRenderTarget()
      renderer.setRenderTarget(target)
      try {
        renderer.compile(scene, flat)
      } finally {
        renderer.setRenderTarget(before)
      }
    },
    update(air, fogColour, tint, wide, distance, direct, clear = false) {
      const { state, ray, ambient, beam, drift, lens } = uniforms
      const budget = u.renderBudget.value.y,
        glow = u.lampOn.value > 0.011 ? 1 : 0
      mist.active = air.haze > 0.004 || glow > 0
      if (!mist.active) return
      state.value.set(
        air.haze,
        0.185 + 0.035 * air.night,
        glow,
        glow *
          (0.02 + 0.026 * air.rain + 0.03 * air.haze + 0.012 * air.snow) *
          (0.3 + 0.7 * air.night + 0.2 * air.rain)
      )
      // Pale air by day, close to the light of the sky; never brighter than
      // paper. At night only the moon and the lamps are left in it.
      ambient.value.copy(fogColour).lerp(white, 0.5 + 0.14 * air.dawn)
      const bright = 0.6 + 0.24 * air.sun - 0.14 * air.night
      ambient.value.r *= tint[0] * bright
      ambient.value.g *= tint[1] * bright
      ambient.value.b *= tint[2] * bright
      beam.value.copy(sun.color).multiplyScalar(0.34 * air.sun * direct * (1 + 0.5 * air.dawn))
      beam.value.r *= tint[0]
      beam.value.g *= tint[1]
      beam.value.b *= tint[2]
      ray.value.set(u.sunVector.value.x, u.sunVector.value.y, u.sunVector.value.z, 0)
      const map = renderer.shadowMap.autoUpdate && budget > 0.6 ? sun.shadow.map : null
      if (map) {
        uniforms.shade.value = map.texture
        ray.value.w = 1
      } else uniforms.shade.value = blank
      drift.value.set(air.driftX, air.driftZ, air.elapsed)
      uniforms.paper.value = +!clear
      lens.value.set(distance, wide, mobile ? 6 : budget > 0.85 ? 12 : budget > 0.6 ? 9 : 6, top)
      if (env.mist.dirty) {
        field.needsUpdate = true
        env.mist.dirty = false
      }
    },
    // Reads the finished depth and leaves premultiplied fog in its target.
    render(source) {
      if (!mist.active) return null
      // On a large canvas the depth-aware reconstruction can cover a
      // three-pixel cell in light haze. Keep the fine grid for dense fog
      // and for smaller windows. Stay above the night haze peak (0.33)
      // so gusts at night do not keep reallocating the target.
      const fine = !mobile && u.renderBudget.value.y > 0.6
      const part =
        fine && (uniforms.state.value.x > 0.35 || Math.min(source.width, source.height) < 1080) ? 2 : 3
      size.set(Math.max(1, Math.ceil(source.width / part)), Math.max(1, Math.ceil(source.height / part)))
      if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y)
      uniforms.depth.value = source.depthTexture
      uniforms.grid.value.set(
        source.width / size.x,
        source.height / size.y,
        1 / source.width,
        1 / source.height
      )
      uniforms.unlens.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert()
      renderer.setRenderTarget(target)
      renderer.render(scene, flat)
      return target
    }
  }
  return mist
}
// The part inside grading.mjs. Four texels of the small picture are weighed
// by how close their depth is to the pixel, so grass keeps its outline. At a
// third of the size every third pixel lies exactly on a texel centre. The last
// digit of .499 keeps floor() off that seam, or each driver picks its own four.
export const mistOverGLSL = `${depthSeatGLSL}
 uniform sampler2D hazeMap;uniform vec3 hazeSize;uniform vec2 hazePart;
 vec4 hazeOver(vec2 uv,float z){
  if(hazeSize.z<.5)return vec4(0.);
  vec2 s=uv*hazeSize.xy-.499,i=floor(s),f=s-i;vec4 sum=vec4(0.);float all=0.;
  for(int k=0;k<4;k++){
   vec2 o=vec2(float(k-(k/2)*2),float(k/2)),at=(i+o+.5)/hazeSize.xy,b=mix(1.-f,f,o);
   float w=(b.x*b.y+.12)/(.004+abs(zAt(depthSeat(i+o,hazePart,pixel))-z)/max(1.,abs(z)));
   sum+=textureLod(hazeMap,at,0.)*w;all+=w;
  }
  return sum/all;
 }
`
