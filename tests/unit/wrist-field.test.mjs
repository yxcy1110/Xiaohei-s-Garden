import assert from 'node:assert/strict'
import test from 'node:test'
import { WristField } from '#game/character/wrist.mjs'
import { smooth } from '#game/world/terrain/land.mjs'
import { r } from '#tests/support/character.mjs'

// A direct Jacobi pass in the full cage, using the original neighbour indices.
function reference(ctrl, amount, jumping, mix) {
  const sleeve = Math.max(amount, jumping ? 0.71 * (1 - mix) : 0)
  if (sleeve < 0.0001) return ctrl
  const passive = (1 - mix) * Math.min(1, 1.41 * sleeve)
  const passes = 7 + Math.round(9 * passive),
    gain = (7 / passes) * sleeve
  const points = []
  for (const [i, , row] of r.art.smooth) {
    const y = r.c0[i + 1],
      z = r.c0[i + 2]
    const w =
      smooth(0.053, 0.174, y) * smooth(0.573, 0.302, y) * smooth(0.63, 0.04, r.controlInfo[i / 3].tail)
    if (w < 0.0001) continue
    const strength = Math.fround(0.855 * w)
    const fold = smooth(0.091, 0.202, y) * smooth(0.406, 0.186, Math.abs(z + 0.285))
    const h = ctrl[i + 1]
    const c = passive * fold * smooth(0.34, 0.12, h) * smooth(0.17, 0.34, -z)
    const grip = smooth(0.028, 0.109, h)
    const horizontal = Math.fround(strength * Math.max(c, gain * Math.max(0.92 * fold, grip)))
    const vertical = Math.fround(strength * Math.max(c * 0.9, gain * grip))
    points.push({ i, row, weights: [horizontal, vertical, horizontal] })
  }
  let a = ctrl.map((x, i) => x - r.c0[i])
  for (let k = 0; k < passes; k++) {
    const b = a.slice()
    for (const { i, row, weights } of points)
      for (let axis = 0; axis < 3; axis++) {
        const j = i + axis
        let sum = 0
        for (const v of row) sum += a[v + axis]
        b[j] = a[j] + weights[axis] * (sum * (1 / row.length) - a[j])
      }
    a = b
  }
  const result = ctrl.slice()
  for (const { i } of points) for (let j = i; j < i + 3; j++) result[j] = a[j] + r.c0[j]
  return result
}
test('紧凑腕部扩散与全网格逐轮计算的结果逐位一致，包含非四邻点和物理切换', () => {
  const field = new WristField(r)
  assert.ok(field.quads > 0 && field.quads < field.ids.length)
  for (const [n, args] of [
    [1, false, 1],
    [1, false, 0],
    [0, true, 0.3],
    [0.42, false, 0.57],
    [0, false, 0]
  ].entries()) {
    const pts = r.c0.map((v, i) => (i % 37 === 0 ? -0 : v + 0.19 * Math.sin(i * 2.01 + n)))
    const expected = reference(pts, ...args)
    field.a.fill(NaN)
    field.b.fill(NaN)
    field.apply(pts, ...args)
    assert.deepEqual(pts, expected)
  }
})
