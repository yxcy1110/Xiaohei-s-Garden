import { muzzleVertex, cranium } from './landmarks.mjs'
import { loadKitten } from '#character/mesh/load.mjs'
import { shadowVert, shadowFrag } from '#game/world/lighting/landscape-shader.mjs'
import { K as unit } from '#game/world/terrain/units.mjs'
import * as THREE from '#three/three.module.js'
import { Rig } from '#character/rig/rig.mjs'
import { occluders, vertexLight } from '#character/render/shade.mjs'
import { faceMaterial, faceShader } from '#character/render/face.mjs'
import { updateGeometry } from '#character/mesh/normals.mjs'
import { triangleBinding } from '#character/interaction/grip.mjs'
import { mobile } from '#game/mobile.mjs'
import { Kit } from '#game/simulation.mjs'
import { hub } from '#game/movement/origin.mjs'
import { coatLighting, coatUniforms } from './coat.mjs'
import { compact } from './palette.mjs'
export async function avatar(scene, lib, options) {
  const { source, K, meshGeo, posAttr, pos, rest, error, kernel } = await loadKitten()
  if (mobile) await compact(source.material.map)
  const rig = new Rig(K, source.skeleton.boneInverses, source.skeleton)
  const kit = new Kit(rig, rest, lib, options)
  const facial = faceMaterial(meshGeo, rest),
    ambient = occluders(K)
  // Keep the actual holders shared, including the values restored before frame one.
  const coat = {
    sunRay: { value: new THREE.Vector3() },
    sunTint: { value: new THREE.Color() },
    weather: { value: new THREE.Vector4() },
    ...coatUniforms(),
    albedo: { value: source.material.map },
    mode: { value: 0 }
  }
  const skin = new THREE.ShaderMaterial({
    lights: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      friendAt: options.friendAt,
      ...coat,
      ...facial.uniforms,
      balls: { value: ambient.balls }
    },
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    vertexShader:
      shadowVert +
      `
 ${vertexLight}
 attribute float cavity;
 attribute vec3 materialPoint;
 varying vec3 bindFace;
 varying float occ,contactAO;
 varying vec2 tc;
 varying vec3 nrm,p,coatPoint;
 void main(){
   contactAO=shade(position,normal);
   bindFace=materialPoint;tc=uv;occ=cavity;nrm=normalMatrix*normal;p=position;
   vec4 worldPosition=modelMatrix*vec4(position,1.);
   coatPoint=worldPosition.xyz;
   vec3 transformedNormal=nrm;
   gl_Position=projectionMatrix*viewMatrix*worldPosition;
   #include <shadowmap_vertex>
 }`,
    fragmentShader:
      shadowFrag +
      `
 uniform vec4 friendAt;
 uniform sampler2D albedo;
 varying float occ,contactAO;
 varying vec2 tc;
 varying vec3 nrm,p,coatPoint;
 ${faceShader}
 ${coatLighting}
 void main(){
   vec3 n=normalize(nrm);
   float ambiance=(1.-.64*pow(max(0.,occ),.8))*(1.-.91*contactAO);
   float foot=.72+.28*smoothstep(0.,.093,p.y);
   float visibility=getShadowMask();
   vec3 base=pow(max(texture2D(albedo,tc).rgb,vec3(0.)),vec3(.454545));
   if(mode==0)base=faceColor(base);
   vec3 c=shadeCoat(base,n,ambiance,foot,visibility);
   // Close contact for the companion on the head. This is sampled
   // from the two interpolated surfaces, never baked into the face.
   vec3 dFriend=(friendAt.xyz-coatPoint)/${unit.toFixed(5)};
   float contact=1.-smoothstep(.047,.267,dot(dFriend,dFriend));
   c*=1.-.693*friendAt.w*contact;
   gl_FragColor=vec4(c,1.);
   #include <colorspace_fragment>
 }`
  })
  const group = new THREE.Group(),
    mesh = new THREE.Mesh(meshGeo, skin)
  mesh.frustumCulled = false
  mesh.castShadow = true
  mesh.receiveShadow = true
  group.add(mesh)
  scene.add(group)
  // The solver advances at 120 Hz. A 60, 90 or 144 Hz display rarely
  // lands exactly on a tick. Keep two final poses and draw in between;
  // the interpolation never feeds the simulation, hand or replay back.
  const pose = room => ({
    st: null,
    p: room ?? pos.slice(),
    o: new THREE.Vector3(),
    q: new THREE.Quaternion(),
    offset: new THREE.Vector3(),
    plane: 0
  })
  let current = pose(kernel?.poses[0]),
    previous = pose(kernel?.poses[1])
  // kitten.neutral.1 has a stable display point order. Take these anchors
  // from the same two interpolated poses as the face and the carried ball.
  const back = new THREE.Vector3()
  const display = {
    centre: new THREE.Vector3(),
    headWorld: new THREE.Vector3(),
    lipWorld: new THREE.Vector3(),
    support: 0,
    alpha: 1
  }
  function capture(a, lastOnly = false) {
    const { g } = kit
    // Keep the previous transforms for the endpoint interpolation, but
    // never blend the stale mesh on a sub-tick draw after a clock reset.
    if (!lastOnly) kit.skin(a.p)
    a.o.copy(g.o)
    a.q.copy(g.q)
    a.st = lastOnly ? null : kit.st
    a.plane = g.raise
    a.offset.set(-g.ox, 0, hub - g.oz)
  }
  function mark(lastOnly = false) {
    if (current.st === kit.st) [previous, current] = [current, previous]
    else if (kit.st !== previous.st) capture(previous, lastOnly)
  }
  function update(alpha = 1) {
    if (current.st !== kit.st || alpha >= 1) capture(current)
    const a = previous,
      b = current
    if (!a.st || b.st.tick !== a.st.tick + 1 || a.o.distanceToSquared(b.o) > 1) alpha = 1
    if (alpha >= 1) pos.set(b.p)
    else if (kernel) kernel.blend(a.p, b.p, alpha)
    else for (let i = 0; i < pos.length; i++) pos[i] = a.p[i] + (b.p[i] - a.p[i]) * alpha
    display.alpha = alpha
    posAttr.needsUpdate = true
    facial.set(rig.p, pos)
    ambient.update(pos, rig.p)
    updateGeometry(meshGeo)
    group.position.lerpVectors(a.o, b.o, alpha)
    group.quaternion.slerpQuaternions(a.q, b.q, alpha)
    mesh.position.lerpVectors(a.offset, b.offset, alpha)
    display.centre.copy(group.position)
    display.support = a.plane + (b.plane - a.plane) * alpha
    group.updateMatrixWorld(true)
    display.headWorld
      .fromArray(pos, 3 * cranium[0])
      .lerp(back.fromArray(pos, 3 * cranium[1]), 0.5)
      .applyMatrix4(mesh.matrixWorld)
    display.lipWorld.fromArray(pos, 3 * muzzleVertex).applyMatrix4(mesh.matrixWorld)
  }
  update()
  const hit = ray => {
    const h = ray.intersectObject(mesh, false)[0]
    if (!h) return null
    const binding = triangleBinding({ ...h, point: mesh.worldToLocal(h.point.clone()) }, pos)
    return { binding, point: h.point, distance: h.distance }
  }
  return { mesh, group, kit, pos, skin, coat, hit, rest, error, update, mark, display }
}
