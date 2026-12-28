import assert from 'node:assert/strict'
import test from 'node:test'
import { sample } from '#animation/motion.mjs'
import { subdivide } from '#character/mesh/binding.mjs'
import { footprint } from '#character/rig/stance.mjs'
import { K, cross, out, r, rest } from '#tests/support/character.mjs'
import { loadClip } from '#tools/build/content.mjs'

// 对照原模型选出耳根下沿和左后脚趾，防止踝部碰到脸颊就算挠到耳朵。
const surface = name => r.art.plant.rowsFor(K.regions[name])
const ear = surface('ear.L').filter(
  i => rest[3 * i] > 0.86 && rest[3 * i + 1] < 1.73 && rest[3 * i + 2] < -0.33
)
const toe = surface('hind.L').filter(i => rest[3 * i + 1] < 0.039 && rest[3 * i + 2] > -0.69)
const support = [
  ['FL', surface('fore.L')],
  ['FR', surface('fore.R')],
  ['HR', surface('hind.R')]
]
const mean = (ids, axis) => ids.reduce((s, i) => s + out[3 * i + axis], 0) / ids.length

test('挠耳时三脚撑稳，左后脚趾滑过耳根四次，放脚以后才甩耳', () => {
  const clip = loadClip('game', '挠耳')
  function at(t) {
    const p = sample(clip, t)
    r.pose(p)
    subdivide(K, r.cPose, out)
    assert.equal(cross(out).length, 0, '挠耳 ' + t)
    for (const [key, ids] of support) {
      assert.equal(p[key + '.stance'], 100)
      const f = footprint(out, ids)
      assert.ok(Math.abs(f.y) < 0.005)
      assert.ok(Math.hypot(f.x - p[key + '.groundX'], f.z - p[key + '.groundZ']) < 0.001)
    }
    let gap = Infinity
    for (const i of toe)
      for (const j of ear) {
        gap = Math.min(
          gap,
          Math.hypot(
            out[3 * i] - out[3 * j],
            out[3 * i + 1] - out[3 * j + 1],
            out[3 * i + 2] - out[3 * j + 2]
          )
        )
      }
    return { p, gap, x: mean(toe, 0), y: mean(toe, 1), z: mean(toe, 2) }
  }
  const squint = at(5).p
  assert.equal(squint['eyeL.blink'], 100)
  assert.equal(squint['eyeR.blink'], 0)
  for (const [touch, release] of [
    [26, 29],
    [32, 35],
    [38, 41],
    [45, 49]
  ]) {
    const approach = at(touch - 0.8)
    const brush = at(touch)
    assert.ok(brush.x > 0.73 && brush.gap < 0.035)
    assert.ok(brush.p['head.cant'] > 21 && brush.p['eyeL.blink'] === 100)
    const sweep = at(touch + 0.8)
    assert.ok(sweep.z - approach.z > 0.05 && approach.gap < 0.05 && sweep.gap < 0.05)
    const back = at(release)
    assert.ok(brush.y - back.y > 0.17 && back.gap > 0.17)
  }
  const down = at(54)
  assert.ok(down.y < 0.015 && down.p['HL.stance'] === 100)
  const shake = at(61).p
  assert.ok(shake['eyes.blink'] === 100 && at(64).p['head.cant'] - shake['head.cant'] > 21)
  assert.ok(at(62).p['earL.stand'] - at(60).p['earL.stand'] > 0.16)
})
