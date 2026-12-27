// Painted timber and rope: flat ochre washes with a firm edge, brown pencil
// lines along every plank, a bright worn arris, contour-like grain that only
// shows from nearby. Light, clouds, rain and snow follow landUniforms().
import * as T from '#three/three.module.js'
import { fieldGLSL } from '#game/world/lighting/landscape-shader.mjs'
const vertexHead = `
attribute vec4 tone,info;attribute vec3 piece;
varying vec3 vP,vW;centroid varying vec3 vG;varying vec4 vTone,vInfo;varying vec3 vPiece;
#ifdef QUAY_LINE
attribute float line;uniform vec3 lineA[2],lineB[2];uniform float lineSag[2];
void hang(out vec3 at,out vec3 off){
 int i=line>.5?1:0;float t=position.z;vec3 a=lineA[i],b=lineB[i];
 at=mix(a,b,t);at.y-=4.*lineSag[i]*t*(1.-t);
 vec3 d=normalize(b-a-vec3(0.,4.*lineSag[i]*(1.-2.*t),0.)),s=normalize(cross(d,vec3(0.,1.,0.)));
 off=s*normal.x+cross(d,s)*normal.y;
}
#endif
`
// The normal is read at the covered part of a pixel: beyond a chamfer that is
// one pixel wide it would run past its ends and stitch the edge with dots.
const library = `
varying vec3 vP,vW;centroid varying vec3 vG;varying vec4 vTone,vInfo;varying vec3 vPiece;
uniform mat3 normalMatrix;
float gGloss=0.,gSharp=30.,gOcc=1.,gPx=0.;vec3 gNormal=vec3(0.,1.,0.);
float wash(float v,float at,float soft){return smoothstep(at-soft,at+soft,v);}
// Height of the grain, in units, over the plane of a board.
float grainAt(vec2 q,float sd){
 float a=noise2d(vec2(q.x*.21+sd*37.,q.y*2.6+sd*19.));
 return .030*a+.016*noise2d(vec2(q.x*.5+sd*11.,q.y*8.5+sd*5.)+.6*a)+.007*noise2d(vec2(q.x*1.6,q.y*27.+sd*9.));
}
void timber(inout vec3 c,vec3 n,float cut,inout vec2 slope,float near,float arris){
 vec2 q=vInfo.xy;float sd=vTone.a,lap=vP.y,rim=vInfo.z;
 if(cut>.5){
  // End grain: rings about a heart that lies off the middle.
  vec2 h=q-vec2(sd-.5,.6-sd)*.35;float r=length(h*vec2(1.,1.25))+.05*noise2d(q*3.+sd*9.);
  float ring=abs(fract(r*5.5)-.5);c*=.90+.16*noise2d(q*4.+sd*21.);c*=1.-.24*(1.-smoothstep(.10,.24,ring))*smoothstep(.09,.02,gPx);
  c*=1.-.35*near*smoothstep(.035,.012,abs(sin(atan(h.y,h.x)*1.5+sd*9.))*r)*smoothstep(.06,.2,r);
 }else{
  float a=noise2d(vec2(q.x*.21+sd*37.,q.y*2.6+sd*19.)),b=noise2d(vec2(q.x*.5+sd*11.,q.y*8.5+sd*5.)+.6*a),f=noise2d(vec2(q.x*1.6,q.y*27.+sd*9.));
  float broad=noise2d(vP.xz*.42+vP.y*.6+sd*13.),v=a+.32*(b-.5)+.18*(broad-.5);
  c*=mix(vec3(.80,.755,.715),vec3(1.),wash(v,.36,.05));c*=mix(vec3(1.),vec3(1.12,1.10,1.05),wash(v,.63,.045));
  c*=1.+.17*(b-.5)*smoothstep(.16,.05,gPx)+.20*(f-.5)*near;
  c=mix(c,c*vec3(1.05,.93,.80),wash(broad,.60,.10)*.7);
  // Contour lines of one slow field are what a sawn board really shows.
  float k=(a+.20*b)*6.5+q.y*.9,w=fwidth(k),d=abs(fract(k)-.5),pen=(1.-smoothstep(.030,.045+w,d))*smoothstep(.55,.18,w)*(.4+.6*b);
  c*=1.-pen*vec3(.26,.32,.37);
  // A few knots, and short checks that open along the grain.
  vec2 kn=vec2(q.x*.23+sd*7.,q.y*.8+sd*3.),id=floor(kn);float has=step(.80,hash2d(id+sd*31.));
  vec2 o=(fract(kn)-.5-.3*(vec2(hash2d(id+3.),hash2d(id+9.))-.5))*vec2(3.6,1.05);float kr=length(o);
  c*=1.-has*(.52*smoothstep(.115,.045,kr)+.24*(1.-smoothstep(.0,.05,abs(kr-.15))))*smoothstep(.20,.06,gPx);
  float split=noise2d(vec2(q.x*.33+sd*41.,q.y*11.+sd*23.)),open=smoothstep(.815,.87,split)*smoothstep(.14,.03,gPx);c*=1.-.50*open;
  float e=max(.012,gPx),h0=grainAt(q,sd);slope=vec2(grainAt(q+vec2(e*2.,0.),sd)-h0,(grainAt(q+vec2(0.,e),sd)-h0)*2.)/(e*2.)*smoothstep(.11,.02,gPx)*1.25;
  // Ends of a plank take the same pencil line as its long edges.
  rim=min(rim,min(vInfo.x-vPiece.y,vPiece.z-vInfo.x)-.05);
 }
 // Paint: warm cream where the sky falls on it, red brown on the sides.
 c*=mix(vec3(.93,.835,.75),vec3(1.10,1.075,1.02),smoothstep(-.05,.80,n.y));
 float wob=.030*(noise2d(vInfo.xy*vec2(1.3,1.9)+sd*7.)-.5),w=max(.040,.85*gPx),line=(1.-smoothstep(w*.45,w*1.35,rim+wob))*(1.-arris);
 float dry=.62+.38*noise2d(vInfo.xx*.8+vec2(sd*17.,rim*3.));
 c=mix(c,c*vec3(.34,.235,.175)+vec3(.006,.002,0.),line*mix(.78,.20,smoothstep(.03,.15,gPx))*dry);
 float glow=(1.-smoothstep(.05,.17,abs(rim-.11)))*smoothstep(.25,.8,n.y)*smoothstep(.2,.05,gPx);c*=1.+.17*glow*dry;
 c=mix(c,c*vec3(1.40,1.34,1.22)+.012,arris*(.30+.55*smoothstep(-.1,.7,n.y))*wash(noise2d(vInfo.xx*1.7+sd*5.),.33,.12));
 // Handling polishes the timber; water stains it from below.
 #ifndef QUAY_LINE
 float m=noise2d(vP.xz*1.7+vP.y*2.),mm=noise2d(vP.xz*5.3+vP.yy*4.),wet=smoothstep(.40,.04,lap+.30*(m-.5)+.12*(mm-.5));
 #ifdef QUAY_HULL
 // Only the outer skin of the boat is wet, the floor inside stays dry.
 wet*=step(.985,gOcc+.16*step(n.y,.5));
 #endif
 c=mix(c,c*vec3(.66,.60,.55),wet);
 c=mix(c,vec3(.070,.092,.036)*(.75+.7*mm),.74*smoothstep(.04,-.20,lap+.18*(m-.5))*step(.01,wet));
 c+=vec3(.10,.095,.07)*exp(-pow((lap-.30-.20*(m-.5))/max(.035,gPx*.5),2.))*wash(mm,.42,.1)*step(.02,wet)*.55;
 gGloss=max(gGloss,.32*wet);
 #endif
}
void ropework(inout vec3 c,vec3 n,inout vec2 slope,float near){
 // Three strands laid to the right; each shows its own yarns.
 float x=vInfo.x*3.1+vInfo.y*3.,f=fract(x),d=abs(f-.5)*2.,fade=smoothstep(.62,.16,fwidth(x)),y=fract(x*6.+vInfo.y*9.);
 c*=mix(.80,mix(1.13,.36,smoothstep(.30,1.,d)),fade);c*=1.+near*.24*(noise2d(vec2(x*7.,vInfo.y*21.-vInfo.x*5.))-.5)-near*.14*smoothstep(.34,.5,abs(y-.5));
 c=mix(c,c*vec3(.74,.66,.52),wash(noise2d(vP.xz*2.2+vP.y*1.7+vTone.a*9.),.60,.10)*.7);slope=vec2((f-.5)*1.5,(f-.5)*.8)*fade;
}
void paint(inout vec3 c){
 float kd=floor(vPiece.x+.5),len=length(vG);vec3 n=vG/max(len,1e-4);vec2 slope=vec2(0.);
 // Chamfers blend two face normals, so a short normal marks an arris.
 float arris=kd<1.5?smoothstep(.985,.84,len):0.;
 gPx=max(length(dFdx(vP)),length(dFdy(vP)));gOcc=vInfo.w;float near=smoothstep(.07,.012,gPx),rain=weatherPass.y;
 // From afar a chamfer is thinner than a pixel and would bead the rails.
 float broad=smoothstep(.075,.018,gPx),sliver=arris*(1.-broad);arris*=broad;
 if(kd<1.5){timber(c,n,kd,slope,near,arris);c*=1.-.14*sliver;}
 else if(kd<2.5)ropework(c,n,slope,near);
 else if(kd<3.5){float r=noise2d(vP.xz*9.+vP.y*7.);c=mix(c,vec3(.24,.105,.045),.55*wash(r,.55,.12));gGloss=.25;gSharp=22.;
  // A nail is smaller than a pixel from afar and must not turn to pepper.
  c=mix(c,vec3(.40,.21,.085),smoothstep(.035,.11,gPx));}
 else c*=.6+.5*noise2d(vP.xz*vec2(.7,3.));
 float level=smoothstep(.30,.88,n.y),m=noise2d(vW.xz*.93),fine=noise2d(vW.xz*4.3+vW.y),open=smoothstep(.50,.88,gOcc);
 c*=1.-rain*(.17+.20*level)*mix(.5,1.,open);gGloss=max(gGloss,rain*level*open*(.18+.42*wash(noise2d(vW.xz*1.3+7.),.52,.08)));gSharp=mix(gSharp,85.,rain);
 float snow=weatherPass.z*wash(level*.92+.36*(m-.45)+.16*(fine-.5)-.10*arris,.50,.11)*open*smoothstep(-.25,-.02,vW.y);
 c=mix(c,vec3(.79,.868,.934)*(.93+.14*m+.05*fine),snow*.97);slope*=1.-snow;
 // Passing clouds, kept warm: ochre must not turn olive in the shade.
 c*=mix(vec3(1.),vec3(.44,.475,.565),cloudField(vW.xz)*(1.-.68*rain));c*=mix(vec3(1.),vec3(.85,.89,.94),rain);
 vec3 bent=n;
 if(dot(slope,slope)>0.){
  // Directions along and across the grain come from the flat triangle.
  vec3 dx=dFdx(vP),dy=dFdy(vP),r1=cross(dy,n),r2=cross(n,dx);vec2 sx=dFdx(vInfo.xy),sy=dFdy(vInfo.xy);
  vec3 g=r1*(sx.x*slope.x+sx.y*slope.y)+r2*(sy.x*slope.x+sy.y*slope.y);float det=dot(dx,r1);
  if(abs(det)>1e-12){g/=det;float l=length(g);bent=normalize(n-g*min(1.,.9/max(l,1e-4)));}
 }
 gNormal=normalize(normalMatrix*bent);
}
`
const light = `#include <lights_fragment_end>
 {
  #if NUM_DIR_LIGHTS>0
  vec3 eye=normalize(vViewPosition),sun=directionalLights[0].direction,full=directionalLights[0].color,up=normalize(vG);float nl=max(0.,dot(normal,sun));
  float lit=clamp(dot(reflectedLight.directDiffuse,vec3(1.))/max(.0001,dot(diffuseColor.rgb*full,vec3(1.))*nl*.3183),0.,1.);
  // Light off the pond and from plank to plank keeps the shade amber.
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*full*vec3(1.,.80,.50)*(.030+.066*(1.-abs(up.y))+.045*max(0.,-up.y))*mix(.75,1.,gOcc);
  #ifndef QUAY_LINE
  float low=smoothstep(1.7,0.,vP.y)*(1.-smoothstep(.1,.7,up.y));vec2 q=vW.xz*1.15+vW.y*vec2(1.3,-.9);
  float net=noise2d(q+vec2(airDrift.z*.55,sin(airDrift.z*.7)*.5)+.8*noise2d(q*1.7-airDrift.z*.4));
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*full*vec3(.94,1.,.62)*.17*low*wash(net,.60,.14)*smoothstep(.62,.84,gOcc)*(1.-.8*weatherPass.y);
  #endif
  if(gGloss>0.)reflectedLight.directDiffuse+=(full*lit*.30*pow(max(0.,dot(normal,normalize(sun+eye))),gSharp)+vec3(.09,.12,.14)*pow(1.-max(0.,dot(normal,eye)),4.))*gGloss;
  #endif
  reflectedLight.indirectDiffuse*=mix(vec3(.30,.235,.19),vec3(1.),smoothstep(.12,1.,gOcc));
  reflectedLight.directDiffuse*=mix(.66,1.,smoothstep(.25,.75,gOcc));
  // The lantern asks the same joints and the same wet boards, see relay.mjs.
  lampNook=gOcc;lampGloss=gGloss;lampRough=.012+2./gSharp;
 }`
// `hull` keeps the wet band off the dry inside; `line` hangs the ropes.
export function timbered(u, { hull = false, line = null } = {}) {
  const m = new T.MeshLambertMaterial()
  m.defines = {}
  if (hull) m.defines.QUAY_HULL = 1
  if (line) m.defines.QUAY_LINE = 1
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, line || {})
    s.vertexShader =
      vertexHead +
      s.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          line ? 'vec3 hung,off;hang(hung,off);vec3 objectNormal=off;' : '#include <beginnormal_vertex>'
        )
        .replace(
          '#include <begin_vertex>',
          (line ? 'vec3 transformed=hung+off*length(position.xy);' : '#include <begin_vertex>') +
            '\n vP=transformed;vG=objectNormal;vTone=tone;vInfo=info;vPiece=piece;vW=(modelMatrix*vec4(transformed,1.)).xyz;'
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
  m.customProgramCacheKey = () => 'quay-timber' + (hull ? '-hull' : '') + (line ? '-line' : '')
  return m
}
export function lineShade(line) {
  const m = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  m.defines = { QUAY_LINE: 1 }
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, line)
    // The depth program has no normal of its own until the line needs one.
    s.vertexShader =
      vertexHead +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        'vec3 hung,off;hang(hung,off);vec3 transformed=hung+off*length(position.xy);'
      )
  }
  m.customProgramCacheKey = () => 'quay-line-shade'
  return m
}
