import { query as $, all as $$, pressed } from '#platform/dom.mjs'
import { trackContext } from '#platform/webgl-lifetime.mjs'
import { preparePreview } from '#platform/preview-programs.mjs'
import { select } from './editor/widgets.mjs'
import { loadKitten } from '#character/mesh/load.mjs'
import * as THREE from '#three/three.module.js'
import { WorldCat } from '#character/physics/world-cat.mjs'
import { triangleBinding } from '#character/interaction/grip.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { updateGeometry } from '#character/mesh/normals.mjs'
const icons = {
  lift: '<path d="M12 14V2M7 7l5-5 5 5M3 13v5l9 4 9-4v-5M3 13l4-2M21 13l-4-2M3 13l9 4 9-4M12 17v5"/>',
  play: '<path d="M7 4v16l13-8Z" fill="currentColor"/>',
  pause: '<path d="M7 5h3v14H7zm7 0h3v14h-3z" fill="currentColor"/>',
  prev: '<path d="M6 5v14M18 5l-9 7 9 7Z"/>',
  next: '<path d="M18 5v14M6 5l9 7-9 7Z"/>',
  loop: '<path d="m15 2 4 4-4 4M4 11V9q0-3 3-3h12m-10 16-4-4 4-4m11-1v2q0 3-3 3H5"/>',
  key: '<path d="M12 2 22 12 12 22 2 12Z M12 8v8m-4-4h8"/>',
  pin: '<path d="M3 12h18m-9-9v18M6 9l-3 3 3 3m12 0 3-3-3-3M9 6l3-3 3 3m-6 12 3 3 3-3"/>',
  folder: '<path d="M3 18V5h6l2 3h10v3M3 19l3-8h16l-3 8H3Z"/>',
  save: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  undo: '<path d="M9 5 3 11l6 6M4 11h10q7 0 7 8"/>',
  redo: '<path d="m15 5 6 6-6 6m5-6H10q-7 0-7 8"/>',
  trash: '<path d="M4 7h16m-11 0V4h6v3M6 7l1 14h10l1-14M10 10v8m4-8v8"/>',
  handles:
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/><circle cx="12" cy="12" r="8"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3h.01"/>',
  expand: '<path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M5 16H4V3h11v2"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  clay: '<circle cx="12" cy="12" r="9"/><path d="M6.4 11.3A6 6 0 0 1 12 6.1m-2 14 9-9m-4 9 5-5"/>',
  panels: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M8.7 4v16m6.6-16v16"/>',
  ear: '<path d="M6.8 14C3.5 9.2 5.8 3 11.5 3c7.4 0 8.9 7 4.4 11.7-2.6 2.6-1.7 6.1-5.8 6.1A3.3 3.3 0 0 1 7 18m2.2-7.6c-1-2.8 2.1-5 4.1-3.1 2 1.8.3 4.1-1.2 5.8M21 4l-1.3 1.5M21 9h1"/>',
  belly:
    '<path d="M10 3c-4 .7-6.3 4.5-6.3 9S6 20.6 10 21m5-18c3.2.8 5.3 4.2 5.3 9s-2.1 8.2-5.3 9M1 12h8m-3-3 3 3-3 3m17-3h-8m3-3-3 3 3 3"/>',
  cat: '<path d="M3 13C1 5 2 2.5 3.5 3l5.7 2.7a11 11 0 015.6 0L20.5 3C22 2.5 23 5 21 13c0 11-18 11-18 0Z"/><path d="M9 11v2m6-2v2"/>',
  net: '<path d="m12 2 9 5v10l-9 5-9-5V7Zm-9 5 9 5 9-5m-9 5v10M7.5 4.5l9 5v10m0-15-9 5v10M3 12l9 5 9-5"/>',
  cells:
    '<circle cx="12" cy="4" r="2.5"/><circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="18" r="2.5"/><circle cx="11" cy="13" r="2"/><path d="m11 6-5 10m7-10 5 10M8 18h8m-3-4 4 3m-5-6V7m-3 7-2 2"/>',
  reset: '<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6"/>',
  split: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M12 4v16M7 10l-2 2 2 2m10-4 2 2-2 2"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  spin: '<path d="M9 7c-4 .7-7 2.5-7 5s4.5 5.4 10 5.4S22 15 22 12c0-2.4-2.2-4.1-7-5M17.5 4 14 7l3 3.5"/>',
  hand: '<path d="M8.5 13V4a1.7 1.7 0 0 1 3.4 0v6-2a1.6 1.6 0 0 1 3.2 0v2a1.55 1.55 0 1 1 3.1 0v1a1.55 1.55 0 1 1 3.1 0v4.5a6.2 6.2 0 0 1-6 6.5H13a6.5 6.5 0 0 1-5-2l-5-6c-1.4-1.9.5-3.7 2.2-2.5l3.3 2.6Z"/><path d="M3.5 2v6M1 5.5l2.5 2.7L6 5.5"/>',
  tail: '<path d="M4 20c6-6-3-17 8-18 8-.7 10 10 4 10.5-3.5.3-2.1-4.1-4-4.1-3 .6 3 10.1-3 13.6Z"/><path d="M16 17s2 0 3-2m-2 6s4-1 5-4"/>'
}
export const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24">' + icons[name] + '</svg>'
for (const item of $$('i[data-icon]'))
  item.outerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24">' + icons[item.dataset.icon] + '</svg>'

const s = $('#stage'),
  V = THREE.Vector3,
  BA = THREE.BufferAttribute
import { occluders, vertexLight } from '#character/render/shade.mjs'
import { faceMaterial, faceShader } from '#character/render/face.mjs'
export async function mount() {
  const { source, K, meshGeo, posAttr, pos, rest, error } = await loadKitten()
  const rig = new Rig(K, source.skeleton.boneInverses, source.skeleton),
    sim = new WorldCat(rig, rest)
  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance'
  })
  trackContext(renderer, () => {
    dirty = true
  })
  renderer.autoClear = false
  s.appendChild(renderer.domElement)
  const scene = new THREE.Scene()
  const facial = faceMaterial(meshGeo, rest)
  const ambient = occluders(K)
  const skin = new THREE.ShaderMaterial({
    uniforms: {
      ...facial.uniforms,
      balls: { value: ambient.balls },
      albedo: { value: source.material.map },
      mode: { value: 0 }
    },
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    vertexShader: `
 ${vertexLight}
 attribute float cavity;
 attribute vec3 materialPoint;
 varying vec3 bindFace;
 varying float occ,contactAO;
 varying vec2 tc;
 varying vec3 nrm,p;
 void main(){
   contactAO=shade(position,normal);
   bindFace=materialPoint;tc=uv;occ=cavity;nrm=normalMatrix*normal;p=position;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`,
    fragmentShader: `
 uniform sampler2D albedo;
 uniform int mode;
 varying float occ,contactAO;
 varying vec2 tc;
 varying vec3 nrm,p;
 ${faceShader}
 float light(vec3 n,vec3 l,float k){return pow(max(0.,dot(n,normalize(l))),k);}
 void main(){
   vec3 n=normalize(nrm);
   float rim=pow(max(0.,1.-n.z),2.);
   float key=light(n,vec3(-.7,.73,.55),1.);
   float mainBox=light(n,vec3(-.68,.49,.72),9.);
   float bounce=light(n,vec3(-.8,-.32,.39),4.);
   float top=light(n,vec3(-.1,1.,.19),6.);
   float side=light(n,vec3(.84,.38,.25),5.);
   float back=light(n,vec3(.1,-.74,.5),3.5);
   float ambiance=(1.-.64*pow(max(0.,occ),.8))*(1.-.91*contactAO);
   float foot=.72+.28*smoothstep(0.,.093,p.y);
   vec3 base=pow(max(texture2D(albedo,tc).rgb,vec3(0.)),vec3(.454545));
   if(mode==0)base=faceColor(base);
   float ink=1.-smoothstep(.09,.69,base.g);
   vec3 highlight=vec3(.93,.969,1.)*(.228*mainBox+.134*top+.087*bounce)
                +vec3(.998,.968,.92)*(.164*side+.052*back+.041*rim);
   vec3 c=base*(.895+.107*key+.088*n.y+.012*rim)+highlight*(.228+.757*ink);
   c*=1.-ink*.14*(1.-key);
   c+=ink*vec3(.009,.014,.016)*(.65+.66*key);
   if(mode==1)c=vec3(.77,.755,.725)*(.795+.238*key+.128*n.y)+.69*highlight;
   if(mode==2)c=vec3(.677,.764,.67)*(.815+.265*key+.10*n.y)+highlight*.47;
   gl_FragColor=vec4(c*ambiance*foot,1.);
 }`
  })
  const mesh = new THREE.Mesh(meshGeo, skin)
  mesh.frustumCulled = false
  scene.add(mesh)
  const data = { kind: sim.kind, edges: sim.data.edges, control: K.quads.flat() }
  const wires = new THREE.BufferGeometry()
  wires.setAttribute('position', posAttr)
  let lineIDs = []
  for (let i = 0; i < data.control.length; i += 4)
    for (let k = 0; k < 4; k++) {
      const a = data.control[i + k],
        b = data.control[i + ((k + 1) % 4)]
      if (a < b) lineIDs.push(a, b)
    }
  let pairList = []
  for (let i = 0; i < lineIDs.length; i += 2) pairList.push([lineIDs[i], lineIDs[i + 1]])
  pairList.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const count = data.control.length / 4 + 2
  wires.setIndex(pairList.flatMap(([a, b], i) => [a, count + i, count + i, b]))
  const cage = new THREE.LineSegments(
    wires,
    new THREE.LineBasicMaterial({ color: 0x162a20, transparent: true, opacity: 0.6 })
  )
  cage.frustumCulled = false
  cage.visible = false
  scene.add(cage)
  const nodes = new THREE.BufferGeometry(),
    springs = new THREE.BufferGeometry()
  const nodeAttr = new BA(sim.p.slice(), 3).setUsage(THREE.DynamicDrawUsage)
  nodes.setAttribute('position', nodeAttr)
  springs.setAttribute('position', nodeAttr)
  springs.setIndex(new BA(data.edges, 1))
  const colors = [
    [0.18, 0.31, 0.32],
    [0.11, 0.2, 0.2],
    [0.52, 0.75, 0.21],
    [0.52, 0.75, 0.21],
    [0.96, 0.39, 0.21],
    [0.2, 0.53, 0.68]
  ]
  nodes.setAttribute(
    'color',
    new BA(new Float32Array(Array.from(data.kind, k => colors[Math.min(5, k)]).flat()), 3)
  )
  const dotMaterial = new THREE.PointsMaterial({ size: 5.3, vertexColors: true, sizeAttenuation: false })
  dotMaterial.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <clipping_planes_fragment>',
      'if(length(gl_PointCoord-vec2(.5))>.49) discard;'
    )
  }
  const dots = new THREE.Points(nodes, dotMaterial)
  const lines = new THREE.LineSegments(
    springs,
    new THREE.LineBasicMaterial({ color: 0x374a31, transparent: true, opacity: 0.178, depthWrite: false })
  )
  for (let o of [dots, lines]) {
    o.visible = false
    o.frustumCulled = false
    scene.add(o)
  }
  // Shadow footprint is recomputed from the belly, tail, and all four paws.
  const centers = Array.from({ length: 7 }, () => new THREE.Vector3())
  const shade = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { contact: { value: centers }, slope: { value: new THREE.Vector2(0, 0) } },
    vertexShader: `varying vec2 plane;uniform vec2 slope;
 void main(){
  plane=(modelMatrix*vec4(position,1.)).xz;
  vec4 q=modelViewMatrix*vec4(position,1.);
  q.y-=dot(position.xz+vec2(0.,.31),slope);
  gl_Position=projectionMatrix*q;gl_Position.z=.9999*gl_Position.w;
 }`,
    fragmentShader: `varying vec2 plane;uniform vec3 contact[7];uniform vec2 facing;
 void main(){
   vec3 torso=contact[0];vec2 b=(plane-torso.xz)*vec2(1.,.83);
   float a=.156*exp(-2.38*dot(b,b)-1.2*max(torso.y-.28,0.));
   a+=.118*exp(-1.05*dot(b,b)/(1.+.53*torso.y)-.82*max(torso.y-.6,0.));
   for(int j=1;j<=5;j++){
      vec2 q=plane-contact[j].xz;
      float y=max(contact[j].y,0.);
      float width=(j==5?.16:.225)+.5*y;
      float r2=dot(q,q)/(width*width);
      a+=(.49*exp(-r2)+.245*exp(-.28*r2))*exp(-6.2*y);
   }
   vec2 z=plane-contact[6].xz;
   float y=max(0.,contact[6].y);
   float d=dot(z,z);
   a+=exp(-3.6*y)*(.58*exp(-4.7*d)+.18*exp(-1.9*d));
   a+=.082*exp(-1.7*d-.88*y);
   gl_FragColor=vec4(.085,.070,.10,1.-exp(-a));
 }`
  })
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(18, 18).rotateX(-Math.PI / 2), shade)
  ground.position.y = -0.003
  ground.renderOrder = -1
  scene.add(ground)
  const groupIDs = [0, 5, 6, 7, 8, 4, 1].map(k =>
    Array.from(data.kind, (n, i) => (n === k ? i : -1)).filter(i => i >= 0)
  )
  function shadow() {
    ground.position.x = rig.p['travel.side']
    ground.position.z = rig.p['travel.forward']
    groupIDs.forEach((ids, gi) => {
      let c = centers[gi]
      c.set(0, 0, 0)
      let y = 99,
        count = 0
      for (const id of ids) y = Math.min(y, nodeAttr.array[id * 3 + 1])
      for (const id of ids) {
        let k = 3 * id
        if (gi > 0 && gi !== 5 && nodeAttr.array[k + 1] > y + 0.145) continue
        c.x += nodeAttr.array[k]
        c.y += nodeAttr.array[k + 1]
        c.z += nodeAttr.array[k + 2]
        count++
      }
      c.multiplyScalar(1 / count)
      if (gi > 0) c.y = y
    })
  }

  function deform() {
    const t0 = performance.now()
    sim.skin(pos)
    posAttr.needsUpdate = true
    facial.set(rig.p, pos)
    ambient.update(pos, rig.p)
    for (let i = 0; i < sim.p.length; i++) nodeAttr.array[i] = sim.goal[i] + sim.off[i] * sim.mix
    nodeAttr.needsUpdate = true
    timing.skin = performance.now() - t0
    const t1 = performance.now()
    updateGeometry(meshGeo)
    timing.normals = performance.now() - t1
    const t2 = performance.now()
    shadow()
    timing.shadow = performance.now() - t2
    dirty = true
  }

  // All cameras render the same deformed position buffer.
  const pan = new V(),
    timing = {}
  const cameras = Array.from({ length: 3 }, () => new THREE.OrthographicCamera(-2, 2, 2, -2, 0.01, 60))
  const prepared = preparePreview(renderer, scene, cameras[0], mesh, ground)
  const angles = {
    home: [-43, 9],
    front: [0, 0],
    side: [90, 0],
    back: [180, 0],
    top: [0, 89.99],
    under: [-8, -74]
  }
  let inspect = false,
    yaw = -43,
    elev = 9,
    zoom = 1,
    toYaw = yaw,
    toElev = elev,
    toZoom = 1,
    view = 'home'
  let gate = null,
    locked = false
  let lifting = false,
    fit = 0,
    desiredFit = 0,
    follow = new V()
  let mode = 'skin',
    triple = false,
    spin = false,
    dirty = true,
    w = 1,
    h = 1,
    stack = false,
    frames = []

  const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches
  const radians = Math.PI / 180,
    clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi))

  function resize() {
    w = s.clientWidth || 1
    h = s.clientHeight || 1
    stack = w < 540 && h > w
    $('#labels').classList.toggle('stack', stack)
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2.25, 2770 / Math.max(w, h)))
    renderer.setSize(w, h, false)
    dirty = true
  }
  function paint() {
    renderer.setScissorTest(false)
    renderer.setViewport(0, 0, w, h)
    renderer.clear()
    renderer.setScissorTest(true)
    frames = []
    const P = rig.p,
      shot = !!gate
    const layout = triple
      ? [
          [0, 0],
          [90, 0],
          [180, 0]
        ]
      : [[yaw + (shot ? P['shot.turn'] : 0), clamp(elev + (shot ? P['shot.tilt'] : 0), -89.99, 89.99)]]
    for (let i = 0; i < layout.length; i++) {
      const [az, el] = layout[i],
        y = az * radians,
        e = el * radians
      const W = triple && !stack ? w / 3 : w,
        H = triple && stack ? h / 3 : h
      const left = triple && !stack ? i * W : 0,
        top = triple && stack ? i * H : 0
      const c = new V(0, 1.28, -0.17 - 0.17 * Math.pow(Math.sin(y), 2))
      const ext = fit * (1 - 0.82 * Math.abs(Math.sin(e)) ** 3)
      const gateH = gate ? Math.min(H, W / gate.aspect) : 0
      const span = gate ? (gate.span * 100) / P['shot.scale'] : 0
      const unit = gate
        ? gateH / span
        : Math.min(
            W / ((triple ? 3.22 : W / H < 1.13 ? 3.64 : 3.15) + fit * 0.54),
            Math.max(1, H - (triple && !stack ? 41 : 0)) / ((triple ? 3.19 : 3.18) + 1.53 * ext)
          ) * zoom
      let halfX = W / 2 / unit,
        halfY = H / 2 / unit
      let off = triple && !stack ? -9 / unit : 0
      if (!triple && !gate) {
        // Fit from the unpressed surface. Keeping this independent of the
        // live body stops the camera from zooming every time a paw moves.
        let low = 1e5,
          high = -1e5
        const a = -Math.sin(y) * Math.sin(e),
          b = Math.cos(e),
          d = -Math.cos(y) * Math.sin(e)
        for (let j = 0; j < rest.length; j += 12) {
          const v = a * rest[j] + b * (rest[j + 1] - c.y) + d * (rest[j + 2] - c.z)
          low = Math.min(low, v)
          high = Math.max(high, v)
        }
        off = (high + low) * 0.5 - 5 / unit
      }
      if (gate) {
        const dx = (gate.dx + P['shot.x']) * 0.01 * span * gate.aspect,
          dy = (gate.dy + P['shot.y']) * 0.01 * span
        c.set(0, 1.28, -0.21)
        c.x -= dx * Math.cos(y) + dy * Math.sin(y) * Math.sin(e)
        c.z += dx * Math.sin(y) - dy * Math.cos(y) * Math.sin(e)
        c.y += dy * Math.cos(e)
        off = 0
      } else {
        c.y += 0.696 * ext
        c.add(pan).add(follow)
      }
      c.x += P['travel.side']
      c.z += P['travel.forward']
      if (gate && !locked && gate.safe) c.add(follow)
      // Keep reference calibration unchanged while tracing. For the audience,
      // leave a fixed band for the leap and pan only in the soft edge zone.
      // There is no lens pumping when a limb unfolds.
      if (
        (gate && !locked && gate.safe) ||
        (!gate && fit > 0.01 && (inspect || (zoom <= 1.002 && !pan.lengthSq())))
      ) {
        const sx = Math.cos(y),
          sz = -Math.sin(y),
          ux = sz * Math.sin(e),
          uz = -sx * Math.sin(e),
          uy = Math.cos(e)
        if (gate) c.y += gate.room
        let l = 1e3,
          r = -1e3,
          b = 1e3,
          t = -1e3
        for (let j = 0; j < pos.length; j += 9) {
          const x = pos[j] - c.x,
            z = pos[j + 2] - c.z,
            X = sx * x + sz * z,
            Y = ux * x + uy * (pos[j + 1] - c.y) + uz * z - off
          l = Math.min(l, X)
          r = Math.max(r, X)
          b = Math.min(b, Y)
          t = Math.max(t, Y)
        }
        const band = Math.min(0.22, halfX * 0.12, halfY * 0.12)
        const ramp = v => (v <= -band ? 0 : v >= band ? v : (v + band) ** 2 / (4 * band))
        const dx = ramp(r - halfX + 0.12) - ramp(-halfX + 0.12 - l),
          dy = ramp(t - halfY + 0.13) - ramp(-halfY + 0.13 - b)
        c.x += dx * sx + dy * ux
        c.y += dy * uy
        c.z += dx * sz + dy * uz
        // Rare narrow split panels and a tight source camera need more span.
        const margin = Math.max(
          1,
          (Math.max(r - dx, dx - l) + 0.081) / halfX,
          (Math.max(t - dy, dy - b) + 0.081) / halfY
        )
        halfX *= margin
        halfY *= margin
      }
      const cam = cameras[i]
      cam.left = -halfX
      cam.right = halfX
      cam.top = halfY + off
      cam.bottom = -halfY + off
      cam.position
        .set(Math.sin(y) * Math.cos(e), Math.sin(e), Math.cos(y) * Math.cos(e))
        .multiplyScalar(9)
        .add(c)
      cam.lookAt(c)
      cam.updateProjectionMatrix()
      cam.updateMatrixWorld()
      frames.push({ left, top, W, H, cam, unit: W / (2 * halfX) })
      dots.material.size = clamp(unit * 0.028, 2.3, 6.3)
      ground.visible = el >= -0.5
      shade.uniforms.slope.value
        .set(Math.sin(y), Math.cos(y))
        .multiplyScalar(Math.max(0, 0.076 - Math.sin(e)))
      renderer.setViewport(left, h - top - H, W, H)
      renderer.setScissor(left, h - top - H, W, H)
      renderer.render(scene, cam)
    }
    renderer.setScissorTest(false)
  }
  function auto(v) {
    if (locked && v) return
    if (v) gate = null
    spin = v
    pressed($('#spin'), v)
    if (v) {
      view = ''
      select('view', '')
    }
  }
  function setMode(m) {
    mode = m
    select('mode', m)
    mesh.visible = m !== 'nodes'
    cage.visible = m === 'wire'
    dots.visible = lines.visible = m === 'nodes'
    skin.uniforms.mode.value = m === 'skin' ? 0 : m === 'clay' ? 1 : 2
    dirty = true
  }
  function split(v) {
    if (locked) return
    gate = null
    triple = v
    auto(false)
    pressed($('#triple'), v)
    document.body.classList.toggle('split', v)
    $('#labels').hidden = !v
    inspect = false
    pan.set(0, 0, 0)
    $('#labels').classList.toggle('stack', stack)
    zoom = toZoom = 1
    select('view', v ? '' : view)
    resize()
  }
  function orient(key, instant = false) {
    if (locked) return
    gate = null
    if (triple) split(false)
    inspect = false
    pan.set(0, 0, 0)
    auto(false)
    view = key
    select('view', key)
    const [a, b] = angles[key]
    toYaw = yaw + ((((a - yaw) % 360) + 540) % 360) - 180
    toElev = b
    toZoom = 1
    if (instant || reduced) {
      yaw = toYaw
      elev = b
      zoom = 1
    }
    dirty = true
  }
  function scale(f) {
    if (locked) return
    gate = null
    toZoom = clamp(toZoom * f, 0.53, 2.33)
    dirty = true
  }

  const ray = new THREE.Raycaster()
  const boundary = [...new Set(K.boundary.flat())]
  function pick(frame, x, y) {
    const { left, top, W, H, cam } = frame
    ray.setFromCamera(new THREE.Vector2(((x - left) * 2) / W - 1, 1 - ((y - top) * 2) / H), cam)
    const hit = ray.intersectObject(mesh)[0]
    if (!hit) return
    const { point } = hit
    let best = Infinity,
      id
    for (const i of boundary) {
      const d =
        (point.x - sim.p[i * 3]) ** 2 + (point.y - sim.p[i * 3 + 1]) ** 2 + (point.z - sim.p[i * 3 + 2]) ** 2
      if (d < best) {
        best = d
        id = i
      }
    }
    return { id, hit, binding: triangleBinding(hit, pos) }
  }
  function liftView(on) {
    lifting = on
    desiredFit = +on
    dirty = true
  }
  function draw(dt, repaint = false) {
    const body = sim.body
    desiredFit = +(lifting || body.h > 0.04 || body.carry || rig.p['touch.body'] > 0)
    const blend = reduced ? 1 : 1 - Math.exp(-dt * 12)
    if (fit !== desiredFit) {
      fit += (desiredFit - fit) * blend
      if (Math.abs(desiredFit - fit) < 0.001) fit = desiredFit
      dirty = true
    }
    // Keep a newly landed cat where it landed. Only pan if it would leave frame.
    const room = (fit ? 0.62 : 0.19) / zoom
    for (const a of ['x', 'z']) {
      const target = body.offset[a] - clamp(body.offset[a], -room, room)
      if (Math.abs(target - follow[a]) > 0.0001) {
        follow[a] += (target - follow[a]) * (body.carry ? 0.7 * blend : blend)
        dirty = true
      } else if (target !== follow[a]) {
        follow[a] = target
        dirty = true
      }
    }
    if (spin) {
      toYaw = yaw += dt * 23
      dirty = true
    }
    if (Math.abs(yaw - toYaw) + Math.abs(elev - toElev) + Math.abs(zoom - toZoom) > 0) {
      let k = 1 - Math.exp(-dt * 18)
      yaw += k * (toYaw - yaw)
      elev += k * (toElev - elev)
      zoom += k * (toZoom - zoom)
      if (Math.abs(yaw - toYaw) < 0.015) yaw = toYaw
      if (Math.abs(elev - toElev) < 0.015) elev = toElev
      if (Math.abs(zoom - toZoom) < 0.0005) zoom = toZoom
      dirty = true
    }
    if (!dirty && !repaint) return false
    const now = performance.now()
    paint()
    timing.draw = performance.now() - now
    dirty = false
    return true
  }
  function orbit(a, b) {
    if (locked) return
    gate = null
    yaw = toYaw = a
    elev = toElev = clamp(b, -89.99, 89.99)
    view = ''
    select('view', '')
    dirty = true
  }
  function camera() {
    return {
      yaw,
      elev,
      zoom,
      view,
      triple,
      spin,
      pan: pan.toArray(),
      ...(inspect ? { inspect } : {}),
      ...(gate ? { gate: { ...gate } } : {})
    }
  }
  function restore(c) {
    locked = false
    gate = null
    if (!c || ![c.yaw, c.elevation ?? c.elev, c.zoom].every(Number.isFinite)) return orient('home', true)
    split(!!c.triple)
    orbit(c.yaw, c.elevation ?? c.elev)
    inspect = !!c.inspect
    zoom = toZoom = clamp(c.zoom, 0.48, 2.4)
    if (c.view && Object.hasOwn(angles, c.view)) view = c.view
    if (Array.isArray(c.pan) && c.pan.length === 3 && c.pan.every(Number.isFinite)) pan.fromArray(c.pan)
    select('view', triple ? '' : view)
    auto(Boolean(c.spin) && !triple)
    if (c.gate && !triple) calibrate({ ...c.gate, yaw, elev }, false)
  }
  function calibrate(g, lock = true) {
    locked = false
    if (!g) {
      gate = null
      dirty = true
      return
    }
    split(false)
    orbit(g.yaw, g.elev)
    gate = {
      aspect: clamp(g.aspect || 0.756, 0.1, 6),
      span: clamp(g.span || 4.8, 1.1, 16),
      dx: clamp(g.dx || 0, -200, 200),
      dy: clamp(g.dy || 0, -200, 200),
      safe: !lock && g.safe !== false,
      room: clamp(g.room ?? 0.0, -1, 2)
    }
    locked = lock
    dirty = true
  }
  function movePan(val) {
    if (locked) return
    gate = null
    inspect = false
    pan.copy(val)
    dirty = true
  }
  for (const b of $$('button[data-mode]')) b.onclick = () => setMode(b.dataset.mode)
  for (const b of $$('button[data-view]')) b.onclick = () => orient(b.dataset.view)
  $('#triple').onclick = () => split(!triple)
  $('#spin').onclick = () => {
    if (triple) split(false)
    auto(!spin)
  }
  $('#out').onclick = () => scale(1 / 1.16)
  $('#in').onclick = () => scale(1.16)
  new ResizeObserver(resize).observe(s)
  resize()
  orient('home', true)
  setMode('skin')
  return {
    prepared,
    rig,
    sim,
    K,
    pos,
    rest,
    error,
    timing,
    draw,
    pick,
    liftView,
    auto,
    orbit,
    scale,
    setMode,
    movePan,
    orient,
    camera,
    restore,
    split,
    calibrate,
    deform,
    resize,
    get locked() {
      return locked
    },
    get frames() {
      return frames
    },
    get mode() {
      return mode
    }
  }
}
