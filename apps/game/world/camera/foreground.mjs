// Garden rocks and yard furniture that come between the lens and the kitten.
// A small object gives way as a whole, with everything that stands on it. A
// boulder or a wall only thins out in a wide slope around the line of sight.
// Neither is punched full of holes: what gives way leaves the solid pass and
// is laid over the finished picture as a glaze. The terrain is never part of
// it, and shadow casters keep their own materials: a cabinet that makes room
// still stands in its shadow.
import * as T from '#three/three.module.js'
import { K } from '#game/world/terrain/units.mjs'
import { earth, smooth, water } from '#game/world/terrain/land.mjs'
import { covering, occupancy } from './occluder.mjs'

// Level of the chest over its support, or over the pond for a swimmer.
export const chestOver = base => Math.max(base, water) + 0.62 * K
// Height at which a lens over (x, z) sees the kitten across the open ground.
// The boom already clears the way to the point it looks at. From afar that
// point floats two bodies above the paws, and a ridge can still cover the
// subject. Bridge and quay are not terrain and keep their own rules.
export function overGround(sx, sz, base, x, z) {
  const reach = Math.hypot(x - sx, z - sz),
    chest = chestOver(base),
    first = 1.1 * K
  let slope = 0
  // Steps grow with the distance, as the same bump matters less further out.
  // The sheer corner of the yard enters this line all at once. The answer
  // jumps there and has to pass through the filter of the boom.
  for (let d = first; d < reach; d *= 1.08) {
    const t = d / reach
    const rise = earth(sx + (x - sx) * t, sz + (z - sz) * t) + 0.3 * K - chest
    slope = Math.max(slope, (rise / d) * smooth(first, 2.4 * K, d))
  }
  return chest + Math.min(0.9, slope) * reach
}

// Rig units. The displayed surface reaches 1.45 sideways and 1.38 up or down
// from the centre of its bounding sphere, ears and tail included.
export const opening = { radius: 1.5, feather: 1.3, widen: 7, pace: 11 }
// `rest` is what stays of an object that makes way, `soft` where the slope
// ends in radii of the opening, `cell` the grid its cover is judged on.
export const manner = {
  piece: { rest: 0.4, soft: 1.9, cell: 0.3 },
  mass: { rest: 1, soft: 2.6, cell: 0.75 }
}
export const pieces = 6
const f = n => n.toFixed(4)
export const nearGLSL = `
 uniform vec4 nearAt,nearLens;
 uniform vec3 nearEye;
 uniform vec4 nearWay;
 varying float vNear;
 // How solid a fragment is, from its place in view space.
 float nearSolid(vec3 a){
  // The pond draws the scene once more from below. Its mirror stays whole.
  vec3 other=cameraPosition-nearEye;
  if(dot(other,other)>.01)return 1.;
  if(nearLens.z*nearWay.z<=0.)return nearWay.w;
  // 0 at the lens and 1 level with the kitten, in every projection.
  float t=max(.001,a.z*nearLens.x+nearLens.y);
  vec2 q=(a.xy/t-nearAt.xy)/nearAt.w;
  float ahead=smoothstep(.3,1.5,a.z-nearAt.z);
  // A foot of stone or wall remains around the paws. A lens below the
  // kitten looks up at it, the kept level then falls towards the lens.
  float y=dot(viewMatrix[1].xyz,a)+cameraPosition.y;
  float base=nearLens.w-(1.-min(1.,t))*max(0.,nearLens.w-cameraPosition.y);
  float stay=smoothstep(.08,.34,y-base)*ahead;
  // The outline itself is clear in every frame, however fast the lens moves.
  float d=length(q),shut=min(smoothstep(1.,${f(opening.feather)},d),smoothstep(${f(K * 0.22)},${f(K * 0.8)},-a.z));
  float quick=1.-(1.-shut)*stay;
  if(vNear<=0.)return nearWay.w*(1.-(1.-quick)*nearLens.z);
  float slow;
  // An even tint over the whole object, lighter towards the body and next
  // to the lens, where a kettle can fill the sky.
  if(nearWay.x<1.)slow=nearWay.x*mix(.5,1.,smoothstep(.12,.5,t))*mix(1.,shut*mix(.55,1.,smoothstep(1.,nearWay.y,d)),ahead);
  else{
   // Rock dissolves towards its crest first and keeps its base. The same
   // boulder hides ten times more of the picture close to the lens.
   vec3 w=a*mat3(viewMatrix);
   float drift=.13*sin(w.x*.61+w.y*.47+1.3)+.11*sin(w.z*.53-w.y*.71)+.07*sin(w.x*1.37-w.z*1.13+w.y);
   float wide=1.+${f(opening.widen)}*(1.-smoothstep(.05,.4,t));
   float e=length(q*vec2(1.,q.y>0.?.72:1.12))/wide+drift*smoothstep(1.,1.7,d);
   slow=1.-(1.-min(shut,smoothstep(1.,nearWay.y,e)))*stay;
  }
  return nearWay.w*(1.-(1.-mix(quick,slow,vNear))*nearLens.z);
 }
`
// What is no longer solid is drawn twice more over the finished scene: first
// the parts that lie behind another glaze, then the foremost ones. A small
// depth picture of just these objects tells them apart, so the back legs of
// a chair do not shine through its seat.
const glazeGLSL = `
 uniform sampler2D nearFront,nearDepth;
 uniform vec2 nearSize;
 uniform float nearLayer;
 varying float vPiece;
 // The scene blends in linear light, where dark wood over pale stone hardly
 // shows at a share that leaves china in a doorway quite distinct. The pot
 // and the table it stands on have to look equally thin.
 float nearTint(float solid,vec3 c){
  float light=dot(c,vec3(.2126,.7152,.0722));
  return solid*(1.+(1.-smoothstep(.02,.34,light)-.5*smoothstep(.2,.6,light))*(1.-solid));
 }
 bool nearTurn(){
  vec2 uv=gl_FragCoord.xy/nearSize;
  bool front=(1.-gl_FragCoord.z)*1.003>=1.-texture2D(nearDepth,uv).x;
  if(nearLayer>.5)return front;
  return !front&&(vPiece<.5||abs(texture2D(nearFront,uv).x*255.-vPiece)>.5);
 }
`
// The foremost layer alone, for the picture that sorts the glazes.
const sketchGLSL = `
  if(solid>.996||solid<.004)discard;
  gl_FragColor=vec4(vPiece/255.,0.,0.,1.);
`
// The page inks contours from the depth of the scene. A surface that ends in
// the middle of a boulder would be traced with a ring. So the glaze also
// leaves a depth: the thinner it is, the further it sinks back, until the
// scene behind it comes first. There is no step left to draw.
const sinkGLSL = `
  if(solid>.996||solid<.004)discard;
  gl_FragDepth=1.-(1.-gl_FragCoord.z)*pow(solid,.7);
`
const entry = /void main\(\)\s*\{/
// Wraps the finished shader, whatever it is made of.
const wrap = (source, first, last = '') =>
  source.replace(entry, 'void nearScene(){') + `\n void main(){\n${first}\n nearScene();\n${last}\n }`

export function foreground() {
  const live = {
      nearAt: { value: new T.Vector4() },
      nearLens: { value: new T.Vector4() },
      nearEye: { value: new T.Vector3() }
    },
    idle = { ...live, nearLens: { value: new T.Vector4() } }
  const front = new T.WebGLRenderTarget(4, 4, {
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
    depthTexture: new T.DepthTexture(4, 4, T.UnsignedIntType)
  })
  const picture = {
    nearFront: { value: front.texture },
    nearDepth: { value: front.depthTexture },
    nearSize: { value: new T.Vector2(4, 4) }
  }
  const outline = new T.Scene(),
    list = [],
    veils = []
  outline.matrixWorldAutoUpdate = false
  let ids = 1
  // Enters an object, or each of its numbered parts, in a grid of its own.
  function chart(o) {
    const { geometry } = o.mesh
    for (let i = 0; i < o.count; i++) o.grids[i] = occupancy(geometry, o.cell, o.count > 1 ? i : null)
    o.version = geometry.attributes.position.version
    o.age = 0
  }
  // `eye` is the fragment in view space, read from the varying in `carry`.
  // `only` keeps the rest of a set shut while the whole set still shares one
  // shader program.
  function add(
    meshes,
    {
      eye = '-vViewPosition',
      carry = 'varying vec3 vViewPosition;',
      only = meshes,
      way = () => manner.mass
    } = {}
  ) {
    for (const mesh of meshes) {
      const mat = mesh.material
      if (mat.userData.foreground) continue
      mat.userData.foreground = true
      const { rest, soft, cell } = way(mesh),
        open = only.includes(mesh),
        parted = mesh.geometry.attributes.piece,
        count = parted ? 1 + parted.array.reduce((a, b) => Math.max(a, b)) : 1
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      if (count > pieces) throw Error('同一网格的让位分组过多 ' + mesh.name)
      const own = {
        ...(open ? live : idle),
        // The last one is the share left of a room the camera has entered.
        nearWay: { value: new T.Vector4(rest, soft, 0, 1) },
        nearVeil: { value: new Float32Array(pieces) },
        // Zero stands for a mass, whose parts may show through each other.
        nearFirst: { value: rest < 1 ? ids : 0 }
      }
      if (rest < 1) ids += count
      const entryOf = {
        mesh,
        cell,
        count,
        glaze: [],
        grids: [],
        age: 0,
        way: own.nearWay.value,
        veil: own.nearVeil.value
      }
      if (open) chart(entryOf)
      const compile = mat.onBeforeCompile,
        key = mat.customProgramCacheKey(),
        vertex = `
 attribute float piece;
 uniform float nearVeil[${pieces}];
 uniform float nearFirst;
 varying float vNear,vPiece;
`
      const patch = (m, name, head, first, last) => {
        m.onBeforeCompile = function (shader, renderer) {
          compile.call(this, shader, renderer)
          // The plants and stones share one set of uniforms. Take a copy of
          // the set, never of the values in it.
          shader.uniforms = { ...shader.uniforms, ...own, ...picture, ...m.userData.near }
          shader.vertexShader = shader.vertexShader.replace(
            entry,
            s => vertex + s + '\n vNear=nearVeil[int(piece+.5)];vPiece=nearFirst>0.?nearFirst+piece:0.;'
          )
          shader.fragmentShader = last
            ? wrap(
                shader.fragmentShader.replace(entry, s => nearGLSL + head + s),
                first,
                last
              )
            : shader.fragmentShader.replace(entry, s => nearGLSL + head + s + '\n' + first)
        }
        m.customProgramCacheKey = () => [key, 'near', name, eye].join(' ')
        return m
      }
      // Water already is a glaze and only grows thinner.
      if (mat.transparent) {
        patch(mat, 'thin', '', ` float solid=nearSolid(${eye});`, ' gl_FragColor.a*=solid;')
        list.push(entryOf)
        continue
      }
      const copy = () => {
        // clone() would copy every texture and value of the set. The weather
        // has to reach both materials.
        const { uniforms } = mat
        if (uniforms) mat.uniforms = {}
        const m = mat.clone()
        if (uniforms) m.uniforms = mat.uniforms = uniforms
        m.userData = { foreground: true }
        m.alphaToCoverage = false
        return m
      }
      const twin = (material, name) => {
        const m = new T.Mesh(mesh.geometry, material)
        m.name = mesh.name + ' · ' + name
        // The chair keeps moving. Both look at the same matrix.
        m.matrixWorld = mesh.matrixWorld
        m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false
        m.visible = false
        // What is drawn in stretches gives way in the same ones.
        mesh.userData.parcels?.lend(m)
        return m
      }
      if (open) {
        // Position only, without the paint. The stones share the slots of
        // their lamps, which must not be wired to a scene that has none.
        const bare = (name, body) => {
          const m = patch(copy(), name, '', ''),
            place = m.onBeforeCompile
          if (m.isShaderMaterial) m.lights = false
          m.onBeforeCompile = function (shader, renderer) {
            place.call(this, shader, renderer)
            shader.fragmentShader = `${carry}${nearGLSL}
 varying float vPiece;
 void main(){
  float solid=nearSolid(${eye});${body} }`
          }
          return m
        }
        const sketch = twin(bare('sketch', sketchGLSL), '前层')
        outline.add(sketch)
        const sinking = bare('sink', sinkGLSL)
        sinking.transparent = true
        sinking.colorWrite = false
        const glaze = [0, 1].map(layer => {
          const m = copy()
          m.userData.near = { nearLayer: { value: layer } }
          m.transparent = true
          m.depthWrite = false
          patch(
            m,
            'glaze',
            glazeGLSL,
            ` float solid=nearSolid(${eye});\n if(solid>.996||solid<.004||!nearTurn())discard;`,
            // Rafters hardly show through the plaster of a fading wall.
            ' gl_FragColor.a=nearTint(solid,gl_FragColor.rgb)*(nearLayer>.5?1.:nearWay.w*nearWay.w);'
          )
          const v = twin(m, '让位')
          v.receiveShadow = mesh.receiveShadow
          v.renderOrder = 5 + layer
          return v
        })
        const sink = twin(sinking, '退远')
        sink.renderOrder = 7
        glaze.push(sink)
        mesh.parent.add(...glaze)
        veils.push(...glaze)
        list.push({ ...entryOf, sketch, glaze })
      }
      patch(mat, 'solid', '', ` if(nearSolid(${eye})<=.996)discard;`)
    }
  }
  const sight = {
      eye: new T.Vector3(),
      centre: new T.Vector3(),
      right: new T.Vector3(),
      up: new T.Vector3(),
      radius: K * opening.radius,
      foot: 0,
      rim: 0
    },
    box = new T.Box3(),
    ray = new T.Ray(),
    hit = new T.Vector3()
  // Could any part of these bounds lie in the slope? Errs on the large side.
  function within(bounds, matrix, margin) {
    box.copy(bounds).applyMatrix4(matrix).expandByScalar(margin)
    if (box.containsPoint(sight.eye)) return true
    ray.origin.copy(sight.eye)
    ray.direction.subVectors(sight.centre, sight.eye)
    const reach = ray.direction.length()
    ray.direction.normalize()
    return !!ray.intersectBox(box, hit) && hit.distanceTo(sight.eye) < reach
  }
  function update(camera, cat, wide, delta = 1) {
    const { nearAt, nearLens, nearEye } = live,
      at = nearAt.value,
      m = camera.projectionMatrix.elements,
      c = cat.mesh.geometry.boundingSphere.center
    at.set(c.x, c.y, c.z, 1).applyMatrix4(cat.mesh.matrixWorld)
    sight.centre.set(at.x, at.y, at.z)
    at.applyMatrix4(camera.matrixWorldInverse)
    at.w = K * opening.radius
    const k = 1 / Math.max(0.001, at.z * m[11] + m[15])
    // Nothing opens in the overview, where the island is the subject.
    const foot = Math.max(water, cat.display.support * K),
      power = smooth(0.36, 0.06, wide)
    nearLens.value.set(m[11] * k, m[15] * k, power, foot)
    nearEye.value.copy(camera.position)
    const e = camera.matrixWorld.elements
    sight.eye.copy(camera.position)
    sight.right.set(e[0], e[1], e[2])
    sight.up.set(e[4], e[5], e[6])
    sight.foot = foot + 0.3
    const pull = 1 - Math.exp(-opening.pace * delta)
    for (const o of list) {
      const { mesh, sketch, glaze, veil, way, count, grids } = o
      const near = power > 0 && mesh.visible && within(mesh.geometry.boundingBox, mesh.matrixWorld, 4.2 * K)
      let shown = false
      // The rain awnings are the only shapes that change after the build.
      o.age += delta
      if (near && o.version !== mesh.geometry.attributes.position.version && o.age > 0.25) chart(o)
      for (let i = 0; i < count; i++) {
        // The slope in a wall lies ready before its edge gets to the body.
        // Furniture waits until it is really in the way.
        const cover = near ? covering(grids[i], mesh.matrixWorld, sight) : -1,
          goal = Math.max(smooth(0.015, 0.13, cover), way.x < 1 || cover < 0 ? 0 : smooth(0, 0.2, sight.rim))
        veil[i] += (goal - veil[i]) * pull
        if (Math.abs(goal - veil[i]) < 0.002) veil[i] = goal
        shown ||= cover >= 0 || veil[i] > 0
      }
      way.z = +(shown && power > 0 && mesh.visible)
      // The rig fades a whole room when the lens is inside it. The glaze takes
      // that over from the screen door of the wall paint.
      way.w = mesh.material.opacity < 0.999 ? mesh.material.opacity : 1
      const drawn = mesh.visible && (way.z > 0 || way.w < 1)
      if (sketch) sketch.visible = drawn
      for (const g of glaze) g.visible = drawn
    }
  }
  // Tells the foremost glaze from the ones behind it. Only the objects that
  // are giving way are drawn, without light or colour.
  function sort(renderer, camera) {
    if (!list.some(o => o.sketch?.visible)) return
    const size = renderer.getDrawingBufferSize(picture.nearSize.value),
      target = renderer.getRenderTarget()
    if (front.width !== size.x || front.height !== size.y) front.setSize(size.x, size.y)
    for (const o of list) if (o.sketch?.visible) o.mesh.updateWorldMatrix(true, false)
    renderer.setRenderTarget(front)
    renderer.render(outline, camera)
    renderer.setRenderTarget(target)
  }
  // The small scene of outlines is compiled with the rest while loading.
  function enqueue(renderer, camera) {
    const target = renderer.getRenderTarget()
    renderer.setRenderTarget(front)
    try {
      renderer.compile(outline, camera)
    } finally {
      renderer.setRenderTarget(target)
    }
  }
  return { add, update, sort, enqueue, veils, list }
}
