// Focus follows the interpolated head, even when the camera shortens its
// arm, pans away from the pivot or begins the move to the overhead view.
import { K } from '#game/world/terrain/units.mjs'

export function headDepth(camera, head) {
  const v = camera.matrixWorldInverse.elements
  return -(v[2] * head.x + v[6] * head.y + v[10] * head.z + v[14])
}

// In this projection clip.w = a*z + b. The relative change of w across
// the focal plane tends to zero as the lens becomes parallel. Leave room
// for the kitten's body and tail before softening anything behind them.
export const softLens = `
 uniform float focalDepth;
 float beyond(float z) {
  float behind=max(0.,z-focalDepth-${(2.3 * K).toFixed(4)});
  return clamp(-viewZ.z*behind/max(.0001,viewZ.w-z*viewZ.z),0.,1.);
 }
 // A fixed disc in screen space. Keep foreground colours out of the
 // background, including alpha edges and the marked black openings.
 vec4 tapBehind(vec2 at){
  vec4 s=textureLod(colour,at,0.);
  float w=step(.999,s.a)*smoothstep(0.,.12,beyond(zAt(at)));
  return vec4(s.rgb,1.)*w;
 }
 vec3 diffuseDisc(vec2 uv,vec3 centre,float distance_){
  vec2 r=pixel*stroke*(.42+1.22*smoothstep(0.,.74,distance_));
  vec2 a=r*vec2(.38,.18),b=r*vec2(-.18,.38);
  vec2 d=r*.65;
  vec4 sum=vec4(centre,1.);
  sum+=tapBehind(uv-a)+tapBehind(uv+a)+tapBehind(uv-b)+tapBehind(uv+b);
  sum+=tapBehind(uv-vec2(r.x,0.))+tapBehind(uv+vec2(r.x,0.));
  sum+=tapBehind(uv-vec2(0.,r.y))+tapBehind(uv+vec2(0.,r.y));
  sum+=tapBehind(uv+d)+tapBehind(uv-d)+tapBehind(uv+vec2(d.x,-d.y))+tapBehind(uv+vec2(-d.x,d.y));
  return sum.rgb/sum.a;
 }`
export const soften = `
  float away=beyond(z);
  float blur=coverage>=.999?smoothstep(.025,.24,away):0.;
  vec3 soft=c;
  if(blur>0.)soft=diffuseDisc(p,c,away);`
