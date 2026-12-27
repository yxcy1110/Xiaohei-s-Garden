// A storm lantern on the taller mooring post: an iron arm, a wire bail, a
// glass chimney with its flame. The light it throws is worked out in
// lamps.mjs; this is the thing itself, one mesh and one draw call.
import * as T from '#three/three.module.js'
import { Craft, K } from '#game/world/courtyard/farmhouse-kit.mjs'
import { fieldGLSL, shaded, shadowFrag, shadowVert } from './landscape-shader.mjs'
import { flicker, lampLevels, lamps, lantern, swayGLSL } from './lamps.mjs'
import { posts } from '#game/world/water/quay-motion.mjs'
const vert =
  shadowVert +
  fieldGLSL +
  swayGLSL +
  `
 attribute vec4 tone,skin;
 uniform vec3 hang;
 varying vec3 P,N,O,dye;
 varying float part;
 void main(){
  vec3 p=position,n=normal;
  // Seen from the flame, before the lantern swings.
  O=p-vec3(${lamps[5].at.map(v => v.toFixed(3)).join(',')});
  // The lantern swings a little on its hook, the arm does not.
  if(tone.a>0.){vec3 q=p-hang;q.xz+=lanternLean(airDrift.z,groundWind)*-q.y;p=hang+q;}
  vec4 worldPosition=vec4(p,1.);
  P=p;N=n;dye=tone.rgb*tone.rgb*1.4;part=skin.z;
  gl_Position=projectionMatrix*viewMatrix*worldPosition;
  vec3 transformedNormal=mat3(viewMatrix)*n;
  #include <shadowmap_vertex>
 }`
const frag =
  shadowFrag +
  fieldGLSL +
  `
 uniform float lit;
 varying vec3 P,N,O,dye;
 varying float part;
 // What stands inside the chimney is traced from its skin, so the flame moves
 // behind the wires as the lens goes round. First its distance from the ray,
 // one at the edge of the flame, then the height it is passed at.
 vec2 pastFlame(vec3 ray){
  const vec3 r=vec3(.085,.21,.085);vec3 o=O/r,d=ray/r;float t=-dot(o,d)/dot(d,d);
  vec3 q=o+d*t;return vec2(length(q)*(1.+.32*clamp(q.y,-1.,1.)),q.y);
 }
 // The brass burner on the axis below the flame, and the two wires that run
 // down behind the glass, as far as this ray still meets them.
 vec2 pastIron(vec3 ray){
  float g=max(dot(ray.xz,ray.xz),.0004),b=dot(O.xz,ray.xz)/g;vec3 q=O-ray*b;
  float burner=(1.-smoothstep(.10,.125,length(q.xz)))*(1.-smoothstep(-.17,-.12,q.y));
  vec3 w=q+ray*sqrt(max(0.,.1332-dot(q.xz,q.xz))/g);
  vec2 a=abs(mat2(.878,.479,-.479,.878)*w.xz);
  return vec2(burner,(1.-smoothstep(.016,.036,min(a.x,a.y)))*(1.-smoothstep(.56,.62,abs(w.y))));
 }
 void main(){
  vec3 n=normalize(N),eye=normalize(cameraPosition-P),c=dye;
  float sm=getShadowMask(),ndl=dot(n,sunVector),face=clamp(dot(n,eye),0.,1.);
  bool glass=part>5.5&&part<6.5,flame=part>19.5;
  // Clear glass: the pond or the sky behind it, pale only where it is met at
  // a shallow angle, and the burner and the wires that stand behind it.
  float skin_=pow(1.-face,3.6);vec2 iron=glass?pastIron(-eye):vec2(0.);
  if(glass){
   c=mix(vec3(.27,.34,.34),vec3(.050,.080,.062),smoothstep(-.3,.45,eye.y));
   c=mix(mix(c,vec3(.20,.13,.05),iron.x),vec3(.030,.028,.026),.8*iron.y*(1.-iron.x));
   c=mix(c,vec3(.72,.80,.77),.8*skin_);
  }
  c*=.62+.42*clamp(ndl,0.,1.)*mix(.4,1.,sm)+.16*n.y;
  c+=vec3(.5,.5,.46)*pow(max(0.,dot(n,normalize(sunVector+eye))),glass?90.:26.)*sm*lightLevel*(glass?.9:.28);
  c=airlight(dayLight(c,P.xz,mix(.55,1.,sm)),P);
  lampFace=n;lampKnown=2.;
  if(flame)lampOwn=vec3(2.3,1.75,1.)*lit;
  else if(glass){
   // Soot closes the glass towards its mouth. The light runs round in it, so
   // the whole chimney glows amber, palest behind the flame, and the wires
   // and the burner stand dark in it.
   vec2 q=pastFlame(-eye);float body=1.-smoothstep(.62,1.12,q.x),soot=1.-.55*smoothstep(.2,.58,O.y);
   lampDye=vec3(.02);
   lampOwn=(mix(vec3(1.,.40,.08),vec3(1.,.82,.50),1.-smoothstep(.1,.95,q.x))*2.5*body*(1.-.9*iron.x)
    +mix(vec3(1.,.44,.11),vec3(1.,.66,.28),exp(-.8*q.x))*(1.45*exp(-.40*q.x)+.42+.34*skin_)*(1.-.55*iron.x)*(1.-.72*iron.y))*soot*lit;
  }else if(dot(O,O)<2.){
   // Its own brass and wire stand too close for the light that lamps.mjs
   // sends into the yard: tank, cap and bail are lit from the wick.
   float o2=dot(O,O);
   lampOwn=dye*vec3(1.,.57,.22)*min(1.5,.42/(o2+.10))*max(.13,.10+.90*dot(n,-O)/sqrt(o2+.0001))*lit;
  }
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
 }`
function shape(b) {
  const { x, y, z, arm } = lantern,
    post = posts[0],
    iron = 0x3d3a37,
    brass = 0x8c6a38
  b.as(K.metal, () => {
    // A collar round the post, then the bent arm out over the water.
    b.ring(iron, post.x, arm - 0.5, post.z, post.r + 0.05, 0.09, { turn: [Math.PI / 2, 0, 0], seg: 18 })
    const dx = x - post.x,
      dz = z - post.z,
      l = Math.hypot(dx, dz),
      at = (t, h) => [post.x + dx * t, h, post.z + dz * t]
    b.tube(
      iron,
      [at((post.r + 0.02) / l, arm - 0.5), at(0.62, arm - 0.06), at(0.9, arm + 0.1), at(1, arm)],
      0.075,
      {
        seg: 7
      }
    )
    b.flex = 1
    b.within(x, y, z, 0.5, () => {
      const top = arm - y
      b.tube(
        iron,
        [
          [-0.34, 0.62, 0],
          [-0.27, top - 0.22, 0],
          [0, top - 0.02, 0],
          [0.27, top - 0.22, 0],
          [0.34, 0.62, 0]
        ],
        0.028,
        {
          seg: 5
        }
      )
      b.lathe(
        brass,
        0,
        0,
        0,
        [
          [0, -0.92],
          [0.4, -0.92],
          [0.44, -0.86],
          [0.44, -0.6],
          [0.34, -0.5],
          [0.2, -0.44],
          [0.2, -0.36],
          [0, -0.36]
        ],
        { seg: 16, shade: [0.5, 0.6, 0.9, 1.05, 1.1, 0.9, 1.1, 1] }
      )
      b.lathe(
        brass,
        0,
        0,
        0,
        [
          [0.2, 0.42],
          [0.42, 0.44],
          [0.4, 0.52],
          [0.24, 0.66],
          [0.2, 0.84],
          [0.1, 0.9],
          [0, 0.9]
        ],
        { seg: 16, shade: [0.6, 0.95, 1.1, 1, 0.9, 1.1, 1] }
      )
      for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5])
        b.rod(
          iron,
          [0.37 * Math.cos(a), -0.56, 0.37 * Math.sin(a)],
          [0.36 * Math.cos(a), 0.46, 0.36 * Math.sin(a)],
          0.022,
          0.022,
          {
            seg: 5
          }
        )
    })
  })
  b.within(x, y, z, 0, () => {
    b.as(K.glass, () =>
      b.lathe(
        0xffffff,
        0,
        0,
        0,
        [
          [0.17, -0.42],
          [0.27, -0.28],
          [0.32, -0.06],
          [0.29, 0.18],
          [0.19, 0.38],
          [0.17, 0.44]
        ],
        { seg: 18 }
      )
    )
    b.as(20, () => b.ball(0xffd890, 0, -0.16, 0, 0.09, 0.2, 0.09, { seg: 8 }))
  })
  b.flex = 0
}
export function stormLantern(parent, u) {
  const b = new Craft(61),
    lit = { value: 0 }
  shape(b)
  const mat = shaded(
    { ...u, lit, hang: { value: new T.Vector3(lantern.x, lantern.arm, lantern.z) } },
    vert,
    frag
  )
  const mesh = new T.Mesh(b.geometry(), mat)
  mesh.name = '埠头 · 马灯'
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  return {
    mesh,
    update(air) {
      lit.value = lampLevels(air.glow)[5] * flicker(5, air.elapsed)
    }
  }
}
