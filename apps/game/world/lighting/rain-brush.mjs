// Shared tools of the precipitation layers: seeded instances, a one minute
// clock without precision loss, and strokes measured in screen pixels.
import * as T from '#three/three.module.js'
import { fieldGLSL } from './landscape-shader.mjs'
import { shelterGLSL } from './rain-shelter.mjs'
import { random } from '#game/world/terrain/land.mjs'
export const minute = 60
// Every cycle fits the minute a whole number of times. The phase stays exact
// after hours of play and a seek lands on the same frame.
export const strokeGLSL =
  fieldGLSL +
  shelterGLSL +
  `
 uniform vec2 screen;
 uniform float beat,share;
 varying vec2 local;
 varying vec4 pigment;
 const vec4 nowhere=vec4(2.,2.,2.,1.);
 float cycle(float phase,float turns){return phase+turns*beat/${minute}.;}
 float lottery(float a,float b){return fract(sin(a*91.17+b*47.31)*4375.85);}
 // Pixels per drawing unit. The clip w also holds on the way to the
 // parallel exhibition lens.
 float scaleAt(vec3 p){return projectionMatrix[1][1]*.5*screen.y/max(.001,(projectionMatrix*viewMatrix*vec4(p,1.)).w);}
 float ink(){return clamp(screen.y/860.,.8,2.2);}
 // A stroke between two world points, never thinner than its own pixels.
 // Seen end on it shrinks to a short dab instead of vanishing.
 vec4 ribbon(vec3 head,vec3 tail,float halfWidth,float least){
  vec4 a=projectionMatrix*viewMatrix*vec4(head,1.),b=projectionMatrix*viewMatrix*vec4(tail,1.);
  if(min(a.w,b.w)<.05)return nowhere;
  vec2 half_=screen*.5,d=(b.xy/b.w-a.xy/a.w)*half_;
  float l=length(d);
  d=l>.01?d/l:vec2(0.,1.);
  vec4 c=position.y<0.?a:b;
  c.xy+=(vec2(-d.y,d.x)*position.x*halfWidth+d*position.y*max(0.,least-l)*.5)/half_*c.w;
  return c;
 }
`
export function strokes(parent, { uniforms, count, vertex, fragment, order, attributes, name }) {
  const g = new T.InstancedBufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  for (const [key, data] of Object.entries(attributes))
    g.setAttribute(key, new T.InstancedBufferAttribute(data, 4))
  g.instanceCount = count
  const material = new T.ShaderMaterial({
    uniforms: { ...uniforms, screen: { value: new T.Vector2(1280, 800) } },
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide
  })
  material.forceSinglePass = true
  const mesh = new T.Mesh(g, material)
  mesh.name = name
  mesh.frustumCulled = false
  mesh.renderOrder = order
  mesh.onBeforeRender = renderer => {
    const target = renderer.getRenderTarget(),
      size = material.uniforms.screen.value
    if (target) size.set(target.width, target.height)
    else renderer.getDrawingBufferSize(size)
  }
  parent.add(mesh)
  return mesh
}
export function seeds(count, seed) {
  const r = random(seed),
    data = new Float32Array(count * 4)
  for (let i = 0; i < data.length; i++) data[i] = r()
  return data
}
