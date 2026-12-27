// Water leaves the roof at the pointed drip tiles. In a downpour every tile
// feeds a broken thread; afterwards single drops follow more and more
// slowly as the surfaces dry. Positions come from the house plan.
import { strokeGLSL, strokes, minute } from './rain-brush.mjs'
import { landingGLSL, landingFragment } from './rain-splash.mjs'
import { random } from '#game/world/terrain/land.mjs'
import { eaveDrips as plannedDrips } from '#game/world/courtyard/eaves.mjs'
export const dripPoints = () => plannedDrips().map(({ x, y, z, land }) => ({ x, y, z, floor: land }))
const vertex =
  strokeGLSL +
  landingGLSL +
  `
 // Anchor: lip of the tile and the surface below it. Trait: kind, seed,
 // phase, drops per minute.
 attribute vec4 anchor,trait;
 const float g=74.;
 void main(){
  local=position.xy;pigment=vec4(0.);gl_Position=nowhere;mark=vec2(trait.x,0.);
  float rain=weatherPass.y;
  float flow=max(min(1.,rain*1.1),.46*smoothstep(.03,.85,climateState.x)*(1.-rain))*(1.-weatherPass.z);
  if(flow<.012||share<=0.)return;
  vec3 lip=anchor.xyz;
  float drop=max(.5,anchor.y-anchor.w);
  vec2 push=groundWind.xy*groundWind.z*3.;
  if(mark.x>2.5){
   // The thread hangs from the lip and tears before it reaches the yard.
   float full=smoothstep(.55,1.,flow);
   if(full<=0.)return;
   float s=sqrt(2.*drop*(.36+.3*trait.y)*full/g),px=scaleAt(lip);
   vec3 tail=lip-vec3(0.,.5*g*s*s,0.);tail.xz+=push*s*s;
   gl_Position=ribbon(tail,lip,clamp(.034*px,.6*ink(),2.*ink())+.7,2.);
   mark.y=cycle(trait.z,trait.w*3.);
   pigment=vec4(trait.y,drop,0.,.36*full*smoothstep(.9,3.5,px/ink())*(1.-.6*viewHeight(lip)));
   return;
  }
  float c=cycle(trait.z,trait.w),id=mod(floor(c),trait.w),t=fract(c)*${minute}./trait.w;
  float need=.94*lottery(trait.y,id),some=smoothstep(need,need+.06,flow);
  if(some<=0.)return;
  const float hang=.24;
  float s=t-hang,time=sqrt(2.*drop/g);
  if(mark.x<.5){
   if(s>time)return;
   // It swells on the lip, lets go and stretches with its speed.
   float swell=smoothstep(0.,hang,t),down=max(0.,s);
   vec3 p=lip-vec3(0.,.1*swell+.5*g*down*down,0.);p.xz+=push*down*down;
   float len=max(.1*swell,min(1.25,g*down*.024)),px=scaleAt(p);
   float body=.055*(.8+.4*trait.y)*mix(swell,1.,step(.001,down));
   gl_Position=ribbon(p,p+vec3(0.,len,0.),clamp(body*px,.7*ink(),3.*ink())+.7,2.2*ink());
   pigment=vec4(trait.y,drop,0.,some*swell*.62*smoothstep(.9,3.5,px/ink()));
  }else{
   float life=(s-time)/.36;
   if(life<0.||life>=1.)return;
   vec3 p=vec3(lip.x,anchor.w,lip.z);p.xz+=push*time*time;
   landing(p,vec2(0.),mark.x<1.5?1.05:.92,life,some*(mark.x<1.5?.62:.78));
  }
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
  float a,v=clamp(local.y*.5+.5,0.,1.);
  if(mark.x<.5)a=(1.-smoothstep(.3,1.,abs(local.x)*(1.+.8*v)))*(1.-.75*v)*smoothstep(0.,.08,v);
  else if(mark.x<1.5)a=ringInk(local,mark.y,pigment.x,pigment.y);
  else if(mark.x<2.5)a=crownInk(local,mark.y,pigment.x,pigment.y);
  else{
   // Beads run down the thread; it thins towards the torn end.
   float run=fract((1.-sqrt(1.-v))*4.+mark.y+pigment.x);
   a=(1.-smoothstep(.2,1.,abs(local.x)))*smoothstep(0.,.35,v)*(.3+.7*smoothstep(.5,.05,abs(run-.5)));
  }
  if(a*pigment.a<.004)discard;
  gl_FragColor=vec4(mix(vec3(.60,.74,.78),vec3(.80,.89,.90),clamp(1.-v,0.,1.)),min(.9,a*pigment.a));
 }
`
const slots = 4
export function eaveDrips(scene, shared) {
  const points = dripPoints(),
    r = random(87),
    anchor = [],
    trait = []
  for (const p of points) {
    const at = [p.x, p.y, p.z, p.floor]
    for (let i = 0; i < slots; i++) {
      // Stay below the time one drop needs to swell, fall and settle.
      const s = r(),
        phase = (i + 0.7 * r()) / slots,
        turns = 27 + Math.floor(10 * r())
      for (let kind = 0; kind < 3; kind++) {
        anchor.push(...at)
        trait.push(kind, s, phase, turns)
      }
    }
    anchor.push(...at)
    trait.push(3, r(), r(), 26 + Math.floor(12 * r()))
  }
  const count = trait.length / 4
  const mesh = strokes(scene, {
    uniforms: shared,
    count,
    vertex,
    fragment,
    order: 8,
    name: '檐口 · 滴水',
    attributes: { anchor: new Float32Array(anchor), trait: new Float32Array(trait) }
  })
  return {
    mesh,
    points,
    update(air, level, zoom) {
      mesh.visible = level > 0 && zoom < 260 && air.snow < 0.98 && (air.rain > 0.01 || air.wetness > 0.03)
    }
  }
}
