// Painted stone for the arched bridge: flat washes with a firm brush edge, a
// brown pencil line along every joint, cream tops and cool sides, moss that
// starts in the joints. Fine grain comes from one small volume made at start.
// Light, clouds, rain, snow and autumn follow the uniforms of landUniforms().
import * as T from '#three/three.module.js'
import { fieldGLSL } from '#game/world/lighting/landscape-shader.mjs'
import { random, clamp, tau } from './span-kit.mjs'
// Twelve periodic cells of gradient noise. Alpha is the value, rgb its own
// gradient, so relief needs no screen derivatives and fades with the mips.
let volume = null
function grain() {
  if (volume) return volume
  const cells = 12,
    per = 4,
    n = cells * per,
    V = new Float32Array(n ** 3),
    D = new Uint8Array(n ** 3 * 4),
    L = new Float32Array(cells ** 3 * 3),
    r = random(211)
  for (let i = 0; i < L.length; i += 3) {
    const y = r() * 2 - 1,
      a = r() * tau,
      h = Math.sqrt(1 - y * y)
    L[i] = h * Math.cos(a)
    L[i + 1] = y
    L[i + 2] = h * Math.sin(a)
  }
  const part = Array.from({ length: per }, (_, i) => (i + 0.5) / per),
    ease = part.map(t => t * t * t * (t * (t * 6 - 15) + 10)),
    mix = (a, b, t) => a + (b - a) * t
  const at = (i, j, k, u, v, w) => {
    const o = ((i % cells) + (j % cells) * cells + (k % cells) * cells * cells) * 3
    return L[o] * u + L[o + 1] * v + L[o + 2] * w
  }
  let power = 0
  for (let z = 0, o = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++, o++) {
        const i = (x / per) | 0,
          j = (y / per) | 0,
          k = (z / per) | 0,
          u = part[x % per],
          v = part[y % per],
          w = part[z % per],
          a = ease[x % per],
          b = ease[y % per],
          c = ease[z % per]
        const row = (e, f) =>
          mix(at(i, j + e, k + f, u, v - e, w - f), at(i + 1, j + e, k + f, u - 1, v - e, w - f), a)
        V[o] = mix(mix(row(0, 0), row(1, 0), b), mix(row(0, 1), row(1, 1), b), c)
        power += V[o] * V[o]
      }
  const gain = 0.185 / Math.sqrt(power / V.length)
  for (let i = 0; i < V.length; i++) V[i] = clamp(0.5 + V[i] * gain)
  const read = (x, y, z) => V[((x + n) % n) + ((y + n) % n) * n + ((z + n) % n) * n * n],
    pack = d => Math.round(255 * clamp((d * per) / 8 + 0.5))
  for (let z = 0, o = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++, o += 4) {
        D[o] = pack(read(x + 1, y, z) - read(x - 1, y, z))
        D[o + 1] = pack(read(x, y + 1, z) - read(x, y - 1, z))
        D[o + 2] = pack(read(x, y, z + 1) - read(x, y, z - 1))
        D[o + 3] = Math.round(255 * V[o / 4])
      }
  const t = new T.Data3DTexture(D, n, n, n)
  t.format = T.RGBAFormat
  t.type = T.UnsignedByteType
  t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return (volume = t)
}
const vertexHead = `
attribute vec4 tone,info;attribute float kind;
varying vec3 vP,vG;varying vec4 vTone,vInfo;varying float vKind;
`
const sway = `
 #ifdef SPAN_GREEN
 if(kind>4.5&&kind<5.5){
  vec2 q=position.xz-airDrift.xy*5.6;
  float f=.48*sin(dot(q,vec2(.403,.166)))+.33*sin(dot(q,vec2(-.136,.49)))+.19*sin(dot(q,vec2(.762,.678)));
  float gust=groundWind.z*(.57+.79*smoothstep(-.83,.91,f)),wave=sin(2.87*groundWind.w+dot(position.xz,vec2(-1.64,2.14))+tone.a*4.);
  vec2 push=groundWind.xy*gust*(.42+.17*wave)*info.w;transformed.xz+=push;transformed.y-=.30*length(push);
 }else if(kind>6.5){
  // Each leaf arrives at its own moment of the autumn slider.
  transformed=mix(tone.rgb,position,smoothstep(.0,.45,weatherPass.w*1.45-tone.a));
 }
 #endif
`
const library = `precision highp sampler3D;
varying vec3 vP,vG;varying vec4 vTone,vInfo;varying float vKind;
uniform sampler3D spanGrain;uniform mat3 normalMatrix;
float gGloss=0.,gSharp=36.,gOcc=1.,gPx=0.,gBounce=0.,gThrough=0.;vec3 gNormal=vec3(0.,1.,0.);
vec4 N(vec3 p){vec4 t=texture(spanGrain,p/12.);return vec4((t.rgb-.5)*4.,t.a);}
const mat3 R1=mat3(0.,.8,.6,-.8,.36,-.48,-.6,-.48,.64),R2=R1*R1;
vec4 P1(vec3 p,float f,float o){vec4 t=N(R1*p*f+o);return vec4(t.xyz*R1,t.w);}
vec4 P2(vec3 p,float f,float o){vec4 t=N(R2*p*f+o);return vec4(t.xyz*R2,t.w);}
// One wash of paint: flat inside, with a firm but slightly dry edge.
float wash(float v,float at,float soft){return smoothstep(at-soft,at+soft,v);}
void mossy(inout vec3 c,inout vec3 g,float m,float lump,vec4 e,vec4 h,vec4 f){
 float tuft=.40*e.w+.36*h.w+.24*f.w;
 vec3 k=mix(vec3(.088,.086,.034),vec3(.182,.172,.056),wash(tuft,.43,.05));
 k=mix(k,vec3(.350,.325,.108),wash(tuft,.545,.045)*(.30+.9*lump));
 k=mix(k,k*vec3(2.0,1.10,.62),.72*weatherPass.w);
 c=mix(c,k,m);g=mix(g,e.xyz*.11+h.xyz*.12+f.xyz*.10,m);
}
void stoneFace(inout vec3 c,vec3 n,float kd,inout vec3 g){
 float sd=vTone.a,rim=vInfo.x,arris=vInfo.y;
 float isTread=step(.5,kd)*step(kd,1.5),isCarved=step(1.5,kd)*step(kd,2.5),isVault=step(3.5,kd)*step(kd,4.5);
 vec3 p=vP+sd*vec3(37.,19.,53.);
 vec4 a=P1(p,.17,0.),b=P2(p,.46,3.),d=P1(p,1.45,5.),e=P2(p,4.1,1.),h=P1(p,12.3,8.),f=P2(p,37.,2.);
 float side=1.-abs(n.y),top=smoothstep(.52,.90,n.y),rough=mix(1.,.62,isCarved);
 // Cream where the sky falls on it, grey brown where it does not.
 float upper=isTread*clamp((vKind-1.)/.4,0.,1.);
 // The inner reveal of a voussoir belongs to the barrel, not to the face.
 isVault=max(isVault,(1.-step(.5,kd))*smoothstep(.0,.8,min(vP.x+4.3,18.7-vP.x)));
 c=mix(c*mix(mix(vec3(.81,.79,.80),vec3(.90,.88,.89),max(isTread,isVault)),vec3(.81,.775,.75),isCarved),c*vec3(1.27,1.13,1.02),top);
 c*=mix(vec3(1.),mix(vec3(.66,.65,.69),vec3(.88,.86,.86),upper),isTread*(1.-top));
 // Broad washes. The brush leaves pigment at the rim of every patch.
 float v=b.w+.42*(d.w-.5)+.17*(e.w-.5)+.05*(h.w-.5),low=wash(v,.395,.048),high=wash(v,.605,.048);
 c*=mix(mix(vec3(.88,.885,.90),vec3(.925,.925,.94),isTread),vec3(1.),low);c*=mix(vec3(1.),vec3(1.075,1.06,1.03),high);
 c*=1.-.045*(exp(-pow((v-.385)/.018,2.))+exp(-pow((v-.592)/.018,2.)))*smoothstep(.12,.02,gPx);
 float warm=wash(a.w+.25*(d.w-.5)+.2*(fract(sd*17.3)-.5),.57,.11),cool=1.-wash(a.w+.25*(b.w-.5)+.2*(fract(sd*17.3)-.5),.42,.11);
 c=mix(c,c*vec3(1.05,.985,.89),warm*.85);c=mix(c,c*vec3(.945,.965,1.02),cool*.85);
 // Dry strokes follow the bed of the stone; small grit sits on top of them.
 vec4 s=N(vec3(p.x*.9+p.z*.35,p.y*6.4+.9*b.w,p.z*.9-p.x*.35)),u=N(vec3(p.x*.55,p.y*1.2,p.z*4.6+.8*b.w)+7.);
 c*=1.+rough*(.20*side*(s.w-.5)+.17*top*(u.w-.5));
 c*=1.+rough*(.17*(e.w-.5)+.13*(h.w-.5))+.09*(f.w-.5);
 float near=smoothstep(.075,.018,gPx);
 float speck=smoothstep(.72,.80,P1(p,24.,8.).w+.25*(f.w-.5))*wash(P2(p,.8,9.).w,.52,.12);
 c*=1.-.20*near*speck;c+=.045*near*smoothstep(.70,.80,P1(p,17.,4.).w)*vec3(1.,.94,.82);
 g=rough*(.10*b.xyz+.085*d.xyz+.060*e.xyz+.038*h.xyz)+.017*f.xyz+side*rough*vec3(.9,6.4,.9)*s.xyz*.010;
 g+=.05*near*speck*h.xyz;
 // Chisel marks: short slanting cuts on dressed faces.
 float cutA=p.y*.72+(p.x+p.z)*.69,cell=fract(cutA*3.4+.7*(d.w-.5)),mark=(1.-smoothstep(.0,.16,abs(cell-.5)))*smoothstep(.56,.68,P1(p,2.3,6.).w)*side*(1.-isVault)*near;
 c*=1.-.13*mark;
 // Hairline cracks end in nothing.
 vec4 k=P1(p,.52,11.);float open=smoothstep(.62,.78,P2(p,.37,2.).w+.16*(d.w-.5)),line=abs(k.w-.5+.030*(d.w-.5)+.012*(e.w-.5))/max(.24,length(k.xyz)*.52),width=.002+.013*open*e.w;
 float crack=(1.-smoothstep(width,width+gPx*1.1,line))*min(1.,width*1.4/max(gPx,.001))*smoothstep(0.,.25,open)*(1.-.75*isCarved)*(1.-isVault);
 c*=1.-.50*crack;g+=crack*.35*k.xyz*sign(k.w-.5);
 // Worn arrises catch light in broken strokes, softened by a warm shadow.
 float worn=arris*arris*wash(d.w+.35*(e.w-.5)+.25*(a.w-.5),.44,.09);
 c=mix(c,c*vec3(1.23,1.18,1.08)+.012,worn*.75);
 // Rain has drawn streaks down the open faces below the curb.
 float streak=smoothstep(.55,.74,N(vec3(vP.x*1.9,vP.y*.16,vP.z*1.9)+2.).w)*side*(1.-isTread)*(1.-isVault);
 c=mix(c,c*vec3(.80,.80,.77),streak*.36);
 // Dry lichen in pale coins.
 float coin=smoothstep(.0,.06,P2(p,1.5,2.).w-.70+.20*(e.w-.5)+.14*(h.w-.5))*wash(P1(p,.33,1.).w,.55,.07)*(1.-isVault);
 c=mix(c,mix(vec3(.50,.51,.37),vec3(.60,.46,.20),step(.70,fract(sd*31.7)))*(.80+.5*h.w),coin*.42*(.35+.65*top));
 // The brown pencil line of the joint, never thinner than a pixel.
 float w=max(.034,.80*fwidth(rim)),wob=.022*(e.w-.5)+.012*(h.w-.5),pen=1.-smoothstep(w*.45,w*1.45,rim+wob);
 // From afar the joints would turn a stair into brickwork: draw them lighter.
 float far=smoothstep(.035,.13,gPx);
 c=mix(c,c*vec3(.32,.25,.20)+vec3(.012,.006,.002),pen*mix(mix(.80,.70,top),mix(.62,.40,isTread)*(1.-.45*upper),far));
 gOcc=mix(gOcc,1.,.45*far*isTread);
 c*=1.-.15*(1.-smoothstep(.0,.42,rim+.12*(d.w-.5)))*(1.-.5*top);
 // Moss: joints first, then the damp and shaded parts.
 float m=vInfo.w+.62*(a.w-.5)+.74*(b.w-.5)+.34*(d.w-.5)+.28*smoothstep(.46,.0,rim)+.10*n.y-.05*isCarved,t=m+.24*(e.w-.5)+.24*(h.w-.5)+.09*(f.w-.5);
 float grow=wash(t,.525,.026);
 float lap=vP.y+.28-.16*(b.w-.5)-.07*(d.w-.5),dry=smoothstep(-.35,.05,lap);
 c=mix(c,c*vec3(.80,.86,.60),.60*wash(m,.41,.06)*(1.-grow));
 mossy(c,g,grow*dry,b.w,e,h,f);
 vec3 rise=.46*b.xyz+.50*d.xyz+.98*e.xyz;g-=.45*grow*(1.-smoothstep(.55,.66,t))*rise/max(length(rise),.4);
 // Waterline: algae below, a damp band, one pale thread where ripples dry.
 float wet=smoothstep(1.05,.10,lap)*(.35+.65*wash(.5+.5*a.w-.55*lap+.25*(d.w-.5),.30,.10));
 c=mix(c,c*vec3(.60,.66,.55),wet);c=mix(c,vec3(.050,.076,.036)*(.7+.7*d.w),.78*smoothstep(.10,-.28,lap));
 float thread=exp(-pow((vP.y+.215-.05*(d.w-.5))/max(.030,gPx*.45),2.))*wash(b.w+.3*(d.w-.5),.40,.08);
 c=mix(c,vec3(.56,.62,.52),.55*thread*(1.-.4*isVault));
 gGloss=.30*wet;
 // The barrel keeps an olive dusk; light comes off the water in moving nets.
 if(isVault>.5||vP.y<4.){
  float mouth=min(vP.x+4.3,18.7-vP.x),deep=smoothstep(.0,7.,mouth);
  c=mix(c,c*vec3(.92,.90,.68),isVault*(.45+.40*deep));
  vec3 q=vec3(vP.x*.42+.25*sin(airDrift.z*.31),vP.y*.30-airDrift.z*.09,vP.z*.42+airDrift.z*.11);
  float n1=N(q+.8*(N(q*.7+3.).w-.5)).w,n2=N(q.zxy*1.27+vec3(4.,airDrift.z*.07,1.)).w;
  // Broad dabs of light, as a brush would set them, strongest at the mouths.
  float net=wash(n1+.22*(n2-.5),.545,.055)+.55*wash(n2+.20*(n1-.5),.60,.05),down=smoothstep(12.,-.3,vP.y);
  gThrough=(isVault*(.62-.42*deep)+(1.-isVault)*.10*smoothstep(4.,.3,vP.y))*(net*.80+.30)*(.35+.65*down)*(1.-.86*weatherPass.y)*(1.-.55*weatherPass.x);
 }
}
void leafFace(inout vec3 c,float kd,inout vec3 g){
 if(kd>6.5){
  float s=vTone.a,t=vInfo.x;
  c=mix(mix(vec3(.62,.085,.030),vec3(.80,.30,.045),step(.38,fract(s*7.1))),vec3(.84,.56,.10),step(.74,fract(s*13.7)))*(.72+.42*t);return;
 }
 float t=vInfo.y,j=fract(vTone.a*13.7);
 c*=(.70+.42*t)*(1.06-.16*abs(vInfo.x)+.16*(j-.5));c+=t*t*vec3(.034,.040,.006);
 c=mix(c,dot(c,vec3(.3,.6,.1))*mix(vec3(2.1,1.06,.24),vec3(1.8,1.36,.34),j),.80*weatherPass.w);
 c=mix(c,vec3(.72,.82,.92),climateState.y*.72*smoothstep(.25,.8,t+.4*(j-.5)));
}
void paint(inout vec3 c){
 float kd=floor(vKind+.5);vec3 n=normalize(vG),g=vec3(0.);
 gPx=max(length(dFdx(vP)),length(dFdy(vP)));gOcc=clamp(vInfo.z,0.,1.);
 float rain=weatherPass.y,wet=climateState.x;
 if(kd>4.5&&kd<5.5||kd>6.5){
  leafFace(c,kd,g);if(!gl_FrontFacing)n=-n;gOcc=kd>6.5?1.:gOcc;c*=1.-.20*wet;
 }else if(!gl_FrontFacing){c=vec3(.045,.036,.024);gOcc=.4;
 }else{
  if(kd>5.5){
   vec4 b=P2(vP,.9,3.),e=P2(vP,4.1,1.),h=P1(vP,12.3,8.),f=P2(vP,37.,2.);mossy(c,g,1.,b.w,e,h,f);c*=.86+.22*n.y;
  }else if(kd>2.5&&kd<3.5){
   // Lime and earth in the joints, green wherever water can stand.
   vec4 b=P2(vP,.55,3.),d=P1(vP,1.45,5.),e=P2(vP,4.1,1.),h=P1(vP,12.3,8.),f=P2(vP,37.,2.);
   c*=.60+.55*e.w+.25*h.w;mossy(c,g,wash(vInfo.w+.8*(b.w-.5)+.4*(d.w-.5)+.2*(h.w-.5),.40,.05),b.w,e,h,f);
   c=mix(c,vec3(.040,.050,.026),.8*smoothstep(.5,-.3,vP.y));
   // At a distance a joint is narrower than a pixel and would only sparkle.
   c=mix(c,vec3(.40,.33,.25),.45*smoothstep(.035,.13,gPx)*smoothstep(1.,2.,vP.y));
  }else stoneFace(c,n,kd,g);
  float level=smoothstep(.21,.87,n.y),m=P1(vP,.63,2.).w,fine=P2(vP,4.1,1.).w;
  // Rain darkens the tops most and leaves a film on worn hollows.
  c*=1.-wet*(.15+.25*level);float pool=wet*level*(.35+.65*wash(P2(vP,.46,3.).w,.50,.07));
  gGloss=max(gGloss,.62*pool);gSharp=mix(gSharp,90.,wet);g*=1.-.55*pool;
  // Snow lies on every ledge, gives way where the kitten has walked, and
  // melts first along the arris.
  float lie=level+.40*(m-.42)+.16*(fine-.5)-.10*vInfo.y;
  float snow=climateState.y*wash(lie,.50,.10)*(1.-.84*footprint(vP.xz).a*step(1.4,vP.y))*smoothstep(-.2,.05,vP.y);
  // Narrow joints stay open; full ones would glow like wires.
  if(kd>2.5&&kd<3.5)snow*=.22;else if(kd<5.5)snow*=.45+.55*smoothstep(.0,.05,vInfo.x);
  c=mix(c,vec3(.775,.862,.934)*(.93+.15*m+.05*fine),snow*.97);g=mix(g,.10*P1(vP,.63,2.).xyz,snow*.9);gOcc=mix(gOcc,1.,snow*.35);
 }
 // Passing clouds as in summerLight(), but grey stone must not turn cobalt.
 float cloudy=cloudField(vP.xz);
 c*=mix(vec3(1.),vec3(.415,.470,.570),cloudy*(1.-.68*rain));c*=mix(vec3(1.),vec3(.85,.89,.94),rain);
 g-=n*dot(g,n);gNormal=normalize(normalMatrix*(n-g*1.15));
}
`
const light = `#include <lights_fragment_end>
 {
  #if NUM_DIR_LIGHTS>0
  vec3 eye=normalize(vViewPosition),sun=directionalLights[0].direction,full=directionalLights[0].color;float nl=max(0.,dot(normal,sun));
  float lit=clamp(dot(reflectedLight.directDiffuse,vec3(1.))/max(.0001,dot(diffuseColor.rgb*full,vec3(1.))*nl*.3183),0.,1.);
  // Paving, meadow and water hand warm light back to every upright face.
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*full*vec3(1.,.90,.68)*(.042+.061*(1.-abs(normalize(vG).y))+.108*max(0.,normalize(vG).y)*(.992-.61*lit));
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*full*gThrough*vec3(.96,.92,.50)*.42;
  if(gGloss>0.)reflectedLight.directDiffuse+=(full*lit*.34*pow(max(0.,dot(normal,normalize(sun+eye))),gSharp)+mix(vec3(.10,.13,.16),vec3(.50,.58,.65),weatherPass.y)*pow(1.-max(0.,dot(normal,eye)),3.))*gGloss;
  #endif
  reflectedLight.indirectDiffuse*=mix(vec3(.42,.385,.36),vec3(1.),gOcc);
  reflectedLight.directDiffuse*=mix(.60,1.,smoothstep(.15,.75,gOcc));
  // The lamps ask the same joints and the same wet stone, see relay.mjs.
  lampNook=gOcc;lampGloss=gGloss;lampRough=.012+2./gSharp;
 }`
// Every mesh owns its material: the camera fades each rail by opacity.
// Source-over is written as custom blending, which looks the same and keeps
// one compiled program for the solid and the fading state.
export function painted(u, { green = false } = {}) {
  const material = new T.MeshLambertMaterial({
    blending: T.CustomBlending,
    blendSrcAlpha: T.OneFactor,
    blendDstAlpha: T.OneMinusSrcAlphaFactor
  })
  if (green) {
    material.side = T.DoubleSide
    material.shadowSide = T.BackSide
    material.defines = { SPAN_GREEN: 1 }
  }
  const own = { spanGrain: { value: grain() } }
  material.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, own)
    s.vertexShader =
      (green ? 'uniform vec4 groundWind,weatherPass,airDrift;' : '') +
      vertexHead +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vP=position;vG=normal;vTone=tone;vInfo=info;vKind=kind;' + sway
      )
    s.fragmentShader =
      fieldGLSL +
      library +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n{vec3 c=vTone.rgb;paint(c);diffuseColor.rgb*=max(c,vec3(0.));}'
        )
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=gNormal;')
        .replace('#include <lights_fragment_end>', light)
  }
  material.customProgramCacheKey = () => 'span-stone' + (green ? '-green' : '')
  return material
}
