import assert from 'node:assert/strict'
import test from 'node:test'
import { out, rest } from '#tests/support/character.mjs'
import { action, rows } from '#tests/support/paw-pose.mjs'

test('讨抱坐稳后才张爪，前肘下留出腹部轮廓，额头在后脚上方', () => {
  const at = action('讨抱')
  const ready = at(17)
  assert.ok(ready.FL.patch.y < 0.005 && ready.FR.patch.y < 0.005)
  for (const t of [29, 33, 42, 51, 61, 69]) {
    const q = at(t)
    const side = q.profile
    assert.ok(side.frontGap > 0.26 && side.angle > 34, '手臂与胸腹连在一起 ' + t)
    for (const k of ['HL', 'HR']) {
      assert.equal(q.p[k + '.stance'], 100)
      assert.ok(Math.abs(q.headZ - q[k].z) < 0.25, '重心前倾 ' + t)
    }
    assert.ok(q.FL.patch.y > 0.45 && q.FR.patch.y > 0.45)
    assert.ok(q.FL.y < q.noseY && q.FR.y < q.noseY)
  }
  const open = at(33),
    close = at(42),
    higher = at(51),
    land = at(79)
  assert.ok(open.FL.x - open.FR.x > 0.9 && close.FL.x - close.FR.x < 0.6)
  assert.ok(higher.FR.y > open.FR.y + 0.05 && higher.p['accents.stars'] === 100)
  assert.ok(land.FL.patch.y < 0.005 && land.FR.patch.y < 0.005)
})

test('连环拍左右交替。前爪先向外折到肩后，转腕前扑过鼻尖，另一只前爪留在原地', () => {
  const at = action('连环拍')
  for (const [paw, other, sign, start, hit, end] of [
    ['FL', 'FR', 1, 13, 17, 20],
    ['FR', 'FL', -1, 30, 34, 36]
  ]) {
    const wind = at(start)
    const mid = at(hit - 1)
    const strike = at(hit)
    assert.ok(wind[paw].x * sign > 0.9 && wind[paw].y > 0.7 && wind[paw].z < -0.13)
    assert.ok(wind.p['chest.x'] * sign < -0.045 && wind.p[paw + '.wind'] > 90)
    assert.ok(mid[paw].x * sign < 0.6 && mid[paw].z > 0.6 && mid[paw].patch.y > 0.02)
    assert.ok(strike[paw].lead > 0.18 && strike[paw].patch.z > 0.6 && wind.headY - strike.headY > 0.32)
    assert.ok(strike.p[paw + '.hook'] < -20 && strike.p[paw + '.wind'] === 0)
    for (const q of [wind, mid, strike, at(end)]) {
      assert.equal(q.p[other + '.stance'], 100)
      assert.ok(Math.abs(q[other].patch.z - wind[other].patch.z) < 0.001)
    }
    assert.ok(Math.abs(at(end)[paw].patch.z - strike[paw].patch.z) < 0.001)
  }
  const pin = at(49),
    wait = at(56),
    peek = at(61)
  assert.ok(pin.FL.lead > 0.12 && Math.abs(pin.FL.patch.z - wait.FL.patch.z) < 0.001)
  assert.ok(pin.p['eyes.blink'] === 100 && pin.p['eyes.arc'] > 50)
  assert.ok(peek.FL.patch.y > 0.1 && peek.p['gaze.y'] < -30 && peek.p['eyes.blink'] === 0)
})

test('连环拍从击地到按住时，趾尖和掌根一起贴地，松爪后才抬腕', () => {
  const at = action('连环拍')
  for (const [paw, hit, release] of [
    ['FL', 17, 20],
    ['FR', 34, 36],
    ['FL', 49, 57]
  ]) {
    // The lowest point alone can be the back of a paw with its toes in the air.
    // Follow both ends of the same patch of skin through the wrist rotation.
    const pad = rows[paw === 'FL' ? 0 : 1].filter(i => rest[3 * i + 1] < 0.07)
    const toe = pad.filter(i => rest[3 * i + 2] > 0.225)
    const heel = pad.filter(i => rest[3 * i + 2] < 0.045)
    const low = ids => ids.reduce((y, i) => Math.min(y, out[3 * i + 1]), Infinity)
    for (const t of [hit, (hit + release) / 2, release]) {
      const q = at(t)
      assert.equal(q.p[paw + '.stance'], 100)
      assert.ok(low(toe) < 0.018 && low(heel) < 0.018, paw + ' 掌面翘起 ' + t)
      assert.ok(q[paw].y < 0.025, paw + ' 掌心离地 ' + t)
    }
    assert.ok(at(release + 2)[paw].patch.y > 0.06)
  }
})

test('喷嚏先忍住，再吸气收起右爪。低头时前爪撑稳，甩耳后才眨眼', () => {
  const at = action('打喷嚏')
  const first = at(17),
    pause = at(23),
    inhale = at(32),
    sneeze = at(36),
    low = at(39)
  assert.ok(first.noseY > pause.noseY + 0.3 && inhale.noseY > first.noseY + 0.1)
  assert.ok(inhale.FR.patch.y > 0.2 && inhale.FL.patch.y < 0.005)
  assert.ok(sneeze.p['mouth.open'] > 90 && sneeze.p['eyes.blink'] === 100)
  assert.ok(inhale.noseY - low.noseY > 1 && low.FR.patch.y < 0.005)
  assert.ok(low.headZ - inhale.headZ > 0.5 && at(47).p['eyes.blink'] === 0 && at(61).p['eyes.blink'] === 100)
})

test('打哈欠先点头惊醒，仰头张圆嘴露牙，合嘴后眨去单侧泪珠', () => {
  const at = action('打哈欠')
  const nod = at(14),
    wake = at(22),
    yawn = at(54),
    tear = at(62),
    blink = at(81)
  assert.ok(nod.p['eyes.blink'] === 100 && wake.p['eyes.blink'] === 0 && wake.headY > nod.headY + 0.2)
  assert.ok(yawn.noseY > wake.noseY + 0.35 && yawn.p['eyes.blink'] === 100)
  assert.ok(yawn.p['mouth.open'] > 95 && yawn.p['mouth.round'] > 95 && yawn.p['mouth.fangs'] > 50)
  assert.ok(tear.p['eyeL.tear'] > 50 && tear.p['eyeR.tear'] === 0)
  assert.ok(blink.p['eyes.blink'] === 100 && blink.p['mouth.open'] === 0 && at(88).p['eyeL.tear'] === 0)
})
