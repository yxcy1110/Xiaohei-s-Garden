// Spring on the fruit tree: small clusters of five-petalled blossom along
// the bare ends of the twigs, open before the leaves are grown. Drawn only
// while leafAge.z (spring) is above zero.
import { mobile } from '#game/mobile.mjs'
import { painted, mesh, instanced, ramp, around, v, tau } from './willow-kit.mjs'
const petals = ramp(['#c98a92', '#e2a9ac', '#f0c6c3', '#f8dcd6', '#fdeee7', '#fffaf3'])
const body = `
 attribute vec3 guide; // across -1..1, along the petal, petal number (-1 heart)
 attribute vec4 seat,face; // place + size, normal + seed
 varying vec4 vPetal;
 void place(out vec3 p,out vec3 n){
  vec3 N=normalize(face.xyz),A=normalize(cross(N,abs(N.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))),B=cross(N,A);
  float seed=face.w,open=smoothstep(seed*.55,seed*.55+.45,leafAge.z);
  float a=guide.z*1.2566+seed*6.2832+.18*sin(guide.z*7.+seed*30.),t=guide.y;
  // Buds open from a cup into a shallow dish.
  float lift=mix(1.35,.34+.22*sin(seed*50.+guide.z*2.),open);
  vec3 D=A*cos(a)+B*sin(a),W=B*cos(a)-A*sin(a);
  float wide=.50*sin(3.1416*pow(t,.74)*.86)*step(0.,guide.z);
  vec3 q=(D*cos(lift)+N*sin(lift))*t+W*guide.x*wide+N*(.16*t*t-.10*guide.x*guide.x*t);
  if(guide.z<0.)q=(A*guide.x+B*(guide.y*2.-1.))*.17+N*.10;
  float g=windStrength(seat.xz),w=groundWind.w;
  p=seat.xyz+q*seat.w*open${mobile ? '*spared(seat.xyz,seed)' : ''}+breeze(seat.xyz)+g*.07*vec3(sin(w*2.3+seed*20.),0.,cos(w*1.9+seed*31.));
  n=normalize(guide.z<0.?N:N*cos(lift)-D*sin(lift)+W*guide.x*.3);
  vPetal=vec4(guide,seed);
 }`
const fragment = `
 varying vec4 vPetal;
 void main(){
  float u=vPetal.x,t=vPetal.y,seed=vPetal.w,sm=getShadowMask();
  clearSight(vPos,vec2(u,t),seed);
  vec3 n=normalize(vNor);
  float ndl=dot(n,sunVector),wash=noise2d(vec2(u*1.7+seed*40.,t*2.6+seed*13.));
  float tone=.60+.20*ndl-.16*(1.-sm)+.26*(wash-.5)-.34*(1.-smoothstep(0.,.42,t));
  tone-=.10*smoothstep(.72,1.,abs(u))+.16*(1.-seed)*step(.7,seed);
  vec3 c=dye(tone);
  // Rose at the foot of a petal, a green-gold heart with dark anthers.
  c=mix(c,vec3(.70,.26,.32),.34*(1.-smoothstep(.02,.38,t)));
  if(vPetal.z<0.)c=mix(vec3(.62,.60,.16),vec3(.86,.62,.14),step(.5,noise2d(vec2(u,t*2.)*7.+seed*9.)));
  gl_FragColor=vec4(finish(c,vPos,-1.,sm),1.);
  #include <colorspace_fragment>
 }`
function flower() {
  const position = [],
    guide = [],
    index = [],
    put = (u, t, k) => {
      position.push(0, 0, 0)
      guide.push(u, t, k)
      return guide.length / 3 - 1
    }
  for (let k = 0; k < 5; k++) {
    if (mobile) {
      const [foot, a, b, tip] = [put(0, 0.04, k), put(-1, 0.6, k), put(1, 0.6, k), put(0, 1, k)]
      index.push(foot, b, a, a, b, tip)
      continue
    }
    const foot = put(0, 0.04, k),
      a = [put(-1, 0.42, k), put(1, 0.42, k)],
      b = [put(-1, 0.8, k), put(1, 0.8, k)],
      tip = put(0, 1, k)
    index.push(foot, a[1], a[0], a[0], a[1], b[1], a[0], b[1], b[0], b[0], b[1], tip)
  }
  const h = [put(-1, 0, -1), put(1, 0, -1), put(1, 1, -1), put(-1, 1, -1)]
  index.push(h[0], h[1], h[2], h[0], h[2], h[3])
  return { template: { position: [3, position], guide: [3, guide] }, index }
}
// knots: { p, axis, from, full }, one per whorl of leaves.
export function blossoms(u, base, knots, name, sphere, r) {
  const seat = [],
    face = []
  for (const { p, axis, from, full } of knots) {
    const n = full ? 21 : 9
    for (let i = 0; i < n; i++) {
      const tip = i < n * 0.55,
        d = around(axis, r(tau), r(-0.35, 0.9)),
        q = tip
          ? p.clone().addScaledVector(d, r(0.35, 1.7))
          : from.clone().lerp(p, r(0.1, 0.95)).addScaledVector(d, r(0.25, 0.6))
      d.addScaledVector(axis, 0.5)
        .add(v(0, 0.15, 0))
        .normalize()
      seat.push(q.x, q.y, q.z, r(0.56, 0.86))
      face.push(d.x, d.y, d.z, r())
    }
  }
  const { template, index } = flower(),
    m = mesh(
      instanced(template, index, { seat: [4, seat], face: [4, face] }),
      painted(u, base, { hue: petals }, body, fragment, { fold: true }),
      name,
      sphere,
      0.5
    )
  m.visible = false
  return m
}
