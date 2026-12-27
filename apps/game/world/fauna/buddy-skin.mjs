// One rounded, seamless surface with two small ear tips. The eye rings,
// slits and cyan mouth stay on the sphere as the body changes shape.
import * as T from '#three/three.module.js'
import { shadowVert, shadowFrag, shaded } from '#game/world/lighting/landscape-shader.mjs'
import { paletteShader } from '#character/render/face.mjs'
import { coatLighting } from '#game/character/coat.mjs'
import { half, radius } from './buddy.mjs'
import { K } from '#game/world/terrain/units.mjs'
const vert =
  shadowVert +
  `
 attribute vec3 ink;
 varying vec3 coatPoint,nrm,bindFace;
 void main(){
  // Resting head space for the face guard and pencil strokes. Never world coordinates.
  bindFace=ink*.9+vec3(0.,1.578,0.);
  vec4 worldPosition=modelMatrix*vec4(position,1.);
  coatPoint=worldPosition.xyz;
  vec3 transformedNormal=normalMatrix*normal;
  nrm=transformedNormal;
  gl_Position=projectionMatrix*viewMatrix*worldPosition;
  #include <shadowmap_vertex>
 }`
const frag =
  shadowFrag +
  `
 varying vec3 coatPoint,nrm,bindFace;
 uniform vec4 features;
 uniform sampler2D albedo;
 ${coatLighting}
 ${paletteShader}
 float under(float x,float t){float w=max(.005,fwidth(x)*.66);return 1.-smoothstep(t-w,t+w,x);}
 void main(){
  float blink=features.x;
  vec3 U=normalize(bindFace-vec3(0.,1.578,0.));
  vec2 uv=vec2(atan(U.x,max(.037,U.z)),U.y);
  vec2 q=vec2(abs(uv.x)-.573,uv.y-.074);
  float closed=smoothstep(.79,.957,blink);
  float open=max(.01,1.-blink);
  float slant=.09*features.w-.054;
  vec2 eye=vec2(q.x/.494,(q.y-slant*q.x)/(.651*open));
  float rim=under(length(eye),1.);
  float iris=under(length(eye-vec2(features.y*sign(U.x),features.z)),.735);
  float thin=abs(q.y-.17*q.x+.046*q.x*q.x-.01);
  float slit=under(length(vec2(max(0.,abs(q.x)-.51),thin)),.029);
  float Y=uv.y+.343;
  float v=clamp(features.w,0.,1.);
  float mouth=under(max(max(abs(uv.x)*.996-(Y+mix(.11,.247,v))*.503,Y-.048),-Y-mix(.104,.242,v)),0.);
  float front=smoothstep(.04,.14,U.z);
  // Same four palette texels as faceColor. The independent eye/mouth masks
  // stay on the sphere even when the companion blinks, hops or flattens.
  vec3 fur=texcol(vec2(.025,.5)),white=texcol(vec2(.5,.5)),pupil=pupilInk();
  vec3 base=mix(fur,mix(white,pupil,iris),rim*front*(1.-closed));
  base=mix(base,white,slit*closed*front);
  base=mix(base,texcol(vec2(.025,.97)),mouth*front);
  vec3 c=shadeCoat(base,normalize(nrm),1.,1.,getShadowMask());
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
 }`
function shape() {
  const g = new T.SphereGeometry(1, 72, 48)
  const a = g.getAttribute('position'),
    ink = a.clone()
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i),
      y = a.getY(i),
      z = a.getZ(i)
    const d = ((Math.abs(x) - 0.456) / 0.124) ** 2 + ((z + 0.021) / 0.127) ** 2
    const ear = y > 0 ? 0.194 * Math.exp(-d * 0.84) : 0
    a.setXYZ(i, x * (1 + 0.16 * ear), y + ear + 0.054 * Math.pow(Math.max(0, -y), 7), z)
  }
  g.setAttribute('ink', ink)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}
export function companion(actors, cat, u) {
  const features = { value: new T.Vector4() }
  const mat = shaded({ ...cat.coat, features }, vert, frag)
  const mesh = new T.Mesh(shape(), mat)
  mesh.name = '嘿咻'
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.visible = false
  actors.add(mesh)
  const scalp = [],
    top = new T.Vector3(),
    p = new T.Vector3()
  for (let i = 0; i < cat.rest.length; i += 3) {
    const a = cat.rest
    if (Math.abs(a[i]) < 0.136 && Math.abs(a[i + 2] - 0.09) < 0.127 && a[i + 1] > 2.332) scalp.push(i)
  }
  if (!scalp.length) throw Error('头顶标记与母模不匹配')
  return {
    mesh,
    scalp,
    update(b) {
      mesh.visible = b.visible > 0.003
      if (!mesh.visible) {
        u.friendAt.value.w = 0
        return
      }
      const a = cat.display.alpha,
        prev = b.last
      const read = k => (prev ? prev[k] + (b[k] - prev[k]) * a : b[k])
      const m = read('stretch'),
        s = radius / Math.sqrt(m)
      mesh.scale.set(s, half * m, s * 0.94)
      mesh.position.set(read('x'), read('y'), read('z'))
      top.set(0, 0, 0)
      if (b.perch > 0) {
        // Use final, interpolated, deformed display vertices at render time.
        for (const i of scalp) top.add(p.fromArray(cat.pos, i))
        top
          .divideScalar(scalp.length)
          .add(cat.mesh.position)
          .applyQuaternion(cat.group.quaternion)
          .add(cat.group.position)
        top.y += half * m - 0.014
        mesh.position.lerp(top, b.perch)
      }
      mesh.rotation.set(b.pitch, b.yaw, -b.tilt, 'YXZ')
      features.value.set(b.blink, b.gaze, b.gazeY, b.smile)
      u.friendAt.value.set(mesh.position.x * K, mesh.position.y * K, mesh.position.z * K, b.visible)
    }
  }
}
