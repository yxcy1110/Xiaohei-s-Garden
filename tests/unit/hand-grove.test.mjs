import assert from 'node:assert/strict'
import test from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'

// mobile 在模块载入时就定下，所以两种模式各用一个线程，各载入一整套植被。
// 名, 宽高比, 画布高, x, z, 拉远
const views = [
  ['竖屏近景', 412 / 915, 915, -8.89, 93.56, 11.72],
  ['竖屏柳下', 412 / 915, 915, 40, 52, 11.72],
  ['竖屏池岸', 412 / 915, 915, -60, 40, 11.72],
  ['竖屏中景', 412 / 915, 915, -8.89, 93.56, 48],
  ['竖屏全景', 412 / 915, 915, -8.89, 93.56, 304],
  ['横屏近景', 915 / 412, 412, -8.89, 93.56, 11.72],
  ['横屏全景', 915 / 412, 412, -8.89, 93.56, 304]
]

if (!isMainThread) parentPort.postMessage(await probe(workerData.mobile))
else {
  const run = on =>
    new Promise((resolve, reject) => {
      const w = new Worker(new URL(import.meta.url), { workerData: { mobile: on } })
      w.once('message', resolve)
      w.once('error', reject)
    })
  // 分开建两套场景，只把核对结果留到下一次。
  const desk = await run(false),
    hand = await run(true)
  const down = (a, b) => ((1 - b / a) * 100).toFixed(0) + '%'

  test('手机与桌面的碰撞、树位、果位、花位和小花植株逐项相同', () => {
    assert.equal(desk.mobile, false)
    assert.equal(hand.mobile, true)
    // 逐项严格比较，失败时只报告类别，避免展开整座小院。
    for (const k of Object.keys(desk.places)) assert(isDeepStrictEqual(hand.places[k], desk.places[k]), k)
  })
  test('手机常驻几何不到桌面的一半，近景小花不预建', t => {
    t.diagnostic(`常驻 KB ${desk.kb} → ${hand.kb}，少 ${down(desk.kb, hand.kb)}`)
    assert(hand.kb < desk.kb * 0.5)
    assert.equal(desk.late, 0)
    assert(hand.late > 10)
  })
  test('远近各机位手机提交的三角形都不到桌面一半，批次没有换着涨上去', t => {
    for (const [name] of views) {
      const a = desk.views[name],
        b = hand.views[name]
      t.diagnostic(
        `${name} 主 ${a.main} → ${b.main} 影 ${a.shade} → ${b.shade} 批 ${a.calls}+${a.shadeCalls} → ${b.calls}+${b.shadeCalls}`
      )
      assert(b.main < a.main * 0.5, name + ' 主画面')
      assert(b.shade < a.shade * 0.36, name + ' 阴影')
      assert(b.calls + b.shadeCalls <= a.calls + a.shadeCalls + 12, name + ' 批次')
    }
  })
  test('每块地提交的页盖住着色器要画的每一株，页缓冲从不装满', t => {
    assert(hand.lawn.tiles > 200)
    assert.equal(hand.lawn.missing, 0)
    // 反例：若按地块中心而不是最近、最陡处取数，就会漏株。
    assert(hand.lawn.byCentre > 0)
    t.diagnostic(`最满的一次用了页缓冲的 ${(hand.fullest * 100).toFixed(0)}%`)
    assert(hand.fullest < 0.95)
  })
  test('小猫脚边的草与桌面差不多细密，走开后平滑回到按远近的密度', t => {
    const { desktop, phone, plain, steepest, usual, apart } = hand.feet
    t.diagnostic(`每块地 桌面 ${desktop} 手机 ${phone}，不加密只有 ${plain}`)
    assert(phone > desktop * 0.65 && phone < desktop)
    // 反例：只按远近取数，脚边不到桌面的一半，叶子只能画粗。
    assert(plain < desktop * 0.5)
    // 小猫走十分之一 K，密度变化不比桌面自己的加密圈快；圈外不多一株。
    t.diagnostic(
      `每十分之一 K 密度最多变 桌面 ${(usual * 100).toFixed(1)}% 手机 ${(steepest * 100).toFixed(1)}%`
    )
    assert(steepest < usual)
    assert.equal(apart, 1)
  })
  test('任取前若干株都铺得均匀，拉近时只在原地添株', () => {
    // 每块 8×8 格，看前 k 株的最大偏差；随机撒点作反例。
    for (const { k, even, random } of hand.spread)
      assert(even < random * 0.75, k + '：' + even + ' / ' + random)
    assert.equal(hand.lawn.nested, true)
  })
  test('草的密度随远近、俯仰连续变化，换叶形前已完全折成下一档', () => {
    assert(hand.smooth.jump < 0.03)
    for (const { switches, bent } of hand.smooth.folds) assert(switches <= bent)
  })
  test('树冠换粗形、减叶时，被换掉和收走的叶子都已到位', t => {
    t.diagnostic(
      `查了 ${hand.crowns.checked} 次提交，粗形 ${hand.crowns.coarse} 次，减叶 ${hand.crowns.thinned} 次`
    )
    assert(hand.crowns.coarse > 20 && hand.crowns.thinned > 10)
    assert.equal(hand.crowns.unfolded, 0)
    assert.equal(hand.crowns.cutShort, 0)
  })
  test('减叶后留下的叶子总面积不变', () => {
    for (const area of hand.crowns.area) assert(Math.abs(area - 1) < 1e-6)
  })
  test('手机叶片不丢弃片元，分级结果在着色器里没有被同名变量盖住', () => {
    assert(hand.leafy.length > 8)
    for (const m of hand.leafy) {
      assert(!m.discards, m.name + ' 仍有 discard')
      assert(!m.coverage, m.name + ' 仍开 alphaToCoverage')
      // 竹叶曾把分级结果写成 G，又在内层声明重力 G，叶宽乘上了约等于零的数。
      assert.equal(m.shadowed, 0, m.name + ' 的分级变量被重新声明')
    }
    assert(desk.leafy.every(m => m.discards && m.coverage))
  })
  test('手机每个叶片像素只取 5 次阴影，不再现算散列和云影；桌面着色器照旧', t => {
    t.diagnostic(`查了 ${hand.wash.length} 种材质`)
    assert(hand.wash.length > 25)
    for (const m of hand.wash)
      assert.deepEqual({ ...m, name: '' }, { name: '', looks: 5, hashed: false, clouds: true }, m.name)
    for (const m of desk.wash)
      assert.deepEqual({ ...m, name: '' }, { name: '', looks: 17, hashed: true, clouds: false }, m.name)
    // 小花用的是 three 自带材质，在编译前改同一段。
    assert.equal(hand.petals, 5)
    assert.equal(desk.petals, 17)
  })
  test('五次阴影取样与原来十七次同心、同宽，两轴互不相关', () => {
    const { few, all } = hand.penumbra
    for (const k of ['x', 'z', 'xz']) assert(Math.abs(few[k]) < 1e-9 && Math.abs(all[k]) < 1e-9)
    assert(Math.abs(few.xx - all.xx) < 0.002 && Math.abs(few.zz - all.zz) < 0.002)
    // 反例：只取中心和四个角，半影会比原来宽近一倍。
    assert(hand.penumbra.corners.xx > all.xx * 1.7)
  })
  test('噪声表在草坪范围内与地面现算的散列对得上', () => {
    // 这里用双精度重算，离原点远的格子本就与单精度差几个百分点；
    // 在显卡上与 hash2d() 直接相比，最大差 .008。两张不相干的表平均差 .25。
    assert(hand.table.worst < 0.05 && hand.table.mean < 0.01, JSON.stringify(hand.table))
    // 反例：表若从零格起，负坐标的四成格子都对不上，草与地面的色块就错开。
    assert(hand.table.shifted > 0.05, JSON.stringify(hand.table))
  })
  test('草的光照在叶片角上算完，像素里不再取样', () => {
    for (const m of hand.lawnLight) assert.deepEqual(m, { looks: 0, bare: true, corners: true })
    for (const m of desk.lawnLight) assert.deepEqual(m, { looks: 17, bare: false, corners: false })
  })
  test('挡视线的叶子收小时叶尖不越过净空圈，收放比逐点照搬桌面更缓', () => {
    assert(hand.fold.text, '着色器里的收放规则变了，下面的算式要一起改')
    assert(hand.fold.over <= 0.02, '叶尖越界 ' + hand.fold.over)
    assert(hand.fold.steep < hand.fold.before * 0.5, hand.fold.steep + ' / ' + hand.fold.before)
  })
  test('冬季柳条只提交枝条，回春后恢复', () => {
    // 手机的夏冠在这个距离已是粗形，所以枝条拿桌面的枝条作准。
    for (const s of [desk, hand]) assert.equal(s.winter.back, s.winter.full)
    assert(desk.winter.bare < desk.winter.full * 0.2)
    assert(hand.winter.bare < desk.winter.bare * 0.8 && hand.winter.bare < hand.winter.full * 0.4)
  })
  test('倒影那遍不重排小花，镜头不动时不再上传', () => {
    assert.equal(hand.flora.mirrorShown, 0)
    assert.equal(hand.flora.mirrorUploads, 0)
    assert.equal(hand.flora.stillUploads, 0)
    assert.equal(hand.flora.shownAfter, hand.flora.shownBefore)
    // 桌面仍照旧：倒影里有花。
    assert(desk.flora.mirrorUploads > 0)
  })
  test('近景小花每帧最多建一种，等候时用中景模型顶上，不缺株', () => {
    assert(hand.flora.steps.every(n => n <= 1))
    assert(hand.flora.steps.reduce((a, b) => a + b, 0) >= 2)
    assert.equal(new Set(hand.flora.standing).size, 1)
  })
}

async function probe(on) {
  // 普通 Worker 没有页面，不会自行选择手持模式。在各自的隔离线程中
  // 模拟同一台无触屏设备，载入植被前先确认两种预算均由网址选定。
  globalThis.document = {}
  globalThis.location = { search: '?test=1&mobile=' + Number(on) }
  Object.defineProperty(globalThis, 'navigator', { value: { maxTouchPoints: 0 }, configurable: true })
  globalThis.matchMedia = () => ({ matches: false })
  globalThis.innerWidth = 412
  globalThis.innerHeight = 915
  const { mobile, handset } = await import('#game/mobile.mjs')
  assert.equal(handset.by, '网址')
  assert.equal(mobile, on)
  const T = await import('#three/three.module.js'),
    { Environment } = await import('#game/world/environment.mjs'),
    { landUniforms } = await import('#game/world/lighting/landscape-shader.mjs'),
    { atlas } = await import('#game/world/landscape/soil.mjs'),
    { meadow } = await import('#game/world/biome.mjs'),
    { sward } = await import('#game/world/plants/sward.mjs'),
    rings = await import('#game/world/plants/sward-rings.mjs'),
    { tileSide } = rings,
    { CameraRig } = await import('#game/world/camera/camera-rig.mjs'),
    { height } = await import('#game/world/terrain/terrain.mjs'),
    { K } = await import('#game/world/terrain/units.mjs'),
    { fruitSeats } = await import('#game/world/trees/fruit-seats.mjs').then(m => ({
      fruitSeats: Object.values(m).filter(Array.isArray)
    })),
    grain = await import('#game/world/trees/grain.mjs'),
    pages = await import('#game/world/plants/sward-pages.mjs'),
    wash = await import('#game/world/trees/wash.mjs')
  const env = new Environment(),
    { u } = landUniforms(env),
    scene = new T.Scene()
  u.terra.value = atlas()
  const field = meadow(scene, u),
    turf = sward(scene, u),
    flora = field.flora
  field.update(0, env, null)
  const meshes = []
  scene.traverse(m => m.isMesh && meshes.push(m))
  // 水口山石不归植被；草和小花每帧另算。
  const small = new Set(flora.meshes),
    lawn = new Set(turf.levels),
    grown = meshes.filter(m => !small.has(m) && !lawn.has(m) && !/^(水口|后溪)/.test(m.name))
  const out = {
    mobile,
    places: {
      solid: field.solid,
      trees: field.trees.map(({ mesh, ...t }) => t),
      heads: field.flowers.flowerHeads,
      sockets: field.flowers.flowerSockets,
      plants: flora.plants,
      seats: fruitSeats,
      hung: Array.from(meshes.find(m => m.name === '果树 · 果').geometry.attributes.seat.array)
    }
  }
  const seen = new Set()
  let bytes = 0
  const add = a => {
    const { array } = a.data || a
    if (seen.has(array)) return
    seen.add(array)
    bytes += array.byteLength
  }
  for (const m of meshes) {
    if (/^(水口|后溪)/.test(m.name)) continue
    Object.values(m.geometry.attributes).forEach(add)
    if (m.geometry.index) add(m.geometry.index)
  }
  out.kb = Math.round(bytes / 1024)
  const blank = m => !m.geometry.index
  out.late = flora.meshes.filter(blank).length

  // ---- 镜头 --------------------------------------------------------------
  const fake = (aspect, high) => ({
    getSize: v => v.set(high * aspect, high),
    getDrawingBufferSize: v => v.set(high * aspect * 1.75, high * 1.75),
    getRenderTarget: () => null
  })
  function look([, aspect, , X, Z, zoom, angle = zoom > 200 ? 0.55 : 0.4276]) {
    const rig = new CameraRig(),
      x = X / K,
      z = Z / K,
      y = height(x, z)
    rig.camera.aspect = aspect
    rig.zoom = zoom
    rig.angle = angle
    rig.follow(
      {
        g: { o: new T.Vector3(x, y, z), raise: y },
        s: { body: { h: 0 }, active: false },
        st: { id: '站立', p: {} },
        environment: env
      },
      0.016,
      true
    )
    const cam = rig.camera
    cam.updateMatrixWorld(true)
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert()
    return { rig, cam, focus: new T.Vector3(x, y, z).multiplyScalar(K) }
  }
  const eyeOf = cam =>
    new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
      cam.coordinateSystem
    )
  const drawn = ({ geometry: g }) => {
    const n = g.index ? g.index.count : g.attributes.position.count
    return (Math.min(n, g.drawRange.count) / 3) * (g.isInstancedBufferGeometry ? g.instanceCount : 1)
  }
  const at = new T.Vector3(),
    points = (cam, p) => {
      const e = cam.projectionMatrix.elements,
        z = at.copy(p).applyMatrix4(cam.matrixWorldInverse).z
      return (e[5] * grain.view.value) / Math.max(0.4, e[11] * z + e[15])
    }
  out.views = {}
  out.lawn = { tiles: 0, missing: 0, byCentre: 0, nested: true }
  out.crowns = { checked: 0, coarse: 0, thinned: 0, unfolded: 0, cutShort: 0, area: [] }
  // 着色器里草株的位置和去留，照 pageSite 的写法。
  const hash = (x, y) => {
    const f = v => v - Math.floor(v)
    return f(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453)
  }
  const spot = (i, j, n) => {
    const f = v => v - Math.floor(v),
      wide = 0.8 / Math.sqrt(n + 8)
    return [
      (i + f(i * 0.618034 + j * 0 + (n + 0.5) * 0.7548777) + (hash(n, i) - 0.5) * wide) * pages.side,
      (j + f(j * 0.381966 + (n + 0.5) * 0.5698403) + (hash(j, n) - 0.5) * wide) * pages.side
    ]
  }
  function checkLawn(cam) {
    const { centre, detail: d } = turf.levels[0].material.uniforms,
      heart = centre.value,
      detail = d.value
    for (const mesh of turf.levels) {
      const { rows, count } = mesh.userData,
        sent = new Map()
      for (let r = 0; r < count; r++) {
        const key = rows.getX(r) + ',' + rows.getY(r),
          list = sent.get(key) || sent.set(key, { ground: rows.getW(r), first: [] }).get(key)
        list.first.push(rows.getZ(r))
      }
      for (const [key, { ground, first }] of sent) {
        const [i, j] = key.split(',').map(Number),
          end = first.length * pages.page
        out.lawn.tiles++
        // 嵌套：总是从第 0 株起连续地发。
        if (first.some((n, r) => n !== r * pages.page)) out.lawn.nested = false
        const p = new T.Vector3((i + 0.5) * pages.side, ground, (j + 0.5) * pages.side),
          up = q => (cam.position.y - ground) / cam.position.distanceTo(q),
          near = q => pages.nearby(Math.hypot(q.x - heart.x, q.z - heart.y), detail),
          needs = q => pages.share(points(cam, q), up(q)) * near(q) * 1.25 * pages.full
        const middle = Math.ceil(needs(p) / pages.page) * pages.page
        for (let n = 0; n < pages.most; n += 3) {
          const [x, z] = spot(i, j, n)
          p.set(x, ground, z)
          if (n + 0.5 >= needs(p)) continue
          if (n >= end) out.lawn.missing++
          if (n >= middle) out.lawn.byCentre++
        }
      }
    }
  }
  function checkCrown(m, cam) {
    const g = m.geometry,
      { grades } = g.userData
    if (!grades || m.userData.bare) return
    const { cut, ranges, ranks, all } = grades,
      seat = g.attributes.root || g.attributes.seat,
      coarse = g.drawRange.start === ranges[1][0]
    out.crowns.checked++
    if (coarse) out.crowns.coarse++
    if (g.instanceCount < all) out.crowns.thinned++
    for (let i = 0; i < all; i++) {
      const s = points(cam, at.fromBufferAttribute(seat, i).clone()),
        rank = ranks ? ranks[i] : (i + 0.5) / all
      // grainOf().x 只有在 s<=cut.y 时等于 1；y 在 rank>=keep*(1+band) 时等于 0。
      if (coarse && s > cut[1] + 1e-6) out.crowns.unfolded++
      if (i >= g.instanceCount && rank < grain.drawnAt(s, cut[2]) - 1e-6) out.crowns.cutShort++
    }
  }
  for (const view of views) {
    const { rig, cam, focus } = look(view),
      renderer = fake(view[1], view[2]),
      eye = eyeOf(cam)
    u.renderBudget.value.set(1, 1, 1, 1)
    if (mobile) grain.measure(renderer)
    turf.update(focus, cam, 1, rig.distance)
    for (let i = 0; i < 24; i++) flora.root.update(cam)
    const wide = Math.min(1, Math.max(0, rig.wide)),
      reach = 54 + 87 * wide,
      sun = new T.OrthographicCamera(-reach, reach, reach, -reach, 1, 400)
    sun.position
      .copy(focus.clone().multiplyScalar(1 - wide))
      .add(at.set(-0.51, 0.79, 0.36).normalize().multiplyScalar(160))
    sun.lookAt(focus.clone().multiplyScalar(1 - wide))
    sun.updateMatrixWorld(true)
    sun.matrixWorldInverse.copy(sun.matrixWorld).invert()
    const light = eyeOf(sun),
      row = { main: turf.stats.triangles + flora.stats.triangles, shade: 0, calls: 0, shadeCalls: 0 }
    row.calls += turf.levels.filter(m => m.visible).length + flora.meshes.filter(m => m.visible).length
    for (const m of flora.meshes)
      if (m.visible && m.castShadow) {
        row.shade += drawn(m)
        row.shadeCalls++
      }
    for (const m of grown) {
      if (!m.visible) continue
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere()
      if (m.castShadow && light.intersectsSphere(m.geometry.boundingSphere)) {
        m.onBeforeShadow(renderer, m, cam, sun)
        row.shade += drawn(m)
        row.shadeCalls++
      }
      if (m.frustumCulled && !eye.intersectsSphere(m.geometry.boundingSphere)) continue
      m.onBeforeRender(renderer, scene, cam, m.geometry, m.material)
      row.main += drawn(m)
      row.calls++
      if (mobile) checkCrown(m, cam)
    }
    if (mobile) checkLawn(cam)
    row.main = Math.round(row.main)
    row.shade = Math.round(row.shade)
    out.views[view[0]] = row
  }

  // ---- 连续与均匀 ---------------------------------------------------------
  out.spread = [32, 96, 224, 480].map(k => {
    const uneven = place => {
      const box = new Float64Array(64)
      for (let n = 0; n < k; n++) {
        const [x, z] = place(n)
        box[(Math.floor(x * 8) % 8) * 8 + (Math.floor(z * 8) % 8)]++
      }
      return box.reduce((s, c) => s + (c - k / 64) ** 2, 0) / 64
    }
    const f = v => v - Math.floor(v)
    let s = 7
    const roll = () => (s = (s * 16807) % 2147483647) / 2147483647
    return {
      k,
      even: uneven(n => [f((n + 0.5) * 0.7548777), f((n + 0.5) * 0.5698403)]),
      random: uneven(() => [roll(), roll()])
    }
  })
  let jump = 0
  for (const up of [0.05, 0.3, 0.9])
    for (let s = 1; s < 80; s *= 1.01)
      jump = Math.max(jump, Math.abs(pages.share(s * 1.01, up) - pages.share(s, up)))
  for (let up = 0; up < 1; up += 0.01)
    jump = Math.max(jump, Math.abs(pages.share(20, up + 0.01) - pages.share(20, up)))
  out.smooth = {
    jump,
    // 从细到粗逐点找实际换档处，它不能早于折好的位置。
    folds: [0, 1].map(l => {
      let s = 80
      while (pages.cutAt(s) <= l) s -= 0.01
      return { switches: s, bent: pages.folds[l][1] + 0.011 }
    })
  }
  // 竖屏近景里小猫站的那块地，每块各有多少株。
  {
    const { rig, cam, focus } = look(views[0]),
      up = (cam.position.y - focus.y) / cam.position.distanceTo(focus),
      each = 0.1 * K
    const steepestOf = f => {
      let most = 0
      for (let d = 0; d < 20 * K; d += each) most = Math.max(most, 1 - f(d + each) / f(d))
      return most
    }
    if (mobile) {
      grain.measure(fake(views[0][1], views[0][2]))
      turf.update(focus, cam, 1, rig.distance)
      const size = points(cam, focus),
        detail = turf.levels[0].material.uniforms.detail.value,
        // 手机的地块小，按桌面一块地的面积折算。
        cuts = (tileSide / pages.side) ** 2
      out.feet = {
        desktop: Math.round(
          rings.density({ ...rings.swardZones(rig.distance), detail }, 0) * rings.layers[2].n ** 2
        ),
        phone: Math.round(
          cuts * Math.min(pages.most, pages.full * pages.share(size, up) * pages.nearby(0, detail))
        ),
        plain: Math.round(cuts * pages.full * pages.share(size, up)),
        steepest: steepestOf(d => pages.nearby(d, detail)),
        usual: steepestOf(d => rings.density({ ...rings.swardZones(rig.distance), detail }, d)),
        apart: pages.nearby(7 * K)
      }
    }
  }
  // 从贴地到俯视、从近到全景扫一遍，看页会不会装满——装满就要漏草。
  if (mobile) {
    out.fullest = 0
    for (const aspect of [412 / 915, 1.6, 915 / 412])
      for (const zoom of [6, 14, 24, 36, 48, 70, 100, 150, 220, 304])
        for (const angle of [0.1, 0.43, 0.8, 1.2])
          for (const [X, Z] of [
            [-8.89, 93.56],
            [-60, 40],
            [0, 0]
          ]) {
            const { rig, cam, focus } = look(['', aspect, 0, X, Z, zoom, angle])
            grain.measure(fake(aspect, aspect < 1 ? 915 : 412))
            turf.update(focus, cam, 1, rig.distance)
            for (const m of turf.levels)
              out.fullest = Math.max(out.fullest, m.userData.count / m.userData.rows.count)
          }
  }
  // grainOf 的长宽放大与留存比例相乘，总面积应为 1。
  const text = grain.grainGLSL.match(/pow\(keep,(-?[\d.]+)\)/g).map(s => +s.match(/-[\d.]+/)[0])
  for (const keep of [1, 0.8, 0.55]) out.crowns.area.push(keep * keep ** (2 * text[0] + text[1]))

  // ---- 着色器 -------------------------------------------------------------
  out.leafy = grown
    .filter(m => /叶$|长枝|短枝|内层/.test(m.name))
    .map(m => {
      const { vertexShader: vs, fragmentShader: fs, alphaToCoverage } = m.material,
        name = vs.match(/vec3 (\w+)=grainOf\(/)?.[1],
        body = fs.slice(fs.indexOf('void clearSight(vec3 p,vec2 leaf,float seed)')).split('}')[0]
      return {
        name: m.name,
        coverage: alphaToCoverage,
        discards: body.includes('discard'),
        shadowed: name ? vs.split(new RegExp('(?:vec[234]|float) (?:[^;(]*,)?' + name + '=')).length - 2 : 0
      }
    })

  // 每像素的活：把阴影片段展开，数 PCF 那一支取了几次。
  const looksIn = fs => {
    const text = fs.replace(/#include <([\w-]+)>/g, (_, n) => T.ShaderChunk[n] || ''),
      from = text.indexOf('#if defined( SHADOWMAP_TYPE_PCF )')
    if (from < 0) return 0
    return text.slice(from, text.indexOf('#elif', from)).split('texture2DCompare(').length - 1
  }
  out.wash = grown
    .filter(m => m.material.isShaderMaterial && m.material.fragmentShader.includes('getShadowMask()'))
    .map(m => {
      const { vertexShader: vs, fragmentShader: fs } = m.material
      return {
        name: m.name,
        looks: looksIn(fs),
        hashed: /mix\(mix\(hash2d\(i\)/.test(fs),
        clouds:
          fs.includes('cloudField(vec2 x){return vCloud;}') &&
          vs.includes('vCloud=cloudField(worldPosition.xz);')
      }
    })
  const petal = {
    uniforms: {},
    vertexShader: T.ShaderLib.lambert.vertexShader,
    fragmentShader: T.ShaderLib.lambert.fragmentShader
  }
  flora.meshes[0].material.onBeforeCompile(petal)
  out.petals = looksIn(petal.fragmentShader)
  out.lawnLight = turf.levels.map(({ material: m }) => ({
    looks: looksIn(m.fragmentShader),
    bare: !/texture2D\(|hash2d\(|sin\(/.test(m.fragmentShader),
    corners: m.vertexShader.includes('settle(shadeHere());')
  }))
  const spreadOf = list => {
    const sum = { x: 0, z: 0, xx: 0, zz: 0, xz: 0 }
    for (const [x, z] of list) {
      sum.x += x / list.length
      sum.z += z / list.length
      sum.xx += (x * x) / list.length
      sum.zz += (z * z) / list.length
      sum.xz += (x * z) / list.length
    }
    return sum
  }
  const ring = r => [-r, 0, r].flatMap(x => [-r, 0, r].map(z => [x, z])).filter(([x, z]) => x || z)
  out.penumbra = {
    few: spreadOf(wash.looks),
    all: spreadOf([[0, 0], ...ring(1), ...ring(0.5)]),
    corners: spreadOf([[0, 0], ...ring(1).filter(([x, z]) => x && z)])
  }
  if (mobile) {
    const data = wash.washUniforms.noiseMap.value.image.data,
      n = wash.noiseSide,
      f = v => v - Math.floor(v),
      // landscape-shader.mjs 里的 hash2d()，用双精度再算一遍。
      plain = (x, y) => {
        const a = f(x * 0.1209),
          b = f(y * 0.1073),
          c = f(x * 0.0997),
          d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33)
        return f((a + d + b + d) * (c + d))
      },
      at = (x, y) => data[(y & (n - 1)) * n + (x & (n - 1))] / 255
    out.table = { worst: 0, mean: 0, shifted: 0 }
    for (let y = wash.noiseFirst; y < wash.noiseFirst + n; y++)
      for (let x = wash.noiseFirst; x < wash.noiseFirst + n; x++) {
        // 刚好跨过 0/1 的格子，单双精度会落在两边，值仍是同一个。
        const apart = v => Math.min(Math.abs(at(x, y) - v), 1 - Math.abs(at(x, y) - v)),
          off = apart(plain(x, y))
        out.table.worst = Math.max(out.table.worst, off)
        out.table.mean += off / n ** 2
        out.table.shifted += apart(plain(x & (n - 1), y & (n - 1))) / n ** 2
      }
    // 收放：d 是叶柄到视线的距离，净空圈内缘 0、外缘 w，叶长 r（都是绘图单位）。
    const text = grain.sparedGLSL.replace(/\s/g, ''),
      w = 1.03 * K,
      smooth = t => ((t = Math.min(1, Math.max(0, t))), t * t * (3 - 2 * t)),
      open = (cut, seed) =>
        cut <= 0 || cut >= 1
          ? +(cut <= 0.5)
          : 1 - Math.min(1, Math.max(0, (0.5 - Math.sin(Math.asin(1 - 2 * cut) / 3)) * 1.15 - 0.15 * seed)),
      old = (cut, seed) => 1 - Math.min(1, Math.max(0, cut * 1.35 - 0.35 * seed))
    out.fold = {
      text:
        text.includes('clearRim+vec2(0.,reach/clamp(t,.4,1.))') &&
        text.includes('(.5-sin(asin(1.-2.*cut)/3.))*1.15-.15*fract(seed*7.31)'),
      over: 0,
      steep: 0,
      before: 0
    }
    for (const seed of [0, 0.5, 0.99])
      for (const r of [0.8, 2.4, 3.9])
        for (let d = 0; d < w + r; d += 0.01) {
          const now = x => open(1 - smooth(x / (w + r)), seed),
            then = x => old(1 - smooth(x / w), seed)
          out.fold.over = Math.max(out.fold.over, (now(d) * r - d) / r)
          if (r > 3) out.fold.steep = Math.max(out.fold.steep, (now(d + 0.01) - now(d)) / 0.01)
          out.fold.before = Math.max(out.fold.before, (then(d + 0.01) - then(d)) / 0.01)
        }
  }

  // ---- 冬天 ---------------------------------------------------------------
  const willow = grown.filter(m => /垂柳 · [长短]枝/.test(m.name)),
    { cam } = look(views[0]),
    renderer = fake(412 / 915, 915),
    count = () =>
      willow.reduce((s, m) => {
        m.onBeforeRender(renderer, scene, cam, m.geometry, m.material)
        return s + drawn(m)
      }, 0),
    year = leaf => {
      const canopy = env.canopy,
        old = canopy.leaves
      canopy.leaves = () => ({ leaf, tender: 0, falling: 0 })
      field.grove.update(0, env, canopy)
      canopy.leaves = old
    }
  year(1)
  const full = count()
  year(0)
  const bare = count()
  year(1)
  out.winter = { full, bare, back: count() }

  // ---- 小花 ---------------------------------------------------------------
  const version = () => flora.meshes.reduce((s, m) => s + (m.geometry.attributes.seat?.data.version || 0), 0)
  // 换到没去过的花丛，看模型是不是一帧一种地建出来。
  const near = look(['', 412 / 915, 915, -61, 94, 5]).cam,
    steps = [],
    standing = []
  let before = flora.meshes.filter(blank).length
  for (let i = 0; i < 12; i++) {
    flora.root.update(near)
    const now = flora.meshes.filter(blank).length
    steps.push(before - now)
    standing.push(flora.stats.shown)
    before = now
  }
  const upsideDown = near.clone()
  upsideDown.position.y *= -1
  upsideDown.up.set(0, -1, 0)
  upsideDown.lookAt(new T.Vector3(-61, 0, 94))
  upsideDown.updateMatrixWorld(true)
  upsideDown.matrixWorldInverse.copy(upsideDown.matrixWorld).invert()
  const shown = () => flora.meshes.filter(m => m.visible).length,
    shownBefore = shown()
  let v = version()
  flora.root.update(upsideDown)
  const mirrorShown = shown(),
    mirrorUploads = version() - v
  v = version()
  flora.root.update(near)
  const stillUploads = version() - v
  out.flora = { steps, standing, shownBefore, mirrorShown, mirrorUploads, stillUploads, shownAfter: shown() }
  return JSON.parse(JSON.stringify(out))
}
