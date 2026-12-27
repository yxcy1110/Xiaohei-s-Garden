// The body of a koi and its paint. Geometry is measured in body lengths with
// z running from the nose to the tail tip; the vertex shader bends that axis
// into an arc, lets the swimming wave travel down it and sculls the fins.
import * as T from '#three/three.module.js'
import {
  fieldGLSL,
  wavesGLSL,
  shadowVert,
  shadowFrag,
  shaded
} from '#game/world/lighting/landscape-shader.mjs'
const S = Math.sin,
  C = Math.cos,
  PI = Math.PI,
  mix = (a, b, t) => a + (b - a) * t
export const part = { body: 0, tail: 1, dorsal: 2, pectoral: 3, pelvic: 4, eye: 5, barbel: 6 }
// d, half width, back above and belly below the axis.
const ribs = [
  [0, 0.004, 0.003, -0.006],
  [0.012, 0.024, 0.014, -0.021],
  [0.035, 0.039, 0.029, -0.035],
  [0.07, 0.054, 0.047, -0.049],
  [0.12, 0.068, 0.068, -0.062],
  [0.19, 0.079, 0.089, -0.075],
  [0.28, 0.084, 0.104, -0.086],
  [0.38, 0.081, 0.106, -0.089],
  [0.49, 0.071, 0.095, -0.081],
  [0.59, 0.055, 0.077, -0.065],
  [0.68, 0.037, 0.057, -0.049],
  [0.75, 0.024, 0.044, -0.039],
  [0.8, 0.015, 0.04, -0.036],
  [0.835, 0.005, 0.04, -0.036]
]
function rib(d) {
  let i = 1
  while (i < ribs.length - 1 && d > ribs[i][0]) i++
  const p = ribs[Math.max(0, i - 2)],
    a = ribs[i - 1],
    b = ribs[i],
    q = ribs[Math.min(ribs.length - 1, i + 1)],
    h = b[0] - a[0],
    t = Math.min(1, Math.max(0, (d - a[0]) / h))
  return [1, 2, 3].map(k => {
    const m0 = ((b[k] - p[k]) / (b[0] - p[0])) * h,
      m1 = ((q[k] - a[k]) / (q[0] - a[0])) * h,
      u = t * t,
      w = u * t
    return (2 * w - 3 * u + 1) * a[k] + (w - 2 * u + t) * m0 + (3 * u - 2 * w) * b[k] + (w - u) * m1
  })
}
const skin = (d, f) => {
  const [w, up, lo] = rib(d),
    x = S(f),
    y = C(f)
  return [w * Math.sign(x) * Math.abs(x) ** 0.92, y > 0 ? up * y ** 0.94 : -lo * -(Math.abs(y) ** 0.9), d]
}
export function koiGeometry() {
  const P = [],
    N = [],
    M = [],
    I = [],
    put = (p, n, kind, a, b, c = 0) => {
      const l = Math.hypot(...n) || 1
      P.push(...p)
      N.push(n[0] / l, n[1] / l, n[2] / l)
      M.push(kind, a, b, c)
      return P.length / 3 - 1
    }
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const grid = (nu, nv, at, kind, data, { flip = false, normal = null } = {}) => {
    const base = P.length / 3,
      e = 1e-3
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          v = j / nv,
          p = at(u, v),
          n = normal
            ? normal(u, v)
            : cross(
                sub(at(Math.min(1, u + e), v), at(Math.max(0, u - e), v)),
                sub(at(u, Math.min(1, v + e)), at(u, Math.max(0, v - e)))
              ).map(q => (flip ? -q : q))
        put(p, n, kind, ...data(u, v))
        if (i && j) {
          const k = base + j * (nu + 1) + i,
            w = nu + 1
          flip
            ? I.push(k - w - 1, k, k - w, k - w - 1, k - 1, k)
            : I.push(k - w - 1, k - w, k, k - w - 1, k, k - 1)
        }
      }
  }
  // u runs round the body from the belly over the left flank and the back.
  const along = v => 0.835 * (v < 0.25 ? 1.36 * v * v + 0.3 * v : 0.16 + (v - 0.25) * 1.12)
  grid(
    26,
    46,
    (u, v) => skin(along(v), (u * 2 - 1) * PI),
    part.body,
    (u, v) => [along(v), u * 2 - 1, 0],
    { flip: true }
  )
  // Fins: a runs from the root to the edge, b across the rays.
  const fan = (kind, nu, nv, at, extra = 0) => grid(nu, nv, at, kind, (u, v) => [u, v, extra])
  fan(part.tail, 9, 14, (u, v) => {
    const q = v * 2 - 1,
      root = [0, 0.038 * q, 0.792],
      lobe = Math.abs(q),
      len = mix(0.085, 0.195, lobe ** 1.35) * (1 - (0.1 * Math.max(0, lobe - 0.88)) / 0.12),
      a = q * 0.45
    return [
      0.004 * S(u * 3 + q * 2),
      root[1] + S(a) * len * u * (1 + 0.22 * u) + (q > 0 ? 0.008 : 0) * u,
      0.792 + C(a) * len * u * (1 + 0.05 * S(q * 9))
    ]
  })
  fan(part.dorsal, 6, 16, (u, v) => {
    const d = mix(0.335, 0.655, v),
      h = (0.066 * (1 - v) ** 0.75 + 0.02) * (v < 0.06 ? mix(0.35, 1, v / 0.06) : 1) * (1 + 0.05 * S(v * 34))
    return [0.003 * S(v * 7) * u, rib(d)[1] - 0.006 + h * u, d + u * mix(0.052, 0.03, v)]
  })
  fan(
    part.dorsal,
    4,
    8,
    (u, v) => {
      const d = mix(0.665, 0.725, v),
        h = 0.058 * (1 - 0.55 * v) * (1 + 0.04 * S(v * 20))
      return [0, rib(d)[2] + 0.006 - h * u, d + u * 0.045]
    },
    1
  )
  for (const s of [-1, 1]) {
    fan(
      part.pectoral,
      6,
      10,
      (u, v) => {
        const a = mix(0.42, 1.42, v),
          l = 0.158 * (1 - 0.42 * v ** 1.6) * (1 + 0.03 * S(v * 24)),
          q = 0.018 * (v - 0.35)
        return [
          s * (0.066 + C(a) * l * u - q * 0.3),
          -0.043 - 0.03 * u * u - 0.006 * v,
          0.196 + q + S(a) * l * u
        ]
      },
      s
    )
    fan(
      part.pelvic,
      4,
      7,
      (u, v) => {
        const a = mix(0.75, 1.42, v),
          l = 0.092 * (1 - 0.38 * v)
        return [s * (0.03 + C(a) * l * u), -0.081 - 0.02 * u, 0.425 + 0.014 * v + S(a) * l * u]
      },
      s
    )
    const e = [s * 0.0425, 0.0115, 0.06],
      r = 0.0122
    grid(
      9,
      6,
      (u, v) => {
        const a = u * 2 * PI,
          b = v * PI
        return [e[0] + S(b) * C(a) * r * 0.82, e[1] + C(b) * r, e[2] + S(b) * S(a) * r]
      },
      part.eye,
      (u, v) => [S(v * PI) * C(u * 2 * PI) * s, 0, s],
      { normal: (u, v) => [S(v * PI) * C(u * 2 * PI), C(v * PI), S(v * PI) * S(u * 2 * PI)] }
    )
    const b = P.length / 3
    for (let j = 0; j <= 4; j++)
      for (let i = 0; i < 4; i++) {
        const t = j / 4,
          a = (i / 3) * 2 * PI,
          q = 0.0032 * (1 - 0.75 * t)
        put(
          [
            s * (0.022 + 0.016 * t) + C(a) * q,
            -0.022 - 0.02 * t - 0.008 * t * t + S(a) * q,
            0.022 + 0.01 * t
          ],
          [C(a), S(a), 0],
          part.barbel,
          t,
          0,
          s
        )
        if (i && j) {
          const k = b + j * 4 + i
          I.push(k - 5, k, k - 4, k - 5, k - 1, k)
        }
      }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(N, 3))
  g.setAttribute('mark', new T.Float32BufferAttribute(M, 4))
  g.setIndex(I)
  g.boundingSphere = new T.Sphere(new T.Vector3(), 0.86)
  return g
}
// A soft pool of shade that floats below the fish, bent by the same spine.
export function shadeGeometry() {
  const P = [],
    N = [],
    M = [],
    I = [],
    n = 22,
    m = 6
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= m; i++) {
      const d = (j / n) * 1.06 - 0.03,
        x = (i / m) * 2 - 1
      P.push(x * 0.17, -0.13, d)
      N.push(0, 1, 0)
      M.push(9, d, x, 0)
      if (i && j) {
        const k = j * (m + 1) + i,
          w = m + 1
        I.push(k - w - 1, k, k - w, k - w - 1, k - 1, k)
      }
    }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(N, 3))
  g.setAttribute('mark', new T.Float32BufferAttribute(M, 4))
  g.setIndex(I)
  g.boundingSphere = new T.Sphere(new T.Vector3(), 0.95)
  return g
}
const spine = `
 attribute vec4 mark;uniform vec4 gait,scull;
 varying vec3 worldAt,nrm,rest;varying vec4 vMark;
 // gait: bend per length, beat, stroke, open fins. scull: phase, burst.
 vec3 swim(vec3 p,inout vec3 n){
  float D=p.z,d=D-.38,c=gait.x,a=c*d,sa=abs(a)<.001?d:sin(a)/c,ca=abs(a)<.001?.5*a*d:(1.-cos(a))/c;
  vec3 side=vec3(cos(a),0.,sin(a)),back=vec3(sin(a),0.,-cos(a));
  float A=gait.z*(.0155-.052*D+.132*D*D),dA=gait.z*(-.052+.264*D),f=gait.y-5.2*D,w=A*sin(f),dw=dA*sin(f)-5.2*A*cos(f);
  vec3 q=vec3(ca,p.y,-sa)+side*w,s=normalize(side-back*dw),b=normalize(back+side*dw);
  n=normalize(s*n.x+vec3(0.,n.y,0.)+b*n.z);return q+s*p.x;
 }
 mat2 turn(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
 vec3 finned(vec3 p,inout vec3 n){
  float kind=floor(mark.x+.5),s=mark.w,u=mark.y;
  if(kind>2.5&&kind<4.5){
   // Paired fins open to brake and hover, and fold back when it hurries.
   bool front=kind<3.5;vec3 root=front?vec3(s*.066,-.043,.196):vec3(s*.030,-.081,.425);vec3 o=p-root;float open=gait.w;
   float sweep=(front?.62:.40)*(1.-open),beat=sin(scull.x+(front?0.:1.3)+(s>0.?0.:1.9)-u*1.1);
   o.xz=turn(s*sweep)*o.xz;n.xz=turn(s*sweep)*n.xz;
   float flap=s*((front?.34:.16)*beat*(.25+.75*open)*(.35+.65*u)-(front?.16:.10));o.xy=turn(flap)*o.xy;n.xy=turn(flap)*n.xy;p=root+o;
  }else if(kind>1.5&&kind<2.5)p.y-=(p.y>0.?1.:-1.)*u*.020*(1.-gait.w);
  else if(kind>.5&&kind<1.5)p.x+=.020*u*u*sin(gait.y-6.9)*gait.z;
  return p;
 }
`
const vert =
  shadowVert +
  fieldGLSL +
  spine +
  `
 void main(){
  vec3 n=normal,p=swim(finned(position,n),n);rest=position;vMark=mark;
  vec4 worldPosition=modelMatrix*vec4(p,1.);
  // The moving surface lets the whole fish shiver very slightly.
  worldPosition.xz+=.020*vec2(sin(worldPosition.z*2.1+airDrift.z*1.9),cos(worldPosition.x*2.4+airDrift.z*1.6))*(.4+.6*groundWind.z);
  worldAt=worldPosition.xyz;nrm=normalize(mat3(modelMatrix)*n);
  vec3 transformedNormal=mat3(viewMatrix)*nrm;
  gl_Position=projectionMatrix*viewMatrix*worldPosition;
  #include <shadowmap_vertex>
 }`
const frag =
  shadowFrag +
  fieldGLSL +
  wavesGLSL +
  `
 uniform float breed,overlay;varying vec3 worldAt,nrm,rest;varying vec4 vMark;
 float blot(vec2 p,vec2 c,vec2 r){return 1.-length((p-c)/r);}
 // Red over white, laid out by hand for each fish as in the picture.
 float scarlet(float d,float f,float flank){
  float wob=.17*(noise2d(vec2(d*17.+breed*9.,f*3.4+3.))-.5)+.08*(noise2d(vec2(d*43.,f*9.)+breed*5.)-.5),k;vec2 p=vec2(d,f);
  if(breed<.5){
   k=max(blot(p,vec2(.135,.02),vec2(.122,.60)),blot(p,vec2(.445,-.03),vec2(.165,.70)));
   k=max(k,blot(p,vec2(.345,.16),vec2(.075,.58)));k=max(k,blot(p,vec2(.735,.03),vec2(.075,.80)));
  }else{
   k=max(blot(p,vec2(.085,.0),vec2(.052,.36)),blot(p,vec2(.285,.06),vec2(.112,.66)));
   k=max(k,blot(p,vec2(.455,-.08),vec2(.155,.62)));k=max(k,blot(p,vec2(.715,.0),vec2(.085,.74)));
   k-=.9*max(0.,blot(p,vec2(.245,-.30),vec2(.040,.16)));
  }
  return k+wob;
 }
 void main(){
  float kind=floor(vMark.x+.5),a=vMark.y,b=vMark.z,open=1.,sheen=.0,px=max(length(dFdx(rest)),length(dFdy(rest)));
  vec3 N=normalize(nrm),view=normalize(cameraPosition-worldAt),c;if(dot(N,view)<0.)N=-N;
  float below=max(0.,-.28-worldAt.y),near=smoothstep(.010,.002,px);
  vec3 white=mix(vec3(.83,.77,.66),vec3(.95,.925,.86),noise2d(rest.zy*vec2(9.,14.)+breed*7.)),red=mix(vec3(.80,.088,.012),vec3(.97,.205,.022),noise2d(rest.zx*vec2(12.,19.)+breed*3.));
  if(kind<.5){
   float k=scarlet(a,b,0.),e=max(.035,fwidth(k)*.8),ink=smoothstep(-e,e,k);
   red=mix(red,vec3(.88,.235,.035),smoothstep(.34,.72,abs(b)));c=mix(white,red,ink);
   // A deeper brush edge where the colour ends, warm blush in the white.
   c=mix(c,vec3(.56,.050,.012),.45*smoothstep(.0,.05,k)*smoothstep(.17,.05,k));c=mix(c,vec3(.93,.50,.27),.30*smoothstep(-.20,.0,k)*(1.-ink));
   c=mix(c,vec3(.90,.86,.76),smoothstep(.62,.86,abs(b)));
   // Scales in staggered rows, cheeks without any.
   float scaly=smoothstep(.185,.235,a)*smoothstep(.80,.72,a)*smoothstep(.88,.70,abs(b));
   vec2 g=vec2(a*46.,b*15.);g.y+=.5*mod(floor(g.x),2.);vec2 o=fract(g)-vec2(.15,.5);float r=length(o*vec2(.80,1.05)),arc=smoothstep(.40,.50,r)*smoothstep(.66,.54,r),fade=smoothstep(.0085,.0022,px);
   c*=1.-.30*arc*scaly*fade;c*=1.+.12*scaly*fade*(smoothstep(.45,.05,r)-.4);
   // Gill cover, mouth, nostril and the line along the flank.
   float gill=a-.176-.020*cos(b*3.4),gl=exp(-pow(gill/max(.0035,px*.8),2.))*smoothstep(.12,.24,abs(b))*smoothstep(.93,.80,abs(b));c*=1.-gl*vec3(.42,.52,.54);
   c*=1.+.10*smoothstep(-.050,-.012,gill)*smoothstep(.0,-.010,gill);
   c*=1.-vec3(.38,.48,.48)*exp(-pow((rest.y+.0105+a*.42)/.0022,2.))*smoothstep(.040,.022,a)*near;
   c*=1.-.5*near*smoothstep(.0042,.0026,length(vec2(a-.030,abs(rest.x)-.018))*(rest.y>0.?1.:9.));
   c*=1.-.16*near*exp(-pow((abs(b)-.53)/.010,2.))*scaly;sheen=.55;
  }else if(kind<4.5){
   // Rays fan out from the root; the membrane between them is thinner.
   float rays=b*(kind<1.5?17.:kind<2.5?20.:11.),w=fwidth(rays),line=(1.-smoothstep(.10,.22+w,abs(fract(rays)-.5)))*smoothstep(.75,.25,w);
   float blush=kind<1.5?(1.-smoothstep(.10,.62,a+.28*(noise2d(vec2(a*5.,b*6.+breed*4.))-.5)))*.85:kind<2.5?(1.-smoothstep(.15,.75,a))*smoothstep(.72,.36,b)*.75:(1.-smoothstep(.05,.42,a))*.70;
   c=mix(white*1.02,red*1.05,blush*(vMark.w==1.&&kind>1.5&&kind<2.5?.2:1.));c*=1.-.20*line*(.4+a);c*=.93+.13*a;
   open=mix(.93,.55,smoothstep(.12,.96,a))+.22*line+.16*smoothstep(.90,1.,a);sheen=.25;
  }else if(kind<5.5){
   c=mix(vec3(.80,.52,.10),vec3(.010,.011,.013),smoothstep(.60,.68,a));sheen=1.6;
  }else c=mix(vec3(.88,.62,.40),white,a);
  // Fall light, then the green of the water between the fish and the eye.
  float shadow=getShadowMask(),nl=max(0.,dot(N,sunVector)),vis=(.42+.72*nl)*mix(.42,1.,shadow);
  float net=noise2d(worldAt.xz*1.55+vec2(airDrift.z*.42,-airDrift.z*.3)+1.1*noise2d(worldAt.xz*2.3-airDrift.z*.25)),web=smoothstep(.10,.0,abs(net-.5))*smoothstep(.1,.7,N.y);
  c=dayLight(c*(1.08+.30*smoothstep(-.4,.9,N.y)),worldAt.xz,vis);c+=c*web*.30*shadow*lightLevel;
  vec3 h=normalize(view+sunVector);c+=sheen*shadow*lightLevel*(.42*pow(max(0.,dot(N,h)),46.)+.09*pow(max(0.,dot(N,h)),9.))*vec3(1.,.96,.86);
  // Water bends the view down, so the way through it is never very long.
  float way=below/sqrt(1.-(1.-view.y*view.y)*.565);
  vec3 pool=mix(vec3(.010,.080,.078),vec3(.022,.175,.142),.4+.6*lightLevel);
  c=c*exp(-way*vec3(.36,.13,.17));c=mix(pool,c,exp(-way*.30));
  float glance=pow(1.-clamp(view.y,0.,1.),3.5);open*=mix(1.,mix(.97-.40*glance,.80,.0)*exp(-max(0.,way-.8)*.20),overlay);
  // Moving glints of the surface pass over the back.
  vec2 q=worldAt.xz*vec2(.62,2.3)+vec2(airDrift.z*.16,-airDrift.z*.22);float g=smoothstep(.80,.90,noise2d(q+.5*noise2d(q*1.7)));c=mix(c,vec3(.30,.50,.43)*(.35+.75*lightLevel),g*.38*overlay);
  gl_FragColor=vec4(airlight(c,worldAt),clamp(open,0.,1.));
  #include <colorspace_fragment>
 }`
const shadeFrag =
  fieldGLSL +
  `
 varying vec3 worldAt,nrm,rest;varying vec4 vMark;
 void main(){
  float d=vMark.y,w=mix(.62,.12,smoothstep(.35,.92,d))*smoothstep(-.03,.10,d)+.10,k=smoothstep(1.,.15,abs(vMark.z)/w*.62)*smoothstep(-.03,.06,d)*smoothstep(1.03,.86,d);
  gl_FragColor=vec4(airlight(vec3(.004,.050,.048)*(.4+.6*lightLevel),worldAt),k*.50*(.35+.65*lightLevel));
  #include <colorspace_fragment>
 }`
const shadeVert =
  fieldGLSL +
  spine +
  `
 void main(){
  vec3 n=normal,p=swim(position,n);rest=position;vMark=mark;vec4 w=modelMatrix*vec4(p,1.);w.xz+=vec2(.40,-.28);worldAt=w.xyz;nrm=n;
  gl_Position=projectionMatrix*viewMatrix*w;
 }`
export function shoal(parent, u, count = 2) {
  const body = koiGeometry(),
    pool = shadeGeometry(),
    fish = [],
    overlay = { value: 1 }
  for (let i = 0; i < count; i++) {
    const own = {
      gait: { value: new T.Vector4() },
      scull: { value: new T.Vector4() },
      breed: { value: i },
      overlay
    }
    // Drawn just after the water sheet and tinted here, so the murk of the
    // sheet cannot wash the colour out. Pads and hull still cover the fish.
    const m = new T.Mesh(
      body,
      shaded({ ...u, ...own }, vert, frag, { side: T.DoubleSide, transparent: true, forceSinglePass: true })
    )
    const s = new T.Mesh(
      pool,
      new T.ShaderMaterial({
        uniforms: { ...u, ...own },
        vertexShader: shadeVert,
        fragmentShader: shadeFrag,
        side: T.DoubleSide,
        forceSinglePass: true,
        transparent: true,
        depthWrite: false
      })
    )
    m.name = '锦鲤'
    m.receiveShadow = true
    m.renderOrder = 1.8
    m.rotation.order = s.rotation.order = 'YXZ'
    s.name = '鱼影'
    s.renderOrder = 1.6
    parent.add(s, m)
    fish.push({ mesh: m, shade: s, own })
  }
  return {
    fish,
    meshes: fish.flatMap(f => [f.mesh, f.shade]),
    // Under the sheet instead: opaque queue, no tint of the glints.
    under(on) {
      overlay.value = on ? 0 : 1
      for (const f of fish) {
        f.mesh.material.transparent = !on
        f.mesh.material.needsUpdate = true
        f.shade.visible = !on
        f.mesh.renderOrder = on ? 0 : 1.8
      }
    },
    update(koi) {
      fish.forEach(({ mesh, shade, own }, i) => {
        const s = koi[i]
        mesh.visible = shade.visible = !!s
        if (!s) return
        for (const m of [mesh, shade]) {
          m.position.set(s.x, s.y, s.z)
          m.rotation.set(-s.pitch, s.yaw, s.roll)
          m.scale.setScalar(s.size)
        }
        const p = Math.min(1, Math.max(0, s.power / 0.5))
        own.gait.value.set(s.bend * s.size, s.beat, 0.34 + 0.78 * p * p * (3 - 2 * p), s.fins)
        own.scull.value.set(s.scull, s.startle, 0, 0)
        shade.visible &&= overlay.value > 0.5
      })
    }
  }
}
