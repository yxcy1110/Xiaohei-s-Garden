// 岸边太湖石。零等值面同时包住外轮廓、凹窝与穿孔，孔洞在背面也能看通。
// 细碎卵石和草坡露头则用低分辨率的经纬圈，合并到同一次绘制里。
import * as T from '#three/three.module.js'
import { random, smooth } from '#game/world/terrain/land.mjs'
import { fieldGLSL, shadowVert, shadowFrag, shaded } from '#game/world/lighting/landscape-shader.mjs'
import { foot } from '#game/world/terrain/pot-line.mjs'
const S = Math.sin,
  C = Math.cos,
  abs = Math.abs,
  pi = Math.PI,
  TAU = 2 * pi
const coords = Array.from({ length: 8 }, (_, i) => [i & 1, (i >> 1) & 1, i >> 2])
const ends = []
for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) if (!(i & (1 << j))) ends.push([i, i | (1 << j)])
// Dual cells and edge crossings. Outside is positive. For each crossed
// edge the four neighbouring cells carry the four corners of the face.
function net(n, field, put, idx) {
  const plane = n * n,
    dims = [1, n, plane],
    count = plane * n
  const vals = new Float32Array(count),
    verts = new Int32Array(count).fill(-1)
  const r = 1.43,
    dx = (2 * r) / (n - 1)
  let i = 0
  for (let z = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) vals[i++] = field(x * dx - r, y * dx - r, z * dx - r)
  const offset = coords.map(([x, y, z]) => x + y * n + z * plane)
  for (let z = 0; z < n - 1; z++)
    for (let y = 0; y < n - 1; y++)
      for (let x = 0; x < n - 1; x++) {
        const i = x + y * n + z * plane
        let mask = 0
        for (let j = 0; j < 8; j++) if (vals[i + offset[j]] < 0) mask |= 1 << j
        if (!mask || mask === 255) continue
        let u = 0,
          v = 0,
          w = 0,
          hits = 0
        for (let j = 0; j < 12; j++) {
          const [a, b] = ends[j]
          if (!(((mask >> a) ^ (mask >> b)) & 1)) continue
          const p = vals[i + offset[a]],
            q = vals[i + offset[b]],
            t = p / (p - q)
          const U = coords[a],
            V = coords[b]
          u += U[0] + (V[0] - U[0]) * t
          v += U[1] + (V[1] - U[1]) * t
          w += U[2] + (V[2] - U[2]) * t
          hits++
        }
        const a = (verts[i] = put((x + u / hits) * dx - r, (y + v / hits) * dx - r, (z + w / hits) * dx - r))
        for (let j = 0; j < 3; j++) {
          if (!(((mask >> (1 << j)) ^ mask) & 1)) continue
          const L = dims[(j + 1) % 3],
            M = dims[(j + 2) % 3]
          const b = verts[i - L],
            c = verts[i - L - M],
            d = verts[i - M]
          if (!(b >= 0 && c >= 0 && d >= 0)) continue
          if (mask & 1) idx.push(a, b, c, a, c, d)
          else idx.push(a, c, b, a, d, c)
        }
      }
}
const vec = `
 varying vec3 p,N;
 varying vec4 mark;
`
const vertex =
  shadowVert +
  vec +
  `
 attribute vec4 hue;
 void main(){
  vec4 worldPosition=vec4(position,1.);
  p=position;N=normal;mark=hue;
  vec3 transformedNormal=mat3(viewMatrix)*normal;
  gl_Position=projectionMatrix*viewMatrix*worldPosition;
  #include <shadowmap_vertex>
 }`
const fragment =
  shadowFrag +
  fieldGLSL +
  vec +
  `
 void main(){
  vec3 facet=normalize(cross(dFdx(p),dFdy(p)));
  vec3 n=normalize(mix(normalize(N),facet,.365));
  vec2 q=vec2(p.x*.94+p.z*.73,p.y+.43*p.z-.226*p.x);
  float broad=noise2d(q*vec2(.39,.623));
  float wash=noise2d(q*vec2(.57,1.93)+vec2(broad,broad*.54));
  float dust=noise2d(vec2(.44*p.x-p.z,q.y)*4.8);
  float grit=noise2d(q*17.1);
  float light=.53*broad+.31*wash+.12*dust+.04*grit;
  float sun=clamp(dot(n,sunVector),0.,1.);
  float band=smoothstep(.49,.57,noise2d(q*vec2(.43,7.27)+broad)*.75+.23*dust);
  float stain=mark.y+.38*(broad-.5)+.21*(wash-.5)+.12*(dust-.5);
  vec3 cold=mix(vec3(.091,.118,.109),vec3(.265,.259,.237),light);
  vec3 warm=mix(vec3(.218,.159,.116),vec3(.629,.487,.309),light);
  vec3 stone=mix(cold,warm,clamp(stain+n.y*.096,.0,1.));
  stone*=.66+.60*light+.12*band+.076*grit;
  float edge=smoothstep(.31,.83,n.y);
  float dots=pow(max(0.,(dust-.3)*1.28),5.);
  stone+=vec3(.137,.101,.063)*(dots+edge*light);
  float green=mark.z+.48*edge+.63*broad+.27*wash+.14*dust+.21*(grit-.5);
  float moss=smoothstep(1.14,1.33,green);
  vec3 verdant=mix(vec3(.022,.076,.021),vec3(.277,.409,.061),light*light*1.4+.33*dots);
  verdant=mix(verdant,verdant*vec3(1.98,.92,.73),weatherPass.w);
  vec3 pigment=mix(stone,verdant,moss);
  pigment*=mix(vec3(.54,.68,.63),vec3(1.),smoothstep(-.38,.53,p.y+.21*wash));
  pigment*=1.-.22*climateState.x;
  float snow=climateState.y*smoothstep(.78,1.19,n.y+.36*wash+.17*grit);
  pigment=mix(pigment,vec3(.761,.841,.898)*(.871+.26*light),snow);
  float shade=1.-.73*(1.-getShadowMask());
  float direct=(.16+.82*sun)*shade;
  vec3 c=dayLight(pigment,p.xz,direct);
  c*=mark.x*(.84+.241*n.y+.189*light);
  c+=vec3(.014,.022,.023)*(.87-.42*sun);
  c*=mark.w;
  gl_FragColor=vec4(airlight(c,p),1.);
 }`
export class Rocks {
  constructor(seed = 8611) {
    this.p = []
    this.h = []
    this.i = []
    this.r = random(seed)
    this.solid = []
  }
  vertex(x, y, z, lo, tint, moss, gain) {
    const id = this.p.length / 3
    this.p.push(x, Math.max(foot + 0.31, y), z)
    this.h.push(lo, tint, moss, gain)
    return id
  }
  // Place the holes on opposing faces, with a quiet crescent on one side.
  taihu(x, y, z, rx, ry, rz, turn = -0.838, streak = 0.24, seed = 0, gain = 1) {
    const r = random(seed + 2477),
      f = r() * 19,
      g = r() * 17,
      m = r() * TAU
    const c = C(turn),
      s = S(turn)
    const a = 0.3 * (r() - 0.5),
      b = 0.17 * (r() - 0.5),
      k = r() < 0.5 ? 1 : -1
    const cavity = [
      [a + 0.06, b + 0.04, 0.18 + 0.117 * r(), 0.2, 2.22, 0.22],
      [-0.506 * k, 0.388, 0.172, 0.152, 0.776, 0.4],
      [0.47 * k, 0.56, 0.128, 0.17, 0.628, 0.26],
      [-0.371 * k, -0.55, 0.253, 0.254, 1.11, 0.29],
      [0.601 * k, -0.147, 0.167, 0.173, 1.42, 0.45],
      [-0.04, 0.827, 0.112, 0.132, 0.52, 0.46]
    ]
    for (let i = 0; i < 17; i++) {
      const d = r() * 0.144 + 0.08,
        p = r() * 1.8 - 0.9,
        q = r() * TAU,
        t = Math.sqrt(1 - p * p)
      cavity.push([t * C(q), p, d, d * (0.73 + 0.67 * r()), d * 1.34, t * S(q)])
    }
    function field(u, v, w) {
      const l = u + 0.174 * v * k + 0.069 * S(6.3 * v + g),
        h = w + 0.12 * S(3 * l + v * 3.3 + f)
      const norm = Math.sqrt(l * l * (1 - 0.21 * v) + v * v + h * h)
      if (norm > 1.23) return norm - 1
      const broad =
        0.093 * S(7 * l + 6 * h + f) * C(6 * v - 2 * w + g) + 0.063 * S(4 * w - 9 * v + m) * C(9 * l + f)
      const detail = 0.034 * S(15 * l - 6 * v + 7 * w + f) * S(16 * v + 11 * w + g)
      let d = norm - 1 + broad + detail
      const U = u + 0.053 * S(7 * w + 5 * v + f),
        V = v + 0.045 * C(7 * u + 6 * w + g)
      for (const [a, b, p, q, r, t] of cavity) {
        const x = (U - a) / p,
          y = (V - b) / q,
          z = (w - t) / r
        const v = 1 - x * x - y * y - z * z
        if (v < -4) continue
        const c = (1 - Math.sqrt(1 - v)) * p + 0.034 * C(13 * h + 9 * u + g)
        const t0 = Math.max(0, 0.1 - abs(d - c))
        d = Math.max(d, c) + t0 * t0 * 2.5
      }
      return d
    }
    const start = this.p.length
    net(
      26,
      field,
      (u, v, w) => {
        const a = u * rx,
          b = w * rz,
          r = Math.sqrt(u * u + v * v + w * w)
        const lo = (0.36 + 0.65 * smooth(0.33, 0.995, r)) * (0.75 + 0.27 * smooth(-0.73, 0.47, v))
        return this.vertex(
          x + c * a + s * b,
          y + v * ry,
          z - s * a + c * b,
          lo,
          0.365 + 0.144 * v,
          streak - 0.21 * v,
          gain
        )
      },
      this.i
    )
    this.solid.push([x, z, 0.91 * Math.max(rx, rz)])
    return this.p.length - start
  }
  // Cut, river-polished stones. Shared poles keep the entire shell closed.
  rock(x, y, z, rx, ry, rz, turn = 0, moss = 0.18, tint = 0.55, n = 9, gain = 1, power = 0.72) {
    const r = this.r,
      c = C(turn),
      s = S(turn),
      top = r(),
      skew = 0.36 * (r() - 0.5)
    const f = t => Math.sign(t) * abs(t) ** power
    const add = (a, t, cap) => {
      let l = cap ? 0 : f(C(t)) * (1.012 + (r() - 0.5) * 0.198)
      const u = rx * (l * f(C(a)) + skew * S(t)),
        w = rz * l * f(S(a))
      const h = ry * (f(S(t)) + 0.091 * skew * S(a) + (r() - 0.5) * 0.123 + 0.064 * C(a + 0.54) * l)
      return this.vertex(
        x + c * u + s * w,
        y + h,
        z - s * u + c * w,
        0.687 + 0.32 * smooth(-0.9, 0.46, S(t)),
        tint + 0.09 * top,
        moss,
        gain
      )
    }
    let a = add(0, -pi * 0.5, true)
    const rings = n < 8 ? 2 : n > 10 ? 5 : 3
    for (let j = 1; j <= rings; j++) {
      const start = this.p.length / 3
      for (let i = 0; i < n; i++)
        add(((i + 0.11 * (r() - 0.5)) * TAU) / n, pi * (j / (rings + 1) - 0.5), false)
      for (let i = 0; i < n; i++) {
        const k = (i + 1) % n
        if (j === 1) this.i.push(a, start + i, start + k)
        else this.i.push(a + i, start + i, start + k, a + i, start + k, a + k)
      }
      a = start
    }
    const p = add(0, pi * 0.5, true)
    for (let i = 0; i < n; i++) this.i.push(a + i, p, a + ((i + 1) % n))
  }
  send(parent, u, name) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    geo.setAttribute('hue', new T.Float32BufferAttribute(this.h, 4))
    geo.setIndex(this.i)
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
    const m = new T.Mesh(geo, shaded(u, vertex, fragment))
    m.name = name
    m.castShadow = m.receiveShadow = true
    parent.add(m)
    return m
  }
}
