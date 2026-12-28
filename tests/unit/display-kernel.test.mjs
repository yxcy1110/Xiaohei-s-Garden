import assert from 'node:assert/strict'
import test from 'node:test'
import { subdivide } from '#character/mesh/binding.mjs'
import { makeKernel } from '#character/mesh/kernel.mjs'
import { K, idx, rest } from '#tests/support/character.mjs'

test('规则细分模板与打乱的接缝交错，内外缓冲区和零的符号与逐项求和相同', () => {
  const offsets = [0],
    columns = [],
    weights = []
  // All four interior stencils, including one with sixteen distinct
  // coefficients. The two 12-point stencils share the same weights.
  for (let i = 0; i < 133; i++) {
    for (const [width, height] of [
      [4, 4],
      [3, 4],
      [4, 3],
      [3, 3]
    ]) {
      for (let j = 0; j < width * height; j++) {
        let point = (i % 7) + 12 * Math.floor(j / width) + (j % width)
        if (i === 131 && j === 5) point++
        columns.push(point)
        weights.push((i === 9 && j === 4 ? -1 : 1) / (j + 1))
      }
      offsets.push(weights.length)
    }
  }
  const model = {
    controls: Array(48),
    renderWeights: weights,
    renderOffsets: offsets,
    renderColumns: columns
  }
  const kernel = makeKernel(model, Uint16Array.of(0, 1, 2))
  assert.ok(kernel)
  const outside = kernel.position.slice()
  for (const scale of [1, 0, -1e8]) {
    const cage = Float64Array.from(
      { length: 3 * model.controls.length },
      (_, i) => scale * Math.sin(3.45 * i)
    )
    const expected = subdivide({ ...model }, cage, outside.slice())
    for (const to of [...kernel.poses, outside]) assert.deepEqual(subdivide(model, cage, to), expected)
  }
})

test('每组四个三角形共用顶点时的法线、包围盒和拾取半径逐位等同于按面累加', () => {
  const fan = makeKernel(K, idx)
  // One extra collapsed face forces the ordinary traversal and adds zero
  // area. No other triangle or corner has moved in the stream.
  const list = new Uint16Array(idx.length + 3)
  list.set(idx)
  const simple = makeKernel({ ...K }, list)
  for (const amount of [0, 1e-5, 0.5, 100]) {
    const p = rest.map((v, i) => v + amount * Math.sin(i * 0.47))
    for (const k of [fan, simple]) {
      k.position.set(p)
      k.normals()
    }
    for (const key of ['normal', 'bounds', 'reach']) assert.deepEqual(fan[key], simple[key])
  }
})
