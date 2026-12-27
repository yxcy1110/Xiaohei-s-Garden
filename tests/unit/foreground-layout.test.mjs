import assert from 'node:assert/strict'
import test from 'node:test'
import { BufferAttribute } from '#three/three.module.js'
import { Craft } from '#game/world/courtyard/farmhouse-kit.mjs'
import { pieces } from '#game/world/camera/foreground.mjs'
import { occupancy } from '#game/world/camera/occluder.mjs'

test('分组家具每顶点用一个浮点编号，与原来的四字节编号逐个对应', () => {
  const craft = new Craft()
  const add = x => craft.box(0, x, 1, 0, 1, 2, 1)
  add(-2)
  assert.equal(craft.geometry().attributes.piece, undefined)
  const expected = new Array(craft.size).fill(0)
  for (let id = 0; id < pieces; id++) {
    craft.piece(id)
    add(3 * id)
    if (id % 2) add(3 * id + 1)
    while (expected.length < craft.size) expected.push(id)
  }
  const mesh = craft.geometry()
  const attr = mesh.attributes.piece
  assert.equal(attr.itemSize, 1)
  assert.equal(attr.normalized, false)
  assert.ok(attr.array instanceof Float32Array)
  assert.equal(attr.count, mesh.attributes.position.count)
  assert.equal(attr.array.byteLength, attr.count * 4)
  assert.deepEqual([...attr.array], expected)
  const old = new Uint8Array(attr.array.byteLength)
  expected.forEach((id, i) => old.fill(id, 4 * i, 4 * i + 4))
  const reference = mesh.clone().setAttribute('piece', new BufferAttribute(old, 4))
  for (let id = 0; id < pieces; id++)
    assert.deepEqual(occupancy(mesh, 0.3, id), occupancy(reference, 0.3, id))
})
