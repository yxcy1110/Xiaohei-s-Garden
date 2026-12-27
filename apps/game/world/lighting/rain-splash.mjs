// Where drops land: a flat ring that reads from above and a small thrown
// crown that reads from the side. Both sit on the real surface and are
// depth tested, so paws, stools and steps always cover them.
import * as T from '#three/three.module.js'
import { strokeGLSL, strokes, minute } from './rain-brush.mjs'
import { random } from '#game/world/terrain/land.mjs'
// A mark is (kind, life). Kinds: 0 drop, 1 ring, 2 crown, 3 thread.
export const landingGLSL = `
 varying vec2 mark;
 float viewHeight(vec3 p){
  vec3 eye=normalize(mix(cameraPosition-p,300.*vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]),smoothstep(40.,210.,overlook)));
  return abs(eye.y);
 }
 // Slope is the rise of the ground per unit in x and z.
 void landing(vec3 p,vec2 slope,float size,float life,float amount){
  float px=scaleAt(p),up=viewHeight(p),ring=1.-step(1.5,mark.x);
  float plain=amount*smoothstep(2.2,5.5,size*px/ink());
  mark.y=life;
  vec3 q=p;
  if(ring>.5){
   q.xz+=position.xy*size;
   q.y+=.05+dot(slope,position.xy*size);
   // Seen from straight above every ring is a full circle: keep them quiet.
   plain*=smoothstep(.02,.22,up)*mix(1.,.58,smoothstep(.55,.95,up));
  }else{
   q+=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0])*position.x*size;
   q.y+=(position.y*.5+.5)*size*1.15;
   plain*=1.-smoothstep(.7,.96,up);
  }
  if(plain<.004)return;
  gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);
  // Line width in quad units: never less than a pen stroke.
  pigment=vec4(max(.05,.95*ink()/(size*px)),lottery(p.x,p.z),0.,plain);
 }
`
export const landingFragment = `
 float ringInk(vec2 p,float life,float pen,float uneven){
  float r=length(p),grow=sqrt(life);
  float a=1.-smoothstep(pen*.3,pen*1.5,abs(r-mix(.16,.88-pen,grow)));
  // One in three sends a second ripple after the first.
  a+=.4*(1.-smoothstep(pen*.3,pen*1.3,abs(r-mix(.02,.46,grow))))*step(.12,life)*step(.66,uneven);
  // The brush lifts on its way round and leaves the circle open.
  float lift=smoothstep(-1.,.35,sin(atan(p.y,p.x+1e-5)+uneven*37.));
  return a*(.12+.88*lift)*(1.-life)*(1.-smoothstep(.86,1.,r));
 }
 float crownInk(vec2 p,float life,float pen,float uneven){
  // Three short flicks of the brush, uneven in height and pulled outwards.
  float y=p.y*.5+.5,a=0.;
  for(int i=0;i<3;i++){
   float s=float(i)-1.,h=.42+.4*fract(float(i)*.618+uneven),reach=s*(.62+.2*uneven)+.26*(uneven-.5);
   float older=max(0.,life-.07);
   vec2 now=vec2(reach*life,4.*h*life*(1.-life)),old=vec2(reach*older,4.*h*older*(1.-older));
   vec2 at=vec2(p.x,y)-old,way=now-old;
   float t=clamp(dot(at,way)/max(.0004,dot(way,way)),0.,1.);
   a=max(a,(.45+.55*t)*(1.-smoothstep(pen*.25,pen*1.05,length((at-way*t)*vec2(1.,1.15)))));
  }
  return a*(1.-life*life);
 }
`
const vertex =
  strokeGLSL +
  landingGLSL +
  `
 attribute vec4 seed;
 uniform vec2 field;
 uniform float extent;
 void main(){
  local=position.xy;pigment=vec4(0.);gl_Position=nowhere;
  mark=vec2(1.+mod(float(gl_InstanceID),2.),0.);
  float pick=fract(seed.w*7.13),some=smoothstep(seed.w-.1,seed.w+.03,weatherPass.y*1.16);
  if(some<=0.)return;
  float turns=42.+floor(34.*pick),c=cycle(seed.z,turns),id=mod(floor(c),turns);
  float life=fract(c)*${minute}./turns/(.34+.1*pick);
  if(life>=1.)return;
  // Each strike picks a new spot; the pattern itself is pinned to the soil.
  vec2 x=seed.xy+vec2(lottery(seed.x,id),lottery(seed.y,id+3.));
  x=field+(fract(x-field/extent+.5)-.5)*extent;
  vec2 q=abs(x-field)/(.5*extent);
  some*=1.-smoothstep(.72,1.,max(q.x,q.y));
  vec4 land=coverAt(x);
  const float e=.55;
  vec2 slope=vec2(coverAt(x+vec2(e,0.)).r-coverAt(x-vec2(e,0.)).r,coverAt(x+vec2(0.,e)).r-coverAt(x-vec2(0.,e)).r)/(2.*e);
  bool ring=mark.x<1.5;
  // No ring across a kerb. Only flat stone keeps one at all.
  some*=land.g*(ring?land.b*(1.-smoothstep(.35,.6,max(abs(slope.x),abs(slope.y)))):land.a);
  if(some<.01)return;
  float tiles=step(.45,land.a)*(1.-step(.2,land.b));
  landing(vec3(x.x,land.r+.42*tiles+.05,x.y),slope,.6*(.55+.2*pick+.8*pick*pick),life,some*(ring?.3:.4));
 }
`
const fragment =
  `
 varying vec2 local,mark;
 varying vec4 pigment;
` +
  landingFragment +
  `
 void main(){
  float a=mark.x<1.5?ringInk(local,mark.y,pigment.x,pigment.y):crownInk(local,mark.y,pigment.x,pigment.y);
  if(a*pigment.a<.004)discard;
  gl_FragColor=vec4(.71,.82,.845,a*pigment.a);
 }
`
const pairs = 1200
export function groundSplashes(scene, shared, focus) {
  const r = random(341),
    data = new Float32Array(pairs * 8)
  // Neighbours in the buffer are the ring and the crown of one drop.
  for (let i = 0; i < pairs; i++) for (let c = 0; c < 4; c++) data[i * 8 + c] = data[i * 8 + 4 + c] = r()
  const field = new T.Vector2()
  const mesh = strokes(scene, {
    uniforms: { ...shared, field: { value: field }, extent: { value: 104 } },
    count: pairs * 2,
    vertex,
    fragment,
    order: 7,
    name: '落雨 · 溅水',
    attributes: { seed: data }
  })
  return {
    mesh,
    update(air, level, zoom) {
      field.set(focus.x, focus.z)
      mesh.visible = level > 0 && air.rain > 0.017 && zoom < 200
      mesh.geometry.instanceCount = 2 * Math.round(pairs * level)
    }
  }
}
