// The world and the kitten share one linear-light colour buffer. Keep
// the controls and text in the DOM; no palette or outlines touch the HUD.
import { headDepth, softLens, soften } from './depth-of-field.mjs'
import { brushes } from './brush.mjs'
import { gateAlpha } from '#game/life/gate.mjs'
import { warmup } from './warmup.mjs'
import { mistOverGLSL } from './valley-mist.mjs'
import * as T from '#three/three.module.js'
import { mobile } from '#game/mobile.mjs'
import { handGather, handStrokes } from './grade-hand.mjs'
const vertexShader = `
 varying vec2 tex;
 void main(){tex=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}
`
// Colour, depth and fog are pictures of the screen without smaller levels.
// Name level 0 on every read: the loops and branches below have no defined
// derivatives, and drivers warn about them or each guess in their own way.
const compose = (strokes, gather, lens = false) => `
 uniform sampler2D colour,depth;
 uniform vec2 pixel,planes;
 uniform vec4 viewZ;
 uniform float style,exposure,wet,ice,dusk,dark,cut,viewPitch,stroke;
 varying vec2 tex;
 float lum(vec3 a){return dot(a,vec3(.2126,.7152,.0722));}
 float noise(vec2 p){vec3 q=fract(p.xyx*vec3(.1331,.1372,.1169));q+=dot(q,q.yzx+19.19);return fract((q.x+q.z)*q.y);}
 float zAt(vec2 uv){
  float d=textureLod(depth,uv,0.).x;
  float t=2.*d-1.;
  return (t*viewZ.w-viewZ.y)/(t*viewZ.z-viewZ.x);
 }
 vec3 softClip(vec3 a){
  vec3 x=max(vec3(0.),a-.727);
  return min(vec3(.727),a)+.273*(1.-exp(-x*3.64));
 }
 vec3 adjust(vec3 a,float saturation){return mix(vec3(lum(a)),a,saturation);}
 float paper(vec2 p){
  vec2 i=floor(p),s=fract(p);
  s=s*s*(3.-2.*s);
  return mix(mix(noise(i),noise(i+vec2(1,0)),s.x),mix(noise(i+vec2(0,1)),noise(i+1.),s.x),s.y);
 }
 float tone(float l,float n,float feather){
  float v=l*n;
  return (floor(v)+smoothstep(.5-feather,.5+feather,fract(v)))/n;
 }
${strokes}${mistOverGLSL}
 ${lens ? softLens : ''}
 void main(){
  bool book=style>3.5,art=style>.5&&!book,ink=style>1.5&&style<2.5,wash=style>2.5&&!book;
  vec2 p=tex,canvas=gl_FragCoord.xy;
  float fibres=(noise(canvas)-.5);
  float grain=0.;
  if(art||book){
   grain=paper(canvas*vec2(.189,.293))*.512+paper(canvas*vec2(.061,.14))*.488-.5;
   if(art)p+=pixel*vec2(grain,fibres)*(.31+float(wash)*1.47);
  }
  vec4 raw=textureLod(colour,p,0.);
  float coverage=raw.a;
  // Only a marked black opening bypasses paint and mist. Other pigments
  // can also have negative components. Restore fully opaque alpha here.
  if(abs(coverage-INK_ALPHA)<.0002&&all(lessThanEqual(raw.rgb,vec3(0.)))){
   gl_FragColor=vec4(0.,0.,0.,1.);
   return;
  }
  vec3 c=raw.rgb/max(.001,coverage);
  float z=zAt(p);
  float light=lum(c),ao=0.,edge=0.,hard=0.,count=1.;
  vec3 glare=vec3(0.),avg=c;
  vec2 derivative=vec2(0.);
  float spread=0.,v=paperTone(c);
  vec4 rim=vec4(0.),cavity=vec4(0.);
  float pitch=max(.002,viewPitch*(viewZ.w-z*viewZ.z));
  float reach=clamp(1.823/pitch,3.,17.);
  float fine=clamp(.557/pitch,1.31,5.96);
  ${lens ? soften + '\n  if(blur<1.){' : ''}${gather}
  ${
    lens
      ? ` }
  if(blur>0.&&!book){
   c=mix(c,soft,blur);
   light=lum(c);avg=mix(avg,soft*count,blur);
   ao*=1.-blur;edge*=1.-blur;hard*=1.-blur;glare*=1.-blur;
  }`
      : ''
  }
  float shade=1.-smoothstep(.07,.58,light);
  if(coverage<.0001){
   c=vec3(0.);
  }else if(book){
   ${lens ? 'if(blur<1.)' : ''}c=gouache(p,c,derivative,spread,edge,ao,grain,fibres,stroke)+glare*.034;
   ${lens ? 'if(blur>0.)c=mix(c,pigmentLayer(soft,soft,paperTone(soft),0.,0.,0.,grain,fibres),blur);' : ''}
  }else if(!art){
   c*=1.-.536*ao;
   c+=glare*.029;
   c*=mix(vec3(1.085,1.042,1.022),vec3(.865,.952,1.047),shade);
   c=adjust(c,1.081);
   c=pow(max(vec3(0.),c),vec3(1.105))*1.046;
   c+=vec3(.0017,.0024,.0034)*shade;
  }else if(ink){
   float v=pow(max(.0001,lum(c)),.49);
   float level=tone(v,6.18,.12);
   c*=pow(max(.06,.04+.93*level)/max(.064,v),1.51);
   c=adjust(c,1.24);
   c*=mix(vec3(1.12,1.058,1.),vec3(.797,.846,1.16),shade);
   float line=max(.769*edge,.67*smoothstep(.153,.42,hard));
   float thin=1.-.50*smoothstep(12.,46.,z);
   c=mix(c,vec3(.009,.017,.028),line*thin);
  }else{
   c=mix(c,avg/count,wash?.92:.68);
   float v=pow(max(.0001,lum(c)),.52);
   c*=1.+(tone(v,wash?11.:9.,.27)-v)*1.19;
   c=adjust(c,wash?.975:1.18);
   c*=mix(vec3(1.176,1.046,.883),vec3(.724,.946,1.151),shade);
   c*=1.-.451*ao;
   c+=glare*(wash?.066:.114);
   c+=vec3(.002,.006,.009)*shade;
   c*=1.+grain*(wash?.155:.087)+fibres*(wash?.078:.021);
   if(wash){
    float edgeColour=mix(.079,.38,smoothstep(.11,.291,hard));
    c=mix(c,mix(vec3(.935,.906,.814),vec3(.05,.08,.17),dark),.042+.062*shade);
    c*=1.-edge*edgeColour;
    c+=.031*(1.-.7*dark)*vec3(fibres+grain);
   }
  }
  if(!wash&&!book){
   float valley=smoothstep(.039,.148,light)*(1.-smoothstep(.21,.519,light));
   c*=1.-.18*valley*(1.-.55*ice);
  }
  float r=dot(tex-.5,tex-.5);
  c*=mix(1.,book?.961:.876,smoothstep(.118,.52,r));
  c=softClip(max(c*exposure,vec3(0.)));
  if(coverage<.999&&cut<.5){
   vec3 table=mix(vec3(.985,.87,.749),vec3(1.,.918,.813),smoothstep(.1,.98,tex.y));
   table=mix(table,vec3(.982,.763,.548),dusk*.49);
   table=mix(table,vec3(.834,.865,.81),wet*.24);
   // By night the same paper lies in the dark, a wash of blue ink.
   table=mix(table,mix(vec3(.013,.022,.052),vec3(.029,.047,.104),smoothstep(0.,1.,tex.y))*(1.-.16*wet),dark);
   vec2 grainUV=canvas*vec2(.376,.592);
   vec2 warp=vec2(paper(grainUV*.44),paper(grainUV*.42+14.52))-.5;
   table+=(.003+.031*(.27-r)+.024*fibres+.057*(paper(grainUV+warp)-.5)
          +.014*(paper(canvas*.124)-.5))*(1.-.76*dark);
   c=mix(table,c,coverage);
  }
  // A colour below zero asks for pure black, which no fog may veil.
  vec4 haze=hazeOver(p,z)*smoothstep(-.12,-.01,min(raw.r,min(raw.g,raw.b)));
  if(haze.a+haze.r>0.){
   float held=cut>.5?coverage:1.,shut=1.-(1.-held)*(1.-haze.a);
   c=(c*held*(1.-haze.a)+softClip(haze.rgb*(wash?1.+.22*grain:1.)))/max(shut,.001)*step(.003,shut);
   coverage=shut;
  }
  gl_FragColor=vec4(c,cut>.5?coverage:1.);
  #include <colorspace_fragment>
 }`
// What a pixel learns from its neighbours in depth and colour.
const gather = `
  if(coverage>.0001)for(int i=0;i<8;i++){
   float a=float(i)*.7853982;
   vec2 u=vec2(cos(a),sin(a));
   float da=z-zAt(p+pixel*u*fine),db=z-zAt(p+pixel*u*reach);
   float x=depthArc(da,pitch*fine),y=depthArc(db,pitch*reach);
   // The opposite sample was four steps ago and leaves the queue first.
   if(i>3){
    float small=clamp(x+rim.x-.12,0.,1.);
    float broad=clamp(y+cavity.x-.082,0.,1.);
    ao+=(small*.46+broad*.54)*.25;
   }
   rim=vec4(rim.yzw,x);cavity=vec4(cavity.yzw,y);
   float dz=abs(da)/max(.0001,pitch*fine);
   edge=max(edge,smoothstep(1.28,5.1,dz));
   vec4 nextPixel=textureLod(colour,p+pixel*u*(1.+float(wash)*1.37),0.);
   vec3 b=mix(c,nextPixel.rgb,step(.999,nextPixel.a));
   hard=max(hard,abs(light-lum(b)));
   float halfValue=paperTone(b)-v;
   derivative+=u*halfValue;spread=max(spread,abs(halfValue));
   vec3 bloom=textureLod(colour,p+pixel*u*(5.+3.*mod(float(i),2.)),0.).rgb;
   glare+=max(vec3(0.),bloom-.715)*.125;
   if(art){
    vec4 adj=textureLod(colour,p+pixel*u*vec2(2.76,1.54)*(1.+grain),0.);
    vec3 neighbour=mix(c,adj.rgb,step(.999,adj.a));
    float w=exp(-abs(light-lum(neighbour))*(wash?5.:15.));
    avg+=w*neighbour;count+=w;
   }
  }`
export const pageShader = (hand, lens = false) =>
  hand ? compose(brushes(handStrokes), handGather) : compose(brushes(), gather, lens)
const fragmentShader = pageShader(mobile)
export function grading(renderer, camera) {
  const scene = new T.Scene(),
    ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const fp = renderer.extensions.has('EXT_color_buffer_float')
  const color = new T.WebGLRenderTarget(12, 12, {
    type: fp ? T.HalfFloatType : T.UnsignedByteType,
    depthTexture: new T.DepthTexture(12, 12, T.UnsignedIntType),
    depthBuffer: true,
    samples: mobile ? 0 : 2
  })
  const uniforms = {}
  Object.assign(uniforms, {
    viewPitch: { value: 1 },
    stroke: { value: 1 },
    viewZ: { value: new T.Vector4() },
    pixel: { value: new T.Vector2() },
    planes: { value: new T.Vector2(camera.near, camera.far) },
    colour: { value: color.texture },
    depth: { value: color.depthTexture },
    exposure: { value: 1 },
    cut: { value: 0 },
    style: { value: 0 },
    wet: { value: 0 },
    ice: { value: 0 },
    dusk: { value: 0 },
    dark: { value: 0 },
    hazeMap: { value: null },
    hazeSize: { value: new T.Vector3() },
    hazePart: { value: new T.Vector2(1, 1) }
  })
  const mat = new T.ShaderMaterial({
    defines: { INK_ALPHA: gateAlpha(fp) },
    vertexShader,
    fragmentShader,
    uniforms,
    depthWrite: false,
    depthTest: false
  })
  // Both programs share the scene targets and all grading controls. The
  // normal page has no lens branch, even in an inexpensive handset profile.
  const lens =
    !mobile &&
    new T.ShaderMaterial({
      defines: mat.defines,
      vertexShader,
      fragmentShader: pageShader(false, true),
      uniforms: { ...uniforms, focalDepth: { value: 0 } },
      depthWrite: false,
      depthTest: false
    })
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  const plane = new T.Mesh(geo, mat)
  plane.frustumCulled = false
  scene.add(plane)
  const size = new T.Vector2(),
    warm = warmup(renderer, camera)
  // Request the shader programs in batches. Preparing against the linear
  // multisample target avoids compiling a second set for the sRGB canvas.
  render.enqueue = async (source, complete = false, onProgress) => {
    renderer.setRenderTarget(color)
    try {
      // A cached link can finish in a single frame. Show the batches of
      // scene materials and their variants as they go to the driver too.
      await warm.enqueue(source, f => onProgress?.(f / 3))
      if (complete) await warm.submit(source, f => onProgress?.((1 + f) / 3))
    } finally {
      renderer.setRenderTarget(null)
    }
    renderer.getContext().flush()
  }
  // The shadows are requested once, when all meshes are in place. Asking for
  // them between the build steps did not shorten the start when measured.
  // compileAsync() only follows the current program of each material. Wait for
  // all of them, including the scenes of other modules.
  render.prepare = async (source, onProgress) => {
    await render.enqueue(source, true, onProgress)
    // The last frame before context loss may have left the lens selected.
    plane.material = mat
    renderer.compile(scene, ortho)
    if (lens) {
      plane.material = lens
      renderer.compile(scene, ortho)
      plane.material = mat
    }
    renderer.getContext().flush()
    await warm.settle(f => onProgress?.((2 + f) / 3))
  }
  return render
  function render(source, style, air, quality, transparent = false, head = null) {
    const focus = lens && head && headDepth(camera, head)
    plane.material = mat
    if (focus > camera.near && camera.projectionMatrix.elements[11] < 0) {
      lens.uniforms.focalDepth.value = focus
      plane.material = lens
    }
    const pe = camera.projectionMatrix.elements
    uniforms.viewZ.value.set(pe[10], pe[14], pe[11], pe[15])
    uniforms.planes.value.set(camera.near, camera.far)
    uniforms.cut.value = +transparent
    renderer.getDrawingBufferSize(size)
    uniforms.viewPitch.value = 2 / (pe[5] * size.y)
    uniforms.stroke.value = Math.max(1.065, Math.min(3.22, size.y / 624))
    // A phone shows its pixels smaller than they are drawn, and the copy out of
    // a multisampled picture and depth costs more there than it smooths.
    const samples = !mobile && quality >= 0.87 ? 2 : 0
    if (color.samples !== samples) {
      color.dispose()
      color.samples = samples
    }
    if (color.width !== size.x || color.height !== size.y) {
      color.setSize(size.x, size.y)
      uniforms.pixel.value.set(1 / size.x, 1 / size.y)
    }
    uniforms.style.value = style
    uniforms.exposure.value = 1.025 - 0.042 * air.snow + 0.031 * air.sunset
    uniforms.wet.value = air.rain
    uniforms.ice.value = air.snow
    uniforms.dusk.value = air.sunset
    uniforms.dark.value = air.night || 0
    renderer.setRenderTarget(color)
    renderer.render(source, camera)
    const drawn = { ...renderer.info.render }
    // Low fog and the glow of the lamps, see valley-mist.mjs. Without either
    // there is no pass and no sample.
    const haze = render.mist?.render(color)
    uniforms.hazeMap.value = haze?.texture ?? null
    uniforms.hazeSize.value.set(haze?.width ?? 1, haze?.height ?? 1, haze ? 1 : 0)
    if (haze) {
      uniforms.hazePart.value.set(size.x / haze.width, size.y / haze.height)
      drawn.calls++
    }
    renderer.setRenderTarget(null)
    renderer.render(scene, ortho)
    renderer.info.render.triangles += drawn.triangles
    renderer.info.render.calls += drawn.calls
  }
}
