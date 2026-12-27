// Planting soil inside the bamboo fence: raised beds, a trodden path and
// hand-brushed clods. rise() is the exact surface above the plot's ground.
import * as T from '#three/three.module.js'
import { G, plot, metric, mix, clamp, smooth, painted, mesh, leafRows, solidRows } from './kitchen-kit.mjs'
const S = Math.sin
// Capsules: from, to, half width, height. All follow the drawn rows.
export const beds = [
  [-50.6, -45.2, -39.4, -44.8, 3.7, 0.62], // broad greens beside the path
  [-64.8, -65.2, -64.6, -53.6, 3.4, 0.56], // greens along the far left fence
  [-65.6, -46.4, -66.6, -40.6, 4.1, 0.6], // pumpkin hill
  [-58.8, -59.9, -43.4, -59.9, 3.5, 0.5], // under the bean frame
  [-36.6, -58.4, -36.2, -58.2, 3.1, 0.5], // single plant past the frame
  [-55.0, -34.0, -37.2, -34.6, 2.9, 0.46] // yellow flowers by the near fence
]
const gate = { x: -31, z: -51.5 }
const off = (x, z, [a, b, c, d]) => {
  const u = c - a,
    v = d - b,
    t = clamp(((x - a) * u + (z - b) * v) / (u * u + v * v), 0, 1)
  return Math.hypot(x - a - u * t, z - b - v * t)
}
const lump = (x, z) =>
  S(x * 2.1 + S(z * 1.3) * 1.4) * S(z * 2.4 + S(x * 0.9) * 1.7) * 0.5 +
  S(x * 4.7 + z * 2.2) * S(z * 5.1 - x * 1.7) * 0.3 +
  S(x * 9.1 - z * 3.7) * S(z * 8.3 + x * 4.1) * 0.2
export function bedAt(x, z) {
  let m = 0
  for (const b of beds) m = Math.max(m, smooth(b[4] + 0.35 * S(x * 1.1 + z * 0.7), b[4] * 0.42, off(x, z, b)))
  return m
}
// The trodden path clears the flat soil under it by enough depth steps for a
// distant camera, yet by less than a tenth of a paw.
const tread = 0.03
export function rise(x, z) {
  let h = 0
  for (const b of beds)
    h = Math.max(h, b[5] * smooth(b[4] + 0.35 * S(x * 1.1 + z * 0.7), b[4] * 0.42, off(x, z, b)))
  const m = bedAt(x, z),
    e = metric(x, z),
    berm = 0.16 * smooth(0.88, 0.965, e) * smooth(3.2, 5.5, Math.hypot(x - gate.x, z - gate.z)),
    k = Math.max(m, berm * 5)
  return e > 1 ? 0 : tread + Math.max(h, berm) + k * 0.11 * (lump(x, z) + 0.2)
}
const body = `attribute vec4 ground;varying vec4 vGround;
 void place(out vec3 p,out vec3 n){p=position;n=normal;vGround=ground;}`
const fragment = `varying vec4 vGround;
 // Two nearest seeds: gap to the border, identity and offset to the seed.
 vec4 clod(vec2 p){
  vec2 i=floor(p),f=fract(p),o=vec2(0.);float a=9.,b=9.,id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
   vec2 g=vec2(x,y),c=i+g,r=g+.13+.74*vec2(hash2d(c+3.1),hash2d(c+17.7))-f;float d=dot(r,r);
   if(d<a){b=a;a=d;id=hash2d(c+9.3);o=r;}else if(d<b)b=d;
  }
  return vec4(sqrt(b)-sqrt(a),id,o);
 }
 void main(){
  vec2 w=vPos.xz;vec3 n=normalize(vNor),eye=eyeRay(vPos);
  float px=max(length(dFdx(vPos)),length(dFdy(vPos))),mid=1.-smoothstep(.10,.55,px),near=1.-smoothstep(.02,.14,px);
  float bed=vGround.x,edge=vGround.y,open=vGround.z,sm=getShadowMask();
  vec2 drift=vec2(noise2d(w*.55),noise2d(w*.55+13.))-.5,s=mat2(.93,.37,-.37,.93)*w;
  // Broad flat dabs first, then clods, then crumbs that fade with distance.
  vec2 ragged=vec2(noise2d(w*2.6+3.),noise2d(w*2.6+21.))-.5,crumb=vec2(noise2d(w*8.),noise2d(w*8.+17.))-.5;
  vec4 A=clod(s*vec2(.34,.58)+drift*.9+ragged*.16),B=clod(s*vec2(1.05,1.45)+drift*1.6+ragged*.62+crumb*.16+5.),D=clod(w*3.7+drift*2.+crumb*.7);
  float broken=smoothstep(.40,.70,noise2d(w*1.7+41.)),fine=noise2d(w*23.),mote=noise2d(w*13.+7.);
  float rough=.30+.70*bed;
  vec2 tilt=(vec2(fract(A.y*17.),fract(A.y*41.))-.5)*.34+(vec2(fract(B.y*17.),fract(B.y*41.))-.5)*.50*rough*mid-B.zw*.30*rough*mid-D.zw*.55*near*rough;
  vec4 paw=footprint(w);tilt+=paw.xy*.35;
  n=normalize(n+vec3(tilt.x,0.,tilt.y));
  float ndl=dot(n,sunVector),big=noise2d(w*.19+3.),grain=noise2d(w*7.),dry=noise2d(s*vec2(.5,2.1));
  float tone=.50+.30*(ndl-.55)+.17*smoothstep(.62,.88,ndl)*sm-.15*(1.-sm)-.30*(1.-open);
  tone+=.20*(A.y-.5)+.13*(B.y-.5)*mid+.12*(big-.5)+.12*(dry-.5)+near*(.11*(grain-.5)+.09*(D.y-.5));
  tone-=.15*(1.-smoothstep(.0,.055+px*.7,A.x))*smoothstep(.3,.6,noise2d(w*.9+7.));
  tone-=.13*mid*rough*broken*(1.-smoothstep(.0,.10+px,B.x))+.05*near*rough*(1.-broken)*(1.-smoothstep(.0,.16+px*3.,D.x));
  tone+=near*(.13*(mote-.5)+.10*(fine-.5)-.11*smoothstep(.72,.84,mote)*rough);
  tone+=.07*(1.-bed)-.07*bed;
  tone-=.16*paw.z;
  // Tiny pale pebbles sit in their own dark rim.
  vec4 P=clod(w*.83+drift*1.3+31.);float size=.05+.13*fract(P.y*19.),r=length(P.zw*vec2(1.,.72+.6*fract(P.y*37.))),some=step(.90,P.y);
  float stone=some*(1.-smoothstep(size,size+.015+px,r)),under=some*(1.-smoothstep(size,size+.12+px,length(P.zw+vec2(-.05,.04))));
  tone-=.14*under*mid;
  vec3 c=dye(5.,tone);
  c=mix(c,c*vec3(1.05,.955,.88),.6*smoothstep(.42,.7,big));
  c=mix(c,dye(mix(5.,4.,step(.95,P.y)),.52+.30*ndl*sm+.6*dot(P.zw,vec2(1.2,-1.))),stone*.8*mid);
  // Moss and seedlings' green creeps in from the foot of the fence.
  float moss=smoothstep(.86,.985,edge+.10*(noise2d(w*.9)-.5)+.06*(noise2d(w*3.1)-.5));
  vec3 g=dye(6.,.24+.40*noise2d(w*vec2(5.,3.))*open+.22*ndl*sm-.14*(1.-sm));
  c=mix(c,g,moss*.86);
  float wet=climateState.x;c*=1.-.30*wet;
  float pool=wet*(1.-bed)*smoothstep(.52,.70,noise2d(w*.42+19.)+.10*(noise2d(w*2.)-.5));
  c=mix(c,mix(c*.76,skyFog*.58,.19),pool*.62);
  c+=vec3(.20,.21,.20)*wet*pow(max(0.,dot(n,normalize(sunVector+eye))),24.);
  float snow=1.-smoothstep(.12,.7,paw.w);
  gl_FragColor=vec4(finish(c,vPos,.92*mix(1.,.72,bed*B.y),sm,snow),1.);
  #include <colorspace_fragment>
 }`
export function soil(parent, u, shade) {
  // A square lattice eased onto the superellipse keeps cells even.
  const nx = 108,
    nz = 96,
    p = [],
    n = [],
    g = [],
    index = [],
    at = (i, j) => {
      const s = (i / nx) * 2 - 1,
        t = (j / nz) * 2 - 1,
        m = Math.max(Math.abs(s), Math.abs(t)),
        l = (Math.abs(s) ** plot.n + Math.abs(t) ** plot.n) ** (1 / plot.n),
        k = l ? m / l : 0
      return [plot.x + plot.a * s * mix(1, k, m ** 0.7), plot.z + plot.b * t * mix(1, k, m ** 0.7), m]
    }
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const [x, z, m] = at(i, j),
        rim = m > 0.9999,
        y = rim ? -0.12 : rise(x, z),
        e = 0.12
      const dx = rim ? 0 : (rise(x + e, z) - rise(x - e, z)) / (2 * e),
        dz = rim ? 0 : (rise(x, z + e) - rise(x, z - e)) / (2 * e),
        l = Math.hypot(dx, 1, dz)
      p.push(x, G + y, z)
      n.push(-dx / l, 1 / l, -dz / l)
      g.push(bedAt(x, z), metric(x, z), shade(x, z), 0)
      if (i && j) {
        const v = j * (nx + 1) + i
        index.push(v - nx - 2, v - 1, v, v - nx - 2, v, v - nx - 1)
      }
    }
  const geo = new T.BufferGeometry(),
    f = (k, a, q) => geo.setAttribute(k, new T.Float32BufferAttribute(a, q))
  f('position', p, 3)
  f('normal', n, 3)
  f('ground', g, 4)
  geo.setIndex(index)
  geo.computeBoundingSphere()
  const rows = [...solidRows.slice(0, 6), leafRows[0]],
    paint = painted(u, rows, body, fragment, T.FrontSide)
  // Second line of defence at grazing angles; the geometry already separates.
  paint.polygonOffset = true
  paint.polygonOffsetFactor = -1
  paint.polygonOffsetUnits = -4
  return mesh(parent, geo, paint, '菜园·种植土', false)
}
