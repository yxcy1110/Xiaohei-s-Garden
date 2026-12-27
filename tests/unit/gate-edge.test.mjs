import test from 'node:test'
import assert from 'node:assert/strict'
import { BufferAttribute, Group, Mesh, Vector4 } from '#three/three.module.js'
import { gateOpening, gateRadius, gates } from '#game/life/gate.mjs'
import {
  bridgeX,
  bridgeZ,
  bridgeHalf,
  stairs,
  stones,
  height,
  start,
  unit
} from '#game/world/terrain/terrain.mjs'
import { quayLine } from '#game/world/terrain/valley.mjs'

function opening() {
  const group = new Group()
  const update = gates(group, { group: new Group() }, [new Vector4(), new Vector4()])
  return (p, frame) => {
    update({ id: '穿梭', home: p, target: p, frame }, { tick: 1 })
    return group.children[frame < 14 ? 0 : 1].geometry.attributes.position
  }
}

test('墨洞只铺在埠头上沿，开合不挂到侧墙，挪回草坡仍随地面', () => {
  const show = opening()
  // A slanting edge cuts a short arc of the rim, or several rings closer in.
  const x = -36 / unit
  for (const setback of [1.48, 0.94]) {
    const z = quayLine(x * unit) / unit - setback
    const p = { x, z, y: height(x, z) }
    for (const frame of [5.4, 27, 28.5, 29.5]) {
      const at = show(p, frame)
      const radius = gateRadius * gateOpening(+(frame >= 14), frame)
      let reach = 0,
        forward = 0,
        drop = 0,
        overhang = 0
      for (let i = 1; i < at.count; i++) {
        const u = at.getX(i),
          v = at.getZ(i)
        drop = Math.max(drop, Math.abs(at.getY(i)))
        overhang = Math.max(overhang, z + v - quayLine((x + u) * unit) / unit)
        if (Math.abs(u) < 1e-6) forward = Math.max(forward, v)
        reach = Math.max(reach, Math.hypot(u, v))
      }
      assert.equal(drop, 0)
      assert.ok(overhang < 1e-6)
      assert.ok(Math.abs(forward - Math.min(setback, radius)) < 0.001)
      assert.ok(Math.abs(reach - radius) < 1e-6)
    }
  }
  const p = { ...start, y: height(start.x, start.z) }
  const at = show(p, 27)
  let slope = 0,
    error = 0
  for (let i = 1; i < at.count; i++) {
    const y = height(p.x + at.getX(i), p.z + at.getZ(i), p.y) - p.y
    error = Math.max(error, Math.abs(y - at.getY(i)))
    slope = Math.max(slope, Math.abs(y))
  }
  assert.ok(slope > 0.04)
  assert.ok(error < 1e-6)
})

test('踏石、桥边和石阶高差仍保留穿梭的整圆', () => {
  const show = opening()
  const full = show(start, 27).array.slice()
  const places = [
    ...stones.flatMap(([x, z, r]) => [
      [x, z],
      [x + r - 0.71, z]
    ]),
    [bridgeX + bridgeHalf - 0.8, bridgeZ],
    [stairs.x, stairs.top],
    [stairs.x + stairs.w / 2 - 0.8, stairs.z - 0.91]
  ]
  for (const [x, z] of places) {
    const at = show({ x, z, y: height(x, z) }, 27)
    let error = 0
    for (let i = 1; i < at.count; i++)
      error = Math.max(error, Math.abs(at.getX(i) - full[3 * i]), Math.abs(at.getZ(i) - full[3 * i + 2]))
    assert.equal(error, 0)
  }
})

test('埠头穿梭藏身时，水侧贴着洞沿收拢，岸侧和台面厚度不受影响', () => {
  const x = -36 / unit,
    setback = 0.94,
    z = quayLine(x * unit) / unit - setback
  const p = { x, z, y: height(x, z) }
  const stage = new Group(),
    group = new Group(),
    mesh = new Mesh()
  const pos = new Float32Array([0, 0.1, 1.3, 0, 0.1, -1.3])
  mesh.geometry.setAttribute('position', new BufferAttribute(pos, 3))
  stage.scale.setScalar(unit)
  stage.add(group)
  group.position.set(p.x, p.y, p.z)
  group.add(mesh)
  stage.updateMatrixWorld(true)
  const update = gates(new Group(), { group, mesh, pos }, [new Vector4(), new Vector4()])
  update({ id: '穿梭', home: p, target: p, frame: 14 }, { tick: 1 })
  assert.ok(pos[2] > setback * 0.9 && pos[2] < setback)
  assert.ok(Math.abs(pos[5] + 1.3) < 1e-6)
  assert.equal(pos[1], pos[4])
  const depth = p.y - group.position.y - pos[1]
  assert.ok(depth > 0 && depth < 0.32)
})
