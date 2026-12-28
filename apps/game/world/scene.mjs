import { mobile } from '#game/mobile.mjs'
import { playthings } from '#game/life/playthings.mjs'
import { trackContext } from '#platform/webgl-lifetime.mjs'
import { flourish } from '#game/life/flourish.mjs'
import { companion } from '#game/world/fauna/buddy-skin.mjs'
import { sightLine } from '#game/world/camera/foliage.mjs'
import { cutaway } from '#game/world/camera/cutaway.mjs'
import * as T from '#three/three.module.js'
import { butterflies } from '#game/world/fauna/butterfly.mjs'
import { precipitation } from '#game/world/lighting/precipitation.mjs'
import { grading } from '#game/world/lighting/grading.mjs'
import { avatar } from '#game/character/avatar.mjs'
import { CameraRig } from '#game/world/camera/camera-rig.mjs'
import { atmosphere } from '#game/world/lighting/atmosphere.mjs'
import { nightfall } from '#game/world/lighting/nightfall.mjs'
import { valleyMist } from '#game/world/lighting/valley-mist.mjs'
import { stormLantern } from '#game/world/lighting/storm-lantern.mjs'
import { fireflies } from '#game/world/lighting/fireflies.mjs'
import { handsetProfile, shadowSize } from '#game/world/lighting/quality.mjs'
import { shadeCull, Turns } from '#game/world/systems/turns.mjs'
import { Environment } from './environment.mjs'
import { landUniforms } from '#game/world/lighting/landscape-shader.mjs'
import { sward } from '#game/world/plants/sward.mjs'
import { renderLooks } from '#game/world/systems/weather.mjs'
import { island } from './island.mjs'
import { pickRanges } from './landscape/ground-pick.mjs'
import { meadow } from './biome.mjs'
import { village } from './village.mjs'
import { foreground, manner } from '#game/world/camera/foreground.mjs'
import { bridgeX, bridgeZ, height, inArch, water, smooth } from '#game/world/terrain/terrain.mjs'
import { routeGuide } from '#game/movement/atlas.mjs'
import { underpass } from '#game/world/camera/arch-view.mjs'
import { K, stageDiscs } from '#game/world/terrain/units.mjs'
import { releaseTemplates, v } from '#game/world/landscape/sculpt.mjs'
const PI = Math.PI
const layer = () => new T.Group()
export function shadow(scene, handset = mobile) {
  // It hugs the ground. Every point asks the terrain, so a handset takes fewer.
  const count = handset ? 21 : 33,
    size = 2.34,
    n = count - 1
  const geo = new T.PlaneGeometry(size * 2, size * 2, n, n)
  const pins = Array.from({ length: 4 }, () => new T.Vector3())
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { strength: { value: 0.4 }, pins: { value: pins } },
    vertexShader: `varying vec2 coord;
 void main(){coord=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 coord;uniform float strength;uniform vec3 pins[4];
 void main(){
 float u=length(coord*vec2(1.18,.941))/4.68;
 float shadow=0.;
 for(int i=0;i<4;i++){
  vec2 v=coord-pins[i].xz;
  float d=dot(v,v);
  shadow+=exp(-20.*d)*pins[i].y;
 }
 gl_FragColor=vec4(.126,.105,.132,min(.76,(.47*exp(-57.*u*u)+.56*exp(-21.*u*u)+.81*shadow)*strength));
 }`
  })
  geo.rotateX(-PI * 0.5)
  const mesh = new T.Mesh(geo, mat)
  scene.add(mesh)
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  const a = geo.attributes.position,
    laid = {}
  return (kit, st, s) => {
    const b = kit.s.body
    const y = st.wet ? water : height(s.x, s.z, s.y)
    const elevation = Math.max(0, b.h + (b.override ? s.y - y : 0))
    for (let i = 0; i < 4; i++) {
      const f = b.footStats[i],
        pin = pins[i]
      kit.g.toWorld(pin.set(f.x, f.y, f.z)).sub(kit.g.o)
      pin.y = 1 - smooth(0.02, 0.31, f.y)
    }
    const k = 1 + elevation * 0.125
    mesh.position.set(s.x, y + 0.019, s.z)
    mat.uniforms.strength.value = (0.57 / (1 + 1.56 * elevation)) * (st.wet ? 0.42 : 1)
    // Only the arch layer depends on the height hint. Test it at the bridge
    // centre since the grid can reach the arch while the kitten is outside.
    const below = inArch(bridgeX, bridgeZ, s.y)
    if (s.x === laid.x && s.z === laid.z && y === laid.y && k === laid.k && below === laid.below) return
    laid.x = s.x
    laid.z = s.z
    laid.y = y
    laid.k = k
    laid.below = below
    for (let i = 0; i < count; i++)
      for (let j = 0; j < count; j++) {
        const x = ((j * 2) / n - 1) * k * size,
          z = ((i * 2) / n - 1) * k * size
        a.setXYZ(i * count + j, x, Math.max(water, height(s.x + x, s.z + z, s.y)) - y, z)
      }
    a.needsUpdate = true
  }
}
export async function world(stage, lib, { parallel = true, onStage = () => {} } = {}) {
  // The canvas only ever receives one finished picture, a single triangle over
  // all of it. Multisample only the offscreen 3D scene in grading.mjs.
  // Desktop tools also draw meshes directly here to inspect their materials.
  const renderer = new T.WebGLRenderer({
    antialias: false,
    depth: !mobile,
    alpha: true,
    premultipliedAlpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false
  })
  trackContext(renderer)
  const scene = new T.Scene()
  scene.fog = new T.FogExp2(0xc1d8e8, 0.00551)
  const hemi = new T.HemisphereLight(0xe5f4ff, 0xcaccba, 1.63)
  const sun = new T.DirectionalLight(0xfff1ce, 2.51)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(mobile ? shadowSize(handsetProfile.lighting) : 2048)
  Object.assign(sun.shadow.camera, { near: 1, far: 153, left: -32, right: 32, top: 32, bottom: -32 })
  sun.shadow.normalBias = 0.029
  sun.shadow.bias = -0.00035
  sun.shadow.radius = 3.4
  const sky = new T.DirectionalLight(0xe3f6ff, 0.47)
  sky.position.set(3, 3, -7)
  scene.add(hemi, sun, sun.target, sky)
  const env = new Environment(),
    params = landUniforms(env)
  const rig = new CameraRig(),
    camera = rig.camera,
    grade = grading(renderer, camera)
  const actors = layer(),
    focus = v()
  actors.name = '小院 · 母模坐标'
  actors.scale.setScalar(K)
  actors.updateMatrixWorld()
  const cat = await avatar(actors, lib, {
      parallel,
      friendAt: params.u.friendAt
    }),
    kit = cat.kit
  kit.environment = env
  // Start pose workers before the heavy mesh builds. The terrain supplies
  // the complete obstacle list before either actor can take its first step.
  await onStage('yard')
  const town = village(scene, params.u),
    nearby = foreground(),
    night = nightfall(params.u)
  // Before anything clones or wraps the materials, so every copy keeps it.
  night.dress(scene)
  // Rooms thin out around the line of sight, furniture makes way as a whole.
  nearby.add(town.house.meshes, {
    only: town.house.open,
    way: mesh => (town.house.furniture.includes(mesh) ? manner.piece : manner.mass)
  })
  // The glaze clones have their own program keys. Finish dressing them
  // before the first compile so a later pass does not request them twice.
  night.dress(scene)
  // The driver can start on the courtyard materials while the terrain,
  // caustic textures and flower meshes are being constructed on the CPU.
  await grade.enqueue(scene)
  await onStage('creek')
  const land = island(scene, params.u)
  await onStage('trees')
  const field = meadow(scene, params.u),
    lantern = stormLantern(scene, params.u)
  // The pond carries the streaks of moon and lamps in its own ripples.
  night.dress(land.pond.sheet, { sea: true })
  night.dress(scene)
  // The likeness in the pond holds lit windows without clipping them.
  if (renderer.extensions.has('EXT_color_buffer_float')) land.pond.mirror.rt.texture.type = T.HalfFloatType
  nearby.add([land.shore, ...field.pools.meshes], {
    eye: '(viewMatrix*vec4(p,1.)).xyz',
    carry: 'varying vec3 p;'
  })
  await onStage('meadow')
  kit.d.setObstacles(stageDiscs([...field.solid, ...town.solid, ...land.patio.solid, ...land.mooring.solid]))
  kit.d.trail.readGround = () => {
    const data = document.getElementById('plainGround')
    return data && JSON.parse(data.textContent)
  }
  const atlas = document.getElementById('routeAtlas')
  if (atlas) {
    const plan = routeGuide(kit.d.trail, () => JSON.parse(atlas.textContent))
    kit.d.trail.guide = (a, b) => kit.d.lively && plan(a, b)
  }
  const turf = sward(scene, params.u),
    air = atmosphere(scene, params.u),
    basin = land.basin
  const swarm = butterflies(scene),
    flies = fireflies(scene, params.u),
    mist = valleyMist(renderer, camera, params.u, env, sun)
  grade.mist = mist
  let styleName = '绘本'
  function setStyle(style) {
    if (renderLooks.includes(style)) styleName = style
  }
  releaseTemplates()
  const focusMask = cutaway()
  // On the bridge the camera clears the span geometrically and only the
  // removable foreground dithers. The masonry opens for a kitten on a bank
  // or in open water, never under its paws and never while it is below.
  focusMask.add([land.bridgeMesh.plants, ...land.rails.map(x => x.mesh)], 'rail')
  focusMask.add([land.bridgeMesh.base, land.bridgeMesh.deck], 'stone')
  focusMask.add(land.patio.meshes)
  night.dress(scene)
  await grade.enqueue(scene)
  nearby.enqueue(renderer, camera)
  await onStage('life')
  scene.add(actors)
  const toys = playthings(actors, cat),
    tricks = flourish(actors, cat, params.u)
  const friend = companion(actors, cat, params.u)
  const particles = precipitation(scene, params.u, env, camera, cat.display.headWorld)
  const clearSight = sightLine(field.low, params.u)
  const markBelow = underpass(cat)
  const shade = shadow(actors),
    occlusion = basin.shade
  for (const mesh of [cat.mesh, friend.mesh])
    night.dress(mesh, {
      fur: true,
      at: 'coatPoint',
      normal: 'normalize(nrm)*mat3(viewMatrix)',
      eye: 'normalize(nrm)'
    })
  night.dress(scene)
  // The lamps hang on these walls and fade with them.
  const hosts = [1, 0, 2, 2, 11].map(i => town.house.meshes[i])
  // A tablet has as many pixels as a computer and a phone's share of the power.
  // At the 85% a handset opens with, this leaves at most 0.85 million.
  const pixels = mobile ? 1176000 : 2900000
  let quality = mobile ? handsetProfile.quality / 100 : 1
  function resize(next = quality) {
    quality = next
    const w = stage.clientWidth,
      h = stage.clientHeight
    if (w * h === 0) return
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75, Math.sqrt(pixels / (w * h))) * quality)
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    rig.framePanel(document.getElementById('panel'))
  }
  stage.append(renderer.domElement)
  resize()
  const ray = new T.Raycaster(),
    surfaces = pickRanges(land.pick),
    hits = []
  function rayAt(x, y) {
    const b = renderer.domElement.getBoundingClientRect()
    const u = ((x - b.left) * 2) / b.width - 1,
      v = 1 - ((y - b.top) * 2) / b.height
    const o = ray.ray.origin.set(u, v, -1).unproject(camera)
    ray.ray.direction.set(u, v, 0.61).unproject(camera).sub(o).normalize()
    ray.camera = camera
    return ray
  }
  function landscape(x, y) {
    try {
      const ground = rayAt(x, y).intersectObjects(surfaces, false, hits)[0]
      return ground?.point.multiplyScalar(1 / K)
    } finally {
      hits.length = 0
    }
  }
  // Shadows and the likeness in the pond take turns on a handset. What moves
  // about always casts, only the garden itself is sorted by view.
  const cull = shadeCull(scene, sun, [actors, ...swarm.meshes]),
    turns = mobile && new Turns(renderer, sun, cull)
  let lenses = [camera]
  function draw(delta = 0, force = false, alpha = 1) {
    cat.update(alpha)
    const q = env.life.q
    toys(q, kit.st)
    tricks(q, kit.st)
    town.house.dish.fill(q.helping)
    friend.update(env.buddy)
    const st = kit.st
    rig.follow(kit, delta, force, cat.display)
    rig.hide([...field.trees, ...town.walls], force ? 0.7 : delta, land.rails)
    const wide = rig.wide
    const cut = rig.halo === '透明'
    focus.copy(kit.g.o).multiplyScalar(K)
    const budget = params.u.renderBudget.value
    air.update(env.air, hemi, sun, sky, focus, wide, rig.distance, budget.y)
    occlusion(cut ? 0 : smooth(0.13, 0.85, wide) * smooth(-0.014, 0.143, rig.angle))
    params.u.overlook.value = wide * rig.distance
    const light = cat.skin.uniforms,
      a = env.air
    light.sunRay.value.copy(sun.position).sub(sun.target.position).normalize()
    light.sunTint.value.copy(sun.color)
    light.weather.value.set(a.sun * air.direct, a.rain, a.snow, a.sunset)
    params.sync(
      kit,
      styleName === '绘本' ? 1 : renderLooks.indexOf(styleName),
      light.sunRay.value,
      scene.fog.color,
      air.direct
    )
    flies.update(a, renderer)
    night.update(a, camera, cat, wide, hosts)
    lantern.update(a)
    mist.update(a, scene.fog.color, night.tint, wide, rig.distance, air.direct, cut)
    turf.update(focus, camera, quality, rig.distance)
    field.update(env.air.elapsed, env.air, params.u.focusAt.value, env.canopy)
    swarm.update(env.butterflies, a, camera)
    land.mooring.update(a.elapsed, a, env.koi, (x, z) => K * env.waves.read(x / K, z / K), env.motion)
    shade(kit, st, cat.display.centre)
    town.update(env.air, env.motion)
    clearSight(camera, cat.mesh)
    focusMask.update(camera, cat, wide, force ? Infinity : delta)
    nearby.update(camera, cat, wide, force ? 0.7 : delta)
    const skyFx = particles(quality),
      // The ring and the line of a throw are drawn for the player alone.
      { preview } = actors.userData.offers
    markBelow(camera, false)
    if (turns) turns.next(focus, force)
    if (!turns || turns.pond) {
      const { calls } = land.pond
      night.mirror(true)
      land.pond.update(renderer, camera, quality, [
        turf.levels[2],
        ...skyFx,
        ...nearby.veils,
        ...(preview ? [preview] : [])
      ])
      night.mirror(false)
      // The likeness shows shadows too, some of them from beside the picture.
      lenses = land.pond.calls > calls ? [camera, land.pond.mirror.cam] : [camera]
    }
    markBelow(camera, !cut && !this?.photo)
    nearby.sort(renderer, camera)
    const head = this?.depthOfField ? cat.display.headWorld : null
    const paint = () => grade(scene, renderLooks.indexOf(styleName), env.air, quality, cut, head)
    if (turns) turns.paint(lenses, paint)
    // The exhibition camera already sees the whole garden.
    else if (wide === 1 || !renderer.shadowMap.autoUpdate) paint()
    else cull.paint(lenses, paint)
  }
  return {
    prepare(onProgress) {
      mist.enqueue()
      return grade.prepare(scene, onProgress)
    },
    turns,
    night,
    mist,
    flies,
    sun,
    unit: K,
    actors,
    friend,
    env,
    params,
    turf,
    swarm,
    basin,
    setStyle,
    get styleName() {
      return styleName
    },
    rig,
    scene,
    cat,
    kit,
    camera,
    renderer,
    land,
    field,
    town,
    nearby,
    draw,
    rayAt,
    landscape,
    resize
  }
}
