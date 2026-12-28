// Lamplight on a phone. The same six lamps at the same places and strengths,
// the door and the bars are still drawn on the flagstones. Two things differ
// from lamps.mjs. A material carries only what it uses: drops of rain, petals
// and dust know no lamp and get none, and only wet or glazed ware gets the
// mirror of the lamps. And an opening is worked out once for its bulb and the
// lit room together, without the light at third hand that nobody can tell
// from the rest on a small picture. By day none of this runs, but every
// program has to be compiled and to hold the registers for it.
import { FRONT, WX, WZ } from '#game/world/courtyard/house-plan.mjs'
import { posts } from '#game/world/water/quay-motion.mjs'
import { bulbs, lampParts, lampShineGLSL, panes } from './lamps.mjs'
import { relayGLSL } from './relay.mjs'

const n = v => v.toFixed(3),
  vec = a => `vec${a.length}(${a.map(n).join(',')})`,
  // Left, right, low, high.
  rect = ([a, b, c, d]) => vec([a, c, b, d]),
  post = ({ x, z, r, top }) => vec([x, z, r, top])
// The strip of the wing looks to the west. Turned by a quarter it is a window
// like the others.
const turned = ([x, y, z]) => [z, y, -x]
const pane = (P, N, bulb, { at, rect: r }, bars, power) =>
  `handPane(${P},${N},${vec(bulb)},${n(at)},${rect(r)},${bars},${n(power)},round_)`
export const handLampGLSL =
  lampParts.base +
  lampParts.cage +
  lampParts.tone +
  `
 // x: the bulb through an opening in the wall z=at, y: the lit room behind it.
 vec2 handPane(vec3 P,vec3 N,vec3 S,float at,vec4 r,vec3 bars,float power,float round_){
  float ahead=P.z-at;if(ahead<=-.25)return vec2(0.);
  vec2 near=clamp(P.xy,r.xz,r.yw);
  vec3 v=vec3(mix(near,.5*(r.xz+r.yw),.38),at)-P;float d2=dot(v,v);v/=max(sqrt(d2),.001);
  vec2 sum=vec2(0.,max(0.,.05-.95*v.z)*smoothstep(-.25,.35,ahead)*lampFacing(N,v,round_)/(3.1416*(d2+9.)));
  if(ahead<=0.)return sum;
  vec3 way=S-P;float l2=dot(way,way),t=-ahead/way.z,soft=.09+.95*t;vec2 q=P.xy+way.xy*t;way/=sqrt(l2);
  float open=lampGap(q,r,soft);
  if(open<=0.)return sum;
  if(bars.z>0.)open*=.7*lampBars(q.x-bars.x,bars.y,bars.z,.05+.32*t)+.3*(1.-bars.z/bars.y);
  sum.x=power*open*lampHood(way.y)*lampFacing(N,way,round_)/(l2+40.);
  return sum;
 }
 vec3 lampLight(vec3 P,vec3 N,float round_){
  vec3 sum=vec3(0.);
  if(P.x>-44.&&P.z<14.){
   vec4 seen=lampSeen(P+N*1.1);
   float most=max(max(seen.r,seen.g),max(seen.b,seen.a)),fill=smoothstep(.12,.5,most);
   if(most>.002){
    seen=mix(vec4(.64*fill),vec4(1.),seen);
    vec2 e;
    if(lampRow[0].r>0.){
     float cat=lampShade(P,${vec(bulbs.hall)});
     e=${pane('P', 'N', bulbs.hall, panes.gate, 'vec3(0.,1.,0.)', 640 * 1.15)};
     sum+=lampRow[0].rgb*cat*(e.x*seen.r+e.y*${n(panes.gate.size)}*fill*(.3+.7*seen.r));
     // The paving below the house, where the house makes way for the lens.
     if(P.z<${n(FRONT)}&&P.y<2.35&&P.x>10.67&&P.x<${n(WX)}){vec3 v=${vec(bulbs.hall)}-P;sum+=lampRow[0].rgb*seen.r*lampFacing(N,normalize(v),round_)*736./(dot(v,v)+40.);}
    }
    if(lampRow[1].r>0.){
     e=${pane('P', 'N', bulbs.west, panes.lattice, 'vec3(-6.587,1.519,.5)', 300)};
     sum+=lampRow[1].rgb*seen.g*(e.x+e.y*${n(0.5 * panes.lattice.size)});
    }
    if(lampRow[2].r>0.&&P.x<${n(WX + 0.25)}){
     e=${pane('vec3(P.z,P.y,-P.x)', 'vec3(N.z,N.y,-N.x)', turned(bulbs.wing), { ...panes.strip, at: -WX }, 'vec3(0.,1.,0.)', 210)};
     sum+=lampRow[2].rgb*seen.b*(e.x+e.y*${n(2.4 * panes.strip.size)});
    }
    if(lampRow[3].r>0.&&P.z>${n(WZ - 0.25)}){
     e=${pane('P', 'N', bulbs.wing, panes.face, 'vec3(41.150,2.572,.42)', 300)};
     sum+=lampRow[3].rgb*seen.b*(e.x+e.y*${n(0.5 * panes.face.size)});
    }
    if(lampRow[4].r>0.&&P.z>${n(FRONT - 0.4)}){
     vec3 v=${vec(bulbs.eave)}-P;float d2=dot(v,v);v/=sqrt(d2);
     sum+=lampRow[4].rgb*seen.a*lampHood(v.y)*lampFacing(N,v,round_)*88./(d2+34.)*lampShade(P,${vec(bulbs.eave)});
    }
    sum*=smoothstep(-44.,-34.,P.x)*(1.-smoothstep(5.,14.,P.z));
   }
  }
  if(P.x<-26.&&lampRow[5].r>0.){
   vec3 way=lampSeat[5]-P;float d2=dot(way,way);
   if(d2<900.){
    vec3 v=way/sqrt(d2);
    sum+=lampRow[5].rgb*lampFacing(N,v,round_)*lampCage(v)*64./(d2+5.)*(1.-smoothstep(500.,900.,d2))*lampPost(P,way,${post(posts[0])})*lampShade(P,lampSeat[5]);
   }
  }
  for(int i=0;i<4;i++){
   vec3 v=flyAt[i].xyz-P;float d2=dot(v,v);
   #ifdef LAMP_FUR
   d2=d2*1.6+2.;
   #endif
   if(d2<30.)sum+=vec3(.62,.90,.20)*flyAt[i].w*(1.-d2/30.)*(1.-d2/30.)/(1.+1.7*d2);
  }
  return lampTone(sum);
 }
`
// Lamps, windows and moon on the pond. The slopes were worked out for this very
// pixel by water-hand.mjs. There the garden stands in the water as soft shapes,
// so the lit openings of the house are found on the same ray.
const glass = ({ at, rect: r }, row, gain) =>
  `s=(${n(at)}-P.z)/handRay.z;if(s>0.){q=P.xy+handRay.xy*s;soft=.35+.035*s;sum+=lampRow[${row}].rgb*lampGap(q,${rect(r)},soft)*${n(gain)};}`
export const handTrailGLSL =
  lampParts.punt +
  `
 vec3 lampTrail(vec3 P,vec3 day){
  vec3 L=lampSeat[5]-P,way=L;float d2=dot(L,L);
  if(d2>3600.)return vec3(0.);
  L/=sqrt(d2);
  vec3 view=normalize(mix(cameraPosition-P,300.*vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]),smoothstep(40.,210.,overlook)));
  vec3 H=normalize(view+L);vec2 g=-H.xz/max(H.y,.05)-handSlope;float g2=dot(g,g);
  float part=(5.2*exp(-g2/.0055)+.35*exp(-g2/.030))*(.06+.94*pow(1.-clamp(dot(view,H),0.,1.),4.))*(1.-smoothstep(300.,3600.,d2));
  float deep=lampCage(L)*L.y*16./(d2+9.)*(1.-smoothstep(120.,420.,d2));
  if(part+deep>.004){float clear=lampHull(P,vec3(0.,1.,0.),way);part*=clear*lampCage(L);deep*=clear;}
  part/=1.+.3*part;
  return lampRow[5].rgb*(part+day*deep);
 }
 vec3 lampPanes(vec3 P){
  if(handRay.z>-.02||handHidden>.98)return vec3(0.);
  vec3 sum=vec3(0.);float s,soft;vec2 q;
  ${glass(panes.gate, 0, 0.62)}
  ${glass(panes.lattice, 1, 0.8)}
  ${glass(panes.face, 3, 0.8)}
  return sum*(1.-handHidden)*handSeen;
 }
 vec3 moonTrail(vec3 P){
  float gust=windStrength(P.xz);
  vec3 lens=glintEye(P);vec2 axis=.5*facetFor(lens,sunVector),eye=lens.xz/max(.05,length(lens.xz));
  float rough=mix(.075,.20,smoothstep(.05,1.8,gust)),spread=rough*rough;
  vec3 m=glint(axis-handSum*rough*3.05,axis,eye,handTorn,spread,spread*handLost,.088);
  return vec3(.60,.76,1.)*(.075*m.z+.24*m.x+.40*m.y)*lightLevel*(1.-.62*cloudField(P.xz))*(1.-weatherPass.y)*(.12+.88*handShadow)*(1.-.7*weatherPass.z);
 }
`
// What a finished fragment shader leaves for the last step, read from its text.
// The definitions themselves do not count.
export function handTraits(source) {
  const own = source
    .split(relayGLSL)
    .join('')
    .replace(/vec3 airlight\([^}]*\}/, '')
  return {
    lit: /airlight\s*\(|lampKnown\s*=/.test(own),
    gloss: /lampGloss\s*=/.test(own)
  }
}
export const handGloss = lampParts.nearest + lampShineGLSL
