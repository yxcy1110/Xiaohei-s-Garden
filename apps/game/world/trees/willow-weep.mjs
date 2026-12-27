// The golden weeping willow. Boughs follow the painting, then the crown is
// closed behind it so the tree stays whole when the view turns around.
import * as T from '#three/three.module.js'
import { mobile } from '#game/mobile.mjs'
import { cuts } from './grain.mjs'
import {
  Wood,
  dice,
  mix,
  clamp,
  placer,
  project,
  painted,
  instanced,
  mesh,
  blade,
  ramp,
  v,
  tau
} from './willow-kit.mjs'
import { snowRidges } from './snow-kit.mjs'
import { strokes } from './wash.mjs'
const hue = ramp(['#33563a', '#4f7a3c', '#7da246', '#adc04e', '#eade58', '#fef58e'])
const fall = ramp(['#4a3a1c', '#7b5a22', '#b17f27', '#d8a42f', '#f1c43c', '#fbe07a'])
// Fresh yellow-green in spring; in winter the bare whips keep their gold.
const bud = ramp(['#4c7a3a', '#6f9c40', '#9dc14c', '#c6db62', '#e6ec84', '#f8f8b4'])
const dry = ramp(['#4d3a20', '#75582a', '#9d7a38', '#bf9a4d', '#d8b76c', '#ead199'])
// Points per unit: where the leaves start to turn into two triangles, where
// they are, and where the crown begins to thin out. See grain.mjs.
const cut = [21, 16, 9],
  gust = mobile ? 'gust' : 'windStrength(root.xz)'
const body = `
 attribute vec4 leaf; // along the strand, turn about it, across, along the leaf
 attribute vec3 spec; // size (stem below zero), seed, opening
 attribute vec4 root,bend,look; // place+drop, heading+reach+lift, tone+width+phase+length
 varying vec4 vLeaf;varying float vRun;${mobile ? '\n float gust; // the wind at the root, looked up once' : ''}
 vec3 strand(float s){
  float x=bend.z*1.0472*(1.-exp(-3.1*s));
  vec3 p=vec3(bend.x*x,bend.w*s-(root.w+bend.w)*pow(max(s,.0001),1.62),bend.y*x);
  float g=${gust},t=groundWind.w,q=s*s*root.w*.04;
  float a=.55+.5*sin(t*1.05+look.z*6.28-s*1.3)+.2*sin(t*2.3+look.z*11.-s*2.6),b=sin(t*1.37+look.z*9.-s*1.9);
  vec2 d=(groundWind.xy*a+vec2(-groundWind.y,groundWind.x)*b*.45)*g*q;
  return p+vec3(d.x,dot(d,d)/(2.*root.w*s+1.),d.y);
 }
 void place(out vec3 p,out vec3 n){
  float s=leaf.x,t=leaf.w;${
    mobile
      ? `
  gust=windStrength(root.xz);
  // position.x: where this corner of the leaf lies in its coarse cut.
  vec3 G=grainOf(root.xyz,look.z,vec3(${cut.map(x => x.toFixed(1)).join()}));t=mix(t,position.x,G.x);`
      : ''
  }
  vec3 at=strand(s),T=normalize(strand(s+.025)-at),B=vec3(-bend.y,0.,bend.x);
  B=normalize(B-T*dot(B,T));vec3 N=cross(B,T);
  p=root.xyz+breeze(root.xyz)+at;${mobile ? 'float own=G.y*spared(p,spec.y+look.z,1.);' : ''}
  if(spec.x<0.){
   // The whip itself; a little stouter once nothing else is left to see.
   p+=B*leaf.z*(.11+.05*(1.-leafAge.x))*(1.-.6*s)${mobile ? '*own*G.z' : ''}+N*.03;n=N;
  }else{
   float seed=fract(spec.y*.754+look.z*3.17),k=onTwig(seed);
   // Spring leaves are short; some of the buds open as yellow catkins.
   float young=mix(1.,.60+.22*fract(seed*7.),leafAge.z);
   float len=look.w*spec.x*young*mix(k,smoothstep(0.,.2,k),leafAge.y)${mobile ? '*own' : ''},g=${gust};
   p+=letGo(k,seed,14.);
   float phi=leaf.y+g*.16*sin(groundWind.w*2.9+spec.y*40.+look.z*17.);
   vec3 O=(B*cos(phi)+N*sin(phi))*spec.z;
   p+=len*(T*(.70*t+.27*t*t)+O*(.68*t-.34*t*t));
   vec3 A=normalize(T*(.70+.54*t)+O*(.68-.68*t));
   vec3 F=(N*cos(phi)-B*sin(phi))*(cos(phi)<0.?-1.:1.);
   F=normalize(F-A*dot(F,A)+.0001);
   p+=cross(A,F)*leaf.z*look.y*spec.x*.42*k*mix(1.,.82,leafAge.z)*sin(3.1416*pow(t,.82))${mobile ? '*own*G.z*mix(1.07,1.2,G.x)' : ''};
   n=normalize(N*.55+F*.7+vec3(0.,.22,0.));
  }
  vLeaf=vec4(leaf.z,t,spec.y+look.z,look.x);vRun=s;
 }`
const fragment = `
 varying vec4 vLeaf;varying float vRun;
 void main(){
  float u=vLeaf.x,t=vLeaf.y,seed=vLeaf.z*53.,au=abs(u);
  clearSight(vPos,vec2(u,t),vLeaf.z);
  float fw=max(fwidth(u),fwidth(t)*2.),near=1.-smoothstep(.06,.6,fw);
  vec3 n=normalize(vNor);
  float ndl=dot(n,sunVector),sm=getShadowMask(),base=vLeaf.w;
  // Light leaves keep their gold to the tip; the ones behind sink to green.
  float tone=base+.15*(ndl-.5)-.12*(1.-sm)+.14*underglow(vPos,n,ndl)-mix(.12,.09,smoothstep(.3,.8,base))*vRun;
  ${strokes('vec2(u*1.1+seed,t*2.3-seed)', 'vec2(u*6.+seed*3.,t*1.7+seed)')}
  tone+=near*(.17*(pool-.5)+.12*(hair-.5));
  tone+=.045*sign(u)*smoothstep(0.,.14,au)-near*.17*smoothstep(.62,1.,au);
  tone+=.16*(smoothstep(.0,.62,t)-.72);
  tone+=(1.-smoothstep(.02,.08+fw,au))*(.11*near+.02)*(1.-.6*t);
  vec3 c=dye(tone);
  // Catkins, open for the few weeks of spring.
  float catkin=leafAge.z*step(.78,fract(vLeaf.z*5.3));
  c=mix(c,vec3(.80,.66,.16)*(.62+.55*clamp(tone,0.,1.)),catkin*.85);
  c=damp(c,vPos,n,vec2(u,t),seed,near,sm);
  vec3 eye=normalize(cameraPosition-vPos);
  float through=isOrthographic?0.:pow(clamp(.5-.5*dot(eye,sunVector),0.,1.),3.);
  c*=1.+through*sm*lightLevel*vec3(.34,.42,.08);
  gl_FragColor=vec4(finish(c,vPos,abs(n.y)*.8,sm),1.);
  #include <colorspace_fragment>
 }`
// A single leaf off the ground: long, narrow, a little keeled.
export function willowLeaf() {
  return blade([
    (mobile
      ? [
          [0, 0],
          [0.3, 0.094],
          [0.68, 0.09],
          [1, 0]
        ]
      : [
          [0, 0],
          [0.1, 0.045],
          [0.28, 0.086],
          [0.5, 0.098],
          [0.72, 0.076],
          [0.89, 0.036],
          [1, 0]
        ]
    ).map(([t, w]) =>
      [-1, 0, 1].map(u => [
        u * w + 0.035 * Math.sin(t * 3.1),
        t,
        0.05 * Math.abs(u) * Math.sin(Math.PI * t) - 0.1 * t * t,
        u,
        t,
        0
      ])
    )
  ])
}
// One feathered strand. Leaves alternate, with a little turn out of plane.
// steps: where a leaf has a pair of corners. fold: where the coarse cut has
// its only one; position is free to say so, the shader builds the strand.
function feather(n, r, stem = 8, steps = [0.15, 0.36, 0.62, 0.85], fold = 0) {
  const leaf = [],
    spec = [],
    index = []
  for (let j = 0; j <= stem; j++)
    for (const u of [-1, 1]) {
      leaf.push((j / stem) * 0.985, 0, u, 0.4)
      spec.push(-1, 0.5, 1)
      if (j && u > 0) {
        const k = j * 2
        index.push(k - 2, k - 1, k, k - 1, k + 1, k)
      }
    }
  for (let i = 0; i <= n; i++) {
    const last = i === n,
      s = last ? 0.965 : 0.012 + 0.945 * (Math.max(0, i + 0.3 * (r() - 0.5)) / n) ** 0.84,
      k = leaf.length / 4
    const turn = last ? 0 : (i % 2 ? Math.PI : 0) + (r() - 0.5) * 1.15,
      size = (0.72 + 0.28 * clamp(s * 4, 0, 1)) * (1 - 0.34 * clamp((s - 0.62) / 0.38, 0, 1)) * r(0.86, 1.13),
      seed = r(),
      open = last ? 0.08 : r(0.84, 1.12)
    const put = (u, t) => {
      leaf.push(s, turn, u, t)
      spec.push(size, seed, open)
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
  }
  const position = new Array((leaf.length / 4) * 3).fill(0)
  if (fold)
    for (let i = 0; i < leaf.length / 4; i++) {
      const t = leaf[i * 4 + 3]
      position[i * 3] = spec[i * 3] < 0 || t === 0 || t === 1 ? t : fold
    }
  return {
    template: { position: [3, position], leaf: [4, leaf], spec: [3, spec] },
    index
  }
}
// The same strand for a phone: four triangles a leaf and four pieces of whip,
// two and three from further away, and the bare whip alone for the winter.
// Every cut rolls the same dice, so each leaf stays where it is.
export function strand(n, seed) {
  const wide = 0.47,
    all = cuts(
      feather(n, dice(seed), 4, [0.3, 0.66], wide),
      feather(n, dice(seed), 3, [wide], wide),
      feather(-1, dice(seed), 6)
    )
  return { ...all, ranges: all.ranges.slice(0, 2), bare: all.ranges[2] }
}
// Lowest pixel of the crown, left to right, as painted: open round the stem.
const hem = [
  [890, 430],
  [925, 532],
  [965, 548],
  [998, 602],
  [1035, 570],
  [1072, 548],
  [1112, 470],
  [1160, 428],
  [1205, 440],
  [1225, 490],
  [1255, 468],
  [1290, 452],
  [1330, 425],
  [1366, 404],
  [1400, 380]
]
const lowest = x => {
  let i = 1
  while (i < hem.length - 1 && hem[i][0] < x) i++
  const [a, b] = hem[i - 1],
    [c, d] = hem[i]
  return b + (d - b) * clamp((x - a) / (c - a), 0, 1)
}
// The bridge deck below the crown; strands above it stop well clear.
const deck = (x, z) =>
  x > -6 && x < 20.6 && z > -32 && z < 40 ? 3 + 12.1 * Math.max(0, 1 - ((z - 4) / 35) ** 2) : -9
export function weeping(u, ground) {
  const X = 45,
    Z = 42,
    Y = ground(X, Z),
    r = dice(41203),
    wood = new Wood(),
    { pixel, local } = placer(X, Z, Y)
  const base = [X, Y, Z, 64],
    c = (x, y, h = 0) => pixel(880 + x / 3, 135 + y / 3, h)
  // Trunk and limbs: a leaning S, forking low on the left and high right.
  const trunk = [
    local(1.3, -1.2),
    pixel(1180, 554),
    pixel(1176, 525, 0.5),
    pixel(1162, 493, 1.5),
    pixel(1148, 462, 2),
    pixel(1153, 434, 1)
  ]
  wood.tube(trunk, [5.0, 4.2, 3.45, 3.0, 2.6, 2.15], {
    segs: 32,
    rows: 50,
    plates: 15,
    ridge: 0.075,
    flare: 0.6,
    lobes: 5,
    phase: 0.6,
    tone: 0.43
  })
  wood.roots(v(X, 0, Z), ground, [
    [0.62, 13.5, 1.75, 1.6],
    [1.55, 10.5, 1.5, -1.4],
    [2.75, 8.5, 1.35, 1.1],
    [3.8, 8.8, 1.4, -1],
    [4.9, 8, 1.25, 1.2],
    [5.75, 10, 1.45, -1.6]
  ])
  const limb = (points, radii, o = {}) => {
    wood.tube(points, radii, {
      segs: 12,
      rows: 18,
      plates: 8,
      ridge: 0.055,
      tone: 0.36,
      phase: r() * 6,
      ...o
    })
    return points[points.length - 1]
  }
  const F = pixel(1152, 441, 1)
  const R1 = limb(
    [F, pixel(1178, 411, 0), pixel(1199, 387, -1), pixel(1212, 352, -3)],
    [2.1, 1.9, 1.55, 1.05]
  )
  const R2 = limb([R1, pixel(1216, 325, -4), pixel(1214, 300, -5)], [1.05, 0.85, 0.6])
  const L1 = limb([F, pixel(1151, 406, 0), pixel(1148, 372, -2), pixel(1152, 325, -4)], [1.9, 1.55, 1.2, 0.9])
  const L2 = limb([L1, pixel(1158, 270, -7), pixel(1163, 205, -10)], [0.9, 0.7, 0.42])
  const K1 = limb(
    [pixel(1153, 482, 2), pixel(1115, 466, 5), pixel(1088, 447, 7), pixel(1068, 424, 8)],
    [1.95, 1.6, 1.2, 0.85]
  )
  limb([pixel(1096, 452, 6.5), pixel(1078, 448, 8), pixel(1059, 451, 9)], [0.75, 0.5, 0.2])
  const B1 = limb([pixel(1157, 440, 0), pixel(1172, 398, -9), pixel(1172, 362, -17)], [1.7, 1.3, 0.95])
  const M1 = limb([pixel(1151, 400, 0), pixel(1136, 384, 1), pixel(1122, 352, 3)], [1.1, 0.85, 0.6])
  const rows = { long: { root: [], bend: [], look: [] }, short: { root: [], bend: [], look: [] } }
  const axis = local(-4, 0, -6)
  function hang(p, turn, reach, drop, tone, wide, len, lift = reach * 0.42) {
    // Keep above the deck and the ground, and leave a window to the trunk.
    const x = p.x + Math.cos(turn) * reach,
      z = p.z + Math.sin(turn) * reach
    const floor = Math.max(ground(x, z) + 2.6 + r() * 3.5, deck(x, z) + 3.6 + r() * 2)
    drop = Math.min(drop, p.y - floor)
    const [su, sv] = project(v(x, p.y - drop, z)),
      over = sv - lowest(su) + 96 * r() ** 1.7
    if (over > 0) drop -= over / 5.96
    if (drop < 3) return
    const size = Math.hypot(drop, reach),
      q = size > 17 ? rows.long : rows.short
    q.root.push(p.x, p.y, p.z, drop)
    q.bend.push(Math.cos(turn), Math.sin(turn), reach, lift)
    q.look.push(tone, wide, r(), len * clamp(size / (size > 17 ? 27 : 14), 0.74, 1.12))
  }
  // A bough arcs out of a limb. Its strands leave it on every side, gold
  // ones outside, greener ones a step nearer the trunk and lower.
  function bough(
    from,
    path,
    n,
    { reach = [2, 6], drop = [9, 18], from: start = 0.36, fan = 1.5, bright = 0, thick = 0.34 } = {}
  ) {
    const points = [from, ...path],
      curve = new T.CatmullRomCurve3(points, false, 'centripetal')
    wood.tube(
      points,
      points.map((_, i) => mix(thick, 0.09, i / (points.length - 1))),
      { segs: 6, rows: 12, plates: 4, ridge: 0.02, tone: 0.68, phase: r() * 6 }
    )
    for (let i = 0; i < n; i++) {
      const k = (i + r()) / n,
        t = start + (1 - start) * k ** 0.86,
        p = curve.getPoint(Math.min(1, t)),
        d = curve.getTangent(Math.min(1, t))
      const layer = r() < 0.33 ? 0 : r() < 0.5 ? 1 : 2,
        out = Math.atan2(p.z - axis.z, p.x - axis.x),
        along = Math.hypot(d.x, d.z) > 0.2 ? Math.atan2(d.z, d.x) : out
      const turn = along + (r() + r() - 1) * fan * (i > n - 3 ? 0.12 : 1),
        far = mix(...reach, r()),
        fall = mix(...drop, r() ** 1.25)
      p.x += (r() - 0.5) * 0.5
      p.z += (r() - 0.5) * 0.5
      if (layer) {
        const w = layer * 1.35
        p.x += (axis.x - p.x) * 0.035 * w
        p.z += (axis.z - p.z) * 0.035 * w
        p.y -= 0.7 * w
      }
      const tone = [r(0.7, 0.9) + bright, r(0.47, 0.63) + bright * 0.5, r(0.35, 0.49)][layer]
      hang(
        p,
        turn,
        far * [1, 0.86, 0.66][layer],
        fall * [1, 1.1, 1.16][layer],
        tone,
        [1.04, 1.15, 1.25][layer],
        [4.25, 4.1, 4][layer]
      )
    }
  }
  // Visible clumps, read off the painting from the top down.
  bough(L2, [c(850, 140, -10), c(846, 98, -10), c(838, 104, -9)], 78, {
    reach: [4, 16],
    drop: [9, 17],
    from: 0.72,
    fan: 3.14,
    bright: 0.03
  })
  bough(
    L1,
    [c(790, 430, -5), c(665, 352, -6), c(590, 280, -8), c(490, 240, -9), c(375, 288, -9), c(290, 370, -8)],
    58,
    { reach: [2, 6], drop: [8, 16], bright: 0.02 }
  )
  bough(L2, [c(930, 320, -11), c(1010, 262, -13), c(1100, 207, -15), c(1168, 246, -16)], 44, {
    reach: [2.5, 7],
    drop: [8, 18]
  })
  bough(M1, [c(850, 470, 2), c(838, 370, 5), c(828, 318, 7), c(800, 328, 9)], 72, {
    reach: [4, 11.5],
    drop: [9, 18],
    from: 0.62,
    fan: 3.1,
    bright: 0.05
  })
  bough(M1, [c(745, 440, 3), c(690, 376, 4), c(610, 410, 4)], 26, {
    reach: [2, 6],
    drop: [8, 15],
    from: 0.45
  })
  bough(
    R2,
    [c(1020, 480, -3), c(1105, 378, -7), c(1240, 315, -9), c(1340, 372, -10), c(1390, 440, -10)],
    58,
    { reach: [2, 6], drop: [9, 23] }
  )
  bough(R1, [c(1010, 500, 0), c(1070, 425, 4), c(1160, 395, 7), c(1285, 435, 7), c(1385, 520, 5)], 58, {
    reach: [2, 6],
    drop: [9, 24],
    bright: 0.03
  })
  bough(R1, [c(1020, 500, 5), c(1085, 442, 11), c(1110, 452, 14)], 34, {
    reach: [3, 8.5],
    drop: [8, 15],
    from: 0.55,
    fan: 3,
    bright: 0.04
  })
  bough(
    K1,
    [c(790, 640, 7), c(738, 560, 8), c(630, 526, 8), c(480, 590, 8), c(335, 680, 6), c(225, 775, 4)],
    92,
    { reach: [2, 6], drop: [9, 25], bright: 0.05, from: 0.3 }
  )
  bough(K1, [c(470, 690, 2), c(345, 642, 0), c(270, 616, -1), c(165, 655, -1), c(95, 742, -1)], 24, {
    reach: [1, 3.2],
    drop: [4, 9],
    from: 0.42
  })
  bough(M1, [c(650, 570, 2), c(535, 558, 1), c(450, 540, 0), c(375, 592, 0)], 28, {
    reach: [2, 5],
    drop: [7, 14]
  })
  bough(R1, [c(965, 690, 8), c(990, 590, 12), c(1035, 536, 14), c(1075, 560, 16)], 76, {
    reach: [3, 10.5],
    drop: [11, 29],
    from: 0.55,
    fan: 3,
    bright: 0.06
  })
  bough(K1, [c(810, 690, 9), c(752, 604, 13), c(655, 655, 15), c(600, 760, 16)], 70, {
    reach: [2, 7],
    drop: [10, 27],
    from: 0.34,
    bright: 0.04
  })
  bough(K1, [c(590, 870, 11), c(500, 850, 14), c(430, 925, 16), c(400, 985, 17)], 34, {
    reach: [1, 4.2],
    drop: [11, 23],
    from: 0.38,
    bright: 0.05
  })
  bough(R1, [c(1090, 630, 3), c(1180, 602, 5), c(1245, 690, 4)], 44, { reach: [2, 6], drop: [8, 19] })
  // The far side, hidden in the overview and complete when walked around.
  for (const [a, b, n] of [
    [[-17, 46, -21], [-27, 38, -27], 52],
    [[0, 47, -26], [-2, 37, -35], 56],
    [[15, 43, -24], [23, 34, -31], 52],
    [[-19, 34, -13], [-28, 25, -18], 42],
    [[-10, 34, -33], [-14, 24, -41], 46],
    [[9, 33, -33], [13, 23, -41], 46],
    [[22, 32, -15], [28, 25, -21], 40],
    [[2, 33, 10], [4, 31, 20], 34],
    [[14, 34, 12], [20, 28, 18], 34]
  ]) {
    const p = local(...a),
      q = local(...b)
    bough(
      a[2] > 0 ? R1 : B1,
      [
        p
          .clone()
          .lerp(B1, 0.42)
          .add(v(0, 1, 0)),
        p,
        p
          .clone()
          .lerp(q, 0.6)
          .add(v(0, 1.4, 0)),
        q
      ],
      n,
      { reach: [2, 7.5], drop: [9, 24], from: 0.42, fan: 1.9 }
    )
  }
  // Deep green heart, so gaps between the clumps read as shade, not sky.
  for (let i = 0; i < 120; i++) {
    const a = r() * tau,
      k = Math.sqrt(r()),
      p = local(-4 + k * 22 * Math.cos(a), r(27, 47) - k * 7, -7 + k * 19 * Math.sin(a))
    hang(p, a, r(1, 4), r(9, 16), r(0.34, 0.5), 1.25, 3.6, 0.6)
  }
  for (let i = 0; i < 64; i++) {
    const a = r() * tau,
      k = Math.sqrt(r()),
      p = local(1 + k * 17 * Math.cos(a), r(47, 56) - k * 8, -9 + k * 8 * Math.sin(a))
    hang(p, a, r(1, 5), r(11, 19), r(0.4, 0.58), 1.2, 3.6, 0.8)
  }
  const long = mobile ? strand(22, 8) : feather(22, dice(8)),
    short = mobile ? strand(13, 9) : feather(13, dice(9)),
    fold = { fold: true, shade: 1.3 },
    paint = painted(u, base, { hue, fall, bud, dry }, body, fragment, fold)
  const centre = local(-4, 31, -7),
    ball = () => new T.Sphere(centre.clone(), 52)
  // A phone thins the strands by their own random phase.
  const order = mobile ? (q, r) => phased(sorted(q, r)) : sorted,
    // The roots of all strands lie within this ball; it decides on the cut.
    grades = ({ ranges, bare }, { look }) =>
      mobile && {
        ranges,
        bare,
        cut,
        ranks: look[1].filter((_, i) => i % 4 === 2),
        ball: new T.Sphere(centre.clone(), 36)
      }
  const bark = wood.mesh(u, base, '垂柳 · 树干', ball()),
    outer = order(rows.long, r),
    heart = order(rows.short, r)
  const crown = mesh(
    instanced(long.template, long.index, outer),
    paint,
    '垂柳 · 长枝',
    ball(),
    0.324,
    grades(long, outer)
  )
  const inner = mesh(
    instanced(short.template, short.index, heart),
    painted(u, base, { hue, fall, bud, dry }, body, fragment, fold),
    '垂柳 · 短枝',
    ball(),
    0.19,
    grades(short, heart)
  )
  // The whips come first in the index: all that is drawn of a bare crown.
  const snow = [snowRidges(u, base, wood, '垂柳 · 枝雪', ball(), { lead: bark })],
    whips = [crown, inner].map(m => [m, 8 * 2 * 3])
  return {
    colours: { hue, fall, bud, dry },
    whips,
    snow,
    meshes: [bark, crown, inner, ...snow],
    trunk: { mesh: bark, x: X, y: Y, z: Z, h: 22, r: 4.4 },
    crown: [crown, inner].map(m => ({ mesh: m, x: centre.x, y: Y, z: centre.z, h: 64, r: 35 })),
    solid: [[X, Z, 4.9]]
  }
}
// The same rows in the order of look.z, the order in which a crown thins.
function phased(rows) {
  const phase = i => rows.look[1][i * 4 + 2],
    order = Array.from({ length: rows.look[1].length / 4 }, (_, i) => i).sort((a, b) => phase(a) - phase(b))
  return Object.fromEntries(
    Object.entries(rows).map(([k, [n, a]]) => [k, [n, order.flatMap(i => a.slice(i * n, i * n + n))]])
  )
}
function sorted(q, r) {
  const n = q.root.length / 4,
    order = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return Object.fromEntries(
    Object.entries(q).map(([k, a]) => [k, [4, order.flatMap(i => a.slice(i * 4, i * 4 + 4))]])
  )
}
