import { HZ } from '#core/time.mjs'
import { K } from '#game/world/terrain/units.mjs'
// Wind is integrated in world coordinates. Turning the camera or seeking
// an operation recording never starts a new random cloud of particles.
import * as T from '#three/three.module.js'
import { fieldGLSL, soilSample } from './landscape-shader.mjs'
import { water, random, clamp } from '#game/world/terrain/land.mjs'
import { awningPull } from '#game/world/courtyard/awning-plan.mjs'
import { shelterMap } from './rain-shelter.mjs'
import { minute } from './rain-brush.mjs'
import { fallingLayers } from './rain-fall.mjs'
import { groundSplashes } from './rain-splash.mjs'
import { eaveDrips } from './rain-eaves.mjs'
import { yardPools } from './rain-pools.mjs'

function batch(parent, u, count, vertexShader, order, seed) {
  const r = random(seed)
  const g = new T.InstancedBufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  const data = new Float32Array(count * 4)
  for (let i = 0; i < data.length; i++) data[i] = r()
  g.setAttribute('seed', new T.InstancedBufferAttribute(data, 4))
  g.instanceCount = count
  const material = new T.ShaderMaterial({
    uniforms: u,
    vertexShader,
    fragmentShader: softDot,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide
  })
  material.forceSinglePass = true
  const mesh = new T.Mesh(g, material)
  mesh.frustumCulled = false
  mesh.renderOrder = order
  parent.add(mesh)
  return mesh
}
const softDot = `
 varying vec2 local;
 varying vec4 pigment;
 void main(){
  float a=1.-smoothstep(.04,1.,dot(local,local));
  gl_FragColor=vec4(pigment.rgb,pigment.a*a);
 }
`
const prefix =
  fieldGLSL +
  soilSample +
  `
 attribute vec4 seed;
 varying vec2 local;
 varying vec4 pigment;
 const float waterHeight=${water};
 vec3 wrapBox(vec3 a,vec3 center,vec3 size){
  return center+(fract((a-center)/size+.5)-.5)*size;
 }
 float district(vec3 p){
  vec2 m=pow(abs(p.xz/vec2(104.,108.)),vec2(2.5));
  return 1.-smoothstep(.744,.996,m.x+m.y);
 }
 float distanceFade(vec3 p,float farEdge){
  float d=length(p-cameraPosition);
  return district(p)*(1.-smoothstep(0.,31.,overlook))*smoothstep(1.8,5.6,d)*(1.-smoothstep(.72*farEdge,farEdge,d));
 }
`
// Pollen in the light. Falling leaves are real ones, from the trees.
const motes =
  prefix +
  `
 uniform vec3 headWorld;
 void main(){
  float t=airDrift.z;
  float a=seed.z*41.+t*(.76+seed.y);
  vec3 size=vec3(43.,21.,43.);
  vec3 p=seed.xyz*size;
  p.xz+=airDrift.xy*(.69+2.1*seed.z)+.5*vec2(cos(a),sin(a));
  p.y+=.44*sin(a*.66)-t*(.43+1.3*seed.w);
  p=wrapBox(p,cameraPosition,size);
  local=position.xy;
  float h=p.y-max(waterHeight,soil(p.xz).r);
  float fade=distanceFade(p,20.)*smoothstep(.0,.35,h)*(1.-smoothstep(6.,14.,h));
  fade*=clamp(1.-weatherPass.y*1.33-weatherPass.z*1.5,0.,1.);
  // A mote metres in front of the nose can still look like a grey dot
  // painted on a pupil. Use distance to its ray, including during a leap.
  vec3 toward=normalize(p-cameraPosition+vec3(0.,.000001,0.));
  vec3 head=headWorld-cameraPosition;
  float separation=length(cross(head,toward))/${K.toFixed(6)};
  fade*=smoothstep(1.106,1.39,separation);
  vec4 v=viewMatrix*vec4(p,1.);
  v.xy+=(.009+.016*seed.x)*local;
  gl_Position=projectionMatrix*v;
  pigment=vec4(1.49,1.36,.83,fade*(.47+.29*sin(a)));
 }
`
const splash =
  prefix +
  `
 // Up to sixteen recent hits, eight ballistic beads per hit.
 uniform vec4 strikes[16];
 void main(){
  int i=gl_InstanceID/8;
  vec4 hit=strikes[i];
  float t=hit.z;
  float angle=seed.x*6.28319;
  vec2 dir=vec2(sin(angle),cos(angle));
  float f=clamp(hit.w,.07,2.7);
  float planar=.78+1.34*seed.z;
  vec3 p=vec3(0.);
  p.xz=hit.xy+dir*(.105+t*planar)+groundWind.xy*(.16*t*groundWind.z);
  p.y=waterHeight+t*(1.13+(.49+seed.y)*f-8.77*t);
  vec4 v=viewMatrix*vec4(p,1.);
  local=position.xy;
  v.xy+=local*vec2(.026,.033)*(.51+.83*seed.w)*(.523+f*.33);
  gl_Position=projectionMatrix*v;
  float a=t>=0.&&t<.58?smoothstep(.003,.076,p.y-waterHeight):0.;
  pigment=vec4(.732,.929,.985,a*(.52+.3*seed.x));
 }
`
export function precipitation(scene, u, env, camera, headWorld) {
  // Shared by every layer: the cover map, an exact one minute clock and
  // the share of particles the budget allows.
  const shared = {
    ...u,
    shelter: { value: shelterMap() },
    shelterPull: { value: 0 },
    beat: { value: 0 },
    share: { value: 1 }
  }
  const falling = fallingLayers(scene, shared),
    splashes = groundSplashes(scene, shared, u.focusAt.value),
    eaves = eaveDrips(scene, shared),
    pools = yardPools(scene, shared)
  const pollen = batch(scene, { ...u, headWorld: { value: headWorld } }, 1250, motes, 8, 191)
  pollen.name = '花粉与落叶'
  const strikes = Array.from({ length: 16 }, () => new T.Vector4())
  const drops = batch(scene, { ...u, strikes: { value: strikes } }, 128, splash, 7, 341)
  const skip = [pollen, drops, splashes.mesh, eaves.mesh, pools.mesh, ...falling.meshes]
  return function update(quality) {
    const { air, memo } = env,
      zoom = u.overlook.value,
      budget = u.renderBudget.value
    const level = clamp(quality, 0, 1) * clamp(budget.z, 0, 1),
      extras = level * clamp(budget.y, 0, 1)
    shared.shelterPull.value = awningPull(air)
    shared.share.value = level
    shared.beat.value = air.elapsed % minute
    falling.update(camera, air, level)
    splashes.update(air, extras, zoom)
    eaves.update(air, extras, zoom)
    pools.update(air)
    pollen.visible = level > 0 && air.rain < 0.74 && air.snow < 0.67 && zoom < 31
    pollen.geometry.instanceCount = Math.round(1250 * level)
    let n = 0
    for (const event of memo.events) {
      const age = (memo.n - event.tick) / HZ
      if (age < 0.58 && age >= 0) strikes[n++].set(event.x * K, event.z * K, age, event.vy)
    }
    drops.visible = n > 0
    drops.geometry.instanceCount = n * 8
    return skip
  }
}
