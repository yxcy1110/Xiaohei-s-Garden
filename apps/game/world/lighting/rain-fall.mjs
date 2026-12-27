// Falling rain and snow in three nested blocks of air. Each block repeats in
// world space and hands over to the next by distance from the lens, so the
// weather keeps its density from a whisker close-up to the whole tray.
import * as T from '#three/three.module.js'
import { strokeGLSL, strokes, seeds, minute } from './rain-brush.mjs'
const vertex =
  strokeGLSL +
  `
 attribute vec4 seed;
 uniform float snow;
 uniform vec3 centre;
 uniform vec2 block;
 uniform vec4 reach;
 void main(){
  local=position.xy;pigment=vec4(0.);gl_Position=nowhere;
  float amount=mix(weatherPass.y,weatherPass.z,snow);
  float pick=fract(seed.w*7.13),odd=fract(seed.w*31.7);
  // Light rain has fewer drops, not fainter ones.
  float some=smoothstep(seed.w-.1,seed.w+.03,amount*1.16);
  if(some<=0.)return;
  float turns=floor(${minute}.*mix(41.7*(.8+.4*pick),4.3*(.75+.55*pick),snow)/block.y+.5);
  float fall=turns*block.y/${minute}.;
  vec2 drift=vec2(mix(14.,5.6,snow)*(.88+.24*odd));
  vec3 p=seed.xyz*vec3(block.x,0.,block.x);
  p.xz+=airDrift.xy*drift;
  p.y=-fract(cycle(seed.y,turns))*block.y;
  if(snow>.5){
   float a=6.28319*cycle(seed.x*3.,9.+floor(11.*odd)),b=6.28319*cycle(seed.z*5.,7.+floor(9.*pick));
   p+=vec3(sin(a)+.4*sin(b),.18*sin(b),cos(b)-.4*cos(a))*(.35+.45*pick);
  }
  vec3 size=block.xyx;
  p=centre+(fract((p-centre)/size+.5)-.5)*size;
  vec3 q=abs(p-centre)/(.5*size);
  float d=length(p-cameraPosition);
  float fade=smoothstep(reach.x,reach.y,d)*(1.-smoothstep(reach.z,reach.w,d));
  fade*=1.-smoothstep(.86,1.,max(q.x,max(q.y,q.z)));
  // The cloud base is ragged; no lid shows against the paper.
  fade*=1.-smoothstep(27.,58.,p.y+13.*(odd-.5));
  if(fade<=.002)return;
  vec2 across=airPace()*drift;
  vec3 speed=vec3(across.x,-fall,across.y);
  fade*=openSky(p,across/fall);
  if(fade<=.002)return;
  float px=scaleAt(p),pen=ink();
  // On a small picture the pen stays as wide while the garden shrinks. Draw
  // fewer and shorter strokes there, or they close up into a grey veil.
  float room=pow(clamp(px/(3.6*pen),0.,1.),1.6);
  // The parallel view projects the whole depth of the shower into a
  // shallow footprint. Retire a stable subset instead of dimming or
  // respawning the field. Very small buffers already reduce it above.
  float wide=smoothstep(.0,42.,overlook);
  float density=min(room,1.-wide*mix(.285,.475,snow));
  fade*=smoothstep(-.08,.02,1.02*density-fract(seed.w*113.7));
  if(fade<=.002)return;
  // Fewer particles on a small budget are drawn a little firmer.
  float firm=mix(1.32,1.,share);
  if(snow>.5){
   float body=(.05+.085*pick*pick)*px,r=clamp(body,(mix(.75,1.15,room)+.75*pick)*pen,6.2*pen);
   vec4 c=projectionMatrix*viewMatrix*vec4(p,1.);
   c.xy+=position.xy*(r+.8)/(screen*.5)*c.w;
   gl_Position=c;
   pigment=vec4(odd,pick,r,min(1.,fade*some*firm*(.62+.34*odd)*mix(1.,.72,smoothstep(3.,6.,r/pen))));
   return;
  }
  float body=(.010+.011*pick)*px,w=clamp(body,.6*pen,1.3*pen);
  float len=clamp(.034*fall*px,(11.+8.*odd)*mix(.5,1.,room)*pen,(50.+44.*odd)*pen)/px;
  gl_Position=ribbon(p,p-speed/fall*len,w+.7,3.4*pen);
  // A drop thinner than the pen loses pigment instead of flickering, one
  // close to the lens spreads out and turns pale.
  float thin=mix(.72,1.,smoothstep(.15,1.,body/(.6*pen)))*mix(.62,1.,smoothstep(5.,17.,d));
  pigment=vec4(odd,pick,w,fade*some*firm*thin*(.25+.2*odd*odd));
 }
`
const fragment = `
 uniform float snow;
 varying vec2 local;
 varying vec4 pigment;
 void main(){
  if(snow>.5){
   // A dab of white with a cool rim, legible on paper and on dark roofs.
   // Lopsided, never notched: a notch reads as a little heart up close.
   float turn=pigment.x*40.+pigment.y*31.,s=sin(turn),k=cos(turn);
   vec2 q=mat2(k,s,-s,k)*local*vec2(1.,1.+.3*pigment.y);
   float r=length(q)*(1.+.07*q.x);
   float soft=max(.38,1.6/(pigment.z+.8)),cover=1.-smoothstep(1.-soft,1.,r);
   vec3 c=mix(vec3(.97,.985,1.),vec3(.66,.765,.88),smoothstep(.35,.95,r)*.8);
   gl_FragColor=vec4(c,pigment.a*cover);
  }else{
   // The brush lands softly, then the stroke runs dry.
   // Multisampling may evaluate just outside the quad: keep pow() legal.
   float v=clamp(local.y*.5+.5,0.,1.),side=abs(local.x)*(1.+.9*v);
   float a=(1.-smoothstep(.16,1.,side))*smoothstep(0.,.3,v)*pow(1.0001-v,.85)*2.05;
   vec3 c=mix(vec3(.45,.60,.66),vec3(.70,.815,.84),pigment.x*pigment.x);
   gl_FragColor=vec4(c,min(.86,pigment.a*a));
  }
  if(gl_FragColor.a<.004)discard;
 }
`
// Name, block edge and height, distance window, drops, flakes, seed.
const layers = [
  ['近', [46, 40], [2.3, 6.4, 16, 22.5], 4600, 2500, 123],
  ['中', [164, 66], [16, 22.5, 78, 108], 11500, 6200, 293],
  ['远', [272, 66], [78, 108, 1e6, 2e6], 9200, 5000, 739]
]
export function fallingLayers(scene, shared) {
  const ahead = new T.Vector3()
  const rows = layers.map(([name, block, reach, drops, flakes, seed], i) => {
    const own = {
      centre: { value: new T.Vector3() },
      block: { value: new T.Vector2(...block) },
      reach: { value: new T.Vector4(...reach) }
    }
    const build = (snow, count) =>
      strokes(scene, {
        uniforms: { ...shared, ...own, snow: { value: snow } },
        count,
        vertex,
        fragment,
        order: 9 + i,
        name: (snow ? '落雪 · ' : '雨丝 · ') + name,
        attributes: { seed: seeds(count, seed + snow * 874) }
      })
    return { own, block, reach, drops, flakes, rain: build(0, drops), snow: build(1, flakes) }
  })
  return {
    meshes: rows.flatMap(r => [r.rain, r.snow]),
    update(camera, air, level) {
      const c = camera.position
      camera.getWorldDirection(ahead)
      // Shortest way from the lens to the air above the tray.
      const gap = Math.hypot(Math.max(0, Math.hypot(c.x, c.z) - 145), Math.max(0, c.y - 60))
      rows.forEach((row, i) => {
        const at = row.own.centre.value
        if (i === 0) at.copy(c).addScaledVector(ahead, 14)
        else if (i === 1) at.copy(c).addScaledVector(ahead, 60).setY(27)
        else at.set(0, 27, 0)
        const near = level > 0 && gap < row.reach[3]
        row.rain.visible = near && air.rain > 0.017
        row.snow.visible = near && air.snow > 0.017
        row.rain.geometry.instanceCount = Math.round(row.drops * level)
        row.snow.geometry.instanceCount = Math.round(row.flakes * level)
      })
    }
  }
}
