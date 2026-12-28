// The paper stays on the page. Marks that describe a shape follow the
// local light gradient, with continuously weighted sides of the contour.
// Read only the real 3D scene and its depth, never a history of the camera.
// Each corner belongs to two sides. Meet halfway between the former
// offsets (1.07, 1) and (1, 1.07), and reuse both pigment and tone.
const corner = `
 vec4 brushSample(vec2 uv,vec3 centre){
  vec4 ink=textureLod(colour,uv,0.);
  vec3 s=mix(centre,ink.rgb,smoothstep(.982,1.,ink.a));
  return vec4(s,paperTone(s));
 }`
const corners = `
  vec2 a0=1.035*(across+along),a1=1.035*(across-along);
  vec4 mm=brushSample(uv-a0,centre),pp=brushSample(uv+a0,centre);
  vec4 mp=brushSample(uv-a1,centre),pm=brushSample(uv+a1,centre);`
const sides = `
   vec4 p=side==0||side==2?mm:pp;
   vec4 q=side==0||side==3?mp:pm;
   vec4 wide=brushSample(uv+offset*1.83,centre);
   vec4 nearInk=brushSample(uv+offset*.527,centre);
   vec4 tones=vec4(wide.w,nearInk.w,p.w,q.w);
   vec3 m=(centre*1.7+wide.rgb+nearInk.rgb+p.rgb+q.rgb)/5.7;
   float y=(v*1.7+dot(tones,vec4(1.)))/5.7;
   float y2=(v*v*1.7+dot(tones,tones))/5.7;`

export const brushes = handset => `
 float depthArc(float d,float width){
  // Sine of the angle above the image plane, with finite local reach.
  // Opposite samples cancel a tilted tabletop or a smooth hillside.
  float l=d*inversesqrt(d*d+width*width);
  return l*(1.-smoothstep(1.16,4.15,abs(d)));
 }
 float paperTone(vec3 c){return sqrt(max(.00005,lum(c)));}
 ${handset ? '' : corner}
 vec3 pigmentLayer(vec3 centre,vec3 block,float v,float spread,float edge,float ao,float grain,float fibres){
  float activeColour=clamp((max(centre.r,max(centre.g,centre.b))-min(centre.r,min(centre.g,centre.b)))/(.016+v*v),0.,1.);
  float strength=.494+.291*smoothstep(.025,.33,spread);
  strength*=.19+.81*smoothstep(.079,.37,activeColour);
  vec3 c=mix(centre,block,strength);
  float pale=paperTone(c);
  float dark=1.-smoothstep(.168,.647,pale);
  float sun=smoothstep(.42,.89,pale+.046*grain);
  // Large values before local colour. Narrow intervals leave a soft edge.
  float l=tone(pale+.009*grain,10.,.293);
  c*=1.+(.80+activeColour*.44)*(l-pale);
  c=adjust(c,1.035-.081*dark);
  c*=mix(vec3(1.11,1.042,.906),vec3(.931,1.018,1.063),dark);
  c+=vec3(.042,.018,.0025)*sun*sun;
  // Lift deep marks with warm light from the paper, limiting the effect
  // on neutral ink and on the kitten's face.
  c+=vec3(.007,.006,.004)*dark*(.16+.84*activeColour);
  c*=1.-ao*vec3(.59,.638,.686);
  float separation=clamp(spread*3.15,0.,1.);
  float edgeTone=max(0.,paperTone(block)-v)*2.08;
  float pigment=(.19+.23*dark)*separation+.14*edge;
  pigment*=.53+.51*dark+.69*edgeTone;
  c*=1.-min(.384,pigment)*vec3(.882,.94,1.);
  c*=1.+grain*.117+.043*fibres;
  c+=vec3(.0034,.0033,.0023)*(.51+grain);
  // Avoid adding the value of white paper to deep neutral blacks.
  float ink=smoothstep(.049,.305,activeColour+.65*v);
  return mix(centre*.941,c,.11+.89*ink);
 }
 vec3 gouache(vec2 uv,vec3 centre,vec2 derivative,float spread,float edge,float ao,float grain,float fibres,float brushWidth){
  float a=length(derivative);
  vec2 n=a>.0002?derivative/a:vec2(.34,.9404);
  vec2 t=vec2(-n.y,n.x);
  float v=paperTone(centre);
  // Shorter strokes near a thin contour, wider ones within a lit canopy.
  float radius=brushWidth*(1.17+.34*grain-.29*smoothstep(.13,.51,a));
  vec2 across=pixel*n*radius,along=pixel*t*radius*mix(.96,1.66,smoothstep(.04,.4,a));
  vec3 c=centre*.071;
  float sum=.071;
  ${handset ? '' : corners}
  for(int side=0;side<4;side++){
   vec2 offset=(side<2?across:along)*(mod(float(side),2.)*2.-1.);
   ${handset || sides}
   float dev=max(0.,y2-y*y)+.58*(y-v)*(y-v);
   float weight=1./(1.+dev*91.);
   weight*=weight;
   c+=m*weight;sum+=weight;
  }
  vec3 block=c/sum;
  return pigmentLayer(centre,block,v,spread,edge,ao,grain,fibres);
 }
`
