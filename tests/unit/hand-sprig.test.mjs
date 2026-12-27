import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from '#three/three.module.js'
import { pagesOf } from '#game/world/plants/sward-pages.mjs'
import { measure, view } from '#game/world/trees/grain.mjs'

function setup(t) {
  const previous = view.value
  t.after(() => (view.value = previous))
  view.value = 400
  const width = 64,
    data = new Uint16Array(width * width * 4)
  for (let i = 4; i < 42; i++)
    for (let j = 20; j < 44; j++) {
      const k = 4 * (i * width + j)
      data[k] = T.DataUtils.toHalfFloat((i + j) % 3)
      data[k + 2] = 0x3c00
    }
  const u = {
      terra: { value: { image: { data, width } } },
      renderBudget: { value: new T.Vector4(1, 1, 1, 1) },
      wind: { value: new T.Vector2() }
    },
    make = () => pagesOf(new T.Group(), u, uniforms => new T.ShaderMaterial({ uniforms })),
    cam = new T.PerspectiveCamera(45, 1.1, 0.1, 1000),
    p = new T.Vector3(0, 1, 0)
  cam.position.set(0, 11, 33)
  cam.lookAt(0, 0, 0)
  cam.updateMatrixWorld()
  return { u, make, cam, p }
}

test('手机草地静止时不查分块。倒影后恢复草量，风、呼吸和微移不重传原页', t => {
  const { u, make, cam, p } = setup(t),
    lawn = make(),
    versions = () => lawn.levels.map(m => m.userData.rows.version),
    boxes = t.mock.method(T.Frustum.prototype, 'intersectsBox').mock,
    renderer = {
      getSize: v => v.set(880, 800),
      getDrawingBufferSize: v => v.set(1320, 1200),
      getRenderTarget: () => ({ height: 300 })
    }
  lawn.update(p, cam, 1, 33)
  const before = versions(),
    visits = boxes.callCount()
  assert.ok(visits > 0)
  for (const m of lawn.levels) {
    assert.ok(m.userData.count > 0)
    m.onBeforeRender(renderer)
    assert.equal(m.geometry.instanceCount, 0)
  }
  renderer.getRenderTarget = () => null
  measure(renderer)
  p.y += 0.002
  u.wind.value.set(0.6, -0.8)
  lawn.update(p, cam, 1, 33)
  assert.equal(boxes.callCount(), visits)
  for (const m of lawn.levels) {
    assert.equal(m.geometry.instanceCount, m.userData.count)
    assert.equal(m.material.uniforms.wind.value, u.wind.value)
  }
  const centre = lawn.levels[0].material.uniforms.centre.value,
    x = centre.x
  p.x = 0.05
  lawn.update(p, cam, 1, 33)
  assert.ok(boxes.callCount() > visits)
  assert.notEqual(centre.x, x)
  assert.deepEqual(versions(), before)
})

test('同层连续改动保留尚未上传的页，转镜、变焦、密度变化和再次可见都与新铺全等', t => {
  const { u, make, p, cam } = setup(t),
    lawn = make(),
    buffers = new Map()
  function check(upload = true, lens = 33) {
    const fresh = make()
    for (const field of [lawn, fresh]) field.update(p, cam, 1, lens)
    assert.deepEqual(lawn.stats, fresh.stats)
    lawn.levels.forEach((mesh, i) => {
      const { rows, count } = mesh.userData,
        ref = fresh.levels[i].userData,
        n = 4 * count
      assert.equal(count, ref.count)
      assert.equal(mesh.geometry.instanceCount, count)
      assert.equal(mesh.visible, count > 0)
      assert.deepEqual(rows.array.subarray(0, n), ref.rows.array.subarray(0, n))
      if (!upload || !count) return
      // Three 初建和设备恢复上传整块，之后只上传标记区间。
      if (!buffers.has(rows)) buffers.set(rows, rows.array.slice())
      const data = buffers.get(rows)
      assert.ok(rows.updateRanges.length <= 1)
      for (const range of rows.updateRanges)
        data.set(rows.array.subarray(range.start, range.start + range.count), range.start)
      rows.clearUpdateRanges()
      assert.deepEqual(data.subarray(0, n), rows.array.subarray(0, n))
    })
  }
  check()
  p.x = 0.2
  check(false)
  const { rows } = lawn.levels[0].userData
  assert.ok(rows.updateRanges[0].start > 0)
  p.x = 0.25
  check()
  u.renderBudget.value.x = 0.65
  check(false)
  check(true, 65)
  check(true, 112)
  cam.zoom = 1.4
  cam.updateProjectionMatrix()
  check(true, 112)
  cam.aspect = 0.48
  cam.updateProjectionMatrix()
  check(true, 112)
  view.value = 200
  check(true, 112)
  cam.lookAt(0, 80, 33)
  cam.updateMatrixWorld()
  check()
  assert.equal(lawn.stats.blades, 0)
  cam.lookAt(0, 0, 0)
  cam.updateMatrixWorld()
  check()
  assert.ok(lawn.stats.blades > 0)
  buffers.clear()
  check()
})

test('换一块较短的草地再放大，原缓冲尾部即使页码相同也不能沿用', t => {
  const { u, make, p } = setup(t),
    width = 272,
    data = new Uint16Array(width * width * 4)
  for (const x of [-66, 65]) data[4 * (139 * width + 136 + x) + 2] = 0x3c00
  u.terra.value.image = { data, width }
  const lawn = make(),
    cam = new T.OrthographicCamera(-7, 7, 7, -7, 1, 100),
    near = lawn.levels[0].userData
  const frame = (x, pixels) => {
    view.value = pixels
    cam.position.set(x, 30, 3)
    cam.lookAt(x, 0, 3)
    cam.updateMatrixWorld()
    lawn.update(p, cam, 1, 33)
    return near.count
  }
  const n = frame(-65, 160),
    { rows } = near,
    uploaded = rows.array.slice()
  assert.equal(rows.version, 1)
  rows.onUploadCallback()
  assert.equal(rows.updateRanges.length, 0)
  frame(-65, 160)
  assert.equal(rows.version, 1)
  const shorter = frame(65, 125)
  assert.ok(shorter > 0 && shorter < n)
  assert.equal(frame(65, 160), n)
  for (let i = 0; i < n; i++) assert.ok(rows.getX(i) > 0)

  // 尚未上传就缩短，显存里末尾仍是左边那块。原地长回去必须补齐。
  frame(65, 125)
  assert.deepEqual(rows.updateRanges, [{ start: 0, count: shorter * 4 }])
  uploaded.set(rows.array.subarray(0, shorter * 4))
  rows.clearUpdateRanges()
  const version = rows.version
  assert.equal(frame(65, 160), n)
  assert.ok(rows.version > version)
  for (const r of rows.updateRanges) uploaded.set(rows.array.subarray(r.start, r.start + r.count), r.start)
  assert.deepEqual(uploaded.subarray(0, n * 4), rows.array.subarray(0, n * 4))
})
