import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { isDeepStrictEqual } from 'node:util'
import * as T from '#three/three.module.js'
import { Environment } from '#game/world/environment.mjs'
import { landUniforms } from '#game/world/lighting/landscape-shader.mjs'
import { occupancy } from '#game/world/camera/occluder.mjs'
import { pickRanges } from '#game/world/landscape/ground-pick.mjs'
import { nets, thin } from '#game/world/landscape/sparse.mjs'
import { parcel, sparse } from '#game/world/landscape/parcels.mjs'
import { desktopLevels, levels } from '#game/world/landscape/relief.mjs'
import { blur, origin, sharpness } from '#game/world/landscape/sight.mjs'
import { price, Stretches } from '#game/world/landscape/stretches.mjs'
import { patches } from '#game/world/plants/sward-rings.mjs'
import { blocks, earth, paths, radial, random, smooth, water } from '#game/world/terrain/land.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { kitchen, paving } from '#game/world/terrain/valley.mjs'

// 同一进程里各建一份：带 ?hand 的一份里 mobile 恒为真，与手机的识别方式无关。
registerHooks({
  resolve(name, context, next) {
    const found = next(name, context)
    if (!context.parentURL?.endsWith('?hand')) return found
    if (found.url.endsWith('/apps/game/mobile.mjs'))
      return { url: 'data:text/javascript,export const mobile=true', format: 'module', shortCircuit: true }
    return /\/world\/(courtyard|garden|landscape|bridge|terrain)\//.test(found.url)
      ? { ...found, url: found.url + '?hand' }
      : found
  }
})
async function build(tail) {
  const load = name => import(import.meta.resolve(`#game/world/${name}.mjs`) + tail),
    { courtyard } = await load('courtyard/courtyard'),
    { kitchenGarden } = await load('garden/kitchen'),
    { grounds, gravel } = await load('landscape/soil'),
    { shoreStones } = await load('landscape/shore'),
    { strata } = await load('landscape/strata'),
    { span } = await load('bridge/span'),
    { yardPaving } = await load('bridge/paving'),
    { u } = landUniforms(new Environment()),
    scene = new T.Scene(),
    out = {
      u,
      house: courtyard(scene, u),
      plot: kitchenGarden(scene, u, earth),
      ground: grounds(scene, u),
      stones: shoreStones(scene, u),
      sand: gravel(scene),
      rim: strata(scene, u),
      bridge: span(scene, u),
      paving: yardPaving(scene, u),
      meshes: []
    }
  scene.updateMatrixWorld()
  scene.traverse(m => m.isMesh && out.meshes.push(m))
  return out
}
const turf = '小院 · 草坡',
  desk = await build(''),
  hand = await build('?hand'),
  carpets = hand.meshes.filter(m => m.name === turf),
  sorted = hand.meshes.filter(m => m.userData.parcels && m.name !== turf)
// 桌面版的每块草坡在手机版的合并网格里是哪一片叶子，顶点编号错开多少。
const tiles = carpets.flatMap(mesh => {
  const { array: index } = mesh.geometry.index,
    { position } = mesh.geometry.attributes,
    [first] = mesh.userData.parcels.ends
  return Array.from({ length: first.length - 1 }, (_, leaf) => {
    const from = 3 * first[leaf],
      count = 3 * first[leaf + 1] - from,
      v = index[from],
      { geometry: old } = desk.ground.find(({ geometry: g }) => {
        const p = g.attributes.position,
          a = g.index.array[0]
        return g.index.count === count && p.getX(a) === position.getX(v) && p.getZ(a) === position.getZ(v)
      })
    return { mesh, leaf, from, old, shift: v - old.index.array[0] }
  })
})

// Mesh 的父节点能连到整个场景。保留严格深比较，失败时只报告短标签，
// 避免 assert 为两棵场景树或整份索引构造差异文本。
function checkValues(actual, expected, label) {
  assert.ok(isDeepStrictEqual(actual, expected), label)
}
const same = (a, b) =>
  a.length === b.length && a.constructor === b.constructor && a.every((v, i) => v === b[i])
const screen = new T.Vector2(1830, 824)
// 记下真正送去绘制的索引段；渲染器只需要这几个方法。长度为负时 three 直接
// 返回，长度为零却仍是一次绘制命令。
function painter() {
  const list = []
  const note = ({ index, drawRange }) => {
    const to = Math.min(index.count, drawRange.start + drawRange.count)
    if (to >= drawRange.start) list.push({ index: index.array, from: drawRange.start, to })
  }
  return {
    list,
    note,
    getRenderTarget: () => null,
    getDrawingBufferSize: v => v.copy(screen),
    renderBufferDirect: (camera, scene, geometry) => note(geometry)
  }
}
function draw(mesh, camera) {
  const r = painter(),
    { geometry: g, material: m } = mesh
  mesh.onBeforeRender(r, null, camera, g, m, null)
  r.note(g)
  mesh.onAfterRender(r, null, camera, g, m, null)
  return r.list
}
function cast(mesh, camera, light) {
  const r = painter(),
    { geometry: g, material: m } = mesh
  mesh.onBeforeShadow(r, mesh, camera, light, g, m, null)
  r.note(g)
  mesh.onAfterShadow(r, mesh, camera, light, g, m, null)
  return r.list
}
const count = list => list.reduce((n, d) => n + (d.to - d.from) / 3, 0)
function lens(from, to, far = 900) {
  const c = new T.PerspectiveCamera(41, screen.x / screen.y, 0.3, far)
  c.position.set(...from)
  c.lookAt(...to)
  c.updateMatrixWorld()
  return c
}
// 俯瞰时镜头渐渐变成平行投影，机位本身不动。
function flat(c, share) {
  const e = c.projectionMatrix.elements,
    d = c.position.length()
  e[11] = share - 1
  e[15] = share * d
  c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
  return c
}
// 每个机位的镜头位置、看向哪里，以及平行投影的成分。
const spots = {
  // 贴着小猫看，镜头自己几乎不动，一转却扫过半座院子。
  贴近: [
    [10, 9, -27],
    [6, 5, -36]
  ],
  院门前: [
    [14, 14, -22],
    [4, 4, -58]
  ],
  桥头: [
    [28, 12, 64],
    [7, 4, 38]
  ],
  盆外: [
    [60, 50, 240],
    [0, 0, 20]
  ],
  俯瞰: [[90, 170, 210], [0, 0, 0], 0.7]
}
// 绕着看向的地方转过一个角度之后的镜头。
function orbit(name, angle = 0) {
  const [[x, y, z], at, share] = spots[name],
    c = Math.cos(angle),
    s = Math.sin(angle),
    [dx, dz] = [x - at[0], z - at[2]],
    camera = lens([at[0] + c * dx + s * dz, y, at[2] + c * dz - s * dx], at)
  return share ? flat(camera, share) : camera
}
const views = Object.fromEntries(Object.keys(spots).map(name => [name, orbit(name)]))
const planes = c => {
  const e = new T.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).elements
  return [0, 1, 2].flatMap(k => [1, -1].map(s => [0, 1, 2, 3].map(j => e[4 * j + 3] + s * e[4 * j + k])))
}
const side = (p, x, y, z) => p[0] * x + p[1] * y + p[2] * z + p[3]
const outside = (list, p, a, b, c) =>
  list.some(
    q =>
      side(q, p[a], p[a + 1], p[a + 2]) < 0 &&
      side(q, p[b], p[b + 1], p[b + 2]) < 0 &&
      side(q, p[c], p[c + 1], p[c + 2]) < 0
  )
// 每片叶子有没有影子，以及这次绘制用哪几个版本画了它，粗细不论。
// 整片都是远处不足一两个像素的沙粒时，最粗的一档是空的，单独记作 dust。
function leaves(mesh, list) {
  const { ends, rest, trees } = mesh.userData.parcels,
    whole = mesh.geometry.index.array,
    [first] = ends,
    casting = trees[0].length && (trees[0].length / 8 + 1) / 2,
    drawn = (index, a, b) => a < b && list.some(d => d.index === index && d.from <= 3 * a && d.to >= 3 * b)
  return Array.from({ length: first.length - 1 }, (_, i) => {
    const by = ends.flatMap((v, k) => (drawn(k ? rest : whole, v[i], v[i + 1]) ? [k] : []))
    return {
      from: first[i],
      to: first[i + 1],
      casts: i < casting,
      by,
      ok: by.length > 0,
      dust: ends.length > 1 && ends.at(-1)[i] === ends.at(-1)[i + 1]
    }
  })
}

test('手机版的碰撞、铺面、滴水、桥栏和院墙与桌面版逐位相同', () => {
  for (const [name, read] of Object.entries({
    院子: o => o.house.solid,
    菜园: o => o.plot.solid,
    草丛: o => o.plot.brush,
    铺面: o => o.paving.solid,
    滴水: o => o.house.eaves,
    桥栏: o => o.bridge.rails.map(r => r.x),
    院墙: o => o.house.walls.map(w => w.volumes)
  }))
    checkValues(read(hand), read(desk), name)
})

test('高度图每个取样都等于地形函数，手机版减半后草地一块不少，落影仍然柔和', () => {
  const half = v => T.DataUtils.fromHalfFloat(T.DataUtils.toHalfFloat(v)),
    maps = [desk, hand].map(o => o.u.terra.value)
  checkValues(
    maps.map(m => m.image.width),
    [1088, 544],
    '桌面与手持高度图宽度'
  )
  for (const { image } of maps) {
    const { data, width: n } = image
    for (let o = 0; o < n * n; o += 97) {
      const x = (((o % n) + 0.5) / n - 0.5) * 272,
        z = ((Math.floor(o / n) + 0.5) / n - 0.5) * 272,
        h = earth(x, z),
        paved = paving(x, z),
        // 埠头台阶、石面和菜地上不长草。
        bare =
          (z > -23 && z < -13.35 && x > -79.08 && x < -54.58) ||
          blocks(x, z) >= h - 0.029 ||
          paved > 0 ||
          kitchen(x, z) < 1.04,
        grass = bare ? 0 : smooth(water - 0.05, water + 0.256, h) * smooth(1, 0.985, radial(x, z))
      checkValues(
        [0, 1, 2, 3].map(k => T.DataUtils.fromHalfFloat(data[4 * o + k])),
        [h, paved ? -3 : Math.min(5, paths(x, z)), grass, smooth(water + 1.16, water, h)].map(half),
        `${n} 在 ${x}, ${z}`
      )
    }
  }
  const [many, few] = maps.map(m => new Set(patches(m).map(t => `${t.i},${t.j}`)))
  for (const t of many) assert.ok(few.has(t), '少了草块 ' + t)
  assert.ok(few.size < 1.03 * many.size)

  const [fine, coarse] = [desk, hand].map(
    o => o.meshes.find(m => m.name === '小院 · 落影').material.uniforms.shadow.value.image
  )
  checkValues([fine.width, coarse.width], [512, 256], '桌面与手持落影图宽度')
  let far = 0,
    all = 0
  for (let j = 0; j < 256; j++)
    for (let i = 0; i < 256; i++) {
      const o = 2 * i + 1024 * j,
        mean = (fine.data[o] + fine.data[o + 1] + fine.data[o + 512] + fine.data[o + 513]) / 4,
        off = Math.abs(mean - coarse.data[i + 256 * j])
      far = Math.max(far, off)
      all += off / 65536
    }
  assert.ok(far <= 6 && all < 0.3, `落影最多差 ${far}，平均差 ${all}，满值 255`)
})

test('手机版保留每个网格、每个顶点位置和每一个三角形，草坡只是拼在一起', () => {
  const others = o => o.meshes.filter(m => m.name !== turf),
    old = others(desk)
  checkValues(
    others(hand).map(m => m.name),
    old.map(m => m.name),
    '草坡以外的网格名称和顺序'
  )
  assert.ok(sorted.length >= 18, '接入分段的网格 ' + sorted.length)
  const keys = index => {
    const out = new Float64Array(index.length / 3)
    for (let f = 0; f < out.length; f++)
      out[f] = (index[3 * f] * 2 ** 17 + index[3 * f + 1]) * 2 ** 17 + index[3 * f + 2]
    return out.sort()
  }
  // 短格式只损失格式本身的精度，超过一的法线保持方向。
  function close(name, a, b, shift = 0) {
    const unit = a.normalized ? 1 / (2 ** (8 * a.array.BYTES_PER_ELEMENT - 1) - 1) : 0
    let far = 0
    for (let v = 0; v < b.count; v++) {
      const o = v * b.itemSize
      let long = 1
      if (unit) for (let k = 0; k < 3; k++) long = Math.max(long, Math.abs(b.array[o + k]))
      for (let k = 0; k < b.itemSize; k++) {
        const p = b.array[o + k] / long,
          q = a.array[(v + shift) * a.itemSize + k],
          d = Math.abs(p - (unit ? q * unit : T.DataUtils.fromHalfFloat(q)))
        far = Math.max(far, d / (unit ? 0.501 * unit : Math.max(6e-8, Math.abs(p) / 1024)))
      }
    }
    assert.ok(far <= 1, `${name} 误差是格式精度的 ${far} 倍`)
  }
  for (const [i, mesh] of others(hand).entries()) {
    const g = mesh.geometry,
      was = old[i].geometry
    assert.ok(same(g.attributes.position.array, was.attributes.position.array), mesh.name)
    assert.ok(same(keys(g.index.array), keys(was.index.array)), mesh.name)
    for (const [name, a] of Object.entries(g.attributes)) {
      const b = was.attributes[name]
      if (a.array.constructor !== b.array.constructor) close(mesh.name + ' · ' + name, a, b)
    }
  }
  assert.equal(tiles.length, desk.ground.length)
  assert.equal(new Set(tiles.map(t => t.old)).size, desk.ground.length)
  for (const { mesh, from, old, shift } of tiles) {
    const { index, attributes: a } = mesh.geometry,
      { position, normal } = old.attributes
    assert.ok(old.index.array.every((v, i) => index.array[from + i] === v + shift))
    assert.ok(position.array.every((v, i) => a.position.array[3 * shift + i] === v))
    close(turf, a.normal, normal, shift)
  }
  const [before, after] = [desk, hand].map(o =>
    o.meshes.flatMap(m => Object.values(m.geometry.attributes)).reduce((n, a) => n + a.array.byteLength, 0)
  )
  assert.ok(after < 0.8 * before, `属性 ${before} → ${after} 字节`)
})

test('指针在手机版地面上拾到同一个点、同一种地面，刚画过也一样', () => {
  for (const mesh of carpets) draw(mesh, views.院门前)
  const was = pickRanges(desk.ground),
    now = pickRanges(hand.ground),
    read = h => [h.distance, ...h.point, ...h.face.normal, h.object.name]
  let hits = 0
  for (let i = 0; i < 300; i++) {
    const x = ((i * 0.754877666) % 1) * 170 - 95,
      z = ((i * 0.569840291) % 1) * 170 - 95,
      ray = new T.Raycaster(
        new T.Vector3(x, 60, z),
        new T.Vector3((i % 5) / 9, -1, (i % 7) / 11).normalize()
      ),
      a = ray.intersectObjects(was, false)
    checkValues(ray.intersectObjects(now, false).map(read), a.map(read), `第 ${i} 条射线的地面交点`)
    hits += a.length
  }
  assert.ok(hits > 250)
  checkValues(hand.ground, carpets, '拾取后地面网格与草坡不一致')
  // 铺面、跳石和桥面的面换了顺序，但最先碰到的点不变。
  const [old, next] = [desk, hand].map(o => pickRanges([...o.paving.pick, ...o.bridge.pick]))
  let stood = 0
  for (let i = 0; i < 300; i++) {
    const x = ((i * 0.754877666) % 1) * 130 - 70,
      z = ((i * 0.569840291) % 1) * 170 - 96,
      ray = new T.Raycaster(new T.Vector3(x, 60, z), new T.Vector3(0.05, -1, 0.03).normalize()),
      [a] = ray.intersectObjects(old, false),
      [b] = ray.intersectObjects(next, false)
    checkValues(
      b && [b.distance, ...b.point, b.object.name],
      a && [a.distance, ...a.point, a.object.name],
      `第 ${i} 条射线在铺面、跳石和桥面的首个交点`
    )
    stood += +!!a
  }
  assert.ok(stood > 60, '铺面命中 ' + stood)
})

function checkRelief(tiles, levels, handset) {
  // 只出现一次的有向边就是块的边界；内部若有裂缝或翻面，边界会变。
  const border = index => {
    const edges = new Set()
    for (let i = 0; i < index.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const a = index[i + k],
          b = index[i + ((k + 1) % 3)]
        if (!edges.delete(b * 65536 + a)) edges.add(a * 65536 + b)
      }
    return [...edges].sort((a, b) => a - b)
  }
  for (const [i, { mesh, leaf, old, shift }] of tiles.entries()) {
    const { ends, rest } = mesh.userData.parcels,
      row = old.parameters.widthSegments + 1,
      p = old.attributes.position.array,
      edge = border(old.index.array)
    let before = old.index.count
    for (const [level, { rise }] of levels.entries()) {
      const [from, to] = [0, 1].map(k => 3 * ends[level + 1][leaf + k]),
        part = rest.slice(from, to).map(v => v - shift)
      checkValues(border(part), edge, `第 ${i} 块第 ${level} 级边界`)
      assert.ok(part.length <= before)
      before = part.length
      let worst = 0
      for (let t = 0; t < part.length; t += 3) {
        const [a, b, c] = part.subarray(t, t + 3),
          [ax, bx, cx] = [a % row, b % row, c % row],
          [ay, by, cy] = [a, b, c].map(v => Math.floor(v / row)),
          area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        for (let y = Math.min(ay, by, cy); y <= Math.max(ay, by, cy); y++)
          for (let x = Math.min(ax, bx, cx); x <= Math.max(ax, bx, cx); x++) {
            const u = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / area,
              v = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / area
            if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) continue
            const h = p[3 * (x + row * y) + 1],
              off = Math.abs(h - u * p[3 * a + 1] - v * p[3 * b + 1] - (1 - u - v) * p[3 * c + 1])
            // 岸线更严，水底更宽。
            worst = Math.max(
              worst,
              Math.abs(h - water) < 0.5 ? 3 * off : handset && h < water ? off / 3 : off
            )
          }
      }
      assert.ok(worst <= rise + 1e-6, `第 ${i} 块第 ${level} 级高差 ${worst} 超过 ${rise}`)
    }
  }
}

test('地面每一级都严丝合缝，留全块边，误差不超过那一级的容许值', () => {
  checkRelief(tiles, levels, true)
})

test('桌面草坡合批保留拾取和完整法线，近景用原网，远景按 0.4 像素选级', async () => {
  const { grounds } = await import('#game/world/landscape/soil.mjs'),
    combined = grounds(new T.Scene(), landUniforms(new Environment()).u, { batch: true }),
    joined = tiles.map(t => ({ ...t, mesh: combined[carpets.indexOf(t.mesh)] }))
  assert.equal(combined.length, carpets.length)
  for (const [i, mesh] of combined.entries()) {
    const g = mesh.geometry,
      h = carpets[i].geometry
    assert.ok(same(g.attributes.position.array, h.attributes.position.array))
    assert.ok(same(g.index.array, h.index.array))
  }
  for (const { mesh, shift, old } of joined) {
    const n = old.attributes.normal.array
    assert.ok(same(mesh.geometry.attributes.normal.array.subarray(3 * shift, 3 * shift + n.length), n))
  }
  checkRelief(joined, desktopLevels, false)
  const used = new Set()
  for (const camera of Object.values(views)) {
    const lists = combined.map(mesh => draw(mesh, camera)),
      batches = lists.map((list, i) => leaves(combined[i], list)),
      [x, y, z] = origin(camera, []),
      scale = sharpness(painter(), camera) * blur
    assert.ok(lists.flat().length < 22)
    assert.ok(count(lists.flat()) < 485666 * 0.5)
    for (const { mesh, leaf, old } of joined) {
      const { by } = batches[combined.indexOf(mesh)][leaf]
      if (!by.length) continue
      assert.equal(by.length, 1)
      used.add(by[0])
      if (by[0] === 0) continue
      const away = old.boundingBox.distanceToPoint(new T.Vector3(x, y, z))
      assert.ok(desktopLevels[by[0] - 1].rise * scale <= (away + 0.5) * 0.4)
    }
  }
  assert.ok(used.has(0) && used.size >= 3)
  const was = pickRanges(desk.ground),
    now = pickRanges(combined),
    read = h => [h.distance, ...h.point, ...h.normal]
  for (let i = 0; i < 64; i++) {
    const x = ((i * 0.754877666) % 1) * 170 - 95,
      z = ((i * 0.569840291) % 1) * 170 - 95,
      ray = new T.Raycaster(new T.Vector3(x, 60, z), new T.Vector3(0.03, -1, 0.05).normalize())
    checkValues(
      ray.intersectObjects(now, false).map(read),
      ray.intersectObjects(was, false).map(read),
      '桌面拾取 ' + i
    )
  }
})

// 一块草坡有没有面落在画面里。
function inView(page, { from, old, mesh }) {
  const { array: index } = mesh.geometry.index,
    p = mesh.geometry.attributes.position.array
  for (let i = from; i < from + old.index.count; i += 3)
    if (!outside(page, p, 3 * index[i], 3 * index[i + 1], 3 * index[i + 2])) return true
  return false
}
// 把合并后的地面整个画一遍，再按草坡给出各块用了哪几个版本。
function lay(camera) {
  const list = [],
    found = new Map()
  for (const mesh of carpets) {
    const draws = draw(mesh, camera)
    list.push(...draws)
    found.set(mesh, leaves(mesh, draws))
  }
  return { calls: list.length, faces: count(list), by: ({ mesh, leaf }) => found.get(mesh)[leaf].by }
}

test('画面里的每块地面恰好画一次，近处够细，十来次绘制就送完', () => {
  const used = new Set(),
    faces = {}
  for (const [name, camera] of Object.entries(views)) {
    const done = lay(camera),
      page = planes(camera),
      [ex, ey, ez] = origin(camera, [])
    faces[name] = done.faces
    assert.ok(done.calls <= 14, `${name} 地面画了 ${done.calls} 次`)
    for (const [i, tile] of tiles.entries()) {
      if (!inView(page, tile)) continue
      const by = done.by(tile),
        { min, max } = new T.Box3().setFromBufferAttribute(tile.old.attributes.position),
        away = Math.hypot(
          Math.max(0, min.x - ex, ex - max.x),
          Math.max(0, min.y - ey, ey - max.y),
          Math.max(0, min.z - ez, ez - max.z)
        )
      assert.equal(by.length, 1, `${name} 第 ${i} 块画了 ${by.length} 次`)
      assert.ok(by[0] > 0, '没有雪时不必用原网')
      used.add(by[0])
      // 收边的几块含有挪到边上的顶点，留一点余地。
      if (by[0] > 1)
        assert.ok(levels[by[0] - 1].rise <= (away + 0.5) / sharpness(painter(), camera), `${name} 第 ${i} 块`)
    }
    for (const { geometry: g } of carpets)
      checkValues(g.drawRange, { start: 0, count: Infinity }, `${name} 草坡绘制范围未还原`)
  }
  assert.ok(used.size > 1, '远近应当用到不同的级')
  assert.ok(
    faces.盆外 < 0.35 * 485666 && faces.院门前 < 0.5 * 485666,
    `盆外 ${faces.盆外} 面，院门前 ${faces.院门前} 面`
  )
})

test('雪地里小猫身边仍用完整的地面网，走远或雪化后换回', () => {
  const { climateState, focusAt } = hand.u,
    snow = climateState.value.y,
    at = focusAt.value.clone(),
    reach = ({ old }, x, z) => {
      const { min, max } = new T.Box3().setFromBufferAttribute(old.attributes.position)
      return Math.max(min.x - x, x - max.x, min.z - z, z - max.z)
    },
    { x, y, z } = new T.Box3()
      .setFromBufferAttribute(desk.ground[40].geometry.attributes.position)
      .getCenter(new T.Vector3()),
    camera = lens([x + 40, y + 30, z + 40], [x, y, z]),
    page = planes(camera),
    seen = tiles.filter(t => inView(page, t)),
    // 脚印留在小猫四周半边长 10.5 个身位的方块里。
    near = seen.filter(t => reach(t, x, z) < 10.5 * K - 0.5),
    whole = () => {
      const { by } = lay(camera)
      return seen.filter(t => by(t).includes(0))
    }
  assert.ok(near.length > 2 && near.length < seen.length, `${near.length} / ${seen.length}`)
  focusAt.value.set(x, y, z)
  climateState.value.y = 0
  assert.equal(whole().length, 0)
  climateState.value.y = 0.4
  const full = whole()
  for (const t of near) assert.ok(full.includes(t))
  assert.ok(full.length < seen.length)
  focusAt.value.x = x + 400
  assert.equal(whole().length, 0)
  climateState.value.y = snow
  focusAt.value.copy(at)
})

test('桌面房顶和桥栏淡出时保留原始面序，只裁去画外的连续段', () => {
  const g = new T.BufferGeometry()
  const p = [],
    indices = []
  // 三组位置交替，画面里只见第一、三组。第三组更靠左，空间排序会改变叠色。
  for (const x of [1, 200, -1]) {
    const a = p.length / 3
    p.push(x, 0, 0, x + 1, 0, 0, x, 1, 0)
    for (let i = 0; i < 6144; i++) indices.push(a, a + 1, a + 2)
  }
  g.setIndex(indices)
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  const mesh = parcel(new T.Mesh(g, new T.MeshBasicMaterial({ transparent: true, opacity: 0.4 })))
  const runs = draw(mesh, lens([0, 0, 10], [0, 0, 0]))
  assert.deepEqual(Array.from(g.index.array), indices)
  assert.equal(runs.length, 2)
  assert.ok(runs[0].from === 0 && runs[0].to <= runs[1].from && runs[1].to === indices.length)
  assert.equal(count(runs), 2 * 6144)
  assert.deepEqual(g.drawRange, { start: 0, count: Infinity })
})

test('合段总是最省：次数乘单价加上面数，不多于任何别的分法', () => {
  const r = random(41)
  let bridged = 0,
    finer = 0
  for (let round = 0; round < 400; round++) {
    const n = 1 + Math.floor(9 * r()),
      size = Array.from({ length: n }, () => 1 + Math.floor(3 * price * r() ** 3)),
      ends = [[0], [0], []]
    for (let v = 0; v < 3; v++) {
      if (v === 2) ends[2].push(ends[1][n])
      for (let i = 0; i < n; i++) ends[v].push(ends[v][i] + Math.ceil(size[i] * [1, 0.6, 0.2][v]))
    }
    const rows = new Stretches({ trees: [], ends, rises: [0, 1, 2], version: [0, 1, 2], margin: 0 }),
      seen = size.map((_, i) => i).filter(() => r() < 0.7),
      least = seen.map(() => Math.floor(3 * r()))
    rows.seen.set(seen)
    rows.least.set(least)
    rows.count = seen.length
    rows.join()
    // 穷举：下一段到哪里为止、用哪个版本。
    const cheapest = i => {
      if (i === seen.length) return 0
      let best = Infinity
      for (let j = i, most = 2; j < seen.length; j++) {
        most = Math.min(most, least[j])
        const then = price + cheapest(j + 1)
        for (let v = 0; v <= most; v++) best = Math.min(best, then + ends[v][seen[j] + 1] - ends[v][seen[i]])
      }
      return best
    }
    const runs = rows.runs.flatMap(({ from, to, length }, k) =>
      Array.from({ length }, (_, i) => ({ k, from: from[i], to: to[i] }))
    )
    assert.equal(
      runs.reduce((c, { from, to }) => c + price + to - from, 0),
      cheapest(0)
    )
    for (const [i, leaf] of seen.entries()) {
      const by = [0, 1, 2].filter(v =>
        runs.some(q => q.k === +!!v && q.from <= ends[v][leaf] && q.to >= ends[v][leaf + 1])
      )
      assert.equal(by.length, 1)
      assert.ok(by[0] <= least[i], '不能比需要的更粗')
      finer += +(by[0] < least[i])
    }
    bridged += +(runs.length < seen.length)
  }
  assert.ok(bridged > 100 && finer > 50, `合段 ${bridged} 次，改用更细的版本 ${finer} 次`)
})

test('近处没有面时不送空绘制，只有头一次把整份索引传给显卡', () => {
  const twin = new T.Mesh(hand.stones.geometry, hand.stones.material)
  hand.stones.userData.parcels.lend(twin)
  const empty = () => draw(twin, views.俯瞰).filter(d => d.to === d.from).length
  checkValues([empty(), empty(), empty()], [1, 0, 0], '空绘制只应在首次上传时出现')
  // 草坡的原网只在雪地里用到，平时一次也不传。
  for (const mesh of carpets)
    for (const d of draw(mesh, views.盆外))
      assert.ok(!Object.is(d.index, mesh.geometry.index.array), '无雪时使用了草坡的完整索引')
})

test('画面里的面一个不漏，略去的只在画外，或是远处不足两个像素的细屑', () => {
  for (const [name, camera] of Object.entries(views)) {
    const list = planes(camera),
      [ex, ey, ez] = origin(camera, []),
      afar = sparse.at(-1).rise * sharpness(painter(), camera)
    let all = 0,
      sent = 0,
      calls = 0
    for (const mesh of [...sorted, ...carpets]) {
      const draws = draw(mesh, camera),
        { array: index, count: total } = mesh.geometry.index,
        p = mesh.geometry.attributes.position.array
      checkValues(
        mesh.geometry.drawRange,
        { start: 0, count: Infinity },
        `${name} ${mesh.name} 绘制范围未还原`
      )
      all += total / 3
      sent += count(draws)
      calls += draws.length
      for (const { from, to, ok, dust } of leaves(mesh, draws)) {
        if (ok) continue
        for (let f = from; f < to; f++) {
          const a = 3 * index[3 * f],
            b = 3 * index[3 * f + 1],
            c = 3 * index[3 * f + 2]
          if (outside(list, p, a, b, c)) continue
          assert.ok(
            dust && Math.hypot(p[a] - ex, p[a + 1] - ey, p[a + 2] - ez) >= afar,
            `${name} ${mesh.name} 漏了第 ${f} 面`
          )
        }
      }
    }
    assert.ok(sent < 0.5 * all, `${name} 提交 ${Math.round(sent)} / ${all}`)
    assert.ok(calls <= 75, `${name} 绘制 ${calls} 次`)
  }
})

test('影子落进画面或倒影的面都画进阴影图，隔一帧再看也不缺', () => {
  const light = new T.OrthographicCamera(-70, 70, 70, -70, 1, 400)
  light.position.set(90, 120, -20)
  light.lookAt(0, 0, -20)
  light.updateMatrixWorld()
  const way = new T.Vector3(0, 0, -1).transformDirection(light.matrixWorld),
    box = planes(light)
  let spared = 0
  for (const name of ['贴近', '院门前', '桥头', '俯瞰'])
    // 阴影图隔一帧才重画，下一帧的镜头已经转过去：先是从静止起步，再是一直
    // 快转，上一次画影子在两帧以前。
    for (const [before, next] of [
      [0, 0],
      [0, 0.055],
      [0, -0.055],
      [-0.4, 0.2],
      [0.4, -0.2],
      [-1, 0.5],
      [1, -0.5]
    ]) {
      const camera = orbit(name),
        page = planes(orbit(name, next)),
        eye = origin(camera, []),
        // 影子边缘柔和，细屑比画面里早一倍略去。
        afar = (sparse.at(-1).rise * sharpness(painter(), camera)) / 2,
        inside = (x, y, z) => page.every(q => side(q, x, y, z) >= 0)
      for (const mesh of sorted) {
        if (!mesh.castShadow) continue
        const { array: index } = mesh.geometry.index,
          p = mesh.geometry.attributes.position.array,
          skin = mesh.geometry.attributes.skin?.array
        for (let i = 0; i < 2; i++) cast(mesh, orbit(name, before), light)
        const list = leaves(mesh, cast(mesh, camera, light))
        checkValues(
          mesh.geometry.drawRange,
          { start: 0, count: Infinity },
          `${name} ${mesh.name} 阴影绘制范围未还原`
        )
        for (const { from, to, casts, ok, dust } of list) {
          // 院子里标了 32 的零件本来就没有影子，恰好是阴影遍不画的那一类。
          assert.ok(casts || !ok, mesh.name + ' 把没有影子的零件也画了')
          for (let i = 3 * from; i < 3 * to && !next; i++)
            if (!!skin && skin[4 * index[i] + 2] > 31.5 === casts) assert.fail(mesh.name + ' 影子分类不对')
          for (let f = from; f < to && casts; f += next ? 11 : 5) {
            const v = [0, 1, 2].map(k => 3 * index[3 * f + k])
            if (ok || outside(box, p, ...v)) continue
            const [x, y, z] = [0, 1, 2].map(k => (p[v[0] + k] + p[v[1] + k] + p[v[2] + k]) / 3)
            if (dust && Math.hypot(x - eye[0], y - eye[1], z - eye[2]) >= afar) continue
            spared++
            for (let s = 0; s < 120; s += 1.5) {
              const h = y + s * way.y
              if (
                inside(x + s * way.x, h, z + s * way.z) ||
                inside(x + s * way.x, 2 * water - h, z + s * way.z)
              )
                assert.fail(`${name} 转 ${next}：${mesh.name} 少了第 ${f} 面的影子`)
            }
          }
        }
      }
    }
  assert.ok(spared > 5000, '真正略去的影子只有 ' + spared)
})

test('让位的双胞胎也能借用分段，画完索引和范围都还原', () => {
  const mesh = hand.stones,
    twin = new T.Mesh(mesh.geometry, mesh.material),
    index = mesh.geometry.index
  assert.ok(Object.is(mesh.userData.parcels.lend(twin), twin), '借用分段后应返回原双胞胎网格')
  draw(twin, views.桥头)
  checkValues(
    draw(twin, views.桥头).map(d => [d.from, d.to]),
    draw(mesh, views.桥头).map(d => [d.from, d.to]),
    '双胞胎与原网格绘制分段不同'
  )
  assert.ok(Object.is(mesh.geometry.index, index), '绘制后未恢复原索引对象')
  checkValues(mesh.geometry.drawRange, { start: 0, count: Infinity }, '双胞胎绘制后未恢复原范围')
  // 透明双面材质在 three 里分两次画，这时整块照旧。
  twin.material = mesh.material.clone()
  Object.assign(twin.material, { transparent: true, side: T.DoubleSide, forceSinglePass: false })
  checkValues(
    draw(twin, views.桥头).map(d => [d.from, d.to]),
    [[0, index.count]],
    '透明双面材质应绘制整个索引范围'
  )
})

test('镜头遮挡格子不受面的顺序和粗档影响', () => {
  for (const pick of [o => o.stones, ...[0, 1, 2].map(i => o => o.house.meshes[i])]) {
    const mesh = pick(hand)
    checkValues(occupancy(mesh.geometry, 1.3), occupancy(pick(desk).geometry, 1.3), mesh.name + ' 遮挡格子')
  }
})

test('粗档只挪动容许的距离，封闭的石头、竹竿不会压扁或翻面', () => {
  // 一根弯竹竿，外加真实的沙粒和岸石里隔几颗取一颗。
  const tube = new T.TubeGeometry(
      new T.CatmullRomCurve3([new T.Vector3(), new T.Vector3(0.3, 2, 0), new T.Vector3(0, 4, 0.5)]),
      24,
      0.12,
      10
    ),
    volume = (p, index) => {
      let sum = 0
      for (let i = 0; i < index.length; i += 3) {
        const [a, b, c] = [3 * index[i], 3 * index[i + 1], 3 * index[i + 2]]
        sum +=
          p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) +
          p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2]) +
          p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])
      }
      return sum / 6
    }
  let fewer = 0,
    whole = 0
  for (const g of [tube, desk.sand.geometry, desk.stones.geometry]) {
    const p = g.attributes.position.array,
      index = g.index.array,
      { list, owner } = nets(index),
      stride = g === tube ? 1 : g === desk.sand.geometry ? 97 : 61
    if (g === tube) assert.ok(owner.every(o => o === 0) && list.length === 1)
    for (let i = 0; i < list.length; i += stride) {
      const net = list[i]
      if (!net.rows) continue
      const old = []
      for (let f = 0; f < owner.length; f++)
        if (owner[f] === net.id) old.push(...index.subarray(3 * f, 3 * f + 3))
      for (const { rise } of sparse.slice(1)) {
        const out = []
        thin(net, p, [], rise, out)
        whole += old.length
        fewer += out.length
        assert.ok(out.length && out.length <= old.length)
        const triangles = []
        for (let t = 0; t < out.length; t += 3)
          triangles.push(new T.Triangle(...[0, 1, 2].map(k => new T.Vector3().fromArray(p, 3 * out[t + k]))))
        const at = new T.Vector3(),
          foot = new T.Vector3()
        for (const v of new Set(old)) {
          at.fromArray(p, 3 * v)
          const far = Math.min(...triangles.map(t => t.closestPointToPoint(at, foot).distanceTo(at)))
          // 先抽列再抽行，两次误差各自不超过 rise。
          assert.ok(far <= 2 * rise + 1e-6, `顶点 ${v} 离粗档 ${far}，容许 ${2 * rise}`)
        }
        const a = volume(p, old),
          b = volume(p, out)
        if (g !== desk.stones.geometry) assert.ok(a && b / a > 0.2 && b / a < 1.02, `体积 ${a} → ${b}`)
      }
    }
  }
  assert.ok(fewer < 0.75 * whole, `${whole} → ${fewer}`)
})

test('透视、半平行和平行投影都按真实像素选粗细', () => {
  for (const share of [0, 0.35, 0.9, 1]) {
    const c = flat(lens([40, 90, 120], [0, 0, 0]), share),
      scale = sharpness(painter(), c),
      eye = new T.Vector3(...origin(c, [])),
      ahead = c.getWorldDirection(new T.Vector3()),
      up = new T.Vector3(0, 1, 0).transformDirection(c.matrixWorld)
    for (const depth of [30, 90, 260]) {
      const p = c.position.clone().addScaledVector(ahead, depth),
        rise = eye.distanceTo(p) / scale,
        a = p.clone().project(c),
        b = p.clone().addScaledVector(up, rise).project(c),
        pixels = ((b.y - a.y) * screen.y) / 2
      assert.ok(Math.abs(pixels - blur) < 0.01 * blur, `${share} ${depth} ${pixels}`)
    }
  }
})
