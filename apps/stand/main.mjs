import { mountLanguage } from '#platform/language.mjs'
import { translateStand } from './english.mjs'
import { query as $, all as $$ } from '#platform/dom.mjs'
import { trackContext } from '#platform/webgl-lifetime.mjs'
import { preparePreview } from '#platform/preview-programs.mjs'
import { loadKitten } from '#character/mesh/load.mjs'
import { DT } from '#core/time.mjs'
import * as THREE from '#three/three.module.js'
import { SoftCat } from '#character/physics/xpbd.mjs'
const icons = {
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
for (const item of $$('i[data-icon]'))
  item.outerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24">' + icons[item.dataset.icon] + '</svg>'

const s = $('#stage'),
  V = THREE.Vector3,
  BA = THREE.BufferAttribute
async function start() {
  const { source, K, meshGeo, posAttr, pos, rest, error } = await loadKitten()
  const sim = new SoftCat(K, rest)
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
  const skin = new THREE.ShaderMaterial({
    uniforms: { albedo: { value: source.material.map }, mode: { value: 0 } },
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    vertexShader: `
 attribute float cavity;
 varying float occ;
 varying vec2 tc;
 varying vec3 nrm,p;
 void main(){
   tc=uv;occ=cavity;nrm=normalMatrix*normal;p=position;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`,
    fragmentShader: `
 uniform sampler2D albedo;
 uniform int mode;
 varying float occ;
 varying vec2 tc;
 varying vec3 nrm,p;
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
   float ambiance=1.-.87*pow(max(0.,occ),.8);
   float foot=.72+.28*smoothstep(0.,.093,p.y);
   vec3 base=pow(max(texture2D(albedo,tc).rgb,vec3(0.)),vec3(.454545));
   float ink=1.-smoothstep(.09,.69,base.g);
   vec3 highlight=vec3(.93,.969,1.)*(.228*mainBox+.134*top+.087*bounce)
                +vec3(.998,.968,.92)*(.164*side+.052*back+.041*rim);
   vec3 c=base*(.89+.109*key+.054*n.y+.012*rim)+highlight*(.21+.78*ink);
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
  const nodeAttr = new BA(sim.p, 3).setUsage(THREE.DynamicDrawUsage)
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
  const centers = Array.from({ length: 6 }, () => new THREE.Vector3())
  const shade = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { contact: { value: centers }, slope: { value: new THREE.Vector2(0, 0) } },
    vertexShader: `varying vec2 plane;uniform vec2 slope;
 void main(){
  plane=position.xz;
  vec4 q=modelViewMatrix*vec4(position,1.);
  q.y-=dot(plane+vec2(0.,.31),slope);
  gl_Position=projectionMatrix*q;gl_Position.z=.9999*gl_Position.w;
 }`,
    fragmentShader: `varying vec2 plane;uniform vec3 contact[6];uniform vec2 facing;
 void main(){
   vec3 torso=contact[0];vec2 b=(plane-torso.xz)*vec2(1.,.83);
   float a=.156*exp(-2.38*dot(b,b)-1.2*max(torso.y-.28,0.));
   a+=.118*exp(-1.05*dot(b,b));
   for(int j=1;j<=5;j++){
      vec2 q=plane-contact[j].xz;
      float y=max(contact[j].y,0.);
      float width=(j==5?.16:.225)+.5*y;
      float r2=dot(q,q)/(width*width);
      a+=(.49*exp(-r2)+.245*exp(-.28*r2))*exp(-6.2*y);
   }
   gl_FragColor=vec4(.085,.070,.10,1.-exp(-a));
 }`
  })
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(18, 18).rotateX(-Math.PI / 2), shade)
  ground.position.y = -0.003
  ground.renderOrder = -1
  scene.add(ground)
  const groupIDs = [0, 5, 6, 7, 8, 4].map(k =>
    Array.from(data.kind, (n, i) => (n === k ? i : -1)).filter(i => i >= 0)
  )
  function shadow() {
    groupIDs.forEach((ids, gi) => {
      let c = centers[gi]
      c.set(0, 0, 0)
      let y = 99,
        count = 0
      for (const id of ids) y = Math.min(y, sim.p[id * 3 + 1])
      for (const id of ids) {
        let k = 3 * id
        if (gi > 0 && gi < 5 && sim.p[k + 1] > y + 0.145) continue
        c.x += sim.p[k]
        c.y += sim.p[k + 1]
        c.z += sim.p[k + 2]
        count++
      }
      c.multiplyScalar(1 / count)
      if (gi > 0) c.y = y
    })
  }

  function deform() {
    sim.skin(pos)
    posAttr.needsUpdate = true
    nodeAttr.needsUpdate = true
    meshGeo.computeVertexNormals()
    meshGeo.computeBoundingSphere()
    shadow()
  }

  // All cameras render the same deformed position buffer.
  const cameras = Array.from({ length: 3 }, () => new THREE.OrthographicCamera(-2, 2, 2, -2, 0.01, 60))
  const prepared = preparePreview(renderer, scene, cameras[0], mesh, ground)
  const angles = { home: [-32, 6], front: [0, 0], side: [90, 0], back: [180, 0], top: [-14, 64] }
  let yaw = -32,
    elev = 6,
    zoom = 1,
    toYaw = yaw,
    toElev = elev,
    toZoom = 1,
    view = 'home'
  let mode = 'skin',
    triple = false,
    spin = false,
    dirty = true,
    w = 1,
    h = 1,
    stack = false,
    frames = []
  let demo = null,
    drag = null,
    pinch = null
  const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches
  const radians = Math.PI / 180,
    clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi))
  const flag = (el, value) => el.setAttribute('aria-pressed', String(!!value))
  const select = (name, val) => $$('button[data-' + name + ']').forEach(b => flag(b, b.dataset[name] === val))
  const mark = $('#marker')
  function resize() {
    w = s.clientWidth || 1
    h = s.clientHeight || 1
    stack = matchMedia('(max-width:540px) and (orientation:portrait)').matches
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
    const layout = triple
      ? [
          [0, 0],
          [90, 0],
          [180, 0]
        ]
      : [[yaw, elev]]
    for (let i = 0; i < layout.length; i++) {
      const [az, el] = layout[i],
        y = az * radians,
        e = el * radians
      const W = triple && !stack ? w / 3 : w,
        H = triple && stack ? h / 3 : h
      const left = triple && !stack ? i * W : 0,
        top = triple && stack ? i * H : 0
      const c = new V(0, 1.28, -0.1 - 0.17 * Math.pow(Math.sin(y), 2))
      const unit =
        Math.min(
          W / (triple ? 2.98 : 2.96),
          Math.max(1, H - (triple && !stack ? 41 : 0)) / (triple ? 3.04 : 3.01)
        ) * zoom
      const halfX = W / 2 / unit,
        halfY = H / 2 / unit
      let off = triple && !stack ? 16 / unit : 0
      if (!triple) {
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
        off = (high + low) * 0.5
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
      frames.push({ left, top, W, H, cam, unit })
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
    spin = v
    flag($('#spin'), v)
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
    triple = v
    auto(false)
    flag($('#triple'), v)
    document.body.classList.toggle('split', v)
    $('#labels').hidden = !v
    $('#orbitTip').textContent = v ? '三个视角同步' : '拖动空白处旋转'
    zoom = toZoom = 1
    select('view', v ? '' : view)
    resize()
  }
  function orient(key, instant = false) {
    if (triple) split(false)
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
    toZoom = clamp(toZoom * f, 0.53, 2.33)
    dirty = true
  }
  const labels = ['腹部', '头部', '左耳', '右耳', '尾巴', '左前爪', '右前爪', '左后爪', '右后爪']
  function readout() {
    let msg = {
      skin: '',
      clay: '白模  ·  检查曲面起伏',
      wire: '4,395 个控制点  ·  4,393 个四边面',
      nodes: '905 个受力点  ·  3,804 个四面体'
    }[mode]
    const volume = sim.volume()
    if (sim.moving) {
      const part = sim.active ? labels[sim.kind[sim.source]] : '回弹中'
      msg = part + '   ·   体积 ' + (100 * volume.ratio).toFixed(2) + '%'
    } else if (sim.failed) msg = '拉动幅度过大，已恢复站姿'
    $('.info').hidden = !msg
    $('#reading').textContent = msg
    // Expose measurements on the stage for automated local regression checks.
    Object.assign(s.dataset, {
      mode,
      view: triple ? 'three' : view || 'free',
      nodes: sim.n,
      tets: K.tets.length,
      moving: sim.moving,
      active: sim.active,
      volume: volume.ratio,
      minJ: volume.min,
      flipped: volume.flipped
    })
  }
  const boundary = Array.from(new Set(K.boundary.flat()))
  function nearest(x, y, z, kind = null, restPose = false) {
    const p = restPose ? sim.goal : sim.p
    let best = Infinity,
      id = -1
    for (const j of boundary) {
      if (kind !== null && sim.kind[j] !== kind) continue
      const d = (p[3 * j] - x) ** 2 + (p[3 * j + 1] - y) ** 2 + (p[3 * j + 2] - z) ** 2
      if (d < best) {
        best = d
        id = j
      }
    }
    return id
  }
  function release() {
    if (sim.active) sim.release()
    demo = null
    select('test', '')
    dirty = true
  }
  function stop() {
    drag = null
    pinch = null
    mark.hidden = true
    s.classList.remove('drag')
    release()
  }
  function reset() {
    stop()
    split(false)
    orient('home', true)
    setMode('skin')
    sim.home()
    deform()
    $('#soft').value = 73
    softness()
  }
  function startTest(act) {
    stop()
    auto(false)
    sim.home()
    deform()
    const targets = {
      head: [1, 0, 2.41, 0],
      ear: [2, 1.04, 2.45, -0.64],
      body: [0, 0.5, 0.51, -0.28],
      tail: [4, -0.41, 0.32, -1.36]
    }
    if (!triple && act === 'tail') orient('back', true)
    if (!triple && act === 'ear' && (view !== 'front' || Math.abs(elev) > 5)) orient('front', true)
    if (!triple && act === 'body') orient('front', true)
    const [k, x, y, z] = targets[act]
    sim.hold(nearest(x, y, z, k, true))
    demo = { act, t: 0 }
    select('test', act)
  }
  function tick() {
    const { t, act } = demo
    const f = clamp(t / 39, 0, 1)
    if (act === 'head') sim.pull(0.09 * f, -0.45 * f, 0.04 * f)
    if (act === 'ear') sim.pull(0.12 * f, -0.25 * f, 0.19 * f)
    if (act === 'body') sim.pull(-0.23 * f, 0.1 * f, 0.055 * f)
    if (act === 'tail') {
      const side = 0.31 * Math.sin(t * 0.105) * Math.min(1, f * 2.4)
      sim.pull(side, 0.19 * f, -0.15 * f)
    }
    if (++demo.t >= (act === 'tail' ? 135 : 72)) release()
  }
  function softness() {
    const v = Number($('#soft').value)
    sim.soft = v / 100
    $('#soft').style.setProperty('--v', v + '%')
    $('output').textContent = v + '%'
  }
  $('#soft').oninput = softness
  softness()
  for (const b of $$('[data-mode]')) b.onclick = () => setMode(b.dataset.mode)
  for (const b of $$('[data-view]')) b.onclick = () => orient(b.dataset.view)
  for (const b of $$('[data-test]'))
    b.onclick = () => (demo?.act === b.dataset.test ? release() : startTest(b.dataset.test))
  $('#triple').onclick = () => split(!triple)
  $('#spin').onclick = () => {
    if (triple) split(false)
    auto(!spin)
  }
  $('#out').onclick = () => scale(1 / 1.16)
  $('#in').onclick = () => scale(1.16)
  $('#reset').onclick = reset

  const ray = new THREE.Raycaster(),
    touch = new Map()
  const distance = () => {
    const [a, b] = Array.from(touch.values())
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  s.onpointerdown = e => {
    if (!frames.length) return
    e.preventDefault()
    stop()
    auto(false)
    s.setPointerCapture(e.pointerId)
    touch.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (touch.size > 1) {
      pinch = { d: Math.max(1, distance()), z: zoom }
      return
    }
    const box = s.getBoundingClientRect(),
      cx = e.clientX - box.left,
      cy = e.clientY - box.top
    const frame = frames.find(f => cx >= f.left && cx < f.left + f.W && cy >= f.top && cy < f.top + f.H)
    if (!frame) return
    const { cam, W, H, left, top, unit } = frame
    ray.setFromCamera(new THREE.Vector2(((cx - left) * 2) / W - 1, 1 - ((cy - top) * 2) / H), cam)
    const hit = e.shiftKey || e.button !== 0 ? null : ray.intersectObject(mesh)[0]
    if (hit) {
      const id = nearest(hit.point.x, hit.point.y, hit.point.z)
      sim.hold(id)
      drag = {
        x: cx,
        y: cy,
        id,
        right: new V().setFromMatrixColumn(cam.matrixWorld, 0),
        up: new V().setFromMatrixColumn(cam.matrixWorld, 1),
        unit
      }
      mark.hidden = false
      mark.style.left = cx + 'px'
      mark.style.top = cy + 'px'
    } else if (!triple) drag = { x: cx, y: cy, yaw, elev, id: -1 }
    if (drag) s.classList.add('drag')
  }
  s.onpointermove = e => {
    if (!touch.has(e.pointerId)) return
    touch.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch && touch.size > 1) {
      toZoom = clamp((pinch.z * distance()) / pinch.d, 0.53, 2.33)
      dirty = true
      return
    }
    if (!drag) return
    const box = s.getBoundingClientRect(),
      dx = e.clientX - box.left - drag.x,
      dy = e.clientY - box.top - drag.y
    if (drag.id >= 0) {
      let force = new V()
        .addScaledVector(drag.right, dx / drag.unit)
        .addScaledVector(drag.up, -dy / drag.unit)
      const limit = [0.4, 0.61, 0.37, 0.37, 0.47, 0.31, 0.31, 0.31, 0.31][sim.kind[drag.id]]
      force.clampLength(0, limit)
      sim.pull(force.x, force.y, force.z)
      mark.style.left = clamp(drag.x + dx, 10, w - 10) + 'px'
      mark.style.top = clamp(drag.y + dy, 10, h - 10) + 'px'
    } else {
      const mult = 240 / Math.max(340, Math.min(w, h))
      yaw = toYaw = drag.yaw - dx * mult
      elev = toElev = clamp(drag.elev + dy * mult, -68, 85)
      view = ''
      select('view', '')
      dirty = true
    }
  }
  function lift(e) {
    if (!touch.delete(e.pointerId)) return
    stop()
  }
  s.onpointerup = lift
  s.onpointercancel = lift
  s.onlostpointercapture = lift
  s.oncontextmenu = e => e.preventDefault()
  s.addEventListener(
    'wheel',
    e => {
      e.preventDefault()
      scale(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.035 : 0.00165)))
    },
    { passive: false }
  )
  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input')) return
    if (e.key === 'Escape' || e.key.toLowerCase() === 'r') reset()
    if (e.key === '=' || e.key === '+') scale(1.16)
    if (e.key === '-') scale(1 / 1.16)
    if ('1234'.includes(e.key)) setMode(['skin', 'clay', 'wire', 'nodes'][Number(e.key) - 1])
  })
  new ResizeObserver(resize).observe(s)
  let previous = performance.now(),
    total = 0
  window.addEventListener('blur', () => {
    if (drag || pinch) {
      touch.clear()
      stop()
    }
  })
  document.addEventListener('visibilitychange', () => {
    previous = performance.now()
    total = 0
    if (document.hidden) {
      touch.clear()
      stop()
    }
  })
  function animate(now) {
    const dt = clamp((now - previous) / 1000, 0, 1 / 24)
    previous = now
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
    if (sim.moving || demo) {
      total += dt
      while (total >= DT) {
        if (demo) tick()
        sim.step()
        total -= DT
        if (sim.failed || !sim.moving) {
          if (sim.failed) stop()
          break
        }
      }
      deform()
      dirty = true
    } else total = 0
    if (dirty) {
      paint()
      readout()
      dirty = false
    }
    requestAnimationFrame(animate)
  }
  resize()
  reset()
  await prepared
  paint()
  readout()
  $('#load').remove()
  s.dataset.restError = error
  s.dataset.ready = 'true'
  requestAnimationFrame(animate)
}
mountLanguage({ translate: translateStand, button: document.querySelector('#languageToggle') })
start().catch(e => {
  console.error(e)
  const el = $('#load')
  if (el) el.textContent = '未能打开预览，请使用支持 WebGL 2 的浏览器。' + e.message
})
