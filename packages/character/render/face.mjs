// The source UV is a palette. Its horizontal transitions at .25 and .75
// describe the sclera and pupil. Measure the actual pupil contour, then
// resample it radially on the *original surface*, never in screen space.
import {
  Vector4,
  BufferAttribute,
  DataTexture,
  RedFormat,
  UnsignedByteType,
  RepeatWrapping,
  LinearFilter
} from '#three/three.module.js'
import { EyeSpace } from './eye-space.mjs'
import { eyelidShader } from './eyelid.mjs'
import { faceRest } from '#animation/expressions.mjs'
export function pupilRadii(x, uv, idx, outer = false) {
  const mark = outer ? 0.25 : 0.75
  const ring = []
  for (let j = 0; j < idx.length; j += 3)
    for (let q = 0; q < 3; q++) {
      const a = idx[j + q],
        b = idx[j + ((q + 1) % 3)],
        u = uv[2 * a],
        v = uv[2 * b]
      if (u >= mark || v < mark) continue
      const t = (mark - u) / (v - u)
      const cx = x[3 * a] + (x[3 * b] - x[3 * a]) * t,
        cy = x[3 * a + 1] + (x[3 * b + 1] - x[3 * a + 1]) * t
      if (cx < 0) continue
      const dx = outer ? (cx - 0.46) / 0.43 : (cx - 0.4435) / 0.2762,
        dy = outer ? (cy - 1.58) / 0.579 : (cy - 1.5167) / 0.424
      ring.push([Math.atan2(dy, dx) / (2 * Math.PI) + 0.5, Math.hypot(dx, dy)])
    }
  ring.sort((a, b) => a[0] - b[0])
  if (ring.length < 80) throw Error('瞳孔表面材质有变')
  ring.unshift([ring.at(-1)[0] - 1, ring.at(-1)[1]])
  ring.push([ring[1][0] + 1, ring[1][1]])
  const data = new Uint8Array(512)
  for (let j = 0, k = 0; j < data.length; j++) {
    const a = (j + 0.5) / data.length
    while (ring[k + 1][0] < a) k++
    const [t, r] = ring[k],
      [u, s] = ring[k + 1],
      radius = r + ((s - r) * (a - t)) / (u - t || 1)
    if (Math.abs(radius - 1) > 0.18) throw Error('瞳孔轮廓超界')
    data[j] = Math.round((radius - 0.8) * 637.5)
  }
  return data
}
export function faceMaterial(geo, rest) {
  geo.setAttribute('materialPoint', new BufferAttribute(rest, 3))
  const uv = geo.getAttribute('uv').array
  const data = pupilRadii(rest, uv, geo.index.array)
  const pupil = new DataTexture(data, data.length, 1, RedFormat, UnsignedByteType)
  pupil.minFilter = pupil.magFilter = LinearFilter
  pupil.wrapS = RepeatWrapping
  pupil.needsUpdate = true
  const whiteData = pupilRadii(rest, uv, geo.index.array, true)
  const whites = new DataTexture(whiteData, whiteData.length, 1, RedFormat, UnsignedByteType)
  whites.minFilter = whites.magFilter = LinearFilter
  whites.wrapS = RepeatWrapping
  whites.needsUpdate = true
  const names = [
    'upper',
    'lashes',
    'eyeL',
    'eyeR',
    'look',
    'stars',
    'lips',
    'muzzle',
    'form',
    'lipShape',
    'axis',
    'bandage',
    'rim'
  ]
  const space = new EyeSpace(rest)
  const uniforms = {
    eyeFrame: { value: space.matrix },
    eyeStrength: { value: 0 },
    face_round: { value: 0 },
    face_fangs: { value: 0 },
    polar: { value: pupil },
    whitePolar: { value: whites },
    animateFace: { value: 0 }
  }
  const v = Object.fromEntries(names.map(k => [k, (uniforms['face_' + k] = { value: new Vector4() }).value]))
  const keys = Object.keys(faceRest)
  function set(p, pos) {
    uniforms.eyeStrength.value = (p['eyes.independent'] || 0) * 0.01
    if (pos && (uniforms.eyeStrength.value || p['mouth.follow'])) space.fit(pos)
    uniforms.animateFace.value = +keys.some(k => p[k] !== faceRest[k])
    if (!uniforms.animateFace.value) return
    const f = k => (p[k] ?? faceRest[k]) * 0.01
    v.upper.set(f('eyes.blink'), f('eyes.lid'), f('eyes.angle'), f('eyes.arc'))
    v.lashes.set(f('eyes.light'), f('eyes.tight'), f('accents.height'), f('gaze.shine'))
    for (const [key, s] of [
      ['eyeL', 'eyeL.'],
      ['eyeR', 'eyeR.']
    ]) {
      const blink = 1 - (1 - f('eyes.blink')) * (1 - f(s + 'blink'))
      v[key].set(
        blink,
        1 - (1 - f('eyes.lid')) * (1 - f(s + 'lid')),
        f('gaze.x') + f(s + 'x'),
        f('gaze.y') + f(s + 'y')
      )
    }
    v.look.set(f('gaze.size'), f('gaze.wide'), f('eyeL.size'), f('eyeR.size'))
    v.stars.set(
      f('accents.stars'),
      f('accents.scale'),
      (p['accents.turn'] * Math.PI) / 180,
      f('accents.patch')
    )
    v.bandage.set(
      0.84 + 0.38 * f('accents.patchSide'),
      0.728 + 0.203 * f('accents.patchLevel'),
      ((p['accents.patchTurn'] || 0) * Math.PI) / 180,
      f('accents.patchSize')
    )
    v.lips.set(f('mouth.open'), f('mouth.wide'), f('mouth.curve'), f('mouth.lift'))
    uniforms.face_round.value = f('mouth.round')
    uniforms.face_fangs.value = f('mouth.fangs')
    v.form.set(f('eyes.oval'), f('eyes.blank'), f('eyes.round'), f('eyes.level'))
    v.lipShape.set(f('mouth.point'), f('mouth.stretch'), f('mouth.dimple'), f('mouth.follow'))
    v.axis.set(f('eyes.spacing'), f('eyes.spread'), f('eyes.gap'), f('eyes.span'))
    v.rim.set(f('eyes.corners'), f('eyeL.tear'), f('eyeR.tear'), ((p['gaze.tilt'] || 0) * Math.PI) / 180)
    v.muzzle.set(f('mouth.tongue'), f('mouth.invert'), f('mouth.slide'), f('eyes.squint'))
  }
  return { uniforms, set }
}
// Palette sampling and pupil finish are independent of the shape of the eye.
export const paletteShader = `
 vec3 texcol(vec2 t){
   return pow(max(texture2D(albedo,t).rgb,vec3(0.)),vec3(.454545));
 }
 // The portrait light leaves a grey haze on anything dark. A slightly negative
 // albedo absorbs it on the pupil alone, and the lit colour is clamped later.
 const float pupilMatte=.12;
 vec3 pupilInk(){return texcol(vec2(.97,.5))-pupilMatte;}
`
export const faceShader = `
 varying vec3 bindFace;
 uniform sampler2D polar,whitePolar;
 uniform int animateFace;
 uniform mat4 eyeFrame;
 uniform float eyeStrength,face_round,face_fangs;
 uniform vec4 face_upper,face_lashes,face_eyeL,face_eyeR,face_look,face_stars,face_lips,face_muzzle,face_form,face_lipShape,face_axis,face_bandage,face_rim;
 float coverage(float d){
   float w=max(.00024,fwidth(d)*.61);
   return 1.-smoothstep(-w,w,d);
 }
 float capsule(vec2 p,vec2 a,vec2 b){
   vec2 v=b-a;
   return length(p-a-v*clamp(dot(p-a,v)/max(.00001,dot(v,v)),0.,1.));
 }
 ${paletteShader}
 float starfield(vec2 q){
   float a=face_stars.z;
   q=mat2(cos(a),sin(a),-sin(a),cos(a))*q;
   q=abs(q)/vec2(.151,.253)/face_stars.y;
   q=sqrt(q*q+vec2(.00212));
   float d=q.x+q.y+5.6*q.x*q.y;
   return coverage(d-1.18);
 }
 ${eyelidShader}
 // A conformal tangent chart on the forehead. With the origin rotated
 // to the chosen point the weave remains square, even over the temple.
 vec3 dressing(vec3 color){
   if(face_stars.w<=0.)return color;
   vec3 ray=normalize((bindFace-vec3(0.,1.578,-.012))/vec3(.948,.898,.949));
   float a=face_bandage.x,b=face_bandage.y,c=face_bandage.z;
   vec3 radial=vec3(sin(a),0.,cos(a));
   vec3 right=vec3(cos(a),0.,-sin(a));
   vec3 north=vec3(0.,cos(b),0.)-sin(b)*radial;
   vec3 point=cos(b)*radial+vec3(0.,sin(b),0.);
   vec2 uv=1.84*vec2(dot(ray,right),dot(ray,north))/max(.001,1.+dot(point,ray));
   uv=mat2(cos(c),-sin(c),sin(c),cos(c))*uv/max(.55,face_bandage.w);
   float xband=capsule(uv,vec2(-.157,0.),vec2(.157,0.))-.104;
   float yband=capsule(uv,vec2(0.,-.131),vec2(0.,.131))-.10;
   float d=min(xband,yband);
   float edge=coverage(d);
   float center=coverage(max(abs(uv.x),abs(uv.y))-.086);
   vec3 strip=mix(vec3(.906,.702,.491),vec3(.976,.784,.563),coverage(yband));
   vec3 gauze=vec3(1.,.891,.734);
   float holes=coverage(length(mod(uv+.022,.044)-.022)-.0067)*center;
   vec3 cotton=mix(strip,gauze,center)*(1.-.105*holes);
   cotton*=.911+.089*smoothstep(.0,.024,-d);
   bool outside=bindFace.z<.085||bindFace.y<1.59||bindFace.x<-.031;
   return outside?color:mix(color,cotton,edge*face_stars.w);
 }
 vec3 faceColor(vec3 base){
   // Apply spatial masks only after coverage(). Its fwidth needs neighbouring
   // fragments on both sides of the cut, or Metal can draw a dotted white
   // line across the forehead. The same applies to the bandage above.
   if(animateFace==0){
     float matte=pupilMatte*coverage(.75-tc.x);
     bool outside=bindFace.z<.26||bindFace.y<.79||bindFace.y>2.34||tc.y>.51;
     return outside?base:base-matte;
   }
   float x=abs(bindFace.x),y=bindFace.y;
   float side=bindFace.x<0.?-1.:1.;
   vec4 eye=side<0.?face_eyeR:face_eyeL;
   vec3 fur=texcol(vec2(.025,.5)),white=texcol(vec2(.5,.5)),dark=pupilInk();
   vec3 cyan=texcol(vec2(.025,.97));
   float blink=eye.x;
   float halfLid=eye.y;
   float tilt=face_upper.z;
   float arc=face_upper.w;
   float tight=face_lashes.y;
   float u=(x-.458)*2.44;
   float conform=eyeStrength;
   float level=face_form.w*.166;
   float centre=1.577+level*mix(face_form.z,1.,conform);
   // The upper lid lowers on its own and cuts the silhouette. A blink gathers
   // the whole eye on this line, along the chosen resting arc.
   float line=1.495+face_lashes.z*.371+arc*(.10-.235*u*u)+.143*(1.-blink)*(.62-1.85*(x-.14))+lidDome(u,arc,blink);
   // Everything about the eye is measured while open. Only this height knows
   // about the blink, so white, iris, star and drowsy lid close together.
   float flatY=openHeight(y,y,centre,line,blink);
   vec2 d=vec2(x-.4435,flatY-1.5167);
   float drowsy=min(1.,5.*halfLid);
   float upper=2.212+.083*face_form.x-1.215*halfLid+tilt*drowsy*(x-.44)*.52;
   float lidEdge=max(flatY-upper,.982-.088*face_form.x-flatY);
   float edge=.25-tc.x;
   float fall=y-flatY;
   // The palette only holds the open contour. Trace it once the eye moves.
   float traced=max(smoothstep(.0,.23,face_form.x),smoothstep(0.,.05,blink));
   if(traced>0.){
     float taller=1.+.102*face_form.x;
     vec2 e=vec2((x-.46)/.43,(flatY-1.58)/(.579*taller));
     float az=atan(e.y,e.x+.0000001)/6.2831853+.5;
     float outer=.8+.4*texture2D(whitePolar,vec2(az,.5)).r;
     edge=mix(edge,length(e)-outer,traced);
     d.y/=taller;
     fall/=taller;
   }
   // Move the eyelid footprint along the curved material surface. In profile
   // the lower rim turns away instead of being clipped to a horizontal chord.
   if(face_form.z>0.){
     float cy=flatY-1.577-level;
     float longitude=atan(x,bindFace.z+.026);
     vec2 polarEye=vec2((longitude-.566)/.534,cy/(.55+.045*face_form.x));
     edge=mix(edge,length(polarEye)-1.,face_form.z);
     d=mix(d,vec2(polarEye.x*.428,(cy+.048)/(1.+.045*face_form.x)),face_form.z);
   }
   // Tangent directions of two caps in a moving, head-local ellipsoid.
   // The camera appears nowhere in the mapping or shape of either cap.
   vec2 globe=vec2(0.);
   vec3 local=(eyeFrame*vec4(p,1.)).xyz;
   if(conform>0.){
     float eyeY=openHeight(local.y,y,centre,line,blink);
     vec3 n=vec3(abs(local.x),eyeY-1.578,local.z+.012);
     float yaw=.612+.097*face_axis.x;
     float height=level/.875;
     float v=dot(n.xz,vec2(sin(yaw),cos(yaw)));
     globe=vec2(dot(n.xz,vec2(cos(yaw),-sin(yaw))),n.y*cos(height)-v*sin(height));
     // The iris uses a tangent plane for aspect stability. The much wider
     // white needs a conformal cap down to the taper under the cheek.
     vec3 ray=normalize(vec3(abs(local.x),(eyeY-centre)/.9,max(.02,local.z+.026)));
     vec2 chart=2.*vec2(dot(ray.xz,vec2(cos(yaw),-sin(yaw))),ray.y)/(1.+dot(ray.xz,vec2(sin(yaw),cos(yaw))));
     vec2 rim=(chart/(1.+face_axis.y))/vec2(.536+.045*face_form.z-.04*smoothstep(.22,.50,face_form.w),.713+.064*face_form.x);
     edge=mix(edge,length(rim)-1.,conform);
     d=mix(d,globe*vec2(.977,.984)+vec2(.008,.036),conform);
     // Without a lowered lid the flattening eye keeps its round rim.
     float free=1.7*blink;
     float y1=.666+free*(1.-drowsy)-1.25*halfLid+tilt*drowsy*globe.x*.52;
     lidEdge=mix(lidEdge,max(globe.y-y1,-.676-free-globe.y),conform);
     fall=mix(fall,(local.y-eyeY)*cos(height)*.984,conform);
   }
   // Tears keep their size through a blink. Undo the lid height for them.
   vec2 localDrop=d+vec2(0.,fall);
   float squeezeY=1.-.665*face_muzzle.w;
   if(face_muzzle.w>.0001){
     vec2 e=(d-vec2(0.,.022*face_muzzle.w-.283*face_axis.y))/(1.+face_axis.y)/vec2(.397*(1.+face_axis.w),.514*squeezeY);
     float ellipse=length(e)-1.;
     float t=smoothstep(0.,.175,face_muzzle.w);
     edge=mix(edge,ellipse,t);
     d.y=(d.y-.022*face_muzzle.w)/squeezeY;
   }
   // Rounded intersections in eye coordinates, even when the upper lid
   // cuts an ellipse nearly in half. Preserve the original zero setting.
   float gather=smoothstep(.05,.76,blink);
   float rounding=.42*face_rim.x*(1.+.35*gather);
   if(rounding>.00001) edge=lidCut(edge,lidEdge/.47,rounding);
   float corners=min(abs(d.x)*2.41,1.3);
   edge+=gather*.095*corners*corners;
   // Overshoot past either end of the resting line.
   float inner=.0789+.143*face_axis.z;
   float beyond=max(max(0.,x-.837),inner-x);
   edge+=tipsDrawn(corners,beyond,blink);
   // In a wink the two halves of the face disagree on the midline. The jump in
   // the derivatives there let a dotted light line through the fur.
   float seam=1.;
   if(face_eyeL.x!=face_eyeR.x)seam=smoothstep(1.,2.,x/max(.00001,fwidth(bindFace.x)));
   float eyeMask=coverage(edge)*seam;
   float seal=1.-lensOpen(blink);
   float lidMask=coverage(lidEdge)*(1.-seal);
   vec3 stroke=mix(vec3(.017,.014,.026),vec3(.836,.922,.943),face_lashes.x);
   // Clear the entire original eye palette so mip levels at oblique views never leave a white contour.
   vec3 face=tc.y>.51?base:fur;
   vec2 shifted=d-mix(vec2(.162*side,.186),vec2(.141*side,.154),conform)*eye.zw;
   float scale=face_look.x*(side>0.?face_look.z:face_look.w);
   // Keep a rolled iris round in the material tangent plane while the
   // lid changes. In the dazed look its long axis can tilt independently.
   float angleP=face_rim.w*side;
   vec2 tilted=mat2(cos(angleP),sin(angleP),-sin(angleP),cos(angleP))*(shifted*vec2(1.,squeezeY));
   // Tuck the gaze a little inward when the eyes close.
   tilted.x=tilted.x*(1.+.087*gather+.6*irisSunk(blink))+gather*.047;
   vec2 vector=tilted/vec2(.2762*face_look.y,.424*squeezeY*irisHeight(blink))/scale;
   float angle=atan(vector.y,vector.x+.0000001)/6.2831853+.5;
   float boundary=.8+.4*texture2D(polar,vec2(angle,.5)).r;
   float irisEdge=length(vector)-mix(boundary,1.,conform);
   // Ease the inset itself into position. Alpha blending two binary
   // masks would make the edges of a closing pupil turn grey.
   // Under a drowsy lid the white is half as high, so its pupil goes sooner.
   float rimEdge=max(edge,lidEdge/.47)+irisInset(blink)+2.2*max(0.,halfLid-.25)*irisSunk(blink);
   float pupil=coverage(lidCut(irisEdge,rimEdge,.30));
   vec3 ink=dark;
   // An opt-in catchlight for the editor. The channel sets its size, never its
   // opacity, and it drops out before it is too small to stay pure white.
   float catchR=.041*sqrt(max(0.,face_lashes.w));
   float catchD=length((shifted-vec2(-.081*side,.138)*scale)/scale);
   float crisp=smoothstep(1.6,2.6,catchR/max(.00001,fwidth(catchD)));
   ink=mix(ink,vec3(1.),coverage(catchD-catchR)*crisp);
   float star=starfield(shifted*vec2(side,1.)/scale);
   ink=mix(ink,vec3(1.,.932,.59),face_stars.x*star);
   // A tear wells out of the lower rim and hangs from it, also when the eye is
   // shut. It is painted under the eye, so it can never cover the pupil.
   // With just one watery eye, its dry neighbour across the centre of
   // the face must still take part in the derivatives of the drop.
   if(max(face_rim.y,face_rim.z)>.0001){
     float wet=side>0.?face_rim.y:face_rim.z;
     float bottom=.022*face_muzzle.w-.283*face_axis.y-.514*squeezeY*(1.+face_axis.y);
     float height=lidHeight(blink);
     float rim=.036+height*(bottom-.036)+.984*(lidLine(centre,line,blink)-centre);
     float body=height*max(.42*edge,lidEdge)+.12*seal;
     float pool=coverage(smoothUnion(body,tearDrop(localDrop,rim,height,wet),.05));
     // Only join the lower rim beside the drop. Painting the entire
     // socket twice would brighten the far edge of the white as well.
     pool*=1.-smoothstep(.13,.21,max(abs(localDrop.x-.058),localDrop.y-rim));
     face=mix(face,tearColor(white,localDrop.y-rim,wet),pool*seam*smoothstep(0.,.03,wet));
   }
   // Shorten only the inner end. Both lines keep a rounded cap, even at
   // full closure. The mouth outline remains a complete triangle.
   // The two strokes of a squeeze reach far beyond the white. They wait until
   // it has closed, or both would show at once.
   float drawn=mix(lashDrawn(blink),smoothstep(.90,.96,blink),tight);
   float lashWidth=mix(-.012,.012+.005*face_lashes.x,drawn);
   // The line spreads from the middle of the eye to its resting ends.
   float spread=max(x-mix(.60,.837,drawn),mix(.34,inner,drawn)-x);
   float quiet=length(vec2(max(0.,spread),y-line));
   vec2 tip=vec2(.065+.14*face_axis.z,1.46+.364*face_lashes.z);
   float squeeze=min(capsule(vec2(x,y),tip,tip+vec2(.768,.363)),capsule(vec2(x,y),tip,tip+vec2(.721,-.105)));
   float lash=coverage(mix(quiet,squeeze,tight)-lashWidth);
   face=mix(face,stroke,min(1.,8.*drawn)*lash*seam);
   // The eye lies over its lash and ends in the same colour.
   vec3 sclera=mix(white,stroke,whiteTurned(blink));
   face=mix(face,mix(sclera,ink,pupil*(1.-face_form.y)),eyeMask*lidMask);
   // The original blue triangle remains on the texture at neutral.
   vec4 lips=face_lips;
   float open=lips.x;
   float mouthMix=smoothstep(0.,.055,open+abs(lips.y-1.)+abs(lips.w)+abs(lips.z)+face_muzzle.y+face_muzzle.z+face_lipShape.w);
   if(mouthMix>0.){
     float bottom=.924+.088*lips.w+.464*face_muzzle.z;
     float high=(.102+open*.586)*(1.+face_lipShape.y*.644);
     // Latitude follows the cranium, including when tilted or upside down.
     // It also keeps the little point at the bottom from collapsing into a
     // flat chord at high elevation. Slide stays independent of eye motion.
     float lat=atan((local.y-1.578)/.90,max(.012,local.z+.012));
     vec2 jaw=mix(vec2(x,y),vec2(abs(local.x),1.578+.804*lat),face_lipShape.w);
     vec2 p=vec2(jaw.x,(jaw.y-bottom)/high);
     float w=(.073+.156*open)*lips.y;
     float t=clamp(p.y,0.,1.);
     float triangle=mix(1.-.80*pow(t,1.52),.26+.74*t,face_muzzle.y);
     float sideWall=mix(triangle,.77+.23*t+.035*sin(t*3.14159),smoothstep(.0,.6,open));
     sideWall=mix(sideWall,.06+.94*pow(t,.64),face_lipShape.x);
     float scallop=sin(min(1.,p.x/w)*3.14159);
     float rim=1.-.083*lips.z*scallop*scallop-.105*face_lipShape.z*(.45+.55*cos(8.*p.x/w));
     vec2 box=vec2(p.x-w*sideWall,max(-p.y,p.y-rim)*high);
     float rounding=min(.41*w,mix(.014,.067,smoothstep(0.,.36,open)))*(1.-.68*face_lipShape.x);
     float lip=length(max(box+rounding,vec2(0.)))-rounding;
     // A yawn opens from the centre. Leave the original small triangle
     // untouched at rest, even if the animator holds a round mouth shape.
     float oval=face_round*smoothstep(.025,.32,open);
     if(oval>0.){
       float ellipse=length(vec2(p.x/w,2.*p.y/rim-1.))-1.;
       lip=mix(lip,ellipse*min(w,.5*high),oval);
     }
     float mouth=coverage(lip);
     float blueTongue=coverage(length(vec2((p.x-.08*w)/w,(p.y+.06)*2.51))-.87)*face_muzzle.x;
     vec3 inside=cyan*mix(1.,.76+.12*t,open);
     inside=mix(inside,cyan*1.10,blueTongue);
     // A pair of short canines anchored to the lip. Clip them to the
     // existing mouth mask, including through a turn or a wide yawn.
     if(face_fangs>0.){
       float show=face_fangs*smoothstep(.12,.46,open);
       float top=rim*(1.-.5*oval*(1.-sqrt(max(0.,1.-p.x*p.x/(w*w)))));
       float drop=(top-p.y)*high;
       float depth=min(.33*high,.64*w);
       float tooth=abs(p.x-.58*w)+.32*(drop-depth*show);
       inside=mix(inside,white,coverage(tooth)*smoothstep(0.,.18,show));
     }
     float neutralNose=step(.51,tc.y);
     face=mix(face,mix(mix(face,fur,neutralNose),inside,mouth),mouthMix);
   }
   // Rest material coordinates keep the mask fixed under skinning and grabs.
   bool outside=bindFace.z<mix(.26,.146,eyeStrength)||bindFace.y<.79||bindFace.y>2.34;
   return dressing(outside?base:face);
 }
`
