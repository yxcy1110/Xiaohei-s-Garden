// Snow with a body: ridges along the upper side of limbs and twigs, pads on
// the leaves that stay on, caps on fruit and heaps on evergreen shrubs. All
// of it rises out of the wood by climateState.y (lying snow), patch by
// patch, and sinks where the canopy says a bough was shaken. No snow, no
// draw call: willow.update() hides these meshes.
import * as T from '#three/three.module.js'
import { mobile } from '#game/mobile.mjs'
import { painted, mesh, instanced, leafBody, holds, mix, clamp, v, tau } from './willow-kit.mjs'
const smooth = (a, b, x) => ((x = clamp((x - a) / (b - a), 0, 1)), x * x * (3 - 2 * x))
const hash = n => {
  const s = Math.sin(n * 127.1 + 3.7) * 43758.5453
  return s - Math.floor(s)
}
// Smooth noise along a limb, the same for every build.
const wander = (x, seed) => {
  const i = Math.floor(x),
    f = x - i
  return mix(hash(i + seed * 57), hash(i + 1 + seed * 57), f * f * (3 - 2 * f))
}
// Cold blue in the shade, warm paper white in the sun, a dry-brush edge.
export const snowGLSL = `
 vec3 snowPaint(vec3 p,vec3 n,float shadow){
  float ndl=dot(n,sunVector),wash=noise2d(p.xz*.9+p.y*.6),grain=noise2d(p.xz*4.7-p.y*2.9);
  float lit=clamp(.40+.52*ndl,0.,1.)*mix(.58,1.,shadow)+.17*(wash-.5)+.07*(grain-.5);
  vec3 c=mix(vec3(.43,.54,.71),vec3(.80,.85,.90),smoothstep(.10,.66,lit));
  c=mix(c,vec3(.95,.93,.895),smoothstep(.58,.98,lit)*.8);
  c=mix(c,vec3(.50,.60,.76),.42*smoothstep(.05,-.75,n.y));
  return airlight(dayLight(c,p.xz,mix(.80,1.,shadow)),p);
 }`
const snowFragment = `
 ${snowGLSL}
 varying float vLying;
 void main(){
  if(vLying<.004)discard;
  clearSight(vPos,0.);
  vec3 n=normalize(vNor);
  gl_FragColor=vec4(snowPaint(vPos,gl_FrontFacing||n.y>.0?n:-n,getShadowMask()),1.);
  #include <colorspace_fragment>
 }`
const plain = { hue: { value: Array.from({ length: 6 }, () => v(1, 1, 1)) } }

// ---- ridges on wood --------------------------------------------------
const ridgeBody = `
 HOLD
 attribute vec3 rise; // from the hidden foot to the top of the heap
 attribute float late; // how much must lie before this patch takes hold
 varying float vLying;
 void place(out vec3 p,out vec3 n){
  vec4 pull=tug();
  float lying=climateState.y*pull.w;
  vLying=smoothstep(late*.62,late*.62+.38,lying);
  p=position+breeze(position)+pull.xyz+rise*vLying;n=normal;
 }`
const across = 5
export function snowRidges(u, base, wood, name, sphere, { lead, boughs = false, skip = 0 } = {}) {
  const foot = [],
    full = [],
    late = [],
    index = [],
    up = v(0, 1, 0),
    d = v(),
    U = v(),
    S = v(),
    p = v(),
    O = v()
  wood.limbs.slice(skip).forEach(({ curve, radii, rows }, limb) => {
    const last = radii.length - 1,
      n = Math.max(6, Math.min(26, Math.round(rows * 1.25)))
    let run = 0,
      old = null,
      before = -1
    const heights = [],
      rings = []
    for (let j = 0; j <= n; j++) {
      const t = j / n,
        x = t * last,
        i = Math.min(last - 1, Math.floor(x)),
        f = x - i,
        r = mix(radii[i], radii[i + 1], f * f * (3 - 2 * f))
      curve.getPoint(t, p)
      curve.getTangent(t, d)
      if (old) run += old.distanceTo(p)
      old = p.clone()
      const flat = Math.sqrt(Math.max(0, 1 - d.y * d.y)),
        lump = wander(run * 0.62, limb),
        gap = smooth(0.12, 0.34, wander(run * 0.27 + 9, limb)),
        end = smooth(0, 0.09, t) * smooth(1, 0.93, t)
      // Thin twigs carry a heap higher than they are wide.
      const keep = smooth(0.6, 0.92, flat) * gap * end,
        high = (0.17 + 0.3 * Math.sqrt(r)) * keep * (0.62 + 0.76 * lump)
      heights.push(high)
      rings.push({ j, p: p.clone(), d: d.clone(), r, lump, run })
    }
    for (const { j, p, d, r, lump, run } of rings) {
      // A bare ring next to a heap still belongs to it, so ends run out thin.
      const high = heights[j] < 0.03 ? 0 : heights[j]
      if (!high && !(heights[j - 1] >= 0.03) && !(heights[j + 1] >= 0.03)) {
        before = -1
        continue
      }
      U.copy(up).addScaledVector(d, -d.y).normalize()
      S.crossVectors(d, U)
      const wide = mix(1.32, 1.02, smooth(0.2, 1.4, r)) * (0.78 + 0.3 * lump),
        row = foot.length / 3
      for (let s = 0; s < across; s++) {
        const a = (s / (across - 1)) * 2 - 1,
          q = a * wide
        O.copy(U).multiplyScalar(Math.cos(q)).addScaledVector(S, Math.sin(q))
        const inside = p.clone().addScaledVector(O, r * 0.84),
          bulge = high ? 1 - Math.abs(a) ** 2.4 : 0
        const top = p
          .clone()
          .addScaledVector(O, r * (Math.abs(a) > 0.99 || !high ? 0.93 : 1.05) + 0.12 * high * bulge)
          .addScaledVector(up, high * bulge * (0.94 + 0.12 * hash(limb * 13 + j * 5 + s)))
        foot.push(inside.x, inside.y, inside.z)
        full.push(top.x, top.y, top.z)
        late.push(clamp(0.1 + 0.8 * wander(run * 0.5 + 31, limb) + 0.25 * Math.abs(a) - 0.12, 0, 1))
      }
      if (before >= 0)
        for (let s = 1; s < across; s++) {
          const a = before + s - 1,
            b = row + s - 1
          index.push(a, b, a + 1, a + 1, b, b + 1)
        }
      before = row
    }
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(full, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  // Whichever way a strip was wound, its light comes from above.
  const n = g.attributes.normal.array
  for (let i = 0; i < n.length; i += 3) if (n[i + 1] < -0.05) for (let q = 0; q < 3; q++) n[i + q] *= -1
  g.setAttribute('position', new T.Float32BufferAttribute(foot, 3))
  g.setAttribute(
    'rise',
    new T.Float32BufferAttribute(
      full.map((x, i) => x - foot[i]),
      3
    )
  )
  g.setAttribute('late', new T.Float32BufferAttribute(late, 1))
  if (boughs) g.setAttribute('hold', new T.Float32BufferAttribute(holds(foot), 4))
  return snowy(mesh(g, painted(u, base, plain, ridgeBody, snowFragment, { lead, boughs }), name, sphere))
}
// Hidden until snow lies; the season decides in willow.update().
function snowy(m) {
  m.visible = false
  m.userData.snow = true
  return m
}

// ---- pads on leaves that stayed on -----------------------------------
// The leaf's own skin once more, lifted into a soft cushion between ribs.
const padShell = `
  vec4 load=tug();
  vLying=climateState.y*load.w*smoothstep(face.w*.4,face.w*.4+.45,climateState.y*load.w);
  // The cushion lies round the stalk and ends somewhere along each lobe.
  float rim=(.50+.20*sin(guide.z*2.4+face.w*23.))*mix(.5,1.,vLying),cut=min(1.,rim/max(guide.y,.01));
  float crest=(1.-guide.x*guide.x)*(1.-smoothstep(.25,1.,guide.y/rim));
  l.xy*=cut*.97;l.z=l.z*cut*cut+(.015+.17*crest)*seat.w*vLying;l*=step(.02,vLying);`
export function leafPads(u, base, template, index, rows, name, sphere, { spring, keep, lead, boughs }) {
  // Only leaves of the winter set that face the sky.
  const n = rows.rank[1].length,
    stay = []
  for (let i = 0; i < n; i++) if (rows.rank[1][i] < keep && rows.face[1][i * 4 + 1] > 0.5) stay.push(i)
  const pick = Object.fromEntries(
    Object.entries(rows).map(([k, [m, a]]) => [k, [m, stay.flatMap(i => a.slice(i * m, i * m + m))]])
  )
  const body = 'varying float vLying;\n' + leafBody(spring, padShell)
  return snowy(
    mesh(
      instanced(template, index, pick),
      painted(u, base, plain, body, snowFragment, {
        keep,
        lead,
        boughs
      }),
      name,
      sphere
    )
  )
}

// ---- heaps -----------------------------------------------------------
// A lumpy cushion with a ragged rim, one instance each. bow 1 follows a
// ball of the given radius, 0 lies flat.
const heapBody = `
 attribute vec2 polar; // rim 0..1, turn
 attribute vec4 seat,form; // place + radius, thickness, bow, seed, lateness
 varying float vLying;
 float lobes(float a,float q){return .5+.5*(.55*sin(a*3.+q*19.)+.30*sin(a*5.-q*31.)+.15*sin(a*8.+q*47.));}
 vec3 heap(float r,float a,float lying){
  float R=seat.w*r*(.58+.40*lobes(a,form.z))*mix(.35,1.,lying);
  float round=clamp(R/seat.w,0.,.98);
  float y=form.y*seat.w*(sqrt(1.-round*round)-1.)+form.x*lying*(1.-pow(r,2.6))*(.72+.5*lobes(a*1.4+r*3.,form.z+.4));
  return vec3(cos(a)*R,y-.16*(1.-lying),sin(a)*R);
 }
 void place(out vec3 p,out vec3 n){
  vLying=smoothstep(form.w*.55,form.w*.55+.45,climateState.y);
  float r=polar.x,a=polar.y;
  vec3 o=heap(r,a,vLying),e=heap(min(1.,r+.06),a,vLying)-heap(max(0.,r-.06),a,vLying),s=heap(max(r,.05),a+.12,vLying)-heap(max(r,.05),a-.12,vLying);
  n=normalize(cross(s,e)+vec3(0.,1e-4,0.));if(n.y<0.)n=-n;
  p=seat.xyz+o*step(.004,vLying)+breeze(seat.xyz);
 }`
function cushion(rings, segs) {
  const polar = [0, 0],
    index = []
  for (let j = 1; j <= rings; j++)
    for (let i = 0; i < segs; i++) {
      polar.push((j / rings) ** 0.8, ((i + 0.5 * (j % 2)) / segs) * tau)
      const a = 1 + (j - 1) * segs + i,
        b = 1 + (j - 1) * segs + ((i + 1) % segs)
      if (j === 1) index.push(0, b, a)
      else index.push(a - segs, b, a, a - segs, b - segs, b)
    }
  return {
    template: { position: [3, new Array((polar.length / 2) * 3).fill(0)], polar: [2, polar] },
    index
  }
}
const coarse = mobile ? cushion(2, 7) : cushion(3, 9)
export class Heaps {
  constructor() {
    this.seat = []
    this.form = []
  }
  add(x, y, z, radius, thick, bow, seed, late = seed) {
    this.seat.push(x, y, z, radius)
    this.form.push(thick, bow, seed, late)
  }
  mesh(u, base, name, sphere, lead) {
    if (!this.seat.length) return null
    const g = instanced(coarse.template, coarse.index, { seat: [4, this.seat], form: [4, this.form] })
    return snowy(mesh(g, painted(u, base, plain, heapBody, snowFragment, { lead }), name, sphere, 0.5))
  }
}
