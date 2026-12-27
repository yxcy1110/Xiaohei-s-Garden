// 水面方向光学。A highlight belongs to the eye and the light, not to the
// pond: ask which slope would mirror the light into the lens, then compare
// it with the slopes the ripples really have. Ripples too small for a pixel
// widen the lobe instead of flickering (LEAN mapping, for stationary tiles).

// The bright gap in the sky above the upstream bend. From the exhibition
// view its likeness lies in the mouth of the arch, as in the concept.
export const skyGap = [65, 52, -62]
// Ripple tiles: texels a side, share of slope variance lost by mip level.
export const rippleTexels = 256
export const fade = [2.5, 7.55]

// ---- the same optics on the CPU, for tests and tools ----------------------
export function facetSlope(view, light) {
  const y = Math.max(0.08, view[1] + light[1])
  return [-(view[0] + light[0]) / y, -(view[2] + light[2]) / y]
}
export function slopeLoss(size, px) {
  const t = (Math.log2(Math.max(1e-4, (px * rippleTexels) / size)) - fade[0]) / (fade[1] - fade[0]),
    s = Math.min(1, Math.max(0, t))
  return s * s * (3 - 2 * s)
}

export const opticsGLSL = `
 uniform highp sampler3D caustics;
 const vec3 skyGap=vec3(${skyGap.map(v => v.toFixed(1)).join(',')});
 // Slope a facet needs to throw light from l into the eye at v.
 vec2 facetFor(vec3 v,vec3 l){vec3 h=v+l;return -h.xz/max(.08,h.y);}
 float slopeLoss(float size,float px){return smoothstep(${fade[0].toFixed(2)},${fade[1].toFixed(2)},log2(max(1.e-4,px*${rippleTexels}./size)));}
 // The diorama is looked at like a tray on a table. A parallel projection
 // has no eye, so lend it one at half the boom: the likeness then travels.
 vec3 glintEye(vec3 p){return normalize(cameraPosition*mix(1.,.5,smoothstep(40.,210.,overlook))-p);}
 // x: painted flake, y: bright core, z: the soft path around them.
 // miss: slope still wanting, spread: variance of the ripples, lost: the
 // part of it below a pixel. Slope along the sight line counts for more, as
 // its crests run across the view: flakes become level strokes of a brush.
 vec3 glint(vec2 miss,vec2 need,vec2 eye,float torn,float spread,float lost,float size){
  vec2 m=vec2(dot(miss,eye)*1.45,dot(miss,vec2(-eye.y,eye.x))*.62),n=m+vec2(size*.55,0.);
  float v=size*size+lost,e=exp(-.5*dot(m,m)/v)+.16*torn,f=exp(-.9*dot(n,n)/v)+.20*torn,keep=size/sqrt(v);
  float a=.05+.7*fwidth(e),b=.05+.7*fwidth(f);
  return vec3(smoothstep(.40-a,.40+a,e)*keep,smoothstep(.66-b,.66+b,f)*keep,exp(-.5*dot(need,need)/(.030+1.7*spread)));
 }
 // Sky on the mirrored ray: brighter below the sun, deeper on the far side.
 vec3 skyToward(vec3 sky,vec3 ray,vec3 warm,float sun){
  float side=.5+.5*dot(normalize(ray.xz+1.e-5),normalize(sunVector.xz+1.e-5)),near=max(0.,dot(ray,sunVector));
  return sky*mix(.93,1.16,side*side)+warm*(.05+.20*sun)*pow(near,7.);
 }
 // Where the refracted sunbeam that lights bed point b crossed the surface.
 vec2 beamAt(vec2 b,float d){vec2 l=sunVector.xz/1.333;return b+l/sqrt(max(.2,1.-dot(l,l)))*d;}
 // Folds open and close in place; the wind only carries them along.
 float causticNet(vec2 q,vec2 wind,float t){
  const mat2 a=mat2(.454,-.891,.891,.454),b=mat2(-.292,.956,-.956,-.292);
  float n=texture(caustics,vec3(a*(q-wind*.42)/12.4,t*.125),-.7).r;
  if(renderBudget.y>.4)n=n*.70+.30*texture(caustics,vec3(b*(q-wind*.20)/20.6+.31,t*.093+.4),-.7).r;
  return n;
 }
 // The sheet of ice-field.mjs with its fine detail. x: cover, y: rims and
 // cracks, z: thickness, w: tone of the plate. grain and swell only fray
 // the margin; where it lies and where it is broken is the state's affair.
 vec4 shoreIce(vec2 p,float grain,float swell){
  vec2 own=iceAt(p);
  if(iceState.x<.02)return vec4(0.);
  // Long, unequal plates; the crack between two of them runs straight.
  const vec2 span=vec2(4.6,3.7);
  vec2 bend=.22*vec2(grain,swell*.4),g=p/span+bend,id=floor(g),f=fract(g),pick=vec2(0.),heart=vec2(0.);
  float first=9.,second=9.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
   vec2 o=vec2(float(i),float(j)),c=id+o,r=o+vec2(hash2d(c),hash2d(c+41.7))*.82+.09-f;
   float d=dot(r,r);
   if(d<first){second=first;first=d;pick=c;heart=id+f+r;}else second=min(second,d);
  }
  float tone=hash2d(pick+7.3),gap=sqrt(second)-sqrt(first),px=fwidth(p.x)+fwidth(p.y);
  // Broken or rotten ice parts along the cracks; small plates go under first.
  // Towards open water it ends in whole plates that have come adrift: each
  // is there or not by the frost at its own middle.
  float reach=iceAt((heart-bend)*span).x,have=smoothstep(.03,.06,reach-.15*tone),margin=1.-smoothstep(.16,.42,reach);
  float loose=max(own.y,iceState.y*(.35+.5*(1.-own.x))),seam=max(.62*loose*(.55+.45*tone),.10*margin*(.35+tone));
  float plate=smoothstep(seam,seam+.03+px*.12,gap+step(seam,.001))*(1.-smoothstep(tone*.45+.42,tone*.45+.60,own.y));
  float body=have*plate*smoothstep(0.,.02,own.x+.12);
  if(body<.002)return vec4(0.);
  float rim=step(.001,seam)*(1.-smoothstep(seam+.02,seam+.09+px*.10,gap))*.85;
  float hair=(1.-smoothstep(.006,.022+px*.10,gap))*step(.55,hash2d(pick+3.1))*(1.-smoothstep(.25,.9,px))*(1.-step(.002,seam));
  // Bubbles caught below the sheet, close by only.
  vec2 b=p*1.9,k=floor(b),q=fract(b)-.5-.5*(vec2(hash2d(k),hash2d(k+9.))-.5);
  float pearl=step(.80,hash2d(k+2.7))*(1.-smoothstep(.05,.05+.13*hash2d(k+5.),length(q)))*(1.-smoothstep(.06,.25,px));
  // Milky where air froze in, dark clear windows between. In mild weather a
  // film of water makes it glassy at once, long before it is gone.
  float cloudy=smoothstep(.12,.95,max(own.x,.6*reach))*(.30+.70*smoothstep(.34,.66,noise2d(p*.17+9.)+.10*grain));
  cloudy*=mix(.40,1.,climateState.w);
  return vec4(body,body*clamp(rim+.55*hair+.45*pearl,0.,1.),cloudy,tone);
 }
`
