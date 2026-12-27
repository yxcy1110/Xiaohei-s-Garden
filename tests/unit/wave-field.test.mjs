import assert from 'node:assert/strict'
import test from 'node:test'
import { WaveField, wavePitch, waveSize } from '#game/world/systems/wave-field.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { blocks, deckHeight, earth, smooth, water, waveBed } from '#game/world/terrain/terrain.mjs'
import { equalArray } from '#tests/support/equal-array.mjs'

test('水波窗口逐格使用原地面水深，移动、过桥与读档后相同', () => {
  const waves = new WaveField()
  const half = waveSize / 2
  // The full first window, single-axis shifts in both directions, and
  // distant jumps over the quay, the arch, the stairs and the upper reach.
  for (const [x, z] of [
    [-84, 40],
    [-82, 40],
    [-82, 37],
    [-84, 37],
    [-84, 40],
    [-63, -21],
    [7.2, 4],
    [7.2, 42],
    [76.5, -26.3]
  ]) {
    waves.center(x / K, z / K)
    let wet = 0
    for (let j = waves.cz - half; j < waves.cz + half; j++)
      for (let i = waves.cx - half; i < waves.cx + half; i++) {
        const u = i * wavePitch,
          v = j * wavePitch
        const depth = Math.max(0, water - earth(u, v))
        assert.equal(Math.max(0, water - waveBed(u, v)), depth)
        const solid = blocks(u, v) > water && deckHeight(u, v) === -Infinity
        const expected = depth > 0.004 && !solid ? 0.26 + 0.74 * smooth(0, 0.71, depth) : 0
        const k = (i & (waveSize - 1)) + waveSize * (j & (waveSize - 1))
        assert.equal(waves.material[k], Math.fround(expected))
        if (expected) wet++
      }
    assert.ok(wet > 0 && wet < waveSize * waveSize)
  }
  waves.impact(80 / K, -40 / K, 1, -0.8, 0.32)
  waves.advance()
  const state = waves.save()
  assert.ok(state.points.length)
  const restored = new WaveField()
  restored.restore(state)
  equalArray(restored.material, waves.material, '读档后的水深与岸线')
  equalArray(restored.tex, waves.tex, '读档后的水波贴图')
  restored.advance()
  waves.advance()
  assert.deepEqual(restored.save(), waves.save())
})
