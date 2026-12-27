// The painted page on a phone. Every pixel of every frame pays for this pass,
// whatever the garden shows. grading.mjs reads the picture up to 54 times for
// one pixel; here it is 24 with the fog, for the same four styles in the same
// single program:
//  - contours and shade in the joints look along two crossed pairs instead of
//    four, the near pair upright and the far one turned by an eighth;
//  - colours next door serve the gradient, the contour, the bloom and the
//    watercolour at once;
//  - a brush side takes two reads between four pixels each instead of four.
// Colour is worked out in half precision. Depth and places keep the full one.
export const handGather = `
  if(coverage>.0001){
   vec2 before=vec2(0.);
   float step_=art?1.45+float(wash)*.95:1.;
   for(int i=0;i<4;i++){
    float side=i==1||i==3?-1.:1.;
    // Two pairs at one distance would trace the outline of the kitten a second
    // time on whatever is behind. One pair looks nearer, and the grain of the
    // paper frays both.
    float away=reach*((i<2?1.:.62)+.5*grain);
    vec2 u=(i<2?vec2(1.,0.):vec2(0.,1.))*side,q=vec2(u.x-u.y,u.x+u.y)*.70711;
    float da=z-zAt(p+pixel*u*fine),db=z-zAt(p+pixel*q*away);
    vec2 arc=vec2(depthArc(da,pitch*fine),depthArc(db,pitch*away));
    // The opposite sample came right before.
    if(side<0.){
     float small=clamp(arc.x+before.x-.12,0.,1.),broad=clamp(arc.y+before.y-.082,0.,1.);
     ao+=(small*.46+broad*.54)*.5;
    }
    before=arc;
    edge=max(edge,smoothstep(1.28,5.1,abs(da)/max(.0001,pitch*fine)));
    mediump vec4 nextPixel=textureLod(colour,p+pixel*u*step_*(1.+grain*float(art)),0.);
    mediump vec3 b=mix(c,nextPixel.rgb,step(.999,nextPixel.a));
    mediump float l=lum(b),halfValue=paperTone(b)-v;
    hard=max(hard,abs(light-l));
    derivative+=2.*u*halfValue;spread=max(spread,abs(halfValue));
    glare+=max(vec3(0.),b-.715)*.25;
    if(art){
     mediump float w=2.*exp(-abs(light-l)*(wash?5.:15.));
     avg+=w*b;count+=w;
    }
   }
  }`
// The strokes of brush.mjs with half the reads. Each one lies between texels
// and is an average of four by itself, so a side still rests on eight pixels.
const longSide = `   vec3 m=centre*1.7;
   float y=v*1.7,y2=v*v*1.7;`,
  taps = /\/\/ A compact, overlapping sample[^]*?m\/=5\.7;y\/=5\.7;y2\/=5\.7;/
export function handStrokes(brushes) {
  if (!brushes.includes(longSide) || !taps.test(brushes)) throw Error('笔触代码已变，请核对 grade-hand.mjs')
  return brushes
    .replace(
      longSide,
      `   mediump vec3 m=centre*.85;
   mediump float y=v*.85,y2=v*v*.85;`
    )
    .replace(
      taps,
      `for(int j=0;j<2;j++){
    vec2 xy=uv+offset*(j==0?1.42:.80)+stepper*(j==0?.55:-.55);
    mediump vec4 ink=textureLod(colour,xy,0.);
    mediump vec3 s=mix(centre,ink.rgb,smoothstep(.982,1.,ink.a));
    mediump float l=paperTone(s);
    m+=s;y+=l;y2+=l*l;
   }
   m/=2.85;y/=2.85;y2/=2.85;`
    )
}
