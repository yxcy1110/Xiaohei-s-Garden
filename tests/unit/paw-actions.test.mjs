import assert from 'node:assert/strict'
import test from 'node:test'
import { paws } from '#character/rig/stance.mjs'
import { muzzleVertex } from '#game/character/landmarks.mjs'
import { out, rest } from '#tests/support/character.mjs'
import { action, rows } from '#tests/support/paw-pose.mjs'

test('刨坑时右左交替贴地回扒四次，收起后脚再蹬土，睁眼看坑', () => {
  const at = action('刨坑')
  for (const [key, lift, press, pull] of [
    ['FR', 12, 15, 18],
    ['FL', 22, 25, 28],
    ['FR', 32, 35, 37],
    ['FL', 41, 43, 46]
  ]) {
    const up = at(lift),
      down = at(press),
      back = at(pull)
    assert.ok(up[key].patch.y > 0.055)
    assert.ok(down[key].patch.y < 0.01 && back[key].patch.y < 0.01)
    assert.ok(down[key].z - back[key].z > 0.36)
    assert.equal(down.p[key === 'FR' ? 'FL.stance' : 'FR.stance'], 100)
    assert.ok(down.p['gaze.x'] * down[key].x > 4 && down.p['eyes.lid'] > 28)
  }
  const tuck = at(55),
    push = at(57),
    kick = at(62)
  assert.ok(tuck.HR.patch.y > 0.1 && push.HR.patch.y < 0.02)
  assert.ok(push.HR.z - kick.HR.z > 0.6 && kick.HR.patch.y > 0.1)
  assert.equal(kick.p['eyes.blink'], 100)
  const look = at(73).p
  assert.ok(look['eyes.blink'] === 0 && look['gaze.y'] < -40 && look['gaze.size'] > 115)
})

// 用母模选出两侧脸颊。检查掌面沿着脸擦过，避免只在脸前挥爪。
const cheeks = []
for (let i = 0; i < rest.length; i += 3) {
  if (Math.abs(rest[i]) > 0.48 && rest[i + 1] > 1 && rest[i + 1] < 1.58 && rest[i + 2] > 0.42)
    cheeks.push(i / 3)
}
const upperCheeks = cheeks.filter(i => rest[3 * i + 1] > 1.48)
function touches(key, targets) {
  return rows[paws.indexOf(key)].some(
    i =>
      rest[3 * i + 1] < 0.16 &&
      targets.some(
        j =>
          Math.hypot(
            out[3 * i] - out[3 * j],
            out[3 * i + 1] - out[3 * j + 1],
            out[3 * i + 2] - out[3 * j + 2]
          ) < 0.075
      )
  )
}

test('洗脸时先润爪，再合上同侧眼，擦到脸颊外侧才放下，换手多抹一下', () => {
  const at = action('洗脸')
  for (const [side, other, lick, begin, wipe] of [
    ['R', 'L', 19, 25, 33],
    ['L', 'R', 60, 67, 73]
  ]) {
    const key = 'F' + side
    const wet = at(lick)
    assert.ok(wet.p['mouth.tongue'] > 90 && wet.p['mouth.open'] > 50 && touches(key, [muzzleVertex]))
    const eye = at(begin).p
    assert.equal(eye['eyes.independent'], 100)
    assert.equal(eye['eye' + side + '.blink'], 100)
    assert.equal(eye['eye' + other + '.blink'], 0)
    const high = at(wipe - 1)
    assert.ok(touches(key, upperCheeks))
    assert.equal(high.p['F' + other + '.stance'], 100)
    const cheek = at(wipe)
    assert.ok(touches(key, cheeks))
    assert.ok(Math.abs(cheek[key].x) - Math.abs(wet[key].x) > 0.5 && cheek[key].y - wet[key].y > 0.24)
    assert.ok(cheek.p['ear' + side + '.fold'] > cheek.p['ear' + other + '.fold'] + 12)
    const down = at(side === 'R' ? 39 : 77)
    assert.ok(high[key].y - down[key].y > 0.29 && Math.abs(down[key].x) < 0.48)
  }
  const swap = at(49)
  assert.ok(swap.FL.y < 0.01 && swap.FR.y < 0.01)
  const dip = at(77)
  assert.ok(at(82).FL.x - dip.FL.x > 0.32 && touches('FL', cheeks))
})

test('捉虫先用眼追，转头后蓄力，后脚承重合掌，眯眼偷看再摊开找', () => {
  const at = action('捉虫')
  const lead = at(12).p
  assert.ok(lead['gaze.x'] < -15 && lead['head.turn'] > 15 && at(18).p['head.turn'] < -15)
  assert.ok(at(20).p['gaze.y'] > 40 && at(29).p['eyes.lid'] > 30)
  const reach = at(36),
    catchPose = at(41),
    peek = at(52),
    empty = at(59)
  for (const q of [reach, catchPose, peek, empty]) {
    assert.ok(Math.abs(q.headZ - q.HL.z) < 0.18)
    assert.ok(q.FL.y > 0.82 && q.FR.y > 0.82)
  }
  assert.ok(reach.FL.x - reach.FR.x > 1.4 && catchPose.FL.x - catchPose.FR.x < 0.38)
  // 伸爪与摊开时换一侧领爪。掌心都要留在胸前，不能横成一条直线。
  assert.ok(reach.FL.y - reach.FR.y > 0.13 && empty.FR.y - empty.FL.y > 0.16)
  for (const q of [reach, empty]) {
    assert.ok(q.FL.z > 0.04 && q.FR.z > 0.04 && q.profile.frontGap > 0.17)
  }
  assert.ok(catchPose.profile.frontGap > 0.18 && catchPose.profile.angle > 38)
  // 合掌的高度只保留一瞬，不能把两条前腿一直伸在嘴前。
  for (const key of ['FL', 'FR']) {
    assert.ok(catchPose[key].z < catchPose.muzzleZ + 0.075)
    assert.ok(catchPose[key].y - peek[key].y > 0.2)
    assert.ok(catchPose[key].z - peek[key].z > 0.07)
  }
  assert.equal(catchPose.p['eyeL.blink'], 100)
  assert.equal(catchPose.p['eyeR.blink'], 100)
  assert.equal(peek.p['eyeL.blink'], 0)
  assert.equal(peek.p['eyeR.blink'], 100)
  assert.ok(empty.FL.x - empty.FR.x > 1.55 && empty.p['gaze.size'] < 75)
  assert.ok(empty.p['mouth.open'] > 35 && empty.p['mouth.round'] > 90)
  const right = at(63),
    left = at(69)
  assert.ok(right.p['head.turn'] < -15 && left.p['head.turn'] > 15)
  assert.ok(right.FR.y - right.FL.y > 0.18 && left.FL.y - left.FR.y > 0.18)
  const land = at(78)
  assert.ok(land.FL.y < 0.01 && land.FR.y < 0.01)
})
