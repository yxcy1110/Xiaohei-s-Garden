// Draws what the player gave. Reads the state of the last fixed step and writes
// nothing back, so a paused, repeated or skipped frame can't move a thing.
import * as T from '#three/three.module.js'
import { clamp, smooth } from '#game/world/terrain/terrain.mjs'
import { offerModels } from './offer-models.mjs'
import { slopeAt } from './offer-ground.mjs'
import { biteEdge, offerSpecs } from './offer-kinds.mjs'
import { ownOffer } from './offers.mjs'
import { woolOf } from './toys.mjs'

const slots = 26
// Soft contact shade and the rings of an impact lie flat on the ground. All of
// them share one instanced quad.
const decalVert = `
 attribute vec4 look; // ring or shade, strength, width, on water
 varying vec2 p;varying vec4 v;
 void main(){
  p=position.xz;v=look;
  gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
 }`
const decalFrag = `
 uniform float daylight;
 varying vec2 p;varying vec4 v;
 void main(){
  float r=length(p);
  if(v.x<.5){
   float s=1.-smoothstep(.12,1.,r);
   gl_FragColor=vec4(.105,.09,.115,s*s*v.y);
  }else{
   float line=1.-smoothstep(.35,1.,abs(r-(1.-v.z))/v.z);
   vec3 c=mix(vec3(.93,.87,.7),vec3(.88,.98,.95),v.w)*(.3+.7*daylight);
   gl_FragColor=vec4(c,line*v.y);
  }
  if(gl_FragColor.a<.004)discard;
  #include <colorspace_fragment>
 }`
function decals(parent) {
  const quad = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
    look = new T.InstancedBufferAttribute(new Float32Array(slots * 4), 4)
  look.setUsage(T.DynamicDrawUsage)
  quad.setAttribute('look', look)
  const mesh = new T.InstancedMesh(
    quad,
    new T.ShaderMaterial({
      uniforms: { daylight: { value: 1 } },
      vertexShader: decalVert,
      fragmentShader: decalFrag,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3
    }),
    slots
  )
  mesh.name = '投放 · 影与涟漪'
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.visible = false
  mesh.renderOrder = 2
  mesh.raycast = () => {}
  parent.add(mesh)
  const one = new T.Object3D(),
    up = new T.Vector3(0, 1, 0),
    n = new T.Vector3()
  let count = 0
  return {
    begin: () => (count = 0),
    put(x, y, z, tilt, size, ring, strength, width = 0, water = 0) {
      if (count >= slots || strength < 0.01) return
      one.position.set(x, y, z)
      one.quaternion.setFromUnitVectors(up, n.set(-tilt[0], 1, -tilt[1]).normalize())
      one.scale.set(size, 1, size)
      one.updateMatrix()
      mesh.setMatrixAt(count, one.matrix)
      look.setXYZW(count++, ring, strength, width, water)
    },
    end(daylight) {
      mesh.visible = count > 0
      mesh.count = count
      if (!count) return
      mesh.material.uniforms.daylight.value = daylight
      mesh.instanceMatrix.needsUpdate = look.needsUpdate = true
    }
  }
}

const level = [0, 0]
export function offerShow(actors, cat) {
  const models = offerModels(),
    pool = {},
    marks = decals(actors)
  // One of each from the start. Their shaders are built with the yard.
  for (const kind of Object.keys(models.shelf)) {
    const mesh = models.make(kind)
    mesh.visible = false
    actors.add(mesh)
    pool[kind] = [mesh]
  }
  const used = {}
  const take = kind => {
    const i = (used[kind] = (used[kind] ?? 0) + 1) - 1
    if (!pool[kind][i]) actors.add((pool[kind][i] = models.make(kind)))
    return pool[kind][i]
  }
  const up = new T.Vector3(0, 1, 0),
    axis = new T.Vector3(),
    turn = new T.Quaternion(),
    lean = new T.Quaternion()
  // Shared with the preview: the thing in the hand is posed like the one that
  // is about to be let go.
  function pose(mesh, kind, { x, y, z, lift = 0, yaw = 0, q = null, slope = level, flutter = 0, gain = 1 }) {
    mesh.position.set(x, y + lift + offerSpecs[kind].middle * gain, z)
    if (q) mesh.quaternion.fromArray(q)
    else {
      const near = 1 - smooth(0.02, 0.5, lift)
      lean.setFromUnitVectors(up, axis.set(-slope[0] * near, 1, -slope[1] * near).normalize())
      mesh.quaternion.setFromAxisAngle(up, yaw)
      // A flat thing in the air shows its broad side to the one who let it go,
      // and turns down onto its flank as it lands.
      if (!offerSpecs[kind].round)
        mesh.quaternion.multiply(turn.setFromAxisAngle(axis.set(1, 0, 0), -0.95 * smooth(0.05, 0.6, lift)))
      if (flutter) mesh.quaternion.multiply(turn.setFromAxisAngle(axis.set(0.32, 0, 1).normalize(), flutter))
      mesh.quaternion.premultiply(lean)
    }
    mesh.scale.setScalar(gain)
  }
  function draw(q, skip = null) {
    const list = q.gifts,
      gain = api.gain(),
      hidden = api.lifted,
      env = cat.kit?.environment
    for (const kind of Object.keys(pool)) used[kind] = 0
    marks.begin()
    if (list)
      for (const g of list) {
        // A coin in a trick is drawn by the trick.
        if (!ownOffer(g) || g.taken) continue
        const spec = offerSpecs[g.kind],
          ball = g.ball
        const slope = g.wet || g.lift > 0.6 ? level : slopeAt(g.x, g.z, g.low)
        // A ball in the mouth, or in a game, is drawn by the yarn itself.
        const own = !(ball && (ball === skip || ball.carried)) && g.id !== hidden
        const heave =
          g.wet && env?.waves ? env.waves.read(g.x, g.z) + 0.012 * Math.sin(g.age * 2.1 + g.id) : 0
        const since = q.seconds - g.knock.at
        if (own) {
          const mesh = take(g.kind)
          mesh.visible = true
          const air = clamp(g.lift, 0, 1)
          let flutter = spec.round ? 0 : air * 0.7 * Math.sin(g.age * 11 + g.id)
          // A coin rings down on its rim.
          if (g.kind === '铜钱' && g.knock.n)
            flutter += 0.5 * Math.exp(-4.4 * since) * Math.sin(since * (24 + 40 * Math.min(1, since)))
          pose(mesh, g.kind, {
            x: g.x,
            y: g.y + heave,
            z: g.z,
            lift: g.lift,
            yaw: g.yaw + (g.kind === '铜钱' ? 5 * Math.exp(-3 * since) * +(g.knock.n > 0) : 0),
            q: ball ? woolOf(ball) : g.body && spec.round ? g.body.q : spec.round ? g.q : null,
            slope,
            flutter,
            gain
          })
          if (g.wet && !spec.round) mesh.rotateZ(0.09 * Math.sin(g.age * 1.7 + g.id))
          if (ball?.squash) {
            const s = ball.squash
            mesh.scale.set(1 + s * 0.54, 1 - s, 1 + s * 0.54).multiplyScalar(gain)
          }
          if (spec.food) mesh.geometry = models.bitten(g.left)
          if (g.leave) mesh.scale.multiplyScalar(smooth(0, g.consumed ? 0.34 : 0.62, g.leave))
        }
        const alive = g.leave ? smooth(0, 0.6, g.leave) : 1
        // The shade stays under what is left of a fish.
        const lost = spec.food ? biteEdge(1) - biteEdge(g.left) : 0
        if (!g.wet && g.id !== hidden && !ball?.carried)
          marks.put(
            g.x - 0.5 * lost * Math.cos(g.yaw) * gain,
            g.y + 0.014,
            g.z + 0.5 * lost * Math.sin(g.yaw) * gain,
            slope,
            (g.kind === '鱼干' ? 0.5 - 0.3 * lost : 0.17 + spec.size * 1.05) * gain * (1 + g.lift * 0.5),
            0,
            (0.56 * alive) / (1 + 3.4 * g.lift)
          )
        // The last impact, and a quiet ring around whatever is afloat.
        if (g.knock.n && since < 0.75) {
          const wet = g.knock.on === '水',
            span = wet ? 0.75 : 0.36,
            t = since / span
          if (t < 1)
            marks.put(
              g.x,
              g.y + 0.02,
              g.z,
              slope,
              (0.2 + spec.size + (wet ? 0.95 : 0.36) * Math.sqrt(t) * clamp(g.knock.v / 4, 0.4, 1.2)) * gain,
              1,
              (1 - t) * (wet ? 0.6 : 0.4) * clamp(g.knock.v / 3, 0.25, 1),
              0.24,
              +wet
            )
        }
        if (g.wet && !g.leave) {
          const t = (g.age * 0.42 + g.id * 0.37) % 1
          marks.put(
            g.x,
            g.y + 0.02 + heave,
            g.z,
            level,
            (0.24 + spec.size + 0.42 * t) * gain,
            1,
            0.3 * (1 - t) * smooth(0, 0.15, t),
            0.16,
            1
          )
        }
      }
    for (const [kind, meshes] of Object.entries(pool))
      for (let i = used[kind]; i < meshes.length; i++) meshes[i].visible = false
    marks.end(env?.air?.sun ?? 1)
  }
  // The controls borrow the same models for what is still in the hand. They
  // also tell how much larger the overview shows small things, and which one is
  // in the hand at the moment. Neither ever reaches the simulation.
  const api = { draw, pose, models, gain: () => 1, lifted: 0 }
  actors.userData.offers = api
  return api
}
