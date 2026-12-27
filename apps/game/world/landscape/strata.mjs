// Garden cross-section. The land, turf lip, planting soil and limestone
// share an arc-length coordinate. This also works at the back and below.
import * as T from '#three/three.module.js'
import { mobile } from '#game/mobile.mjs'
import { bedding } from './bedding.mjs'
import { parcel } from './parcels.mjs'
import { slim } from './slim.mjs'
import { point, radius, foot, nearest, farthest } from '#game/world/terrain/pot-line.mjs'
import { Batch, tau, v } from './sculpt.mjs'
import { earth, random, smooth, mix } from '#game/world/terrain/land.mjs'
import { fieldGLSL } from '#game/world/lighting/landscape-shader.mjs'
const C = Math.cos,
  S = Math.sin
const vertex = `
 attribute vec3 surface;
 varying vec3 pos,st,N;
 void main(){
  pos=position;st=surface;N=normal;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`
const fragment =
  fieldGLSL +
  `
 varying vec3 pos,st,N;
 float stone(vec2 uv,out float seed){
  vec2 i=floor(uv),f=fract(uv);
  float d=2.,second=2.;seed=0.;
  for(int j=-1;j<=1;j++)for(int k=-1;k<=1;k++){
   vec2 offset=vec2(k,j);
   float h=hash2d(i+offset);
   vec2 q=.5+.74*(vec2(h,hash2d(i+offset+33.13))-.5)+offset-f;
   float v=dot(q,q);
   if(v<d){second=d;d=v;seed=h;}else second=min(second,v);
  }
  return sqrt(second)-sqrt(d);
 }
 void main(){
  vec3 n=normalize(N);
  vec2 uv=vec2(st.x,pos.y);
  float large=noise2d(pos.xz*.517+uv.y*.43);
  float fine=noise2d(uv*4.1+pos.xz*1.2);
  float fleck=noise2d(uv*11.+pos.xz);
  float tooth=.67*large+.22*fine+.11*fleck-.48;
  bool piece=st.z<0.;
  vec3 facet=normalize(cross(dFdx(pos),dFdy(pos)));
  if(piece)n=normalize(mix(n,facet,.76));
  float y=piece?clamp((pos.y+5.49)/7.24,0.,1.):st.y;
  float g=sin(.162*uv.x+.981)+.58*sin(.491*uv.x)+.41*sin(.085*uv.x-.419);
  float lay=uv.y+.056*uv.x+.4*g+.31*tooth+.013*fleck;
  float seed;
  float grain=stone(vec2(uv.x*.164+.322*lay,lay*.59)+tooth*.205,seed);
  vec3 rock=mix(vec3(.268,.238,.172),vec3(.539,.516,.428),seed*.64+large*.41);
  rock=mix(rock,vec3(.677,.523,.322),smoothstep(.49,.741,noise2d(vec2(.18*uv.x,lay*3.31))*.81+.246*seed)*.73);
  float sharp=smoothstep(.018,.082,grain);
  rock*=.642+.36*sharp+.168*(1.-smoothstep(.073,.148,grain))*sharp;
  rock*=.887+.227*fine+.11*tooth;
  float peb;
  float gap=stone(vec2(uv.x*1.429,uv.y*2.316)+.236*large,peb);
  vec3 top=mix(vec3(.219,.102,.043),vec3(.565,.306,.127),peb*.54+large*.38+.33*tooth);
  top*=.749+.183*smoothstep(.031,.127,gap)+.276*fleck;
  top+=vec3(.10,.081,.042)*smoothstep(.645,.837,fine);
  vec3 c=mix(rock,top,smoothstep(.627,.685,y+tooth*.149));
  c*=.886+.169*noise2d(uv*vec2(.095,2.22)+tooth*.247);
  if(piece){
   float hue=st.y-2.;
   // Fractures and little veins follow the bedding, not the screen.
   float layer=uv.y+.224*uv.x+.153*g+.168*tooth;
   float grainB=noise2d(vec2(.224*uv.x,layer*1.76+.67*large));
   float scratch=noise2d(vec2(.53*uv.x,layer*4.581));
   float face=clamp(.51*hue+.139*large+.37*grainB,0.,1.);
   vec3 slate=mix(vec3(.19,.171,.144),vec3(.61,.501,.353),face);
   vec3 warm=mix(vec3(.243,.139,.073),vec3(.634,.366,.140),face);
   float seam=smoothstep(.42,.71,noise2d(vec2(uv.x*.167,layer*1.034))+.134*fine);
   vec3 split=mix(slate,warm,.49*seam+.243*hue);
   split*=.851+.175*large+.173*smoothstep(.28,.7,scratch);
   split+=vec3(.124,.103,.071)*smoothstep(.69,.77,.6*scratch+.4*fine);
   c=mix(split*.927,split+vec3(.079,.069,.051),smoothstep(.025,.691,n.y+.394*tooth));
   c*=.826+.319*smoothstep(.22,.67,grainB+.148*tooth);
   float stain=stone(vec2(uv.x*.459,layer*1.022)+tooth*.256,seed);
   c*=.756+.212*smoothstep(.0,.086,stain)+.244*seed;
   c+=vec3(.09,.067,.027)*smoothstep(.542,.63,large+.43*tooth)*smoothstep(.53,.71,seed);
  }
  float wet=climateState.x;
  float moss=smoothstep(.43,.84,large+tooth*.41+.26*n.y+.24*y)*smoothstep(.24,.67,y);
  c=mix(c,vec3(.177,.209,.038)*(.35+.81*fine),moss*.77);
  float grass=smoothstep(.768,.989,y+.14*tooth+.021*fleck);
  c=mix(c,vec3(.226,.34,.026)*(.52+large),grass);
  c=mix(c,vec3(.156,.119,.086)*(.43+.61*large),1.-smoothstep(-.94,-.46,n.y));
  float light=dot(n,sunVector)*.43+.873;
  c*=abs(st.z)*(.688+.412*smoothstep(0.,.59,y))*light*(1.-.268*wet);
  c*=mix(vec3(1.),vec3(1.17,.729,.526),airDrift.w*.73);
  c=mix(c,vec3(.78,.809,.83),climateState.y*smoothstep(.38,.79,n.y+tooth*.36));
  c=airlight(c,pos);
  gl_FragColor=vec4(c,1.);
 }`
const profile = [
  // height fraction, radial inset, ambient exposure
  [1, 1.3, 0.94],
  [1.007, 0.59, 0.89],
  [0.988, -0.084, 0.82],
  [0.953, -0.215, 0.63],
  [0.867, 0.074, 0.46],
  [0.805, 0.21, 0.594],
  [0.711, 0.246, 0.889],
  [0.641, -0.028, 1],
  [0.611, 0.069, 0.92],
  [0.574, 0.382, 0.682],
  [0.534, 0.307, 0.96],
  [0.361, 0.23, 0.971],
  [0.309, 0.396, 0.716],
  [0.282, 0.682, 0.706],
  [0.249, 0.653, 0.963],
  [0.142, 0.836, 0.893],
  [0.077, 1.31, 0.813],
  [0.021, 1.93, 0.702],
  [0, 2.4, 0.61]
]
export function strata(parent, u) {
  const m = 1536,
    verts = [],
    p = [],
    idx = [],
    n = profile.length
  const g = new T.BufferGeometry()
  let arc = 0,
    hx,
    hz
  const travel = []
  for (let i = 0; i <= m; i++) {
    const t = (i * tau) / m,
      d = radius(t),
      [x, z] = point(t)
    if (i) arc += Math.hypot(x - hx, z - hz)
    hx = x
    hz = z
    travel.push(arc)
    const y = earth(x, z),
      w = S(t * 31) + 0.34 * C(t * 133) + 0.117 * S(237 * t)
    const run = 0.037 * S(7 * t) + 0.027 * C(17 * t) + 0.011 * C(94 * t)
    for (let j = 0; j < n; j++) {
      const [f, cut, a] = profile[j],
        strength = smooth(1, 0.68, f) * smooth(0, 0.31, f)
      const len = d - cut + (0.211 * w + 0.083 * S(t * 85 + j * 0.781)) * smooth(0.968, 0.75, f)
      const x0 = C(t) * len,
        z0 = S(t) * len
      const h = mix(foot, y, f + run * strength) + 0.049 * S(94 * t + 0.227 * j) * strength
      const k = verts.length / 3
      verts.push(x0, j < 2 ? earth(x0, z0) - 0.061 + 0.109 * j : h, z0)
      p.push(arc, f, a)
      if (i && j) idx.push(k - n - 1, k - 1, k - n, k - 1, k, k - n)
    }
  }
  const center = verts.length / 3
  verts.push(0, foot, 0)
  p.push(0, 0, 0.61)
  for (let i = 0; i < m; i++) idx.push(center, (i + 1) * n - 1, (i + 2) * n - 1)
  bedding(verts, p, idx, travel)
  g.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  g.setAttribute('surface', new T.Float32BufferAttribute(p, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  const mesh = new T.Mesh(
    g,
    new T.ShaderMaterial({ uniforms: u, vertexShader: vertex, fragmentShader: fragment })
  )
  mesh.name = '层状溪石与种植土'
  mesh.raycast = () => {}
  parent.add(mesh)
  if (mobile) slim(parcel(mesh))
  const skirt = verge(parent, u)
  const shade = contact(parent)
  return { mesh, skirt, shade }
}
function contact(parent) {
  const geom = new T.PlaneGeometry(354, 347).rotateX(-Math.PI / 2)
  // Rasterise the actual signed distance to the narrow edge once, so
  // the occlusion follows the indentations and slight inset of the base.
  const size = mobile ? 256 : 512,
    data = new Uint8Array(size ** 2)
  let under = 0
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = 354 * ((i + 0.5) / size - 0.5),
        z = 347 * (0.5 - (j + 0.5) / size)
      const a = Math.atan2(z, x),
        d = Math.hypot(x, z)
      // The same everywhere under the tray, and less than one step from here.
      if (d < nearest - 2.7 && under) {
        data[j * size + i] = under
        continue
      }
      if (d > farthest + 31) continue
      let occ = 0
      for (let h = -4; h <= 4; h++) {
        const t = a + 0.0251 * h
        const l = radius(t) - 2.45
        const r = d <= l ? 0 : Math.hypot(x - l * C(t), z - l * S(t))
        occ += Math.exp(-r * r * 0.0039) * 0.026
      }
      const p = d - radius(a) + 2.27
      const contact = 0.513 * (1 - smooth(-0.42, 6.77, p))
      data[j * size + i] = 255 * (occ + contact)
      if (d < nearest - 2.7) under = data[j * size + i]
    }
  const t = new T.DataTexture(data, size, size, T.RedFormat)
  t.minFilter = t.magFilter = T.LinearFilter
  t.needsUpdate = true
  const uniforms = { shadow: { value: t }, amount: { value: 0 } }
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: `
   varying vec2 q;
   void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 q;uniform sampler2D shadow;uniform float amount;
   void main(){gl_FragColor=vec4(.082,.057,.021,amount*texture2D(shadow,q).r);}`
  })
  const m = new T.Mesh(geom, mat)
  m.renderOrder = -32
  m.name = '小院 · 落影'
  m.position.y = foot - 0.061
  m.raycast = () => {}
  parent.add(m)
  return amount => {
    m.visible = amount > 0.001
    uniforms.amount.value = amount
  }
}

// Arched leaves roll over the stone instead of cutting off vertically.
// Follow the local contour tangent even around an indentation.
// A short petiole, folded heart, two light planes and a pointed tip.
// The leaf hangs in the local tangent plane and cups out from the rock.
function vineLeaf(b, p, theta, side, L, r) {
  const x = C(theta),
    z = S(theta)
  const dx = side * (0.42 + 0.68 * r()),
    dy = L * (0.53 + r() * 0.666)
  const shade = new T.Color(0x477129).lerp(new T.Color(0xcada45), r() * 0.89)
  const rows = [
    [0.0, 0.06, 0.46],
    [0.173, 0.329, 0.79],
    [0.365, 0.373, 1],
    [0.654, 0.246, 1.16],
    [1, 0.004, 0.84]
  ]
  const curl = r() * 0.17 + 0.106,
    turn = (r() - 0.5) * 0.65
  for (const [f, w, lit] of rows) {
    for (const u of [-1, 0, 1]) {
      const s = w * u,
        n = side < 0 ? -s : s
      const along = L * (f * dx + n - 0.064 * f * f * dx),
        y = dy * f - L * n * dx
      const out = L * (0.11 + 0.47 * S(2.07 * f) + n * turn - n * n * 0.9 + curl * (1 - f))
      const l = b.vertex(
        p.x + out * x - along * z,
        p.y - y + L * 0.15 * S(f * 4),
        p.z + out * z + along * x,
        x * 0.87 - z * (n + turn),
        0.25 + f * 0.48,
        z * 0.87 + x * (n + turn),
        shade,
        lit * (1 + 0.127 * u) * (u === 0 ? 1.21 : 1)
      )
      if (f && u !== -1) b.idx.push(l - 4, l - 3, l - 1, l - 1, l - 3, l)
    }
  }
}
function verge(parent, u) {
  const b = new Batch(),
    r = random(363627)
  const colour = new T.Color()
  for (let i = 0; i < 4360; i++) {
    const a = ((i + r()) * tau) / 4360
    const [x, z] = point(a),
      y = earth(x, z)
    const t = a + 0.0017
    const [u, v] = point(t)
    const l = 1 / Math.max(0.003, Math.hypot(u - x, v - z))
    const ex = (u - x) * l,
      ez = (v - z) * l,
      nx = ez,
      nz = -ex
    const ground = 0.412 + 0.258 * S(a * 19) + 0.19 * C(a * 49) + 0.159 * S(a * 118)
    const density = 0.65 + 0.249 * S(51 * a) + 0.171 * S(19 * a) - 0.177 * C(8 * a)
    const spread = 0.87 + 0.58 * r() + 0.55 * ground
    const trail = 0.426 + 1.177 * density
    for (let j = 0; j < 3; j++) {
      const rotate = 1.65 * (r() - 0.47) + 0.66 * S(12 * a)
      const offset = 0.16 + r() * 0.37
      const wide = spread * (0.207 + r() * 0.297),
        lean = rotate * spread
      const X = x - C(a) * offset,
        Z = z - S(a) * offset
      const h = spread * (0.39 + r() * 0.58)
      const drop = j === 2 ? trail * (0.65 + 1.1 * r()) : j === 0 ? 0.015 : trail * r() * 0.586
      const reach = spread * (0.69 + r() * 0.663)
      const first = b.p.length / 3
      colour.set(0x466220).lerp(new T.Color(0xc4cb46), Math.min(1, 0.21 * r() + 0.79 * ground))
      for (let k = 0; k <= 3; k++) {
        const f = k / 3,
          A = reach * S(f * 1.96) + f * 0.212,
          B = lean * f * f
        const px = X + A * nx + B * ex,
          pz = Z + A * nz + B * ez,
          py = y - 0.12 + S(f * 2.89) * h - drop * f ** 2.72
        const w = wide * (k === 0 ? 0.55 : k === 1 ? 1 : k === 2 ? 0.61 : 0.002),
          face = k * 0.27
        for (const m of [-1, 1])
          b.vertex(
            px + ex * w * m,
            py - 0.059 * m * w,
            pz + ez * w * m,
            nx * face,
            1 - face * 0.81,
            nz * face,
            colour,
            0.48 + 0.269 * k + 0.081 * m
          )
        const p = first + 2 * k
        if (k) b.idx.push(p - 2, p, p - 1, p - 1, p, p + 1)
      }
    }
  }
  const root = new Batch()
  for (let i = 0; i < 754; i++) {
    const a = r() * tau,
      s = r() ** 1.48 + 0.16,
      theta = a + Math.PI * 0.5
    const [x, z] = point(a),
      y = earth(x, z)
    let start = v(x, y - 0.22, z)
    const len = 0.61 + 1.85 * s
    for (let j = 1; j <= 4; j++) {
      const t = j / 4,
        d = 0.12 * S(t * 2.3) + 0.17,
        u = (r() - 0.5) * 0.48 + t * 0.661 * s
      const end = v(x + d * C(a) + u * C(theta), y - 0.27 - t * len, z + d * S(a) + u * S(theta))
      root.limb(0xbb9568, start, end, (0.068 - 0.041 * t) * s, 0.024 * s, 3)
      if (r() < 0.44)
        root.limb(
          0xd5af77,
          end,
          v(end.x + 0.24 * C(theta), end.y - 0.346, end.z + 0.24 * S(theta)),
          0.046 * s,
          0.012 * s,
          3
        )
      start = end
    }
  }
  for (let i = 0; i < 39; i++) {
    const a = r() * tau
    const stems = 1 + Math.floor(3 * r())
    for (let j = 0; j < stems; j++) {
      const angle = a + (r() - 0.5) * 0.062
      const [x, z] = point(angle),
        y = earth(x, z),
        theta = angle + Math.PI * 0.5
      let start = v(x, y, z)
      const len = Math.min(y - foot - 1.35, 1.72 + 4.17 * r()),
        seed = r() * tau
      const buds = Math.ceil(len * 1.238)
      for (let j = 0; j <= buds; j++) {
        const t = j / buds,
          d = 0.236 + S(t * 2.86) * 0.674 + smooth(0.0, 0.159, t) * 0.65
        const u = 0.413 * S(6 * t + seed) + 0.86 * t * S(seed)
        const p = v(x + d * C(angle) + u * C(theta), y - 0.12 - len * t, z + d * S(angle) + u * S(theta))
        root.limb(0x557321, start, p, 0.053, 0.035, 4)
        const side = j % 2 ? -1 : 1
        const s = (1.01 + 0.424 * r()) * (1.11 - 0.54 * t)
        vineLeaf(b, p, angle, side, s, r)
        start = p
      }
    }
  }
  const threads = root.send(parent, { name: '草根与蔓茎', cast: false })
  if (mobile) slim(parcel(threads))
  const g = b.geo()
  const mat = new T.ShaderMaterial({
    uniforms: u,
    side: T.DoubleSide,
    vertexColors: true,
    vertexShader:
      fieldGLSL +
      `
  varying vec3 leaf,N,pos;
  void main(){
   float a=.155*windStrength(position.xz)*flutter(position.xz*.49);
   N=normal;leaf=color;pos=position;
   pos.xz+=a*groundWind.xy;
   gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
  }`,
    fragmentShader:
      fieldGLSL +
      `
  varying vec3 leaf,N,pos;
  void main(){
   vec3 c=mix(leaf,leaf*vec3(2.35,.77,.48),weatherPass.w);
   c=dayLight(c,pos.xz,.57+.43*max(.0,dot(normalize(N),sunVector)));
   c=mix(c,vec3(.72,.803,.91),climateState.y*smoothstep(.16,.91,N.y));
   gl_FragColor=vec4(airlight(c,pos),1.);
  }`
  })
  const m = new T.Mesh(g, mat)
  m.name = '下翻草皮与垂藤'
  parent.add(m)
  return mobile ? slim(parcel(m)) : m
}
