// The pond on a phone. The same water as in water.mjs with little more than half
// of its texture reads, 27 at most instead of 49 with the shadow: pebbles under
// a caustic net, light lost by depth, ripples that travel with the current,
// rings of the kitten, brushed light on top.
// What is saved was asked twice before or could hardly be seen:
//  - the long ripples drift with the wind, only the middle ones need the two
//    phases of the current;
//  - one look at the bed gives its depth and covers the lip of the beach;
//  - broad patches of bright and dark water come from a few sines;
//  - the wave field is read only where there is one, around the kitten;
//  - the garden in the mirror is worked out on the ray everywhere. The rendered
//    picture holds just the kitten, its friends, the punt and its posts.
// Nothing here is chosen while the page runs. Shared functions stay where they
// are, `head` in water.mjs and water-optics.mjs.
import { K } from '#game/world/terrain/units.mjs'

// Longest side of a cell of the sheet. The fine shape of the water lives in
// the fragments, so the sheet needs no more than a vertex every few inches.
export const handSheet = 0.9
// Objects that keep a true likeness. They move, or stand in the water.
export const handLikeness = new Set(['小院 · 母模坐标', '小木舟', '系舟木桩', '缆绳', '埠头 · 马灯'])

// The soft garden of water.mjs is made for the overview. Close by it lacks the
// fruit tree at its full width and the trellis over the quay, which the rendered
// picture had.
const arch = '  // The arch: its ring and parapet, and the lit vault behind.\n'
export function handHead(head) {
  if (head.split(arch).length !== 2) throw Error('水中倒影的代码已变，请核对 water-hand.mjs')
  return head.replace(
    arch,
    `  body(seen,p,d,vec3(-14.,34.,-86.),vec3(22.,15.,18.),vec3(.05,.115,.025),vec3(.33,.42,.07),torn*2.);
  body(seen,p,d,vec3(-55.,6.,-50.),vec3(27.,11.,22.),vec3(.06,.12,.02),vec3(.40,.47,.08),torn*2.);
${arch}`
  )
}
export const handMain = `
 // Left for the moon and the lantern of lamps-hand.mjs: they break on the
 // ripples of this very pixel and need not look them up again.
 vec3 handRay=vec3(0.,1.,0.);vec2 handSlope=vec2(0.),handSum=vec2(0.);
 float handShadow=1.,handLost=0.,handTorn=0.,handHidden=0.,handSeen=0.;
 void main(){
  vec2 p=pos.xz;
  float t=airDrift.z,px=max(length(dFdx(p)),length(dFdy(p))),detail=px/max(.5,renderBudget.x);
  float depth=max(0.,pos.y-soil(p).r);
  vec3 view=normalize(mix(cameraPosition-pos,300.*vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]),smoothstep(40.,210.,overlook)));
  vec2 eye=view.xz/max(.05,length(view.xz)),wind=airDrift.xy;
  float shadow=getShadowMask(),cloud=cloudField(p),sun=lightLevel*shadow*(1.-.62*cloud);
  float gust=windStrength(p),rain=weatherPass.y,snow=weatherPass.z,dusk=airDrift.w;

  vec3 longer=swell(turnA,p-wind*.22,27.);
  vec3 across=swell(turnC,p-wind*.35+vec2(.85,-.40)*t,17.);
  vec3 fine=swell(turnA,p-wind*1.7+vec2(-.3,.36)*t,4.3);
  float beat=t*.19+.4+.4*longer.z,c0=fract(beat),c1=fract(beat+.5),w1=abs(2.*c0-1.),w0=1.-w1,even=1./sqrt(w0*w0+w1*w1);
  vec2 run0=p-stream.xy*(c0-.5)*5.26+floor(beat)*vec2(7.3,3.1),run1=p-stream.xy*(c1-.5)*5.26+floor(beat+.5)*vec2(7.3,3.1)+11.7;
  vec3 middle=(w0*swell(turnB,run0-wind*.34,11.3)+w1*swell(turnB,run1-wind*.34,11.3))*even;
  float lively=.34+.66*smoothstep(.25,1.35,gust);
  vec2 S=longer.xy*.92+across.xy*.62+middle.xy*(.35+.55*lively);
  vec2 slope=(S*.105+fine.xy*.040)*(.42+.72*lively);
  // Everything the kitten, the koi and the falls set in motion.
  vec3 w=vec3(0.);vec2 made=vec2(0.),off=abs(p-focusAt.xz);
  if(max(off.x,off.y)<${(10.95 * K).toFixed(3)}){
   const float e=.29;
   vec3 west=waveAt(p-vec2(e,0.)),east=waveAt(p+vec2(e,0.)),north=waveAt(p-vec2(0.,e)),south=waveAt(p+vec2(0.,e));
   made=vec2(east.r-west.r,south.r-north.r)/(2.*e);w=.25*(west+east+north+south);
  }
  slope+=made*2.9;
  float rings=0.;vec2 ringed=vec2(0.);
  if(rain>.02){
   for(int i=0;i<2;i++){
    vec2 g=p/(1.45+.8*float(i))+float(i)*17.3,id=floor(g);
    float h=hash2d(id),q=t*(1.05+.3*h)+h*9.,life=fract(q);
    vec2 o=fract(g)-.5-.42*(vec2(hash2d(id+floor(q)),hash2d(id-floor(q)+7.))-.5);
    float l=length(o),x=(l-life*.42)*21.;
    ringed+=o/max(l,.02)*sin(x*1.7)*exp(-x*x*.42)*(1.-life);
   }
   ringed*=rain*(1.-smoothstep(.10,.42,detail));
   slope+=ringed*.34;rings=length(ringed);
  }
  float rime=0.;vec4 ice=vec4(0.);
  if(iceState.x>0.){
   rime=texture2D(ripples,p/23.).a;
   ice=shoreIce(p,rime-.5,longer.z);
   float calm=1.-.94*ice.x;
   slope=slope*calm+ice.x*.055*vec2(fine.z*.4+rime-.5,longer.z*.3);
   w*=calm;made*=calm;rings*=calm;ringed*=calm;
   longer*=1.-.8*ice.x;middle*=calm;across*=calm;fine*=1.-.7*ice.x;
  }
  vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
  float facing=clamp(dot(n,view),0.,1.),fres=.02+.98*pow(1.-facing,5.);

  float bent=sqrt(1.-(1.-view.y*view.y)*.565);
  vec2 down=-view.xz/(1.333*bent);
  // One look at the bed, where the straight line of sight lands: it covers the
  // lip of the beach. The bent line falls short of it, in between.
  float rise=max(.2,view.y),fall=max(depth,1.7),sink=pos.y-soil(p-view.xz/rise*fall).r;
  float d=max(0.,depth+.65*(sink-depth)*min(1.,depth*rise/(1.333*bent*fall)));
  vec2 b=p+down*d-slope*d*1.15;
  float way=d/bent+d*1.12;
  vec4 stone=texture2D(pebbles,turnA*b/13.),cobble=texture2D(pebbles,turnB*b/31.+.37);
  float patchy=texture2D(ripples,b*.021+.2).b;
  stone=mix(stone,cobble,smoothstep(.40,.62,cobble.a)*smoothstep(.30,.62,patchy)*.92);
  vec3 bed=stone.rgb*stone.rgb;
  bed=mix(bed,vec3(.27,.225,.125)*(.62+.6*bed.r),.55*smoothstep(.60,.80,patchy));
  bed=mix(bed,vec3(.13,.19,.055)*(.5+bed.g*1.6),.34*smoothstep(.55,.30,patchy));
  vec2 lit=beamAt(b,d);
  float net=texture(caustics,vec3(turnB*(lit-wind*.42)/12.4,t*.125),-.7).r;
  float web=smoothstep(.47,.87,net)*smoothstep(.02,.35,d);
  vec3 warm=mix(vec3(1.10,1.02,.84),vec3(1.28,.70,.36),dusk);
  vec3 cool=mix(vec3(.40,.56,.62),vec3(.44,.38,.46),dusk)*(.42+.58*lightLevel);
  bed*=cool+warm*sun*(.80+2.05*web*exp(-.16*d));
  vec2 drift=p-wind*1.5;
  float pools=.5+.17*sin(dot(drift,vec2(.043,.019)))+.13*sin(dot(drift,vec2(-.027,.061))+1.7)+.08*sin(dot(drift,vec2(.093,-.052)));
  vec3 pass=exp(-way*vec3(.54,.152,.134));
  vec3 glow=mix(vec3(.007,.092,.110),vec3(.034,.080,.090),dusk*.6)*(.34+.36*lightLevel+.42*sun)*(.80+.40*pools);
  glow=mix(glow,vec3(.026,.104,.146)*(.4+.6*lightLevel),max(rain*.6,max(snow,.8*climateState.w)*.5));
  glow*=mix(vec3(1.),vec3(1.10,1.09,.93),climateState.z);
  vec3 c=bed*pass+glow*(1.-exp(-.36*way));

  vec3 ray=reflect(-view,n);ray.y=max(.05,abs(ray.y));ray=normalize(ray);
  vec3 back=mix(vec3(.50,.74,.63),vec3(.86,.90,.70),smoothstep(.15,.85,ray.y));
  back=mix(back,vec3(1.02,.58,.29),dusk*.85);
  back=mix(back,vec3(.44,.56,.60),max(rain*.85,snow*.7))*(.30+.70*lightLevel);
  back=skyToward(back,ray,warm,lightLevel*(1.-.62*cloud)*(1.-max(rain,.65*snow)))*(1.+.07*climateState.x*(1.-rain));
  vec2 uv=.5*(coord.xy/max(.0001,coord.w)+1.);
  float edge=smoothstep(0.,.042,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y))),real=reflected*edge;
  float torn=.15*middle.z+.16*fine.z;
  vec4 seen=garden(pos,ray,torn);
  vec3 calm=mix(vec3(-view.x,view.y,-view.z),ray,.38);
  float flat_=max(.08,length(calm.xz)),climb=calm.y/flat_;
  vec2 dir=calm.xz/flat_;
  // The banks, a long and a short stride away.
  for(int i=1;i>=0;i--){
   float s=i==0?1.7:6.4;
   vec4 g=soil(p+dir*s);
   float k=smoothstep(-.12,.42+.35*float(i),g.r-pos.y-climb*s);
   vec3 ground=mix(vec3(.30,.245,.16),vec3(.20,.32,.045),smoothstep(.5,1.3,g.r+.28));
   ground=mix(ground,vec3(.44,.345,.21),smoothstep(0.,-3.,g.g));
   seen=mix(seen,vec4(ground*.8,1.),k);handHidden=max(handHidden,k);
  }
  seen.rgb=dayLight(seen.rgb,p,.80);
  if(real<.99){
   vec4 hull=vec4(0.);
   body(hull,pos,ray,vec3(-66.4,1.1,-2.4),vec3(13.8,2.1,4.),vec3(.050,.030,.016),vec3(.21,.115,.045),torn);
   c=mix(c,dayLight(hull.rgb,p,.7),.62*hull.a*(1.-real));
  }
  if(real>.01){
   vec2 aside=vec2(viewMatrix[0][0],viewMatrix[2][0]),sway=vec2(-.72*dot(slope,aside),1.12*dot(slope,eye));
   vec4 m=texture2D(mirror,clamp(uv+sway*(.20+.16*smoothstep(70.,20.,length(cameraPosition-pos))),.002,.998));
   seen=mix(seen,vec4(m.rgb/max(m.a,.004),1.),clamp(m.a,0.,1.)*real);
  }
  seen.rgb=seen.rgb/(1.+.85*max(seen.r,max(seen.g,seen.b)))*vec3(.74,1.02,.94)+vec3(0.,.016,.020)*lightLevel;
  c=mix(c,back,clamp(.02+.62*fres,0.,.34)*(1.-seen.a));
  float likeness=clamp(mix(.17,.28,smoothstep(.05,.2,px)*(1.-real))+1.1*fres,0.,.58);
  c=mix(c,seen.rgb,likeness*seen.a);

  vec2 D=longer.xy*.30+across.xy*.50+middle.xy*.92;
  float far=smoothstep(.030,.13,px),deepish=smoothstep(.15,1.6,d),oblique=smoothstep(1.,.30,view.y);
  float lift=(dot(D,eye)+.30*dot(fine.xy,eye)*smoothstep(.16,.05,px))*(.78+.40*lively);
  float curl=dot(made,eye);curl/=.075+abs(curl);lift+=curl;
  float soft=max(.07,fwidth(lift)*.9);
  c*=1.+clamp(lift,-.8,.8)*mix(.16,.40,far)*deepish;
  float files=texture2D(ripples,vec2((stream.z+t)*.034,stream.w*4.3)).b-.5,hurry=smoothstep(1.,3.6,length(stream.xy));
  float crest=mix(.50,.33,far)-files*mix(.45,.95,hurry),high=smoothstep(crest,crest+soft,lift)*(.45+.55*smoothstep(.3,1.,lift+.5*middle.z)),low=1.-smoothstep(-.44-soft,-.44+soft*.5,lift);
  c*=1.-low*mix(.08,.20,far)*deepish;
  c=mix(c,back*vec3(.33,.55,.50)+c*.5,high*mix(.20,.62,far)*oblique*(.30+.70*deepish)*(.55+.45*shadow));
  c*=1.-.26*smoothstep(.22,.75,-curl)*deepish;
  c=mix(c,back*vec3(.44,.68,.62)+c*.45,.42*smoothstep(.26,.75,curl)*(.45+.55*deepish));
  c=mix(c,back*vec3(.55,.72,.72)+c*.3,.70*smoothstep(.10,.42,rings));

  float day=lightLevel*(1.-rain)*(1.-.65*snow),fx=renderBudget.y;
  float rough=mix(.050,.215,smoothstep(.05,1.8,gust))*(.72+.56*pools),spread=rough*rough;
  vec2 sum=longer.xy*.42+across.xy*.62+middle.xy*.66+.22*fine.xy*smoothstep(.16,.05,detail),tilt=sum*rough*3.05+made*1.3+ringed*.22;
  float share=.18*slopeLoss(27.,px)+.39*slopeLoss(17.,px)+.43*slopeLoss(11.3,px),lost=spread*share,rag=fine.z*smoothstep(.22,.07,detail);
  vec3 lens=glintEye(pos);
  vec2 toGap=facetFor(lens,normalize(skyGap-pos)),toSun=facetFor(lens,sunVector);
  vec3 lamp=glint(toGap-tilt,toGap,eye,rag,spread,lost,.105)*day*(1.-.22*seen.a)*(.73+.27*shadow);
  vec3 path=glint(toSun-tilt,toSun,eye,rag,spread,lost,.088)*sun*(1.-rain)*(1.-.65*snow);
  c+=vec3(.116,.129,.009)*lamp.z*(.39+.61*high)*deepish;
  c=mix(c,c*.92+mix(vec3(.055,.088,.004),vec3(.13,.055,.01),dusk),lamp.z*mix(.2,.85,far)*deepish);
  float jade=(.46*lamp.x+.44*lamp.y)*mix(.72,1.,far)*fx;
  c=mix(c,mix(mix(vec3(.50,.62,.17),vec3(1.02,.88,.30),lamp.y),mix(vec3(.80,.38,.14),vec3(1.20,.66,.22),lamp.y),dusk),jade);
  c+=warm*path.z*vec3(.105,.098,.052);
  float gold=(.48*path.x+.44*path.y)*mix(.35,1.,fx);
  c=mix(c,mix(mix(vec3(.82,.79,.34),vec3(1.14,1.02,.58),path.y),mix(vec3(.96,.46,.17),vec3(1.34,.82,.36),path.y),dusk),gold);
  gold=max(gold,jade);

  float lace=texture2D(ripples,(p-made*1.4)/3.1-wind*.05).b;
  float froth=smoothstep(.47,.70,lace*.6+(.5+.5*fine.z)*.4);
  float foam=(.60*smoothstep(.08,.85,w.g)+.42*smoothstep(.05,.34,length(made))+.12*w.b)*(.10+.80*froth);
  float lap_=depth-.045-.030*sin(t*1.15+stream.z*2.1+4.*lace);
  foam+=.34*smoothstep(.045+px*.3,.0,abs(lap_))*smoothstep(.40,.62,lace);
  foam=min(.80,foam);
  c=mix(c,mix(vec3(.60,.84,.76),vec3(.96,.70,.48),dusk*.6)*(.42+.40*lightLevel+.18*sun),foam);
  if(ice.x>.001){
   float milk=ice.z;
   vec2 need=toSun-.10*vec2(rime-.5,fine.z*.3);
   float glaze=exp(-.5*dot(need,need)/.016)*sun;
   vec2 swept=vec2(dot(p,groundWind.xy),dot(p,vec2(-groundWind.y,groundWind.x)));
   float bank=.62*noise2d(swept*vec2(.10,.34)+3.)+.38*noise2d(swept*vec2(.31,.83)+17.);
   float dust=climateState.y*smoothstep(.40,.60,bank+.20*(milk-.40)+.05*fine.z);
   vec3 glass=mix(vec3(.25,.47,.55),vec3(.66,.81,.88),clamp(milk*.8+.34*rime*rime*milk+.10*ice.w,0.,1.));
   glass=mix(glass,vec3(1.02,.76,.60)*(.55+.45*milk),dusk*.42);
   glass=mix(glass,vec3(.93,.965,.99),clamp(.85*ice.y,0.,1.));
   vec3 lit=dayLight(glass,p,mix(.60,.92,shadow))*.86;
   lit=mix(lit,dayLight(mix(vec3(.50,.62,.76),vec3(.78,.87,.97),.35+.65*shadow),p,mix(.76,1.,shadow)),dust*.9);
   c=mix(c,lit+warm*.34*glaze*(1.-dust),ice.x*clamp(.17+.50*milk+.62*ice.y+.62*dust,0.,.96));
  }
  handRay=ray;handSlope=middle.xy*.062+fine.xy*.034;handSum=sum;handShadow=shadow;handLost=share;handTorn=rag;handSeen=likeness*(1.-ice.x);
  c=airlight(c,pos);
  float solid=mix(.26,.965,smoothstep(.03,1.75,max(depth,sink)));
  float near=1.-smoothstep(1.1,3.,length(p-focusAt.xz)/${K.toFixed(4)});
  solid*=1.-.20*near;
  solid=1.-(1.-solid)*(1.-foam)*(1.-.55*gold)*(1.-clamp(1.1*fres,0.,.6))*(1.-.35*high*far)*(1.-ice.x*clamp(.08+.46*ice.z+.55*ice.y+.30*climateState.y,0.,.92));
  c+=warm*sun*vec3(.42,.33,.17)*.62*web*smoothstep(.05,.22,depth)*(1.-smoothstep(.25,1.1,sink))*(1.-solid)/max(solid,.2)*(1.-ice.x);
  gl_FragColor=vec4(max(c,vec3(0.)),clamp(solid,0.,.985)*smoothstep(-.01,.05,depth));
  #include <colorspace_fragment>
 }`

// Shows only what keeps a true likeness while the mirror is drawn. The lights
// stay, or every material would ask for another program.
export function onlyLikeness(scene) {
  const hidden = []
  return {
    hide() {
      for (const o of scene.children)
        if (o.visible && !o.isLight && !handLikeness.has(o.name)) {
          o.visible = false
          hidden.push(o)
        }
    },
    show() {
      for (const o of hidden) o.visible = true
      hidden.length = 0
    }
  }
}
