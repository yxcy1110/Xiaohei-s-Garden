// Where the lamps of the valley are, and how their light falls. Six sources:
// the hall behind its open door, a window of the house and two of the wing, an
// enamel lamp under the eave, a storm lantern at the mooring. Behind each
// window hangs a bulb that can be seen from the yard, and its light leaves the
// house by the same line of sight: the door and the bars are drawn on the
// flagstones, sharp at the wall and softer with every step away from it.
// What stands in between is kept in lamp-shade.mjs.
// No WebGL here: the same numbers place the shapes, the halos and the light.
import { lattice, floor, ground, BACK, CUT, FRONT, WX, WZ } from '#game/world/courtyard/house-plan.mjs'
import { mooring, posts, surface } from '#game/world/water/quay-motion.mjs'
import { smooth } from '#game/world/terrain/land.mjs'
import { shadeGLSL } from './lamp-shade.mjs'
const side = [-63.8, 8.6, -54.6, 16.8],
  face = [41, 8.9, 51.8, 16.7],
  // The blind of the west window of the wing leaves this strip open.
  strip = [side[0], side[1], side[2], 10.45],
  // The clear opening of the door: inside its posts, above the threshold.
  gate = [17.75, 3.2, 27.85, 16.4],
  post = posts[0]
// The lantern hangs on an arm of the taller mooring post, over the punt.
export const lantern = { x: post.x - 1.9, y: post.top - 1.35, z: post.z + 1.05, arm: post.top - 0.3 }
export const eaveLamp = { x: 12.75, y: 17.7, z: -67.9, hook: 19.86 }
// The same enamel lamp once more, from the middle beam of the hall, over the
// table. Its light is what the open door lets out.
export const hallLamp = { x: 21.8, y: 14.9, z: -83.5, hook: 20.2 }
// Middle of each bulb. An enamel shade carries it a little above its rim.
export const bulbs = {
  hall: [hallLamp.x, hallLamp.y + 0.16, hallLamp.z],
  west: [-1.6, 16.6, -75.5],
  wing: [41.5, 14.6, -54.5],
  eave: [eaveLamp.x, eaveLamp.y + 0.16, eaveLamp.z]
}
// The wick, below the hook the lantern swings from.
const wick = 0.16,
  drop = lantern.arm - lantern.y + wick
export const lamps = [
  { name: '堂屋', at: [22.8, 9.5, FRONT + 0.3], from: 0.03, tint: [1, 0.61, 0.28], live: 0.05 },
  { name: '西间窗', at: [0.5, 15, FRONT + 0.3], from: 0.16, tint: [1, 0.64, 0.31], live: 0.02 },
  { name: '厢房西窗', at: [WX - 0.3, 9.6, -59.2], from: 0.3, tint: [1, 0.67, 0.35], live: 0.02 },
  { name: '厢房前窗', at: [46.4, 12.8, WZ + 0.3], from: 0.3, tint: [1, 0.67, 0.35], live: 0.02 },
  { name: '檐灯', at: bulbs.eave, from: 0.44, tint: [1, 0.66, 0.33], live: 0 },
  {
    name: '马灯',
    at: [lantern.x, lantern.y - wick, lantern.z],
    from: 0.56,
    tint: [1, 0.57, 0.22],
    live: 0.06
  }
]
// Lit one after another while the glow of the evening rises.
export const lampLevels = (glow = 0) => lamps.map(({ from }) => smooth(from, from + 0.2, glow))
// A flame is never quite still. Steady in time, so a recording repeats it.
export const flicker = (i, t) =>
  1 + lamps[i].live * (0.6 * Math.sin(t * 7.3 + i * 2.1) + 0.4 * Math.sin(t * 11.9 + i) * Math.sin(t * 2.3))
// How far the lantern leans out for each unit below its hook. The mesh and the
// light it throws swing by the same words, once here and once in the shader.
export const swayGLSL = `
 vec2 lanternLean(float t,vec4 wind){return min(1.4,wind.z)*(vec2(.030*sin(t*1.9),.026*sin(t*1.63+1.2))+.022*wind.xy);}
`
export function lanternSeat(t = 0, wind = { x: 0, y: 0, z: 0 }, out = [0, 0, 0]) {
  const k = Math.min(1.4, wind.z) * drop
  out[0] = lantern.x + k * (0.03 * Math.sin(t * 1.9) + 0.022 * wind.x)
  out[1] = lantern.arm - drop
  out[2] = lantern.z + k * (0.026 * Math.sin(t * 1.63 + 1.2) + 0.022 * wind.y)
  return out
}
// Seats for the table of lamp-shade.mjs, a channel each. A window counts from
// a place in front of it. The wing has two that share one channel: only the
// corner between them sees both, and there one gives way to the other.
const east = x => smooth(30, 34, x)
export const shadePlan = [
  [{ at: [hallLamp.x, 14.4, hallLamp.z], open: [15.5, 3.1, -77, 30.5, 17.5, -69.6], from: BACK }],
  [{ at: [0.5, 14.4, FRONT + 1.7], from: FRONT }],
  [
    { at: [WX - 1.1, 9.4, -59.2], share: x => 1 - east(x), from: FRONT },
    { at: [46.4, 12.6, WZ + 1.5], share: east, from: FRONT }
  ],
  [{ at: [eaveLamp.x, 17.1, eaveLamp.z], from: FRONT }]
]
// The ring of the well stands in the yard and belongs to the paving.
export const shadeRound = [[-6, -48, 6.3, ground, ground + 4.05]]

const n = v => v.toFixed(3),
  vec = a => `vec${a.length}(${a.map(n).join(',')})`,
  rect = a => vec([a[0], a[2], a[1], a[3]]),
  // Lowest and highest corner of an opening in the wall z=at.
  corners = (a, at) => vec([a[0], a[1], at]) + ',' + vec([a[2], a[3], at]),
  area = a => n((a[2] - a[0]) * (a[3] - a[1])),
  middle = a => [(a[0] + a[2]) / 2, (a[1] + a[3]) / 2]
const [gx, gy] = middle(gate),
  [lx, ly] = middle(lattice),
  [sz, sy] = middle(strip),
  [fx, fy] = middle(face)
// Light that reaches a surface at P with normal N. `round` is 0 for a hard
// Lambert surface and 1 for grass and leaves that catch light all around.
// In pieces, for the phone needs only some of them, see lamps-hand.mjs.
const base = `
 ${shadeGLSL}
 uniform vec4 lampRow[6],flyAt[4];
 uniform vec3 lampCat,lampSeat[6];
 uniform float lampFine;
 float lampFacing(vec3 N,vec3 L,float round_){float d=dot(N,L);return max(0.,mix(.05+.95*d,.52+.48*d,round_));}
 // The kitten in front of a lamp. The edge softens with its distance.
 float lampShade(vec3 P,vec3 S){
 #ifdef LAMP_FUR
  return 1.;
 #else
  vec3 r=S-P;float l2=dot(r,r),t=clamp(dot(lampCat-P,r)/l2,0.,1.),far=t*sqrt(l2);
  return 1.-.82*(1.-smoothstep(1.05,2.1+.24*far,length(P+r*t-lampCat)))*smoothstep(.2,1.4,far);
 #endif
 }
 // Share of a bulb that is seen through an opening r=(left,right,low,high).
 float lampGap(vec2 q,vec4 r,float soft){
  vec2 a=smoothstep(r.xz-soft,r.xz+soft,q)*(1.-smoothstep(r.yw-soft,r.yw+soft,q));return a.x*a.y;
 }
 // The same behind upright bars, one in every gap, by the exact mean of the
 // pattern over the width of the edge. Far away it settles to an even tone.
 float lampBars(float x,float gap,float wide,float soft){
  vec2 e=vec2(x-soft,x+soft),c=floor(e/gap)*wide+min(mod(e,gap),wide);return 1.-(c.y-c.x)/(2.*soft);
 }
 // An enamel shade: open below, dark above its rim. up is the height of the
 // bulb over the point, along the line between them.
 float lampHood(float up){return .05+.95*smoothstep(-.03,.24,up);}
`
const openings = ` // Nearest and middle point of an opening, mixed: close to the wall the light
 // of the room follows the frame, from further off it is one soft source.
 float lampPane(vec3 P,vec3 N,vec3 near,vec3 mid,vec3 out_,float size,float round_){
  vec3 v=mix(near,mid,.38)-P;float d2=dot(v,v),d=sqrt(d2);v/=max(d,.001);
  return max(0.,.05+.95*dot(-v,out_))*smoothstep(-.25,.35,dot(P-mid,out_))*lampFacing(N,v,round_)*size/(3.1416*(d2+9.))*lampShade(P,mid);
 }
 // A bulb behind the wall z=at. The line to it says what it still lights.
 float lampBeam(vec3 P,vec3 N,vec3 S,float at,vec4 r,vec3 bars,float round_){
  vec3 way=S-P;if(P.z<at)return 0.;
  float d2=dot(way,way),t=(at-P.z)/way.z,soft=.09+.95*t;vec2 q=P.xy+way.xy*t;way/=sqrt(d2);
  float open=lampGap(q,r,soft);
  if(open<=0.)return 0.;
  // Seven tenths come from the bulb and draw the bars, the rest from the white
  // enamel around it, which is too wide for them.
  if(bars.z>0.)open*=.7*lampBars(q.x-bars.x,bars.y,bars.z,.05+.32*t)+.3*(1.-bars.z/bars.y);
  return open*lampHood(way.y)*lampFacing(N,way,round_)*lampShade(P,S)/(d2+40.);
 }
 float lampDoor(vec3 P,vec3 N,float round_){
  const vec3 S=${vec(bulbs.hall)};
  // Behind the front only the paving below the house: it shows when the house
  // makes way for the lens. The room itself is lit in courtyard-kit.mjs.
  if(P.z<${n(FRONT)}){
   vec3 way=S-P;
   return step(P.y,${n(floor - 0.3)})*smoothstep(${n(CUT)},${n(CUT + 2)},P.x)*(1.-smoothstep(${n(WX - 2)},${n(WX)},P.x))*step(${n(BACK)},P.z)*lampFacing(N,normalize(way),round_)*640./(dot(way,way)+40.);
  }
  return 640.*lampBeam(P,N,S,${n(FRONT)},${rect(gate)},vec3(0.,1.,0.),round_);
 }
 // The strip below the blind lies in a wall that looks to the west.
 float lampStrip(vec3 P,vec3 N,float round_){
  vec3 way=${vec(bulbs.wing)}-P;if(P.x>${n(WX)})return 0.;
  float d2=dot(way,way),t=(${n(WX)}-P.x)/way.x;vec2 q=P.zy+way.zy*t;
  return lampGap(q,${rect(strip)},.09+.95*t)*lampFacing(N,way/sqrt(d2),round_)*lampShade(P,${vec(bulbs.wing)})*210./(d2+40.);
 }
`
const cage = ` // A lantern does not light what is right below it: there its own tank stands
 // in the way. The cap does the same above, four wires draw faint rays.
 // v points from the lit place to the flame.
 float lampCage(vec3 v){
  // The wires stand turned by half a radian, as storm-lantern.mjs builds them.
  float flat_=length(v.xz);vec2 a=abs(mat2(.878,.479,-.479,.878)*v.xz)/max(flat_,.001);
  return (.07+.93*(1.-smoothstep(.62,.82,v.y)))*(.12+.88*smoothstep(-.93,-.74,v.y))*(1.-.24*(1.-smoothstep(0.,.24,min(a.x,a.y)))*smoothstep(.1,.5,flat_));
 }
 // A mooring post between P and the flame; c is its axis, radius and top.
 float lampPost(vec3 P,vec3 way,vec4 c){
  vec2 o=c.xy-P.xz;float t=clamp(dot(o,way.xz)/max(dot(way.xz,way.xz),.0001),0.,1.),soft=.07+.22*t;
  return 1.-.94*(1.-smoothstep(c.z*.97-soft,c.z*.97,length(way.xz*t-o)))*(1.-smoothstep(c.w-.28,c.w-.04,P.y+way.y*t));
 }
`
const punt = ` // Seen from above, how far a place lies inside the rim of the punt. The
 // outline is the one of hull-profile.mjs, middle and yaw of quay-motion.mjs.
 float lampRim(vec2 p){
  p-=${vec([mooring.x, mooring.z])};
  vec2 q=vec2(p.x*${n(Math.cos(mooring.yaw))}-p.y*(${n(Math.sin(mooring.yaw))}),p.x*(${n(Math.sin(mooring.yaw))})+p.y*${n(Math.cos(mooring.yaw))});
  float aft=step(q.x,-2.1),b=min(1.,mix((q.x+2.1)/15.2,(-2.1-q.x)/11.,aft));
  return min(3.02-mix(1.28,.46,aft)*pow(max(b,0.),2.1)-abs(q.y),13.1-abs(q.x));
 }
 // The boards of the punt: a line that is inside at one end only has passed
 // them below the rim. The skin that looks outwards belongs to the outside.
 float lampHull(vec3 P,vec3 N,vec3 way){
  vec2 o=P.xz-${vec([mooring.x, mooring.z])};
  if(way.y<.01||P.y>1.6||abs(o.x)>16.||abs(o.y)>9.)return 1.;
  float t=(1.65-P.y)/way.y;if(t>=1.)return 1.;
  float a=smoothstep(-.35,-.1,lampRim(P.xz))*(1.-smoothstep(.1,.5,N.z*sign(o.y))),b=smoothstep(-.1-.9*t,.1+.9*t,lampRim(P.xz+way.xz*t));
  return 1.-.93*(a+b-2.*a*b);
 }
`
const tone = ` // Dim light stays as it is, and close to a lamp it levels out at the colour
 // of the paint: a lit wall keeps its grain and never burns to blank paper.
 // All lamps together, so no channel tips over on its own.
 vec3 lampTone(vec3 E){
  float e=max(E.r,max(E.g,E.b));
  return e<=0.?vec3(0.):mix(E/e,vec3(1.,.74,.44),.55*smoothstep(.5,2.4,e))*e/sqrt(1.+1.05*e*e);
 }
`
const whole = ` vec3 lampLight(vec3 P,vec3 N,float round_){
  vec3 sum=vec3(0.);
  // The yard, the bank below it and the bridge head. Nothing further is lit.
  if(P.x>-44.&&P.z<14.){
   vec4 seen=lampSeen(P+N*1.1);
   // Light at second hand turns corners but does not pass a wall: a place
   // that no lamp of the yard can see lies inside or below something.
   float most=max(max(seen.r,seen.g),max(seen.b,seen.a)),fill=smoothstep(.12,.5,most);
   // Roofs, rooms and the far side of the house ask for nothing more. What
   // follows is left out as well wherever it would come to nothing: a window
   // lights only the side of the wall it looks to.
   if(most>.002){
   bool yard=P.z>${n(FRONT - 0.25)};
   // White walls, pale stone and four lamps: what one of them misses the lit
   // walls make up for in part, so no shadow out here is hard or black.
   seen=mix(vec4(.64*fill),vec4(1.),seen);
   if(lampRow[0].r>0.){
    vec3 near=vec3(clamp(P.x,${n(gate[0])},${n(gate[2])}),clamp(P.y,${n(gate[1])},${n(gate[3])}),${n(FRONT)});
    sum+=lampRow[0].rgb*1.15*lampDoor(P,N,round_)*seen.r;
    if(yard)sum+=lampRow[0].rgb*fill*(.3+.7*seen.r)*lampPane(P,N,near,vec3(${n(gx)},${n(gy)},${n(FRONT)}),vec3(0.,0.,1.),${area(gate)},round_);
    // Lit flagstones hand a little on to the soffit and to the side of a jar.
    if(lampFine>.5&&P.z>${n(FRONT)}){vec3 v=vec3(21.5,${n(ground)},-62.5)-P;float d2=dot(v,v);v/=sqrt(d2+.01);sum+=lampRow[0].rgb*vec3(1.,.92,.82)*fill*max(0.,-v.y)*lampFacing(N,v,round_)*13./(d2+36.);}
   }
   if(yard&&lampRow[1].r>0.){
    vec3 near=vec3(clamp(P.x,${n(lattice[0])},${n(lattice[2])}),clamp(P.y,${n(lattice[1])},${n(lattice[3])}),${n(FRONT)});
    sum+=lampRow[1].rgb*seen.g*(300.*lampBeam(P,N,${vec(bulbs.west)},${n(FRONT)},${rect(lattice)},vec3(-6.587,1.519,.5),round_)+.5*lampPane(P,N,near,vec3(${n(lx)},${n(ly)},${n(FRONT)}),vec3(0.,0.,1.),${area(lattice)},round_));
   }
   if(lampRow[2].r>0.&&P.x<${n(WX + 0.25)}){
    vec3 near=vec3(${n(WX)},clamp(P.y,${n(strip[1])},${n(strip[3])}),clamp(P.z,${n(side[0])},${n(side[2])}));
    sum+=lampRow[2].rgb*seen.b*(lampStrip(P,N,round_)+2.4*lampPane(P,N,near,vec3(${n(WX)},${n(sy)},${n(sz)}),vec3(-1.,0.,0.),${area(strip)},round_));
   }
   if(lampRow[3].r>0.&&P.z>${n(WZ - 0.25)}){
    vec3 near=vec3(clamp(P.x,${n(face[0])},${n(face[2])}),clamp(P.y,${n(face[1])},${n(face[3])}),${n(WZ)});
    sum+=lampRow[3].rgb*seen.b*(300.*lampBeam(P,N,${vec(bulbs.wing)},${n(WZ)},${rect(face)},vec3(41.150,2.572,.42),round_)+.5*lampPane(P,N,near,vec3(${n(fx)},${n(fy)},${n(WZ)}),vec3(0.,0.,1.),${area(face)},round_));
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
    float clear=lampPost(P,way,${vec([posts[0].x, posts[0].z, posts[0].r, posts[0].top])})*lampPost(P,way,${vec([posts[1].x, posts[1].z, posts[1].r, posts[1].top])});
    if(clear>.07)clear*=lampHull(P,N,way);
    sum+=lampRow[5].rgb*lampFacing(N,v,round_)*lampCage(v)*64./(d2+5.)*(1.-smoothstep(500.,900.,d2))*clear*lampShade(P,lampSeat[5]);
    // The pond below holds the flame once more, for whatever looks down on it.
    if(lampFine>.5&&P.y>${n(surface)}){v=vec3(lampSeat[5].x,${n(2 * surface)}-lampSeat[5].y,lampSeat[5].z)-P;d2=dot(v,v);sum+=lampRow[5].rgb*max(0.,dot(N,v))/sqrt(d2)*4.5/(d2+3.)*(1.-smoothstep(200.,500.,d2));}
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
const nearest = ` // The place on lamp i that lies closest to a line from a along d: a window is
 // met anywhere inside its frame, a bulb or a flame only in the middle.
 vec3 lampNearest(int i,vec3 a,vec3 d){
  float s=i==2?${n(WX)}-a.x:(i==3?${n(WZ)}:${n(FRONT)})-a.z,k=i==2?d.x:d.z;
  s=s*k>0.?min(s/k,400.):400.;
  vec3 q=a+d*s;
  if(i==0)q=clamp(q,${corners(gate, FRONT)});
  else if(i==1)q=clamp(q,${corners(lattice, FRONT)});
  else if(i==2)q=clamp(q,vec3(${n(WX)},${n(strip[1])},${n(side[0])}),vec3(${n(WX)},${n(strip[3])},${n(side[2])}));
  else if(i==3)q=clamp(q,${corners(face, WZ)});
  else q=lampSeat[i];
  return q;
 }
`
export const lampFieldGLSL = base + openings + cage + punt + tone + whole + nearest
export const lampParts = { base, cage, punt, tone, nearest }
// Openings by name, for the light and for their likeness in the pond.
export const panes = {
  gate: { at: FRONT, rect: gate, size: (gate[2] - gate[0]) * (gate[3] - gate[1]) },
  lattice: { at: FRONT, rect: lattice, size: (lattice[2] - lattice[0]) * (lattice[3] - lattice[1]) },
  strip: { at: WX, rect: strip, size: (strip[2] - strip[0]) * (strip[3] - strip[1]) },
  face: { at: WZ, rect: face, size: (face[2] - face[0]) * (face[3] - face[1]) }
}
// What a wet or polished surface shows of the lamps, seen along V. `rough` is
// the spread of its slopes: a lamp is drawn out towards the lens over a film of
// water and stays small on glaze. It mirrors as little as water does, a few
// parts in a hundred from above and more at a shallow angle. An open door is
// no brighter there than the room behind it; only bulbs and the flame glint.
export const lampShineGLSL = `
 vec3 lampShine(vec3 P,vec3 N,vec3 V,float rough){
  float nv=clamp(dot(N,V),.06,1.),film=.02+.98*pow(1.-nv,5.);
  vec3 R=reflect(-V,N),sum=vec3(0.);
  bool yard=P.x>-44.&&P.z<14.;vec4 seen=yard?lampSeen(P+N*1.1):vec4(0.);
  for(int i=0;i<6;i++){
   if(lampRow[i].r<.002||(i<5?!yard:P.x>-26.))continue;
   vec3 L=lampNearest(i,P,R)-P;float d2=dot(L,L);L/=sqrt(d2);
   if(dot(N,L)<=0.)continue;
   vec3 H=normalize(L+V);float h=max(.05,dot(N,H)),lobe=exp((1.-1./(h*h))/rough);
   if(lobe<.004)continue;
   if(i<4){
    float before=i==2?${n(WX)}-P.x:P.z-(i==3?${n(WZ)}:${n(FRONT)});
    sum+=lampRow[i].rgb*lobe*.42*min(1.,(i==1?${area(lattice)}:i==2?${area(strip)}:${area(face)})/(12.*rough*d2))*smoothstep(0.,.4,before)*(i==0?seen.r:i==1?.5*seen.g:seen.b);
   }else sum+=lampRow[i].rgb*lobe*min(9.,(i==4?88.*lampHood(L.y)*seen.a:64.*lampCage(L))/((d2+3.)*4.*rough*nv));
  }
  sum*=film;return sum/(1.+.9*sum.r);
 }
`
// The same sources as they light a drop of water in the air: no surface to
// face, and only as much as the lens may see of a lamp whose wall gives way.
export const lampAirGLSL = `
 float lampNear(vec3 v,float a,float b){return a/(b+dot(v,v));}
 vec3 lampAir(vec3 P){
  vec3 sum=vec3(0.);
  if(P.x>-44.&&P.z<14.){
   vec4 seen=lampSeen(P);
   sum+=lampRow[0].rgb*lampDoor(P,normalize(${vec(bulbs.hall)}-P),0.)*seen.r;
   sum+=lampRow[1].rgb*lampNear(${vec([lx, ly, FRONT])}-P,26.,12.)*smoothstep(0.,1.5,P.z-(${n(FRONT)}))*seen.g;
   sum+=lampRow[2].rgb*lampNear(${vec([WX, sy, sz])}-P,9.,12.)*smoothstep(0.,1.5,${n(WX)}-P.x)*seen.b;
   sum+=lampRow[3].rgb*lampNear(${vec([fx, fy, WZ])}-P,22.,12.)*smoothstep(0.,1.5,P.z-(${n(WZ)}))*seen.b;
   vec3 v=${vec(bulbs.eave)}-P;float d2=dot(v,v);
   sum+=lampRow[4].rgb*lampHood(v.y/sqrt(d2+.01))*40./(d2+11.)*seen.a;
   sum*=smoothstep(-44.,-34.,P.x)*(1.-smoothstep(5.,14.,P.z));
  }
  // The flame lights the fog close to it and does not dye the pond.
  if(P.x<-26.){vec3 v=lampSeat[5]-P;float d2=dot(v,v),k=max(0.,1.-d2/190.);sum+=lampRow[5].rgb*lampCage(v/sqrt(d2+.01))*k*k*8./(d2+5.);}
  return sum;
 }
`
