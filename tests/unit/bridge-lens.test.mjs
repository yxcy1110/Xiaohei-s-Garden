// The lens looks over the bridge by itself first. The stone opens only where a
// moderate view isn't enough, and only if the kitten stays hidden. These checks
// hold both halves together: one section of the bridge, one choice of layer at a
// critical height, no hole that flashes while the lens changes sides.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '#three/three.module.js'
import { span } from '#game/world/bridge/span.mjs'
import { CameraRig } from '#game/world/camera/camera-rig.mjs'
import { cutaway } from '#game/world/camera/cutaway.mjs'
import { crest } from '#game/world/camera/lens-slope.mjs'
import { besideSpan, bodyPoints, spanCover, stoneDepth, stoneTop } from '#game/world/camera/span-view.mjs'
import { height, water, bridgeX, bridgeZ, bridgeHalf, length } from '#game/world/terrain/land.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { bridgeSpots } from '../support/bridge-view.mjs'

const deg = 180 / Math.PI,
  swim = water - 0.81 * K
const r = new CameraRig(),
  target = new T.Vector3(),
  right = new T.Vector3(),
  display = { centre: target, support: 0 },
  kit = { g: { o: target }, s: { body: {} }, st: { id: '行走' } }
r.camera.aspect = 1.5
const report = row => JSON.stringify(row)
// A swimmer floats a little below the waterline and bobs with it.
function put(x, z, { level = Infinity, bob = 0 } = {}) {
  const floor = height(x, z, level),
    y = floor < swim ? swim + bob : floor
  display.support = y / K
  target.set(x / K, y / K, z / K)
}
function start(yaw, zoom, angle, freeArch = false) {
  r.reset(yaw / deg)
  Object.assign(r, { zoom, angle, freeArch })
}
const follow = (hard = false) => r.follow(kit, 1 / 60, hard, display)
function pitch() {
  const p = r.camera.position,
    v = r.pivot
  return Math.atan2(p.y - v.y, Math.hypot(p.x - v.x, p.z - v.z)) * deg
}
function cover() {
  const x = target.x * K,
    z = target.z * K
  const body = bodyPoints(
    { x, y: (target.y + 1.15) * K, z },
    right.setFromMatrixColumn(r.camera.matrixWorld, 0)
  )
  return besideSpan(x, z) * spanCover(body, r.camera.position)
}
// The strength of the opening in the stone, as the shader receives it.
function opening() {
  const material = new T.MeshBasicMaterial(),
    mask = cutaway(),
    shader = {
      uniforms: {},
      vertexShader: '#include <project_vertex>',
      fragmentShader: '#include <alphatest_fragment>'
    }
  mask.add([{ material }], 'stone')
  material.onBeforeCompile(shader)
  const mesh = {
    geometry: { boundingSphere: { center: new T.Vector3(0, 1.15 * K, 0) } },
    matrixWorld: new T.Matrix4()
  }
  return (delta = 1 / 60) => {
    mesh.matrixWorld.makeTranslation(target.x * K, target.y * K, target.z * K)
    mask.update(r.camera, { mesh, display }, r.wide, delta)
    return shader.uniforms.cutParams.value.y
  }
}

test('镜头与遮挡读取同一桥形，镜头剖面不低于真实石料', () => {
  for (let z = bridgeZ - length; z <= bridgeZ + length; z += 0.5)
    for (let off = 0; off <= bridgeHalf; off += 0.1) {
      const lens = crest(z, off),
        section = stoneTop(bridgeX + off, z)
      assert.ok(lens > section - 1e-6, '镜头剖面低于石面 ' + report({ z, off, lens, section }))
    }
  // Every corner of the cut stones, with the clearance the lens keeps above them.
  const { base, deck } = span(new T.Group(), {}),
    p = new T.Vector3()
  let upper = 0
  for (const mesh of [base, deck]) {
    mesh.updateWorldMatrix(true, false)
    const at = mesh.geometry.attributes.position
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld)
      const off = Math.abs(p.x - bridgeX)
      if (off > bridgeHalf || Math.abs(p.z - bridgeZ) > length) continue
      const lens = crest(p.z, off)
      upper += p.y > lens - 3
      assert.ok(p.y < lens + 0.7, '石料高过镜头净空 ' + report({ x: p.x, z: p.z, lens, stone: p.y }))
    }
  }
  assert.ok(upper > 1000, '没有扫到桥面石料 ' + upper)
})

test('岸边和水中先靠机位看清小猫，俯角适度，背向石桥时不受影响', () => {
  let hidden = 0,
    count = 0,
    free = 0,
    away = 0
  for (const [name, x, z, level] of bridgeSpots)
    for (const zoom of [5.8, 9.4, 16])
      for (const angle of [-0.1, 0.107, 0.3])
        for (let yaw = 0; yaw < 360; yaw += 10) {
          start(yaw, zoom, angle, level != null && (yaw / 10) % 4 > 1)
          put(x, z, { level })
          follow(true)
          const now = pitch(),
            row = { name, zoom, angle, yaw, now }
          count++
          hidden += cover() > 0.42
          assert.ok(now < 47, '镜头被抬成俯视 ' + report(row))
          const p = r.camera.position
          assert.ok(stoneDepth(p.x, p.y, p.z) <= 0, '镜头停在石头里 ' + report(row))
          // The lens stands on the open side of the kitten.
          const side = Math.abs(x - bridgeX) > bridgeHalf + 4 ? Math.sign(x - bridgeX) : 0
          if (side * Math.sin(yaw / deg) < 0.5 || r.assist) continue
          away++
          free += now < Math.max(angle * deg, 0) + 12
        }
  assert.ok(count > 3000 && away > 100, '取样不足 ' + report({ count, away }))
  assert.ok(hidden <= 5, '石桥仍挡住半只以上小猫的机位 ' + hidden)
  assert.ok(free > away * 0.97, '背向石桥的低角度被抬高 ' + report({ free, away }))
})

const waterside = []
for (const x of [-20, -12, 27, 33]) for (const z of [-14, 4, 13, 22]) waterside.push([x, z])

test('小猫随水浮动时，镜头不在拱下和桥上之间来回切换', () => {
  for (const [x, z] of waterside)
    for (const zoom of [5.8, 9.38, 16])
      for (let yaw = 0; yaw < 360; yaw += 12) {
        start(yaw, zoom, 0.107, true)
        let low = Infinity,
          high = -Infinity
        for (let i = 0; i < 150; i++) {
          put(x, z, { level: water, bob: 0.09 * Math.sin(i / 7) })
          follow(!i)
          if (i < 60) continue
          low = Math.min(low, pitch())
          high = Math.max(high, pitch())
        }
        assert.ok(high - low < 3, '静止机位上下跳动 ' + report({ x, z, zoom, yaw, low, high }))
      }
})

test('缓慢抬头经过临界高度，只换一次层，俯角连续', () => {
  let crossed = 0
  for (const [x, z] of waterside)
    for (const zoom of [5.8, 9.38, 16])
      for (let yaw = 0; yaw < 360; yaw += 15) {
        start(yaw, zoom, -0.1, true)
        put(x, z, { level: water })
        follow(true)
        let above = r.above,
          changes = 0,
          last = pitch()
        for (let i = 0; i < 180; i++) {
          r.orbit(0, 0.6)
          follow()
          const now = pitch()
          // The tilt of the hand comes on top of the pace of the lens.
          assert.ok(
            Math.abs(now - last) < 1.3 + 0.6 * 0.0058 * deg,
            '单帧俯角跳变 ' + report({ x, z, zoom, yaw, i, last, now })
          )
          changes += r.above !== above
          above = r.above
          last = now
        }
        crossed += changes > 0
        assert.ok(changes < 2, '反复换层 ' + report({ x, z, zoom, yaw, changes }))
      }
  assert.ok(crossed > 40, '没有覆盖临界高度 ' + crossed)
})

test('转动镜头换层时石料不闪出洞，持续挡住才平缓让开', () => {
  const open = opening()
  let brief = 0,
    turns = 0,
    opened = 0
  for (const [x, z] of waterside)
    for (const zoom of [5.8, 9.38, 16])
      for (const step of [0.75, 2]) {
        start(0, zoom, 0.107, true)
        put(x, z, { level: water })
        follow(true)
        let last = open(Infinity),
          behind = 0,
          run = 0,
          holes = 0,
          wide = last > 0.2
        for (let i = 1; i * step <= 360; i++) {
          r.yaw = (i * step) / deg
          r.freeArch = true
          follow()
          const now = open(),
            row = { x, z, zoom, step, yaw: i * step, behind, last, now }
          // Frames behind the stone. A gap between two piers takes them back.
          if (cover() > 0.36) {
            behind++
            run++
          } else {
            brief += run > 0 && run < 20
            behind = Math.max(0, Math.min(behind, 60) - 2)
            run = 0
          }
          if (last < 0.01 && now > 0.01) assert.ok(behind >= 20, '刚被挡住就开口 ' + report(row))
          assert.ok(Math.abs(now - last) < 0.14, '开口突变 ' + report(row))
          if (now > 0.2 && !wide) holes++
          wide = now > 0.2 || (wide && now > 0.05)
          last = now
        }
        turns++
        opened += holes
        assert.ok(holes < 3, '一圈内反复开合 ' + report({ x, z, zoom, step, holes }))
      }
  assert.ok(brief > 20, '没有覆盖一闪而过的遮挡 ' + brief)
  assert.ok(opened < turns, '石料开合过于频繁 ' + report({ opened, turns }))
})

test('紧贴桥墙时机位不够，石料持续让开并保持稳定', () => {
  for (const [x, z, yaw] of [
    [21, -20, -90],
    [-6.6, -20, 90]
  ]) {
    const open = opening()
    start(yaw, 9.38, 0.107, true)
    put(x, z, { level: water })
    follow(true)
    assert.ok(cover() > 0.7, '机位没有被挡住')
    let last = 0
    for (let i = 0; i < 180; i++) {
      follow()
      const now = open()
      if (i < 20) assert.ok(now < 0.05, '过早开口 ' + now)
      assert.ok(now >= last - 1e-6, '开口忽大忽小 ' + report({ i, last, now }))
      last = now
    }
    assert.ok(last > 0.9, '持续挡住却没有让开 ' + last)
  }
})

test('小猫在桥面和桥下时石料保持完整', () => {
  const open = opening()
  for (const [x, z, level] of [
    [bridgeX, bridgeZ, Infinity],
    [bridgeX + 5, -18, Infinity],
    [bridgeX, bridgeZ + 24, Infinity],
    [bridgeX, bridgeZ, water],
    [bridgeX - 6, bridgeZ + 5, water]
  ])
    for (const zoom of [5.8, 16])
      for (let yaw = 0; yaw < 360; yaw += 15) {
        start(yaw, zoom, 0.05, true)
        put(x, z, { level })
        follow(true)
        for (let i = 0; i < 90; i++) assert.equal(open(), 0, report({ x, z, level, zoom, yaw }))
      }
})
