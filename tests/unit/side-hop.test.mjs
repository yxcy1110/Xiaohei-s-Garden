import assert from 'node:assert/strict'
import test from 'node:test'
import { feet, sample } from '#animation/motion.mjs'
import { subdivide } from '#character/mesh/binding.mjs'
import { footprint, pawRegions } from '#character/rig/stance.mjs'
import { cranium, muzzleVertex } from '#game/character/landmarks.mjs'
import { Mood } from '#game/character/mood.mjs'
import { K, out, r } from '#tests/support/character.mjs'
import { Vector3 } from '#three/three.module.js'
import { loadClip } from '#tools/build/content.mjs'

const clip = loadClip('game', '螃蟹跳')
const pads = pawRegions.map(name => r.art.plant.rowsFor(K.regions[name]))

// IK 的目标点与真正着地的掌垫有距离，按细分后的脚底检查支撑和换脚。
function pose(t) {
  const p = sample(clip, t)
  new Mood().apply(p, clip.fieldSlot, 0)
  r.pose(p)
  subdivide(K, r.cPose, out)
  const at = i => new Vector3().fromArray(out, i * 3)
  return {
    p,
    soles: pads.map(ids => footprint(out, ids)),
    head: at(cranium[0]).lerp(at(cranium[1]), 0.5),
    muzzle: at(muzzleVertex),
    root: r.unit.base.clone(),
    tip: at(K.regions.tail.at(-1)),
    x: r.art.com.x + r.art.drift,
    y: r.art.com.y + r.art.height
  }
}

const jumps = [
  // 抬爪、最高处、前掌触地、四爪踩实、领跳的一侧
  [15, 19, 23.8, 25, 0],
  [26, 31, 35.8, 38, 0],
  [49, 54, 59, 60, 1]
]

test('螃蟹跳先伸前掌再蹬地，两跳后换另一侧领跳，四脚各自回到原位', () => {
  const home = pose(0).soles
  let from = home
  for (const [start, peak, contact, settle, lead] of jumps) {
    const lift = pose(start).soles,
      push = pose(start + 1).soles,
      air = pose(peak),
      touch = pose(contact).soles,
      ground = pose(settle)
    assert.ok(lift[lead].y > 0.008 && lift[1 - lead].y < 0.005)
    assert.ok(push[0].y > 0.05 && push[1].y > 0.05 && push[2].y < 0.004 && push[3].y < 0.004)
    assert.ok(touch[lead].y < 0.002 && touch[2].y > 0.006 && touch[3].y > 0.006)
    assert.ok(ground.head.y < air.head.y - 0.38 && ground.root.y < air.root.y - 0.32)
    for (const [i, leg] of feet.entries()) {
      assert.equal(air.p[leg + '.stance'], 0)
      assert.ok(air.soles[i].y > 0.2)
      const sole = ground.soles[i]
      assert.equal(ground.p[leg + '.stance'], 100)
      assert.ok(sole.y < 0.003)
      assert.ok(Math.hypot(sole.x - ground.p[leg + '.groundX'], sole.z - ground.p[leg + '.groundZ']) < 0.001)
      if (lead === 0) assert.ok(sole.x > from[i].x + 0.17)
      else assert.ok(sole.distanceTo(home[i]) < 0.002)
    }
    from = ground.soles
  }
})

test('螃蟹跳的质心沿抛物线侧移，尾巴反摆，转身盯住时髋部回升、脚底不滑', () => {
  for (const [, t, , , lead] of jumps) {
    const a = pose(t - 1),
      b = pose(t),
      c = pose(t + 1)
    const sign = lead ? -1 : 1
    assert.ok(sign * (c.x - a.x) > 0.09 && sign * (b.tip.x - b.root.x) < -0.25)
    assert.ok(Math.abs(a.y - 2 * b.y + c.y + clip.physics.gravity / clip.fps ** 2) < 0.003)
  }
  const low = pose(38),
    watch = pose(44)
  assert.ok(watch.p['travel.side'] > 0.65 && watch.p['travel.yaw'] > 25)
  assert.ok(watch.root.y > low.root.y + 0.13 && watch.muzzle.x < watch.head.x - 0.1)
  assert.ok(low.soles.every((sole, i) => sole.distanceTo(watch.soles[i]) < 0.002))
})

test('螃蟹跳先瞥见目标再竖耳睁大眼，回跳闭眼卸力，最后慢眨', () => {
  const glance = pose(3).p,
    alert = pose(6).p,
    land = pose(60).p,
    sigh = pose(74).p
  assert.equal(glance['eyes.independent'], 100)
  for (const eye of ['eyeL.x', 'eyeR.x']) assert.ok(glance['gaze.x'] + glance[eye] < -70)
  assert.ok(alert['gaze.size'] > 120 && alert['earR.stand'] > 0.12 && alert['mouth.open'] > 18)
  for (const [, t] of jumps) assert.equal(pose(t).p['eyes.blink'], 0)
  assert.ok(land['eyes.blink'] === 100 && land['eyes.arc'] < -30)
  assert.ok(pose(67).p['eyes.blink'] === 0 && sigh['eyes.blink'] === 100 && sigh['eyes.arc'] > 45)
})
