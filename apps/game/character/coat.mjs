// How the kitten is coloured. Its one shader program knows every look, and a
// look is only a row of numbers below. Changing it moves uniforms: no second
// mesh, no extra pass, nothing left for the driver to compile during play.
//
// The painted looks take their light from the garden. The sun and its shadow
// decide the shapes, the sky and the grass tint the side they do not reach, a
// lamp warms the fur in front of it. Marks are laid out on the resting skin,
// so they travel with the fur and never swim when the lens turns. The face
// keeps larger, calmer shapes.
import { Color, Vector3, Vector4 } from '#three/three.module.js'
import { K } from '#game/world/terrain/units.mjs'

export const defaultCoat = '融景'
// Colours are written as sRGB. The numbers, in the order of the uniforms:
//  edge   softness of the step, where shade ends, how sharply a cast shadow
//         cuts the shape instead of dimming it, how much hollows darken
//  mark   marks per rig unit, their pull on the step, their swing between warm
//         and cool, strength of drawn lines
//  line   contour in rig units, its roughness, a wash of sun, gloss when wet
//  rim    width and softness of the lit edge, its strength, more of it by moon
//  air    tint of sun and sky, light from the ground, light from the sky, how
//         much of a lamp the fur gives back
export const coats = {
  融景: {
    note: '随天色和草色变化',
    shade: '#111319',
    flat: '#23252b',
    light: '#bdb5a6',
    trace: '#bdb5a6',
    edge: [0.2, 0.55, 1, 0.6],
    mark: [5, 0.09, 0.4, 0],
    line: [0, 0, 0.075, 0.5],
    rim: [0.2, 0.2, 0.6, 1.8],
    air: [0.8, 0.018, 0.018, 0.045]
  },
  色块: {
    note: '平涂色块加细轮廓',
    shade: '#161722',
    flat: '#2a2f43',
    light: '#8fa6d6',
    trace: '#5d6a94',
    edge: [0.006, 0.52, 0, 0],
    mark: [0, 0, 0, 0],
    line: [0.018, 0, 0, 0],
    rim: [0.36, 0.012, 0.8, 0.7],
    air: [0.5, 0, 0, 0.03]
  },
  彩铅: {
    note: '顺着毛排的铅笔线',
    shade: '#14131a',
    flat: '#2b2a32',
    light: '#8b8494',
    trace: '#8f8a99',
    edge: [0.22, 0.5, 0.8, 0.4],
    mark: [30, 0, 0.24, 0.54],
    line: [0.02, 0.6, 0, 0.2],
    rim: [0.2, 0.14, 0.3, 1.6],
    air: [0.5, 0.012, 0.01, 0.035]
  },
  // The portrait light of 0.5, kept to the last digit in avatar.mjs. The
  // colours here only serve its picture in the settings.
  柔光: {
    note: '原来的圆润光泽',
    plain: true,
    shade: '#0e0f13',
    flat: '#1c1d22',
    light: '#5a5c63',
    trace: '#5a5c63'
  }
}
export const coatNames = Object.keys(coats)
export const knownCoat = id => typeof id === 'string' && Object.hasOwn(coats, id)

const colours = { coatShade: 'shade', coatFlat: 'flat', coatLight: 'light', coatTrace: 'trace' },
  numbers = { coatEdge: 'edge', coatMark: 'mark', coatLine: 'line', coatRim: 'rim', coatAir: 'air' }

export function coatUniforms(id = defaultCoat) {
  const uniforms = { painted: { value: 0 } }
  for (const key of Object.keys(colours)) uniforms[key] = { value: new Vector3() }
  for (const key of Object.keys(numbers)) uniforms[key] = { value: new Vector4() }
  wearCoat(uniforms, id)
  return uniforms
}
// Writes into the values that are already bound. The holders stay the same.
export function wearCoat(uniforms, id) {
  const look = coats[id]
  uniforms.painted.value = +!look.plain
  if (look.plain) return
  const c = new Color()
  for (const [key, name] of Object.entries(colours)) {
    c.set(look[name])
    uniforms[key].value.set(c.r, c.g, c.b)
  }
  for (const [key, name] of Object.entries(numbers)) uniforms[key].value.fromArray(look[name])
}

// Expects the varyings and light uniforms of avatar.mjs. Everything that needs
// a derivative is measured by coatGauge() and coatPace() before the look is
// asked for, so the result does not hang on how a driver treats gradients
// inside a branch.
export const coatShader = `
 uniform int painted;
 uniform vec4 coatEdge,coatMark,coatLine,coatRim,coatAir;
 uniform vec3 coatShade,coatFlat,coatLight,coatTrace;
 // Pencil lines are level lines of two fields on the resting kitten, so each
 // of them runs round the body. The first serves the front, the back and the
 // crown, the second the flanks. Seen from any side both lean the way a right
 // hand draws, and where they meet they never close to a herringbone.
 vec3 coatLay(vec3 q){
   // The lean turns over in the middle of the trunk, or of the head above it.
   float up=smoothstep(.55,1.05,q.y),front=clamp((q.z+.55*(1.-up))/mix(.8,.45,up),-1.,1.);
   front*=1.5-.5*front*front;
   return vec3(.905*q.x-.425*front*(q.y-2.3),.907*q.z+(q.x<0.?-.42:.42)*q.y,front);
 }
 // Clear sky or cover: above this the sun draws the shapes, below it the sky.
 float coatSunny(float direct){return clamp(direct*1.25-.12,0.,1.);}
 // How much light reaches a point. A cast shadow holds the sunny side below
 // the first step, and the far side stays there without asking the shadow map.
 float coatValue(float facing,float high,float open,float seen,float sunny,float hollow){
   float turned=.5+.5*facing;
   float day=mix(min(turned,.30),turned,seen);
   return mix(.26+.60*high,day,sunny)-.5*hollow*(1.-open);
 }
 // A look whose shapes are not cut by a cast shadow is dimmed by it instead.
 float coatDim(float seen,float cut,float sunny){return mix(1.,mix(.80,1.,seen),(1.-cut)*sunny);}
 float coatStep(float edge,float soft,float value){return smoothstep(edge-soft,edge+soft,value);}
 // Width of the contour in pixels, tied to the size of the kitten on screen.
 float coatWidth(float width,float pitch){return width/max(pitch,.00001);}
 float coatContour(float away,float wide,float facing){
   float w=min(wide,3.2);
   return (1.-smoothstep(w-.6,w+.6,away))*clamp(1.6*wide,0.,1.)*(1.-smoothstep(.38,.55,facing));
 }
 // The forehead, the eyes up to their outer corners and the cheeks, in the
 // rest pose.
 float coatCalm(float y,float z){
   return smoothstep(.08,.36,z)*smoothstep(.85,1.05,y)*(1.-smoothstep(2.4,2.6,y));
 }
 // Half the width of a pencil line in its lane. Little tone leaves short
 // touches where the hand spared the paper least, much tone long lines with
 // gaps. The tooth of the paper frays them.
 float coatStroke(float tone,float press,float tooth){return .36*clamp(1.8*tone-1.6*press,0.,1.)*(.35+1.3*tooth);}
 float coatInk(float off,float wide,float blur,float force){
   return (1.-smoothstep(wide-blur,wide+blur,off))*smoothstep(0.,.07,wide)*(.45+.55*force);
 }
 // What the lines cover on average. Small and far away they melt into it.
 float coatShare(float tone){return .56*smoothstep(.13,1.38,tone);}
 float coatHash(vec3 q){
   q=fract(q*vec3(.1129,.1067,.0983));
   q+=dot(q,q.zyx+29.17);
   return fract((q.x+q.y)*q.z);
 }
 float coatGrain(vec3 q){
   vec3 i=floor(q),f=q-i;
   f=f*f*(3.-2.*f);
   vec2 e=vec2(0.,1.);
   vec4 cell=vec4(coatHash(i),coatHash(i+e.yxx),coatHash(i+e.xyx),coatHash(i+e.yyx));
   vec4 next=vec4(coatHash(i+e.xxy),coatHash(i+e.yxy),coatHash(i+e.xyy),coatHash(i+e.yyy));
   cell=mix(cell,next,f.z);
   vec2 row=mix(cell.xz,cell.yw,f.x);
   return mix(row.x,row.y,f.y);
 }
 // The colour of a light without its strength. No light at all counts as white.
 vec3 coatHue(vec3 c){return (c+.001)/(dot(c,vec3(.2126,.7152,.0722))+.001);}
 // One lane of lines: x says how much of the pixel is drawn on, y tells the
 // crayon. The blur is given in lanes.
 vec2 coatLane(float u,float t,float blur,float tone,float tooth){
   u+=.12*sin(2.1*t+1.6*sin(1.2*t));
   float i=floor(u),own=coatHash(vec3(i+90.,31.,7.));
   float along=3.1*t+19.*own,k=floor(along),s=along-k;
   float press=mix(coatHash(vec3(i+90.,k+90.,3.)),coatHash(vec3(i+90.,k+91.,3.)),s*s*(3.-2.*s));
   float off=abs(u-i-.5+.13*sin(3.3*t+25.*own));
   return vec2(coatInk(off,coatStroke(tone,press,tooth),blur,coatHash(vec3(i+90.,k+90.,11.))),own);
 }
 vec2 coatHatch(vec3 q,float lanes,vec3 pace,float tone){
   vec2 lay=lanes*coatLay(q).xy;
   float tooth=coatGrain(q*lanes*.9+90.);
   vec2 a=coatLane(lay.x,q.y+.45*q.z,max(.09,.7*lanes*pace.x),tone,tooth);
   vec2 b=coatLane(lay.y,q.y-.45*q.x,max(.09,.7*lanes*pace.y),tone,tooth);
   return mix(b,a,pace.z);
 }
 // Per pixel: change of the light, change of the squared facing, rig units
 // across the line of sight, marks. The third holds on any slant, because only
 // the part of the step across the view is counted.
 vec4 coatGauge(float value,float facing,vec3 toLens){
   float brink=facing*facing;
   vec3 across=dFdx(coatPoint),reach=fwidth(bindFace);
   across-=toLens*dot(across,toLens);
   return vec4(fwidth(value),length(vec2(dFdx(brink),dFdy(brink))),length(across)/${K.toFixed(5)},
     max(reach.x,length(reach.yz))*coatMark.x);
 }
 // Rig units per pixel across the two sets of lines, and which of them holds
 // here. That hangs on the resting surface alone, not on the lens.
 vec3 coatPace(){
   vec3 lay=coatLay(bindFace),i=dFdx(lay),j=dFdy(lay);
   vec3 N=normalize(cross(dFdx(bindFace),dFdy(bindFace))+vec3(0.,0.,.0000000001));
   // The closer a field runs along the normal, the wider its lines would lie.
   vec2 along=vec2(dot(N.xy,vec2(.905,-.425*lay.z)),dot(N.yz,vec2(bindFace.x<0.?-.42:.42,.907)));
   along=1.-along*along;
   return vec3(sqrt(i.xy*i.xy+j.xy*j.xy)+.000001,smoothstep(.42,.50,along.x/(along.x+along.y)));
 }
 vec3 paintedCoat(vec3 base,vec3 n,vec3 l,float high,float facing,float open,float seen,float value,vec4 gauge,vec3 pace){
   float sunny=coatSunny(weather.x),low=1.-high,turn=dot(n,l);
   vec3 sun=coatHue(sunTint),sky=vec3(1.),soil=vec3(1.);
   #if NUM_HEMI_LIGHTS > 0
   sky=coatHue(hemisphereLights[0].skyColor);
   soil=coatHue(hemisphereLights[0].groundColor);
   #endif
   // Moonlight is the only blue one. The night takes most of it away later.
   float moon=smoothstep(1.13,1.24,sunTint.b/max(.001,sunTint.r)),lift=1.+coatRim.w*moon;
   vec3 cool=mix(vec3(1.),sky,coatAir.x),warm=mix(vec3(1.),sun,coatAir.x),day=mix(cool,warm,sunny);
   float calm=coatCalm(bindFace.y,bindFace.z);
   // Broad dabs of a brush, from the head to the tail and down the legs.
   float mark=0.;
   if(coatMark.z>0.&&coatMark.w<=0.){
     vec3 q=vec3(bindFace.x,dot(bindFace.yz,vec2(.58,-.815)),.22*dot(bindFace.yz,vec2(.815,.58)));
     mark=(coatGrain(q*coatMark.x+40.)-.5)*1.7*(1.-smoothstep(.35,.9,gauge.w))*(1.-.6*calm);
   }
   float soft=max(coatEdge.x,.8*gauge.x);
   float a=coatStep(coatEdge.y,soft,value+coatMark.y*mark);
   vec3 c=mix(coatShade*cool,coatFlat*mix(vec3(1.),day,.6),a);
   vec3 dab=mix(vec3(1.),mark>0.?vec3(1.22,1.,.74):vec3(.80,1.,1.30),abs(mark)*coatMark.z*2.);
   // Light on black fur is a thin layer on top: sun, sky and grass.
   float direct=seen*sunny*lift,wash=smoothstep(.02,.98,turn+.25*mark);
   c+=coatLight*warm*dab*coatLine.z*wash*wash*direct*(1.-.35*calm);
   c+=(sky*sky*coatAir.z*high*high*(1.-.6*wash*sunny)+soil*soil*coatAir.y*low*(1.+weather.z))*dab*open;
   if(coatMark.w>0.){
     // As the lens draws back the lanes merge in pairs, slowly. The strokes on
     // the screen keep about their size and never turn into noise.
     float level=clamp(log2(5.5*coatMark.x*gauge.z),0.,2.),whole=floor(level);
     float lanes=coatMark.x*exp2(-whole),merge=smoothstep(.15,.85,level-whole);
     float up=smoothstep(coatEdge.y-.12,coatEdge.y+.40,value),down=1.-smoothstep(coatEdge.y-.34,coatEdge.y+.02,value);
     float tone=max(up*(1.-.45*calm),.8*down);
     vec2 drawn=coatHatch(bindFace,lanes,pace,tone);
     if(merge>0.)drawn=mix(drawn,coatHatch(bindFace,.5*lanes,pace,tone),merge);
     float kept=1.-smoothstep(.13,.32,lanes*mix(1.,.5,merge)*gauge.z);
     // Under the lines lies a rubbed layer of the same crayon.
     float laid=coatShare(tone),cover=mix(laid,drawn.x,.68*kept)*coatMark.w;
     vec3 crayon=mix(vec3(.72,.98,1.42),vec3(1.32,1.02,.66),step(.5,drawn.y));
     crayon=coatTrace*day*mix(vec3(1.),crayon,coatMark.z*kept)*(1.+.8*coatRim.w*moon);
     c=mix(c,mix(coatShade*cool*.8,crayon,step(coatEdge.y-.05,value)),cover);
     mark=drawn.x-.5;
   }
   // The lit edge stands on the side of the sun, also when it shines from
   // behind. Without a sun the sky draws a fainter one along the back.
   // Next to the eyes it gives way to them. From three quarters the far eye
   // reaches the outline, and a bright edge there reads as a second eyelid.
   float brim=1.-coatStep(coatRim.x,max(coatRim.y,gauge.y/(4.*coatRim.x+.02)),facing);
   brim*=1.-calm;
   float lit=coatStep(.16,max(coatRim.y,.6*gauge.x),turn);
   vec3 above=cool*.32*coatStep(.66,max(coatRim.y,.02),high);
   c+=coatLight*coatRim.z*brim*mix(1.,open,.6)*mix(above,warm*mix(1.,seen,.5+.35*coatEdge.z)*lift,lit*sunny);
   // Constant width from one pass: the squared facing falls to zero at the
   // outline with a finite slope, and their quotient is a distance in pixels.
   float wide=coatWidth(coatLine.x,gauge.z)*(1.+1.2*coatLine.y*mark);
   float contour=coatContour(facing*facing/max(gauge.y,.00001),wide,facing);
   c=mix(c,coatTrace*cool*(1.+.5*coatRim.w*moon),.8*contour);
   c+=sky*.05*coatLine.w*weather.y*smoothstep(.72,.97,high)*open;
   c*=coatDim(seen,coatEdge.z,sunny)*mix(1.,open,coatEdge.w);
   // Ears step with the fur. Over the eyes the light only turns softly, and
   // neither marks nor patches are laid on them.
   float side=mix(a,smoothstep(coatEdge.y-.34,coatEdge.y+.34,value),calm);
   vec3 inlay=sRGBTransferEOTF(vec4(max(base,vec3(0.)),1.)).rgb;
   // The face blends white over fur in code values. In light that is too dark:
   // a narrow lid would thin out in a blink and swell again. White edges are
   // known by having no hue.
   float hue=max(base.r,max(base.g,base.b))-min(base.r,min(base.g,base.b));
   inlay=max(inlay,vec3(.94*(1.-smoothstep(.06,.16,hue))*pow(clamp(1.163*base.g-.116,0.,1.),1.4)));
   inlay*=mix(mix(vec3(1.),sky,.35*coatAir.x)*.83,mix(vec3(1.),sun,.30*coatAir.x*sunny)*1.02,side);
   inlay*=mix(1.,open,.1+.8*coatEdge.w)*(1.-.4*contour);
   // The palette tells them apart: fur lies at .10, the pupil below zero.
   float fur=1.-smoothstep(.11,.30,base.g),ink=1.-smoothstep(.02,.09,base.g);
   c=mix(mix(inlay,c,fur),vec3(.0030,.0031,.0048),ink);
   #ifdef LAMP_RELAY
   lampDye=mix(mix(inlay,vec3(coatAir.w),fur),vec3(.004),ink);
   #endif
   return max(vec3(0.),c*(1.-.12*weather.y));
 }
`

// The two actors share a palette, the selected look and the light response.
// Only the face projection and the near-contact shadows belong to the mesh.
export const coatLighting = `
 uniform vec3 sunRay,sunTint;
 uniform vec4 weather;
 uniform int mode;
 ${coatShader}
 float light(vec3 n,vec3 l,float k){return pow(max(0.,dot(n,normalize(l))),k);}
 // The look the kitten had from the start. Nothing in here may change.
 vec3 softCoat(vec3 base,vec3 n,vec3 l,float ambiance,float foot,float visibility){
   float rim=pow(max(0.,1.-n.z),2.);
   float key=light(n,vec3(-.7,.73,.55),1.);
   float mainBox=light(n,vec3(-.68,.49,.72),9.);
   float bounce=light(n,vec3(-.8,-.32,.39),4.);
   float top=light(n,vec3(-.1,1.,.19),6.);
   float side=light(n,vec3(.84,.38,.25),5.);
   float back=light(n,vec3(.1,-.74,.5),3.5);
   float ink=1.-smoothstep(.09,.69,base.g);
   vec3 highlight=vec3(.93,.969,1.)*(.24*mainBox+.134*top+.087*bounce)
                +vec3(.998,.968,.92)*(.164*side+.052*back+.091*rim);
   vec3 c=base*(.895+.107*key+.088*n.y+.012*rim)+highlight*(.228+.757*ink);
   c*=1.-ink*.14*(1.-key);
   c+=ink*vec3(.009,.014,.016)*(.65+.66*key);
   if(mode==1)c=vec3(.77,.755,.725)*(.795+.238*key+.128*n.y)+.69*highlight;
   if(mode==2)c=vec3(.677,.764,.67)*(.815+.265*key+.10*n.y)+highlight*.47;
   // The inherited portrait light and face decals are authored in sRGB.
   // Convert once on entry to the scene buffer. A soft sky and a narrow
   // backlight share the weather with the foliage and the ground.
   c=sRGBTransferEOTF(vec4(max(vec3(0.),c*ambiance*foot),1.)).rgb;
   float sun=weather.x*(.164+.836*visibility);
   float wrap=max(0.,dot(n,l)*.735+.265);
   float fresnel=pow(1.-clamp(n.z,0.,1.),2.43);
   float glint=light(n,normalize(vec3(0.,0.,1.)+l),17.);
   vec3 sky=mix(vec3(.836,.916,1.09),vec3(.92,.96,1.04),weather.z);
   c*=mix(.828*sky,vec3(1.0),.54*sun)+sunTint*wrap*sun*.208;
   c+=sunTint*sun*ambiance*(.131*wrap*fresnel+.012*glint)*(1.-.38*weather.y);
   c+=vec3(.003,.006,.002)*ink*(1.-weather.z)*max(0.,-n.y)*ambiance*foot;
   // Block the direct key beneath a tree, but keep the eye whites
   // legible in shadow. Indirect light is cooler than the sunny side.
   float penumbra=(1.-visibility)*weather.x;
   c*=mix(vec3(1.),vec3(.866,.894,.938),penumbra);
   return c+sunTint*vec3(.0186,.014,.009)*pow(wrap,3.)*sun*ink*ambiance;
 }
 vec3 shadeCoat(vec3 base,vec3 n,float ambiance,float foot,float visibility){
   vec3 l=normalize(mat3(viewMatrix)*sunRay);
   // Measured for every look, ahead of the choice between them.
   vec3 toLens=normalize(cameraPosition-coatPoint);
   float facing=max(0.,dot(n,mat3(viewMatrix)*toLens)),high=.5+.5*dot(n,viewMatrix[1].xyz);
   float value=coatValue(dot(n,l),high,ambiance*foot,mix(1.,visibility,coatEdge.z),coatSunny(weather.x),coatEdge.w);
   vec4 gauge=coatGauge(value,facing,toLens);
   vec3 pace=coatPace();
   vec3 c;
   if(painted==1)c=paintedCoat(base,n,l,high,facing,ambiance*foot,visibility,value,gauge,pace);
   else c=softCoat(base,n,l,ambiance,foot,visibility);
   return c;
 }
`
