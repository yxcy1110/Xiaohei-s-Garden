// What a shaken branch drops: clumps and drifting powder in snow, drops of
// water in rain. Leaves are in seasons/. Every piece is a closed function
// of the age of its canopy event and of a fixed seed, so pausing, seeking
// and replaying show the same picture and no draw call integrates anything.
import * as T from '#three/three.module.js'
import { mobile } from '#game/mobile.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { soilSample } from '#game/world/lighting/landscape-shader.mjs'
import { painted, mesh, instanced, treeUniforms, dice, ramp, v } from './willow-kit.mjs'
import { snowGLSL } from './snow-kit.mjs'
import { eventRoom, gravity } from './canopy.mjs'
const lumps = 20,
  puffs = 26
// Seconds an event of each kind can still be seen: snow, water.
export const lasting = [2.6, 1.2]
const events = `
 uniform vec4 shed[${eventRoom}]; // place in drawing units, age in seconds
 uniform vec4 fling[${eventRoom}]; // speed; whole part kind, fraction amount
 attribute vec4 dice4;
 float sortOf(int i){return floor(fling[i].w);}
 float amountOf(int i){return fract(fling[i].w);}
 const float pull=${(gravity * K).toFixed(3)};
 // Seconds until something that starts at height h with speed up lands.
 float landsAfter(float up,float h){return (up+sqrt(max(0.,up*up+2.*pull*h)))/pull;}`
// ---- clumps and drops ------------------------------------------------
const clumpBody =
  soilSample +
  events +
  `
 varying float vWater;
 void place(out vec3 p,out vec3 n){
  int i=gl_InstanceID/${lumps};
  float order=float(gl_InstanceID-i*${lumps})/${lumps}.,sort=sortOf(i),amount=amountOf(i),age=shed[i].w;
  float water=step(.5,sort)*step(sort,1.5),show=step(order,amount*1.35+.10)*step(order,renderBudget.z+.05)*step(sort,1.5)*step(0.,age);
  vec3 s=dice4.xyz-.5;
  vec3 from=shed[i].xyz+vec3(s.x*6.2,.2+s.y*1.7,s.z*6.2);
  float t=max(0.,age-dice4.w*.20);
  vec3 go=fling[i].xyz*(.55+.75*dice4.x)+vec3(s.x*3.4,1.2*s.y,s.z*3.4);
  float size=mix(.17+.50*dice4.y*dice4.y*(.45+.7*amount),.045+.05*dice4.y,water);
  float floorY=soil(from.xz+go.xz*.4).r,end=landsAfter(go.y,max(0.,from.y-floorY-size*.4));
  float f=min(t,end),down=max(0.,t-end);
  vec3 at=from+go*f+vec3(0.,-.5*pull*f*f,0.);
  // Snow bursts flat on the ground and is taken in by the lying snow.
  float flat_=smoothstep(0.,.10,down),melt=1.-smoothstep(.35,1.25,down);
  vec3 q=position,m=normal;
  float knob=1.+(1.-water)*(.17*sin(q.x*2.6+dice4.x*40.)*cos(q.z*2.9-dice4.z*30.)+.11*sin(q.y*3.1+q.x*1.7+dice4.y*50.));
  vec3 speed=go-vec3(0.,pull*f,0.);
  vec3 stretch=mix(vec3(1.+.65*flat_,1.-.62*flat_,1.+.65*flat_),vec3(.8,1.35+.06*length(speed),.8),water);
  float turn=age*(4.+9.*dice4.x)*(1.-flat_)*(1.-water)+dice4.z*6.28;
  float c=cos(turn),z=sin(turn);
  q*=knob;q=vec3(q.x*c-q.y*z,q.x*z+q.y*c,q.z);m=vec3(m.x*c-m.y*z,m.x*z+m.y*c,m.z);
  p=at+q*size*stretch*show*melt*mix(1.,1.-flat_,water);
  n=normalize(m/stretch);vWater=water;
 }`
const clumpFragment = `
 ${snowGLSL}
 varying float vWater;
 void main(){
  vec3 n=normalize(vNor);float sm=getShadowMask();
  vec3 c=snowPaint(vPos,n,sm);
  if(vWater>.5){
   vec3 eye=normalize(cameraPosition-vPos);
   float rim=pow(1.-abs(dot(n,eye)),2.);
   c=dayLight(mix(vec3(.56,.68,.71),vec3(.93,.97,.97),clamp(.3*rim+smoothstep(.2,.9,dot(n,sunVector)),0.,1.)),vPos.xz,1.);
  }
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
 }`
// ---- powder ----------------------------------------------------------
const puffBody =
  soilSample +
  events +
  `
 varying vec4 vPuff;
 void place(out vec3 p,out vec3 n){
  int i=gl_InstanceID/${puffs};
  float order=float(gl_InstanceID-i*${puffs})/${puffs}.,amount=amountOf(i),age=shed[i].w;
  float show=step(order,amount*1.2+.18)*step(order,renderBudget.z+.04)*step(sortOf(i),.5)*step(0.,age);
  vec3 s=dice4.xyz-.5;
  float low=step(.70,order); // the last ones rise where the clumps land
  vec3 from=shed[i].xyz+vec3(s.x*6.6,.3+s.y*2.2,s.z*6.6),go=fling[i].xyz*(.35+.5*dice4.x);
  float floorY=soil(from.xz+go.xz*.4).r,end=landsAfter(go.y,max(0.,from.y-floorY));
  float t=age-mix(dice4.w*.28,end+.03,low);
  float slow=1.-exp(-3.2*max(t,0.));
  vec3 wind=vec3(groundWind.x,0.,groundWind.y)*groundWind.z;
  vec3 air=from+go*slow*.42+wind*(2.6*max(t,0.)-.6*slow)+vec3(s.x*2.2*slow,-(2.1+2.6*dice4.y)*max(t,0.)+.3*slow,s.z*2.2*slow);
  vec3 land=vec3(from.x+go.x*end+s.x*3.6*slow,floorY+.12+(.5+1.1*dice4.y)*slow,from.z+go.z*end+s.z*3.6*slow)+wind*max(t,0.);
  vec3 at=mix(air,land,low);
  at.y=max(at.y,soil(at.xz).r+.10);
  float life=mix(1.15+.75*dice4.w,.75,low),a=t<0.?0.:smoothstep(0.,.06,t)*(1.-smoothstep(.30*life,life,t));
  float size=(.24+.55*dice4.y)*(.55+1.5*slow)*(.7+.6*amount)*step(.001,a)*show;
  vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
  p=at+(right*position.x+up*position.y)*size;n=vec3(0.,1.,0.);
  vPuff=vec4(position.xy,a*mix(.36,.72,dice4.x)*mix(.45,1.,renderBudget.w),dice4.z);
 }`
const puffFragment = `
 varying vec4 vPuff;
 void main(){
  float r=length(vPuff.xy);
  // Uneven grains rather than an even smoke ball.
  float cloud=noise2d(vPuff.xy*2.3+vPuff.w*37.),grit=noise2d(vPuff.xy*9.+vPuff.w*91.);
  float a=vPuff.z*smoothstep(1.,.15,r+.55*(cloud-.5))*(.55+.75*grit);
  if(a<.01)discard;
  gl_FragColor=vec4(airlight(dayLight(vec3(.84,.88,.92),vPos.xz,.92),vPos),a);
  #include <colorspace_fragment>
 }`
export function snowFall(u, base) {
  const shed = Array.from({ length: eventRoom }, () => new T.Vector4(0, -99, 0, -1)),
    fling = Array.from({ length: eventRoom }, () => new T.Vector4(0, 0, 0, 0)),
    all = { ...treeUniforms(u), shed: { value: shed }, fling: { value: fling } },
    r = dice(61553),
    seeds = n => [4, Array.from({ length: n * 4 }, () => r())],
    ball = new T.Sphere(v(-30, 8, 82), 34),
    white = { hue: ramp(['#ffffff', '#ffffff', '#ffffff', '#ffffff', '#ffffff', '#ffffff']) }
  const s = mobile ? new T.SphereGeometry(1, 7, 5) : new T.SphereGeometry(1, 11, 8),
    list = (a, n) => [n, Array.from(a.array)]
  const clumps = mesh(
    instanced(
      { position: list(s.attributes.position, 3), normal: list(s.attributes.normal, 3) },
      Array.from(s.index.array),
      { dice4: seeds(eventRoom * lumps) }
    ),
    painted(all, base, white, clumpBody, clumpFragment),
    '红枫 · 雪团',
    ball
  )
  s.dispose()
  const powder = mesh(
    instanced({ position: [3, [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]] }, [0, 1, 2, 0, 2, 3], {
      dice4: seeds(eventRoom * puffs)
    }),
    painted(all, base, white, puffBody, puffFragment),
    '红枫 · 碎雪',
    ball
  )
  Object.assign(powder.material, { transparent: true, depthWrite: false, alphaToCoverage: false })
  powder.castShadow = false
  powder.onBeforeRender = () => {}
  powder.renderOrder = 8
  const meshes = [clumps, powder]
  for (const m of meshes) m.visible = false
  return {
    meshes,
    // Each event keeps the slot of its number for as long as it lasts.
    update(canopy) {
      const live = [0, 0]
      for (const q of shed) q.w = -1
      for (const e of canopy?.events || []) {
        const age = (canopy.n - e.tick) / 60
        if (age < 0 || age > lasting[e.kind]) continue
        const i = e.id % eventRoom
        shed[i].set(e.x * K, e.y * K, e.z * K, age)
        fling[i].set(e.vx * K, e.vy * K, e.vz * K, e.kind + Math.min(0.99, e.amount))
        live[e.kind]++
      }
      clumps.visible = live[0] + live[1] > 0
      powder.visible = live[0] > 0
    }
  }
}
