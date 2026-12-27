// 两折跌水与石潭。水帘在两道石唇上平铺，经抛物线落到下一级。
// 岩台、水帘、溅沫和池面分别成批，背面也有完整的挡水岩层。
import * as T from '#three/three.module.js'
import { mobile } from '#game/mobile.mjs'
import { Rocks } from './lake-stone.mjs'
import { parcel } from './parcels.mjs'
import { earth, water, radial } from '#game/world/terrain/land.mjs'
import { fieldGLSL } from '#game/world/lighting/landscape-shader.mjs'
const tau = Math.PI * 2,
  C = Math.cos,
  S = Math.sin
export const falls = [
  { source: [106.8, 18.52, -59.8], end: [98.96, 9.485, -59.72], width: 7.56 },
  { source: [93.1, 9.49, -62.02], end: [88.28, water, -54.11], width: 6.74 }
]
const basins = [
  [109.21, 18.485, -60.2, 5.13, 5.8],
  [99, 9.45, -61.2, 8.81, 7.41]
]
function bed(stones) {
  const r = stones.r
  for (const [x, y, z, rx, rz] of basins) {
    const low = y > 14 ? 1.12 : -3.9
    const h = (y - low) * 0.5
    stones.rock(x, y - h - 1.19, z, rx * 1.14, h, rz * 1.26, 0.03, 0.27, 0.184, 17, 0.814, 0.44)
    stones.rock(x, y - 1.77, z, rx * 1.09, 1.53, rz * 1.16, 0.01, 0.141, 0.27, 17, 0.83, 0.5)
    stones.solid.push([x, z, rx * 1.064])
    for (let i = 0; i < 19; i++) {
      const a = (i * tau) / 19,
        x1 = x + rx * C(a),
        z1 = z + rz * S(a)
      if (radial(x1, z1) > 0.964) continue
      let channel = false
      for (const { source: p, end: q, width: w } of falls) {
        const u = q[0] - p[0],
          v = q[2] - p[2],
          l = Math.max(0, Math.min(1, ((x1 - p[0]) * u + (z1 - p[2]) * v) / (u * u + v * v)))
        if (Math.hypot(x1 - p[0] - u * l, z1 - p[2] - v * l) < w * 0.59) channel = true
      }
      const dy = channel ? -2.32 : -1.18 + r() * 0.32,
        H = channel ? 1.26 : 1.22 + r() * 1.56
      stones.rock(
        x1,
        y + dy,
        z1,
        1.86 + r() * 1.25,
        H,
        1.84 + r() * 1.6,
        r() * 2,
        0.13 + r() * 0.39,
        0.14 + r() * 0.21,
        10,
        0.85
      )
    }
  }
  for (let i = 0; i < 2; i++) {
    const { source: p, end: q, width } = falls[i]
    const a = Math.atan2(q[2] - p[2], q[0] - p[0]),
      h = p[1] - q[1]
    for (const j of [-1, 1])
      for (let n = 0; n < 4; n++) {
        const t = n * 0.264,
          w = j * (width * 0.55 + 3.87 + r() * 0.84)
        const x = p[0] + t * (q[0] - p[0]) - w * S(a),
          z = p[2] + t * (q[2] - p[2]) + w * C(a)
        const y = q[1] + h * (1 - 0.87 * t * t) - 1.58
        if (radial(x, z) > 0.959) continue
        stones.rock(
          x,
          y - 2.88,
          z,
          3.42 + r() * 2.2,
          3.21 + r() * 1.93,
          3.3,
          -a,
          0.27 + 0.19 * r(),
          0.29,
          12,
          0.93,
          0.63
        )
        stones.rock(
          x,
          y + 0.51,
          z,
          2.08 + r() * 1.54,
          1.42 + r() * 0.69,
          2.6,
          -a,
          0.29 + r() * 0.27,
          0.31,
          10,
          0.84,
          0.62
        )
        stones.solid.push([x, z, 3.83])
      }
    for (let j = 0; j < 3; j++) {
      const t = 0.07 + 0.128 * j
      const x = p[0] + (q[0] - p[0]) * t,
        z = p[2] + (q[2] - p[2]) * t
      stones.rock(
        x,
        q[1] + h * 0.27 - 0.18,
        z,
        width * 0.355,
        h * (0.612 - 0.132 * j),
        width * 0.67,
        -a,
        0.17,
        0.156,
        12,
        0.74,
        0.62
      )
      stones.solid.push([x, z, width * 0.54])
    }
  }
}
export function sources(parent, u) {
  const stones = new Rocks(127891)
  bed(stones)
  for (const q of [
    [101, 15.63, -72.13, 7.06, 7.41, 6.17, -0.851, 0.12, 8, 1.22],
    [111.27, 15.4, -52.01, 6.34, 8.29, 5.94, -0.694, 0.112, 27, 1.19],
    [81.6, 10.26, -67.61, 7.88, 7.38, 6.5, -0.86, 0.123, 77, 1.14],
    [89.72, 7.38, 34.47, 6.71, 8.81, 6.37, -0.653, 0.239, 15, 1.12],
    [77.6, 8.57, 33.65, 6.72, 6.53, 6.24, -1.246, 0.292, 62, 1.01],
    [65.83, 9.1, 29.18, 6.02, 6.29, 6.38, -0.96, 0.22, 441, 1.11],
    [-87.4, 4.98, -24.31, 5.26, 6.36, 4.24, -0.355, 0.315, 8, 1.1]
  ]) {
    const [x, y, z, rx, , rz, a] = q,
      h = earth(x, z) - 2.1
    stones.rock(
      x,
      (y + h - 1.4) * 0.5,
      z,
      rx * 0.938,
      (y - h) * 0.51,
      rz * 0.924,
      a,
      0.22,
      0.29,
      10,
      0.84,
      0.56
    )
    stones.taihu(...q)
  }
  const r = stones.r
  for (const [cx, cz, dx, dz, max] of [
    [100, -53, 15, 18, 4.6],
    [109, -60, 8, 11, 4.5],
    [100, -71, 9, 9, 4.22],
    [89, -71, 11, 6, 5.11],
    [88, -65, 9, 9, 4.1],
    [84, -50, 11, 9, 4.16],
    [90.64, -42.2, 11, 5, 3.3],
    [83, 34, 17, 8, 4.3],
    [67, 31, 11, 8, 3.52],
    [-90, -26, 8, 6, 3.31]
  ]) {
    for (let i = 0; i < 24; i++) {
      const a = r() * tau,
        t = Math.sqrt(r()),
        x = cx + dx * C(a) * t,
        z = cz + dz * S(a) * t
      if (radial(x, z) > 0.966) continue
      const y = earth(x, z)
      if (
        (y < water - 2.1 && x < 88) ||
        Math.hypot(x - 88.28, z + 54.11) < 6.6 ||
        Math.hypot(x - 99, z + 60) < 5.43
      )
        continue
      const f = (0.227 + 0.87 * r()) * max,
        h = f * (0.527 + r() * 0.69)
      stones.rock(
        x,
        y + 0.078 * h,
        z,
        f,
        h,
        f * (0.72 + 0.5 * r()),
        r() * tau,
        0.27 + 0.21 * r(),
        0.18 + 0.33 * r(),
        8,
        0.89 + 0.17 * r()
      )
      if (f > 1.71) stones.solid.push([x, z, f * 0.793])
    }
  }
  const rock = stones.send(parent, u, '水口 · 太湖石与覆苔岩座')
  if (mobile) parcel(rock)
  const sheet = sheets(parent, u)
  return { meshes: [rock, sheet], solid: stones.solid, rock, sheet }
}
const vary = `
 varying vec4 m;
 varying vec3 p;
`
const vert =
  fieldGLSL +
  vary +
  `
 attribute vec4 markFlow;
 void main(){
  m=markFlow;
  p=position;
  float time=airDrift.z;
  float dir=m.w*6.28318+time*4.6;
  if(m.z<.5){
   float strength=smoothstep(.02,.89,m.y);
   p.y+=strength*(.119*sin(m.x*8.17+time*4.25)+.077*sin(34.*m.x-.7*dir));
   p.xz+=strength*(vec2(.068,.075)*sin(10.2*m.x+dir)+.107*vec2(.45,-.76)*cos(10.7*m.y-6.*time+20.6*m.x));
  }else if(m.z>1.5){
   float pulse=cos(length(m.xy)*9.1-5.42*time);
   p.y+=.047*pulse+.019*sin(p.z*2.4-time*1.8);
  }else p.y+=.019*sin(p.z*2.+2.26*time)+.012*cos(p.x*3.2+time*1.8);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
 }`
const frag =
  fieldGLSL +
  vary +
  `
 void main(){
  float time=airDrift.z;
  vec2 uv=m.xy;
  float a=1.,swirl=noise2d(1.27*p.xz+vec2(time*.619,0.));
  vec3 c=vec3(.042,.249,.212);
  vec3 lily=vec3(.841,.932,.788);
  if(m.z<.5){
   float t=uv.y,run=t*4.1-time*3.5;
   float line=noise2d(vec2(uv.x*13.,run));
   float streak=noise2d(vec2(uv.x*24.+.379*line,run*1.72));
   float current=noise2d(vec2(uv.x*6.83,run*.39)+13.85*m.w);
   float edge=1.-abs(uv.x)*2.;
   float frost=.41*line+.38*streak+.42*current;
   float rim=smoothstep(.73,.97,frost+.55*(1.-smoothstep(.0,.19,edge)));
   float drop=smoothstep(-.25,.51,t);
   float lace=smoothstep(.74,1.07,frost+.495*t*t);
   c=mix(vec3(.043,.282,.234),vec3(.32,.656,.713),drop*(.20+.80*current));
   c=mix(c,vec3(.684,.838,.846),.40*drop*streak+.5*lace);
   c=mix(c,vec3(.879,.954,.901),min(1.,.71*rim+.24*lace));
   a= (.74+.26*lace)*smoothstep(-.22,.052,t)*smoothstep(-.015,.038,edge);
  }else if(m.z<1.5){
   float l=length(uv);
   float stroke=noise2d(vec2(.74*p.x+.34*p.z,.41*p.x-.57*p.z)*vec2(1.42,4.68)+vec2(time*1.02,-time*.73));
   float foam=smoothstep(.78,.90,.52*swirl+.61*stroke);
   c*=.50+.54*stroke+.35*swirl;
   c=mix(c,vec3(.637,.772,.611),foam*.65);
   c=mix(c,vec3(.832,.968,.794),smoothstep(.72,.99,l)*.17*smoothstep(.41,.8,swirl));
  }else{
   float r=max(.0,length(uv)+.145*(swirl-.5));
   float ribbon=sin(20.*r-time*5.3+swirl*2.);
   float centre=smoothstep(.53,.131,r);
   float ring=smoothstep(.63,.934,ribbon)*smoothstep(.39,.67,swirl+.2)*(1.-smoothstep(.5,.96,r));
   float patches=noise2d(p.xz*2.83+vec2(1.,-.71)*time);
   float scud=swirl*.64+patches*.64+.62*centre;
   float bubble=smoothstep(.76,1.12,scud);
   a=clamp(ring*.76+centre*(.759+.46*bubble)+smoothstep(.62,.91,scud)*.48*(1.-r),0.,.975);
   c=mix(vec3(.159,.545,.492),vec3(.82,.986,.917),.41+.59*bubble);
   if(a<.015)discard;
  }
  c=dayLight(c,p.xz,.68+.23*swirl);
  gl_FragColor=vec4(airlight(c,p),a);
 }`
function sheets(parent, u) {
  const p = [],
    q = [],
    idx = []
  function surface(m, n, fn) {
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= m; i++) {
        const a = p.length / 3
        fn(i / m, j / n)
        if (i && j) idx.push(a - m - 2, a - m - 1, a, a - m - 2, a, a - 1)
      }
  }
  for (const [x, y, z, w, d] of basins)
    surface(40, 6, (i, t) => {
      const a = i * tau,
        f = t * (1 + 0.057 * C(a * 5.0) + 0.036 * S(a * 7))
      p.push(x + C(a) * f * w, y, z + S(a) * f * d)
      q.push(C(a) * t, S(a) * t, 1, 1)
    })
  for (const [j, f] of falls.entries()) {
    const { source: a, end: b, width } = f,
      angle = Math.atan2(b[2] - a[2], b[0] - a[0])
    surface(32, 25, (i, v) => {
      const t = -0.24 + v * 1.266,
        dx = (i - 0.5) * width * (0.94 + 0.167 * t * t + 0.047 * C(8 * t + i * 4))
      const h = Math.max(0, t - 0.02)
      const bend = 0.212 * S(i * 13 + 1.91) * t + 0.325 * C(5 * i - 0.392)
      p.push(
        a[0] + (b[0] - a[0]) * t - S(angle) * dx + bend,
        a[1] + (b[1] - a[1]) * h * h - 0.039 * C(i * 42),
        a[2] + (b[2] - a[2]) * t + C(angle) * dx
      )
      q.push(i - 0.5, t, 0, j)
    })
    surface(36, 17, (i, t) => {
      const v = t * C(tau * i),
        w = t * S(tau * i)
      p.push(b[0] + v * 4.51, b[1] + 0.163 + 0.32 * (1 - t) ** 3, b[2] + w * 4.35)
      q.push(v, w, 2, j)
    })
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geo.setAttribute('markFlow', new T.Float32BufferAttribute(q, 4))
  geo.setIndex(idx)
  const mesh = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      uniforms: u,
      vertexShader: vert,
      fragmentShader: frag,
      side: T.DoubleSide,
      depthWrite: false,
      transparent: true
    })
  )
  mesh.name = '后溪 · 两道跌水与潭面水沫'
  mesh.renderOrder = 3
  mesh.material.forceSinglePass = true
  parent.add(mesh)
  return mesh
}
