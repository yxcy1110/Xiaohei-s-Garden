// Shallow water lilies. Radial leaves, veins and cupped petals share
// one batch. The motion samples the same waves as the reflective sheet.
import * as T from '#three/three.module.js'
import { earth, water, random, dist } from '#game/world/terrain/land.mjs'
import {
  fieldGLSL,
  wavesGLSL,
  shadowVert,
  shadowFrag,
  shaded
} from '#game/world/lighting/landscape-shader.mjs'
const TAU = 2 * Math.PI,
  S = Math.sin,
  C = Math.cos
function garden() {
  const r = random(19882),
    P = [],
    H = [],
    A = [],
    I = [],
    Q = [],
    color = new T.Color(),
    used = []
  function plant(x, z, radius, flower) {
    const offset = TAU * r(),
      ph = r() * TAU,
      v = r()
    const tone = new T.Color(0x398a54).lerp(new T.Color(0x97c448), v)
    function push(X, Y, Z, j, k, c, f, species = 0) {
      A.push(j, k, species)
      Q.push(c.r * f, c.g * f, c.b * f)
      P.push(x + X, water + 0.049 + Y, z + Z)
      H.push(x, z, ph, radius)
      return P.length / 3 - 1
    }
    function join(a, n) {
      I.push(a - n - 1, a - n, a - 1, a - 1, a - n, a)
    }
    const n = 48,
      m = 7
    for (let i = 0; i <= n; i++) {
      const a = offset + 0.104 + (i / n) * (TAU - 0.208),
        ext = radius * (0.96 + 0.053 * S(a * 5 + ph) + 0.027 * S(a * 11 + ph) + 0.059 * C(a + ph))
      const edge = 0.044 + 0.032 * S(3 * a + ph) + 0.018 * S(a * 7 + offset) + 0.016 * S(a * 15)
      for (let j = 0; j <= m; j++) {
        const t = j / m
        const s = ext * (0.008 + t * 0.992)
        const h =
          radius * (edge * t ** 3 + 0.025 * t + 0.051 * C(a + offset) * t + 0.018 * S(a * 9 + ph) * t * t)
        const k = push(
          S(a) * s,
          h,
          C(a) * s,
          i / n,
          t,
          tone,
          0.54 + 0.43 * t + 0.13 * C(a + ph) + 0.047 * C(i * 0.57)
        )
        if (i && j) join(k, m + 1)
      }
    }
    if (!flower) return
    // Several staggered rows curl over a small yellow receptacle.
    const scale = radius * (0.44 + 0.29 * r()),
      pink = r() > 0.31
    const base = 0.105 * radius
    for (let layer = 0; layer < 3; layer++) {
      const num = [10, 8, 6][layer]
      for (let u = 0; u < num; u++) {
        const a = offset + (u / num) * TAU + layer * 1.459 + r() * 0.18,
          cs = C(a),
          sn = S(a)
        const size = scale * (0.88 + 0.18 * r()),
          length = 0.765 - layer * 0.187 + r() * 0.128
        const tip = 0.336 + layer * 0.213 + r() * 0.171
        for (let j = 0; j <= 6; j++) {
          const t = j / 6,
            w = 0.245 * Math.pow(0.034 + Math.sin(Math.PI * t), 0.747)
          for (let k = 0; k <= 4; k++) {
            const l = k * 0.5 - 1,
              d = size * (0.083 + t * length)
            const dx = w * l * size * (1 - 0.14 * layer),
              h = base + size * (tip * t ** 1.38 + 0.16 * S(t * 2.66) + w * 0.31 * l * l + 0.065 * layer)
            color
              .set(pink ? 0xfcc8ac : 0xffdc91)
              .lerp(new T.Color(pink ? 0xfff3e9 : 0xfffdf4), Math.min(1, t * 2.31))
            if (pink) color.lerp(new T.Color(0xfa6090), t * t * (0.58 + 0.29 * l * l))
            const id = push(
              sn * d + cs * dx,
              h,
              cs * d - sn * dx,
              l,
              t,
              color,
              0.67 + 0.45 * t - 0.18 * layer * 0.28,
              1
            )
            if (j && k) join(id, 5)
          }
        }
      }
    }
    for (let u = 0; u <= 20; u++)
      for (let j = 0; j < 4; j++) {
        const a = (u / 20) * TAU,
          t = j / 3,
          f = (1 - t * t) * scale * 0.277
        const i = push(
          S(a) * f,
          base + scale * (0.05 + 0.38 * t),
          C(a) * f,
          0,
          t,
          color.set(u % 2 ? 0xffcd3b : 0xffab2b),
          0.71 + t * 0.44,
          2
        )
        if (u && j) join(i, 4)
      }
  }
  for (const [cx, cz, rho, n] of [
    [-54.72, 19.54, 5.91, 9],
    [-47.97, 22.67, 5.26, 4],
    [-87.6, 17.2, 3.98, 4],
    [62, -39.4, 3.58, 4],
    [34, 5.7, 3.91, 6]
  ]) {
    let c = 0
    for (let j = 0; j < n * 12 && c < n; j++) {
      const radius = 1.015 + r() * 1.397,
        angle = r() * TAU,
        d = j ? Math.sqrt(r()) * rho : 0
      const x = cx + S(angle) * d,
        z = cz + C(angle) * d
      if (earth(x, z) > water - 0.203 || used.some(([a, b, l]) => dist(x - a, z - b) < (l + radius) * 1.02))
        continue
      used.push([x, z, radius])
      plant(x, z, radius, (!c && cx === -54.72) || (radius > 2.08 && r() > 0.887))
      c++
    }
  }
  const g = new T.BufferGeometry()
  for (const [k, a, n] of [
    ['position', P, 3],
    ['origin', H, 4],
    ['mark', A, 3],
    ['paint', Q, 3]
  ])
    g.setAttribute(k, new T.Float32BufferAttribute(a, n))
  g.setIndex(I)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}
const vert =
  shadowVert +
  fieldGLSL +
  wavesGLSL +
  `
 attribute vec4 origin;
 attribute vec3 mark,paint;
 varying vec3 worldAt,ink,data,nrm;
 void main(){
  vec2 root=origin.xy,d=root-focusAt.xz;
  float parting=1.-smoothstep(.76,2.83,length(d));
  parting*=1.-smoothstep(.03,1.46,focusAt.y+.28);
  float local=origin.z+groundWind.w*1.06;
  float yaw=sin(local)*.16*windStrength(root)+.57*parting;
  mat2 R=mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw));
  vec2 spread=R*(position.xz-root);
  vec3 p=position;
  p.xz=root+spread+parting*normalize(d+.00001)*(.37+.33*origin.w);
  p.xz+=.063*groundWind.xy*windStrength(root)*sin(local+dot(root,vec2(1.12,.58)));
  float w=waveAt(p.xz).x;
  float tilt=.051*cos(local+.52*airDrift.z)*windStrength(root);
  float freeze=smoothstep(.08,.85,weatherPass.z);
  float sub=.49*parting*parting+.04*freeze;
  if(mark.z>.5)p.y=mix(p.y,-.591,freeze);
  p.y+=w*1.54+tilt*dot(groundWind.xy,spread)+.023*sin(airDrift.z+origin.z)-sub;
  worldAt=p;ink=paint;data=mark;
  nrm=normal;nrm.xz=R*nrm.xz;
  vec4 worldPosition=vec4(p,1.);
  vec3 transformedNormal=mat3(viewMatrix)*nrm;
  gl_Position=projectionMatrix*viewMatrix*worldPosition;
  #include <shadowmap_vertex>
 }`
const frag =
  shadowFrag +
  fieldGLSL +
  `
 varying vec3 worldAt,ink,data,nrm;
 void main(){
  vec3 N=normalize(nrm);
  if(N.y<0.)N=-N;
  vec3 c=ink;
  if(data.z<.5){
   float a=data.x*17.0+.026*sin(14.*data.y);
   float w=.026+.36*fwidth(a);
   float mid=1.-smoothstep(w*.38,w,abs(fract(a+.5)-.5));
   c+=vec3(.119,.131,.018)*mid*data.y;
   c+=vec3(.088,.091,.009)*smoothstep(.884,1.,data.y);
   c=mix(c,vec3(.294,.199,.039),weatherPass.w*.67);
   float thinFrost=smoothstep(.22,.63,noise2d(worldAt.xz*3.15)+.19*data.y-.5*data.x);
   c=mix(c,mix(c*vec3(.736,.662,.48),vec3(.74,.775,.69),thinFrost),weatherPass.z);
  }else if(data.z<1.5){
   c*=.966+.052*cos(data.x*14.);
   c*=mix(vec3(1.),vec3(1.,.617,.334),weatherPass.w*.92);
  }
  float vis=.49+.53*max(.0,dot(N,sunVector));
  vec3 v=normalize(cameraPosition-worldAt);
  float glare=pow(max(0.,dot(normalize(v+sunVector),N)),35.);
  c=dayLight(c,worldAt.xz,vis*getShadowMask());
  c+=.125*glare*lightLevel;
  gl_FragColor=vec4(airlight(c,worldAt),1.);
  #include <colorspace_fragment>
 }`
export function lilies(scene, u) {
  const m = new T.Mesh(garden(), shaded(u, vert, frag, { side: T.DoubleSide }))
  m.name = '睡莲'
  m.receiveShadow = true
  scene.add(m)
  return m
}
