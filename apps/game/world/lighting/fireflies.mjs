// Fireflies of a summer night, low over the flower drifts and along the
// water. Where each one is depends on the seconds of the weather clock alone,
// so pausing, seeking and replaying show the same lights. One draw call. The
// four nearest to the kitten also light the blades below them.
import * as T from '#three/three.module.js'
import { K } from '#game/world/terrain/units.mjs'
import { clamp, earth, random, smooth, water } from '#game/world/terrain/land.mjs'
export const total = 176
// A few small swarms over the flower drifts, by the irises, under the willow
// and at the kitchen fence, with dark grass between them. The last number is
// how far a swarm strays.
const haunts = [
  [-24, 57, 6],
  [-65, 90, 6],
  [18, 75, 5],
  [-9, 87, 6],
  [-20, 98, 5],
  [55, 38, 5],
  [37, 48, 6],
  [-41, 107, 4],
  [-61, 65, 6],
  [9, 104, 4],
  [-78, 34, 5],
  [-44, 21, 6],
  [8, 61, 5],
  [-31, -50, 4]
]
const tau = Math.PI * 2
export function swarmAmount(air) {
  const { night = 0, winter = 0, spring = 0, autumn = 0, rain = 0, snow = 0, wind = 0 } = air
  return (
    smooth(0.3, 0.85, night) *
    clamp(1 - 1.3 * winter - 0.85 * spring - 1.3 * autumn, 0, 1) *
    clamp(1 - 1.7 * rain, 0, 1) *
    (1 - snow) *
    (1 - 0.8 * smooth(1.1, 1.9, wind))
  )
}
const seeds = (() => {
  const r = random(9041)
  return Array.from({ length: total }, (_, i) => {
    const [x, z, reach] = haunts[i % haunts.length],
      a = r() * tau,
      d = reach * Math.sqrt(r())
    return {
      x: x + Math.cos(a) * d,
      z: z + Math.sin(a) * d,
      roam: 1.8 + 2.6 * r(),
      high: 0.9 + 3 * r() ** 1.6,
      phase: r() * tau,
      turn: 0.11 + 0.12 * r(),
      beat: 3.9 + 3.4 * r(),
      size: 0.8 + 0.5 * r(),
      rank: r()
    }
  })
})()
// Place and light of one firefly. The flash climbs with it and dies slowly.
export function firefly(i, t, out = { x: 0, y: 0, z: 0, w: 0 }) {
  const s = seeds[i],
    a = t * s.turn * tau * 0.5 + s.phase,
    life = (((t + s.phase * 1.7) / s.beat) % 1) * s.beat
  out.x = s.x + s.roam * (Math.sin(a) + 0.42 * Math.sin(2.7 * a + s.phase))
  out.z = s.z + s.roam * (Math.cos(0.83 * a + 1) + 0.38 * Math.sin(2.3 * a))
  const flash = smooth(0, 0.28, life) * Math.exp(-1.7 * Math.max(0, life - 0.3))
  out.y =
    Math.max(water, earth(out.x, out.z)) + s.high + 0.5 * Math.sin(1.9 * a) + 0.35 * smooth(0, 1.4, life)
  out.w = flash + 0.05
  return out
}
const byDistance = (a, b) => a.d - b.d
const vert = `
 attribute vec4 spot;
 uniform vec2 screen;
 varying vec2 q;
 varying float power,core,glow;
 void main(){
  q=position.xy;power=spot.w;
  if(power<=.004){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec4 v=viewMatrix*vec4(spot.xyz,1.),c=projectionMatrix*v;
  // A point of light keeps two pixels in the overview and pales instead.
  float px=projectionMatrix[1][1]*screen.y*.5/max(.001,c.w),r=max(.95*px,6.2);
  core=clamp(.095*px/r,.07,.30);
  glow=mix(1.3,.66,smoothstep(4.,18.,.95*px))*mix(1.,.36,smoothstep(40.,130.,.95*px));
  power*=mix(.85,1.,smoothstep(2.,14.,.95*px));
  c.xy+=position.xy*r/(screen*.5)*c.w;
  gl_Position=c;
 }`
const frag = `
 varying vec2 q;
 varying float power,core,glow;
 void main(){
  float d=length(q);
  if(d>1.)discard;
  float halo=pow(1.-d,2.7),body=exp(-1.5*d*d/(core*core));
  gl_FragColor=vec4(0.,0.,0.,1.);
  lampOwn=power*(vec3(.50,.64,.09)*halo*glow+vec3(1.5,1.55,.55)*body);
 }`
export function fireflies(scene, u) {
  const g = new T.InstancedBufferGeometry(),
    spots = new T.InstancedBufferAttribute(new Float32Array(total * 4), 4)
  spots.setUsage(T.DynamicDrawUsage)
  g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.setAttribute('spot', spots)
  g.instanceCount = 0
  const screen = { value: new T.Vector2(1, 1) }
  // Adds light and leaves the coverage alone: a clear background stays clear.
  const mat = new T.ShaderMaterial({
    uniforms: { screen },
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
    blendSrcAlpha: T.ZeroFactor,
    blendDstAlpha: T.OneFactor
  })
  const mesh = new T.Mesh(g, mat)
  mesh.name = '萤火虫'
  mesh.frustumCulled = false
  mesh.renderOrder = 12
  mesh.visible = false
  scene.add(mesh)
  const fly = { x: 0, y: 0, z: 0, w: 0 },
    near = Array.from({ length: 5 }, () => ({ x: 0, y: 0, z: 0, w: 0, d: Infinity }))
  function update(air, renderer) {
    const amount = swarmAmount(air),
      share = clamp(u.renderBudget.value.z, 0, 1),
      cat = u.focusAt.value
    mesh.visible = amount > 0.01 && share > 0
    for (const n of near) {
      n.d = Infinity
      n.w = 0
    }
    if (mesh.visible) {
      renderer.getDrawingBufferSize(screen.value)
      const count = Math.round(total * (0.35 + 0.65 * share)),
        data = spots.array
      for (let i = 0; i < count; i++) {
        firefly(i, air.elapsed, fly)
        fly.w *= amount * smooth(seeds[i].rank * 0.8, seeds[i].rank * 0.8 + 0.2, amount) * seeds[i].size
        // They keep out of whiskers' reach and do not mind the rest.
        const dx = fly.x - cat.x,
          dz = fly.z - cat.z,
          d = Math.hypot(dx, dz, 0.6 * (fly.y - cat.y)),
          away = 1.7 * K * (1 - smooth(0.4 * K, 3 * K, d))
        const l = Math.hypot(dx, dz) || 1
        fly.x += (dx / l) * away
        fly.z += (dz / l) * away
        fly.y += 0.35 * away
        data[i * 4] = fly.x
        data[i * 4 + 1] = fly.y
        data[i * 4 + 2] = fly.z
        data[i * 4 + 3] = fly.w
        const far = Math.hypot(fly.x - cat.x, fly.z - cat.z)
        if (far < near[4].d) {
          const n = near[4]
          n.x = fly.x
          n.y = fly.y
          n.z = fly.z
          n.w = fly.w
          n.d = far
          near.sort(byDistance)
        }
      }
      g.instanceCount = count
      spots.needsUpdate = true
    }
    // The fifth is where the light runs out, so a change of rank never pops.
    const end = Math.min(near[4].d, 14 * K)
    u.flyAt.value.forEach((v, i) => {
      const n = near[i]
      v.set(n.x, n.y, n.z, n.d < end ? n.w * smooth(end, 0.72 * end, n.d) : 0)
    })
    return mesh.visible
  }
  return { mesh, update }
}
