// Night and lamplight for everything in the scene, whatever shader it has.
// The paint of the day stays as it is. At the very end of each fragment the
// darkness of the hour is taken off, evenly for grass, plaster and fur, and
// the light of the lamps is added on the pigment. So an object that knows
// nothing of the hour still turns dark with its neighbours.
//
//  const night=nightfall(params.u)
//  night.dress(scene)                    before each grade.enqueue(scene)
//  night.dress(mesh,{at,normal,fur})     a shader with its own coordinates
//  night.update(air,camera,cat,wide)     once per drawn frame
//  night.mirror(true) … night.mirror(false)   around the pond reflection
import { K } from '#game/world/terrain/units.mjs'
import { smooth, water } from '#game/world/terrain/land.mjs'
import { flicker, lampFieldGLSL, lampLevels, lampParts, lampShineGLSL, lamps, lanternSeat } from './lamps.mjs'
import { clearShade } from './lamp-shade.mjs'
import { relayGLSL } from './relay.mjs'
import { mobile } from '#game/mobile.mjs'
import { handGloss, handLampGLSL, handTrailGLSL, handTraits } from './lamps-hand.mjs'

const veilGLSL = `
 uniform vec4 nightVeil;
 // Colours sink a little, bright and dark move apart: moonlight has edges.
 // What the moon reaches turns silver, what it misses goes to indigo. Only
 // factors here, so a shader that asks for less than black still gets it.
 vec3 nightTone(vec3 c){
  float l=dot(c,vec3(.2126,.7152,.0722)),k=min(1.,nightVeil.w*4.);
  c=mix(c,vec3(l),nightVeil.w)*(1.+.68*k*(clamp(l,0.,.85)-.27));
  c*=mix(vec3(1.),mix(vec3(.82,.92,1.20),vec3(1.16,1.09,.97),smoothstep(.03,.42,l)),k);
  return c*(1.-nightVeil.rgb);
 }
`
// What the last step does once a shader has written its colour.
const last = `
 void nightAfter(){
  vec3 day=gl_FragColor.rgb,c=nightTone(day);
  #ifdef LAMP_WATER
  // The jade and gold of the day belong to the sun.
  c=mix(c,dot(c,vec3(.3,.5,.2))*vec3(.36,.86,1.86),.55*min(1.,nightVeil.w*4.));
  #endif
  #ifdef LAMP_FUR
  // A black kitten needs an outline by moonlight, not a brighter coat.
  float edge=pow(1.-clamp(abs(lampEye.z),0.,1.),2.6);
  c+=nightVeil.w*vec3(.20,.29,.46)*edge*(.35+.65*smoothstep(-.35,.75,lampEye.y-.4*lampEye.x));
  // Its eyes keep a little more of the moon than plaster does.
  c+=nightVeil.w*vec3(.17,.20,.25)*smoothstep(.35,.85,dot(day,vec3(.3,.6,.1)));
  #endif
  if(lampOn>0.){
   vec3 own=lampOwn;
   #ifdef LAMP_WATER
   if(lampRow[5].r>.002)own+=lampTrail(lampSpot,day);
   #else
   if(lampKnown>.5){
    // Without a normal of its own the slope is read from the surface, softly.
    vec3 N=lampFace;float round_=.12;
    if(lampKnown<1.5){vec3 g=cross(dFdx(lampSpot),dFdy(lampSpot));N=normalize(vec3(0.,.62,0.)+g/max(length(g),1e-9));round_=.55;}
    vec3 dye=dot(lampDye,vec3(1.))>.0003?lampDye:day,E=lampLight(lampSpot,N,round_);
    // A bulb is wider than a point, yet it hardly looks into a joint.
    E*=.55+.45*smoothstep(.02,.5,lampNook);
    // No pigment is pure: red paper by a red flame must not turn to neon.
    own+=min(mix(dye,vec3(dot(dye,vec3(.3,.6,.1))),.16),vec3(1.1))*E;
    #ifndef LAMP_FUR
    // Wet stone is darker but shines: a little of it scatters, and where the
    // shader knows its gloss the lamps themselves are drawn out in it.
    own+=E*lampWet*.05*smoothstep(.55,.95,N.y);
    if(lampFine>.5&&lampGloss>.01){
     vec3 V=isOrthographic?vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]):normalize(cameraPosition-lampSpot);
     own+=lampShine(lampSpot,N,V,lampRough)*lampGloss;
    }
    #else
    own+=E/(1.+.5*E.r)*(.005+.21*edge);
    #endif
   }
   #endif
   c+=own*(1.-lampFog)*lampGain;
  }
  #ifdef LAMP_WATER
  if(nightVeil.w>.02)c+=moonTrail(lampSpot)*min(1.,nightVeil.w*4.);
  #endif
  gl_FragColor.rgb=c;
 }
`
const cut = (text, from, to) => {
  if (text.split(from).length !== 2) throw Error('夜色最后一步已变，请核对 nightfall.mjs')
  return text.replace(from, to)
}
const handLast = [
  // The house stands in the pond as soft shapes; its panes are lit here.
  ['own+=lampTrail(lampSpot,day);', 'own+=lampTrail(lampSpot,day);\n   own+=lampPanes(lampSpot);'],
  ['   #else\n   if(lampKnown>.5){', '   #elif !defined(LAMP_NONE)\n   if(lampKnown>.5){'],
  ['    if(lampFine>.5&&lampGloss>.01){', '    #ifndef LAMP_MATT\n    if(lampFine>.5&&lampGloss>.01){'],
  ['*lampGloss;\n    }', '*lampGloss;\n    }\n    #endif']
].reduce((text, [from, to]) => cut(text, from, to), last)
// The lantern on the pond: a broken streak below it, drawn from the same
// ripples as the rest of the water, and the glow its light leaves in the murky
// water close by. The house needs none: its lit door and windows are in the
// mirror of the pond already, and there the bank hides what it has to.
const trail = `
 vec3 lampTrail(vec3 P,vec3 day){
  vec3 L=lampSeat[5]-P,way=L;float d2=dot(L,L);
  if(d2>3600.)return vec3(0.);
  L/=sqrt(d2);
  vec3 view=normalize(mix(cameraPosition-P,300.*vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]),smoothstep(40.,210.,overlook)));
  float t=airDrift.z;
  vec2 s=swell(turnB,P.xz-airDrift.xy*.34-vec2(.5,.1)*t,11.3).xy*.062+swell(turnA,P.xz-airDrift.xy*1.7+vec2(-.3,.36)*t,4.3).xy*.034;
  vec3 H=normalize(view+L);vec2 g=-H.xz/max(H.y,.05)-s;float g2=dot(g,g);
  // The flame itself, and the wide weak sheen of all the small ripples.
  float part=(5.2*exp(-g2/.0055)+.35*exp(-g2/.030))*(.06+.94*pow(1.-clamp(dot(view,H),0.,1.),4.))*(1.-smoothstep(300.,3600.,d2));
  float deep=lampCage(L)*L.y*16./(d2+9.)*(1.-smoothstep(120.,420.,d2));
  // The punt lies between the lantern and a strip of the pond behind it.
  if(part+deep>.004){float clear=lampHull(P,vec3(0.,1.,0.),way);part*=clear*lampCage(L);deep*=clear;}
  part/=1.+.3*part;
  return lampRow[5].rgb*(part+day*deep);
 }
 // The moon on the pond, broken by the same ripples that carry the sunlight.
 vec3 moonTrail(vec3 P){
  float t=airDrift.z,gust=windStrength(P.xz),px=max(length(dFdx(P.xz)),length(dFdy(P.xz)));
  // The slope it takes is drawn in by half. Strictly mirrored, the moon
  // would leave the pond at most bearings of the lens.
  vec3 lens=glintEye(P);vec2 wind=airDrift.xy,axis=.5*facetFor(lens,sunVector),eye=lens.xz/max(.05,length(lens.xz));
  vec3 fine=swell(turnA,P.xz-wind*1.7+vec2(-.3,.36)*t,4.3);
  float rough=mix(.075,.20,smoothstep(.05,1.8,gust)),spread=rough*rough;
  vec2 tilt=(swell(turnA,P.xz-wind*.22,27.).xy*.42+swell(turnC,P.xz-wind*.35+vec2(.85,-.40)*t,17.).xy*.62+swell(turnB,P.xz-wind*.34,11.3).xy*.66+.22*fine.xy*smoothstep(.16,.05,px))*rough*3.05;
  float lost=spread*(.18*slopeLoss(27.,px)+.39*slopeLoss(17.,px)+.43*slopeLoss(11.3,px));
  vec3 m=glint(axis-tilt,axis,eye,fine.z*smoothstep(.22,.07,px),spread,lost,.088);
  return vec3(.60,.76,1.)*(.075*m.z+.24*m.x+.40*m.y)*lightLevel*(1.-.62*cloudField(P.xz))*(1.-weatherPass.y)*(.12+.88*getShadowMask())*(1.-.7*weatherPass.z);
 }
`
const entry = /void main\(\)\s*\{/
const uniformNames = [
  'nightVeil',
  'lampRow',
  'flyAt',
  'lampCat',
  'lampOn',
  'lampWet',
  'lampGain',
  'lampSeat',
  'lampVeil',
  'lampFine'
]
export function nightUniforms(T) {
  return {
    // One minus the light that is left, and the loss of colour in the dark.
    nightVeil: { value: new T.Vector4() },
    lampRow: { value: lamps.map(() => new T.Vector4()) },
    lampSeat: { value: lamps.map(l => new T.Vector3(...l.at)) },
    flyAt: { value: Array.from({ length: 4 }, () => new T.Vector4()) },
    lampCat: { value: new T.Vector3(0, -99, 0) },
    lampOn: { value: 0 },
    lampWet: { value: 0 },
    lampGain: { value: new T.Vector3(1, 1, 1) },
    // What hides the lamps of the yard; courtyard.mjs brings the real table.
    lampVeil: { value: clearShade() },
    // One while there is time for reflections and light at second hand.
    lampFine: { value: 1 }
  }
}
// The colour of the light at an hour, as a factor on the finished day colour.
export function nightTint(air, out = [1, 1, 1]) {
  const { night = 0, dawn = 0, rain = 0 } = air,
    deep = 1 - 0.13 * rain,
    early = 0.42 * dawn * (1 - night)
  const dark = [0.13, 0.205, 0.385],
    pale = [0.8, 0.86, 0.96]
  for (let i = 0; i < 3; i++)
    out[i] = (1 + (dark[i] * deep - 1) * night) * (1 + (pale[i] - 1) * (early / 0.42))
  return out
}
// On a phone each material carries the lamps it can show and nothing else. The
// steps of `last` it has no use for are cut out of the text.
function lampsFor(source, { fur, sea, at }) {
  if (sea) return { define: '', code: lampParts.base + lampParts.cage + handTrailGLSL }
  const { lit, gloss } = handTraits(source)
  return {
    define: (lit || at ? '' : '#define LAMP_NONE\n') + (gloss && !fur ? '' : '#define LAMP_MATT\n'),
    code: (lit || at ? handLampGLSL : '') + (gloss && !fur ? handGloss : '')
  }
}
// Wraps a finished fragment shader. `lit` holds what the surface is made of.
function wrap(source, options) {
  const { fur, sea, at, normal, eye } = options,
    hand = mobile && lampsFor(source, options),
    define =
      (hand ? hand.define : '') + (fur ? '#define LAMP_FUR\n' : '') + (sea ? '#define LAMP_WATER\n' : '')
  const note = at
    ? ` lampSpot=${at};lampKnown=${normal ? '2.' : '1.'};${normal ? `lampFace=${normal};` : ''}`
    : ''
  return (
    define +
    relayGLSL +
    source.replace(entry, 'void nightScene(){') +
    veilGLSL +
    'uniform float lampOn,lampWet;uniform vec3 lampGain;' +
    (fur ? 'vec3 lampEye=vec3(0.,0.,1.);' : '') +
    (hand ? hand.code : lampFieldGLSL + (sea ? trail : fur ? '' : lampShineGLSL)) +
    (hand ? handLast : last) +
    `\n void main(){\n nightScene();\n${note}${fur ? ` lampEye=${eye};` : ''}\n nightAfter();\n }`
  )
}
const builtin = `
 lampDye=diffuseColor.rgb;lampSpot=(-vViewPosition)*mat3(viewMatrix)+cameraPosition;lampFace=normalize(normal)*mat3(viewMatrix);lampKnown=2.;
 #include <opaque_fragment>`

export function nightfall(u) {
  const values = Object.fromEntries(uniformNames.map(k => [k, u[k]]))
  // Idempotent. The glaze of camera/foreground.mjs clones finished materials;
  // a copy that already carries the last step is recognised by its source.
  function paint(mat, options = {}) {
    if (!mat || mat.colorWrite === false || mat.userData.nightfall) return
    mat.userData.nightfall = true
    if (mat.isShaderMaterial) {
      Object.assign(mat.uniforms, values)
      if (!mat.fragmentShader.includes('nightAfter')) mat.fragmentShader = wrap(mat.fragmentShader, options)
      return
    }
    const compile = mat.onBeforeCompile,
      key = mat.customProgramCacheKey()
    mat.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer)
      if (shader.fragmentShader.includes('nightAfter')) return
      Object.assign(shader.uniforms, values)
      const solid = shader.fragmentShader.includes('#include <normal_fragment_begin>')
      shader.fragmentShader = wrap(
        solid ? shader.fragmentShader.replace('#include <opaque_fragment>', builtin) : shader.fragmentShader,
        {}
      )
    }
    mat.customProgramCacheKey = () => key + ' night'
  }
  // Options describe the root alone, not what it carries.
  function dress(root, options) {
    root.traverse(mesh => {
      if (!(mesh.isMesh || mesh.isLine || mesh.isPoints)) return
      for (const mat of [mesh.material].flat()) paint(mat, mesh === root ? options : undefined)
    })
  }
  const tint = [1, 1, 1],
    levels = lamps.map(() => 0),
    a = { x: 0, y: 0, z: 0 }
  let on = 0
  // Share of a lamp the lens may see. A wall between the lens and the kitten
  // gives way, and the halo of its lamp goes with it. The light on the ground
  // stays, as the shadow of the house does.
  function seen(camera, cat, wide, at, host) {
    const e = camera.matrixWorldInverse.elements,
      m = camera.projectionMatrix.elements,
      c = cat.mesh.geometry.boundingSphere.center,
      M = cat.mesh.matrixWorld.elements
    const view = (x, y, z) => {
      a.x = e[0] * x + e[4] * y + e[8] * z + e[12]
      a.y = e[1] * x + e[5] * y + e[9] * z + e[13]
      a.z = e[2] * x + e[6] * y + e[10] * z + e[14]
      return a
    }
    const w = host ? (host.visible ? Math.min(1, host.material.opacity) : 0) : 1
    const p = { ...view(...at) }
    const q = view(
      M[0] * c.x + M[4] * c.y + M[8] * c.z + M[12],
      M[1] * c.x + M[5] * c.y + M[9] * c.z + M[13],
      M[2] * c.x + M[6] * c.y + M[10] * c.z + M[14]
    )
    const t = Math.max(0.001, (p.z * m[11] + m[15]) / Math.max(0.001, q.z * m[11] + m[15])),
      d = Math.hypot(p.x / t - q.x, p.y / t - q.y) / (1.5 * K),
      ahead = smooth(0.3, 2.2, p.z - q.z) * smooth(0.36, 0.06, wide)
    return w * (1 - ahead * smooth(2.7, 1.1, d))
  }
  // `hosts` are the meshes the first five lamps belong to.
  function update(air, camera, cat, wide, hosts = []) {
    nightTint(air, tint)
    u.nightVeil.value.set(1 - tint[0], 1 - tint[1], 1 - tint[2], 0.25 * air.night + 0.03 * air.dawn)
    u.lampGain.value.set(1, 1, 1)
    const all = lampLevels(air.glow)
    on = 0
    lamps.forEach(({ tint: c, at }, i) => {
      levels[i] = all[i] * flicker(i, air.elapsed)
      on = Math.max(on, all[i])
      u.lampRow.value[i].set(
        c[0] * levels[i],
        c[1] * levels[i],
        c[2] * levels[i],
        all[i] > 0 ? seen(camera, cat, wide, at, hosts[i]) : 0
      )
    })
    for (const f of u.flyAt.value) if (f.w > 0) on = Math.max(on, 0.01)
    u.lampOn.value = on
    // The pool of light below the lantern swings with it.
    if (u.airDrift) u.lampSeat.value[5].fromArray(lanternSeat(u.airDrift.value.z, u.groundWind.value))
    u.lampFine.value = (u.renderBudget?.value.y ?? 1) > 0.6 ? 1 : 0
    u.lampWet.value = Math.min(1, air.wetness * (1 - air.snowPack))
    u.lampCat.value.copy(u.focusAt.value)
    if (u.lampCat.value.y < water) u.lampCat.value.y -= 1
  }
  // The pond draws the garden once more and its own surface turns dark later.
  // Its picture is therefore taken by day, with the lamps raised to match.
  const kept = { veil: null }
  function mirror(start) {
    const v = u.nightVeil.value
    if (start) {
      kept.veil = v.clone()
      u.lampGain.value.set(1 / (1 - v.x), 1 / (1 - v.y), 1 / (1 - v.z))
      v.set(0, 0, 0, 0)
    } else if (kept.veil) {
      v.copy(kept.veil)
      kept.veil = null
      u.lampGain.value.set(1, 1, 1)
    }
  }
  return { dress, update, mirror, tint, levels }
}
