// Butterflies drawn from plain states (see butterfly-flight.mjs).
//
//  const flock=butterflies(scene)
//  flock.update(states,env.air,camera)     // every draw
//  flock.meshes                            // hand to the pond as "skip"
//
// The picture depends on the states and the weather only, never on the time
// between two draws. Hinged, flexing wings, legs, feelers and the shadow all
// run in one vertex shader; veins, scales and colour bands are analytic.
import * as T from '#three/three.module.js'
import { K } from '#game/world/terrain/units.mjs'
import { geometry, hinges } from './butterfly-model.mjs'
const smooth = (a, b, x) => ((x = Math.min(1, Math.max(0, (x - a) / (b - a)))), x * x * (3 - 2 * x))
const room = 16,
  close = 8.5,
  far = 95
const vec = v => 'vec3(' + v.map(q => q.toFixed(4)).join(',') + ')'
const poseGLSL = `
 attribute vec4 rig,web;attribute vec2 plan;attribute vec3 tone;
 attribute vec4 seat,turn,beat,look;
 varying vec4 vWeb,vRig;varying vec3 vTone,vLook;varying vec2 vPlan;
 vec3 flySpin(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
 vec3 flyRoll(vec3 v,float a){float c=cos(a),s=sin(a);return vec3(v.x*c-v.y*s,v.x*s+v.y*c,v.z);}
 vec3 flySweep(vec3 v,float a){float c=cos(a),s=sin(a);return vec3(v.x*c+v.z*s,v.y,v.z*c-v.x*s);}
 // beat: phase, stroke strength, sitting, openness. look: breed, visible, seed, tremor
 void flutterBy(out vec3 P,out vec3 N){
  vec3 p=position,n=normal;
  float kind=rig.x,side=rig.y,r=rig.z,air=1.-beat.z;
  if(kind>.5&&kind<2.5){
   float hind=step(1.5,kind);
   // Tips and trailing edges arrive late: the membrane bends as it pushes.
   float late=beat.x-.62*r*r-.42*rig.w*r-.36*hind;
   float stroke=mix(.38,.30,hind)+mix(1.05,.90,hind)*cos(late);
   float glide=mix(.24,.12,hind)+.10*r*r+look.w*(.035+.05*r)*sin(look.z*2.+r*2.+side*.6);
   float fly=mix(glide,stroke,beat.y);
   float sit=mix(mix(1.475,1.425,hind),mix(.17,.08,hind),beat.w)+look.w*.035*r*sin(look.z*3.+r*3.);
   float a=mix(fly,sit,beat.z);
   float s=mix(mix(-.03+.13*beat.y*cos(late+.9)+.13*(1.-beat.y),-.03,hind),mix(mix(.60,.04,hind),mix(.13,.02,hind),beat.w),beat.z);
   p=flyRoll(flySweep(p,s),a);n=flyRoll(flySweep(n,s),a);
   p+=mix(${vec(hinges.fore)},${vec(hinges.hind)},hind);
   p.x*=side;n.x*=side;
  }else if(kind>2.5&&kind<3.5){
   p.y+=r*r*(.010*sin(beat.x-1.1)*beat.y+.010*look.w*sin(look.z*2.+side)-.012*air);
   p.x+=side*r*r*.012*sin(look.z+side*1.4);
  }else if(kind>3.5&&kind<4.5){
   // Legs trail folded in flight and reach out for the landing.
   p=mix(p,vec3(p.x*.42,-.017+p.y*.24,p.z-.060*r),air);
  }else if(kind>4.5&&kind<5.5){
   p.y+=r*r*(-.020*beat.z*(1.-beat.w)-.022*cos(beat.x-.5)*beat.y*air+.006*air);
  }
  P=seat.xyz+flySpin(turn,p*seat.w);N=flySpin(turn,n);
  vRig=rig;vWeb=web;vTone=tone;vPlan=plan;vLook=look.xyz;
 }
`
const paintGLSL = `
 varying vec4 vWeb,vRig;varying vec3 vTone,vLook;varying vec2 vPlan;
 vec3 flyGlow;float flyThin;float flyGloss;
 float flyHash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
 float flyNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(flyHash(i),flyHash(i+vec2(1,0)),f.x),mix(flyHash(i+vec2(0,1)),flyHash(i+1.),f.x),f.y);}
 float flyDisc(vec2 p,vec2 c,float r,float soft){return 1.-smoothstep(r-soft,r+soft,length(p-c));}
 vec3 flyCoat(float kind,float face){
  vec3 c=vTone;
  if(kind<.5||kind>4.5&&kind<5.5){float q=flyNoise(vec2(vPlan.x*160.,vPlan.y*70.+vWeb.z*9.));c*=.80+.42*q;c+=.10*vTone*pow(1.-face,2.);}
  else if(kind>5.5&&kind<6.5){flyGloss=1.;c+=vec3(.05,.07,.09)*pow(1.-face,2.);}
  else if(kind>6.5){flyThin=.35;flyGlow=c;c*=.74+.36*vRig.z;}
  return c;
 }
 vec3 flyWing(float kind,float face){
  bool hind=kind>1.5,upper=gl_FrontFacing;
  vec2 p=vPlan;float dv=vWeb.x,dm=vWeb.y,s=vWeb.z,cell=floor(vWeb.w+.5),r=vRig.z,b=vLook.x;
  float aa=max(fwidth(dv),1e-5),fine=1.-smoothstep(.0035,.012,aa);
  // Veins taper from the root. Below a pixel they fade instead of crawling.
  float w=mix(.0024,.0009,smoothstep(.1,1.,r));
  float vein=(1.-smoothstep(w,w+aa*1.2,dv))*min(1.,w*2.4/aa+.12);
  float soft=1.-smoothstep(0.,.011,dv);
  // Rows of scales run across the cells, a few of them always catch the light.
  float line=flyNoise(vec2(s*7.+cell*13.,dm*46.+r*9.))-.5;
  float dust=(flyHash(floor(vec2(p.x*620.+p.y*90.,p.y*430.)))-.5)*(1.-smoothstep(.0008,.0026,aa));
  float fur=1.-smoothstep(.02,.17,length(p-vec2(0.,hind?-.05:.0)));
  float fringe=1.-smoothstep(.0028,.0028+max(aa,.0012),dm);
  float tuck=hind?smoothstep(.02,.075,p.y+.10*p.x)*.8:0.;
  vec3 c;
  if(b<.5){
   // 鹅黄: gosling down near the body, warmer at the rim, cocoa wing tip.
   vec3 root=vec3(1.,.885,.41),rim=vec3(1.,.735,.135);
   c=mix(root,rim,smoothstep(.10,1.05,r+line*.10));
   if(hind)c=mix(c,vec3(1.,.86,.33),.45);
   if(!upper)c=mix(c,vec3(1.,.885,.45),.52);
   c=mix(c,vec3(.84,.47,.06),(soft*.15+vein*.50)*(.35+.65*fine));
   if(!hind){
    float tip=smoothstep(.015,.150,p.y-.10*p.x+.045)*smoothstep(.255,.40,p.x);
    float band=(.004+.040*tip)*(1.+.20*s*s+line*.16);
    float edge=1.-smoothstep(band*.70,band*1.18+aa,dm);
    c=mix(c,mix(vec3(.36,.135,.030),vec3(.72,.33,.04),smoothstep(band*.2,band*1.1,dm)),edge*(upper?.94:.42)*smoothstep(.02,.3,tip));
    float eye=flyDisc(p*vec2(1.,.86),vec2(.236,.062),.0105,.003);
    c=mix(c,upper?vec3(.50,.19,.03):vec3(.86,.50,.12),eye*.88);
   }else{
    float eye=flyDisc(p,vec2(.196,-.028),.0135,.004);
    c=mix(c,upper?vec3(1.,.46,.05):vec3(.93,.47,.12),eye*.72);
    if(!upper)c=mix(c,vec3(1.,.93,.70),flyDisc(p,vec2(.196,-.028),.0055,.002)*.8);
   }
   float bead=1.-smoothstep(.0050,.0085,length(vec2(dv,dm)));
   c=mix(c,vec3(.52,.21,.05),bead*(hind?.62:.35)*step(cell,8.5)*step(.5,cell));
   c=mix(c,vec3(1.,.90,.52),fringe*.55*(1.-bead));
   c=mix(c,vec3(1.,.90,.55),fur*.50);
   flyThin=1.;flyGlow=c*vec3(1.08,1.,.70);
  }else if(b<1.5){
   // 奶油白: ivory with a lemon breath, sage veins and soft grey corners.
   c=mix(vec3(.93,.86,.62),vec3(.955,.915,.79),smoothstep(.05,.7,r+line*.12));
   if(!upper)c=mix(c,hind?vec3(.955,.885,.60):vec3(.95,.91,.76),.70);
   c=mix(c,vec3(.55,.51,.33),(soft*.12+vein*.50)*(.35+.65*fine));
   vec3 ash=vec3(.150,.130,.112);
   if(!hind){
    float tip=smoothstep(.085,.18,p.y-.10*p.x+.030)*smoothstep(.27,.41,p.x);
    float band=(.003+.062*tip)*(1.+.42*(1.-s*s)*-.6+line*.3);
    c=mix(c,ash,(1.-smoothstep(band*.55,band*1.25+aa,dm))*(upper?.80:.28)*smoothstep(.04,.35,tip));
    float spot=max(flyDisc(p,vec2(.332,.046),.0195,.005),flyDisc(p*vec2(1.,.9),vec2(.262,-.022),.0165,.005));
    c=mix(c,ash,spot*(.86+line*.4)*(upper?.82:.55));
   }else c=mix(c,ash,flyDisc(p,vec2(.236,.018),.0165,.006)*(upper?.66:.2));
   float base=1.-smoothstep(.03,.15,length(p));
   c=mix(c,vec3(.42,.43,.34),base*(.40+line*.5));
   c=mix(c,vec3(1.,.97,.88),fringe*.5);
   flyThin=1.;flyGlow=c*vec3(1.04,1.,.84);
  }else{
   // 蓝凤蝶: ink velvet, a river of blue scales, coral moons on the hindwing.
   vec3 inkCol=mix(vec3(.010,.018,.050),vec3(.022,.040,.105),smoothstep(-.4,.5,line));
   float inside=smoothstep(.0020,.0125,dv+line*.004);
   float turn=pow(1.-face,1.4);
   vec3 blue=mix(vec3(.028,.180,.660),vec3(.085,.455,.770),smoothstep(-.12,.19,p.y+.35*(p.x-.2)+line*.14));
   blue=mix(blue,vec3(.185,.170,.760),turn*.75);
   float river,m=1.-s*s;
   if(!hind)river=smoothstep(.036,.060,dm+.013*m)*(1.-smoothstep(.115,.235,dm-.02*m))*step(cell,19.);
   else river=smoothstep(.052,.074,dm+.010*m)*(1.-.86*smoothstep(.0,.085,-p.x+.075));
   river=cell>20.5?0.:river*(hind?mix(.55,1.,smoothstep(.16,.02,abs(p.y+.09))):mix(.70,1.,smoothstep(-.03,.10,p.y)));
   if(hind&&cell>19.5&&cell<20.5)river=.92;
   float sprinkle=smoothstep(.30,.5,flyHash(floor(vec2(p.x*330.,p.y*330.)))-.0)*.20*(1.-smoothstep(.0014,.004,aa));
   c=mix(inkCol,blue,clamp(river*inside*(.90+line*.5)+sprinkle*(1.-river)*smoothstep(.02,.05,dm)*.55,0.,1.));
   if(hind&&cell>1.5&&cell<8.5){
    float arc=abs(dm-(.028+.013*s*s));
    float moon=(1.-smoothstep(.0052,.0088,arc+.004*abs(s)))*(1.-smoothstep(.58,.80,abs(s)));
    c=mix(c,mix(vec3(.96,.23,.17),vec3(1.,.55,.36),smoothstep(-.3,.4,line)),moon*(upper?.90:1.));
   }
   float nick=fringe*smoothstep(.70,.25,abs(s))*step(cell,8.5);
   c=mix(c,vec3(.80,.78,.70),nick*.85);
   if(!upper){
    vec3 pale=mix(vec3(.075,.070,.095),vec3(.21,.19,.22),smoothstep(.0,.014,dv)*smoothstep(.02,.09,dm)*(1.-smoothstep(.12,.26,dm)));
    c=mix(c,pale,.74*(1.-smoothstep(.2,.5,c.r)));
   }
   c=mix(c,inkCol*1.2,vein*.8);
   c=mix(c,vec3(.035,.055,.12),fur*.65);
   flyThin=.20;flyGlow=mix(c,vec3(.05,.17,.42),.5);
   flyGloss=.34*river*inside*(upper?1.:.15);
  }
  // Tilted scales: a satin bloom at grazing angles, one flank of every cell.
  c*=1.+.075*s*fine+.20*dust+.10*line;
  c+=c*(b>1.5?.35:.16)*pow(1.-face,3.);
  flyGlow*=1.-.50*vein;flyGlow*=1.-.45*tuck;flyThin*=1.-.25*fur;
  return max(c,vec3(0.));
 }
 vec3 flyPaint(vec3 N,vec3 V){
  float kind=vRig.x,face=abs(dot(N,V));vec3 c=vec3(0.);
  flyThin=0.;flyGloss=0.;flyGlow=vec3(0.);
  if(kind>.5&&kind<2.5)c=flyWing(kind,face);else c=flyCoat(kind,face);
  return c;
 }
`
const alphaGLSL = `
 if(vLook.y<.999){float d=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));if(vLook.y<=d)discard;}
`
// Lambert, plus the sun shining through the membrane from behind.
const softLight = T.ShaderChunk.lights_lambert_pars_fragment.replace(
  /\tfloat dotNL = [\s\S]*?material\.diffuseColor \);\n/,
  `
 float nl=dot(geometryNormal,directLight.direction);
 float wrap=.18+.24*flyThin,front=saturate((nl+wrap)/(1.+wrap)),back=saturate(.20-nl*1.12)*flyThin;
 reflectedLight.directDiffuse+=directLight.color*(front*BRDF_Lambert(material.diffuseColor)+back*BRDF_Lambert(flyGlow));
 vec3 halfway=normalize(directLight.direction+geometryViewDir);
 float spark=pow(saturate(dot(geometryNormal,halfway)),flyGloss>.6?90.:16.);
 reflectedLight.directDiffuse+=directLight.color*flyGloss*spark*(flyGloss>.6?vec3(.55):mix(vec3(.02,.10,.20),material.diffuseColor,.55))*.6;
`
)
function materials() {
  if (!softLight.includes('flyThin')) throw Error('butterfly: Lambert 着色块与 three r180 不符')
  const skin = new T.MeshLambertMaterial({ side: T.DoubleSide })
  skin.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + poseGLSL)
      .replace('#include <beginnormal_vertex>', 'vec3 flyP,objectNormal;flutterBy(flyP,objectNormal);')
      .replace('#include <begin_vertex>', 'vec3 transformed=flyP;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <lights_lambert_pars_fragment>', paintGLSL + '\n' + softLight)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + alphaGLSL)
      // A membrane gathers skylight on both of its faces.
      .replace(
        '#include <lights_fragment_end>',
        '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse*=1.+.60*flyThin;'
      )
      // Hair lies in every direction; light it by the coat, not by its blade.
      .replace(
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nif(vRig.x>6.5)normal=normalize(vNormal);\ndiffuseColor.rgb=flyPaint(normal,normalize(vViewPosition));'
      )
  }
  skin.customProgramCacheKey = () => 'butterfly'
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide })
  depth.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + poseGLSL)
      .replace('#include <begin_vertex>', 'vec3 flyP,flyN;flutterBy(flyP,flyN);vec3 transformed=flyP;')
    s.fragmentShader =
      'varying vec3 vLook;\n' +
      s.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\n' + alphaGLSL
      )
  }
  depth.customProgramCacheKey = () => 'butterfly depth'
  return { skin, depth }
}
export function butterflies(scene) {
  const { skin, depth } = materials(),
    meshes = [],
    lists = []
  for (let breed = 0; breed < 3; breed++)
    for (let lod = 0; lod < 2; lod++) {
      const g = geometry(breed, lod),
        buffer = new T.InstancedInterleavedBuffer(new Float32Array(room * 16), 16, 1).setUsage(
          T.DynamicDrawUsage
        )
      ;['seat', 'turn', 'beat', 'look'].forEach((k, i) =>
        g.setAttribute(k, new T.InterleavedBufferAttribute(buffer, 4, i * 4))
      )
      const mesh = new T.Mesh(g, skin)
      mesh.name = ['鹅黄粉蝶', '奶油粉蝶', '蓝凤蝶'][breed] + (lod ? ' 远' : ' 近')
      mesh.customDepthMaterial = depth
      mesh.castShadow = mesh.receiveShadow = true
      mesh.frustumCulled = false
      mesh.matrixAutoUpdate = false
      mesh.visible = false
      mesh.raycast = () => {}
      scene.add(mesh)
      meshes.push(mesh)
      lists.push({ mesh, buffer, n: 0 })
    }
  const eye = new T.Vector3(),
    turn = new T.Quaternion(),
    angles = new T.Euler(0, 0, 0, 'YXZ')
  function update(states, air, camera) {
    for (const l of lists) l.n = 0
    eye.setFromMatrixPosition(camera.matrixWorld)
    const e = camera.projectionMatrix.elements,
      M = camera.matrixWorldInverse.elements
    const zoom = 2.6746 / e[5] / K
    for (const s of states) {
      const x = s.x * K,
        y = s.y * K,
        z = s.z * K
      const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z) / K
      const projected = (e[11] * (x * M[2] + y * M[6] + z * M[10] + M[14]) + e[15]) * zoom
      // A butterfly crossing right in front of the lens dissolves instead of
      // filling the picture.
      const shown = s.visible * smooth(0.42, 0.95, d)
      if (shown < 0.02 || projected > far || projected < 0.01) continue
      const l = lists[s.breed * 2 + (projected > close ? 1 : 0)]
      if (l.n >= room) continue
      const o = l.n++ * 16,
        a = l.buffer.array
      // The body rocks against every stroke, nose up as the wings come down.
      angles.set(-s.pitch - s.power * (1 - s.rest) * 0.15 * Math.sin(s.beat + 0.35), s.yaw, s.roll)
      turn.setFromEuler(angles)
      a[o] = x
      a[o + 1] = y
      a[o + 2] = z
      a[o + 3] = s.size * K
      a[o + 4] = turn.x
      a[o + 5] = turn.y
      a[o + 6] = turn.z
      a[o + 7] = turn.w
      a[o + 8] = s.beat
      a[o + 9] = s.power
      a[o + 10] = s.rest
      a[o + 11] = s.open
      a[o + 12] = s.breed
      a[o + 13] = shown
      a[o + 14] = (air.run * 2.1 + s.home * 1.7) % (Math.PI * 2)
      a[o + 15] = Math.min(1.4, 0.25 + air.wind * 0.45 + air.rain * 0.5)
    }
    for (const { mesh, buffer, n } of lists) {
      mesh.visible = n > 0
      mesh.geometry.instanceCount = n
      if (!n) continue
      buffer.clearUpdateRanges()
      buffer.addUpdateRange(0, n * 16)
      buffer.needsUpdate = true
    }
  }
  return { update, meshes }
}
