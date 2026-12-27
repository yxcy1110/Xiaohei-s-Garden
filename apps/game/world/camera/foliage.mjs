import { Vector3 } from '#three/three.module.js'
import { K } from '#game/world/terrain/units.mjs'

// All layers share one angular test. While the cat is below ground the
// two visible rings are still subjects. Project each at the fragment's
// depth. Keep leaves behind it and never alter the caster or physics.
export const gateSight = `
 uniform vec4 gateAt[2];
 float aperture(vec3 a,vec4 g){
  if(g.w<.007)return 0.;
  vec3 b=(viewMatrix*vec4(g.xyz,1.)).xyz;
  if(b.z>=0.)return 0.;
  float t=a.z/b.z;
  float r=length(a.xy-t*b.xy)/max(.05,t);
  float span=g.w*${(K * 2.04).toFixed(3)};
  return smoothstep(-.64,.65,a.z-b.z)*(1.-smoothstep(span,span+${(K * 0.86).toFixed(3)},r))*smoothstep(0.,.45,g.w);
 }
 float ringSight(vec3 a){
  if(gateAt[0].w+gateAt[1].w<.007)return 0.;
  return max(aperture(a,gateAt[0]),aperture(a,gateAt[1]));
 }
 // A leaf in the way draws back towards its stalk, each in its own time. It
 // keeps a clean outline, where a screen door left a ring of dots around the
 // kitten. The leaf runs across from -1 to 1 and along from stalk to tip.
 bool drawnBack(float cut,vec2 leaf,float seed){
  float own=cut*1.35-.35*fract(seed*7.31);
  return own>.002&&(1.-clamp(leaf.y,0.,1.))*(1.-min(1.,abs(leaf.x)))<=own;
 }
`

// Keep the paws visible through nearby ground cover. Work in eye space
// so tilting, zooming and a panel's view offset use the same line of sight.
// Depth testing still hides flowers behind the cat, terrain and bridge.
export function sightLine(low, { weatherPass, sightAt, gateAt }) {
  const aim = new Vector3(),
    focus = { value: aim }
  for (const mesh of low) {
    const mat = mesh.material
    mat.transparent = true
    mat.forceSinglePass = true
    mat.onBeforeCompile = s => {
      s.uniforms.kittenFocus = focus
      s.uniforms.seasons = weatherPass
      s.uniforms.gateAt = gateAt
      s.vertexShader =
        'varying vec3 shrubView;\n' +
        s.vertexShader.replace(
          '#include <project_vertex>',
          `
    #include <project_vertex>
    shrubView=mvPosition.xyz;
   `
        )
      s.fragmentShader =
        gateSight +
        'uniform vec4 seasons; uniform vec3 kittenFocus; varying vec3 shrubView;\n' +
        s.fragmentShader.replace(
          '#include <alphatest_fragment>',
          `
    float depth=-shrubView.z;
    if(depth<1.32)discard;
    float along=shrubView.z/min(-.01,kittenFocus.z);
    vec2 offset=shrubView.xy-along*kittenFocus.xy;
    offset.y*=.81;
    float radius=clamp(along,.01,1.);
    float cover=(1.-smoothstep(.91,1.08,along))*(1.-smoothstep(1.27,2.31,length(offset)/radius));
    float brush=(1.-max(cover,ringSight(shrubView)))*smoothstep(1.32,3.21,depth);
    float m=dot(diffuseColor.rgb,vec3(.15,.78,.07));
    vec3 fall=mix(vec3(.094,.027,.004),vec3(.993,.537,.089),min(1.,m*1.58));
    diffuseColor.rgb=mix(diffuseColor.rgb,fall,seasons.w*.81);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.68,.798,.944)*(.44+.916*m),seasons.z*smoothstep(.008,.158,m));
    diffuseColor.rgb*=1.-.23*seasons.y;
    if(brush<.01)discard;
    // A stable screen door prevents dozens of overlapping leaves
    // turning a fractional fade into an opaque wall.
    if(brush<.999){
     float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
     if(brush<dither)discard;
    }
    #include <alphatest_fragment>
   `
        )
    }
  }
  return (camera, cat) => {
    const inverse = camera.matrixWorldInverse
    sightAt.value.copy(cat.geometry.boundingSphere.center).applyMatrix4(cat.matrixWorld)
    aim.copy(sightAt.value).applyMatrix4(inverse)
  }
}
