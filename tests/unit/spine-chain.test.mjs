import assert from 'node:assert/strict'
import test from 'node:test'
import { defaults, sample } from '#animation/motion.mjs'
import { subdivide } from '#character/mesh/binding.mjs'
import { signedVolume } from '#character/mesh/measure.mjs'
import { SpineChain, spineRest, spineZone } from '#character/rig/spine-chain.mjs'
import { footprint } from '#character/rig/stance.mjs'
import { bake } from '#character/rig/zone.mjs'
import { DT, FRAME_STEP } from '#core/time.mjs'
import { K, V, cross, idx, out, r, rest } from '#tests/support/character.mjs'
import { loadClip } from '#tools/build/content.mjs'

// Sample the same fields as the skin, with both shoulder rims, a foot, an eye
// and a tail point in addition to the centres carried by the skeleton overlay.
const probes = [
  ...spineRest,
  [0.25, 0.525, 0],
  [-0.25, 0.525, 0],
  [0.31, 0.05, 0.14],
  [0.42, 1.55, 0.74],
  [-0.13, 0.4, -1.29]
]
const zone = bake(
  spineZone,
  probes.map(([x, y, z]) => ({ x, y, z, tail: z < -1 ? 1 : 0 }))
)
function displacement(p, chain = new SpineChain()) {
  chain.update(p)
  const d = new Float64Array(3 * probes.length)
  chain.apply(zone, d)
  return probes.map((_, i) => ({ x: d[3 * i], y: d[3 * i + 1], z: d[3 * i + 2] }))
}

test('对角承重带动肩髋反向移动，前伸侧抬肩，左右步互为镜像', () => {
  const step = (left, right) =>
    displacement({
      ...defaults,
      ['F' + left + '.y']: 0.1,
      ['F' + left + '.z']: 0.12,
      ['F' + left + '.swing']: 17,
      ['F' + right + '.stance']: 100,
      ['H' + right + '.y']: 0.11,
      ['H' + right + '.z']: 0.12,
      ['H' + right + '.swing']: 17,
      ['H' + left + '.stance']: 100
    })
  const a = step('L', 'R'),
    b = step('R', 'L')
  assert.ok(a[0].x > 0.015 && a[6].x < -0.015)
  assert.ok(a[7].y > a[8].y && a[7].z > a[8].z)
  for (let i = 0; i < spineRest.length; i++) {
    assert.ok(Math.abs(a[i].x + b[i].x) < 1e-12)
    assert.ok(Math.abs(a[i].y - b[i].y) < 1e-12)
    assert.ok(Math.abs(a[i].z - b[i].z) < 1e-12)
  }
  for (const p of a.slice(-3)) assert.deepEqual(p, { x: 0, y: 0, z: 0 })
})

test('脊柱向两侧扭转时腰部跟着转，保持原有的横截面和体积', () => {
  const pose = twist => {
    r.pose({ ...defaults, 'spine.twist': twist })
    subdivide(K, r.cPose, out)
  }
  pose(0)
  const zero = out.slice()
  for (const twist of [-20, 20]) {
    pose(twist)
    let turn = 0
    for (let i = 0; i < rest.length; i += 3) {
      if (rest[i + 1] <= 0.2 || rest[i + 1] >= 0.8 || Math.abs(rest[i + 2] + 0.315) >= 0.13) continue
      const x = zero[i],
        y = zero[i + 1] - 0.53,
        u = out[i],
        v = out[i + 1] - 0.53
      turn = Math.max(turn, Math.sign(twist) * Math.atan2(x * v - y * u, x * u + y * v))
      assert.ok(Math.abs(Math.hypot(x, y) - Math.hypot(u, v)) < 0.007)
    }
    assert.ok(turn > 0.23)
    assert.ok(Math.abs(signedVolume(out, idx) / signedVolume(zero, idx) - 1) < 0.0003)
  }
})

test('疾跑收背蹬伸衔接成环，伸腰压肩抬髋，落爪切换和跳帧不带入上个姿势', () => {
  const run = loadClip('game', '疾跑'),
    chain = new SpineChain(),
    neutral = displacement(defaults, chain),
    tucked = displacement(sample(run, 5), chain),
    extended = displacement(sample(run, 0), chain)
  assert.ok(tucked[3].y > 0.012 && tucked[0].z > tucked[6].z)
  assert.ok(extended[3].y < -0.012 && extended[0].z < extended[6].z)
  const bow = displacement(sample(loadClip('game', '伸腰'), 24), chain)
  assert.ok(bow[0].y > 0.015 && bow[6].y < -0.015)
  assert.deepEqual(displacement(sample(run, run.end), chain), extended)
  assert.deepEqual(displacement({ ...defaults, 'FR.stance': 100 }, chain), neutral)
  for (const id of ['站立', '坐姿'])
    assert.deepEqual(displacement(sample(loadClip('game', id), 17), chain), neutral)
})

test('蹬伸和腾空时腹线与前后掌分开，保留圆润的下腹', () => {
  for (const [id, frame] of [
    ['疾跑', 0],
    ['疾跑', 1],
    ['疾跑', 8],
    ['跳跃', 15],
    ['刹停', 0]
  ]) {
    r.pose(sample(loadClip('game', id), frame))
    subdivide(K, r.cPose, out)
    // Measure against each pair of pads, so changes in jump height and
    // pitch cannot hide a flat belly or an overly drawn-in waist.
    for (const side of ['L', 'R']) {
      const hind = footprint(r.cPose, K.regions['hind.' + side])
      const fore = footprint(r.cPose, K.regions['fore.' + side])
      const sign = side === 'L' ? 1 : -1
      let gap = Infinity
      for (let i = 0; i < rest.length; i += 3) {
        if (sign * rest[i] <= 0) continue
        const t = (out[i + 2] - hind.z) / (fore.z - hind.z)
        if (Math.abs(t - 0.5) < 0.045) gap = Math.min(gap, out[i + 1] - hind.y - t * (fore.y - hind.y))
      }
      assert.ok(gap > 0.035 && gap < 0.24, [id, frame, side, gap].join(' '))
    }
  }
})

test('疾跑腾空时最低点从后掌切到前掌，躯干和头部沿平滑轨迹移动', () => {
  const clip = loadClip('game', '疾跑')
  const heights = []
  for (let i = 0; i <= 5; i++) {
    r.pose(sample(clip, 8 + i * FRAME_STEP))
    const mean = ids => ids.reduce((sum, j) => sum + r.cPose[3 * j + 1], 0) / ids.length
    heights.push([mean(K.regions.body), mean(K.regions.head)])
    if (i < 2) continue
    for (const j of [0, 1]) {
      const dv = (heights[i][j] - 2 * heights[i - 1][j] + heights[i - 2][j]) / DT
      assert.ok(Math.abs(dv) < 2.5, [i, j, dv].join(' '))
    }
  }
})

test('传力不挤穿前臂内侧折线，跨步和伸腰的物理体积与显示表面稳定', () => {
  for (const [id, ...frames] of [
    ['舔爪', 11, 14, 42],
    ['引金', 66],
    ['行走', 2],
    ['疾跑', 0, 5],
    ['伸腰', 24]
  ]) {
    const clip = loadClip('game', id)
    for (const frame of frames) {
      const at = id + ' ' + frame
      r.pose(sample(clip, frame))
      subdivide(K, r.cPose, out)
      assert.equal(cross(out).length, 0, at)
      assert.ok(r.volume().min > 0.18, at)
      assert.ok(Math.abs(signedVolume(out, idx) / V - 1) < 0.02, at)
    }
  }
})
