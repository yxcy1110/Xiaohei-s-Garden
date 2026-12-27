import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { artifacts, mkdir, resolve } from '#tools/lib/paths.mjs'
import { temporary } from '#tools/lib/temporary.mjs'
import { recordCommands } from '#tests/render/mobile/commands.mjs'
import {
  bodyProblems,
  costOf,
  cpuBetween,
  hostTimes,
  ownFrames,
  ownProblems,
  refreshRate,
  sceneCosts,
  sceneProblems,
  tally,
  threadsOf
} from '#tests/render/mobile/cost.mjs'
import { kind, outputFile } from '#tests/render/mobile/output.mjs'
import { address, modeOf } from '#tests/render/mobile/page.mjs'
import { tourProblems } from '#tests/render/mobile/scenes.mjs'

const process = (type, id, cpuTime) => ({ type, id, cpuTime })

test('CPU 时间按进程求差，中途出现、消失和换人的进程不会算错', () => {
  const from = [
    process('browser', 10, 5),
    process('GPU', 11, 2),
    process('renderer', 12, 8),
    process('renderer', 13, 1),
    process('utility', 14, 3)
  ]
  const to = [
    process('browser', 10, 5.1),
    process('GPU', 11, 2.5),
    process('renderer', 12, 9),
    // 13 has gone. 14 is a new process with an old number, 15 a new one.
    process('utility', 14, 0.2),
    process('renderer', 15, 0.25),
    process('renderer', 0, 99),
    process('GPU', 16, NaN)
  ]
  const ms = cpuBetween(from, to)
  assert.deepEqual(
    [ms.page, ms.gpu, ms.browser, ms.other, ms.total].map(v => Math.round(v)),
    [1250, 500, 100, 200, 2050]
  )
  assert.deepEqual(ms.gone.sort(), ['other', 'page'])
  assert.equal(ms.skipped, 2)
})

const cores = (busy, idle) => hostTimes([{ times: { user: busy, nice: 0, sys: 0, idle, irq: 0 } }])
const at = (at, tick, cpu, host) => ({ at, tick, host, processes: [process('renderer', 1, cpu)] })

test('CPU 分别按实际秒和 120 步折算，别的程序占用另算', () => {
  const cost = costOf({ from: at(1000, 600, 1, cores(0, 0)), to: at(3000, 720, 2, cores(6000, 10000)) })
  assert.equal(cost.seconds, 2)
  assert.equal(cost.perSecond.page, 500)
  // Half the steps in the same time cost twice as much each.
  assert.equal(cost.per120Steps.page, 1000)
  assert.deepEqual(cost.host, { busy: 37.5, others: 31.3, crowded: true })
  const opening = costOf({ from: at(0, null, 0, cores(0, 0)), to: at(1000, null, 1, cores(0, 0)) })
  assert.equal(opening.per120Steps, null)
  assert.equal(opening.host.crowded, null)
})

const row = (frame, phase, more) => ({
  frame,
  phase,
  end: frame * 10,
  interval: frame > 1 ? 10 : null,
  raf: 8,
  main: 4,
  steps: 1,
  hits: frame,
  misses: 0,
  lost: 0,
  action: '站立',
  weather: '晴夏',
  ...more
})
const scene = (name, from, to) => ({ name, from, to })

test('首帧归入开场，每个场景只统计自己的帧', () => {
  const rows = Array.from({ length: 30 }, (_, i) =>
    row(i + 1, i < 5 ? '首屏' : i < 15 ? '开场' : i < 18 ? '开场之后' : '自主', {
      misses: i < 18 ? 0 : i - 17
    })
  )
  const scenes = [
    scene('打开', at(0, null, 0, cores(0, 0)), at(100, null, 1, cores(50, 50))),
    scene('开场', at(100, 0, 1, cores(50, 50)), at(250, 15, 2, cores(90, 90))),
    scene('自主', at(280, 18, 2, cores(90, 90)), at(400, 30, 3, cores(150, 200)))
  ]
  const data = { rows, origin: 0, initial: { end: 0, hits: 0, misses: 0, lost: 0 } }
  const costs = sceneCosts(scenes, data)
  assert.deepEqual(
    costs.map(s => [s.name, s.frames]),
    [
      ['打开', 0],
      ['开场', 15],
      ['自主', 12]
    ]
  )
  assert.equal(costs[2].late, 50)
  assert.deepEqual(sceneProblems(costs, ['打开', '开场', '自主']), [])

  // The same tour with something missing in each place.
  assert.match(sceneProblems(costs, ['全景'])[0], /全景：没有测到/)
  const empty = sceneCosts(scenes, { ...data, rows: rows.filter(r => r.phase !== '自主') })
  assert.ok(sceneProblems(empty, []).some(t => /自主：只画了 0 帧/.test(t)))
  const still = sceneCosts([scenes[0], scenes[1], { ...scenes[2], to: at(400, 18, 3, cores(0, 0)) }], data)
  assert.ok(sceneProblems(still, []).some(t => /自主：游戏时钟没有前进/.test(t)))
  const blind = sceneCosts([{ ...scenes[0], to: { ...scenes[0].to, processes: [] } }], data)
  assert.ok(sceneProblems(blind, []).some(t => /打开：没有读到网页进程/.test(t)))
})

test('刷新率取最短的一拍，跳拍的慢帧不会拉低它', () => {
  assert.equal(refreshRate([8.3, 8.4, 16.7, 25, 16.6, 8.3, 33, 16.7, 0]), 120)
  assert.equal(refreshRate([]), null)
})

test('主线程是网页进程的一部分，其余才是姿势等线程，读不到时留空', () => {
  assert.deepEqual(threadsOf(3000, 1, 2.25), { main: 1250, threads: 1750 })
  // A new process starts at zero, and the two clocks tick at different times.
  assert.deepEqual(threadsOf(900, 5, 0.5), { main: 500, threads: 400 })
  assert.deepEqual(threadsOf(100, 0, 0.11), { main: 100, threads: 0 })
  assert.deepEqual(threadsOf(100, null, null), { main: null, threads: null })
  const from = { ...at(0, 0, 1, cores(0, 0)), main: 1 },
    to = { ...at(2000, 240, 4, cores(9000, 9000)), main: 2 }
  const { perSecond, per120Steps } = costOf({ from, to })
  assert.deepEqual(
    [perSecond.page, perSecond.main, perSecond.threads, perSecond.total],
    [1500, 500, 1000, 1500]
  )
  assert.equal(per120Steps.main + per120Steps.threads, per120Steps.page)
  delete to.main
  assert.equal(costOf({ from, to }).perSecond.main, null)
})

test('画帧率用游戏自己的帧数和网页时钟，回调再多也不算', () => {
  const from = { ...at(0, 0, 0, cores(0, 0)), frames: 100, now: 5000 },
    to = { ...at(2100, 240, 1, cores(9, 9)), frames: 220, now: 7000 }
  const data = { rows: [], origin: 0, initial: {} },
    [cost] = sceneCosts([scene('自主', from, to)], data)
  assert.deepEqual([cost.drawn, cost.drawnPerSecond], [120, 60])
  const [old] = sceneCosts([scene('自主', at(0, 0, 0, cores(0, 0)), at(9, 9, 1, cores(9, 9)))], data)
  assert.equal(old.drawnPerSecond, null)
})

test('新版应自动进入手持模式并关物理，旧版应开物理，网址强制时照网址', () => {
  const check = (handset, physics, asked) => {
    const { text, problems } = modeOf({ handset, physics }, asked)
    return [text, problems.length]
  }
  assert.deepEqual(check(true, false), ['手持模式开，由网页自动判断。物理默认关', 0])
  assert.deepEqual(check(null, true), ['旧版，没有手持模式。物理默认开', 0])
  assert.deepEqual(check(false, true, '0'), ['手持模式关，由网址 mobile=0 强制。物理默认开', 0])
  assert.deepEqual(check(true, false, '1'), ['手持模式开，由网址 mobile=1 强制。物理默认关', 0])
  assert.deepEqual(check(null, true, '0'), ['旧版，没有手持模式，mobile=0 不起作用。物理默认开', 0])
  assert.equal(check(false, true)[1], 1)
  assert.equal(check(true, true)[1], 1)
  assert.equal(check(null, false)[1], 1)
  assert.equal(check(true, false, '0')[1], 1)
  assert.match(address(resolve('网页.html'), '0'), /\.html\?mobile=0$/)
  assert.match(address(resolve('网页.html')), /\.html$/)
})

test('物理关着时不许有残余形变，中途不许变', () => {
  const body = more => ({ body: { enabled: false, mix: 0, bent: 0, failed: false, ...more } }),
    check = (from, to, physics) => bodyProblems([scene('跑跳', from, to)], physics)
  assert.deepEqual(check(body(), body(), false), [])
  assert.deepEqual(check({}, {}, true), [])
  assert.match(check(body(), body({ enabled: true }), false).join(), /物理中途打开/)
  assert.match(check(body(), body({ mix: 0.1 }), false).join(), /仍带着形变/)
  assert.match(check(body({ bent: 0.01 }), body(), false).join(), /仍带着形变/)
  const on = body({ enabled: true, mix: 1, bent: 0.2 })
  assert.deepEqual(check(on, on, true), [])
  assert.match(check(on, body({ ...on.body, failed: true }), true).join(), /求解失败/)
})

const painted = (labels, more) => ({
  ...{ commands: 9, draws: 5, triangles: 50, instances: 0, uploads: 0, uploadBytes: 0 },
  ...{ clears: 1, blits: 0, shaders: 0, force: false, moved: 0 },
  passes: ['主画面', ...labels].map(label => ({ label, size: [8, 8], draws: 1, triangles: 10, clears: 1 })),
  ...more
})
test('普通帧必须轮流画阴影和倒影，强制重画和大步移动另算', () => {
  const shade = painted(['阴影']),
    pond = painted(['倒影']),
    both = more => painted(['阴影', '倒影'], more)
  const check = (rows, more) => {
    const from = { tick: 0, frames: 0, solves: 0 },
      to = { tick: 8, frames: rows.filter(r => !r.force).length, solves: 0 }
    const own = ownFrames('近水埠头', { rows, from, to, turns: true, physics: false, ...more })
    return [own, ownProblems(own, true).join()]
  }
  const [own, none] = check([shade, pond, shade, pond])
  assert.deepEqual([own.shadeOnly, own.pondOnly, own.both, own.forced, none], [2, 2, 0, 0, ''])
  assert.equal(own.passes.find(p => p.label === '倒影').every, '2/4')
  assert.match(check([shade, pond, both()])[1], /1 个普通帧同时画了/)
  // A jump of the kitten renews both. So does a picture asked for by hand,
  // which has no business among those the game draws by itself.
  assert.equal(check([shade, pond, both({ moved: 5 })])[1], '')
  assert.match(check([shade, pond, both({ force: true })])[1], /1 帧是强制重画/)
  assert.match(check([shade, shade])[1], /没有轮流画/)
  // Without turns every picture has both, as it always had.
  assert.equal(check([both(), both()], { turns: false })[1], '')
  const end = solves => ({ to: { tick: 8, frames: 2, solves } })
  assert.match(check([shade, pond], end(3))[1], /物理关着，软体仍求解了 3 次/)
  assert.match(check([shade, pond], { physics: true })[1], /物理开着，软体却没有求解/)
  assert.equal(check([shade, pond], { ...end(8), physics: true })[1], '')
  assert.match(check([shade, pond, shade, pond], end(0))[1], /实际画了 4 帧，游戏只记了 2 帧/)
  assert.throws(() => check([]), /一帧也没有画/)
})

test('走错地方、没跑起来或到了后台，都不算有效样本', () => {
  const state = more => ({ auto: true, zoom: 14, x: 0, z: 0, hidden: false, ...more })
  const check = (name, more, actions = []) =>
    tourProblems([scene(name, state(more), state(more))], [{ name, actions }]).length
  assert.equal(check('自主', {}), 0)
  assert.equal(check('自主', { auto: false }), 1)
  assert.equal(check('全景', { zoom: 304 }), 0)
  assert.equal(check('全景', { zoom: 14 }), 1)
  assert.equal(check('近水埠头', { x: 99 }), 1)
  assert.equal(check('跑跳', {}, ['疾跑', '跳跃']), 0)
  assert.equal(check('跑跳', {}, ['疾跑']), 1)
  assert.equal(check('自主', { hidden: true }), 1)
})

test('报告只能新建在 artifacts 里，或覆盖自己的旧报告', () =>
  temporary('mobile', folder => {
    const own = path.join(folder, '旧报告.json'),
      other = path.join(folder, '别的.json')
    fs.writeFileSync(own, JSON.stringify({ kind }))
    fs.writeFileSync(other, '{"game":{}}')
    assert.equal(outputFile(own), own)
    assert.equal(outputFile(path.join(folder, '新', '报告.json')), path.join(folder, '新', '报告.json'))
    assert.throws(() => outputFile(other), /不覆盖/)
    assert.throws(() => outputFile(path.join(folder, '报告.html')), /\.json/)
    assert.throws(() => outputFile(resolve('package.json')), /只能放在/)
    assert.throws(() => outputFile(path.join(artifacts, '..', '报告.json')), /只能放在/)
    // A link inside the folder must not lead out of it. Both ends are empty
    // folders made here, so cleaning up can never follow it anywhere else.
    const base = mkdir(folder, '里面'),
      link = path.join(base, '出口')
    fs.symlinkSync(mkdir(folder, '外面'), link, 'junction')
    assert.throws(() => outputFile(path.join(link, '报告.json'), base), /只能放在/)
    fs.unlinkSync(link)
    assert.ok(outputFile(path.join(base, '报告.json'), base))
  }))

// Just enough of a context to call. The numbers are those of the standard.
const constants = {
  TRIANGLES: 4,
  TRIANGLE_STRIP: 5,
  TRIANGLE_FAN: 6,
  ARRAY_BUFFER: 34962,
  ELEMENT_ARRAY_BUFFER: 34963,
  TEXTURE_2D: 3553,
  TEXTURE_3D: 32879,
  TEXTURE_CUBE_MAP: 34067,
  TEXTURE_CUBE_MAP_POSITIVE_X: 34069,
  TEXTURE0: 33984,
  READ_FRAMEBUFFER: 36008,
  RED: 6403,
  RGBA: 6408,
  RGBA8: 32856,
  RGBA16F: 34842,
  DEPTH_COMPONENT24: 33190
}
const calls =
  `bindVertexArray bindBuffer bufferData bufferSubData deleteBuffer activeTexture bindTexture texStorage2D
  texImage2D texSubImage2D generateMipmap deleteTexture bindRenderbuffer renderbufferStorage
  renderbufferStorageMultisample deleteRenderbuffer bindFramebuffer viewport clear blitFramebuffer
  drawArrays drawElements drawArraysInstanced drawElementsInstanced useProgram`.split(/\s+/)

function context(t, extend) {
  class WebGL2RenderingContext {}
  Object.assign(WebGL2RenderingContext.prototype, constants)
  for (const name of calls) WebGL2RenderingContext.prototype[name] = () => name
  extend?.(new WebGL2RenderingContext())
  Object.assign(globalThis, { WebGL2RenderingContext, window: {} })
  t.after(() => {
    delete globalThis.WebGL2RenderingContext
    delete globalThis.window
  })
  recordCommands()
  return { gl: new WebGL2RenderingContext(), record: globalThis.window.glRecord }
}

test('逐次绘制累计实例三角形，并按目标分开', t => {
  const { gl, record } = context(t),
    shadow = {},
    samples = {},
    plain = {}
  gl.useProgram({})
  assert.equal(record.stop().commands, 1)
  // Nothing counts while no frame is being recorded.
  gl.drawArrays(4, 0, 300)
  record.label(shadow, '阴影')
  record.label(samples, '主画面')
  record.label(plain, '主画面')

  record.start()
  gl.bindFramebuffer(36160, shadow)
  gl.viewport(0, 0, 2048, 2048)
  assert.equal(gl.drawElements(4, 30, 5123, 0), 'drawElements')
  gl.bindFramebuffer(36160, samples)
  gl.viewport(0, 0, 720, 1600)
  record.subject('草')
  gl.drawElementsInstanced(4, 12, 5123, 0, 1000)
  record.subject('')
  gl.drawArraysInstanced(5, 0, 6, 10)
  // Reading from another target leaves the drawing where it was.
  gl.bindFramebuffer(36008, shadow)
  gl.drawArrays(1, 0, 50)
  gl.bindFramebuffer(36009, plain)
  gl.blitFramebuffer()
  gl.clear(256)
  gl.bindFramebuffer(36160, null)
  gl.drawArrays(4, 0, 3)
  const frame = record.stop()
  assert.deepEqual([frame.draws, frame.triangles, frame.instances, frame.blits], [5, 4051, 1010, 1])
  const pass = label => {
    const { size, draws, triangles } = frame.passes.find(p => p.label === label)
    return [size.join('×'), draws, triangles]
  }
  assert.deepEqual(pass('阴影'), ['2048×2048', 1, 10])
  assert.deepEqual(pass('主画面'), ['720×1600', 3, 4040])
  assert.deepEqual(pass('上屏'), ['720×1600', 1, 1])
  assert.deepEqual(frame.items[0], { name: '草', draws: 1, triangles: 4000 })
})

// A chip that needs a millisecond for each drawing and answers at once.
function chip(gl, answer = {}) {
  const proto = Object.getPrototypeOf(gl),
    state = { open: null, made: 0, deleted: 0, disjoint: false, ready: true, ...answer }
  const { drawArrays } = proto
  Object.assign(proto, {
    QUERY_RESULT: 34918,
    QUERY_RESULT_AVAILABLE: 34919,
    getExtension: () => ({ TIME_ELAPSED_EXT: 35007, GPU_DISJOINT_EXT: 36795 }),
    getParameter: () => state.disjoint,
    createQuery: () => (state.made++, { time: 0 }),
    deleteQuery: () => state.deleted++,
    beginQuery(at, query) {
      assert.equal(state.open, null, '同时只能有一个计时')
      state.open = query
    },
    endQuery: () => (state.open = null),
    getQueryParameter: (query, what) => (what === 34919 ? state.ready : query.time),
    drawArrays() {
      if (state.open) state.open.time += 1e6
      return drawArrays.apply(this, arguments)
    }
  })
  return state
}
test('GPU 时间按目标分开，被打断、没答复或不支持时留空，不算失败', async t => {
  const plain = context(t)
  assert.equal(plain.record.timer.start(plain.gl), false)
  assert.equal(await plain.record.timer.read(), null)

  const state = {}
  const { gl, record } = context(t, gl => Object.assign(state, { chip: chip(gl) })),
    shadow = {}
  record.stop()
  record.label(shadow, '阴影')
  const draw = (target, times) => {
    gl.bindFramebuffer(36160, target)
    for (let i = 0; i < times; i++) gl.drawArrays(4, 0, 3)
  }
  function frame(withShadow) {
    assert.equal(record.timer.start(gl), true)
    if (withShadow) draw(shadow, 3)
    draw(null, 2)
    // Bound and left again without drawing anything.
    gl.bindFramebuffer(36160, {})
    draw(null, 1)
    record.timer.stop()
  }
  frame(true)
  frame(false)
  assert.deepEqual(await record.timer.read(), [{ 阴影: 3, 上屏: 3 }, { 上屏: 3 }])
  assert.equal(state.chip.deleted, state.chip.made)
  assert.equal(record.stop(), null)

  frame(true)
  state.chip.disjoint = true
  assert.equal(await record.timer.read(), null)
  state.chip.disjoint = false
  frame(true)
  state.chip.ready = false
  assert.equal(await record.timer.read(30), null)
  assert.equal(state.chip.deleted, state.chip.made)
})

test('显存随申请、多级贴图、多重采样和删除增减', t => {
  const { gl, record } = context(t),
    memory = () => {
      const { buffer, texture, renderbuffer } = record.memory()
      return [buffer, texture, renderbuffer]
    }
  const [a, b, c, picture, target, depth] = Array.from({ length: 6 }, () => ({}))
  gl.bindBuffer(34962, a)
  gl.bufferData(34962, new Float32Array(100), 35044)
  // Every vertex array has an index buffer of its own.
  gl.bindVertexArray({})
  gl.bindBuffer(34963, b)
  gl.bufferData(34963, 60, 35044)
  gl.bindVertexArray(null)
  gl.bindBuffer(34963, c)
  gl.bufferData(34963, new Uint16Array(100), 35044, 10, 20)
  assert.deepEqual(memory(), [500, 0, 0])
  gl.bufferData(34963, 8, 35044)
  assert.deepEqual(memory(), [468, 0, 0])

  gl.activeTexture(33985)
  gl.bindTexture(3553, target)
  gl.texStorage2D(3553, 1, 34842, 10, 10)
  gl.activeTexture(33984)
  gl.bindTexture(3553, picture)
  gl.texImage2D(3553, 0, 32856, 6408, 5121, { width: 8, height: 4 })
  assert.deepEqual(memory(), [468, 800 + 128, 0])
  gl.generateMipmap(3553)
  gl.generateMipmap(3553)
  assert.deepEqual(memory(), [468, 800 + 4 * (32 + 8 + 2 + 1), 0])

  gl.bindRenderbuffer(36161, depth)
  gl.renderbufferStorageMultisample(36161, 2, 33190, 10, 10)
  assert.equal(record.memory().renderbuffer, 800)
  gl.renderbufferStorage(36161, 33190, 10, 10)
  assert.equal(record.memory().renderbuffer, 400)
  const before = record.memory()
  assert.deepEqual(before.unknown, [])
  gl.deleteTexture(target)
  gl.deleteBuffer(a)
  gl.deleteBuffer(a)
  gl.deleteRenderbuffer(depth)
  assert.deepEqual(memory(), [68, 172, 0])
  assert.equal(record.memory().peak, before.peak)

  // Only the part that is read counts as sent, not the whole array.
  record.start()
  gl.texSubImage2D(3553, 0, 0, 1, 8, 1, 6408, 5121, new Uint8Array(128))
  gl.bufferSubData(34963, 0, new Uint16Array(100), 90)
  assert.equal(record.stop().uploadBytes, 32 + 20)
})

test('隔帧才有的倒影按出现次数平均', () => {
  const pass = (label, draws, triangles) => ({ label, size: [8, 8], draws, triangles, clears: 1 }),
    sums = { commands: 9, instances: 0, uploads: 0, uploadBytes: 0, clears: 1, blits: 0, shaders: 0 }
  const full = {
      ...sums,
      draws: 30,
      triangles: 300,
      passes: [pass('主画面', 20, 200), pass('倒影', 10, 100)]
    },
    light = { ...sums, draws: 20, triangles: 200, passes: [pass('主画面', 20, 200)] }
  const items = []
  const sum = tally([full, light, full, light].map(f => ({ ...f, items })))
  assert.deepEqual(sum.draws, { mean: 25, min: 20, max: 30 })
  assert.deepEqual(
    sum.passes.map(p => [p.label, p.every, p.draws, p.triangles]),
    [
      ['主画面', '4/4', 20, 200],
      ['倒影', '2/4', 5, 50]
    ]
  )
  assert.deepEqual([sum.gpu, sum.passes[1].gpu], [null, null])
  // Time is that of the frames that had the pass, not spread over the others.
  const times = [{ 主画面: 2, 倒影: 1 }, { 主画面: 2 }, { 主画面: 2, 倒影: 1 }, { 主画面: 2 }]
  const timed = tally([full, light], times)
  assert.deepEqual([timed.gpu.mean, timed.gpu.worst], [2.5, 3])
  assert.deepEqual(
    timed.passes.map(p => p.gpu),
    [2, 1]
  )
})
