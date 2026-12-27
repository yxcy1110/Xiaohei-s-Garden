// The fruit tree at the corner of the house: whorls of broad, glossy leaves
// round clusters of small orange fruit. It leans away from the wall.
import * as T from '#three/three.module.js'
import { mobile } from '#game/mobile.mjs'
import { cuts, foldable, measure, pointsWithin } from './grain.mjs'
import {
  Wood,
  Leaves,
  blade,
  dice,
  placer,
  project,
  instanced,
  mesh,
  painted,
  leafPaint,
  ramp,
  around,
  v,
  tau
} from './willow-kit.mjs'
import { snowRidges, Heaps } from './snow-kit.mjs'
import { hang } from './fruit-seats.mjs'
import { blossoms } from './blossom.mjs'
import { K } from '#game/world/terrain/units.mjs'
const hue = ramp(['#2a3925', '#3d5433', '#567343', '#75924a', '#b2be50', '#e0dd70'])
const fall = ramp(['#2f3319', '#4d5424', '#74752c', '#a08a2e', '#cfa838', '#ecca58'])
const bud = ramp(['#4c5a2a', '#6f8436', '#94a845', '#b9c65c', '#d8dd7e', '#eeeea6'])
const dry = ramp(['#33271a', '#4f3a22', '#70522c', '#92703c', '#b39152', '#cfb27a'])
// A few curled leaves and less than half of the fruit see the snow.
const stays = 0.05
const peel = ramp(['#8d3f10', '#bd5c14', '#e07f1c', '#f59a26', '#ffb63e', '#ffd77c'])
const outline = [
    [0, 0],
    [0.12, 0.055],
    [0.26, 0.125],
    [0.41, 0.187],
    [0.56, 0.222],
    [0.7, 0.222],
    [0.82, 0.182],
    [0.92, 0.105],
    [1, 0]
  ],
  // The same leaf in three pieces, for a phone. See grain.mjs for the sizes.
  plain = [
    [0, 0],
    [0.38, 0.186],
    [0.76, 0.224],
    [1, 0]
  ],
  cut = [10, 6.5, 11]
function broadLeaf(shape = outline, skin = blade) {
  const rows = []
  for (const [t, w] of shape)
    rows.push(
      [-1, 0, 1].map(u => [
        u * w,
        t,
        0.05 * Math.sin(Math.PI * t) * (Math.abs(u) * 1.5 - 0.4) +
          0.13 * Math.sin(Math.PI * Math.min(1, t * 1.1)) -
          0.17 * t * t,
        u,
        t,
        0
      ])
    )
  return skin([rows])
}
// A round fruit. The coarse one is for a crown across the yard; whatever lies
// in the grass near the kitten is always drawn with the full one.
function orb(...sizes) {
  return cuts(
    ...sizes.map(([w, h, swell = 1]) => {
      const s = new T.SphereGeometry(1, w, h),
        pick = (q, k = 1) => [3, Array.from(q.array, x => x * k)],
        out = {
          template: { position: pick(s.attributes.position, swell), normal: pick(s.attributes.normal) },
          index: Array.from(s.index.array)
        }
      s.dispose()
      return out
    })
  )
}
function roundFruit(m, ranges, crown) {
  const g = m.geometry,
    { trip } = g.attributes
  let seen = -1,
    fallen = false
  const { onBeforeRender, onBeforeShadow } = m
  m.onBeforeRender = (renderer, scene, camera) => {
    onBeforeRender()
    measure(renderer)
    if (seen !== trip.version) {
      seen = trip.version
      fallen = false
      for (let i = 0; i < trip.count && !fallen; i++) fallen = trip.getW(i) > 0
    }
    // The ball of the crown, not the wide one that also holds the windfalls.
    const near = fallen || pointsWithin(camera, crown) > 8.5
    g.setDrawRange(...ranges[near ? 0 : 1])
  }
  m.onBeforeShadow = () => {
    onBeforeShadow()
    g.setDrawRange(...ranges[1])
  }
  g.setDrawRange(...ranges[0])
}
const bodies = n => (n * K).toFixed(4)
const fruitBody = `
 attribute vec4 seat; // place + radius
 attribute vec2 look; // tone, seed
 attribute vec4 trip,turn; // off the twig: where and how large; its rolling
 uniform vec3 sightAt;
 uniform vec4 gateAt[2];
 varying vec3 vLocal,vLook; // tone, seed, how far a windfall gives way
 // How much of a subject at b a fruit at a hides, both in view space. Small
 // next to the kitten it hides nothing, wherever it lies. Only a fruit that
 // looms half as large as the body, right before it, is in the way.
 float looming(vec3 a,vec3 b,float r){
  float t=max(.02,a.z/min(-.01,b.z)),large=r/t;
  return smoothstep(${bodies(0.66)},${bodies(0.86)},large)*(1.-smoothstep(${bodies(1.32)},${bodies(1.9)},length(a.xy/t-b.xy)-large));
 }
 // Off the twig it is no foliage any more but a thing the kitten rolls,
 // sniffs and eats. It is judged once, at its centre, and stays in one piece.
 float givesWay(vec3 p,float r){
  if(isOrthographic)return 0.;
  vec3 a=(viewMatrix*vec4(p,1.)).xyz,b=(viewMatrix*vec4(sightAt,1.)).xyz;
  float cut=looming(a,b,r),room=smoothstep(7.,29.,-b.z);
  for(int i=0;i<2;i++)if(gateAt[i].w>.007)
   cut=max(cut,looming(a,(viewMatrix*vec4(gateAt[i].xyz,1.)).xyz,r)*smoothstep(0.,.45,gateAt[i].w));
  // The same room in front of the lens as for every leaf, see sightCut().
  cut=max(cut,1.-smoothstep(1.3+5.8*room,3.4+7.8*room,-a.z));
  return cut*(1.-smoothstep(30.,90.,overlook));
 }
 vec3 rolled(vec3 a){return a+2.*cross(turn.xyz,cross(turn.xyz,a)+turn.w*a);}
 void place(out vec3 p,out vec3 n){
  vLocal=position;vLook=vec3(look,-1.);
  // The same fruit goes on as a windfall. w<0 is the size on the twig.
  if(trip.w>0.){
   vLook.z=givesWay(trip.xyz,seat.w*trip.w);
   p=trip.xyz+rolled(position)*seat.w*trip.w;n=rolled(normal);return;
  }
  float g=windStrength(seat.xz),q=look.y*6.28;
  // In spring the tree flowers; the fruit swells as summer comes.
  float k=onTwig(look.y)*smoothstep(.72,.05,leafAge.z)*-trip.w;
  p=seat.xyz+trip.xyz+position*seat.w*k+breeze(seat.xyz)+letGo(onTwig(look.y),look.y,9.)+g*.07*vec3(sin(groundWind.w*1.9+q),0.,cos(groundWind.w*1.6+q));
  n=normal;
 }`
const fruitFragment = `
 varying vec3 vLocal,vLook;
 void main(){
  if(vLook.z<-.5)clearSight(vPos,vec2(0.,.5-.5*vLocal.y),vLook.y);
  else fadeOut(1.-vLook.z);
  vec3 n=normalize(vNor),eye=normalize(cameraPosition-vPos);
  if(isOrthographic)eye=normalize(vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]));
  float ndl=dot(n,sunVector),sm=getShadowMask(),seed=vLook.y*43.,fw=length(fwidth(vLocal)),near=1.-smoothstep(.05,.3,fw);
  float turn=atan(vLocal.z,vLocal.x);
  float wash=noise2d(vec2(turn*1.4+seed,vLocal.y*1.7)),hair=noise2d(vec2(turn*7.,vLocal.y*2.2+seed));
  float tone=vLook.x+.27*ndl-.13*(1.-sm)+near*(.16*(wash-.5)+.08*(hair-.5));
  tone-=.30*pow(1.-clamp(dot(n,eye),0.,1.),2.4);
  vec3 c=dye(tone);
  // Fine pores, a small green calyx and one round painted highlight.
  vec2 g=vec2(turn*7.,vLocal.y*9.);
  float pore=1.-smoothstep(.05,.2,length(fract(g)-.5+.3*(vec2(hash2d(floor(g)),hash2d(floor(g)+4.))-.5)));
  c*=1.-.15*pore*near*near*step(abs(vLocal.y),.8);
  float star=.36+.12*cos(turn*5.),low=length(vLocal.xz);
  c=mix(c,vec3(.11,.17,.035)*(.7+.6*ndl),step(0.,-vLocal.y)*(1.-smoothstep(star-.05,star+.05,low)));
  float h=dot(n,normalize(sunVector+eye));
  c+=vec3(.36,.27,.12)*smoothstep(.972,.992,h)*sm*lightLevel*(1.-climateState.y);
  c+=vec3(.42,.44,.40)*climateState.x*(1.-climateState.y)*smoothstep(.60,.95,h)*(.3+.7*wash)*.5;
  gl_FragColor=vec4(finish(c,vPos,n.y-.2,sm),1.);
  #include <colorspace_fragment>
 }`
export function fruitTree(u, ground) {
  const X = -16,
    Z = -83,
    Y = ground(X, Z),
    r = dice(55117),
    wood = new Wood(),
    leaves = new Leaves(),
    seat = [],
    look = [],
    knots = [], // where blossom opens in spring
    { pixel, local } = placer(X, Z, Y),
    base = [X, Y, Z, 48]
  const c = (x, y, h = 0) => pixel(155 + x / 4, 115 + y / 4, h)
  // The stem runs on into the left limb as one skin; the others branch off.
  const stem = c(500, 930, 2)
  wood.tube(
    [
      local(-0.2, -1.1),
      c(548, 1372, 0.2),
      c(566, 1290, 0.8),
      c(582, 1200, 1.4),
      c(574, 1090, 2),
      c(545, 990, 2.5),
      stem
    ],
    [2.7, 2.1, 1.8, 1.6, 1.2, 0.9, 0.62],
    { segs: 24, rows: 54, plates: 11, ridge: 0.075, flare: 0.62, lobes: 4, phase: 2, tone: 0.4 }
  )
  wood.roots(
    v(X, 0, Z),
    ground,
    [
      [2.1, 8.4, 0.8, 1.1],
      [3.1, 7.4, 0.72, -0.9],
      [4.3, 6.8, 0.7, 0.8],
      [5.6, 4.6, 0.56, -0.4],
      [1.05, 6.8, 0.68, 0.7]
    ],
    0.4
  )
  const limb = (points, radii, o = {}) => {
    wood.tube(points, radii, { segs: 10, rows: 16, plates: 7, ridge: 0.05, tone: 0.33, phase: r() * 6, ...o })
    return points[points.length - 1]
  }
  // The wall stands at x -12 and the roof reaches y 33. Limbs climb outside
  // the eaves and lean over the tiles only once they are above them.
  const mid = limb(
    [c(556, 1030, 2.2), c(582, 940, 2), c(618, 840, 3), c(600, 700, 3), c(560, 560, 0)],
    [0.92, 0.78, 0.62, 0.46, 0.3]
  )
  const right = limb(
    [
      c(572, 1262, 1),
      c(604, 1186, 1.9),
      c(650, 1092, 4),
      c(690, 1010, 5),
      c(740, 900, 6),
      c(745, 740, 7),
      c(740, 560, 4)
    ],
    [0.6, 1.12, 1.02, 0.86, 0.7, 0.46, 0.2]
  )
  const high = limb(
    [c(743, 660, 6), c(720, 440, 0), c(780, 310, -9), c(850, 195, -17)],
    [0.42, 0.36, 0.28, 0.14]
  )
  const far = limb(
    [c(570, 1075, 2), local(-4.2, 19.5, -3.5), local(-7, 26, -9), local(-6, 32, -14)],
    [0.85, 0.7, 0.5, 0.28]
  )
  const low = limb([stem, c(420, 850, 3), c(320, 800, 3)], [0.56, 0.38, 0.2])
  const heart = local(-3, 27, -4)
  // A whorl: arching leaves round the knot, a small upright set inside, and
  // drooping dark ones below. The fruit sits where the leaves meet.
  function whorl(p, from, size, tone, fruit, full = true) {
    const out = p.clone().sub(heart)
    out.y *= 0.6
    out.normalize()
    const axis = v(0, 1, 0)
        .addScaledVector(out, 0.66)
        .add(v(-0.16, 0, 0.15))
        .normalize(),
      turn = r() * tau
    const bend = from.clone().lerp(p, 0.55).addScaledVector(axis, -1.2)
    wood.tube([from, bend, p.clone().addScaledVector(axis, -0.35)], [0.27, 0.19, 0.1], {
      segs: 5,
      rows: 7,
      plates: 4,
      ridge: 0.02,
      tone: 0.3,
      phase: r() * 6
    })
    knots.push({ p: p.clone(), axis: axis.clone(), from: bend.clone(), tone, full })
    const ring = (n, lift, k, shade, down, shift) => {
      for (let i = 0; i < n; i++) {
        const a = turn + shift + ((i + r(-0.16, 0.16)) / n) * tau,
          d = around(axis, a, lift + r(-0.12, 0.12)),
          q = p.clone().addScaledVector(d, 0.04).addScaledVector(axis, -down)
        const face = axis.clone().addScaledVector(d, -0.12).normalize()
        leaves.add(q, d, face, size * k * r(0.88, 1.1), tone + shade + r(-0.055, 0.055), r())
      }
    }
    ring(full ? 8 : 6, -0.04, 1, 0, 0, 0)
    if (full && fruit < 3) ring(4, 0.5, 0.66, 0.08, -0.12, 0.35)
    ring(full ? 7 : 5, -0.46, 0.92, -0.17, 0.6, 0.4)
    const R = 0.88
    for (let i = 0; i < fruit; i++) {
      const a = turn + (i / Math.max(1, fruit - (fruit > 4 ? 1 : 0))) * tau,
        centre = fruit === 1 || (fruit > 4 && i === fruit - 1)
      const d = around(axis, a, 0.3).multiplyScalar(centre ? 0 : fruit === 2 ? 0.92 : 1.14)
      const q = p
        .clone()
        .add(d)
        .addScaledVector(axis, centre ? 1.25 : 0.62)
      seat.push(q.x, q.y, q.z, R * r(0.92, 1.09))
      look.push(0.43 + 0.25 * (tone - 0.4) + r(-0.05, 0.05), r())
    }
  }
  // x, y in the enlarged cut-out, depth, branch, leaf length, tone, fruit.
  for (const [x, y, h, from, size, tone, fruit] of [
    [850, 150, -18, high, 5.0, 0.68, 0],
    [985, 178, -17, high, 5.1, 0.8, 1],
    [655, 240, -13, high, 4.9, 0.52, 4],
    [845, 272, -10, high, 4.7, 0.47, 4],
    [1022, 335, -7, right, 4.8, 0.8, 1],
    [862, 432, -2, right, 5.1, 0.62, 5],
    [478, 440, -8, mid, 4.8, 0.48, 3],
    [612, 498, 0, mid, 5.0, 0.52, 1],
    [378, 575, -4, mid, 4.9, 0.46, 4],
    [790, 655, 8, right, 5.2, 0.78, 4],
    [620, 742, 8, mid, 5.3, 0.6, 5],
    [178, 742, -1, low, 4.8, 0.42, 0],
    [352, 858, 6, low, 4.8, 0.44, 4],
    [290, 745, 0, low, 4.4, 0.38, 1],
    [470, 770, 5, stem, 4.6, 0.4, 0]
  ])
    whorl(c(x, y, h), from, size, tone, fruit)
  // The rest of the ball. Nothing here reaches the wall below the eaves.
  for (const [a, y, h, from, size, tone, fruit] of [
    [-2, 38, -18, far, 5, 0.55, 3],
    [-9, 33, -16, far, 5, 0.5, 4],
    [-15, 27, -12, far, 4.8, 0.46, 3],
    [5, 39, -20, far, 4.9, 0.56, 2],
    [-5, 29, -22, far, 4.9, 0.44, 4],
    [-13, 22, -16, far, 4.6, 0.38, 2],
    [-10, 31, 4, mid, 4.9, 0.55, 3],
    [-3, 37, 2, mid, 4.9, 0.6, 4],
    [4, 41, -4, high, 4.8, 0.62, 3],
    [-9, 27.5, 11, low, 4.8, 0.48, 4],
    [-14, 25.5, 8, low, 4.6, 0.42, 2],
    [1, 31, 13, right, 4.8, 0.56, 3],
    [-14, 28, -6, low, 4.6, 0.44, 3]
  ])
    whorl(local(a, y, h), from, size, tone, fruit)
  for (let i = 0; i < 34; i++) {
    const a = r() * tau,
      k = Math.sqrt(r()) * 0.92,
      x = -3 + k * 15 * Math.cos(a),
      h = -4 + k * 13 * Math.sin(a)
    const p = local(x, 29 + 0.42 * x - k * 4 + r(-4, 4), h)
    if ((p.x > -17 && p.y < Y + 37) || project(p)[1] > 325) continue
    whorl(p, p.clone().lerp(heart, 0.4), 4.4, r(0.16, 0.3), 0, false)
  }
  const centre = local(-2, 28, -4),
    ball = () => new T.Sphere(centre.clone(), 37),
    { template, index } = broadLeaf(mobile ? plain : outline),
    leaf = mobile ? broadLeaf(plain, strips => foldable(blade, strips, 0.6)) : { template, index }
  const bark = wood.mesh(
    u,
    base,
    '果树 · 树干',
    ball(),
    ramp(['#241d15', '#3b2f1e', '#574428', '#7a5c39', '#a3814f', '#cbaa74'])
  )
  const crown = mesh(
    instanced(leaf.template, leaf.index, leaves.rows(r)),
    leafPaint(u, base, { hue, fall, bud, dry }, false, {
      spring: 0.46,
      keep: stays,
      ...(mobile && { cut })
    }),
    '果树 · 叶',
    ball(),
    0.8,
    { ranges: leaf.ranges, cut }
  )
  // The full skin is a little wider where it has fewer corners.
  const skin = mobile ? orb([10, 7, 1.02], [6, 4, 1.07]) : orb([16, 11]),
    count = look.length / 2,
    harvest = instanced(skin.template, skin.index, {
      seat: [4, seat],
      look: [2, look],
      trip: [4, Array.from({ length: count }, () => [0, 0, 0, -1]).flat()],
      turn: [4, Array.from({ length: count }, () => [0, 0, 0, 1]).flat()]
    })
  // Wide enough for one that rolls off the eaves into the yard.
  const fruits = mesh(
    harvest,
    painted(u, base, { hue: peel }, fruitBody, fruitFragment, { keep: hang }),
    '果树 · 果',
    new T.Sphere(centre.clone(), 66)
  )
  if (mobile) roundFruit(fruits, skin.ranges, ball())
  // Snow sits on the limbs and as a small hat on every fruit that stayed.
  const hats = new Heaps()
  for (let i = 0; i < look.length / 2; i++) {
    const [x, y, z, R] = seat.slice(i * 4, i * 4 + 4),
      s = look[i * 2 + 1]
    if (s < hang) hats.add(x, y + R * 0.98, z, R * 0.86, R * 0.62, 0.9, s / hang, 0.2)
  }
  const snow = [
      snowRidges(u, base, wood, '果树 · 枝雪', ball(), { lead: bark }),
      hats.mesh(u, base, '果树 · 果雪', ball(), bark)
    ],
    flowers = blossoms(u, base, knots, '果树 · 花', ball(), dice(7741))
  return {
    harvest,
    litter: { template, index, colours: { hue, fall, bud, dry }, star: false },
    foliage: [
      [crown, stays],
      [fruits, 1]
    ],
    snow,
    bloom: [flowers],
    meshes: [bark, crown, fruits, flowers, ...snow],
    trunk: { mesh: bark, x: X, y: Y, z: Z, h: 15, r: 2.3 },
    crown: [crown, fruits].map(m => ({ mesh: m, x: centre.x, y: Y, z: centre.z, h: 48, r: 21 })),
    solid: [[X, Z, 2.6]]
  }
}
