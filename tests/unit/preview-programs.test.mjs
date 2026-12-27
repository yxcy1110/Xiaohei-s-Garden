import assert from 'node:assert/strict'
import test from 'node:test'
import { preparePreview } from '#platform/preview-programs.mjs'

function preview() {
  const mesh = { name: 'skin' },
    ground = { name: 'shadow' },
    camera = {},
    scene = { children: [mesh, ground, { visible: false }] }
  const submitted = []
  const gl = {
    lost: false,
    isContextLost: () => gl.lost,
    flush: () => submitted.push('flush')
  }
  const renderer = {
    getContext: () => gl,
    extensions: { has: name => name === 'KHR_parallel_shader_compile' },
    info: { programs: [] },
    compile(object, eye, root) {
      assert.equal(eye, camera)
      assert.equal(root, scene)
      submitted.push(object)
      this.info.programs.push({
        isReady: () => {
          submitted.push('poll')
          return object.ready
        }
      })
    }
  }
  return {
    gl,
    renderer,
    mesh,
    ground,
    submitted,
    start: () => preparePreview(renderer, scene, camera, mesh, ground)
  }
}

test('两个预览程序都先提交再等待，隐藏的调试层不参与首画', async () => {
  const { mesh, ground, submitted, start } = preview()
  const pending = start()
  assert.deepEqual(submitted, [mesh, ground, 'flush', 'poll'])
  mesh.ready = ground.ready = true
  await pending
  assert.deepEqual(submitted.slice(4), ['poll', 'poll'])
})

test('无并行编译能力时沿用原绘制，丢失或恢复上下文后停止读取旧程序', async () => {
  const fallback = preview()
  fallback.renderer.extensions.has = () => false
  await fallback.start()
  assert.deepEqual(fallback.submitted, [])
  const lost = preview()
  lost.gl.lost = true
  await lost.start()
  assert.deepEqual(lost.submitted, [])
  for (const restored of [false, true]) {
    const { renderer, gl, submitted, start } = preview()
    const pending = start()
    if (restored) renderer.info = { programs: [] }
    else gl.lost = true
    await pending
    assert.equal(submitted.filter(item => item === 'poll').length, 1)
  }
})

test('驱动永不回报完成也能回到常规着色器检查', async t => {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  const { submitted, start } = preview()
  const pending = start()
  now += 2000
  await pending
  assert.equal(submitted.filter(item => item === 'poll').length, 1)
})
