import { K } from '#game/world/terrain/units.mjs'
import * as T from '#three/three.module.js'
import { gustGLSL, weatherUniforms } from '#game/world/systems/weather.mjs'
import { nightUniforms } from './nightfall.mjs'
import { relayGLSL } from './relay.mjs'
import { turfSize, turfSpan } from '#game/world/systems/turf-field.mjs'
import { waveSize, waveSpan } from '#game/world/systems/wave-field.mjs'
import { mobile } from '#game/mobile.mjs'
import { latticeShadows } from './shade-hand.mjs'
// One place for all materials, ours and those of three, before any is built.
if (mobile) T.ShaderChunk.shadowmap_pars_fragment = latticeShadows(T.ShaderChunk.shadowmap_pars_fragment)
const texture = (data, n) => {
  const t = new T.DataTexture(data, n, n)
  t.wrapT = t.wrapS = T.RepeatWrapping
  t.magFilter = t.minFilter = T.LinearFilter
  t.needsUpdate = true
  return t
}
export function landUniforms(env) {
  const weather = weatherUniforms(T)
  const footprint = texture(env.turf.data, turfSize),
    wave = texture(env.waves.tex, waveSize)
  const focus = new T.Vector3(),
    sun = new T.Vector3(-0.51, 0.79, 0.36).normalize()
  const u = {
    ...weather.a,
    ...nightUniforms(T),
    turfMap: { value: footprint },
    waveMap: { value: wave },
    focusAt: { value: focus },
    sunVector: { value: sun },
    sightAt: { value: new T.Vector3() },
    gateAt: { value: [new T.Vector4(0, 0, 0, 0), new T.Vector4(0, 0, 0, 0)] },
    friendAt: { value: new T.Vector4() },
    overlook: { value: 0 },
    valleyMist: { value: 0 },
    lightLevel: { value: 1 },
    terra: { value: null },
    styleID: { value: 0 },
    skyFog: { value: new T.Color(0xbad6e2) }
  }
  return {
    u,
    sync(k, styleID, light, sky, direct = 1) {
      weather.sync(env.air)
      u.valleyMist.value = env.air.mist
      u.styleID.value = styleID
      u.lightLevel.value = env.air.sun * direct
      focus.copy(k.g.o)
      focus.y += k.s.body.h
      focus.multiplyScalar(K)
      sun.copy(light).normalize()
      u.skyFog.value.copy(sky)
      if (env.turf.dirty) {
        footprint.needsUpdate = true
        env.turf.dirty = false
      }
      if (env.waves.dirty) {
        wave.needsUpdate = true
        env.waves.dirty = false
      }
    }
  }
}
export const soilSample = `
 uniform sampler2D terra;
 vec4 soil(vec2 x){return texture2D(terra,x/272.+.5);}
`
export const printGLSL = `
 vec4 footprint(vec2 x){
  vec4 field=texture2D(turfMap,x/${(turfSpan * K).toFixed(6)}+vec2(.5/${turfSize}.));
  field.xy=(field.xy*255.-128.)/117.;
  vec2 d=abs(x-focusAt.xz)/${K.toFixed(6)};
  return field*(1.-smoothstep(9.39,10.5,max(d.x,d.y)));
 }`
export const fieldGLSL =
  gustGLSL +
  relayGLSL +
  `
 uniform vec4 friendAt;
 uniform vec3 focusAt,sunVector,skyFog;
 uniform float overlook;
 uniform sampler2D turfMap;
 uniform float lightLevel,styleID,valleyMist;
 float hash2d(vec2 p){
  vec3 a=fract(vec3(p.xyx)*vec3(.1209,.1073,.0997));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
 }
 float noise2d(vec2 x){
  vec2 i=floor(x),u=fract(x);u=u*u*(3.-2.*u);
  return mix(mix(hash2d(i),hash2d(i+vec2(1.,0.)),u.x),mix(hash2d(i+vec2(0.,1.)),hash2d(i+1.),u.x),u.y);
 }
 ${printGLSL}
 // Aerial perspective is tied to depth behind the subject. A dolly
 // never turns the foreground grey and the paper is always left dry.
 float mistAt(float d,float y){
  float rear=smoothstep(12.,141.,max(0.,d-length(cameraPosition-focusAt)));
  return rear*(.033+.05*weatherPass.y+.029*weatherPass.z+.173*valleyMist*valleyMist)
        *(1.-.49*smoothstep(24.,136.,overlook))*(1.-.46*smoothstep(3.,30.,y));
 }
 vec3 airlight(vec3 rgb,vec3 p){
  lampSpot=p;lampKnown=1.;lampFog=mistAt(length(cameraPosition-p),p.y);
  return mix(rgb,skyFog,lampFog);
 }
 vec3 turfColour(vec2 p,float variety,float light,float fall){
  float m=.52+.262*(noise2d(p*.085)-.5)+.175*(noise2d(p*.27)-.5)+.107*sin(.316*p.y+.091*p.x);
  m=clamp(m+(variety-.53)*.62,0.,1.);
  vec3 low=mix(vec3(.018,.103,.046),vec3(.148,.356,.031),m);
  vec3 high=mix(vec3(.121,.278,.037),vec3(.558,.761,.056),m);
  vec3 c=mix(low,high,light);
  vec3 brown=mix(vec3(.235,.132,.051),vec3(.865,.538,.172),m*.64+.36*light);
  return mix(c,brown,fall);
 }
 vec3 dayLight(vec3 c,vec2 x,float exposure){
  lampDye=c;
  float vis=clamp(exposure*lightLevel,0.,1.);
  vec3 tint=mix(vec3(.332,.493,.781),vec3(1.18,1.089,.946),vis);
  tint=mix(tint,mix(vec3(.42,.35,.588),vec3(1.48,.78,.37),vis),airDrift.w*.88);
  return summerLight(c*tint,x);
 }
`
export const wavesGLSL = `
 uniform sampler2D waveMap;
 const float waveEdge=10.95;
 vec3 waveAt(vec2 x){
  // This field has only level zero. The water skips it outside its window.
  vec4 w=textureLod(waveMap,x/${(waveSpan * K).toFixed(5)}+.5/${waveSize}.,0.).rgba;
  w.r=((255.*w.r-128.)+(255.*w.a-128.)/248.)*${K.toFixed(6)}/715.;
  vec2 d=abs(x-focusAt.xz)/${K.toFixed(6)};
  return w.rgb*(1.-smoothstep(8.8,waveEdge,max(d.x,d.y)));
 }
`
export const shadowVert = `
 #include <common>
 #include <shadowmap_pars_vertex>
`
export const shadowFrag = `
 #include <common>
 #include <packing>
 #include <lights_pars_begin>
 #include <shadowmap_pars_fragment>
 #include <shadowmask_pars_fragment>
`
export function shaded(uniforms, vertexShader, fragmentShader, other = {}) {
  return new T.ShaderMaterial({
    uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.lights), ...uniforms },
    lights: true,
    vertexShader,
    fragmentShader,
    ...other
  })
}
