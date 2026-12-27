// Sunlight on a leaf that is bent, thin and slightly waxed. Evaluated at the
// blade's vertices: a far blade is about a pixel wide, so its light is
// already averaged over the leaf before it reaches the screen.
export const sunlitGLSL = `
  vec4 meadowClimate(){return clamp(climateState,0.,1.);}
  float meadowGloss(){return smoothstep(0.,.94,renderBudget.y);}
 // Every tuft nods in its own time on the shared wind clock. The travelling
 // part of the motion belongs to windStrength alone.
 float nod(vec3 group,float r){
  return sin(2.31*groundWind.w+6.1*group.y+8.7*group.z+1.9*r);
 }
 // The overview is a parallel projection: one direction for all blades.
 vec3 sightFrom(vec3 p){
  vec3 axis=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
  return normalize(mix(cameraPosition-p,300.*axis,smoothstep(40.,210.,overlook)));
 }
 // x: light gliding along the fibres, y: light coming through the leaf.
 // stem is the direction of growth, across the width of the leaf. A leaf has
 // two equal faces, so compare the sides on which sun and eye are found
 // rather than flipping a normal, which would make the blade blink.
 vec2 leafSun(vec3 stem,vec3 across,vec3 eye,float calm,float wet){
  vec3 face=normalize(cross(stem,across)+vec3(0.,.0001,0.));
  vec3 middle=normalize(sunVector+eye);
  float same=dot(face,sunVector)*dot(face,eye);
  float front=smoothstep(-.16,.34,same);
  float along=dot(stem,middle),fibre=max(0.,1.-along*along);
  // Wet leaves have a narrower lobe. A distant tuft contains many slightly
  // different leaves, which is a wider one with the same energy.
  float power=mix(mix(5.4,9.5,wet),2.6,calm);
  float graze=1.-clamp(dot(eye,middle),0.,1.);
  float glide=pow(fibre,power)*mix(1.,.62,calm)*(.34+1.75*graze*sqrt(graze))*(.30+.70*front);
  float facing=.5-.5*dot(eye,sunVector);
  float through=facing*facing*(1.15-.75*front);
  return vec2(glide,through);
 }
 vec3 sunTint(){return mix(vec3(1.,.945,.70),vec3(1.12,.62,.27),airDrift.w);}
`
// Paint has a lightest value. Light fills the distance to it instead of
// being added on top. The cel look gets one soft-edged step.
export const glazeGLSL = `
 vec3 glaze(vec3 c,vec3 light){
  float cel=step(1.5,styleID)*step(styleID,2.5);
  float v=max(light.r,max(light.g,light.b));
  light*=mix(1.,smoothstep(.055,.105,v)*.105/max(.035,v),cel);
  vec3 room=clamp(1.-c*vec3(1.02,1.02,.80),0.,1.);
  return c+light*room;
 }
`
