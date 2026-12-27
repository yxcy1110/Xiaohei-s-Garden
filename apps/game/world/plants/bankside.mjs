// 菖蒲、白芒、草花与垂叶。叶片有中脊、弯曲的叶尖和固定的根。
// 风和踩踏采样与草地相同，植物的摆动可直接按时间和压痕重放。
import * as T from '#three/three.module.js'
import { mobile } from '#game/mobile.mjs'
import { earth, random, smooth } from '#game/world/terrain/land.mjs'
import { nearShore, farShore } from '#game/world/terrain/valley.mjs'
import { outer } from '#game/world/landscape/shore.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { wash } from '#game/world/trees/wash.mjs'
import { fieldGLSL, shadowVert, shadowFrag, shaded } from '#game/world/lighting/landscape-shader.mjs'
const tau = Math.PI * 2,
  S = Math.sin,
  C = Math.cos
const tone = (a, b, v) => new T.Color(a).lerp(new T.Color(b), v)
const vary = `
 varying vec3 P,leaf,nrm;
 varying vec4 uvw;
`
const vert =
  shadowVert +
  fieldGLSL +
  vary +
  `
 attribute vec3 root;
 attribute vec4 petal;
 attribute vec3 tint;
 void main(){
  uvw=petal;nrm=normal;leaf=tint;
  float h=petal.w;
  float f=windStrength(root.xz);
  float phase=flutter(root.xz*.45)+.52*flutter(position.xz*.12);
  vec2 bending=groundWind.xy*f*(.435+.181*phase);
  vec4 mark=footprint(root.xz);
  vec2 delta=root.xz-focusAt.xz;
  float reach=1.-smoothstep(.28,1.6,length(delta)/${K.toFixed(4)});
  reach*=1.-smoothstep(1.3,5.2,abs(root.y-focusAt.y));
  float pressed=max(.88*mark.b,reach);
  bending+=.46*mark.xy+normalize(delta+vec2(.001,.008))*reach;
  P=position;
  P.xz+=bending*h;
  // Winter lays the blades low and leaves the plumes standing.
  float reed=step(petal.z,.5),kink=.5+.5*sin(root.x*1.7+root.z*2.3+petal.y);
  P.y-=max(.0,position.y-root.y)*(.77*pressed+.034*dot(bending,bending)+.157*climateState.y+reed*climateState.w*(.16+.20*kink)*h);
  P.y+=.11*climateState.y*(1.-mark.a);
  // Open a sight line through the foreground at tuft level. The whole
  // tuft bends from its own root and stays anchored in the slope.
  vec3 subject=focusAt+vec3(0.,1.23*${K.toFixed(4)},0.);
  vec2 front=cameraPosition.xz-subject.xz;
  float lens=max(.01,length(front));
  vec2 side=front/lens;
  float t=clamp(dot(delta,side)/lens,0.,1.);
  float range=length(delta-t*front);
  float atLens=smoothstep(1.32,3.6,length(delta))*(1.-smoothstep(.04,38.,overlook));
  // A bent plume can span the face even when its root is beside it.
  float corridor=1.-smoothstep(5.8,13.6,range);
  float block=atLens*corridor*smoothstep(.012,.139,t)*(1.-smoothstep(11.,21.,mix(subject.y,cameraPosition.y,t)-root.y));
  P.y-=max(.0,P.y-root.y)*block*.924;
  P.xz+=side*.87*h*block;
  vec3 transformedNormal=mat3(viewMatrix)*normal;
  vec4 worldPosition=vec4(P,1.);
  gl_Position=projectionMatrix*viewMatrix*worldPosition;
  #include <shadowmap_vertex>
 }`
const frag =
  shadowFrag +
  fieldGLSL +
  vary +
  `
 void main(){
  vec3 n=normalize(nrm);
  vec3 c=leaf;
  float strip=uvw.x;
  float u=abs(uvw.y);
  float grain=noise2d(vec2(uvw.y*5.3,uvw.x*1.86)+P.xz*.49);
  float ink=noise2d(P.xz*vec2(1.67,4.92)+P.y*.644);
  if(uvw.z<.5){
   float l=mix(.037,.106,strip);
   float line=1.-smoothstep(.0,l+.58*fwidth(uvw.y),u);
   float edge=smoothstep(.885,.995,u+.045*grain);
   float valve=sin(49.*u+19.*strip+.725*ink);
   c*=.801+.32*grain+.121*ink+.07*valve+.102*step(.0,uvw.y);
   c+=vec3(.17,.135,.024)*(.52*edge+.6*line)*smoothstep(.0,.42,strip);
   c=mix(c,c*vec3(1.85,.84,.314)+vec3(.057,.013,.005),weatherPass.w);
   c=mix(c,c*vec3(1.10,1.13,.80),climateState.z);
   // Straw, darker at the foot, with a few stems that stayed green.
   float grey=dot(c,vec3(.3,.6,.1)),stale=climateState.w*(.72+.28*smoothstep(.25,.6,ink));
   c=mix(c,mix(vec3(.30,.215,.105),vec3(.86,.69,.40),clamp(grey*1.35+.12*strip,0.,1.)),stale);
   c+=vec3(.15,.18,.16)*climateState.x*(1.-climateState.y)*smoothstep(.55,.95,grain)*(.35+.65*abs(n.y));
  }else if(uvw.z>1.5)c*=.85+.16*ink+.2*grain;
  float sun=dot(n,sunVector);
  float up=max(.0,n.y);
  float light=(.35+.23*up+.46*max(0.,sun)+.12*abs(sun))*(.40+.60*getShadowMask());
  float frost=climateState.y*smoothstep(.2,.76,up*.65+.3*grain+.23*ink);
  c=mix(c,vec3(.884,.933,1.)*(.82+.31*grain),frost);
  c=dayLight(c,P.xz,light);
  c+=vec3(.071,.059,.018)*pow(max(0.,dot(normalize(cameraPosition-P),-sunVector)),3.)*(.33+.72*up);
  c=airlight(c,P);
  gl_FragColor=vec4(c,1.);
 }`
class Leaves {
  constructor() {
    this.r = random(26474)
    this.p = []
    this.n = []
    this.a = []
    this.c = []
    this.f = []
    this.i = []
    this.heads = []
  }
  put(x, y, z, nx, ny, nz, col, gain, t, w, kind, h) {
    const j = this.p.length / 3
    this.p.push(x, y, z)
    this.n.push(nx, ny, nz)
    this.a.push(this.x, this.y, this.z)
    this.c.push(col.r * gain, col.g * gain, col.b * gain)
    this.f.push(t, w, kind, h)
    return j
  }
  root(x, y, z) {
    this.x = x
    this.z = z
    this.y = y
  }
  blade(angle, len, rise, droop, wide, shade, steps = 6, type = 0) {
    if (mobile) steps = steps > 6 ? 4 : 3
    const x = this.x,
      y = this.y,
      z = this.z,
      r = this.r
    const u = C(angle),
      v = S(angle),
      bend = (r() - 0.5) * len * 0.32,
      turn = (r() - 0.5) * 1.317
    const first = this.p.length / 3
    for (let j = 0; j <= steps; j++) {
      const t = j / steps,
        t2 = t * t,
        k = len * (0.305 * t + 0.695 * t2),
        b = bend * t2
      const w =
        wide *
        (type === 1
          ? 0.01 + 0.99 * S(Math.PI * t) ** 0.69
          : (0.34 + 1.83 * t - 1.34 * t * t) * (1 - t2) + 0.002)
      const h = rise * t - droop * t2 * t
      const a = x + u * k - v * b,
        c = z + v * k + u * b
      const dx = len * (0.305 + 1.39 * t),
        dy = rise - 3 * droop * t2,
        inv = 1 / Math.max(0.001, Math.hypot(dx, dy))
      const slope = -dy * inv,
        n = dx * inv
      const twist = turn * t + 0.11
      const f = (0.366 + 0.522 * smooth(0.0, 0.49, t) + 0.36 * t) * (0.73 + 0.27 * shade.g)
      for (let i = -1; i <= 1; i++) {
        const width = i * w * C(twist),
          line = (i === 0 ? 0.233 : 0.02) * w,
          shift = w * S(twist) * i
        this.put(
          a - width * v + slope * line * u,
          y + h + line * n + shift,
          c + width * u + slope * line * v,
          slope * u - v * (0.287 * i - 0.56 * twist),
          n + 0.32,
          slope * v + u * (0.287 * i - 0.56 * twist),
          shade,
          f * (1 - 0.11 * i),
          t,
          i,
          0,
          t2 * Math.min(1.7, 0.19 + 0.085 * (len + rise))
        )
      }
      if (j) {
        const i = first + 3 * j
        this.i.push(i - 3, i, i - 2, i - 2, i, i + 1, i - 2, i + 1, i - 1, i - 1, i + 1, i + 2)
      }
    }
  }
  strip(A, B, w0, w1, col, a, b, h0 = 0, h1 = 0, kind = 1) {
    const k = this.p.length / 3
    for (let j = 0; j < 2; j++) {
      const [x, y, z] = j ? B : A,
        s = j ? w1 : w0
      for (let i of [-1, 1])
        this.put(
          x + s * i * C(a),
          y,
          z + s * i * S(a),
          0,
          0.76,
          0.4,
          col,
          b * (0.947 + 0.07 * i),
          j,
          i,
          kind,
          j ? h1 : h0
        )
    }
    this.i.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
  }
  // Scale from the same mother-rig lengths as the grass, including the
  // narrow bases. Coordinates locate clumps in the reference composition.
  clump(x, z, size, count, base = 0) {
    const r = this.r,
      ph = r() * tau
    this.root(x, earth(x, z) - 0.28, z)
    for (let i = 0; i < count; i++) {
      const a = ph + 2.39996 * i
      const t = (i + 0.5) / count,
        h = size * (0.68 + 0.46 * r())
      const f = t * 0.71 + r() * 0.29
      const lit = 0.57 * r() + 0.36 * (1 - t)
      const color =
        base === 2
          ? tone(0x486021, 0x9dbc4c, lit)
          : base
            ? tone(0x3f660f, 0xadc72d, lit)
            : tone(0x55801d, 0xe7e745, lit)
      if (base === 2)
        this.blade(
          a,
          h * (0.42 + 0.69 * f),
          h * (0.95 + 0.57 * f),
          h * (0.28 + 0.92 * f),
          h * (0.111 + 0.046 * r()),
          color,
          6,
          1
        )
      else
        this.blade(
          a,
          h * (0.178 + 0.924 * f),
          h * (0.96 + 0.681 * f),
          h * (0.147 + 1.06 * f),
          h * (0.046 + 0.056 * r()),
          color,
          7
        )
    }
  }
  plume(x, z, a, h, tone0) {
    const r = this.r
    const y = earth(x, z) - 0.05
    this.root(x, y, z)
    const lean = h * (0.28 + 0.52 * r()),
      dx = lean * C(a),
      dz = lean * S(a)
    const tip = h * (0.87 + 0.196 * r())
    const curve = t => [
      x + dx * (0.12 * t + 0.88 * t * t),
      y + tip * t * (1 - 0.147 * t * t * t),
      z + dz * (0.12 * t + 0.88 * t * t)
    ]
    const joints = mobile ? 6 : 12
    for (let j = 0; j < joints; j++) {
      const t = j / joints,
        v = (j + 1) / joints
      const col = tone(0x7d8c2b, 0xf4df9c, t)
      for (let k = 0; k < 2; k++)
        this.strip(
          curve(t),
          curve(v),
          0.102 - 0.069 * t,
          0.102 - 0.069 * v,
          col,
          a + Math.PI * k * 0.5,
          0.48 + 0.48 * t,
          t * t * 1.49,
          v * v * 1.49
        )
    }
    for (let j = 0; j < 47; j++) {
      const f = j / 47,
        t = 0.644 + 0.349 * f,
        e = t + 0.06 + 0.07 * r()
      const pos = curve(t),
        next = curve(e)
      const w = (0.35 + S(f * Math.PI) * 0.56) * (0.65 + 0.38 * r()),
        aa = j * 2.39
      next[0] += w * 0.87 * C(aa)
      next[2] += w * 0.87 * S(aa)
      next[1] += 0.52 * w
      this.strip(
        pos,
        next,
        0.32 * w,
        0.022,
        tone(tone0, 0xfffdf0, 0.03 + 0.61 * r()),
        aa + 1.55,
        0.85 + 0.27 * r(),
        t * t * 1.49,
        e * e * 1.49,
        2
      )
    }
  }
  rim(deg, cut, h, n, style = 1) {
    const [x, , z] = outer(deg, cut)
    this.clump(x, z, h * K, n, style)
  }
  geo() {
    const g = new T.BufferGeometry()
    for (const [n, d, k] of [
      ['position', this.p, 3],
      ['normal', this.n, 3],
      ['root', this.a, 3],
      ['tint', this.c, 3],
      ['petal', this.f, 4]
    ])
      g.setAttribute(n, new T.Float32BufferAttribute(d, k))
    g.setIndex(this.i)
    g.computeBoundingSphere()
    return g
  }
}
export function bankGreens(parent, u) {
  const leaves = new Leaves(),
    r = leaves.r
  function reeds(side, x, rim, h, n = 19, style = 0) {
    const z = (side === 1 ? nearShore(x) : farShore(x)) + rim * side
    leaves.clump(x, z, h * K, n, style)
  }
  // Tall accents leave continuous entrances at both sides of the pond.
  for (const row of [
    [-56.1, 0.34, 1.29],
    [-53.2, 1.2, 2.03],
    [-49.2, 0.92, 1.47],
    [-43.6, 0.57, 1.18, 19, 1],
    [-38.3, 0.42, 1.81, 23, 1],
    [-33.5, 0.72, 2.97, 28],
    [-28.7, 0.16, 2.14, 24],
    [-23.7, 0.79, 1.37],
    [22.6, 0.64, 1.03],
    [36.9, 0.67, 1.49],
    [48.2, 0.89, 1.3],
    [56.7, 2, 1.16],
    [62.4, 1.24, 1.43],
    [68.4, 0.84, 1.57]
  ])
    reeds(-1, ...row)
  for (const row of [
    [-101.2, 1.18, 1.14],
    [-98.4, 1.6, 1.46, 14, 1],
    [-93.2, 1.39, 0.89],
    [-32, 1.86, 1.16, 17, 1],
    [-25.3, 2.3, 1.75],
    [-16, 1.38, 2.27, 17, 1],
    [-11.1, 1.69, 2.21],
    [-6.7, 1.56, 1.84],
    [-3.6, 1.17, 1.16],
    [21.9, 1.6, 1.66],
    [35.7, 1.09, 1.28],
    [61.5, 1.6, 1.37],
    [71.1, 0.96, 1.54, 16, 1]
  ])
    reeds(1, ...row)
  for (const [a, cut, scale, n, style] of [
    [181, 4.4, 1.38, 20, 1],
    [178, 5, 1.09, 17, 2],
    [169, 4.2, 1.17, 18, 2],
    [167.4, 6, 1.03, 16, 2],
    [165, 7.2, 0.86, 17, 1],
    [149, 4.2, 0.77, 14, 1],
    [120.3, 4.8, 0.86, 13, 1],
    [116, 4.3, 0.97, 22, 2],
    [105.9, 3.9, 0.95, 18, 1],
    [103.9, 4.8, 1.75, 17, 1],
    [102, 5.7, 1.09, 17, 2],
    [99.2, 5.9, 1.75, 21],
    [97.2, 5.3, 2.46, 26],
    [94.9, 6.8, 2.67, 33],
    [92.9, 5.8, 2.18, 23],
    [91.1, 5.3, 1.39, 16, 1],
    [89.4, 5.35, 1.16, 20, 2],
    [63, 3.6, 0.84, 15, 1]
  ])
    leaves.rim(a, cut, scale, n, style)
  for (const [a, az, k] of [
    [98.5, -0.2, 3.33],
    [97.9, 3.9, 4.07],
    [96.9, 3.1, 3.52],
    [95.6, 1.1, 4.62],
    [94.85, 0.4, 4.23],
    [93.6, 0.43, 3.8],
    [93, 1.84, 3.69]
  ]) {
    const [x, , z] = outer(a, 6.25 + 2 * r())
    leaves.plume(x, z, az, k * K, r() > 0.4 ? 0xffe7b5 : 0xe4bc76)
  }
  const m = new T.Mesh(leaves.geo(), wash(shaded(u, vert, frag, { side: T.DoubleSide })))
  m.receiveShadow = true
  m.name = '溪岸 · 菖蒲白芒'
  parent.add(m)
  return m
}
