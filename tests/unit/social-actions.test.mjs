import assert from 'node:assert/strict'
import test from 'node:test'
import { BufferAttribute, BufferGeometry, Vector3 } from '#three/three.module.js'
import { feet, sample } from '#animation/motion.mjs'
import { subdivide } from '#character/mesh/binding.mjs'
import { faceMaterial } from '#character/render/face.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { footprint, pawRegions } from '#character/rig/stance.mjs'
import { cranium, muzzleVertex } from '#game/character/landmarks.mjs'
import { Mood } from '#game/character/mood.mjs'
import { model } from '#tools/lib/model.mjs'
import { loadClip } from '#tools/build/content.mjs'

const { K, rest, idx, uv, inverses } = model()
const rig = new Rig(K, inverses),
  out = rest.slice(),
  pads = pawRegions.map(name => rig.art.plant.rowsFor(K.regions[name]))
const geometry = new BufferGeometry()
  .setAttribute('uv', new BufferAttribute(uv, 2))
  .setIndex(new BufferAttribute(idx, 1))
const face = faceMaterial(geometry, rest)

// Inspect the subdivided silhouette and the actual per-eye uniforms after the
// game's natural expression has mixed the shared and individual controls.
function pose(clip, frame) {
  const p = sample(clip, frame)
  new Mood().apply(p, clip.fieldSlot, 0)
  rig.pose(p)
  subdivide(K, rig.cPose, out)
  face.set(p, out)
  const at = id => new Vector3().fromArray(out, id * 3)
  const { eyeStrength, face_eyeL, face_eyeR, face_lips, face_upper, face_lashes } = face.uniforms
  assert.equal(eyeStrength.value, 1)
  return {
    p,
    forehead: at(cranium[0]).lerp(at(cranium[1]), 0.5),
    muzzle: at(muzzleVertex),
    tip: at(K.regions.tail.at(-1)),
    root: rig.unit.base.clone(),
    soles: pads.map(ids => footprint(out, ids)),
    left: face_eyeL.value.clone(),
    right: face_eyeR.value.clone(),
    mouth: face_lips.value.clone(),
    arc: face_upper.value.w,
    tight: face_lashes.value.y
  }
}

// A step change of an anchor under a loaded pad produces a one-tick skid.
function checkFootsteps(clip) {
  for (const [index, leg] of feet.entries()) {
    const changes = new Set()
    for (const axis of ['groundX', 'groundZ']) {
      const keys = clip.contacts[leg + '.' + axis]
      for (const [i, [t, value]] of keys.entries()) {
        if (i && value !== keys[i - 1][1]) changes.add(t)
      }
    }
    for (const t of changes) {
      const { p, soles } = pose(clip, t)
      assert.equal(p[leg + '.stance'], 0, leg + ' ' + t)
      assert.ok(soles[index].y > 0.012, leg + ' ' + t + ' 换落点时掌垫必须离地')
      assert.ok(soles.filter(v => v.y < 0.005).length >= 2, leg + ' ' + t + ' 有其他掌垫支撑')
    }
  }
}

test('追尾巴先移眼再回头，尾尖两次靠近又躲开，扑空后低头眯眼', () => {
  const clip = loadClip('game', '追尾巴')
  checkFootsteps(clip)
  const glance = pose(clip, 6)
  assert.ok(glance.left.z > 0.55 && glance.right.z > glance.left.z && glance.muzzle.z > 0.7)
  for (const [turn, lift, catchUp, miss] of [
    [15, 30, 35, 39],
    [49, 55, 61, 65]
  ]) {
    const near = pose(clip, turn),
      reach = pose(clip, lift),
      step = pose(clip, catchUp),
      away = pose(clip, miss)
    assert.ok(near.muzzle.distanceTo(near.tip) < 0.8)
    assert.ok(reach.soles[0].y > 0.075 && reach.soles[1].y < 0.005)
    assert.ok(reach.soles[0].distanceTo(reach.tip) < 1.13, '爪子向尾尖横扫')
    assert.ok(
      step.soles[0].y < 0.005 && step.soles[1].y > 0.04 && step.soles[2].y > 0.035,
      '撑住后换另一对脚'
    )
    assert.ok(step.soles[0].distanceTo(step.tip) > 1.7, '尾尖先躲开')
    assert.ok(away.muzzle.distanceTo(away.tip) > 1.9 && away.left.x === 1 && away.right.x === 1)
  }
  const start = pose(clip, 26)
  assert.ok(start.soles[0].y > 0.025 && start.soles[3].y < 0.005, '前爪先抬，后腿仍蹬地')
  const low = pose(clip, 65)
  assert.ok(low.p['travel.yaw'] > 75 && low.muzzle.y < 0.48 && low.tight === 1)
})

// 在母模两侧取对称的材质点。各控制通道的正方向不同，
// 要看蒙皮横滚到达峰值的顺序，才知道中背是否跟着肩膀走。
function section(x, y, z) {
  const nearest = side => {
    let best = Infinity,
      offset
    for (let i = 0; i < rest.length; i += 3) {
      const d = (rest[i] - side) ** 2 + (rest[i + 1] - y) ** 2 + (rest[i + 2] - z) ** 2
      if (d < best) {
        best = d
        offset = i
      }
    }
    return offset
  }
  const l = nearest(x),
    r = nearest(-x)
  return () => Math.atan2(out[r + 1] - out[l + 1], out[l] - out[r])
}

test('甩水从头抖到尾尖，撑地换脚以后先睁右眼，再抬头松口', () => {
  const clip = loadClip('game', '甩水')
  const roll = [
    section(0.89, 1.4, 0.1),
    section(0.53, 0.61, 0),
    section(0.46, 0.61, -0.34),
    section(0.53, 0.61, -0.66)
  ]
  const wave = []
  for (let t = 12; t <= 21; t++) {
    const { root, tip } = pose(clip, t)
    wave.push([...roll.map(read => read()), root.x, rig.unit.links[6].p.x, tip.x])
  }
  const peaks = wave[0].map((_, i) => {
    const values = wave.map(row => row[i])
    return values.indexOf(Math.max(...values)) + 12
  })
  assert.ok(
    peaks.every((t, i) => !i || t > peaks[i - 1]),
    '头、肩、背、髋、尾根、尾中、尾尖 ' + peaks.join(' ')
  )
  for (const t of [20, 24, 28]) {
    const q = pose(clip, t)
    assert.ok(q.left.x === 1 && q.right.x === 1 && q.tight === 1)
    assert.ok(Math.abs(q.tip.x) > 0.4 && q.forehead.x * q.tip.x < -0.08)
  }
  const a = pose(clip, 39),
    b = pose(clip, 45)
  assert.ok(a.soles[1].y > 0.045 && a.soles[2].y > 0.04 && b.soles[0].y > 0.05 && b.soles[3].y > 0.025)
  const peek = pose(clip, 53),
    tall = pose(clip, 62)
  assert.ok(peek.left.x === 1 && peek.right.x === 0)
  assert.ok(tall.muzzle.y > peek.muzzle.y + 0.5 && tall.mouth.x > 0.24)
})

test('蹭蹭先闻两下，贴近的一眼先闭，重心从脸颊过渡到尾根，最后仰头笑', () => {
  const clip = loadClip('game', '蹭蹭')
  checkFootsteps(clip)
  const breath = pose(clip, 15)
  for (const t of [12, 18]) {
    const sniff = pose(clip, t)
    assert.ok(sniff.muzzle.y < breath.muzzle.y - 0.08 && sniff.mouth.x > breath.mouth.x + 0.07)
  }
  const lean = pose(clip, 31),
    cheek = pose(clip, 39),
    hip = pose(clip, 73),
    brush = pose(clip, 79),
    happy = pose(clip, 85)
  assert.ok(lean.left.x > 0.9 && lean.right.x < 0.65)
  assert.ok(cheek.forehead.x > 0.28 && cheek.root.x < 0 && cheek.p['earL.sweep'] > 70)
  assert.ok(hip.forehead.x < 0.04 && hip.root.x > 0.18 && hip.tip.y > hip.root.y + 0.8)
  assert.ok(
    hip.soles[3].z > cheek.soles[3].z + 0.06 && hip.soles[3].x > cheek.soles[3].x + 0.06,
    '后掌向贴脸那侧挪步'
  )
  assert.ok(
    brush.root.x < hip.root.x && brush.tip.x > hip.tip.x + 0.15 && brush.tip.x > brush.root.x + 0.35,
    '胯先收，尾尖最后绕过来'
  )
  assert.ok(happy.left.x === 1 && happy.right.x === 1 && happy.arc > 0.7)
  assert.ok(happy.muzzle.y > cheek.muzzle.y + 0.42 && happy.mouth.z > 0.7)
})
