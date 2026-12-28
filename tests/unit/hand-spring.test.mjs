import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import * as T from '#three/three.module.js'
import { foreground } from '#game/world/camera/foreground.mjs'
import { occupancy } from '#game/world/camera/occluder.mjs'
import { Environment } from '#game/world/environment.mjs'
import { landUniforms } from '#game/world/lighting/landscape-shader.mjs'
import { earth } from '#game/world/terrain/land.mjs'
import { K } from '#game/world/terrain/units.mjs'

// 断言失败时会把两边完整打印出来逐行对比。一份索引有十几万项，网格还连着整个
// 场景，交给断言会占满内存。所以数据都在这里比完，断言只看真假、个数和短句。
function check(ok, message) {
  const text = String(message)
  assert.ok(!!ok, text.length > 240 ? text.slice(0, 240) + '…' : text)
}
// 正常规模的几倍。几何或绘制一旦失控就在这里停下，后面的循环都以它们为界。
const most = { vertices: 2e5, faces: 4e5, cells: 2e7, draws: 1024 }
function bounded({ name, geometry: g }) {
  const p = g.attributes.position.array,
    index = g.index.array,
    lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity]
  check(
    p.length <= 3 * most.vertices && index.length <= 3 * most.faces,
    `${name} 有 ${p.length / 3} 个顶点、${index.length / 3} 面`
  )
  for (let i = 0; i < p.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], p[i])
    hi[i % 3] = Math.max(hi[i % 3], p[i])
  }
  let last = 0
  for (let i = 0; i < index.length; i++) last = Math.max(last, index[i])
  // 坐标不是有限的数时，格子数也不是，同样通不过。
  const cells = lo.reduce((n, v, k) => n * (Math.floor((hi[k] - v) / 0.75) + 1), 1)
  check(last < p.length / 3 && cells <= most.cells, `${name} 用到顶点 ${last}，遮挡格子 ${cells} 个`)
}

// 与 hand-village 相同：带 ?hand 的一份里 mobile 恒为真。
registerHooks({
  resolve(name, context, next) {
    const found = next(name, context)
    if (!context.parentURL?.endsWith('?hand')) return found
    if (found.url.endsWith('/apps/game/mobile.mjs'))
      return { url: 'data:text/javascript,export const mobile=true', format: 'module', shortCircuit: true }
    return /\/world\/(landscape|terrain)\//.test(found.url) ? { ...found, url: found.url + '?hand' } : found
  }
})
async function build(tail) {
  const load = name => import(import.meta.resolve(`#game/world/landscape/${name}.mjs`) + tail),
    { sources } = await load('spring'),
    { shoreStones } = await load('shore'),
    { u } = landUniforms(new Environment()),
    scene = new T.Scene(),
    pools = sources(scene, u),
    shore = shoreStones(scene, u),
    nearby = foreground()
  for (const mesh of [shore, ...pools.meshes]) bounded(mesh)
  nearby.add([shore, ...pools.meshes], { eye: '(viewMatrix*vec4(p,1.)).xyz', carry: 'varying vec3 p;' })
  scene.updateMatrixWorld()
  const layers = mesh => {
    const { sketch, glaze } = nearby.list.find(o => o.mesh === mesh)
    return [sketch, ...glaze]
  }
  return { ...pools, shore, nearby, layers }
}
const desk = await build(''),
  hand = await build('?hand'),
  hooks = ['onBeforeRender', 'onAfterRender', 'onBeforeShadow', 'onAfterShadow'],
  hooked = m => hooks.some(k => Object.hasOwn(m, k)),
  screen = new T.Vector2(1361, 612)

// 记下每次绘制命令。长度为负时 three 直接返回，为零则仍是一次命令。
function painter(target = null) {
  const list = []
  return {
    list,
    getRenderTarget: () => target,
    getDrawingBufferSize: v => v.copy(screen),
    renderBufferDirect(camera, scene, { index, drawRange: d }, material, object, group) {
      const from = Math.max(0, d.start),
        to = Math.min(index.count, d.start + d.count)
      if (!(to >= from)) return
      if (list.length >= most.draws) throw Error(`${object.name} 一次绘制超过 ${most.draws} 段`)
      list.push({ index: index.array, from: from / 3, to: to / 3, material, object, group })
    }
  }
}
// 次序与 three 的 renderObject 相同：双面的半透明材质先背面后正面，各画一次。
function draw(mesh, camera, { group = null, target } = {}) {
  const r = painter(target),
    { geometry: g, material: m } = mesh,
    twice = m.transparent && m.side === T.DoubleSide && !m.forceSinglePass
  mesh.onBeforeRender(r, null, camera, g, m, group)
  for (let i = 0; i < (twice ? 2 : 1); i++) r.renderBufferDirect(camera, null, g, m, mesh, group)
  mesh.onAfterRender(r, null, camera, g, m, group)
  return r.list.filter(d => d.to > d.from)
}
function cast(mesh, camera, light) {
  const r = painter(),
    { geometry: g, material: m } = mesh
  mesh.onBeforeShadow(r, mesh, camera, light, g, m, null)
  r.renderBufferDirect(light, null, g, m, mesh, null)
  mesh.onAfterShadow(r, mesh, camera, light, g, m, null)
  return r.list.filter(d => d.to > d.from)
}
const count = list => list.reduce((n, d) => n + d.to - d.from, 0),
  whole = ({ geometry: g }) => g.drawRange.start === 0 && g.drawRange.count === Infinity

// 每份索引一个小编号，段就能写成“2:768-1536”这样的短字来比。
const ids = new WeakMap()
let used = 0
function plain({ index, from, to }) {
  if (!ids.has(index)) ids.set(index, ++used)
  return `${ids.get(index)}:${from}-${to}`
}
// 两次绘制是否送出同一批段。相同是空串，不同就说次数、面数和头一处。
function unlike(list, wanted) {
  const [a, b] = [list, wanted].map(l => l.map(plain)),
    n = Math.max(a.length, b.length)
  for (let i = 0; i < n; i++)
    if (a[i] !== b[i])
      return `${a.length} 段 ${count(list)} 面，应为 ${b.length} 段 ${count(wanted)} 面，第 ${i} 段 ${a[i]}，应为 ${b[i]}`
  return ''
}
// 两个类型化数组是否逐位相同，正负零也分开。相同是空串，不同就说几处和头一处。
function apart(a, b) {
  if (a.constructor !== b.constructor || a.length !== b.length)
    return `${a.constructor.name} ${a.length} 项，应为 ${b.constructor.name} ${b.length} 项`
  let n = 0,
    first = 0
  for (let i = a.length - 1; i >= 0; i--)
    if (!Object.is(a[i], b[i])) {
      n++
      first = i
    }
  return n ? `${a.length} 项里 ${n} 项不同，第 ${first} 项 ${a[first]}，应为 ${b[first]}` : ''
}
function same(a, b, what) {
  const off = apart(a, b)
  check(!off, `${what}：${off}`)
}

// 看向哪里、离多远、多高；绕一圈看过去。
const spots = {
  石洞近景: [77.6, 8.6, 33.6, 9, 2],
  穿过岩体: [89.7, 7.4, 34.5, 4, 1],
  水口: [101, 13, -66, 30, 10],
  俯瞰: [95, 5, -50, 60, 70]
}
function lens(name, angle) {
  const [x, y, z, far, up] = spots[name],
    c = new T.PerspectiveCamera(41, screen.x / screen.y, 0.3, 900)
  c.position.set(x + far * Math.sin(angle), y + up, z + far * Math.cos(angle))
  c.lookAt(x, y, z)
  c.updateMatrixWorld()
  return c
}
const turns = 12,
  round = i => (2 * Math.PI * i) / turns
const planes = c =>
  new T.Frustum().setFromProjectionMatrix(
    new T.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)
  ).planes
// 各个面是否可能落在镜头里：三个顶点都在同一侧之外的才算看不见。
function seen(mesh, camera) {
  const p = mesh.geometry.attributes.position.array,
    index = mesh.geometry.index.array,
    out = new Uint8Array(p.length / 3)
  planes(camera).forEach(({ normal: n, constant }, k) => {
    for (let v = 0; v < out.length; v++)
      if (n.x * p[3 * v] + n.y * p[3 * v + 1] + n.z * p[3 * v + 2] + constant < 0) out[v] |= 1 << k
  })
  return Uint8Array.from(
    { length: index.length / 3 },
    (_, f) => +!(out[index[3 * f]] & out[index[3 * f + 1]] & out[index[3 * f + 2]])
  )
}
// 完整索引里每个面画了几遍，很多遍时停在 255。
function drawn(mesh, list) {
  const { array, count: n } = mesh.geometry.index,
    times = new Uint8ClampedArray(n / 3)
  for (const d of list) if (d.index === array) for (let f = d.from; f < d.to; f++) times[f]++
  return times
}

test('岸石两端都分段，水口岩石仅手机分段，动态跌水保持整块', () => {
  for (const mesh of desk.meshes) {
    check(!mesh.userData.parcels && !hooked(mesh), '桌面 ' + mesh.name)
    if (mesh !== desk.sheet) check(!desk.layers(mesh).some(hooked), '桌面让位 ' + mesh.name)
  }
  check(desk.shore.userData.parcels && hooks.every(k => Object.hasOwn(desk.shore, k)), '桌面岸石没有分段')
  check(!desk.shore.userData.parcels.rest, '桌面岸石不应切换到精简索引')
  check(!hand.sheet.userData.parcels && !hooked(hand.sheet), '手机的跌水也装了钩子')
  for (const { sheet } of [desk, hand])
    check(sheet.material.forceSinglePass && sheet.material.side === T.DoubleSide, '跌水不再是双面一遍')
  check(hand.rock.userData.parcels && hooks.every(k => Object.hasOwn(hand.rock, k)), '手机的石头没有分段')
  check(hand.meshes[0] === hand.rock, '第一个网格不是石头')
  assert.equal(hand.rock.material.side, T.FrontSide)
  // 分段的前提：几何就在世界坐标里，也不按材质分组。
  check(hand.rock.matrixWorld.equals(new T.Matrix4()), '石头的世界矩阵不是单位矩阵')
  assert.equal(hand.rock.geometry.groups.length, 0)
})

test('石面、孔洞、遮挡格子和碰撞与桌面版逐位相同，也没有另占索引', () => {
  const [a, b] = [desk, hand].map(o => o.rock.geometry),
    names = g => Object.keys(g.attributes).join('、'),
    keys = ({ index: { array: i } }) =>
      Float64Array.from(
        { length: i.length / 3 },
        (_, f) => (i[3 * f] * 2 ** 17 + i[3 * f + 1]) * 2 ** 17 + i[3 * f + 2]
      ).sort()
  check(names(b) === names(a), `属性 ${names(b)}，应为 ${names(a)}`)
  for (const name of Object.keys(a.attributes)) same(b.attributes[name].array, a.attributes[name].array, name)
  // 三个编号拼成一个数，编号超过 17 位就会混在一起。
  check(a.attributes.position.count < 2 ** 17, '顶点太多 ' + a.attributes.position.count)
  same(keys(b), keys(a), '三角形')
  // 等值面不是行列网，抽稀会在石洞边留缝。真出现粗档时要重新检查。
  const { rest, version } = hand.rock.userData.parcels
  assert.equal(rest.length, 0)
  check(
    version.every(v => v === 0),
    '各级用档 ' + version.join('、')
  )
  // 每块碰撞前面加上它的项数，摊平以后仍分得清。
  const flat = list => Float64Array.from(list.flatMap(s => [s.length, ...s]))
  same(flat(hand.solid), flat(desk.solid), '碰撞')
  const [now, was] = [b, a].map(g => {
    const { bits, cell, ...box } = occupancy(g, 0.75)
    return { bits, box: Float64Array.from([cell, ...Object.values(box).flat()]) }
  })
  same(now.box, was.box, '遮挡格子的范围')
  same(now.bits, was.bits, '遮挡格子')
  same(hand.sheet.geometry.index.array, desk.sheet.geometry.index.array, '跌水索引')
})

test('绕着石洞、岩体、水口和俯瞰一圈，看得见的面一个不漏也不重画', () => {
  const { rock } = hand,
    total = rock.geometry.index.count / 3
  for (const name of Object.keys(spots)) {
    let faces = 0,
      draws = 0
    for (let i = 0; i < turns; i++) {
      const camera = lens(name, round(i)),
        list = draw(rock, camera),
        times = drawn(rock, list),
        need = seen(rock, camera)
      let lost = 0,
        twice = 0
      for (let f = 0; f < total; f++) {
        lost += +(times[f] < need[f])
        twice += +(times[f] > 1)
      }
      check(!lost && !twice, `${name} ${i} 漏画 ${lost} 面，重画 ${twice} 面`)
      check(whole(rock), `${name} ${i} 画完没有还原`)
      faces += count(list) / turns
      draws += list.length / turns
    }
    // 水口和俯瞰时，大半石头本来就在画面里。
    check(faces < (/水口|俯瞰/.test(name) ? 0.75 : 0.6) * total, `${name} 平均 ${faces} / ${total} 面`)
    check(draws < 3, `${name} 平均 ${draws} 次`)
  }
})

// 各个面的影子是否可能落进画面：从顶点顺着光走到最低的地面，中途进过镜头。
function falls(mesh, camera, { x, y, z }) {
  const p = mesh.geometry.attributes.position.array,
    index = mesh.geometry.index.array,
    sides = planes(camera),
    into = new Uint8Array(p.length / 3)
  for (let v = 0; v < into.length; v++) {
    let from = 0,
      to = Math.max(0, (p[3 * v + 1] + 14) / -y)
    for (const { normal: n, constant } of sides) {
      const at = n.x * p[3 * v] + n.y * p[3 * v + 1] + n.z * p[3 * v + 2] + constant,
        way = n.x * x + n.y * y + n.z * z
      if (way > 0) from = Math.max(from, -at / way)
      else if (way < 0) to = Math.min(to, at / -way)
      else if (at < 0) to = -1
    }
    into[v] = +(from <= to)
  }
  return Uint8Array.from(
    { length: index.length / 3 },
    (_, f) => into[index[3 * f]] | into[index[3 * f + 1]] | into[index[3 * f + 2]]
  )
}

test('猛转镜头时，落进下一帧画面的影子都已经画好，石头在画面外也算', () => {
  const { rock } = hand,
    total = rock.geometry.index.count / 3,
    light = new T.OrthographicCamera(-32, 32, 32, -32, 1, 153),
    way = new T.Vector3(),
    frames = 21,
    names = ['石洞近景', '穿过岩体', '水口'],
    speed = (2 * Math.PI) / frames
  let faces = 0,
    aside = 0
  for (const name of names) {
    const [x, y, z] = spots[name]
    light.position.set(x + 58, y + 36, z + 22)
    light.lookAt(x, y, z)
    light.updateMatrixWorld()
    light.getWorldDirection(way)
    const lit = seen(rock, light)
    // 先转起来，余量按实际转速算。
    cast(rock, lens(name, -speed), light)
    for (let i = 0; i < frames; i++) {
      const list = cast(rock, lens(name, speed * i), light),
        times = drawn(rock, list),
        after = lens(name, speed * (i + 1)),
        inside = seen(rock, after),
        need = falls(rock, after, way)
      check(whole(rock), `${name} ${i} 画完影子没有还原`)
      let lost = 0
      for (let f = 0; f < total; f++)
        if (lit[f] && need[f]) {
          aside += +!inside[f]
          lost += +!times[f]
        }
      check(!lost, `${name} ${i} 少了 ${lost} 面的影子`)
      faces += count(list) / frames / names.length
    }
  }
  check(aside > 1e4, '没有遇到石头在画面外的影子 ' + aside)
  check(faces < 0.6 * total, `影子平均 ${faces} / ${total} 面`)
})

test('让位的前层、两层薄色和退远与本体同一矩阵，画同一批段', () => {
  const nothing = new T.PerspectiveCamera(41, 2, 0.3, 1)
  nothing.position.y = 500
  nothing.updateMatrixWorld()
  let coarse = 0
  for (const [view, mesh] of [
    [hand, hand.rock],
    [hand, hand.shore],
    [desk, desk.shore]
  ]) {
    const layers = view.layers(mesh),
      { rest } = mesh.userData.parcels
    assert.equal(layers.length, 4)
    // 整份索引只在各自的第一次里提前送一遍，不属于任何一段。
    for (const m of [mesh, ...layers]) {
      const n = count(draw(m, nothing))
      check(n === 0, `${m.name} 什么都看不见时画了 ${n} 面`)
    }
    for (const name of Object.keys(spots))
      for (let i = 0; i < turns; i += 3) {
        const camera = lens(name, round(i)),
          other = lens('水口', round(i + 1)),
          body = draw(mesh, camera)
        coarse += +body.some(d => d.index === rest)
        for (const m of layers) {
          const at = `${m.name} ${name} ${i}`
          check(m.geometry === mesh.geometry, at + ' 另用了一份几何')
          check(m.matrixWorld === mesh.matrixWorld, at + ' 另用了一份矩阵')
          // 前层画在同样高的另一张图上；各层之间还会夹着别的镜头。
          draw(mesh, other)
          const list = draw(m, camera, { target: m === layers[0] ? { height: screen.y } : null }),
            off = unlike(list, body)
          check(!off, `${at}：${off}`)
          check(
            list.every(d => d.object === m && d.material === m.material),
            at + ' 画的不是自己，或换了材质'
          )
          check(whole(mesh), at + ' 画完没有还原')
        }
      }
  }
  check(coarse > 0, '没有遇到岸石的粗档')
})

test('小猫走到石后才显示让位各层，走开便收起，本体与影子不受影响', () => {
  const { rock, nearby } = hand,
    layers = hand.layers(rock),
    state = (want, when) =>
      check(
        layers.length === 4 && layers.every(m => m.visible === want),
        `${when}，各层显示 ${layers.map(m => m.visible).join('、')}`
      ),
    at = (x, z) => {
      const y = earth(x, z)
      // 视线按距离一步步走，终点必须是有限的数。
      check(Math.abs(y) < 100, `${x}, ${z} 的地面高 ${y}`)
      return {
        mesh: {
          geometry: { boundingSphere: { center: new T.Vector3(x, y + 1.3 * K, z) } },
          matrixWorld: new T.Matrix4()
        },
        display: { support: y / K }
      }
    },
    camera = new T.PerspectiveCamera(41, screen.x / screen.y, 0.065, 1750)
  camera.position.set(77.6, 13, 6)
  camera.lookAt(77.6, 8, 44)
  camera.updateMatrixWorld()
  state(false, '小猫还没来')
  for (let i = 0; i < 2; i++) {
    nearby.update(camera, at(77.6, 44), 0)
    state(true, '小猫在石后')
    for (const m of [rock, ...layers]) check(count(draw(m, camera)) > 0, m.name + ' 一面也没画')
    state(true, '画过之后')
    check(rock.visible && rock.castShadow && layers.every(m => !m.castShadow), '本体或影子变了')
    check(rock.material.depthWrite && !rock.material.transparent, '本体的材质变了')
    // 小猫站在石头前面。
    nearby.update(camera, at(77.6, 18), 0)
    state(false, '小猫在石前')
    check(rock.visible && whole(rock), '收起以后本体没有还原')
  }
})

test('借用的一方若是双面半透明仍整块画两遍，材质的组原样传给每一段', () => {
  const { rock } = hand,
    camera = lens('石洞近景', round(1)),
    part = { start: 0, count: Infinity, materialIndex: 0 },
    glass = new T.Mesh(
      rock.geometry,
      new T.MeshBasicMaterial({ transparent: true, side: T.DoubleSide, forceSinglePass: false })
    ),
    index = rock.geometry.index.array,
    full = { index, from: 0, to: index.length / 3 }
  check(rock.userData.parcels.lend(glass) === glass, '借用后没有交回同一个网格')
  const both = unlike(draw(glass, camera), [full, full])
  check(!both, '双面半透明：' + both)
  glass.material.forceSinglePass = true
  const list = draw(glass, camera, { group: part }),
    off = unlike(list, draw(rock, camera))
  check(list.length > 1 && list.every(d => d.group === part), `${list.length} 段，或组没有传到每一段`)
  check(!off, '只画一遍时：' + off)
  check(whole(rock), '画完没有还原')
})
