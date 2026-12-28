import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '#three/three.module.js'
import { warmup } from '#game/world/lighting/warmup.mjs'

globalThis.document ??= { hidden: false }

// Reads the objects in the order of WebGLRenderer.compile and notes what
// would select a program at that moment.
function stub() {
  const calls = [],
    shadowMap = { enabled: true },
    info = { programs: [] },
    gl = { lost: false, isContextLost: () => gl.lost }
  const compile = (root, camera, scene) => {
    const rows = []
    root.traverse(o => {
      if (!o.isMesh) return
      const m = o.material
      rows.push({
        name: o.name,
        material: m,
        side: m.side,
        alphaTest: m.alphaTest,
        instanced: !!o.isInstancedMesh,
        coloured: !!o.isInstancedMesh && o.instanceColor !== null
      })
    })
    calls.push({ rows, fog: scene.fog })
  }
  return { calls, gl, shadowMap, info, compile, getContext: () => gl }
}
const mesh = (name, material, cast = true) => {
  const m = new T.Mesh(new T.BoxGeometry(), material)
  m.name = name
  m.castShadow = cast
  return m
}

test('隐藏的投影物也提前编译，面向、镂空和自定义深度材质与阴影绘制一致', async () => {
  const scene = new T.Scene(),
    r = stub()
  scene.fog = new T.FogExp2(0xffffff, 0.01)
  const own = new T.ShaderMaterial(),
    snow = mesh('枝雪', new T.MeshLambertMaterial({ side: T.DoubleSide }))
  snow.customDepthMaterial = own
  snow.visible = false
  const wall = mesh('墙', new T.MeshLambertMaterial({ alphaToCoverage: true }))
  // A child casts no shadow of its own and must not be compiled without fog.
  wall.add(mesh('窗', new T.MeshLambertMaterial(), false))
  scene.add(
    snow,
    wall,
    mesh('背面', new T.MeshLambertMaterial({ side: T.BackSide })),
    mesh('指定', new T.MeshLambertMaterial({ side: T.DoubleSide, shadowSide: T.BackSide })),
    mesh('两层', [new T.MeshLambertMaterial(), new T.MeshLambertMaterial({ alphaTest: 0.3 })]),
    mesh('水', new T.MeshLambertMaterial(), false)
  )
  const { fog } = scene,
    paint = wall.material
  await warmup(r, {}).submit(scene)
  const { rows, fog: during } = r.calls.at(-1)
  assert.equal(during, null)
  assert.equal(scene.fog, fog)
  assert.deepEqual(
    rows.map(q => [q.name, q.side, q.alphaTest]),
    [
      ['枝雪', T.DoubleSide, 0],
      ['墙', T.BackSide, 0.5],
      ['背面', T.FrontSide, 0],
      ['指定', T.BackSide, 0],
      ['两层', T.BackSide, 0],
      ['两层', T.BackSide, 0.3]
    ]
  )
  assert.equal(rows[0].material, own)
  assert.ok(
    rows.slice(1).every(q => q.material.isMeshDepthMaterial && q.material.depthPacking === T.RGBADepthPacking)
  )
  // Nothing in the scene has changed hands.
  assert.equal(wall.material, paint)
  assert.equal(paint.side, T.FrontSide)
  assert.equal(wall.children.length, 1)
  assert.equal(snow.visible, false)
})

test('运行中才上色的实例网格同时准备两种程序，画面和影子都不遗漏', async () => {
  const scene = new T.Scene(),
    r = stub(),
    dust = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 4),
    coin = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 7),
    ready = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 2)
  dust.name = '尘'
  coin.name = '钱'
  ready.name = '已上色'
  coin.castShadow = true
  ready.setColorAt(0, new T.Color())
  scene.add(dust, coin, ready)
  await warmup(r, {}).submit(scene)
  const [paints, shadows] = r.calls.map(c => c.rows.map(q => [q.name, q.instanced, q.coloured]))
  assert.deepEqual(paints, [
    ['尘', true, true],
    ['钱', true, true]
  ])
  assert.deepEqual(shadows, [
    ['钱', true, false],
    ['钱', true, true]
  ])
  assert.equal(dust.instanceColor, null)
  assert.equal(coin.instanceColor, null)
})

test('关闭阴影时不提交影子，编译出错也会还原场景的雾', async () => {
  const scene = new T.Scene(),
    r = stub()
  scene.fog = new T.Fog(0)
  scene.add(mesh('石', new T.MeshLambertMaterial()))
  const { fog } = scene
  r.shadowMap.enabled = false
  await warmup(r, {}).submit(scene)
  assert.equal(r.calls.length, 1)
  r.shadowMap.enabled = true
  r.compile = (root, camera, s) => {
    if (s.fog === null) throw Error('驱动出错')
  }
  await assert.rejects(warmup(r, {}).submit(scene), /驱动出错/)
  assert.equal(scene.fog, fog)
})

// `after` is the number of questions until the driver has linked it.
function program(after, log) {
  const p = {
    asked: 0,
    reads: 0,
    isReady: () => ++p.asked > after,
    getUniforms() {
      log.push(p)
      p.reads++
      p.early = p.asked <= after
    }
  }
  return p
}
test('全部链接完成才读取日志，每个程序只读一次，进度只增不减', async () => {
  const r = stub(),
    log = [],
    seen = [],
    all = [program(0, log), program(3, log), program(6, log)]
  r.info.programs = all
  const late = program(1, log)
  await warmup(r, {}).settle(share => {
    seen.push(share)
    // Another module submits its own scene in the meantime.
    if (seen.length === 2) all.push(late)
    if (all[2].asked <= 6) assert.equal(log.length, 0)
  })
  assert.equal(log.length, 4)
  assert.ok(all.every(p => p.reads === 1 && !p.early))
  assert.equal(seen.at(-1), 1)
  assert.ok(seen.length > 4 && seen.every((v, i) => v <= 1 && v >= (i ? seen[i - 1] : 0)))
})
test('显卡上下文丢失时停止等待，不会停在加载画面', async () => {
  const r = stub(),
    never = program(Infinity, [])
  r.info.programs = [never]
  let turns = 0
  await warmup(r, {}).settle(() => {
    if (++turns === 3) r.gl.lost = true
  })
  assert.equal(never.reads, 0)
  assert.ok(turns >= 3)
})
test('大批程序分片读取，中途让出主线程', async () => {
  const r = stub()
  const slow = () => {
    const p = program(0, [])
    p.getUniforms = () => {
      const t = performance.now()
      while (performance.now() - t < 3) {
        /* one busy driver reply */
      }
    }
    return p
  }
  r.info.programs = Array.from({ length: 20 }, slow)
  let turns = 0
  const timer = setInterval(() => turns++, 1)
  await warmup(r, {}).settle()
  clearInterval(timer)
  assert.ok(turns >= 5, '只让出 ' + turns + ' 次')
})

// Give the simulated driver one job per distinct material, including hidden
// meshes and children. No test depends on how quickly the host compiles GLSL.
function driver(t, after = 1, cores = 8) {
  t.mock.getter(navigator, 'hardwareConcurrency', () => cores)
  const r = stub(),
    { compile, info } = r,
    seen = new Set(),
    peaks = [],
    scene = new T.Scene()
  scene.fog = new T.Fog(0)
  const shared = new T.MeshBasicMaterial()
  for (let i = 0; i < 10; i++) {
    const parent = mesh('外' + i, shared)
    parent.visible = false
    parent.add(mesh('内' + i, new T.MeshBasicMaterial()))
    scene.add(parent)
  }
  r.extensions = { has: name => name === 'KHR_parallel_shader_compile' }
  r.compile = (root, camera, target) => {
    assert.equal(target, scene)
    compile(root, camera, target)
    for (const { material } of r.calls.at(-1).rows) {
      if (seen.has(material)) continue
      seen.add(material)
      info.programs.push(program(after, []))
    }
  }
  r.gl.flush = () => peaks.push(info.programs.filter(p => p.asked <= after).length)
  return { scene, r, peaks }
}

test('上色过程中每批提交后就能刷新进度，不等到读取链接日志', async t => {
  const { r, scene, peaks } = driver(t, 2)
  const warm = warmup(r, {})
  const seen = []
  await warm.enqueue(scene, share => {
    assert.equal(peaks.length, seen.length + 1)
    seen.push(share)
  })
  assert.ok(seen.length >= 3)
  assert.ok(seen.every((n, i) => n > (seen[i - 1] ?? 0) && n <= 1))
  assert.equal(seen.at(-1), 1)
  assert.ok(r.info.programs.every(p => p.reads === 0))
  await warm.settle()
})

test('单材质批次取浏览器可见逻辑核心数的一半，向下取整且至少两个', async t => {
  for (const [cores, limit] of [
    [1, 2],
    [4, 2],
    [7, 3],
    [12, 6],
    [16, 8],
    [20, 10]
  ]) {
    const { r, scene, peaks } = driver(t, 0, cores)
    await warmup(r, {}).enqueue(scene)
    assert.equal(Math.max(...peaks), limit, cores + ' 个逻辑核心')
    assert.equal(r.info.programs.length, 11)
    t.mock.restoreAll()
  }
})

test('等待空位再提交下一批，隐藏子网格只走一次，切到后台再回来也能完成', async t => {
  const { r, scene, peaks } = driver(t)
  const warm = warmup(r, {})
  const names = []
  scene.traverse(m => m.isMesh && names.push(m.name))
  const first = scene.children[0],
    child = first.children[0]
  try {
    const start = warm.enqueue(scene)
    document.hidden = true
    await new Promise(resolve => setTimeout(resolve, 0))
    assert.equal(peaks.length, 1)
    document.hidden = false
    await start
    await warm.settle()
  } finally {
    document.hidden = false
  }
  assert.deepEqual(
    r.calls.flatMap(c => c.rows.map(q => q.name)),
    names
  )
  assert.equal(child.parent, first)
  assert.ok(peaks.length > 1 && Math.max(...peaks) < 8)
  assert.equal(r.info.programs.length, 11)
  assert.ok(r.info.programs.every(p => p.reads === 1 && !p.early))
})

test('不支持并行编译时直接编译，仍检查每个程序', async t => {
  const { r, scene } = driver(t, 0)
  r.extensions.has = () => false
  const warm = warmup(r, {})
  await warm.enqueue(scene)
  await warm.settle()
  assert.equal(r.calls.length, 1)
  assert.equal(r.info.programs.length, 11)
  assert.ok(r.info.programs.every(p => p.reads === 1))
})

test('等待后续批次时丢失上下文会取消排队，影子不会把雾留在关闭状态', async t => {
  const { r, scene } = driver(t, Infinity)
  const { fog } = scene
  scene.traverse(m => {
    if (m.isMesh) m.customDepthMaterial = new T.MeshDepthMaterial()
  })
  const warm = warmup(r, {})
  setTimeout(() => {
    assert.equal(scene.fog, fog)
    r.gl.lost = true
  }, 0)
  await warm.submit(scene)
  await warm.settle()
  assert.ok(r.calls.every(c => c.fog === null))
  assert.ok(r.info.programs.length > 0 && r.info.programs.length < 20)
  assert.ok(r.info.programs.every(p => !p.reads))
})

test('驱动一直不回报完成时退回同步检查，后续批次仍不遗漏', async t => {
  const { r, scene } = driver(t, Infinity)
  let clock = 0
  t.mock.method(performance, 'now', () => clock)
  const warm = warmup(r, {})
  setTimeout(() => (clock += 20000), 0)
  await warm.enqueue(scene)
  await warm.settle()
  assert.equal(r.info.programs.length, 11)
  assert.ok(r.info.programs.every(p => p.reads === 1))
})
