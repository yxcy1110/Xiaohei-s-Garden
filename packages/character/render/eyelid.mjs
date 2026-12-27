// Lids, tears and pupil finish of the painted eye, in the head-local frame.
//
// The white follows the closing lid arc. The iris keeps more height behind
// the lid. Preserve a ring of white around it to the end, so the black iris
// and black fur never join at the edge of a half-blink.
//
// A closing eye is one opaque silhouette. First the iris sinks behind the
// lids, then the white narrows onto the resting line, and the lash comes out
// from below it. They never fade through each other: a lash over what is left
// of the pupil reads as a second line drawn across the eye.
export const eyelidShader = `
 // Share of the open height left at a given closure. It leads the channel a
 // little, because a flat eye spans a broader arc of the cranium.
 // It drops faster while the pupil goes. Together with irisSunk the visible
 // white only ever shrinks. A pupil that goes sooner leaves a bright empty
 // wedge, which flashes up near the end of a slow blink.
 float lidHeight(float blink){
   return (1.-blink)*(1.-.37*blink)*(1.-.45*smoothstep(.70,.90,blink))+.012*blink;
 }
 // Half-way down the upper lid is still a dome. Without this the narrow eye is
 // a flat wedge. A line that rests the other way round, as in sleep, does
 // without it, or the lid would turn over in the middle of the blink.
 float lidDome(float u,float arc,float blink){
   return .22*blink*(1.-blink)*(.42-u*u)*smoothstep(-.3,0.,arc);
 }
 // The curve onto which the eye gathers: its own centre while open, the lash
 // at full closure.
 float lidLine(float centre,float lash,float blink){return mix(centre,lash,blink);}
 // Where a surface point lies on the open eye. Identity when blink is zero.
 float openHeight(float y,float surface,float centre,float lash,float blink){
   return centre+(mix(y,surface,blink)-lidLine(centre,lash,blink))/lidHeight(blink);
 }
 // Preserve iris height as the two lids pass in front of it.
 float irisHeight(float blink){return 1.+.98*smoothstep(.02,.69,blink);}
 // How far the pupil has gone behind the lids. It ends as a small bean, not as
 // a slit from corner to corner.
 float irisSunk(float blink){return smoothstep(.75,.98,blink);}
 // Distance kept between the rim and the pupil, as a share of the eye. Past one
 // only white is left, while the eye is still thicker than the lash.
 float irisInset(float blink){return .121-1.2*(1.-smoothstep(0.,.35,blink))+1.12*irisSunk(blink);}
 // The eye tapers to an almond and its tips retreat to the ends of the lash.
 float tipsDrawn(float corners,float beyond,float blink){
   return .16*smoothstep(.70,.96,blink)*corners*corners+smoothstep(.86,.95,blink)*min(1.5,190.*beyond*beyond);
 }
 // Share of the lash width. It grows behind the white, never across it.
 float lashDrawn(float blink){return smoothstep(.80,.94,blink);}
 // The narrow white takes on the colour of the lash before it is as thin.
 float whiteTurned(float blink){return smoothstep(.86,.96,blink);}
 // The last trace of it is thinner than the lash in its place.
 float lensOpen(float blink){return 1.-smoothstep(.95,1.,blink);}
 float smoothUnion(float a,float b,float k){
   float h=max(k-abs(a-b),0.)/k;
   return min(a,b)-h*h*k*.25;
 }
 // A rounded intersection in signed space. A hard max creates a crease
 // *inside* the white, visible again where the pupil meets its inset.
 float lidCut(float a,float b,float width){
   return -smoothUnion(-a,-b,max(width,.0001));
 }
 // Signed distance to a drop with a narrow neck and a round foot. The neck
 // starts inside an open eye, or right below a closed one. Little water is a
 // round bead on the rim, and only a full one stretches and hangs.
 float tearDrop(vec2 p,float rim,float height,float wet){
   vec2 a=vec2(.058,rim+mix(-.032,.034,height)),v=vec2(-.004,-.03-.10*wet*wet);
   float t=clamp(dot(p-a,v)/dot(v,v),0.,1.);
   float foot=.080*sqrt(wet);
   return length(p-a-v*t)-mix(foot,mix(.034,foot,t*t),smoothstep(.15,.7,wet));
 }
 vec3 tearColor(vec3 white,float below,float wet){
   return mix(white,vec3(.795,.915,.955),.62*(1.-smoothstep(-.11,.02,below))*smoothstep(.2,.7,wet));
 }
`
