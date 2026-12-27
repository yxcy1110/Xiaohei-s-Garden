// Draws what seasons.mjs keeps. Reads the state, never writes it. The leaves
// wear the same paint as the tree they fell from (willow-kit.mjs), so light,
// night, rain, snow and the four looks reach them through dayLight() and the
// shared uniforms without a line of their own here.
import * as T from '#three/three.module.js'
import { K } from '#game/world/terrain/units.mjs'
import { wavesGLSL } from '#game/world/lighting/landscape-shader.mjs'
import { painted, mesh, instanced, leafFragment, v } from '#game/world/trees/willow-kit.mjs'
import { species, stride, F, modes, kindOf, firstOf, leafCount } from './leaf-fall.mjs'
import { nx, nz, x0, z0, pitch } from './ice-field.mjs'
import { hash } from './surface.mjs'

// ---- shore ice, sampled by the water ----------------------------------
export function seasonUniforms(u) {
  if (!u.iceMap) {
    const map = new T.DataTexture(new Uint8Array(nx * nz * 2), nx, nz, T.RGFormat)
    map.magFilter = map.minFilter = T.LinearFilter
    map.needsUpdate = true
    u.iceMap = { value: map }
    u.iceState = { value: new T.Vector4() } // frost, thaw
  }
  return u
}
export const iceGLSL = `
 uniform sampler2D iceMap; // how readily it freezes, broken open
 uniform vec4 iceState; // frost, thaw
 // x thickness of the whole sheet here, y how far it is broken.
 vec2 iceAt(vec2 p){
  vec2 c=texture2D(iceMap,(p-vec2(${x0.toFixed(1)},${z0.toFixed(1)}))/vec2(${(nx * pitch).toFixed(2)},${(nz * pitch).toFixed(2)})).rg;
  return vec2(clamp((c.r-(1.-iceState.x))*1.9,0.,1.),smoothstep(.25,.8,c.g));
 }`

// ---- leaves ------------------------------------------------------------
const litterBody =
  wavesGLSL +
  `
 attribute vec3 guide;
 attribute vec4 spot; // place and size, drawing units
 attribute vec4 pose; // heading, pitch, roll, turn on its own face
 attribute vec4 look; // tone, seed, in the air 0..1, on the water 1, on the lawn -1
 varying vec4 vLeaf;varying float vLobe;varying vec2 vAir;
 vec3 about(vec3 q){
  float c=cos(pose.w),s=sin(pose.w);q=vec3(q.x*c+q.z*s,q.y,q.z*c-q.x*s);
  c=cos(pose.z);s=sin(pose.z);q=vec3(q.x*c-q.y*s,q.x*s+q.y*c,q.z);
  c=cos(pose.y);s=sin(pose.y);q=vec3(q.x,q.y*c-q.z*s,q.y*s+q.z*c);
  c=cos(pose.x);s=sin(pose.x);return vec3(q.x*c+q.z*s,q.y,q.z*c-q.x*s);
 }
 void place(out vec3 p,out vec3 n){
  // Curled and springy in the air, pressed flat once it lies.
  vec3 l=position-vec3(0.,.22,0.);
  float flat_=mix(.30,1.15,look.z);
  l.z*=flat_;l.z+=(.05+.10*look.z*sin(look.y*40.+pose.y*2.))*l.x*l.x;
  p=spot.xyz+about(vec3(l.x,l.z,-l.y)*spot.w);
  n=normalize(about(vec3(normal.x*flat_,normal.z,-normal.y*flat_)));
  if(look.w>.01){
   vec2 a=p.xz-airDrift.xy*.88;
   p.y+=look.w*(waveAt(p.xz).x*1.34+.05+.016*sin(dot(a,vec2(1.47,1.28)))+.05*look.y);
  }
  if(look.w<-.01){
   // It sinks with the blades that paws and bodies bend down.
   vec3 cat=(spot.xyz-focusAt)/${K.toFixed(4)},pal=(spot.xyz-friendAt.xyz)/${K.toFixed(4)};
   float low=footprint(spot.xz).b;
   low=max(low,(1.-smoothstep(.55,1.05,length(cat.xz)))*step(abs(cat.y),.9));
   low=max(low,friendAt.w*(1.-smoothstep(.35,.75,length(pal.xz)))*step(abs(pal.y),1.2));
   p.y-=${(0.25 * K).toFixed(3)}*low*(1.-look.z);
  }
  vLeaf=vec4(guide.xy,look.y,look.x);vLobe=guide.z;vAir=vec2(.6*look.z,1.-.8*max(look.w,0.));
 }`
export function litter(parent, u, kinds) {
  const parts = kinds.map(({ template, index, colours, star }, k) => {
    const n = species[k].count,
      zero = () => [4, new Array(n * 4).fill(0)]
    const g = instanced(template, index, { spot: zero(), pose: zero(), look: zero() })
    for (const a of ['spot', 'pose', 'look']) g.attributes[a].setUsage(T.DynamicDrawUsage)
    const m = mesh(
      g,
      painted(u, [0, 0, 0, 1], colours, litterBody, leafFragment(star)),
      '落叶 · ' + species[k].id,
      new T.Sphere(v(0, 10, 0), 160)
    )
    m.visible = false
    parent.add(m)
    return { m, g, n }
  })
  // Sizes and tones belong to the leaf, whatever happens to it.
  const size = new Float32Array(leafCount),
    tone = new Float32Array(leafCount),
    seed = new Float32Array(leafCount)
  for (let i = 0; i < leafCount; i++) {
    const [a, b] = species[kindOf[i]].size
    size[i] = a + (b - a) * hash(i, 50) ** 1.4
    tone[i] = 0.34 + 0.44 * hash(i, 51)
    seed[i] = hash(i, 52)
  }
  return {
    meshes: parts.map(p => p.m),
    update(fall, share) {
      const { s, mode } = fall
      parts.forEach(({ m, g, n }, k) => {
        const { spot, pose, look } = g.attributes,
          most = Math.ceil(n * share)
        let c = 0
        if (fall.live)
          for (let i = firstOf[k], end = firstOf[k] + most; i < end; i++) {
            const state = mode[i]
            if (!state) continue
            const j = i * stride,
              show = s[j + F.show]
            if (show <= 0) continue
            spot.setXYZW(c, s[j] * K, s[j + 1] * K, s[j + 2] * K, size[i] * show)
            pose.setXYZW(c, s[j + F.yaw], s[j + F.pitch], s[j + F.roll], s[j + F.self])
            const wet = state === modes.water || state === modes.ice,
              up = state === modes.air ? 1 : state === modes.leaving ? 0 : Math.max(0, 1 - s[j + F.age] * 3)
            look.setXYZW(
              c,
              tone[i],
              seed[i],
              up,
              wet ? 1 : state === modes.ground && s[j + F.phase] > 0.1 ? -1 : 0
            )
            c++
          }
        m.visible = c > 0
        m.userData.out = c / n
        if (c) spot.needsUpdate = pose.needsUpdate = look.needsUpdate = true
      })
    }
  }
}

// ---- windfalls: the very instances of the crown --------------------------
const jog = {}
function windfalls(g) {
  const { trip, turn } = g.attributes
  let stamp = ''
  return orchard => {
    // Nothing off the tree and nothing about to be: leave the buffer alone.
    const busy = orchard.fruit.length || orchard.empty.length || orchard.next >= 0
    if (!busy && stamp === 'still') return
    stamp = busy ? '' : 'still'
    for (let i = 0; i < trip.count; i++) trip.setXYZW(i, 0, 0, 0, -1)
    for (const e of orchard.empty) trip.setW(e[0], -Math.max(1e-4, orchard.grown(e[0])))
    if (orchard.next >= 0) {
      orchard.shiver(jog)
      trip.setXYZ(orchard.next, jog.x * K, jog.y * K, jog.z * K)
    }
    for (const f of orchard.fruit) {
      trip.setXYZW(f.seat, f.x * K, f.y * K, f.z * K, Math.max(1e-4, 1 - f.gone))
      turn.setXYZW(f.seat, ...f.q)
    }
    trip.needsUpdate = turn.needsUpdate = true
  }
}
export function seasonView(parent, u, kinds, harvest) {
  seasonUniforms(u)
  const leaves = litter(parent, u, kinds),
    fruit = windfalls(harvest),
    map = u.iceMap.value
  let drawn = null,
    version = -1
  return {
    meshes: leaves.meshes,
    update(seasons) {
      const { fall, orchard, ice } = seasons
      leaves.update(fall, Math.max(0.5, Math.min(1, u.renderBudget.value.z)))
      fruit(orchard)
      u.iceState.value.set(ice.frost, ice.thaw, 0, 0)
      if (ice.frost > 0 && (version !== ice.version || drawn !== ice)) {
        ice.encode(map.image.data)
        map.needsUpdate = true
        version = ice.version
        drawn = ice
      }
    }
  }
}
