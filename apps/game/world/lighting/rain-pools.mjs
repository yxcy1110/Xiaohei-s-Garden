// A thin film of water on the yard's flagstones. It lies four millimetres
// above the paw plane at life size, just over the highest stone. Puddles
// gather in shallow basins and below the eaves, then shrink as they dry.
import * as T from '#three/three.module.js'
import { fieldGLSL } from './landscape-shader.mjs'
import { shelterGLSL, roofAt } from './rain-shelter.mjs'
import { minute } from './rain-brush.mjs'
import { paving, quayLine, courtY } from '#game/world/terrain/valley.mjs'
import { MID, EAVE, WEAVE, RIDGE, FRONT, WX, WE, WZ, X0 } from '#game/world/courtyard/house-plan.mjs'
export const filmY = courtY + 0.08
const f = v => '(' + v.toFixed(3) + ')'
const vertex = `
 varying vec3 pos;
 void main(){pos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`
const fragment =
  fieldGLSL +
  shelterGLSL +
  `
 uniform float beat;
 uniform vec3 sightAt;
 varying vec3 pos;
 // Two sets of cells, each drop opens in its own time.
 vec2 ringlets(vec2 p,out float line){
  vec2 sum=vec2(0.);
  for(int i=0;i<2;i++){
   vec2 q=p/(1.7+.9*float(i))+float(i)*17.3,id=floor(q);
   float h=hash2d(id),turns=52.+floor(24.*h),c=h*9.+turns*beat/${minute}.,n=mod(floor(c),turns),life=fract(c);
   vec2 o=fract(q)-.5-.4*(vec2(hash2d(id+n),hash2d(id-n+7.))-.5);
   float l=length(o),x=(l-life*.42)*21.;
   sum+=o/max(l,.02)*sin(x*1.7)*exp(-x*x*.42)*(1.-life);
  }
  line=length(sum);
  return sum;
 }
 // The house and the kitten, as a brush would hint at them in wet stone.
 vec3 mirrored(vec3 p,vec3 r,vec3 sky){
  vec3 wall=vec3(.60,.53,.41),beam=vec3(.17,.095,.045),tiles=vec3(.055,.085,.1);
  float hit=1e4,top=22.4,wide=1.;
  // The free corners of the house bleed out, more so with distance.
  if(r.z<-.001){
   float t=(${f(FRONT)}-p.z)/r.z,x=p.x+r.x*t,m=.5+.07*t;
   if(t>0.&&x>${f(X0)}-m&&x<${f(WX)}){hit=t;wide=smoothstep(-m,m,x-${f(X0)});}
   t=(${f(WZ)}-p.z)/r.z;x=p.x+r.x*t;m=.5+.07*t;
   if(t>0.&&t<hit&&x>${f(WX)}&&x<${f(WE)}+m){hit=t;top=20.6;wide=smoothstep(-m,m,${f(WE)}-x);}
  }
  if(r.x>.001){
   float t=(${f(WX)}-p.x)/r.x,z=p.z+r.z*t;
   if(t>0.&&t<hit&&z>${f(FRONT)}&&z<${f(WZ)}){hit=t;top=20.6;wide=1.;}
  }
  vec3 c=sky;
  if(hit<9e3){
   float y=p.y+r.y*hit;
   vec3 house=mix(wall,beam,smoothstep(top-1.6,top-1.1,y));
   house=mix(house,tiles,smoothstep(top+1.2,top+2.,y));
   // Deeper and cooler than the wall itself, or the water reads as dry stone.
   house*=vec3(.66,.74,.80)*(.4+.6*lightLevel);
   // Far from the wall ripples have long mixed roof and sky.
   house=mix(house,sky*.62,.8*smoothstep(12.,52.,hit));
   c=mix(sky,house,wide*(1.-smoothstep(top+9.,top+11.5,y)));
  }
  vec3 o=(p-sightAt)/vec3(3.2,3.7,3.2),e=r/vec3(3.2,3.7,3.2);
  float a=dot(e,e),b=dot(o,e),m=dot(o,o)-b*b/a;
  return mix(c,vec3(.022,.025,.034),(1.-smoothstep(.72,1.08,m))*step(b,0.)*.86);
 }
 void main(){
  float wet=climateState.x,rain=weatherPass.y;
  // Standing water outlasts the damp stone around it.
  float film=smoothstep(.02,.6,wet)*(1.-smoothstep(.12,.55,climateState.y));
  if(film<.004)discard;
  vec2 p=pos.xz;
  vec4 land=coverAt(p);
  // Dry below the roof, ragged where the wind carries a little rain in.
  vec2 stray=2.6*vec2(noise2d(p*.62+5.)-.5,noise2d(p*.62+47.)-.5)+.7*vec2(noise2d(p*2.3)-.5);
  float open=1.-smoothstep(.3,9.,coverAt(p+stray).r-pos.y);
  float edge=smoothstep(.7,.97,land.b)*open;
  if(edge<.004)discard;
  float large=noise2d(p*vec2(.105,.145)+7.),mid=noise2d(p*.33+31.),fine=noise2d(p*.98+3.);
  float basin=.54*large+.31*mid+.15*fine;
  vec2 front=vec2(max(0.,max(${f(X0 - 2)}-p.x,p.x-${f(RIDGE - WEAVE)})),p.y-${f(MID + EAVE + 0.9)});
  vec2 flank=vec2(p.x-${f(RIDGE - WEAVE - 0.9)},max(0.,max(${f(MID + EAVE)}-p.y,p.y-${f(WZ + 2.6)})));
  basin+=.12*exp(-.55*min(dot(front,front),dot(flank,flank)));
  float level=basin-mix(.86,.585,film);
  float blur=max(.012,fwidth(level)*1.2),pool=smoothstep(-blur,blur+.016,level)*edge;
  vec3 eye=normalize(mix(cameraPosition-pos,300.*vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]),smoothstep(40.,210.,overlook)));
  float px=max(length(dFdx(p)),length(dFdy(p))),line=0.;
  vec2 slope=vec2(noise2d(p*.8+airDrift.xy*1.1)-.5,noise2d(p*.8+41.-airDrift.xy*.9)-.5)*(.02+.035*min(1.5,groundWind.z));
  float lively=renderBudget.z*rain*(1.-smoothstep(.07,.3,px));
  if(pool*lively>.01)slope+=ringlets(p,line)*.2*lively;
  vec3 n=normalize(vec3(-slope.x,1.,-slope.y)),r=reflect(-eye,n);
  r=normalize(vec3(r.x,max(.05,r.y),r.z));
  vec3 grey=mix(vec3(.43,.53,.58),vec3(.62,.70,.71),smoothstep(.1,.9,r.y));
  vec3 sky=mix(mix(vec3(.72,.80,.77),vec3(.44,.61,.67),r.y),grey,max(rain,smoothstep(.3,.9,weatherPass.x)));
  sky=mix(sky,vec3(.96,.62,.38),airDrift.w*.75)*(.62+.38*lightLevel);
  vec3 seen=renderBudget.w>.3?mirrored(pos,r,sky):sky;
  // Rounder than true Fresnel: at a playing angle the wash already shows
  // the wall, straight from above it stays clear and only darkens.
  float facing=clamp(dot(n,eye),0.,1.),fresnel=pow(1.-facing,1.6);
  // Long level strokes, always across the line of sight.
  vec2 flat_=eye.xz/max(.05,length(eye.xz));
  float dash=noise2d(vec2(dot(p,vec2(-flat_.y,flat_.x))*.24,dot(p,flat_)*1.35)+9.);
  float shine=clamp(.09+.88*fresnel+.2*smoothstep(.54,.7,dash)*smoothstep(1.,.3,eye.y),0.,.8);
  // Pigment collects at the rim of the wash.
  float rim=exp(-pow(level/(.014+blur*.5),2.))*edge*film;
  float clear=1.-pool*(.36+.12*smoothstep(0.,.14,level))-.24*rim;
  float a=1.-max(.06,clear)*(1.-pool*shine);
  vec3 c=seen*pool*shine+vec3(.70,.81,.83)*min(.16,line*.22*lively)*pool;
  // The pad presses the film away around each footprint.
  a*=1.-.4*footprint(p).b;
  if(a<.004)discard;
  c=airlight(c/max(a,.02),pos);
  // Water has no pigment to be lit: it only mirrors the lamps, broken by the
  // same ripples as the wall. Falling rain also roughens it below the size of
  // a ripple. The stone under it is lit by itself.
  lampFace=n;lampKnown=2.;lampDye=vec3(.0002);lampGloss=pool/max(a,.02);lampRough=.006+.022*rain+.01*min(1.5,groundWind.z);
  gl_FragColor=vec4(c,a);
 }
`
function sheet() {
  const verts = [],
    index = [],
    s = 2.05
  // Cells of the open yard. The quay edge keeps its dry coping stone.
  for (let x = -77.4; x < 60.4; x += s)
    for (let z = -93.8; z < -13; z += s) {
      const u = x + s / 2,
        v = z + s / 2
      if (!paving(u, v) || v > quayLine(u) - 0.9) continue
      if (roofAt(u, v) > 0 && (v < FRONT - 1 || (u > WX + 1 && v < WZ - 1))) continue
      const k = verts.length / 3
      verts.push(x, filmY, z, x + s, filmY, z, x + s, filmY, z + s, x, filmY, z + s)
      index.push(k, k + 2, k + 1, k, k + 3, k + 2)
    }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  g.setIndex(index)
  g.computeBoundingSphere()
  return g
}
export function yardPools(scene, shared) {
  const mesh = new T.Mesh(
    sheet(),
    new T.ShaderMaterial({
      uniforms: shared,
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthWrite: false
    })
  )
  mesh.name = '院子 · 积水'
  // Above the paving, below the kitten's contact shade.
  mesh.renderOrder = 1.2
  scene.add(mesh)
  return {
    mesh,
    update(air) {
      mesh.visible = air.wetness > 0.06 && air.snowPack < 0.55
    }
  }
}
