import { mobile } from '#game/mobile.mjs'
import { gateSight } from '#game/world/camera/foliage.mjs'
import { fewLooks } from '#game/world/trees/wash.mjs'
// Modelling and shading for wild flowers. Every petal, leaf and stem is a
// real curved surface; veins, petal streaks and brush marks are painted
// analytically in the fragment shader, so there are no textures at all.
import * as T from '#three/three.module.js'
const S = Math.sin,
  C = Math.cos
export const tau = Math.PI * 2
export const sat = x => Math.min(1, Math.max(0, x))
export const mix = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, x) => ((x = sat((x - a) / (b - a))), x * x * (3 - 2 * x))
export const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
export function dice(seed) {
  let a = (Math.imul((seed | 0) ^ 0x5f3759df, 0x9e3779b1) + 0x6d2b79f5) | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
// Repeatable 0..1 jitter, the same for each level of detail.
export const grain = (i, j = 0, k = 0) => {
  const v = S(i * 127.1 + j * 311.7 + k * 74.7 + 1.3) * 43758.5453
  return v - Math.floor(v)
}
export const ink = hex => {
  const c = new T.Color(hex)
  return [c.r, c.g, c.b]
}
export const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
export function ramp(list, t) {
  const f = sat(t) * (list.length - 1),
    i = Math.min(list.length - 2, Math.floor(f))
  return blend(list[i], list[i + 1], f - i)
}
export const skin = { stem: 0, petal: 1, leaf: 2, disc: 3, frond: 4, down: 5, plantain: 6 }

const P = vec(),
  N = vec(),
  A = vec(),
  B = vec(),
  D = vec(),
  X = vec(),
  Y = vec(),
  Z = vec(),
  one = vec(1, 1, 1),
  up = vec(0, 1, 0),
  turn = new T.Quaternion()
export const bezier = (q, t, out = vec()) =>
  out
    .set(0, 0, 0)
    .addScaledVector(q[0], (1 - t) ** 2)
    .addScaledVector(q[1], 2 * t * (1 - t))
    .addScaledVector(q[2], t * t)
export const slope = (q, t, out = vec()) =>
  out
    .set(0, 0, 0)
    .addScaledVector(q[0], 2 * t - 2)
    .addScaledVector(q[1], 2 - 4 * t)
    .addScaledVector(q[2], 2 * t)
    .normalize()
export const aim = (axis, spin = 0) =>
  new T.Quaternion().setFromUnitVectors(up, axis).multiply(turn.setFromAxisAngle(up, spin))

export class Sprig {
  constructor() {
    this.p = []
    this.n = []
    this.c = []
    this.l = []
    this.h = []
    this.i = []
    this.m = new T.Matrix4()
    this.hub = null
    this.nod = 0
  }
  // Everything up to the next frame() turns as one piece around `at`.
  frame(at, q, nod = 0) {
    this.m.compose(at, q, one)
    this.hub = nod ? at.clone() : null
    this.nod = nod
    return this
  }
  free() {
    this.m.identity()
    this.hub = null
    this.nod = 0
    return this
  }
  put(p, n, c, s, t, kind, sway) {
    const j = this.p.length / 3
    A.copy(p).applyMatrix4(this.m)
    B.copy(n).transformDirection(this.m)
    const h = this.hub || A
    this.p.push(A.x, A.y, A.z)
    this.n.push(B.x, B.y, B.z)
    this.c.push(...c)
    this.l.push(s, t, kind, sway)
    this.h.push(h.x, h.y, h.z, this.nod)
    return j
  }
  // A strip that follows a bent spine. rows run from root to tip, cols from
  // edge to edge. Normals come from the smooth surface, not from triangles,
  // which keeps a two-column petal looking cupped.
  blade({
    at = [0, 0, 0],
    yaw = 0,
    pitch = 0,
    bend = 0,
    len,
    wid,
    shape,
    rows,
    cols = [-1, 1],
    cup = 0,
    fold = 0,
    wave = 0,
    waves = 3,
    roll = 0,
    twist = 0,
    soft = 0,
    paint,
    kind,
    sway = 0,
    seed = 0
  }) {
    const flat = Math.abs(bend) < 0.001
    const point = (t, s, out) => {
      const a = pitch + bend * t,
        w = wid * shape(t),
        e = Math.abs(s),
        r = roll + twist * t
      const lift =
        w * (cup * s * s + fold * e + wave * e * e * S((t * waves + seed + (s < 0 ? 0.37 : 0)) * tau))
      const side = s * w * C(r) - lift * S(r),
        high = s * w * S(r) + lift * C(r)
      const f = (flat ? t * C(pitch) : (S(a) - S(pitch)) / bend) * len - high * S(a)
      const y = (flat ? t * S(pitch) : (C(pitch) - C(a)) / bend) * len + high * C(a)
      return out.set(at[0] + f * S(yaw) + side * C(yaw), at[1] + y, at[2] + f * C(yaw) - side * S(yaw))
    }
    let last = null
    for (const t of rows) {
      const list = shape(t) < 0.02 ? [0] : cols,
        row = []
      for (const s of list) {
        const u = Math.min(0.95, Math.max(0.05, t))
        point(u + 0.03, s, X).sub(point(u - 0.03, s, Y))
        point(u, s + 0.06, Y).sub(point(u, s - 0.06, Z))
        N.crossVectors(X, Y).normalize().lerp(up, soft).normalize()
        row.push(this.put(point(t, s, P), N, paint(t, s), s, t, kind, sway * t * t))
      }
      if (last) {
        if (last.length === 1)
          for (let j = 0; j < row.length - 1; j++) this.i.push(last[0], row[j], row[j + 1])
        else if (row.length === 1)
          for (let j = 0; j < last.length - 1; j++) this.i.push(last[j], row[0], last[j + 1])
        else
          for (let j = 0; j < row.length - 1; j++)
            this.i.push(last[j], row[j], row[j + 1], last[j], row[j + 1], last[j + 1])
      }
      last = row
    }
    return this
  }
  // A tube never flutters: moving it along its own normals would inflate it.
  stem(list, r0, r1, sides, c0, c1) {
    let last = null
    for (let i = 0; i < list.length; i++) {
      const t = i / (list.length - 1),
        r = mix(r0, r1, t),
        row = [],
        c = blend(c0, c1, t)
      D.subVectors(list[Math.min(list.length - 1, i + 1)], list[Math.max(0, i - 1)]).normalize()
      X.set(Math.abs(D.x) < 0.8 ? 1 : 0, 0, Math.abs(D.x) < 0.8 ? 0 : 1)
        .cross(D)
        .normalize()
      Y.crossVectors(D, X)
      if (r < 0.0005) row.push(this.put(list[i], D, c, 0, t, skin.stem, 0))
      else
        for (let k = 0; k < sides; k++) {
          const a = (k / sides) * tau
          N.copy(X).multiplyScalar(C(a)).addScaledVector(Y, S(a))
          P.copy(list[i]).addScaledVector(N, r)
          row.push(this.put(P, N, c, 0, t, skin.stem, 0))
        }
      if (last)
        for (let k = 0; k < sides; k++) {
          const j = (k + 1) % sides
          if (row.length === 1) this.i.push(last[k], last[j], row[0])
          else this.i.push(last[k], last[j], row[j], last[k], row[j], row[k])
        }
      last = row
    }
    return this
  }
  // Surface of revolution around local +Y. profile: [radius, y] from the rim.
  lathe(profile, sides, colors, kind, { lobe = 0, lobes = 5, at = [0, 0, 0] } = {}) {
    let last = null
    for (let i = 0; i < profile.length; i++) {
      const [r, y] = profile[i],
        a = profile[Math.max(0, i - 1)],
        b = profile[Math.min(profile.length - 1, i + 1)]
      const du = b[0] - a[0],
        dv = b[1] - a[1],
        L = Math.hypot(du, dv) || 1,
        t = i / (profile.length - 1),
        c = ramp(colors, t),
        row = []
      if (r < 0.0005)
        row.push(this.put(P.set(at[0], at[1] + y, at[2]), N.set(0, Math.sign(-du) || 1, 0), c, 0, 0, kind, 0))
      else
        for (let k = 0; k < sides; k++) {
          const q = (k / sides) * tau,
            f = 1 + lobe * (1 - t) ** 2 * C(q * lobes)
          const petal = kind === skin.petal,
            s = petal ? Math.abs((((q / tau) * lobes) % 1) * 2 - 1) : ((r * f) / profile[0][0]) * C(q)
          row.push(
            this.put(
              P.set(
                at[0] + S(q) * r * f,
                at[1] + y - (petal ? lobe * (1 - t) ** 2 * C(q * lobes) * r * 0.6 : 0),
                at[2] + C(q) * r * f
              ),
              N.set((S(q) * dv) / L, -du / L, (C(q) * dv) / L),
              c,
              s,
              petal ? 1 - t : ((r * f) / profile[0][0]) * S(q),
              kind,
              0
            )
          )
        }
      if (last)
        for (let k = 0; k < sides; k++) {
          const j = (k + 1) % sides
          if (row.length === 1) this.i.push(last[k], last[j], row[0])
          else this.i.push(last[k], last[j], row[j], last[k], row[j], row[k])
        }
      last = row
    }
    return this
  }
  get triangles() {
    return this.i.length / 3
  }
  geometry() {
    const g = new T.InstancedBufferGeometry()
    for (const [k, a, n] of [
      ['position', this.p, 3],
      ['normal', this.n, 3],
      ['tone', this.c, 3],
      ['leaf', this.l, 4],
      ['hub', this.h, 4]
    ])
      g.setAttribute(k, new T.Float32BufferAttribute(a, n))
    g.setIndex(this.i)
    g.instanceCount = 0
    return g
  }
}

// Travelling gusts. Same field as weather.mjs windAt(), so blossoms bow
// together with the grass around them. Replace through opts.gust.
const gusts = `
float floraField(vec2 at){
 vec2 a=at-fAir.xy*5.6;
 float f=.48*sin(dot(a,vec2(.403,.166)))+.33*sin(dot(a,vec2(-.136,.49)))+.19*sin(dot(a,vec2(.762,.678)));
 return fWind.z*(.57+.79*smoothstep(-.83,.91,f));
}`
const poseGLSL = o => `
uniform vec4 fWind,fAir,fCat,fLag,fAge,fYear;uniform vec2 fFace;
const float fUnit=${(o.unit || 1).toFixed(5)};
attribute vec3 tone;attribute vec4 leaf,hub,seat,turn,dye,lie;
varying vec3 vTone,vDye;varying vec4 vLeaf,vBed;varying vec2 vSpot;
${gusts}
${o.glsl || ''}
float floraGust(vec2 at){return ${o.gust || 'floraField(at)'};}
vec2 floraSpin(vec2 v){return vec2(turn.x*v.x+turn.y*v.y,turn.x*v.y-turn.y*v.x);}
vec2 floraPart(vec4 cat,vec2 at,float y){
 vec2 d=at-cat.xz;float l=length(d)+.001;
 return d/l*(1.-smoothstep(cat.w*.3,cat.w,l))*(1.-smoothstep(.35,1.7,(cat.y-y)/fUnit));
}
void floraPose(out vec3 place,out vec3 norm){
 // lie.w: 1 flowers in spring, 2 in autumn, 3 in both. Each plant leaves
 // and returns in its own week, by size, never at once.
 float week=fract(turn.z*.731)*.5,own=floor(lie.w+.5),young=mod(own,2.),ripe=step(1.5,own);
 float s=seat.w*(1.-(1.-young)*smoothstep(week,week+.5,fYear.z))*(1.-(1.-ripe)*smoothstep(week,week+.5,fAge.w)),ph=turn.z,run=fWind.w;
 vec3 R=hub.xyz*s,O=(position-hub.xyz)*s,M=normal;
 R.xz=floraSpin(R.xz);O.xz=floraSpin(O.xz);M.xz=floraSpin(M.xz);
 float y=max(R.y,0.),k=y*pow(y/fUnit,.4);
 float g=floraGust(seat.xz+R.xz*.4);
 vec2 along=fWind.xy,across=vec2(-along.y,along.x);
 vec2 lean=along*g*(.2+.05*sin(run*3.1+ph+y*1.3/fUnit))+across*g*.055*sin(run*2.3+ph*1.7);
 lean*=lie.z*k;
 vec2 part=floraPart(fCat,seat.xz+R.xz*.5,seat.y);
 ${
   o.footprints
     ? `vec4 contact=footprint(seat.xz);
 // Share the grass springs and their fixed-step recovery. Only the
 // upper part is swept directly aside by whiskers or flanks.
 part=part*mix(.38,1.13,smoothstep(.17,.91,y/fUnit))+contact.xy*1.04;`
     : 'part+=.55*floraPart(fLag,seat.xz+R.xz*.5,seat.y);'
 }
 lean+=part*y*.68;
 float len=y*y,dd=dot(lean,lean),lim=len*.72;
 if(dd>lim){lean*=sqrt(lim/max(dd,1e-6));dd=lim;}
 R.xz+=lean;
 if(R.y>0.)R.y=sqrt(len-dd);
 // Heads trail the stem, bob a little and, like real ones, prefer the sun.
 if(hub.w>0.){
  vec2 h=lean/max(y,.1)*1.05+fFace*(1.-.5*fAge.z)+along*g*.09*sin(run*4.3+ph*2.1)+across*g*.06*sin(run*3.7+ph);
  float a=length(h);
  if(a>.001){
   vec3 e=vec3(h.y,0.,-h.x)/a;a*=hub.w;
   float c=cos(a),z=sin(a);
   O=O*c+cross(e,O)*z+e*dot(e,O)*(1.-c);
   M=M*c+cross(e,M)*z+e*dot(e,M)*(1.-c);
  }
 }
 // Mostly up and down: edge normals point apart and would swell the leaf.
 O+=vec3(M.x*.25,1.,M.z*.25)*leaf.w*s*min(g,1.5)*.042*sin(run*5.1+ph*5.+leaf.y*3.1+leaf.x*1.3+R.x*4.);
 R.y-=leaf.w*s*(.07*fYear.y+.11*max(fAge.y,.7*fYear.x*(1.-fYear.y)));
 // A flowering stem folds low before the snowpack builds.
 float winter=max(smoothstep(.12,.95,fAge.z),smoothstep(week*.7,week*.7+.6,fYear.w));
 R.y*=1.-winter*(.74+.17*sin(ph*1.2));
 O*=1.-winter*.81;
 R.y+=dot(R.xz,lie.xy)*mix(1.,.3,smoothstep(.2,1.1,y/fUnit));
 place=seat.xyz+R+O;norm=M;
 vTone=tone;vDye=dye.xyz;vLeaf=vec4(leaf.xyz,fract(ph*.159));
 vBed=vec4(smoothstep(.0,.62,(R.y+O.y)/fUnit),M.y,dye.w,0.);vSpot=place.xz;
}`
const screen = `

 uniform vec3 sightAt;
 uniform float overlook;
 void partFronds(vec3 a,vec4 leaf){
 if(isOrthographic||overlook>=90.)return;
 vec3 b=(viewMatrix*vec4(sightAt,1.)).xyz;
 float t=a.z/min(-.01,b.z);
 float gap=length(a.xy-t*b.xy)/max(.1,t);
 float cat=smoothstep(.7,2.54,a.z-b.z)*(1.-smoothstep(2.38,4.2,gap));
 float cut=max(cat,ringSight(a))*(1.-smoothstep(30.,90.,overlook));
 if(drawnBack(cut,leaf.z<.5?vec2(0.,.5):leaf.xy,leaf.w))discard;
 }
`
const paintGLSL = o => `
uniform vec4 fAge,fWind,fAir,fYear;
varying vec3 vTone,vDye;varying vec4 vLeaf,vBed;varying vec2 vSpot;
vec3 floraGlow;float floraThin;
${o.glsl || ''}
vec3 floraSky(vec3 c,vec2 at){return ${o.light || 'c'};}
float floraHash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float floraNoise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(floraHash(i),floraHash(i+vec2(1,0)),f.x),mix(floraHash(i+vec2(0,1)),floraHash(i+1.),f.x),f.y);
}
vec3 floraPaint(vec3 c){
 float s=vLeaf.x,t=vLeaf.y,a=abs(s),k=floor(vLeaf.z+.5),seed=vLeaf.w,hi=vBed.x;
 float brush=floraNoise(vec2(s*2.3+seed*17.,t*3.7+seed*9.))-.5,green=1.;
 vec3 glow=vec3(1.3,1.32,.46);floraThin=.5;
 if(k<.5){floraThin=.1;c*=1.+.2*brush;}
 else if(k<1.5){
  green=0.;floraThin=.6;glow=vec3(1.05,1.,.96);c*=vDye;
  float q=s*3.1+brush*.7,fine=1.-smoothstep(.25,.7,fwidth(q));
  float line=smoothstep(.30,.5,abs(fract(q)-.5))*fine;
  c*=1.-.15*line*smoothstep(.02,.3,t)*(1.-smoothstep(.7,1.,t));
  c*=1.+.12*brush;
 }else if(k<2.5||k>5.5){
  // Side veins sweep to the tip; a plantain leaf has parallel arcs instead.
  bool arc=k>5.5;
  float q=arc?a*4.2+.08*brush:t*8.5-a*2.1+.16*brush+(s>0.?.4:0.),fine=1.-smoothstep(.22,.7,fwidth(q));
  float f=fract(q),e=abs(f-.5)*2.;
  float vein=smoothstep(.76,.97,e)*fine*(arc?.75:1.-smoothstep(.8,1.,a));
  float rib=1.-smoothstep(.035,.09,a*(1.15-t*.5));
  // One lit and one shaded flank per quilted cell reads as relief.
  c*=1.+(f-.5)*(arc?.2:-.26)*fine*(1.-vein);
  c=mix(c,c*1.36+vec3(.045,.07,.012),max(vein*.55,rib*.75));
  c*=1.+.3*brush;c*=1.+.16*smoothstep(.8,1.,a);
 }else if(k<3.5){
  green=0.;floraThin=.08;
  float r=length(vec2(s,t)),w=atan(s,t+1e-4),fine=1.-smoothstep(.12,.42,fwidth(r)*3.);
  c*=1.+.3*fine*cos(w*8.+r*17.)*cos(w*13.-r*17.);
 }else if(k<4.5){
  float q=t*6.5-a*.9,e=abs(fract(q)-.5)*2.,fine=1.-smoothstep(.25,.7,fwidth(q));
  c*=1.-.5*smoothstep(.6,1.,e)*smoothstep(.25,.95,a)*fine;
  c=mix(c,c*1.3+vec3(.03,.05,.0),.6-.6*smoothstep(.05,.22,a));c*=1.+.22*brush;
 }else{green=0.;floraThin=.85;glow=vec3(1.);}
 if(green>.5){
  c*=mix(vec3(.90,1.,1.12),vec3(1.14,1.04,.80),vBed.z);
  c*=mix(vec3(.44,.62,.66),vec3(1.1,1.08,.94),hi);
 }else c*=mix(vec3(.66,.74,.88),vec3(1.),hi);
 // Each plant turns in its own week, from the edges inward.
 float l=dot(c,vec3(.25,.65,.1)),old=smoothstep(seed*.55,seed*.55+.42,fAge.w+(a-.6)*.16*fAge.w)*step(.001,fAge.w);
 vec3 rust=mix(vec3(1.9,.92,.17),vec3(1.75,1.3,.34),fract(seed*7.3));
 c=mix(c,rust*l*1.25,old*(green>.5?.86:.24));
 c*=1.-.2*fAge.y;
 c=mix(c,vec3(.62,.47,.27)*(.35+1.5*l),fYear.w*(1.-.4*fYear.y)*.85);
 // Rain leaves a thin shine that dries with the ground.
 c+=vec3(.09,.11,.09)*fYear.x*(1.-fYear.y)*smoothstep(.18,.42,brush+.3*vBed.y)*(green>.5?1.:.5);
 float lying=max(fAge.z,fYear.y),frost=smoothstep(.2,.72,abs(vBed.y)*hi+(brush+.1)*.55)*lying;
 c=mix(c,vec3(.83,.89,.97),frost*(green>.5?.8:.6));
 c=mix(c,mix(vec3(.161,.204,.183),vec3(.756,.803,.896),smoothstep(.02,.56,frost+.13*hi)),.91*smoothstep(.17,.95,lying));
 floraThin*=(1.-.4*fAge.x)*(1.-.6*frost);
 floraGlow=c*glow;
 return c;
}`
// Lambert with a soft terminator and light that passes through thin tissue.
const softLight = T.ShaderChunk.lights_lambert_pars_fragment.replace(
  /\tfloat dotNL = [\s\S]*?material\.diffuseColor \);\n/,
  `
 float nl=dot(geometryNormal,directLight.direction);
 float front=saturate((nl+.2)/1.2),back=saturate(.15-nl)*floraThin;
 reflectedLight.directDiffuse+=directLight.color*(front*BRDF_Lambert(material.diffuseColor)+back*BRDF_Lambert(floraGlow));
`
)
export function materials(uniforms, opts = {}) {
  if (!softLight.includes('floraThin')) throw Error('flora: Lambert 着色块与 three r180 不符')
  const all = { ...uniforms, ...opts.uniforms },
    key =
      'flora ' +
      (opts.unit || 1) +
      ' ' +
      !!opts.footprints +
      ' ' +
      (opts.gust || '') +
      (opts.light || '') +
      (opts.glsl || '').length
  const look = new T.MeshLambertMaterial({ side: T.DoubleSide })
  look.onBeforeCompile = s => {
    Object.assign(s.uniforms, all)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + poseGLSL(opts))
      .replace('#include <beginnormal_vertex>', 'vec3 floraP,objectNormal;floraPose(floraP,objectNormal);')
      .replace('#include <begin_vertex>', 'vec3 transformed=floraP;')
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <lights_lambert_pars_fragment>',
        (all.gateAt ? gateSight + screen : '') + paintGLSL(opts) + '\n' + softLight
      )
      .replace(
        '#include <color_fragment>',
        (all.gateAt ? 'partFronds(-vViewPosition,vLeaf);' : '') + 'diffuseColor.rgb=floraPaint(vTone);'
      )
      .replace(
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nif(vLeaf.z>4.5&&vLeaf.z<5.5)normal=normalize(vNormal);'
      )
      .replace(
        '#include <opaque_fragment>',
        'outgoingLight=floraSky(outgoingLight,vSpot);\n#include <opaque_fragment>'
      )
    if (mobile) s.fragmentShader = fewLooks(s.fragmentShader)
  }
  look.customProgramCacheKey = () => key
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide })
  depth.onBeforeCompile = s => {
    Object.assign(s.uniforms, all)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + poseGLSL(opts))
      .replace(
        '#include <begin_vertex>',
        'vec3 floraP,floraN;floraPose(floraP,floraN);vec3 transformed=floraP;'
      )
  }
  depth.customProgramCacheKey = () => key + ' depth'
  return { look, depth }
}
