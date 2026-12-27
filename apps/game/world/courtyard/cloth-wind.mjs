// How washing moves on its line. Everything is read from the shared weather
// uniforms: windStrength() is the gust field of the meadow (windAt in script),
// groundWind.w its unwrapped travel, so changing the wind never jumps a phase.
export const poles = [
  [-28, -76.2],
  [-17.8, -70.9]
]
const [[x0, z0], [x1, z1]] = poles
export const lineLength = Math.hypot(x1 - x0, z1 - z0)
// Horizontal normal of the line. Wind across the line swings the sheets, wind
// along it shears them and runs through them as waves.
export const lineNormal = [-(z1 - z0) / lineLength, (x1 - x0) / lineLength]
const across = `vec2(${lineNormal.map(v => v.toFixed(4)).join(',')})`

// free: 0 at the pegs, near 1 at a loose hem. s and d: along the line and down.
export const hangGLSL = `
 float hangAngle(vec2 at,float free,float d,float id){
  float g=windStrength(at),face=dot(groundWind.xy,${across});
  float a=1.05*g*face/(.95+g*abs(face));
  return (a+(.035+.075*g)*sin(2.2*groundWind.w-d*.55+id))*(.35+.65*free);
 }
 vec3 hung(vec3 p,float free,float s,float d,float id){
  vec2 across=${across},along=vec2(across.y,-across.x);
  float g=windStrength(p.xz),slip=dot(groundWind.xy,along),run=groundWind.w,a=hangAngle(p.xz,free,d,id);
  // Waves travel downwind; the turn is gradual when the wind crosses the line.
  float flow=slip*1.25/(.25+abs(slip));
  // Sheared towards the lee, but never longer than it is.
  float lean=clamp(.17*g*slip,-.5,.5)*free;
  float wave=sin(2.87*run-s*1.35*flow-d*.42+id)*(.05+.21*g*abs(slip))
   +.5*sin(4.6*run-s*2.7*flow+d*.7+id*2.)*(.02+.07*g);
  vec2 q=across*(sin(a)*d+wave*free)+along*lean*d;
  return vec3(p.x+q.x,p.y+d*(1.-cos(a)*sqrt(1.-lean*lean)),p.z+q.y);
 }
 vec3 hungNormal(vec3 n,vec2 at,float free,float d,float id){
  vec2 across=${across};
  float a=hangAngle(at,free,d,id),k=dot(n.xz,across),y=n.y;
  n.xz+=across*(k*(cos(a)-1.)-y*sin(a));n.y=y*cos(a)+k*sin(a);
  return n;
 }
`
