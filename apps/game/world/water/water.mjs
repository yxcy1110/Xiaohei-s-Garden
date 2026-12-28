// 小院溪流与荷塘共用水面与交互波场。
// Look through the surface first: refracted pebbles under a real caustic
// net, light lost by depth, and only then the ripples and what they mirror.
// Two small tiles are computed once. Mip levels keep the far view calm.
import * as T from '#three/three.module.js'
import { wavePitch } from '#game/world/systems/wave-field.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { bank, water, smooth, clamp, mix, random } from '#game/world/terrain/land.mjs'
import { currentAt } from './current.mjs'
export { currentAt }
import {
  fieldGLSL,
  wavesGLSL,
  soilSample,
  shadowVert,
  shadowFrag,
  shaded
} from '#game/world/lighting/landscape-shader.mjs'
import { opticsGLSL } from './water-optics.mjs'
import { iceGLSL, seasonUniforms } from '#game/world/seasons/season-view.mjs'
import { causticVolume } from './water-caustics.mjs'
import { mobile } from '#game/mobile.mjs'
import { handHead, handMain, handSheet, onlyLikeness } from './water-hand.mjs'
const TAU = Math.PI * 2
// ---- tiles ---------------------------------------------------------------
function tile(data, n) {
  const t = new T.DataTexture(data, n, n)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = mobile ? 2 : 8
  t.needsUpdate = true
  return t
}
// A periodic patch of open water: many small sines, whole numbers of waves
// per tile. Returns height and slope on an n x n grid.
function patch(n, seed, low, high, fall) {
  const r = random(seed),
    h = new Float32Array(n * n),
    sx = new Float32Array(n * n),
    sz = new Float32Array(n * n)
  const cx = new Float32Array(n),
    dx = new Float32Array(n),
    cz = new Float32Array(n),
    dz = new Float32Array(n)
  for (let m = 0; m < 84; m++) {
    const k = low * (high / low) ** ((m + r()) / 84),
      a = r() * TAU,
      u = Math.round(k * Math.cos(a)),
      v = Math.round(k * Math.sin(a)),
      l = Math.hypot(u, v)
    const f = r() * TAU,
      amp = l ** -fall
    if (!l) continue
    for (let i = 0; i < n; i++) {
      cx[i] = Math.cos((TAU * u * i) / n + f)
      dx[i] = Math.sin((TAU * u * i) / n + f)
      cz[i] = Math.cos((TAU * v * i) / n)
      dz[i] = Math.sin((TAU * v * i) / n)
    }
    for (let j = 0, q = 0; j < n; j++)
      for (let i = 0; i < n; i++, q++) {
        const c = cx[i] * cz[j] - dx[i] * dz[j],
          s = dx[i] * cz[j] + cx[i] * dz[j]
        h[q] += amp * c
        sx[q] -= amp * u * s
        sz[q] -= amp * v * s
      }
  }
  const unit = (...a) => {
    let e = 0
    for (const f of a) for (const v of f) e += v * v
    e = Math.sqrt(e / a.length / n / n)
    for (const f of a) for (let i = 0; i < f.length; i++) f[i] /= e
  }
  unit(h)
  unit(sx, sz)
  return { h, sx, sz }
}
// Red, green: slope. Blue: height. Alpha: ridged frost for winter ice.
function rippleTile() {
  const n = 256,
    w = patch(n, 5309, 2, 15, 1.62),
    frost = patch(n, 7127, 5, 34, 1.15),
    data = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    data[4 * i] = clamp(128 + 42 * w.sx[i], 0, 255)
    data[4 * i + 1] = clamp(128 + 42 * w.sz[i], 0, 255)
    data[4 * i + 2] = clamp(128 + 42 * w.h[i], 0, 255)
    data[4 * i + 3] = clamp(255 * (1 - 0.8 * Math.abs(frost.h[i])), 0, 255)
  }
  return tile(data, n)
}
// River pebbles, laid like the section drawing: sand, then small stones,
// then larger ones. Square-root colour; alpha says stone or gap.
function pebbleTile() {
  const n = 512,
    r = random(20931),
    f = new Float32Array(n * n * 4)
  const tone = [
    [0.6, 0.5, 0.34],
    [0.47, 0.44, 0.35],
    [0.35, 0.4, 0.36],
    [0.7, 0.62, 0.46],
    [0.45, 0.33, 0.22],
    [0.31, 0.36, 0.35],
    [0.56, 0.53, 0.45]
  ]
  for (let i = 0; i < n * n; i++) {
    const g = 0.82 + 0.3 * r()
    f[4 * i] = 0.3 * g
    f[4 * i + 1] = 0.27 * g
    f[4 * i + 2] = 0.18 * g
    f[4 * i + 3] = 0.12
  }
  const lay = R => {
    const X = r() * n,
      Z = r() * n,
      a = r() * TAU,
      ca = Math.cos(a),
      sa = Math.sin(a),
      flat = 0.62 + 0.33 * r(),
      c = tone[Math.floor(r() * tone.length)],
      g = 0.8 + 0.38 * r(),
      p1 = r() * TAU,
      p2 = r() * TAU,
      vein = r() < 0.3 ? 1 : 0,
      va = r() * 3
    const e = Math.ceil(R * 1.25)
    for (let j = -e; j <= e; j++)
      for (let i = -e; i <= e; i++) {
        const u = (i * ca + j * sa) / R,
          v = (j * ca - i * sa) / (R * flat)
        // The outline wavers by less than a tenth, so this is surely outside.
        if (Math.abs(u) > 1.29 || Math.abs(v) > 1.29) continue
        const l = Math.abs(u) ** 2.4 + Math.abs(v) ** 2.4
        if (l > 1.83) continue
        const q = Math.atan2(v, u),
          d = Math.pow(l, 1 / 2.4) * (1 + 0.055 * Math.sin(2 * q + p1) + 0.04 * Math.sin(3 * q + p2))
        const k = (Math.floor(X + i) & 511) + (Math.floor(Z + j) & 511) * n
        if (d > 1.16) continue
        if (d > 1) {
          // contact shade on the stones below
          const s = 1 - 0.42 * smooth(1.16, 1, d)
          f[4 * k] *= s
          f[4 * k + 1] *= s
          f[4 * k + 2] *= s
          continue
        }
        // Lit from the upper left as every other stone in the garden.
        const dome = Math.sqrt(Math.max(0, 1 - d * d)),
          lit = 0.5 + 0.36 * dome + ((0.27 * (-i * 0.62 - j * 0.42)) / R) * d
        const ring = smooth(1, 0.84, d),
          band = vein * Math.exp(-(((u * Math.cos(va) + v * Math.sin(va)) * 5) ** 2)) * 0.22
        const s = g * (lit * (0.55 + 0.45 * ring) + band) * (0.96 + 0.08 * r()),
          cover = smooth(1, 1 - 1.6 / R, d)
        for (let h = 0; h < 3; h++) f[4 * k + h] = mix(f[4 * k + h], c[h] * s * 1.12, cover)
        f[4 * k + 3] = mix(f[4 * k + 3], 0.35 + 0.65 * dome, cover)
      }
  }
  for (let i = 0; i < 1500; i++) lay(4.5 + 5.5 * r())
  for (let i = 0; i < 330; i++) lay(10 + 10 * r())
  for (let i = 0; i < 64; i++) lay(21 + 17 * r() ** 1.5)
  const data = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    for (let h = 0; h < 3; h++) data[4 * i + h] = 255 * Math.sqrt(clamp(f[4 * i + h], 0, 1))
    data[4 * i + 3] = 255 * clamp(f[4 * i + 3], 0, 1)
  }
  return tile(data, n)
}
// ---- shaders -------------------------------------------------------------
const vert =
  shadowVert +
  fieldGLSL +
  wavesGLSL +
  iceGLSL +
  `
 attribute vec4 current;
 varying vec3 pos;
 varying vec4 coord,stream;
 uniform mat4 planeCamera;
 void main(){
  vec2 p=position.xz;
  vec3 w=waveAt(p);
  vec2 a=p-airDrift.xy*.88;
  float l=.019*sin(dot(a,vec2(1.47,1.28))+.4*sin(p.y*3.2+airDrift.z))
         +.009*cos(dot(a,vec2(-1.3,3.33))-.34*airDrift.z);
  pos=position;
  // Ice lies still. What moves below it no longer lifts the surface.
  vec2 sheet=iceState.x>0.?iceAt(p):vec2(0.);
  float loose=1.-.92*smoothstep(.02,.16,sheet.x)*(1.-sheet.y);
  pos.y+=loose*(w.x*1.34+l*min(1.75,.29+windStrength(p))+.005*cos(p.x*2.3+airDrift.z));
  stream=current;
  vec4 worldPosition=vec4(pos,1.);
  coord=planeCamera*worldPosition;
  gl_Position=projectionMatrix*viewMatrix*worldPosition;
  vec3 transformedNormal=mat3(viewMatrix)*vec3(0.,1.,0.);
  #include <shadowmap_vertex>
 }`
// What the two waters share: the ripples and the garden on the mirrored ray.
const head =
  shadowFrag +
  fieldGLSL +
  wavesGLSL +
  soilSample +
  iceGLSL +
  opticsGLSL +
  `
 varying vec3 pos;
 varying vec4 coord,stream;
 uniform sampler2D mirror,ripples,pebbles;
 uniform float reflected;
 const mat2 turnA=mat2(.825,.565,-.565,.825),turnB=mat2(.454,-.891,.891,.454),turnC=mat2(-.292,.956,-.956,-.292);
 vec3 swell(mat2 turn,vec2 p,float size){
  vec3 s=texture2D(ripples,turn*p/size).rgb*2.-1.;
  return vec3(s.xy*turn,s.z);
 }
 // What stands around the pond, as soft bodies on the mirrored ray. Used
 // where no reflection is rendered: the overview, and low quality.
 void body(inout vec4 seen,vec3 p,vec3 d,vec3 at,vec3 size,vec3 dark,vec3 light,float torn){
  vec3 o=(p-at)/size,e=d/size;
  float a=dot(e,e),b=dot(o,e),m=dot(o,o)-b*b/a;
  float k=(1.-smoothstep(.70,1.04,m+torn))*step(b,0.);
  vec3 top=o-e*b/a;
  seen=mix(seen,vec4(mix(dark,light,smoothstep(-.7,.75,top.y+1.1*torn)),1.),k);
 }
 vec4 garden(vec3 p,vec3 d,float torn){
  vec4 seen=vec4(0.);
  d.xz=mix(vec2(1.e-5),d.xz,step(vec2(1.e-5),abs(d.xz)));
  float autumn=weatherPass.w,frost=weatherPass.z;
  body(seen,p,d,vec3(80.,26.,-86.),vec3(27.,19.,20.),vec3(.045,.13,.022),vec3(.34,.50,.07),torn);
  body(seen,p,d,vec3(-97.,9.,-52.),vec3(24.,14.,34.),vec3(.03,.10,.025),vec3(.13,.27,.05),torn);
  body(seen,p,d,vec3(92.,9.,14.),vec3(22.,13.,34.),vec3(.03,.09,.03),vec3(.15,.25,.07),torn);
  // The house: white wall, dark tiles.
  vec3 q=(vec3(-15.,1.6,-91.)-p)/d,r=(vec3(57.,31.,-59.)-p)/d,lo=min(q,r),hi=max(q,r);
  float enter=max(lo.x,max(lo.y,lo.z)),leave=min(hi.x,min(hi.y,hi.z));
  seen=mix(seen,vec4(mix(vec3(.50,.40,.27),vec3(.035,.068,.095),smoothstep(11.5,14.5,p.y+d.y*enter+4.*torn)),1.),smoothstep(0.,11.,leave-enter)*step(0.,leave));
  body(seen,p,d,vec3(-25.,30.,-80.),vec3(17.,15.,15.),vec3(.03,.085,.02),vec3(.24,.23,.04),torn);
  body(seen,p,d,vec3(-35.,17.,85.),vec3(21.,8.,13.),vec3(.16,.022,.012),vec3(.56,.10,.035),torn);
  body(seen,p,d,vec3(43.,35.,40.),vec3(33.,28.,30.),vec3(.10,.19,.022),mix(vec3(.62,.70,.09),vec3(.76,.39,.047),autumn),torn);
  seen.rgb=mix(seen.rgb,vec3(.592,.662,.688),frost*.66*smoothstep(.026,.233,seen.g));
  // The arch: its ring and parapet, and the lit vault behind.
  float s=d.x<0.?-1.:1.,a=(7.2-s*11.5-p.x)/d.x,b=(7.2+s*11.5-p.x)/d.x;
  if(b>0.){
   vec3 f=p+d*max(a,0.),g=p+d*b;
   float u=abs(f.z-4.),v=abs(g.z-4.);
   float open=12.*sqrt(max(0.,1.-u*u/484.)),back=12.*sqrt(max(0.,1.-v*v/484.));
   float deck=5.2+13.5*smoothstep(34.,3.,u)+3.*torn;
   float vault=step(f.y,open)*smoothstep(-.3,.6,g.y-back);
   seen=mix(seen,vec4(vec3(.17,.125,.07),1.),vault);
   float face=step(0.,a)*step(u,36.)*smoothstep(-.35,.35,f.y-open)*smoothstep(.5,-.5,f.y-deck);
   seen=mix(seen,vec4(mix(vec3(.40,.31,.19),vec3(.23,.175,.11),smoothstep(3.2,1.6,f.y-open)),1.),face);
  }
  return seen;
 }`
const main = `
 // The moon and lantern in nightfall.mjs use the same undamped ripples,
 // weather and sun shadow even when a plate of ice stills the water.
 vec3 pondFine;
 vec2 pondAcross;
 float pondShadow,pondCloud,pondGust;
 void main(){
  vec2 p=pos.xz;
  float t=airDrift.z,px=max(length(dFdx(p)),length(dFdy(p))),detail=px/max(.5,renderBudget.x);
  vec4 land=soil(p);
  float depth=max(0.,pos.y-land.r);
  // The exhibition view is parallel; there every pixel looks the same way.
  vec3 view=normalize(mix(cameraPosition-pos,300.*vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]),smoothstep(40.,210.,overlook)));
  vec2 eye=view.xz/max(.05,length(view.xz));
  float shadow=getShadowMask(),cloud=cloudField(p),sun=lightLevel*shadow*(1.-.62*cloud);
  float gust=windStrength(p),rain=weatherPass.y,snow=weatherPass.z,dusk=airDrift.w;

  // Ripples. Two overlapping phases let them travel with the current
  // without shearing; the wind carries them across it.
  float beat=t*.19+.8*texture2D(ripples,p*.0113).b,c0=fract(beat),c1=fract(beat+.5),w1=abs(2.*c0-1.),w0=1.-w1,even=1./sqrt(w0*w0+w1*w1);
  vec2 run0=p-stream.xy*(c0-.5)*5.26+floor(beat)*vec2(7.3,3.1),run1=p-stream.xy*(c1-.5)*5.26+floor(beat+.5)*vec2(7.3,3.1)+11.7,wind=airDrift.xy;
  vec3 longer=(w0*swell(turnA,run0-wind*.22,27.)+w1*swell(turnA,run1-wind*.22,27.))*even;
  vec3 middle=(w0*swell(turnB,run0-wind*.34,11.3)+w1*swell(turnB,run1-wind*.34,11.3))*even;
  vec3 across=swell(turnC,p-wind*.35+vec2(.85,-.40)*t,17.);
  vec3 fine=swell(turnA,p-wind*1.7+vec2(-.3,.36)*t,4.3);
  pondFine=fine;pondAcross=across.xy;
  pondShadow=shadow;pondCloud=cloud;pondGust=gust;
  float lively=.34+.66*smoothstep(.25,1.35,gust);
  vec2 S=longer.xy*.92+across.xy*.62+middle.xy*(.35+.55*lively);
  vec2 slope=(S*.105+fine.xy*.040)*(.42+.72*lively);
  // Everything the kitten, the koi and the falls set in motion.
  // Outside the wave window even the nearest tap has already faded to
  // zero. Include the half-cell offset so the last ripples are unchanged.
  const float e=.29;
  vec2 off=abs(p-focusAt.xz),made=vec2(0.);
  vec3 w=vec3(0.);
  float cup=0.;
  if(max(off.x,off.y)<waveEdge*${K.toFixed(6)}+e){
   w=waveAt(p);
   float west=waveAt(p-vec2(e,0.)).r,east=waveAt(p+vec2(e,0.)).r,north=waveAt(p-vec2(0.,e)).r,south=waveAt(p+vec2(0.,e)).r;
   made=vec2(east-west,south-north)/(2.*e);
   cup=(4.*w.r-east-west-north-south)/(e*e);
  }
  slope+=made*2.9;
  // Rain opens small rings, each cell in its own time.
  float rings=0.;vec2 ringed=vec2(0.);
  if(rain>.02&&detail<.42){
   for(int i=0;i<2;i++){
    vec2 g=p/(1.45+.8*float(i))+float(i)*17.3,id=floor(g);
    float h=hash2d(id),q=t*(1.05+.3*h)+h*9.,life=fract(q);
    vec2 o=fract(g)-.5-.42*(vec2(hash2d(id+floor(q)),hash2d(id-floor(q)+7.))-.5);
    float l=length(o),x=(l-life*.42)*21.;
    ringed+=o/max(l,.02)*sin(x*1.7)*exp(-x*x*.42)*(1.-life);
   }
   ringed*=rain*(1.-smoothstep(.10,.42,detail));
   slope+=ringed*.34;rings=length(ringed);
  }
  // Winter: thin plates along the cold bank, open water beyond. Under a
  // sheet the ripples die, so the pebbles show clear and still.
  float rime=0.;vec4 ice=vec4(0.);
  if(iceState.x>0.){
   rime=texture2D(ripples,p/23.).a;
   ice=shoreIce(p,rime-.5,longer.z);
   float calm=1.-.94*ice.x;
   slope=slope*calm+ice.x*.055*vec2(fine.z*.4+rime-.5,longer.z*.3);
   w*=calm;made*=calm;cup*=calm;rings*=calm;ringed*=calm;
   longer*=1.-.8*ice.x;middle*=calm;across*=calm;fine*=1.-.7*ice.x;
  }
  vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
  float facing=clamp(dot(n,view),0.,1.),fres=.02+.98*pow(1.-facing,5.);

  // Down through the water. Looking obliquely the bed lies further off.
  float bent=sqrt(1.-(1.-view.y*view.y)*.565);
  vec2 down=-view.xz/(1.333*bent),b=p+down*depth;
  float d=max(.0,mix(depth,pos.y-soil(b).r,.65));
  b=p+down*d-slope*d*1.15;
  float way=d/bent+d*1.12;
  vec4 stone=texture2D(pebbles,turnA*b/13.);
  vec4 cobble=texture2D(pebbles,turnB*b/31.+.37);
  float patchy=texture2D(ripples,b*.021+.2).b;
  stone=mix(stone,cobble,smoothstep(.40,.62,cobble.a)*smoothstep(.30,.62,patchy)*.92);
  vec3 bed=stone.rgb*stone.rgb;
  bed=mix(bed,vec3(.27,.225,.125)*(.62+.6*bed.r),.55*smoothstep(.60,.80,patchy));
  bed=mix(bed,vec3(.13,.19,.055)*(.5+bed.g*1.6),.34*smoothstep(.55,.30,patchy));
  float net=causticNet(beamAt(b,d),wind,t);
  float web=smoothstep(.47,.87,net)*smoothstep(.02,.35,d),focus=clamp(.25*cup*min(d,1.6),-.45,1.2);
  vec3 warm=mix(vec3(1.10,1.02,.84),vec3(1.28,.70,.36),dusk);
  vec3 cool=mix(vec3(.40,.56,.62),vec3(.44,.38,.46),dusk)*(.42+.58*lightLevel);
  bed*=cool+warm*sun*(.80+(2.05*web+focus)*exp(-.16*d));
  float pools=texture2D(ripples,(p-wind*1.5)*.0072+.6).b;
  vec3 pass=exp(-way*vec3(.54,.152,.134));
  vec3 glow=mix(vec3(.007,.092,.110),vec3(.034,.080,.090),dusk*.6)*(.34+.36*lightLevel+.42*sun)*(.80+.40*pools);
  glow=mix(glow,vec3(.026,.104,.146)*(.4+.6*lightLevel),max(rain*.6,max(snow,.8*climateState.w)*.5));
  // Spring melt runs a fresher jade. Never grey: only the hue moves.
  glow*=mix(vec3(1.),vec3(1.10,1.09,.93),climateState.z);
  vec3 c=bed*pass+glow*(1.-exp(-.36*way));

  // Up into the garden: real reflection nearby, soft bodies elsewhere.
  vec3 ray=reflect(-view,n);ray.y=max(.05,abs(ray.y));ray=normalize(ray);
  vec3 back=mix(vec3(.50,.74,.63),vec3(.86,.90,.70),smoothstep(.15,.85,ray.y));
  back=mix(back,vec3(1.02,.58,.29),dusk*.85);
  back=mix(back,vec3(.44,.56,.60),max(rain*.85,snow*.7))*(.30+.70*lightLevel);
  back=skyToward(back,ray,warm,lightLevel*(1.-.62*cloud)*(1.-max(rain,.65*snow)))*(1.+.07*climateState.x*(1.-rain));
  vec2 uv=.5*(coord.xy/max(.0001,coord.w)+1.);
  float edge=smoothstep(0.,.042,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y))),real=reflected*edge;
  vec4 seen=vec4(0.);
  if(real<.99){
   float torn=.30*middle.z*.5+.16*fine.z;
   seen=garden(pos,ray,torn);
   // The true height of the banks, a few strides along the mirrored ray.
   // A calmer ray: full ripples would tear the quay into square crumbs.
   vec3 calm=mix(vec3(-view.x,view.y,-view.z),ray,.38);
   float flat_=max(.08,length(calm.xz)),climb=calm.y/flat_;
   vec2 dir=calm.xz/flat_;
   for(int i=3;i>=0;i--){
    float s=.9+float(i)*(1.35+.62*float(i));
    vec4 g=soil(p+dir*s);
    float k=smoothstep(-.12,.42,g.r-pos.y-climb*s);
    vec3 ground=mix(vec3(.30,.245,.16),vec3(.20,.32,.045),smoothstep(.5,1.3,g.r+.28));
    ground=mix(ground,vec3(.44,.345,.21),smoothstep(0.,-3.,g.g));
    seen=mix(seen,vec4(ground*.8,1.),k);
   }
   seen.rgb=dayLight(seen.rgb,p,.80);
   // The moored boat rests on its own dark likeness.
   vec4 hull=vec4(0.);
   body(hull,pos,ray,vec3(-66.4,1.1,-2.4),vec3(13.8,2.1,4.),vec3(.050,.030,.016),vec3(.21,.115,.045),torn);
   c=mix(c,dayLight(hull.rgb,p,.7),.62*hull.a*(1.-real));
  }
  if(real>.01){
   // Tilt towards the eye stretches the likeness, tilt aside sways it. Both
   // are measured in the lens, so the streaks stay upright on any bearing.
   vec2 aside=vec2(viewMatrix[0][0],viewMatrix[2][0]),sway=vec2(-.72*dot(slope,aside),1.12*dot(slope,eye));
   vec4 m=texture2D(mirror,clamp(uv+sway*(.20+.16*smoothstep(70.,20.,length(cameraPosition-pos))),.002,.998));
   seen=mix(seen,vec4(m.rgb/max(m.a,.004),m.a),real);
  }
  // White walls come back as pale jade, never as milk.
  seen.rgb=seen.rgb/(1.+.85*max(seen.r,max(seen.g,seen.b)))*vec3(.74,1.02,.94)+vec3(0.,.016,.020)*lightLevel;
  c=mix(c,back,clamp(.02+.62*fres,0.,.34)*(1.-seen.a));
  c=mix(c,seen.rgb,clamp(mix(.17,.28,smoothstep(.05,.2,px)*(1.-real))+1.1*fres,0.,.58)*seen.a);

  // Brush marks: a facet leaning away shows the sky, one leaning towards
  // the eye shows the depth. Foreshortening lays them level by itself.
  vec2 D=longer.xy*.30+across.xy*.50+middle.xy*.92;
  float far=smoothstep(.030,.13,px),deepish=smoothstep(.15,1.6,d),oblique=smoothstep(1.,.30,view.y);
  float lift=(dot(D,eye)+.30*dot(fine.xy,eye)*smoothstep(.16,.05,px))*(.78+.40*lively);
  // Rings behind a swimmer are drawn with the same brush.
  // Small slopes count at once, large ones level off.
  float curl=dot(made,eye);curl/=.075+abs(curl);lift+=curl;
  float soft=max(.07,fwidth(lift)*.9);
  c*=1.+clamp(lift,-.8,.8)*mix(.16,.40,far)*deepish;
  // The current gathers these marks into drifting files, laid out by travel
  // time and streamline. It draws no line of its own, so no bands appear.
  float files=texture2D(ripples,vec2((stream.z+t)*.034,stream.w*4.3)).b-.5,hurry=smoothstep(1.,3.6,length(stream.xy));
  float crest=mix(.50,.33,far)-files*mix(.45,.95,hurry),high=smoothstep(crest,crest+soft,lift)*(.45+.55*smoothstep(.3,1.,lift+.5*middle.z)),low=1.-smoothstep(-.44-soft,-.44+soft*.5,lift);
  c*=1.-low*mix(.08,.20,far)*deepish;
  c=mix(c,back*vec3(.33,.55,.50)+c*.5,high*mix(.20,.62,far)*oblique*(.30+.70*deepish)*(.55+.45*shadow));

  c*=1.-.26*smoothstep(.22,.75,-curl)*deepish;
  c=mix(c,back*vec3(.44,.68,.62)+c*.45,.42*smoothstep(.26,.75,curl)*(.45+.55*deepish));
  c=mix(c,back*vec3(.55,.72,.72)+c*.3,.70*smoothstep(.10,.42,rings));

  // Light on the water. Which slope would mirror it into this lens, and
  // which ripples have it? Wind and cat's-paws decide how far it scatters.
  float day=lightLevel*(1.-rain)*(1.-.65*snow),fx=renderBudget.y;
  float rough=mix(.050,.215,smoothstep(.05,1.8,gust))*(.72+.56*pools),spread=rough*rough;
  // Mostly the long ripples: broad flakes laid with a brush, not sequins.
  vec2 tilt=(longer.xy*.42+across.xy*.62+middle.xy*.66+.22*fine.xy*smoothstep(.16,.05,detail))*rough*3.05+made*1.3+ringed*.22;
  float lost=spread*(.18*slopeLoss(27.,px)+.39*slopeLoss(17.,px)+.43*slopeLoss(11.3,px)),torn=fine.z*smoothstep(.22,.07,detail);
  vec3 lens=glintEye(pos),gap=normalize(skyGap-pos);
  vec3 lamp=glint(facetFor(lens,gap)-tilt,facetFor(lens,gap),eye,torn,spread,lost,.105)*day*(1.-.22*seen.a)*(.73+.27*shadow);
  vec3 path=glint(facetFor(lens,sunVector)-tilt,facetFor(lens,sunVector),eye,torn,spread,lost,.088)*sun*(1.-rain)*(1.-.65*snow);
  // The open sky beyond the arch: a jade gold wash with small bright cores.
  c+=vec3(.116,.129,.009)*lamp.z*(.39+.61*high)*deepish;
  c=mix(c,c*.92+mix(vec3(.055,.088,.004),vec3(.13,.055,.01),dusk),lamp.z*mix(.2,.85,far)*deepish);
  float jade=(.46*lamp.x+.44*lamp.y)*mix(.72,1.,far)*fx;
  c=mix(c,mix(mix(vec3(.50,.62,.17),vec3(1.02,.88,.30),lamp.y),mix(vec3(.80,.38,.14),vec3(1.20,.66,.22),lamp.y),dusk),jade);
  // The sun itself. A soft path under the flakes keeps them one shape.
  c+=warm*path.z*vec3(.105,.098,.052);
  float gold=(.48*path.x+.44*path.y)*mix(.35,1.,fx);
  c=mix(c,mix(mix(vec3(.82,.79,.34),vec3(1.14,1.02,.58),path.y),mix(vec3(.96,.46,.17),vec3(1.34,.82,.36),path.y),dusk),gold);
  gold=max(gold,jade);

  // Bubbles: a torn rim on made waves, thin lace where water meets stone.
  float lace=texture2D(ripples,(p-made*1.4)/3.1-wind*.05).b,pores=texture2D(ripples,p/1.27+vec2(.05,-.07)*t).b;
  float froth=smoothstep(.47,.70,lace*.6+pores*.4);
  float foam=(.60*smoothstep(.08,.85,w.g)+.42*smoothstep(.05,.34,length(made))+.12*w.b)*(.10+.80*froth);
  float lap_=depth-.045-.030*sin(t*1.15+stream.z*2.1+4.*lace);
  foam+=.34*smoothstep(.045+px*.3,.0,abs(lap_))*smoothstep(.40,.62,lace);
  foam=min(.80,foam);
  c=mix(c,mix(vec3(.60,.84,.76),vec3(.96,.70,.48),dusk*.6)*(.42+.40*lightLevel+.18*sun),foam);
  // Pale blue glass: clear and dark at its thin edge, milky near the bank,
  // a bright rim, white hair cracks, and snow that stays on the thick part.
  if(ice.x>.001){
   float milk=ice.z;
   vec2 need=facetFor(lens,sunVector)-.10*vec2(rime-.5,fine.z*.3);
   float glaze=exp(-.5*dot(need,need)/.016)*sun;
   // Wind sweeps the snow into tongues and leaves dark windows between.
   vec2 swept=vec2(dot(p,groundWind.xy),dot(p,vec2(-groundWind.y,groundWind.x)));
   float bank=.62*noise2d(swept*vec2(.10,.34)+3.)+.38*noise2d(swept*vec2(.31,.83)+17.);
   float dust=climateState.y*smoothstep(.40,.60,bank+.20*(milk-.40)+.05*fine.z);
   vec3 glass=mix(vec3(.25,.47,.55),vec3(.66,.81,.88),clamp(milk*.8+.34*rime*rime*milk+.10*ice.w,0.,1.));
   glass=mix(glass,vec3(1.02,.76,.60)*(.55+.45*milk),dusk*.42);
   glass=mix(glass,vec3(.93,.965,.99),clamp(.85*ice.y,0.,1.));
   // Lit like the snow and the leaves around it, by day and by night.
   vec3 lit=dayLight(glass,p,mix(.60,.92,shadow))*.86;
   lit=mix(lit,dayLight(mix(vec3(.50,.62,.76),vec3(.78,.87,.97),.35+.65*shadow),p,mix(.76,1.,shadow)),dust*.9);
   c=mix(c,lit+warm*.34*glaze*(1.-dust),ice.x*clamp(.17+.50*milk+.62*ice.y+.62*dust,0.,.96));
  }
  c=airlight(c,pos);
  // Stones and paws below stay real; the painted bed takes over deeper.
  // Where the beach drops away its lip would show as a hard line: ask how
  // deep the straight sight line lands and cover the lip beforehand.
  float sink=pos.y-soil(p-view.xz/max(.2,view.y)*max(depth,1.7)).r;
  float solid=mix(.26,.965,smoothstep(.03,1.75,max(depth,sink)));
  float near=1.-smoothstep(1.1,3.,length(p-focusAt.xz)/${K.toFixed(4)});
  solid*=1.-.20*near;
  solid=1.-(1.-solid)*(1.-foam)*(1.-.55*gold)*(1.-clamp(1.1*fres,0.,.6))*(1.-.35*high*far)*(1.-ice.x*clamp(.08+.46*ice.z+.55*ice.y+.30*climateState.y,0.,.92));
  // Over the real bed the net has to be handed through the thin sheet.
  c+=warm*sun*vec3(.42,.33,.17)*max(0.,.62*web+.5*focus)*smoothstep(.05,.22,depth)*(1.-smoothstep(.25,1.1,sink))*(1.-solid)/max(solid,.2)*(1.-ice.x);
  gl_FragColor=vec4(max(c,vec3(0.)),clamp(solid,0.,.985)*smoothstep(-.01,.05,depth));
  #include <colorspace_fragment>
 }`
// ---- sheet ---------------------------------------------------------------
function sheetGeometry(s = clamp(0.61 * K * wavePitch, 0.19, 0.42)) {
  // One and a half surface intervals per wave cell. Both the raycaster and
  // the lens use this same sheet, as before.
  const nx = Math.ceil(218.4 / s),
    nz = Math.ceil(110.565 / s)
  const g = new T.BufferGeometry(),
    verts = [],
    flow = [],
    indices = []
  const last = new Int32Array(nx + 1).fill(-1)
  for (let j = 0; j <= nz; j++) {
    const z = (j - nz / 2) * s - 12
    let prev = -1,
      top = -1
    for (let i = 0; i <= nx; i++) {
      const x = (i - nx / 2) * s,
        y = last[i],
        keep = bank(x, z) < 1.48
      const k = keep ? verts.length / 3 : -1
      if (keep) {
        verts.push(x, water, z)
        flow.push(...currentAt(x, z))
        if (prev >= 0 && top >= 0 && y >= 0) indices.push(top, prev, k, top, k, y)
      }
      last[i] = k
      top = y
      prev = k
    }
  }
  g.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  g.setAttribute('current', new T.Float32BufferAttribute(flow, 4))
  g.setIndex(indices)
  g.computeBoundingSphere()
  return g
}
// One draw, in the original order. Trim whole runs of quads before and
// after those the lens can see. The full index stays available for picking.
function windowOnWater(sheet) {
  const g = sheet.geometry,
    index = g.index.array,
    points = g.attributes.position,
    span = 256 * 6,
    strips = [],
    p = new T.Vector3(),
    view = new T.Matrix4(),
    last = new T.Matrix4(),
    frustum = new T.Frustum()
  for (let i = 0; i < index.length; i += span) {
    const box = new T.Box3()
    for (let j = i; j < Math.min(index.length, i + span); j += 6) {
      // Opposite corners of each quad in sheetGeometry.
      box.expandByPoint(p.fromBufferAttribute(points, index[j]))
      box.expandByPoint(p.fromBufferAttribute(points, index[j + 2]))
    }
    // Worst decoded wave height, even for K=4.6, plus the wind and
    // a little slack: 129*4.6/715*1.34 + .028*1.75 + .005 < 1.2.
    box.expandByVector(p.set(0.01, 1.2, 0.01))
    strips.push(box)
  }
  let first = 0,
    end = index.length
  // The reflection and the surface usually share this check. The latter
  // must also work on its own when reflections are turned off.
  function inView(camera) {
    view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    if (view.equals(last)) return end > first
    frustum.setFromProjectionMatrix(last.copy(view))
    let a = 0,
      b = strips.length
    while (a < b && !frustum.intersectsBox(strips[a])) a++
    while (b > a && !frustum.intersectsBox(strips[b - 1])) b--
    first = Math.min(index.length, a * span)
    end = Math.min(index.length, b * span)
    return end > first
  }
  sheet.onBeforeRender = (renderer, scene, camera) => {
    inView(camera)
    g.setDrawRange(first, end - first)
  }
  sheet.onAfterRender = () => g.setDrawRange(0, Infinity)
  return inView
}
// The mirrored camera uses the water plane as its oblique near plane.
function reflection() {
  const rt = new T.WebGLRenderTarget(720, 420, { depthBuffer: true })
  const cam = new T.PerspectiveCamera(),
    mat = new T.Matrix4()
  const plane = new T.Plane(new T.Vector3(0, 1, 0), -water),
    local = new T.Plane()
  const ahead = new T.Vector3(),
    clip = new T.Vector4(),
    q = new T.Vector4()
  function reflect(renderer, scene, camera, level) {
    const a = camera.position
    cam.position.copy(a)
    cam.position.y = 2 * water - a.y
    camera.getWorldDirection(ahead)
    ahead.y = -ahead.y
    cam.up.set(0, 1, 0).applyQuaternion(camera.quaternion)
    cam.up.y *= -1
    cam.lookAt(ahead.add(cam.position))
    cam.updateMatrixWorld()
    cam.near = camera.near
    cam.far = camera.far
    cam.fov = camera.fov
    cam.aspect = camera.aspect
    const P = cam.projectionMatrix.copy(camera.projectionMatrix),
      e = P.elements
    local.copy(plane).applyMatrix4(cam.matrixWorldInverse)
    clip.set(local.normal.x, local.normal.y, local.normal.z, local.constant - 0.023)
    // Inverse projection also covers off-axis portrait and parallel blends.
    q.set(Math.sign(clip.x) || 1, Math.sign(clip.y) || 1, 1, 1).applyMatrix4(
      cam.projectionMatrixInverse.copy(P).invert()
    )
    clip.multiplyScalar(2 / clip.dot(q))
    e[2] = clip.x - e[3]
    e[6] = clip.y - e[7]
    e[10] = clip.z - e[11]
    e[14] = clip.w - e[15]
    cam.projectionMatrixInverse.copy(P).invert()
    mat.multiplyMatrices(P, cam.matrixWorldInverse)
    const w = Math.round(clamp(renderer.domElement.width * 0.46, 308, 832) * level)
    rt.setSize(w, Math.round(w / camera.aspect))
    const target = renderer.getRenderTarget(),
      auto = renderer.shadowMap.autoUpdate
    try {
      renderer.shadowMap.autoUpdate = false
      renderer.setRenderTarget(rt)
      if (!renderer.autoClear) renderer.clear()
      renderer.render(scene, cam)
      // Nobody reads this depth. Told so, a tiled GPU does not write it out.
      const gl = renderer.getContext()
      gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT])
    } finally {
      renderer.setRenderTarget(target)
      renderer.shadowMap.autoUpdate = auto
    }
  }
  return { rt, mat, reflect, cam }
}
export function waters(scene, u) {
  seasonUniforms(u)
  const R = reflection(),
    weight = { value: 0 },
    few = mobile && onlyLikeness(scene)
  const mat = shaded(
    {
      ...u,
      caustics: { value: causticVolume() },
      mirror: { value: R.rt.texture },
      planeCamera: { value: R.mat },
      reflected: weight,
      ripples: { value: rippleTile() },
      pebbles: { value: pebbleTile() }
    },
    vert,
    mobile ? handHead(head) + handMain : head + main,
    { transparent: true, depthWrite: false }
  )
  const sheet = new T.Mesh(sheetGeometry(mobile ? handSheet : undefined), mat)
  sheet.name = '溪流与荷塘'
  sheet.renderOrder = 1
  sheet.receiveShadow = true
  scene.add(sheet)
  // The paper pass inks contours from scene depth. Hand it the surface once
  // everything else is drawn, or it traces the drowned lip of the beach.
  const skin = new T.Mesh(
    mobile ? sheet.geometry : sheetGeometry(0.9),
    new T.MeshBasicMaterial({ colorWrite: false, transparent: true })
  )
  skin.name = '水面深度'
  skin.position.y = -0.03
  skin.renderOrder = 40
  sheet.add(skin)
  const inView = !mobile && windowOnWater(sheet)
  let calls = 0
  function update(renderer, camera, quality, skip = []) {
    const x = u.focusAt.value.x,
      z = u.focusAt.value.z
    const dist = bank(x, z),
      elevation = Math.max(0, u.focusAt.value.y - water)
    weight.value =
      (1 - smooth(36, 96, u.overlook.value)) *
      (1 - smooth(6.65, 13.3, elevation)) *
      (1 - smooth(15, 31, dist)) *
      smooth(water + 0.034, water + 0.35, camera.position.y)
    const reflection = u.renderBudget.value.w
    weight.value *= reflection
    // Nothing samples the reflection if the whole surface misses the lens.
    if (!weight.value || quality < 0.48 || (inView && !inView(camera))) {
      weight.value = 0
      // Reflections turned off hold no memory on a phone. Three makes the
      // target again when they come back.
      if (mobile && !reflection) R.rt.dispose()
      return
    }
    const previous = skip.map(m => m.visible)
    sheet.visible = false
    for (const m of skip) m.visible = false
    if (few) few.hide()
    try {
      R.reflect(renderer, scene, camera, Math.min(1, quality * (0.48 + 0.52 * reflection)))
      calls++
    } finally {
      if (few) few.show()
      sheet.visible = true
      skip.forEach((m, i) => {
        m.visible = previous[i]
      })
    }
  }
  return {
    sheet,
    update,
    get calls() {
      return calls
    },
    mirror: R
  }
}
