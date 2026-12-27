import { mobile } from '#game/mobile.mjs'
import { gateSight } from '#game/world/camera/foliage.mjs'
import { K as rigLength } from '#game/world/terrain/units.mjs'
// Shared parts of the three landmark trees: placement from the painting,
// bark skin, instanced leaves, and one gouache-like light for all of them.
// Everything is built here; no textures, files or random clock are used.
import * as T from '#three/three.module.js'
import { fieldGLSL, shadowVert, shadowFrag, shaded } from '#game/world/lighting/landscape-shader.mjs'
import { boughs, holdAt, holdGLSL } from './canopy.mjs'
import { ramp } from './colour-ramp.mjs'
import { graded, grainGLSL, sparedGLSL, view } from './grain.mjs'
import { platesGLSL, strokes, wash } from './wash.mjs'
export const tau = Math.PI * 2,
  V = T.Vector3
export const v = (x = 0, y = 0, z = 0) => new V(x, y, z)
export const mix = (a, b, t) => a + (b - a) * t,
  clamp = (x, a, b) => Math.max(a, Math.min(b, x))
export function dice(seed) {
  let s = seed >>> 0
  return (a = 1, b) => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296
    return b === undefined ? r * a : a + (b - a) * r
  }
}
// The overview is orthographic, so a pixel plus a depth is a world point.
// h runs along the ground towards that camera. local() takes the same axes
// in world units: a to the right, y above the root, h towards the camera.
export function placer(x, z, y) {
  const u0 = 768 + 4.383 * x + 4.868 * z,
    v0 = 599 - 2.018 * x + 1.817 * z - 5.96 * y
  const local = (a, up, h = 0) => v(x + 0.669 * a - 0.743 * h, y + up, z + 0.743 * a + 0.669 * h)
  return { local, pixel: (u, w, h = 0) => local((u - u0) / 6.55, (v0 - w + 2.71 * h) / 5.96, h) }
}
export const project = p => [768 + 4.383 * p.x + 4.868 * p.z, 599 - 2.018 * p.x + 1.817 * p.z - 5.96 * p.y]
export { ramp }

// Uniforms the trees add to the shared set. leafAge: leaves out 0..1,
// falling 0..1, spring 0..1. boughShift: bend of each low bough in drawing
// units and the share of its snow that is still lying. willow.update() fills
// them from the fixed-step canopy; no draw call integrates anything.
export function treeUniforms(u) {
  u.leafAge ??= { value: new T.Vector4(1, 0, 0, 0) }
  u.boughShift ??= { value: boughs.map(() => new T.Vector4(0, 0, 0, 1)) }
  return u
}
const shared =
  fieldGLSL +
  `
 uniform vec4 treeBase; // root x, ground, root z, height
 uniform vec4 leafAge;
 #ifndef KEEP
 #define KEEP 0.
 #endif
 #ifdef BOUGHS
 uniform vec4 boughShift[BOUGHS];
 #define HOLD attribute vec4 hold;
 ${holdGLSL}
 #define tug() tugged(hold)
 #else
 #define HOLD
 #define tug() vec4(0.,0.,0.,1.)
 #endif
 // 1 while a leaf sits on its twig, 0 once it is gone. Each has its own
 // moment; the first KEEP of them dry on the branch and stay all winter.
 float onTwig(float seed){
  if(seed<KEEP)return 1.;
  float s=(seed-KEEP)/(1.-KEEP);
  return smoothstep(s,s+.24,leafAge.x*1.24);
 }
 // The way of a falling leaf: downwards in slow swings, along the wind.
 vec3 letGo(float k,float seed,float high){
  float d=(1.-k)*leafAge.y;
  return vec3(groundWind.x*groundWind.z*3.*d+1.3*d*sin(d*8.+seed*41.),-high*d*(.55+.45*d),groundWind.y*groundWind.z*3.*d+1.3*d*cos(d*6.+seed*23.));
 }
 // One slow lean for wood and leaves alike, so nothing leaves its twig.
 vec3 breeze(vec3 p){
  float k=clamp((p.y-treeBase.y)/treeBase.w,0.,1.);k*=k;
  float g=windStrength(treeBase.xz),t=groundWind.w;
  vec3 along=vec3(groundWind.x,-.08,groundWind.y),across=vec3(-groundWind.y,0.,groundWind.x);
  return k*g*treeBase.w*(along*(.009+.008*sin(t*.92+p.x*.031+p.z*.022))+across*.005*sin(t*1.31+p.y*.083));
 }
`
const rim = (...list) => list.map(n => (n * rigLength).toFixed(4)).join()
const sightGLSL = `
 // Clears only the sight line to the kitten and whatever touches the lens.
 // Beside the kitten all is clear up to rim.x and untouched from rim.y on.
 float sightCut(vec3 p,vec2 rim${mobile ? ',float deep' : ''}){
  float cut=0.;
  if(!isOrthographic){
   vec4 a=viewMatrix*vec4(p,1.),b=viewMatrix*vec4(sightAt,1.);
   float t=a.z/min(-.01,b.z),d=length(a.xy-t*b.xy)/max(.2,t);
   // Keep a fixed depth margin around the displayed surface at every
   // distance. A fractional camera distance let low branches cut
   // through the belly during a pickup, especially at medium zoom.
   cut=max(ringSight(a.xyz),smoothstep(-.87,1.18,a.z-b.z)*(1.-smoothstep(rim.x,rim.y,d)));
   // A leaf close to the lens can fill a quarter of the picture.
   // Keep more foreground detail when the player zooms way in.
   float room=smoothstep(7.,29.,-b.z);
   cut=max(cut,1.-smoothstep(1.3+5.8*room${mobile ? '-deep*room' : ''},3.4+7.8*room${mobile ? '+deep' : ''},-a.z));
   cut*=1.-smoothstep(30.,90.,overlook);
  }
  return cut;
 }
${mobile ? ' float sightCut(vec3 p,vec2 rim){return sightCut(p,rim,0.);}\n' : ''} float sightCut(vec3 p){return sightCut(p,vec2(${rim(1.32, 2.35)}));}`
const clearGLSL = `
 // A whole tree still fades through a screen door.
 void fadeOut(float keep){
  if(keep<.999&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>keep)discard;
 }
 void clearSight(vec3 p,vec2 leaf,float seed){
  fadeOut(veil);
  if(drawnBack(sightCut(p),leaf,seed))discard;
 }
 // Canes and snow have no tip. They wear away in patches the size of a leaf,
 // with a clean edge.
 void clearSight(vec3 p,float seed){
  fadeOut(veil);
  float cut=sightCut(p);
  if(cut>.002&&drawnBack(cut,vec2(0.,.15+.7*noise2d(vec2(p.x+p.y*.6,p.z-p.y*.5)*1.9)),seed))discard;
 }`
export const paintGLSL = `
 uniform vec3 hue[6],fall[6],bud[6],dry[6];
 float caught=1.; // share of the snow that was not knocked off
 ${gateSight}
 uniform float veil;
 uniform vec3 sightAt;
 vec3 dye(float t){
  t=clamp(t,0.,.9999)*5.;
  int i=int(t);float f=fract(t);
  vec3 c=mix(mix(hue[i],hue[i+1],f),mix(fall[i],fall[i+1],f),weatherPass.w);
  c=mix(c,mix(bud[i],bud[i+1],f),leafAge.z);
  return mix(c,mix(dry[i],dry[i+1],f),climateState.w);
 }${sightGLSL}${clearGLSL}
 // Stems and limbs are one long form. Worn away in patches they left a stump
 // below and a crown hanging in the air, even where the stem only passed by.
 // Wood therefore opens no wider than the body, nine tenths of which lie
 // within 1.28 rig units, and runs out like a wash of thin paint.
 float film=1.;
 void thinSight(vec3 p){
  film=1.-sightCut(p,vec2(${rim(1.1, 1.75)}));
  // Squared, or the rim of a stem close to the lens stays behind as a streak.
  film*=film*veil;
  if(film<.004)discard;
 }
 // Seen from below, a sunlit leaf glows instead of turning into a cut-out.
 float underglow(vec3 p,vec3 n,float ndl){
  return isOrthographic?0.:smoothstep(.05,-.45,dot(normalize(cameraPosition-p),n))*clamp(ndl,0.,1.);
 }
 // A film of rain: deeper colour, sky light in broken patches on the upper
 // face, and a few standing beads close by. It dries with climateState.x.
 vec3 damp(vec3 c,vec3 p,vec3 n,vec2 q,float seed,float near,float shadow){
  float w=climateState.x*(1.-.85*climateState.y);
  if(w<.01)return c;
  vec3 eye=isOrthographic?normalize(vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2])):normalize(cameraPosition-p);
  vec3 f=dot(n,eye)<0.?-n:n;
  float sky=smoothstep(.05,.95,reflect(-eye,f).y),edge=pow(1.-clamp(dot(f,eye),0.,1.),3.);
  float streak=noise2d(vec2(q.x*2.1+seed,q.y*3.3-seed*2.));
  float shine=smoothstep(.62,.76,sky*.42+streak*.62)*(.45+.55*sky)+.16*edge*sky;
  float spark=pow(clamp(dot(f,normalize(sunVector+eye)),0.,1.),42.)*shadow*lightLevel;
  c=max(vec3(0.),mix(vec3(dot(c,vec3(.33))),c,1.+.14*w))*(1.-.05*w);
  c+=w*((vec3(.13,.16,.17)+c*.75)*shine*.62+vec3(.60,.58,.48)*spark*(.35+.65*streak));
  vec2 g=vec2(q.x*2.7,q.y*6.5)+seed,id=floor(g),o=fract(g)-.5-.34*(vec2(hash2d(id),hash2d(id+5.7))-.5);
  float bead=step(.66,hash2d(id+2.3))*near*near*w;
  c+=bead*(vec3(.34,.40,.38)*smoothstep(.13,.04,length(o-vec2(-.05,.06)))-c*.30*(smoothstep(.24,.17,length(o))-smoothstep(.17,.08,length(o))));
  return c;
 }
 vec3 finish(vec3 c,vec3 p,float up,float shadow){
  float lying=climateState.y*caught;
  c*=(1.-.10*weatherPass.y)*(1.-.08*climateState.x*(1.-climateState.y));
  float cap=${mobile ? 'lying<=0.?0.:' : ''}smoothstep(.12,.72,up+.62*(noise2d(p.xz*.83+p.y*.57)-.5));
  c=mix(c,mix(c,vec3(.33,.37,.33),.34),climateState.y*.55);
  c=mix(c,mix(vec3(.60,.67,.75),vec3(.84,.87,.90),.35+.65*shadow),lying*cap*.9);
  return airlight(dayLight(c,p.xz,mix(.76,1.,shadow)),p);
 }
`
const caster = `
 #include <common>
 #include <packing>
 void main(){gl_FragColor=packDepthToRGBA(gl_FragCoord.z);}`
// body defines void place(out vec3 p,out vec3 n) and fills its varyings.
// colours: summer hue, autumn fall, spring bud, winter dry; what is missing
// keeps the summer ramp. keep: share of leaves that stay on in winter.
// boughs: the geometry carries a hold attribute and follows the canopy.
// lead: the trunk mesh whose fading the camera rig controls.
// fold (phones only): the body folds what is in the way with spared(), see
// grain.mjs, and the paint discards nothing. shade: breadth of a leaf in the
// shadow map, where fewer of them are drawn.
const solidGLSL = `
 void clearSight(vec3 p,vec2 leaf,float seed){}
 void clearSight(vec3 p,float seed){}`
export const foldGLSL =
  gateSight + `uniform vec3 sightAt;const vec2 clearRim=vec2(${rim(1.32, 2.35)});` + sightGLSL + sparedGLSL
export function painted(
  u,
  base,
  colours,
  body,
  fragment,
  { keep = 0, boughs: low = false, lead, fold = false, shade = 1.25 } = {}
) {
  const lite = mobile && fold,
    form = (lite ? foldGLSL + grainGLSL : '') + body,
    paint = lite ? paintGLSL.replace(clearGLSL, solidGLSL) : paintGLSL
  let mat
  const { hue } = colours
  const own = {
    ...(lite && { leafView: view }),
    ...treeUniforms(u),
    treeBase: { value: new T.Vector4(...base) },
    hue,
    fall: colours.fall || hue,
    bud: colours.bud || hue,
    dry: colours.dry || hue,
    veil: {
      get value() {
        const m = lead ? lead.material : mat
        return m ? m.opacity : 1
      }
    }
  }
  const defines = { KEEP: keep.toFixed(4) }
  if (low) defines.BOUGHS = boughs.length
  mat = shaded(
    own,
    shadowVert +
      shared +
      `varying vec3 vPos,vNor;
 ` +
      form +
      `
 void main(){
  vec3 p,n;place(p,n);vPos=p;vNor=n;
  vec4 worldPosition=vec4(p,1.);
  vec3 transformedNormal=mat3(viewMatrix)*n;
  gl_Position=projectionMatrix*viewMatrix*worldPosition;
  #include <shadowmap_vertex>
 }`,
    shadowFrag +
      shared +
      paint +
      `varying vec3 vPos,vNor;
 ` +
      fragment,
    { side: T.DoubleSide, alphaToCoverage: !mobile, defines }
  )
  // Alpha is always one here. The flag keeps a single program for the solid
  // and the fading state, so the first fade compiles nothing. On a phone it
  // would cost the early depth test of every leaf, and nothing there needs it.
  mat.forceSinglePass = true
  wash(mat)
  const depth = new T.ShaderMaterial({
    uniforms: own,
    side: T.DoubleSide,
    defines: lite ? { ...defines, SHADE: shade.toFixed(2) } : defines,
    vertexShader:
      shared +
      `varying vec3 vPos,vNor;
 ` +
      form +
      `
 void main(){vec3 p,n;place(p,n);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: caster
  })
  return { mat, depth }
}
// grades (phones only): the cuts of a leaf in this geometry, see grain.mjs.
export function mesh(geometry, { mat, depth }, name, sphere, shade = 1, grades = null) {
  const m = new T.Mesh(geometry, mat),
    full = geometry.instanceCount
  // Share of the instances that are out at all; set with the season.
  m.userData.out = 1
  geometry.boundingSphere = sphere
  m.name = name
  m.castShadow = m.receiveShadow = true
  m.customDepthMaterial = depth
  if (mobile && grades) return graded(m, grades, shade)
  // The rig switches depth writing off while fading; the screen door needs it.
  m.onBeforeRender = () => {
    mat.depthWrite = true
    if (full) geometry.instanceCount = Math.ceil(full * m.userData.out)
  }
  if (full)
    m.onBeforeShadow = () => {
      geometry.instanceCount = Math.ceil(full * Math.min(shade, m.userData.out))
    }
  return m
}
export function instanced(template, index, rows) {
  const g = new T.InstancedBufferGeometry()
  for (const [k, [n, a]] of Object.entries(template))
    g.setAttribute(k, new T.BufferAttribute(new Float32Array(a), n))
  for (const [k, [n, a]] of Object.entries(rows)) {
    g.setAttribute(k, new T.InstancedBufferAttribute(new Float32Array(a), n))
    g.instanceCount = a.length / n
  }
  g.setIndex(index)
  return g
}

// ---- wood ------------------------------------------------------------
const barkBody = `
 HOLD
 attribute vec4 bark; // round 0..1, run, plates around, tone
 varying vec4 vBark;varying float vCaught;
 void place(out vec3 p,out vec3 n){
  vec4 pull=tug();
  p=position+breeze(position)+pull.xyz;n=normal;vBark=bark;vCaught=pull.w;
 }`
const barkFragment = `
 varying vec4 vBark;varying float vCaught;${mobile ? platesGLSL : ''}
 vec3 plates(vec2 p,float k){
  vec2 i=floor(p),f=fract(p);float a=9.,b=9.,id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
   vec2 g=vec2(x,y),c=i+g;c.x=mod(c.x,k);
   ${mobile ? 'vec3 h=plateOf(c);vec2 r=g+.12+.76*h.xy-f;' : 'vec2 r=g+.12+.76*vec2(hash2d(c+3.1),hash2d(c+17.7))-f;'}
   float d=dot(r,r);
   if(d<a){b=a;a=d;id=${mobile ? 'h.z' : 'hash2d(c+9.3)'};}else if(d<b)b=d;
  }
  return vec3(sqrt(b)-sqrt(a),id,sqrt(a));
 }
 void main(){
  thinSight(vPos);
  vec3 n=normalize(vNor),eye=normalize(cameraPosition-vPos);
  if(isOrthographic)eye=normalize(vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]));
  float k=floor(vBark.z+.5),run=vBark.y;
  // Long plates wind round the stem; the cracks between them stay dark.
  vec2 q=vec2(vBark.x*k+run*.13+.55*sin(run*.47)+.7*(noise2d(vec2(run*.5,k))-.5),run*.19);
  vec3 a=plates(q,k);
  float wide=fwidth(q.x)+fwidth(q.y),near=1.-smoothstep(.1,.62,wide);
  float broken=smoothstep(.25,.62,noise2d(vec2(vBark.x*k*1.3,run*.42)+7.));
  float crack=(1.-smoothstep(.02,.24+wide*.5,a.x))*(.35+.65*broken),dab=1.-smoothstep(.16,.46,a.z);
  // Dry-brush strokes: soft noise with its edge sharpened up close.
  float grain=noise2d(vec2(vBark.x*k*5.,run*.7)),fine=noise2d(vec2(vBark.x*k*17.,run*1.6));
  grain=mix(grain,smoothstep(.34,.66,grain),.7*near);fine=mix(fine,smoothstep(.38,.62,fine),near);
  float ndl=dot(n,sunVector),sm=getShadowMask();
  float tone=vBark.w+.30*ndl+.08*(a.y-.5)-.16*(1.-sm);
  // Lens-shaped dabs of light on a dark ground, dragged along the grain.
  tone+=.24*(grain-.5)+.15*(fine-.5)*near-crack*mix(.12,.20,near);
  tone+=(.17*dab*step(.34,a.y)-.05)*mix(.6,1.,near)*(.45+.55*smoothstep(-.1,.8,ndl));
  // A darker drawn edge where the form turns away.
  tone-=.26*pow(1.-abs(dot(n,eye)),2.6);
  vec3 c=dye(tone);
  float low=1.-smoothstep(.5,7.5,vPos.y-treeBase.y);
  float moss=low*smoothstep(.5,.76,noise2d(vPos.xz*.7+vPos.y*.34)+.18*(.5-ndl))*(1.-crack*.6);
  c=mix(c,mix(vec3(.05,.093,.025),vec3(.25,.335,.05),clamp(tone+.12,0.,1.)),moss*.46);
  c=damp(c,vPos,n,vec2(q.x*.35,q.y*.5),k,0.,sm);
  caught=vCaught;
  gl_FragColor=vec4(finish(c,vPos,n.y-.1,sm),film);
  #include <colorspace_fragment>
 }`
export const barkHue = ramp(['#2a2116', '#43351f', '#5d4829', '#80603a', '#ad8350', '#d5ab74'])
export class Wood {
  constructor() {
    this.p = []
    this.b = []
    this.i = []
    this.limbs = [] // what snow-kit.mjs lays its caps on
  }
  // A skin along a curve through points; radii match the points.
  tube(
    points,
    radii,
    { segs = 10, rows = 10, plates = 7, ridge = 0.05, tone = 0.4, flare = 0, lobes = 5, phase = 0 } = {}
  ) {
    // Half as many faces under a phone's bark. The curve, the ridges and the
    // plates are the same, and no random number is spent here.
    if (mobile) {
      segs = Math.max(4, Math.round(segs * 0.62))
      rows = Math.max(3, Math.round(rows * 0.5))
    }
    const curve = new T.CatmullRomCurve3(points, false, 'centripetal'),
      last = points.length - 1,
      start = this.p.length / 3
    this.limbs.push({ curve, radii, rows })
    const axis = v(1, 0, 0.13),
      w = v(),
      p = v(),
      d = v(),
      old = v()
    let run = 0
    for (let j = 0; j <= rows; j++) {
      const t = j / rows,
        x = t * last,
        i = Math.min(last - 1, Math.floor(x)),
        f = x - i
      curve.getPoint(t, p)
      curve.getTangent(t, d)
      axis.addScaledVector(d, -axis.dot(d)).normalize()
      w.crossVectors(d, axis)
      if (j) run += p.distanceTo(old)
      old.copy(p)
      const r = mix(radii[i], radii[i + 1], f * f * (3 - 2 * f))
      for (let s = 0; s <= segs; s++) {
        const q = ((s % segs) / segs) * tau
        const spread = flare
          ? flare * Math.exp(-run / 2.7) * (0.25 + 0.75 * (0.5 + 0.5 * Math.cos(q * lobes + phase)) ** 1.5)
          : 0
        const k =
          r *
          (1 +
            spread +
            ridge *
              (Math.sin(q * 3 + run * 0.24 + phase) +
                0.8 * Math.sin(q * 5 - run * 0.17 + phase * 2) +
                0.6 * Math.sin(q * 8 + run * 0.21 + Math.sin(run * 0.5))))
        const a = Math.cos(q) * k,
          b = Math.sin(q) * k
        this.p.push(p.x + axis.x * a + w.x * b, p.y + axis.y * a + w.y * b, p.z + axis.z * a + w.z * b)
        this.b.push(s / segs, run + phase * 3, plates, tone)
        if (j && s) {
          const e = start + j * (segs + 1) + s
          this.i.push(e - segs - 2, e - segs - 1, e, e - segs - 2, e, e - 1)
        }
      }
    }
    // A rounded end, so no limb shows an open pipe where a thinner one leaves.
    const R = radii[last],
      end = this.p.length / 3 - segs - 1
    for (const [out, k] of mobile
      ? [
          [0.66, 0.7],
          [0.97, 0.04]
        ]
      : [
          [0.5, 0.84],
          [0.86, 0.44],
          [0.97, 0.04]
        ])
      for (let s = 0; s <= segs; s++) {
        const e = (end + s) * 3,
          x = this.p[e] - p.x,
          y = this.p[e + 1] - p.y,
          z = this.p[e + 2] - p.z
        this.p.push(p.x + x * k + d.x * out * R, p.y + y * k + d.y * out * R, p.z + z * k + d.z * out * R)
        this.b.push(s / segs, run + out * R + phase * 3, plates, tone)
        if (s) {
          const n = this.p.length / 3 - 1
          this.i.push(n - segs - 2, n - segs - 1, n, n - segs - 2, n, n - 1)
        }
      }
    return this
  }
  // Buttress roots leave the stem, ride the ground and sink into it.
  roots(centre, ground, list, tone = 0.42) {
    for (const [turn, reach, r, bend = 0] of list) {
      const at = (k, up, side = 0) => {
        const x = centre.x + Math.cos(turn) * k - Math.sin(turn) * side,
          z = centre.z + Math.sin(turn) * k + Math.cos(turn) * side
        return v(x, ground(x, z) + up, z)
      }
      this.tube(
        [
          at(reach * 0.02, r * 0.75),
          at(reach * 0.26, r * 0.58, bend * 0.2),
          at(reach * 0.56, r * 0.24, bend * 0.8),
          at(reach * 0.83, r * 0.02, bend * 1.1),
          at(reach, -r * 0.75, bend)
        ],
        [r * 1.25, r * 1.14, r * 0.86, r * 0.55, r * 0.2],
        { segs: 13, rows: 16, plates: 6, ridge: 0.075, tone, phase: turn * 1.7 }
      )
    }
    return this
  }
  mesh(u, base, name, sphere, hue = barkHue, low = false) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('bark', new T.Float32BufferAttribute(this.b, 4))
    g.setIndex(this.i)
    g.computeVertexNormals()
    this.weld(g)
    if (low) g.setAttribute('hold', new T.Float32BufferAttribute(holds(this.p), 4))
    const paint = painted(u, base, { hue }, barkBody, barkFragment, { boughs: low }),
      m = mesh(g, paint, name, sphere)
    // Blended, yet drawn with the solid things and after them: what stands
    // behind the thin part has to be there already. With a blending of its own
    // one program serves the solid and the fading state here as well. A limb
    // is a tube, open only below the ground or within its parent. Its far side
    // must not show through the near one.
    Object.assign(paint.mat, {
      side: T.FrontSide,
      shadowSide: T.DoubleSide,
      blending: T.CustomBlending,
      blendSrcAlpha: T.OneFactor,
      alphaToCoverage: false
    })
    m.renderOrder = 0.5
    return m
  }
  // The first and last column of a ring share a place; give them one normal.
  weld(g) {
    const n = g.attributes.normal,
      b = this.b,
      p = this.p
    for (let i = 0, first = 0; i < n.count; i++) {
      if (b[i * 4] === 0) first = i
      else if (
        b[i * 4] === 1 &&
        Math.abs(p[i * 3] - p[first * 3]) +
          Math.abs(p[i * 3 + 1] - p[first * 3 + 1]) +
          Math.abs(p[i * 3 + 2] - p[first * 3 + 2]) <
          1e-6
      ) {
        const x = n.getX(i) + n.getX(first),
          y = n.getY(i) + n.getY(first),
          z = n.getZ(i) + n.getZ(first),
          l = Math.hypot(x, y, z) || 1
        n.setXYZ(i, x / l, y / l, z / l)
        n.setXYZ(first, x / l, y / l, z / l)
      }
    }
  }
}

// ---- broad leaves, one instance each ---------------------------------
// cut (phones only): the three sizes of grainOf(). The geometry then comes
// from foldable() in grain.mjs and carries the corners of the coarse leaf.
const leafBody = (spring, shell = '', cut = null, star = false) => `
 #define LEAF_SPRING ${spring.toFixed(3)}${cut ? '\n attribute vec4 to;attribute vec3 toward;' : ''}
 HOLD
 attribute vec3 guide; // across -1..1, along 0..1, lobe
 attribute vec4 seat,axis,face; // place+size, direction+tone, normal+seed
 attribute float rank; // order of falling
 varying vec4 vLeaf;varying float vLobe;varying vec2 vAir;
 void place(out vec3 p,out vec3 n){
  vec3 A=normalize(axis.xyz),F=normalize(face.xyz-A*dot(face.xyz,A)),W=cross(A,F);
  float g=windStrength(seat.xz),t=groundWind.w,q=face.w*6.2832;
  float nod=g*(.07*sin(t*1.9+q+seat.x*.2)+.035*sin(t*3.7+q*2.3)),turn=g*.05*sin(t*2.6+q*1.7);
  // Leaves that point into the wind are lifted and show their backs, those
  // that point along it stream out. Rain weighs on them and taps them.
  float lee=dot(A.xz,groundWind.xy);
  nod+=g*(.05-.13*lee)*(.62+.38*sin(t*1.2+q*.3-dot(seat.xz,groundWind.xy)*.16));
  nod-=.10*climateState.x*(1.-climateState.y)+.16*weatherPass.y*pow(fract(-airDrift.z*(.55+.5*face.w)-face.w*7.),14.);
  float k=onTwig(rank),worn=climateState.w*step(rank,KEEP),gone=(1.-k)*leafAge.y;${
    cut
      ? `
  vec3 G=grainOf(seat.xyz,rank,vec3(${cut.map(x => x.toFixed(1)).join()}));
  float own=G.y*spared(seat.xyz,face.w,seat.w*${star ? '1.' : '.8'});`
      : ''
  }
  vec3 l=${cut ? `mix(position,to.xyz,G.x)*vec3(${star ? 'vec2(sqrt(G.z)),1.' : 'G.z,1.,1.'})*own` : 'position'}*seat.w*mix(k,smoothstep(0.,.2,k),leafAge.y)*mix(1.,LEAF_SPRING,leafAge.z)*(1.-.16*worn);
  // A leaf that stayed on curls up along its ribs.
  l.z-=.42*worn*dot(l.xy,l.xy)/seat.w;l.xy*=1.-.14*worn;
  ${shell}
  if(gone>0.){
   float a=gone*(7.+5.*face.w);
   vec3 w=W*cos(a)+F*sin(a);F=F*cos(a)-W*sin(a);W=w;
  }
  vec4 pull=tug();
  // Tips trail behind a branch that is pushed.
  p=seat.xyz+W*(l.x+turn*l.y)+A*l.y+F*(l.z+nod*length(l.xy)-dot(pull.xyz,F)*.22*dot(l.xy,l.xy)/(seat.w*seat.w))+breeze(seat.xyz)+pull.xyz;
  p+=letGo(k,face.w,min(17.,seat.y-treeBase.y-1.));
  ${
    cut
      ? `vec3 N=mix(normal,toward,G.x);n=normalize(W*N.x+A*N.y+F*N.z);
  vLeaf=vec4(guide.x,mix(guide.y,to.w,G.x),face.w,axis.w);`
      : `n=normalize(W*normal.x+A*normal.y+F*normal.z);
  vLeaf=vec4(guide.xy,face.w,axis.w);`
  }vLobe=guide.z;vAir=vec2(smoothstep(.12,.85,g),pull.w);
 }`
// STAR draws the ribs of a lobed leaf, otherwise side veins of a plain one.
const leafFragment = star => `
 varying vec4 vLeaf;varying float vLobe;varying vec2 vAir;
 void main(){
  float u=vLeaf.x,t=vLeaf.y,seed=vLeaf.z*61.+vLobe*7.3,au=abs(u);
  clearSight(vPos,vec2(u,t),vLeaf.z);
  float fw=max(fwidth(u),fwidth(t)*1.6),near=1.-smoothstep(.05,.42,fw);
  vec3 n=normalize(vNor);
  float ndl=dot(n,sunVector),sm=getShadowMask();
  float tone=vLeaf.w+.17*(ndl-.55)-.15*(1.-sm)+.17*underglow(vPos,n,ndl);
  ${strokes('vec2(u*1.3+seed,t*2.1-seed)', 'vec2(u*8.+seed*3.,t*1.9+seed)')}
  // Pigment settles along the edge and near the stalk, dries pale between.
  tone+=near*(.17*(pool-.5)+.12*(hair-.5));
  tone+=.035*sign(u)*smoothstep(0.,.12,au);
  tone-=near*.17*smoothstep(.66,1.,au);
  tone-=${star ? '.20*(1.-smoothstep(.04,.42,t))+.10*smoothstep(.45,1.,au)*(1.-smoothstep(.3,.62,t))' : '.17*(1.-smoothstep(.0,.3,t))'};
  float rib=1.-smoothstep(.02,.07+fw,au);
  tone+=rib*(.055*near+.02)*(1.-.5*t);
  float side=abs(fract(t*${star ? '6.' : '7.'}-au*${star ? '1.1' : '1.35'}+.1*pool)-.5);
  tone+=near*near*${star ? '.035' : '.045'}*(.4+hair)*(1.-smoothstep(.01,.07+fwidth(t)*7.,side))*smoothstep(.05,.2,au)*(1.-smoothstep(.75,.98,au));
  vec3 c=dye(tone);
  ${
    star
      ? ''
      : `float gloss=smoothstep(.52,.78,noise2d(vec2(u*2.4+seed,t*3.2+seed*2.)))*smoothstep(.25,.9,ndl)*sm;
  c+=vec3(.08,.095,.05)*gloss*near*(1.-climateState.y)*(1.-climateState.w)*(1.-smoothstep(.55,.9,au));`
  }
  // Thin tissue glows when the sun stands behind it.
  vec3 eye=normalize(cameraPosition-vPos);
  float through=isOrthographic?0.:pow(clamp(.5-.5*dot(eye,sunVector),0.,1.),3.);
  c*=1.+through*sm*lightLevel*${star ? 'vec3(.7,.42,.2)' : 'vec3(.36,.5,.12)'};
  // Dull, paler backs turn up as a gust runs through the crown.
  float back=isOrthographic?0.:smoothstep(.02,-.14,dot(n,eye))*vAir.x*(1.-climateState.w);
  c=mix(c,c*.72+${star ? 'vec3(.20,.085,.055)' : 'vec3(.12,.15,.085)'}*(.4+.6*sm),.55*back);
  c=damp(c,vPos,n,vec2(u,t),seed,near,sm);
  caught=vAir.y${star ? '*.42' : ''};
  gl_FragColor=vec4(finish(c,vPos,.40*abs(n.y)+.50*(vLeaf.w-.55)+.16*(pool-.5),sm),1.);
  #include <colorspace_fragment>
 }`
// spring: size of a young leaf against a grown one.
export const leafPaint = (u, base, colours, star = false, { spring = 1, cut = null, ...more } = {}) =>
  painted(u, base, colours, leafBody(spring, '', cut, star), leafFragment(star), { fold: !!cut, ...more })
export { leafBody, leafFragment }
// The hold attribute of many points, given as a flat list of coordinates.
export function holds(p, step = 3) {
  const out = []
  for (let i = 0; i < p.length; i += step) out.push(...holdAt(p[i], p[i + 1], p[i + 2]))
  return out
}
export class Leaves {
  constructor() {
    this.seat = []
    this.axis = []
    this.face = []
  }
  add(p, dir, normal, size, tone, seed) {
    this.seat.push(p.x, p.y, p.z, size)
    this.axis.push(dir.x, dir.y, dir.z, tone)
    this.face.push(normal.x, normal.y, normal.z, seed)
  }
  get count() {
    return this.seat.length / 4
  }
  // Shuffled once, so a shadow may draw the first part of the list alone.
  rows(r) {
    const n = this.count,
      order = Array.from({ length: n }, (_, i) => i)
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
    const pick = a => [4, order.flatMap(i => a.slice(i * 4, i * 4 + 4))]
    // The list is in order of falling, last ones first.
    return {
      seat: pick(this.seat),
      axis: pick(this.axis),
      face: pick(this.face),
      rank: [1, order.map((_, i) => (i + 0.5) / n)]
    }
  }
}
// Turns a list of [across, along, lift, u, t, lobe] rows of three into a skin.
export function blade(strips) {
  const position = [],
    guide = [],
    index = []
  for (const rows of strips) {
    const k = position.length / 3
    for (const row of rows)
      for (const [x, y, z, u, t, l] of row) {
        position.push(x, y, z)
        guide.push(u, t, l)
      }
    for (let j = 1; j < rows.length; j++)
      for (let i = 0; i < 2; i++) {
        const a = k + (j - 1) * 3 + i,
          b = a + 3
        if (j > 1) index.push(a, b + 1, a + 1)
        if (j < rows.length - 1) index.push(a, b, b + 1)
        else if (j === rows.length - 1 && j <= 1) index.push(a, b, b + 1)
      }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  const n = g.attributes.normal
  // Leaves are lit from their upper face whichever way the strip was wound.
  const normal = Array.from(n.array)
  for (let i = 0; i < n.count; i++)
    if (normal[i * 3 + 2] < 0) for (let q = 0; q < 3; q++) normal[i * 3 + q] *= -1
  return { template: { position: [3, position], normal: [3, normal], guide: [3, guide] }, index }
}
export function around(axis, turn, lift) {
  // Unit direction at angle turn about axis, raised by lift radians.
  const a = v()
      .crossVectors(axis, Math.abs(axis.y) < 0.93 ? v(0, 1, 0) : v(1, 0, 0))
      .normalize(),
    b = v().crossVectors(axis, a)
  return a
    .multiplyScalar(Math.cos(turn) * Math.cos(lift))
    .addScaledVector(b, Math.sin(turn) * Math.cos(lift))
    .addScaledVector(axis, Math.sin(lift))
}
