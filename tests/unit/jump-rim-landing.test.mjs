import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { feet, sample } from '#animation/motion.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { height, stones } from '#game/world/terrain/terrain.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { prove } from '#tests/support/replay-garden.mjs'
import { lib, traverse } from '#tests/support/traverse.mjs'

const solid = stage()
const rad = Math.PI / 180

// Where the kitten stands on the apron and where it looks are independent.
function beside(index, degrees, gap, turn) {
  const [x, z, radius] = stones[index]
  return {
    x: x - (radius + gap) * Math.sin(degrees * rad),
    z: z - (radius + gap) * Math.cos(degrees * rad),
    yaw: (degrees + turn) * rad
  }
}

function bounce(at, soft) {
  const push = [0, 0, 0, 0]
  let landed = 0
  const { summary: q, issues } = traverse(
    '石边原地跳',
    soft,
    1,
    [at, [20 / HZ], [158 / HZ, 0, 0, 0, '跳跃']],
    ({ st, d, g }, _, i) => {
      if (i === 1) assert.ok(d.trail.room(at.x, at.z, 0, -1, height(at.x, at.z)))
      assert.equal(st.x, at.x)
      assert.equal(st.z, at.z)
      if (st.id !== '跳跃') return
      assert.equal(d.jump.moving, false)
      const load = feet.map(id => st.p[id + '.stance'])
      if (st.t < 5) for (const [j, value] of load.entries()) if (value >= 99.95) push[j]++
      if (st.t >= 24 && st.t <= 28) {
        assert.ok(load.every(value => value >= 99.95))
        assert.ok(g.plane.need[4] < 0.04, '下颏或身体顶起了四爪')
        landed++
      }
    },
    solid
  )
  assert.deepEqual(push, [19, 19, 23, 23])
  assert.equal(landed, 19)
  assert.equal(q.checked, 178)
  assert.deepEqual(issues, [])
  assert.ok(q.minJ > 0.18 && q.maxVol < 2, '体积偏差 ' + q.maxVol)
  assert.ok(q.maxSlide < 0.007, '承重滑移 ' + q.maxSlide)
  assert.ok(q.minSoleGap > -0.009 && q.maxSoleGap < 0.012, '爪底间隙 ' + q.maxSoleGap)
}

test('斜对高石或沿坡朝向低石，起落压身时下颏不把四掌顶离地面', () => {
  bounce(beside(1, 0, 1.47, 26), true)
  bounce(beside(0, 0, 1.36, 0), false)
})

test('两石间转身再跳，邻石旁的脚跟与前掌都有完整的落脚处', () => {
  bounce(beside(1, 31, 1.54, 61), false)
  bounce(beside(1, 31, 1.54, -37), true)
})

test('后跟掠过石沿时，大腿不折进腹部，稍远处后爪也不踩上石棱', () => {
  bounce(beside(1, 31, 1.36, 61), false)
  bounce(beside(1, 31, 1.36, 69), false)
  bounce(beside(1, 31, 1.8, 69), true)
})

test('侧对和背对高石不额外抬头，0.5 录像迎着石头也保留原曲线', () => {
  for (const [turn, lively] of [
    [90, true],
    [180, true],
    [26, false]
  ]) {
    const d = new Driver(lib, solid)
    d.lively = lively
    d.reset(beside(1, 0, 1.47, turn))
    for (let i = 0; i < 20; i++) d.step({})
    d.request('跳跃')
    let checked = 0
    for (let i = 0; i < 150; i++) {
      const st = d.step({})
      if (st.t < 19 || st.t > 31) continue
      const pose = sample(lib.跳跃, st.t)
      for (const k of ['travel.pitch', 'action.chin', 'action.reach']) assert.equal(st.p[k], pose[k])
      checked++
    }
    assert.ok(checked > 50)
  }
})

test('从原地跳下落途中开录，乱序跳转和另页重播保留压身与支撑', async () => {
  const { seen } = await prove('石边下落', {
    options: { at: beside(1, 0, 1.57, 26), auto: false, delay: 5 },
    setup: ({ k, step }) => {
      step(20)
      k.d.request('跳跃')
      step(95)
    },
    steps: 60,
    every: 10
  })
  assert.ok(seen.some(f => f.act === '跳跃' && f.frame > 22 && f.frame < 25))
})
