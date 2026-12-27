// One wind front across geometric strips and the undergrowth. Both the
// speed and the heading come from windStrength, which bends every plant of
// the garden, so the light can never outrun the leaves. Do not turn world
// coordinates by the wind direction here: airDrift grows all day, and a
// slight change of heading would swing that long arm across the lawn.
export const meadowLight = `
 vec3 rush(vec2 x){
  float gust=groundWind.z;
  float front=clamp((windStrength(x)/max(.001,gust)-.57)/.79,0.,1.);
  // Tufts rooted in the soil answer the passing front sooner or later.
  float tuft=noise2d(x*vec2(.071,.094)+vec2(.41,-.27)*front+8.83);
  float body=front*.57+tuft*.43;
  float lift=smoothstep(.37,.80,body);
  float beam=lift*(1.-smoothstep(.55,.93,front))*1.3;
  return vec3(lift,beam,body-.5)*gust;
 }
 // Long clumps of light and shade, then one more band of smaller
 // strokes. The same patch of grass keeps its colour across transitions.
 vec3 heath(vec2 x){
  vec2 uv=vec2(dot(x,vec2(.921,.39)),dot(x,vec2(-.39,.921)));
  float tall=noise2d(uv*.062+12.416);
  uv+=vec2(1.1,.63)*sin(uv.y*.44+uv.x*.26)+tall*2.41;
  float row=noise2d(uv*vec2(.103,.209)+7.94);
  float fleck=noise2d(uv*vec2(.306,1.04)+64.83);
  return vec3(tall,row,fleck);
 }
`
