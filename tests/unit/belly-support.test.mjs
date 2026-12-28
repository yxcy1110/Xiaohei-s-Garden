import assert from 'node:assert/strict'
import test from 'node:test'
import { sample } from '#animation/motion.mjs'
import { subdivide } from '#character/mesh/binding.mjs'
import { TICKS_PER_FRAME } from '#core/time.mjs'
import { K, cross, out, r } from '#tests/support/character.mjs'
import { loadClip } from '#tools/build/content.mjs'

// Contact of a single ear tip can hide the gap under the rest of the cat.
// Measure the skin, including the region where the shoulder meets the head.
const surface = name => r.art.plant.rowsFor(K.regions[name])
const support = ['head', 'body', 'fore.L', 'fore.R', 'hind.L', 'hind.R'].map(surface)
const tail = surface('tail')
const low = ids => {
  let y = Infinity
  for (const id of ids) y = Math.min(y, out[3 * id + 1])
  return y
}

test('晒肚皮翻到肩背时耳朵卸力，翻回时右前爪先扶地', () => {
  const clip = loadClip('game', '晒肚皮')
  for (let i = 10 * TICKS_PER_FRAME; i <= 100 * TICKS_PER_FRAME; i++) {
    const t = i / TICKS_PER_FRAME
    r.pose(sample(clip, t))
    subdivide(K, r.cPose, out)
    const gaps = support.map(low)
    assert.ok(Math.min(...gaps) < 0.01, '仅耳尖或尾巴触地 ' + t)
    if (t >= 25 && t <= 89) assert.ok(gaps[1] < 0.04, '肩背悬空 ' + t)
    // The inside of the left hock can fold through itself between two
    // whole frames as the opposite forepaw takes the weight.
    if (t >= 87 && t <= 99) assert.equal(cross(out).length, 0, '翻回时后腿穿插 ' + t)
    if (t >= 94 && t <= 98) assert.ok(gaps[3] < 0.01, '右前脚未落地 ' + t)
    assert.ok(low(tail) > -0.001, '尾巴穿地 ' + t)
  }
})
