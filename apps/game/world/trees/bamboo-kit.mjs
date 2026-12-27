// Parts of the bamboo grove: jointed canes, fans of hanging leaves, broad
// leaf rosettes and the shaded heart of a shrub. Light, weather, snow and
// the sight line to the kitten come from willow-kit, so every tree of the
// courtyard is painted with the same brush.
import * as T from '#three/three.module.js'
import { mobile } from '#game/mobile.mjs'
import { ballOf, cuts } from './grain.mjs'
import { painted, ramp, instanced, mesh, mix, clamp, v, tau } from './willow-kit.mjs'
import { strokes } from './wash.mjs'
// The instances of one mesh on a phone, by the part of the hedge they are in.
const shared = (n, part) => {
  const out = []
  for (let i = 0; i < n; i++) (out[part?.[i] ?? 0] ??= []).push(i)
  return out.filter(Boolean)
}
const picked = (a, n, order) => [n, order.flatMap(i => a.slice(i * n, i * n + n))]
export const colours = {
  leaf: {
    hue: ramp(['#28502d', '#437836', '#6fa03c', '#a3c045', '#d6da53', '#f3ec84']),
    fall: ramp(['#2b4f2d', '#4a7535', '#7a973b', '#aab545', '#d8cd55', '#f2e384']),
    dry: ramp(['#264838', '#3d6845', '#628850', '#90a65f', '#bdc67f', '#dedda8'])
  },
  cane: { hue: ramp(['#2c4a24', '#44692c', '#6b8e38', '#97ad48', '#c3c765', '#e6df94']) },
  shrub: {
    hue: ramp(['#1f3f26', '#2f5a2e', '#487637', '#6f9540', '#a0b44a', '#ccd06a']),
    fall: ramp(['#213c25', '#35552c', '#526f35', '#7b8b3d', '#aba44a', '#d2c268']),
    dry: ramp(['#1b3630', '#2a4b3b', '#40654a', '#5f8159', '#8aa273', '#b6c199'])
  }
}
// ---- jointed canes ---------------------------------------------------
const caneBody = `
 attribute vec4 cane; // round 0..1, joints passed, seed, tone
 varying vec4 vCane;
 void place(out vec3 p,out vec3 n){p=position+breeze(position);n=normal;vCane=cane;}`
const caneFragment = `
 varying vec4 vCane;
 void main(){
  clearSight(vPos,vCane.z);
  vec3 n=normalize(vNor),eye=normalize(cameraPosition-vPos);
  if(isOrthographic)eye=normalize(vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]));
  float ndl=dot(n,sunVector),sm=getShadowMask(),seed=vCane.z*37.;
  float run=vCane.y,f=fract(run),fw=fwidth(run),near=1.-smoothstep(.02,.22,fw);
  // Mirrored round the stem, so the fibres meet where the skin closes.
  float side=abs(vCane.x-.5);
  float fibre=noise2d(vec2(side*46.+seed,run*.7)),wash=noise2d(vec2(side*5.+seed,run*1.3-seed));
  float tone=vCane.w+.34*(ndl-.35)-.14*(1.-sm)+.14*(wash-.5)+.12*(fibre-.5)*near;
  tone-=.24*pow(1.-abs(dot(n,eye)),2.4);
  // Each joint: a pale waxy band below, a thin dark scar, a shaded foot above.
  float bloom=smoothstep(.80,.95,f)*(1.-smoothstep(.962,.985,f));
  float scar=1.-smoothstep(.010,.030+fw,min(f,1.-f));
  tone+=.17*bloom*(.4+.6*near)-.27*scar*(1.-smoothstep(.2,.6,fw));
  tone-=.10*(1.-smoothstep(.03,.34,f));
  vec3 c=dye(tone);
  // Old canes turn straw coloured in patches.
  float age=smoothstep(.55,.95,vCane.z)*smoothstep(.42,.7,noise2d(vec2(side*3.+seed*2.,run*.45)));
  c=mix(c,vec3(.50,.40,.13)*(.45+.8*clamp(tone,0.,1.)),age*.5);
  gl_FragColor=vec4(finish(c,vPos,n.y-.12,sm),1.);
  #include <colorspace_fragment>
 }`
export class Canes {
  constructor() {
    this.p = []
    this.n = []
    this.c = []
    this.i = []
  }
  // rings: {p,d,r,run}. One skin through all of them.
  skin(rings, segs, seed, tone) {
    const start = this.p.length / 3,
      axis = v(1, 0, 0.13),
      w = v()
    rings.forEach(({ p, d, r, run }, j) => {
      axis.addScaledVector(d, -axis.dot(d)).normalize()
      w.crossVectors(d, axis)
      for (let s = 0; s <= segs; s++) {
        const a = ((s % segs) / segs) * tau,
          x = Math.cos(a),
          y = Math.sin(a),
          n = [axis.x * x + w.x * y, axis.y * x + w.y * y, axis.z * x + w.z * y]
        this.n.push(...n)
        this.p.push(p.x + n[0] * r, p.y + n[1] * r, p.z + n[2] * r)
        this.c.push(s / segs, run, seed, tone)
        if (j && s) {
          const e = start + j * (segs + 1) + s
          this.i.push(e - segs - 2, e - segs - 1, e, e - segs - 2, e, e - 1)
        }
      }
    })
  }
  // A cane along a curve. Returns the joints, where the branches leave.
  // The bands of a joint are painted by run, so one ring there is enough for
  // a phone. Joints and branches are the same.
  culm(curve, R, seed, tone, segs = mobile ? 5 : 7) {
    const len = curve.getLength(),
      at = (l, r, run) => {
        const t = clamp(l / len, 0, 1)
        return { p: curve.getPointAt(t), d: curve.getTangentAt(t), r, run }
      }
    const thick = l => R * (1 - 0.66 * (l / len) ** 1.7),
      rings = [at(0, R * 1.05, 0.3)],
      joints = []
    let l = 0.9,
      k = 1
    while (l < len - 0.9) {
      const r = thick(l),
        step =
          mix(1.6, 3.1, clamp(k / 5, 0, 1)) *
          (1 - (0.32 * l) / len) *
          (0.92 + 0.16 * ((seed * 7.3 + k * 0.618) % 1))
      if (mobile) rings.push(at(l, r * 1.08, k))
      else rings.push(at(l - 0.17, r * 0.98, k - 0.055), at(l, r * 1.15, k), at(l + 0.14, r * 0.96, k + 0.05))
      joints.push(l / len)
      l += step
      k++
    }
    rings.push(at(len, 0.06, k - 0.1))
    this.skin(rings, segs, seed, tone)
    return joints
  }
  twig(curve, r0, r1, seed, tone, rows = mobile ? 2 : 4) {
    const rings = []
    for (let j = 0; j <= rows; j++) {
      const t = j / rows
      rings.push({ p: curve.getPoint(t), d: curve.getTangent(t), r: mix(r0, r1, t), run: 0.4 + 2.9 * t })
    }
    this.skin(rings, 3, seed, tone)
  }
  get triangles() {
    return this.i.length / 3
  }
  mesh(u, base, name, sphere) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3))
    g.setAttribute('cane', new T.Float32BufferAttribute(this.c, 4))
    g.setIndex(this.i)
    return mesh(g, painted(u, base, colours.cane, caneBody, caneFragment), name, sphere)
  }
}
// ---- fans of leaves --------------------------------------------------
// One instance carries a whole fan. The leaves leave a short twig, spread in
// its plane and are then bent down by their own weight, whatever way it points.
// cutAt: points per unit where the leaves turn coarse and the fans thin out.
const cutAt = broad => (broad ? [18, 13, 11] : [18, 13, 10])
const fanBody = broad => `
 attribute vec4 leaf; // across, along, turn in the fan, lift out of it
 attribute vec3 spec; // size (twig below zero), seed, place back along the twig
 attribute vec4 seat,aim,look; // place+length, direction+tone, seed+sag+twig+half width
 varying vec4 vLeaf;
 void place(out vec3 p,out vec3 n){
  float t=leaf.y,q=look.x*6.2832,g=windStrength(seat.xz),w=groundWind.w;
  vec3 A=normalize(aim.xyz);${
    mobile
      ? `
  // position.x: where this corner of the leaf lies in its coarse cut.
  vec3 grain=grainOf(seat.xyz,look.x,vec3(${cutAt(broad)
    .map(x => x.toFixed(1))
    .join()}));
  float own=grain.y*spared(seat.xyz+A*look.z,look.x+spec.y*.61,seat.w*.8);t=mix(t,position.x,grain.x);`
      : ''
  }
  A=normalize(A+g*vec3(groundWind.x,-.3,groundWind.y)*(.05+${broad ? '.03' : '.055'}*sin(w*1.7+q)));
  vec3 S=normalize(vec3(A.z,0.,-A.x)+.02*vec3(cos(q),0.,sin(q)));
  S=normalize(S-A*dot(S,A));
  vec3 N=cross(A,S),o=seat.xyz+breeze(seat.xyz);
  if(spec.x<0.){
   p=o+A*look.z*t+S*leaf.x*.075*(1.-.5*t)${mobile ? '*own' : ''};n=N;vLeaf=vec4(leaf.x,.3,look.x,aim.w-.14);
  }else{
   float m=look.x>.5?-1.:1.,tremble=g*${broad ? '.05' : '.11'}*sin(w*2.9+spec.y*40.+q*3.);
   float turn=m*leaf.z+.2*sin(q*3.+spec.y*23.)+tremble*.5,lift=leaf.w+.16*sin(q*5.+spec.y*17.)+tremble;
   vec3 D=(A*cos(turn)+S*sin(turn))*cos(lift)+N*sin(lift);
   float len=seat.w*spec.x*(.87+.26*fract(look.x*7.3+spec.y*3.1))${mobile ? '*own' : ''};
   // Lying snow and rain weigh every spray down.
   float sag=look.y*(.75+.5*spec.y)*(1.-.5*max(0.,-D.y))+${broad ? '.12' : '.34'}*climateState.y+${broad ? '.05' : '.13'}*climateState.x*(1.-climateState.y);
   vec3 G=normalize(vec3(groundWind.x*g*.22,-1.,groundWind.y*g*.22));
   p=o+A*look.z*(1.-spec.z)+len*(D*(t-.2*sag*t*t)+G*sag*.5*t*t);
   vec3 R=normalize(D*(1.-.4*sag*t)+G*sag*t),W=cross(N,D);
   W=normalize(W-R*dot(W,R)+vec3(1e-5));
   vec3 F=cross(R,W);
   float roll=(spec.y-.5)*${broad ? '.5' : '1.0'}+tremble;
   vec3 X=W*cos(roll)+F*sin(roll),Y=F*cos(roll)-W*sin(roll);
   p+=X*leaf.x*len*look.w*sin(3.1416*pow(t,${broad ? '.80' : '.64'}))${mobile ? '*grain.z*mix(1.07,1.2,grain.x)' : ''};
   n=normalize(Y-X*leaf.x*.42+vec3(0.,.22,0.));
   vLeaf=vec4(leaf.x,t,spec.y*.61+look.x,aim.w);
  }
 }`
const bladeFragment = `
 varying vec4 vLeaf;
 void main(){
  float u=vLeaf.x,t=vLeaf.y,seed=vLeaf.z*53.,au=abs(u);
  clearSight(vPos,vec2(u,t),vLeaf.z);
  float fw=max(fwidth(u),fwidth(t)*2.),near=1.-smoothstep(.06,.6,fw);
  vec3 n=normalize(vNor);
  float ndl=dot(n,sunVector),sm=getShadowMask();
  float tone=vLeaf.w+.17*(ndl-.5)-.13*(1.-sm)+.15*underglow(vPos,n,ndl);
  // Green where the leaves meet, gold towards the hanging tip.
  tone+=.20*(smoothstep(.02,.60,t)-.66);
  ${strokes('vec2(u*1.1+seed,t*2.6-seed)', 'vec2(u*7.+seed*3.,t*1.3+seed)')}
  tone+=near*(.15*(pool-.5)+.10*(hair-.5));
  tone+=.05*sign(u)*smoothstep(0.,.14,au)-near*.15*smoothstep(.66,1.,au);
  tone+=(1.-smoothstep(.02,.07+fw,au))*(.10*near+.02)*(1.-.5*t);
  // Long veins run beside the rib; they only show from close by.
  float line=abs(fract(au*5.)-.5);
  tone-=near*near*.05*(1.-smoothstep(.04,.12+fwidth(au)*5.,line))*(1.-smoothstep(.8,1.,au));
  vec3 c=dye(tone);
  c=mix(c,vec3(.42,.29,.10)*(.6+.6*clamp(tone,0.,1.)),near*.6*smoothstep(.92,1.,t)*step(.55,fract(vLeaf.z*9.7)));
  vec3 eye=normalize(cameraPosition-vPos);
  float through=isOrthographic?0.:pow(clamp(.5-.5*dot(eye,sunVector),0.,1.),3.);
  c*=1.+through*sm*lightLevel*vec3(.32,.44,.10);
  c=damp(c,vPos,n,vec2(u,t),seed,near,sm);
  gl_FragColor=vec4(finish(c,vPos,.58*abs(n.y)+.42*(vLeaf.w-.5)+.14*(pool-.5),sm),1.);
  #include <colorspace_fragment>
 }`
const broadFragment = `
 varying vec4 vLeaf;
 void main(){
  float u=vLeaf.x,t=vLeaf.y,seed=vLeaf.z*61.,au=abs(u);
  clearSight(vPos,vec2(u,t),vLeaf.z);
  float fw=max(fwidth(u),fwidth(t)*1.6),near=1.-smoothstep(.05,.45,fw);
  vec3 n=normalize(vNor);
  float ndl=dot(n,sunVector),sm=getShadowMask();
  float tone=vLeaf.w+.20*(ndl-.5)-.14*(1.-sm)+.13*underglow(vPos,n,ndl);
  ${strokes('vec2(u*1.3+seed,t*2.1-seed)', 'vec2(u*8.+seed*3.,t*1.9+seed)')}
  tone+=near*(.16*(pool-.5)+.11*(hair-.5))+.035*sign(u)*smoothstep(0.,.12,au);
  tone-=near*.16*smoothstep(.66,1.,au)+.17*(1.-smoothstep(0.,.4,t));
  tone+=(1.-smoothstep(.02,.08+fw,au))*(.07*near+.02)*(1.-.5*t);
  float side=abs(fract(t*6.-au*1.3+.1*pool)-.5);
  tone+=near*near*.05*(.4+hair)*(1.-smoothstep(.01,.08+fwidth(t)*6.,side))*smoothstep(.05,.2,au)*(1.-smoothstep(.75,.98,au));
  vec3 c=dye(tone);
  float gloss=smoothstep(.54,.80,noise2d(vec2(u*2.4+seed,t*3.2+seed*2.)))*smoothstep(.3,.9,ndl)*sm;
  c+=vec3(.06,.075,.035)*gloss*near*(1.-climateState.y)*(1.-smoothstep(.55,.9,au));
  c=damp(c,vPos,n,vec2(u,t),seed,near,sm);
  gl_FragColor=vec4(finish(c,vPos,.62*abs(n.y)+.40*(vLeaf.w-.42)+.14*(pool-.5),sm),1.);
  #include <colorspace_fragment>
 }`
// leaves: [turn, lift, size, place back along the twig]. twig: its pieces.
// fold: where the coarse cut of a leaf has its only pair of corners.
function fan(leaves, steps, twig, fold = 0) {
  const leaf = [],
    spec = [],
    index = []
  if (twig)
    for (let j = 0; j <= twig; j++)
      for (const u of [-1, 1]) {
        leaf.push(u, j / twig, 0, 0)
        spec.push(-1, 0.5, 0)
        if (j && u > 0) {
          const k = j * 2
          index.push(k - 2, k - 1, k, k - 1, k + 1, k)
        }
      }
  leaves.forEach(([turn, lift, size, at], i) => {
    const k = leaf.length / 4,
      seed = (0.21 + i * 0.618034) % 1,
      put = (u, t) => {
        leaf.push(u, t, turn, lift)
        spec.push(size, seed, at)
      }
    put(0, 0)
    for (const t of steps) {
      put(-1, t)
      put(1, t)
    }
    put(0, 1)
    index.push(k, k + 1, k + 2)
    for (let q = 1; q <= steps.length; q++) {
      const e = k + q * 2
      index.push(e - 1, e + 1, e)
      if (q < steps.length) index.push(e, e + 1, e + 2)
    }
  })
  const position = new Array((leaf.length / 4) * 3).fill(0)
  if (fold)
    for (let i = 0; i < leaf.length / 4; i++) {
      const t = leaf[i * 4 + 1]
      position[i * 3] = spec[i * 3] < 0 || t === 0 || t === 1 ? t : fold
    }
  return {
    template: { position: [3, position], leaf: [4, leaf], spec: [3, spec] },
    index
  }
}
// Two cuts for a phone: hexagons, and diamonds from further away.
const pairOf = (leaves, steps, fold, twig) =>
  cuts(fan(leaves, steps, twig, fold), fan(leaves, [fold], twig, fold))
// Nine leaves in the painted, palm-like star of a bamboo twig.
const nine = [
    [0, 0.1, 1, 0],
    [0.44, -0.06, 0.98, 0.04],
    [-0.47, 0.04, 0.95, 0.1],
    [0.93, 0.12, 0.9, 0.26],
    [-0.98, -0.1, 0.92, 0.34],
    [1.46, -0.04, 0.8, 0.52],
    [-1.52, 0.1, 0.78, 0.62],
    [2.05, 0.16, 0.62, 0.8],
    [-2.15, -0.05, 0.58, 0.92]
  ],
  star = mobile ? pairOf(nine, [0.16, 0.55], 0.36, 1) : fan(nine, [0.1, 0.3, 0.56, 0.8], 2)
const five = [
    [0, 0.3, 1, 0],
    [1.26, 0.44, 0.92, 0.2],
    [-1.22, 0.36, 0.96, 0.2],
    [2.5, 0.52, 0.86, 0.4],
    [-2.55, 0.42, 0.9, 0.4]
  ],
  rosette = mobile ? pairOf(five, [0.28, 0.66], 0.45, 0) : fan(five, [0.2, 0.5, 0.8], 0)
export class Fans {
  constructor(broad = false) {
    this.broad = broad
    this.shape = broad ? rosette : star
    this.seat = []
    this.aim = []
    this.look = []
  }
  add(p, d, size, tone, seed, { sag = 0.8, twig = 1.4, wide = 0.088 } = {}) {
    this.seat.push(p.x, p.y, p.z, size)
    this.aim.push(d.x, d.y, d.z, tone)
    this.look.push(seed, sag, twig, wide)
  }
  get count() {
    return this.seat.length / 4
  }
  // `most` is a hard ceiling. What is listed first survives; the kept part is
  // then shuffled, so a shadow may draw the first share of it alone.
  // part (phones only): the stretch of the hedge each fan belongs to. Every
  // stretch is a mesh with bounds of its own, all of them with one paint.
  mesh(u, base, name, sphere, r, most, shade, part) {
    if (mobile) return this.stretches(u, base, name, most, shade, part)
    const n = Math.min(this.count, most),
      order = Array.from({ length: n }, (_, i) => i)
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
    const pick = a => [4, order.flatMap(i => a.slice(i * 4, i * 4 + 4))]
    const g = instanced(this.shape.template, this.shape.index, {
      seat: pick(this.seat),
      aim: pick(this.aim),
      look: pick(this.look)
    })
    return mesh(
      g,
      painted(
        u,
        base,
        this.broad ? colours.shrub : colours.leaf,
        fanBody(this.broad),
        this.broad ? broadFragment : bladeFragment
      ),
      name,
      sphere,
      shade
    )
  }
  stretches(u, base, name, most, shade, part) {
    const { broad, look } = this,
      { template, index, ranges } = this.shape,
      paint = painted(
        u,
        base,
        broad ? colours.shrub : colours.leaf,
        fanBody(broad),
        broad ? broadFragment : bladeFragment,
        { fold: true, shade: 1.3 }
      )
    return shared(Math.min(this.count, most), part).map(list => {
      // Every fan has a random number already: they thin out in its order.
      const order = list.sort((a, b) => look[a * 4] - look[b * 4]),
        seat = picked(this.seat, 4, order)
      return mesh(
        instanced(template, index, {
          seat,
          aim: picked(this.aim, 4, order),
          look: picked(look, 4, order)
        }),
        paint,
        name,
        ballOf(seat[1], broad ? 4.5 : 10),
        shade * 0.7,
        { ranges, cut: cutAt(broad), ranks: order.map(i => look[i * 4]) }
      )
    })
  }
}
// ---- heart of a shrub ------------------------------------------------
// A dark, lumpy ball under the rosettes closes the gaps between them.
const heartBody = `
 attribute vec4 seat; // centre + radius
 attribute vec2 look; // tone, seed
 varying vec2 vLook;
 void place(out vec3 p,out vec3 n){
  float q=look.y*6.2832,k=1.+.10*sin(position.x*5.+q)*cos(position.z*4.+position.y*3.-q);
  p=seat.xyz+position*seat.w*k${mobile ? '*spared(seat.xyz,look.y)' : ''}+breeze(seat.xyz);n=normal;vLook=look;
 }`
// Twenty faces and twelve corners, a little larger than the ball it replaces.
function lump() {
  const s = new T.IcosahedronGeometry(1, 0),
    { array } = s.attributes.position,
    corners = [],
    index = [],
    found = new Map()
  for (let i = 0; i < array.length; i += 3) {
    const p = [array[i], array[i + 1], array[i + 2]],
      id = p.map(x => x.toFixed(3)).join()
    if (!found.has(id)) {
      found.set(id, corners.length / 3)
      corners.push(...p)
    }
    index.push(found.get(id))
  }
  s.dispose()
  return {
    template: { position: [3, corners.map(x => x * 1.1)], normal: [3, corners] },
    index
  }
}
const heartFragment = `
 varying vec2 vLook;
 void main(){
  clearSight(vPos,vLook.y);
  vec3 n=normalize(vNor);
  float ndl=dot(n,sunVector),sm=getShadowMask();
  float a=noise2d(vec2(vPos.x+vPos.y*.6,vPos.z-vPos.y*.5)*1.7+vLook.y*9.),b=noise2d(vec2(vPos.x-vPos.z,vPos.y*1.4)*2.6);
  float tone=vLook.x+.18*ndl-.12*(1.-sm)+.22*(smoothstep(.3,.7,a)-.5)+.14*(b-.5);
  gl_FragColor=vec4(finish(dye(tone),vPos,n.y*.7-.12,sm),1.);
  #include <colorspace_fragment>
 }`
export class Hearts {
  constructor() {
    this.seat = []
    this.look = []
  }
  add(p, r, tone, seed) {
    this.seat.push(p.x, p.y, p.z, r)
    this.look.push(tone, seed)
  }
  mesh(u, base, name, sphere) {
    if (mobile) {
      const { template, index } = lump(),
        rows = { seat: [4, this.seat], look: [2, this.look] }
      return mesh(
        instanced(template, index, rows),
        painted(u, base, colours.shrub, heartBody, heartFragment, { fold: true }),
        name,
        sphere
      )
    }
    const s = new T.SphereGeometry(1, 8, 5),
      pick = q => [3, Array.from(q.array)]
    const g = instanced(
      { position: pick(s.attributes.position), normal: pick(s.attributes.normal) },
      Array.from(s.index.array),
      { seat: [4, this.seat], look: [2, this.look] }
    )
    s.dispose()
    return mesh(g, painted(u, base, colours.shrub, heartBody, heartFragment), name, sphere)
  }
}
