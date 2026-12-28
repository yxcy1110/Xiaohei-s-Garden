import { meadowLight } from '#game/world/lighting/meadow-light.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { gateRadius, gateFocus } from '#game/life/gate.mjs'
import { glazeGLSL, sunlitGLSL } from './sward-light.mjs'
import { growth, layers, outer, patches, sorted, swardZones, tileSide } from './sward-rings.mjs'
// Strips have a true bent centreline. Candidate sites snap to the world
// lattice, not the camera. The layers are cumulative (see sward-rings):
// a blade near the kitten joins those already there and replaces none.
import * as T from '#three/three.module.js'
import { mobile } from '#game/mobile.mjs'
import { grainGLSL } from '#game/world/trees/grain.mjs'
import { fewHashes, washUniforms } from '#game/world/trees/wash.mjs'
import { bend, cornerLight, flatFragment, pageSite, pagesOf, pageUniforms } from './sward-pages.mjs'
import {
  fieldGLSL,
  shadowVert,
  shadowFrag,
  shaded,
  soilSample
} from '#game/world/lighting/landscape-shader.mjs'
// What sun, shade, kitten and air do to a blade once it has its paint. The
// desktop works it out for every pixel, a phone at the corners of the blade.
const inLight = `float dep=length(worldAt.xz-focusAt.xz)/${K.toFixed(4)};
  float ao=1.-smoothstep(.128,1.76,dep);
  ao*=1.-smoothstep(.31,1.04,(focusAt.y-worldAt.y)/${K.toFixed(4)});
  float scatter=tip*tip*(.146+windLit);
  c+=scatter*vec3(.152,.168,.059)*mix(1.,.56,weatherPass.z);
  c=glaze(c,gloss*(.10+.90*shade));
  c=dayLight(c,worldAt.xz,shade);
  vec3 friendGap=(friendAt.xyz-worldAt)/${K.toFixed(4)};
  float shadeBuddy=1.-smoothstep(.021,.386,dot(friendGap.xz,friendGap.xz));
  ao=max(ao,friendAt.w*shadeBuddy*(1.-smoothstep(.263,.775,friendGap.y))*.89);
  c*=1.-ao*(.61-.25*tip);
  c*=mix(vec3(.823,.928,.893),vec3(1.),shade*.88);
  c=airlight(c,worldAt);`
// Blades of a finer layer for each one of the layer covering the garden.
const ratio = l => ((layers[l].n / layers[2].n) ** 2).toFixed(4)
const vert =
  shadowVert +
  fieldGLSL +
  soilSample +
  meadowLight +
  sunlitGLSL +
  (mobile ? grainGLSL : '') +
  `
 ${mobile ? pageUniforms : 'attribute vec2 rowStart;'}
 uniform vec4 patchRing; // blades along a row, spacing, growth span, detail layer
 uniform vec4 zones; // near and middle layers, from full to none
 uniform vec2 reach; // the same two limits for the layer being drawn
 uniform float overview,pixelSize,detail;
 const float sizeUnit=${K.toFixed(5)};
 uniform vec2 centre;
 uniform vec4 gateAt[2];
 // Wind under the rim remains visible even beyond the small paw grid.
 vec4 ringWind(vec4 mark,vec2 p,float ground,vec4 ring,inout float mask){
   if(ring.w<=0.||abs((ground-ring.y)/sizeUnit+${gateFocus})>.75)return mark;
   vec2 ray=(p-ring.xz)/sizeUnit;
   float d=length(ray);
   mask*=smoothstep(-.12,0.,d-${gateRadius}*ring.w);
   float weight=(1.-smoothstep(1.45,2.37,d))*ring.w;
   mark.xy+=max(0.,weight-mark.b)*ray/max(.23,d);
   mark.b=max(mark.b,weight);
   return mark;
 }
 ${mobile ? cornerLight(glazeGLSL, inLight) : 'varying vec3 paint,worldAt,gloss;\n varying float tip,windLit;'}
 void main(){
  ${
    mobile
      ? pageSite
      : `float side=position.x,q=position.y;
  float pitch=patchRing.y;
  vec2 cell=rowStart+vec2(float(gl_InstanceID%int(patchRing.x)),0.);
  float a=hash2d(cell+.1621),b=hash2d(cell.yx+vec2(31.44,-81.12));
  vec2 p=(cell+vec2(a,b))*pitch;
  float dist=length(p-centre);`
  }
  // A blade grows at a distance of its own. The span of a layer is wide, so
  // on a run a few scattered blades change by a little in every frame.
  float pick=hash2d(cell*.779+35.77)-.5*patchRing.z;
  float scale=1.-smoothstep(pick,pick+patchRing.z,(dist-reach.x)/(reach.y-reach.x));
  scale*=${mobile ? 'grown' : 'mix(1.,detail,patchRing.w)'};
  // Most sites of a finer layer are still waiting. Leave before any lookup.
  if(scale<.012){
   gl_Position=vec4(2.,2.,2.,1.);
   return;
  }
  vec4 geo=soil(p);
  vec2 site=p/sizeUnit;
  // Everything a layer used to fix by its index now follows the density of
  // the lawn at this very place, which is the same for all three layers.
  vec2 stands=1.-clamp((dist-zones.xz)/(zones.yw-zones.xz),0.,1.);
  stands*=detail*detail;
  float crowd=${mobile ? 'stand' : `1.+dot(stands,vec2(${ratio(0)},${ratio(1)}))`};
  float sparse=1.-.5*(stands.x+stands.y);
  float calm=max(.7*sparse,overview);
  float r=hash2d(cell.yx*1.246+45.1);
  float noise=.48*sin(site.x*1.57+site.y*.676)+.39*sin(site.y*2.158-site.x*.631)+.13*sin(site.y*4.64+site.x*3.705);
  float edge=smoothstep(.835,2.86,geo.g+.241*noise+.28*(r-.5));
  float mask=geo.b*edge;
  float mowed=smoothstep(1.41,4.91,geo.g);
  vec4 eye=viewMatrix*vec4(p.x,geo.r+.27*sizeUnit,p.y,1.);
  // Avoid a framing blade suddenly filling the lens at grazing angles.
  // Thin only the portion crossing the eye-to-kitten segment.
  vec4 subject=viewMatrix*vec4(focusAt+vec3(0.,1.18*sizeUnit,0.),1.);
  float ratio=(projectionMatrix[2][3]*eye.z+projectionMatrix[3][3])/max(.001,projectionMatrix[2][3]*subject.z+projectionMatrix[3][3]);
  float dst=length((eye.xy-subject.xy*ratio)*vec2(1.,.79))/max(.097,ratio)/sizeUnit;
  float cover=smoothstep(.416,1.764,(eye.z-subject.z)/sizeUnit)*(1.-smoothstep(.702,1.73,dst));
  mask*=smoothstep(.26,1.54,-eye.z/sizeUnit)*(1.-cover*.634);
  vec4 clip=projectionMatrix*eye;
  if(scale*mask<.012||eye.z>sizeUnit||abs(clip.x)>clip.w+projectionMatrix[0][0]*sizeUnit*1.42){
   gl_Position=vec4(2.,2.,2.,1.);
   return;
  }
  vec4 mark=footprint(p);
  if(gateAt[0].w+gateAt[1].w>.001){
   mark=ringWind(mark,p,geo.r,gateAt[0],mask);
   mark=ringWind(mark,p,geo.r,gateAt[1],mask);
  }
  vec4 climate=meadowClimate();
  float snow=climate.y,pressed=mark.b;
  vec3 group=heath(p),front=rush(p);
  float sweep=smoothstep(.43,1.,calm);
  float clump=.48*group.x+.39*group.y+.13*group.z;
  float crop=smoothstep(.27,.72,clump+.21*noise);
  float tall=clamp(.404+.423*crop+.227*noise+.315*(r-.384)+.14*geo.a,.17,1.48);
  // From afar the lawn moves in fronts. Single leaves would only shimmer.
  float lean=windStrength(p),wave=nod(group,r)*(1.-.72*calm);
  float longStem=smoothstep(.963,.99,a)*max(.1,tall);
  // Two leaf habits grow in patches on the SAME lattice. A basal rosette
  // has a broad, rolled mid-blade. Seed stems are slim and catch the sun
  // only along their upper third. Neither type becomes a billboard.
  float tuftMix=smoothstep(.31,.84,group.x*.21+group.z*.58+.218*group.y);
  float broad=smoothstep(.68,.96,fract(3.136*r+.7*b))*(.37+.63*tuftMix)*(1.-longStem);
  float skirt=1.-.58*sweep;
  float seed=smoothstep(.51,.89,group.y+.62*group.z-.27)*longStem;
  float h=(.192+.402*tall+.242*longStem)*(.716+.5*b)*(.987+.079*sparse)*sizeUnit;
  h*=mask*(.86+.14*scale)*(1.-.066*calm)*(.462+.538*mowed)*(.975-.085*calm);
  h*=1.-.21*broad*skirt+.145*seed;
  vec2 d=vec2(cos(6.28*b),sin(6.28*b));
  vec2 tuft=vec2(cos(5.1*group.y+1.5*group.x),sin(5.1*group.y+1.5*group.x));
  float theta=a*6.283;
  vec2 n=vec2(cos(theta),sin(theta));
  vec2 tr=normalize(mix(cameraPosition.xz-p,vec2(viewMatrix[0][2],viewMatrix[2][2])*170.,smoothstep(50.,201.,overlook))+vec2(.001));
  // Preserve blade width in profile without rotating its growth path.
  vec2 perp=vec2(-tr.y,tr.x);
  // The turn passes through zero, or a leaf would jump as the lens goes by.
  float turned=dot(perp,n);
  n*=turned/sqrt(turned*turned+.024);
  vec2 flatSide=mix(n,perp,.515+.205*sparse);
  // Fewer blades are broader ones. The covered area changes smoothly.
  float width=${mobile ? '.074*pow(crowd,-.55)' : '.0725*pow(crowd,-.41)'}*sizeUnit*(.69+.57*r+.19*longStem);
  width*=(.913+.22*tall)*(1.+.39*calm);
  float blade=1.+skirt*broad*(2.36*sin(3.14*q)${mobile ? '*(1.-line)' : ''}-.62);
  float plume=smoothstep(.43,.674,q);
  width*=blade*(1.+seed*(1.29*plume-.60)*skirt);
  // Never draw a leaf thinner than the raster can hold. What it gains in
  // width it loses in contrast, instead of sparkling between two pixels.
  float hair=.56*pixelSize*clip.w/projectionMatrix[1][1];
  float solid=clamp(width/max(hair,.0001),.25,1.);
  width=max(width,hair*(1.-q*q*.55));
  vec2 wind=groundWind.xy*(lean*( .349+.094*wave)+.484*front.x)+.074*lean*d;
  vec2 bend=(.34-.192*sweep)*d+.33*tuft+wind*(1.-.24*calm)+vec2(.129,.136)*calm+mark.xy*1.62;
  bend+=skirt*(broad*(.66*d+.17*tuft)+group.z*.12*tuft+.123*d*crop);
  // The lean a whole tuft has in common, for its light seen from afar.
  vec2 hang=bend-(.34-.192*sweep)*d;
  bend/=sqrt(1.+.348*dot(bend,bend));
  hang/=sqrt(1.+.348*dot(hang,hang));
  float curve=q*(.32+.68*q)+broad*.19*q*(1.-q);${mobile ? bend : ''}
  float f=mix(1.,.126,pressed)*mix(1.,.361,snow)*scale;
  float root=geo.r-.036*sizeUnit-.053*geo.a+.102*snow*(1.-mark.a);
  vec2 v=p+flatSide*(width*side*scale)+bend*curve*h*(1.-.34*snow);
  float rise=f*max(.48,1.-.268*dot(bend,bend));
  float Y=root+h*q*rise;
  vec3 P=vec3(v.x,Y,v.y);
  worldAt=P;
  vec4 worldPosition=vec4(P,1.);
  float light=clamp(.046+.71*q+.136*a+.21*longStem+.14*noise,.02,1.);
  float gold=clamp(.526+.332*noise+.62*(clump-.5)+.24*(r-.5),0.,1.);
  vec3 color=turfColour(p,gold,light,weatherPass.w);
  float tint=smoothstep(.306,.695,clump+.077*noise+.091*front.z);
  vec3 loaf=mix(vec3(.099,.239,.029),vec3(.458,.52,.087),tint);
  float warm=smoothstep(.49,.92,group.z*.7+group.x*.3);
  loaf+=vec3(.092,.067,.021)*warm;
  vec3 ink=mix(vec3(.249,.374,.046),vec3(.667,.718,.14),tint);
  vec3 stroke=mix(loaf,ink,smoothstep(.11,.88,q+.2*(group.z-.5)));
  color=mix(color,stroke,(.41+.429*calm)*(1.-weatherPass.w));
  float dash=smoothstep(.51,.676,group.z*.77+.16*group.x+.18*r+.072*noise);
  float gleam=group.z*.54+group.y*.46;
  float strokeEdge=smoothstep(.394,.508,gleam+front.z*.08);
  color*=mix(.641+.22*a+.18*b+.145*q,.819+.095*a+.173*q,sweep);
  color*=mix(vec3(1.),mix(vec3(.598,.767,.742),vec3(1.12,1.08,.954),strokeEdge),(.282+.53*sweep)*(1.-weatherPass.z));
  color+=vec3(.145,.094,.049)*dash*q*(.46+sweep);
  color*=1.-.174*sweep*(1.-smoothstep(.172,.534,clump));

  color*=.984-.151*front.x+.312*front.y+.189*front.z;
  color+=vec3(.204,.171,.055)*(front.y+.306*front.x)*smoothstep(.31,.923,q);
  // Bending the stems exposes their cooler underside, with a warm rim on
  // either side of the paw track. Only the spring field supplies pressure.
  // Strokes turn from a cooler folded face towards a lit edge.
  // Keep the broad shape legible on the middle ring, merge it with
  // the painted base colour at distance instead of adding fine glitter.
  float edgeLight=.5+side*dot(sunVector.xz,flatSide)*.5;
  float fleck=smoothstep(.422,.63,clump-.17*noise-.06*front.x);
  vec3 tintLeaf=mix(vec3(.582,.765,1.147),vec3(.955,1.016,.923),fleck);
  color*=mix(vec3(1.),tintLeaf,(.81+.16*skirt)*(1.-weatherPass.w));
  color*=1.+(.29*broad+.133)*skirt*(edgeLight-.51);
  color+=vec3(.071,.105,.031)*broad*q*(1.-weatherPass.w);
  color=mix(color,vec3(.896,.72,.31)+vec3(.126,.191,.22)*q,clamp(.82*seed*plume,0.,1.));
  float parted=length(mark.xy);
  color=mix(color,color*vec3(.181,.432,.51),smoothstep(.035,.84,pressed));
  color+=vec3(.088,.081,.026)*(1.-pressed)*parted*q;
  // Wet blades are deeper in colour, spring ones fresher at the tip and
  // winter ones straw-coloured. All three are zero without the climate.
  color*=1.-climate.x*vec3(.21,.15,.19)*(1.-.35*q);
  color*=mix(vec3(1.),vec3(.93,1.075,.87),climate.z*q*(1.-weatherPass.w));
  color=mix(color,vec3(.49,.415,.225)*(.42+.86*q),climate.w*.58*(1.-.4*a));
  color=mix(color,mix(loaf,ink,.35+.3*q)*.86,(1.-solid)*.55*(1.-snow)*(1.-weatherPass.w));
  color=mix(color,vec3(.73,.803,.88)*(.621+.418*q),snow*(.74+.24*q));
  paint=color;
  // Three strata share the light: shaded feet, leaves lit through, and the
  // crowns where it glides along the bend. Whole tufts respond together,
  // and the wind moves the highlight only because it moves the leaves.
  vec3 eyeward=sightFrom(P);
  float slope=(.32+1.36*q+broad*.19*(1.-2.*q))*(1.-.34*snow);
  vec3 stem=normalize(vec3(mix(bend,hang,.82*calm)*slope,max(.14,rise)).xzy);
  vec3 leafWide=normalize(vec3(flatSide.x,.30*side*(1.-.6*calm),flatSide.y));
  vec2 sun=leafSun(stem,leafWide,eyeward,calm,climate.x);
  float crown=smoothstep(.16,.86,q)*(1.-.55*q*q*(1.-calm));
  float ridge=smoothstep(.33,.66,clump+.10*noise+.22*front.x);
  float mass=mix(.26,1.,ridge);
  float open=lightLevel*(1.-.72*cloudField(p))*(1.-.80*pressed);
  gloss=sunTint()*crown*mass*sun.x*(.31+.26*climate.x+.40*front.x+.15*front.y);
  gloss+=mix(vec3(.25,.35,.034),vec3(.46,.23,.035),max(weatherPass.w,.6*airDrift.w))
   *(q*(1.35-.6*q))*sun.y*(.20+.80*mass)*(1.-.45*climate.x);
  // Hollows between the lit crowns keep the depth of the grass sea.
  paint*=mix(1.,mix(.76,1.02,ridge),(1.-.50*q)*(1.-snow));
  gloss*=open;
  // A wet leaf also carries a little of the grey sky, sun or no sun.
  gloss+=climate.x*vec3(.105,.135,.142)*crown*mass*(1.-abs(eyeward.y))*(.45+.55*lightLevel);
  gloss*=(1.-.86*snow)*mix(.62,1.,solid)*meadowGloss();
  windLit=lean*.054+wave*.027*groundWind.z+.049*tall+.192*front.y;
  tip=q;
  vec3 transformedNormal=mat3(viewMatrix)*vec3(0.,1.,0.);
  gl_Position=projectionMatrix*viewMatrix*worldPosition;
  ${mobile ? 'worldPosition.y=max(Y,geo.r+.04*sizeUnit);\n' : ''}#include <shadowmap_vertex>${mobile ? '\n  settle(shadeHere());' : ''}
 }`
const frag =
  shadowFrag +
  fieldGLSL +
  glazeGLSL +
  `
 varying vec3 paint,worldAt,gloss;
 varying float tip,windLit;
 void main(){
  vec3 c=paint;
  float shade=getShadowMask();
  ${inLight}
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
 }`
function strip(steps) {
  const g = new T.InstancedBufferGeometry(),
    vertices = [],
    tri = []
  for (let i = 0; i < steps; i++) {
    const z = i / steps,
      s = (1 - z * z) * (0.91 + 0.12 * Math.sin(z * 3.1))
    vertices.push(-s, z, 0, s, z, 0)
    const k = i * 2
    tri.push(k, k + 1, k + 2)
    if (i < steps - 1) tri.push(k + 1, k + 3, k + 2)
  }
  vertices.push(0, 1, 0)
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  g.setIndex(tri)
  g.instanceCount = 0
  return g
}
// Compact the desktop lattice once. Keep the order of the blades within a
// tile and their exact integer coordinates: every variation in the shader
// comes from these two numbers. The long rows of the distant layer stay
// whole, the two finer layers can drop pieces of five blades at a time.
function plantedRows(texture, tiles, n, run) {
  const { data, width } = texture.image,
    pitch = (tileSide / n / 272) * width
  // The root can be anywhere in its cell. Include the two texels straddling
  // either end for the linear filter, plus a little room for GPU rounding.
  const first = x => Math.max(0, Math.floor(width * 0.5 + x * pitch - 0.51))
  const end = x => Math.min(width, Math.ceil(width * 0.5 + x * pitch + 0.51))
  function planted(x, top, bottom) {
    const left = first(x),
      right = end(x + run)
    for (let z = top; z < bottom; z++)
      for (let i = left; i < right; i++) if (data[4 * (z * width + i) + 2] >= 0x2100) return true
    return false
  }
  const rows = new Int16Array((2 * n * n) / run)
  for (const t of tiles) {
    let size = 0
    for (let z = t.j * n; z < (t.j + 1) * n; z++) {
      const top = first(z),
        bottom = end(z + 1)
      for (let x = t.i * n; x < (t.i + 1) * n; x += run)
        if (planted(x, top, bottom)) {
          rows[size++] = x
          rows[size++] = z
        }
    }
    t.rows.push(rows.slice(0, size))
  }
}
export function sward(parent, u) {
  if (mobile)
    return pagesOf(parent, u, (uniforms, other) =>
      shaded({ ...uniforms, ...washUniforms }, fewHashes(vert), flatFragment, other)
    )
  const levels = [],
    tiles = patches(u.terra.value).map(t => ({ ...t, rows: [] })),
    ordered = sorted(tiles),
    side = tileSide,
    halfTile = side * Math.SQRT1_2
  const shared = {
    centre: { value: new T.Vector2() },
    zones: { value: new T.Vector4() },
    overview: { value: 0 },
    detail: { value: 1 },
    pixelSize: { value: 0.002 }
  }
  const view = new T.Matrix4(),
    frustum = new T.Frustum(),
    canvas = new T.Vector2()
  const stats = { blocks: tiles.length, triangles: 0, blades: 0, tiles: [0, 0, 0], heightScale: K }
  for (const { name, n, steps } of layers) {
    const reach = { value: new T.Vector2() },
      run = n % 5 === 0 ? 5 : n
    plantedRows(u.terra.value, tiles, n, run)
    const mat = shaded(
      {
        ...u,
        ...shared,
        reach,
        patchRing: { value: new T.Vector4(run, side / n, growth, levels.length < 2 ? 1 : 0) }
      },
      vert,
      frag,
      { side: T.DoubleSide }
    )
    const geo = strip(steps)
    const size = tiles.reduce((sum, t) => sum + t.rows[levels.length].length, 0)
    const rows = new T.InstancedBufferAttribute(new Int16Array(size), 2, false, run)
    rows.setUsage(T.DynamicDrawUsage)
    rows.onUpload(() => rows.clearUpdateRanges())
    geo.setAttribute('rowStart', rows)
    const mesh = new T.Mesh(geo, mat)
    mesh.name = '风吹草甸 · ' + name
    mesh.receiveShadow = true
    mesh.castShadow = false
    mesh.frustumCulled = false
    mesh.userData = { reach, rows, previous: [] }
    mesh.onBeforeRender = renderer => {
      shared.pixelSize.value = 2 / Math.max(1, renderer.getDrawingBufferSize(canvas).y)
    }
    parent.add(mesh)
    levels.push(mesh)
  }
  return {
    levels,
    stats,
    update(p, cam, quality = 1, lens = null) {
      const dx = cam.position.x - p.x,
        dz = cam.position.z - p.z
      const span = Math.hypot(dx, dz),
        offset = Math.min(0.137, (1.6 * K) / Math.max(span, 0.1))
      const f = shared.centre.value.set(p.x + dx * offset, p.z + dz * offset)
      frustum.setFromProjectionMatrix(
        view.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
        cam.coordinateSystem
      )
      const m = cam.matrixWorldInverse.elements,
        M = cam.projectionMatrix.elements
      const z = p.x * m[2] + p.y * m[6] + p.z * m[10] + m[14]
      const apparent = ((M[11] * (lens == null ? z : -lens) + M[15]) * 2.6746) / M[5] / K
      // Even in the full tray, keep actual moving blades over the four pads,
      // flowers, the trail behind a sprint and the wind in front of the face.
      const zones = swardZones(apparent, quality, u.renderBudget.value.x)
      shared.zones.value.set(...zones.near, ...zones.mid)
      shared.overview.value = zones.overview
      shared.detail.value = zones.detail
      const spans = [zones.near, zones.mid, zones.whole],
        order = ordered(-m[2], -m[10])
      stats.blades = stats.triangles = 0
      levels.forEach((mesh, l) => {
        const { rows, previous, reach } = mesh.userData,
          limit = outer(spans[l]) + halfTile
        reach.value.set(...spans[l])
        let count = 0,
          size = 0,
          changed = false
        if (l === 2 || zones.detail > 0.012)
          for (const t of order) {
            if ((t.x - f.x) ** 2 + (t.z - f.y) ** 2 > limit * limit) continue
            if (!frustum.intersectsBox(t.box)) continue
            // A moving camera usually sees exactly the same rows. Rebuild
            // only after the first change in visibility or drawing order.
            const part = t.rows[l]
            if (!part.length) continue
            if (previous[count] !== part) changed = true
            if (changed) rows.array.set(part, size)
            previous[count++] = part
            size += part.length
          }
        previous.length = count
        mesh.visible = count > 0
        const g = mesh.geometry
        g.instanceCount = (size / 2) * rows.meshPerAttribute
        stats.tiles[l] = count
        stats.blades += g.instanceCount
        stats.triangles += (g.instanceCount * g.index.count) / 3
        if (changed) {
          rows.clearUpdateRanges()
          rows.addUpdateRange(0, size)
          rows.needsUpdate = true
        }
      })
    }
  }
}
