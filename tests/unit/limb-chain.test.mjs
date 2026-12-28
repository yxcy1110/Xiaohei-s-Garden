import assert from 'node:assert/strict'
import test from 'node:test'
import { defaults, sample } from '#animation/motion.mjs'
import { subdivide } from '#character/mesh/binding.mjs'
import { WorldCat } from '#character/physics/world-cat.mjs'
import { stepReview } from '#character/playback/advance.mjs'
import { bend, legTable, span, step } from '#character/rig/limb-arc.mjs'
import { footprint, paws } from '#character/rig/stance.mjs'
import { TICKS_PER_FRAME } from '#core/time.mjs'
import { K, cross, out, r, rest } from '#tests/support/character.mjs'
import { loadClip } from '#tools/build/content.mjs'

const walk = loadClip('game', '行走'),
  run = loadClip('game', '疾跑')

function arc(leg, params) {
  const t = legTable()
  bend(t, { ...defaults, ...params }, leg)
  return t
}

test('单独提爪时肩胛前移，肘和膝反向折叠，腕跗再折回，静止和单独 IK 不加卷爪', () => {
  for (const leg of [0, 2]) {
    const key = paws[leg]
    assert.deepEqual(arc(leg, { [key + '.y']: 0.1 }), arc(leg, {}))
    const t = arc(leg, { [key + '.raise']: 0.12 })
    // Forward component of the tangent along the actual integrated limb.
    const direction = y => {
      const i = Math.round((span - y) / step)
      return (t.z * (t.d[i + 1] - t.d[i])) / step
    }
    if (leg === 0) assert.ok(direction(0.56) > 0.06)
    const sign = leg === 0 ? 1 : -1
    assert.ok(sign * direction(0.47) < -0.1)
    assert.ok(sign * direction(0.23) > 0.2)
    assert.ok(direction(0.05) < -0.1)
  }
})

test('疾跑的先后脚由动作决定，落地后对侧动作不拉扯支撑脚', () => {
  const p = sample(run, 6.5)
  const swap = { ...p }
  for (const key of ['swing', 'raise', 'hook', 'stride', 'spread', 'y', 'z', 'x', 'stance']) {
    swap['FL.' + key] = p['FR.' + key]
    swap['FR.' + key] = p['FL.' + key]
  }
  assert.deepEqual(arc(0, swap), arc(1, p))
  const load = { ...p, 'FL.stance': 100 }
  assert.deepEqual(arc(0, load), arc(0, { ...load, 'FR.swing': -7, 'FR.hook': 8, 'FR.raise': 0.014 }))
})

test('后跗弯曲过渡到普通摆腿时，脚掌高度连续', () => {
  const height = swing => arc(2, { 'HL.swing': swing, 'HL.raise': 0.1, 'HL.hook': -16 }).h.at(-1)
  for (const angle of [-22, 22]) assert.ok(Math.abs(height(angle - 0.001) - height(angle + 0.001)) < 0.0001)
})

const rows = r.art.plant.ids.map(ids => r.art.plant.rowsFor(ids))
// Follow the same strip of material even when a toe turns past vertical.
// The lowest vertex alone can jump from the toes to the heel during roll.
const pads = rows.map(ids => ids.filter(i => rest[3 * i + 1] < 0.009))
function pose(clip, time) {
  const p = sample(clip, time)
  r.pose(p)
  subdivide(K, r.cPose, out)
  assert.equal(cross(out).length, 0, clip.id + ' ' + time)
  return pads.map((ids, leg) => {
    const key = paws[leg]
    if (p[key + '.stance'] === 100) {
      const contact = footprint(out, rows[leg])
      assert.ok(Math.abs(contact.y) < 0.004)
      assert.ok(Math.hypot(contact.x - p[key + '.groundX'], contact.z - p[key + '.groundZ']) < 0.001)
    }
    const mean = (points, axis) => ids.reduce((s, i) => s + points[3 * i + axis], 0) / ids.length
    const centre = mean(rest, 2)
    const tangent = axis => ids.reduce((s, i) => s + out[3 * i + axis] * (rest[3 * i + 2] - centre), 0)
    return { y: mean(out, 1), z: mean(out, 2), pitch: Math.atan2(tangent(1), tangent(2)) }
  })
}

test('行走时收腕垂趾，伸爪着地时放平，支撑点不滑移', () => {
  const [front, , rear] = pose(walk, 0)
  assert.ok(front.pitch < -0.35 && front.y > 0.1)
  assert.ok(Math.abs(rear.pitch) < 0.12)
  assert.ok(Math.abs(pose(walk, 3)[0].pitch) < 0.15)
  assert.ok(pose(walk, 8)[2].pitch < -0.45)
})

test('疾跑蹬伸时左右脚错开高度，收腿前送时错开前后距离，跳帧回放不改变结果', () => {
  const flight = pose(run, 0)
  for (const i of [0, 2]) assert.ok(Math.abs(flight[i].y - flight[i + 1].y) > 0.1)
  const [, , hl, hr] = pose(run, 2.5)
  const [fl, fr] = pose(run, 6.5)
  assert.ok(Math.abs(hl.z - hr.z) > 0.07)
  assert.ok(Math.abs(fl.z - fr.z) > 0.14)
  assert.deepEqual(pose(run, 0), flight)
})

test('扑空时手腕向外翻开，脸颊与前掌在落地回弹的每个物理步都不穿插', () => {
  const clip = loadClip('studio', '甲-扑空与翻眼')
  r.pose(sample(clip, 0))
  const sim = new WorldCat(r, rest)
  sim.configure(clip.physics)
  sim.toggle(true)
  sim.mix = 1
  sim.seek()
  const flight = { trace: [], step: -1, high: 0 }
  for (let t = 1; t <= 30 * TICKS_PER_FRAME; t++) {
    stepReview(r, sim, flight, clip, t)
    if (t < 24 * TICKS_PER_FRAME) continue
    subdivide(K, r.cPose, out)
    assert.equal(cross(out).length, 0, '骨架 ' + t)
    sim.skin(out)
    assert.equal(cross(out).length, 0, '软体 ' + t)
  }
})
