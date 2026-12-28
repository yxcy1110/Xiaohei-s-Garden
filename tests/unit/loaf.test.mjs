import assert from 'node:assert/strict'
import test from 'node:test'
import { BufferAttribute, BufferGeometry, Vector3 } from '#three/three.module.js'
import { sample } from '#animation/motion.mjs'
import { subdivide } from '#character/mesh/binding.mjs'
import { faceMaterial } from '#character/render/face.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { footprint, pawRegions } from '#character/rig/stance.mjs'
import { cranium } from '#game/character/landmarks.mjs'
import { Mood } from '#game/character/mood.mjs'
import { sideProfile } from '#tests/support/profile.mjs'
import { loadClip } from '#tools/build/content.mjs'
import { model } from '#tools/lib/model.mjs'

const { K, idx, rest, inverses, uv } = model()
const rig = new Rig(K, inverses)
const out = rest.slice()
const profile = sideProfile(rig, idx)
const geometry = new BufferGeometry()
  .setAttribute('uv', new BufferAttribute(uv, 2))
  .setIndex(new BufferAttribute(idx, 1))
const face = faceMaterial(geometry, rest)
const clip = loadClip('game', '揣手')
const surface = ids => rig.art.plant.rowsFor(ids)
const pads = pawRegions.map(name => surface(K.regions[name]))
// Follow the original sole and wrist rings even when the paw rolls onto its edge.
const soles = pads.slice(0, 2).map(ids => ids.filter(i => rest[3 * i + 1] < 0.049))
const wrists = pads.slice(0, 2).map(ids => ids.filter(i => rest[3 * i + 1] > 0.14 && rest[3 * i + 1] < 0.215))
const rear = surface(K.regions.body).filter(i => rest[3 * i + 2] < -0.72)
const tail = K.regions.tail
const half = Math.floor(tail.length / 2)
const middle = surface(tail.slice(half - 16, half + 16))
const tip = surface(tail.slice(-16))

function pose(t, motion = clip) {
  const p = sample(motion, t)
  new Mood().apply(p, motion.fieldSlot, 0)
  rig.pose(p)
  subdivide(K, rig.cPose, out)
  face.set(p, out)
  const mean = ids =>
    ids.reduce((v, i) => v.add(new Vector3().fromArray(out, 3 * i)), new Vector3()).divideScalar(ids.length)
  const u = face.uniforms
  return {
    pads: pads.map(ids => footprint(out, ids)),
    soles: soles.map(mean),
    wrists: wrists.map(mean),
    rump: footprint(out, rear).y,
    head: mean(cranium),
    tail: mean(tip),
    middle: mean(middle),
    profile: profile(out),
    eyes: [u.face_eyeL.value.x, u.face_eyeR.value.x],
    arc: u.face_upper.value.w
  }
}

test('揣手先落臀再交替抬腕，重心留在支撑爪一侧', () => {
  const [stand, sit, right, foldR, one, left, foldL] = [0, 9, 14, 17, 21, 24, 27].map(t => pose(t))
  assert.ok(stand.rump > 0.17 && sit.rump < 0.02)
  assert.ok(sit.pads.slice(0, 2).every(p => p.y < 0.008))
  assert.ok(right.pads[1].y > 0.07 && right.pads[0].y < 0.008 && right.head.x > 0.1)
  assert.ok(foldR.soles[1].x > foldR.wrists[1].x + 0.05 && foldR.soles[1].y > 0.1)
  assert.ok(one.soles[0].x > 0.29 && one.soles[1].x - one.wrists[1].x > 0.08)
  assert.ok(left.pads[0].y > 0.09 && left.pads[1].y < 0.008 && left.head.x < -0.09)
  assert.ok(foldL.soles[0].x < foldL.wrists[0].x - 0.05 && foldL.soles[0].y > 0.1)
  assert.ok(left.soles[1].distanceTo(one.soles[1]) < 0.02)
})

test('揣好后两腕持续内折，尾尖绕过臀侧，慢眨后抬头', () => {
  const prone = pose(15, loadClip('game', '伏地'))
  const [tuck, wrap, resting, alert] = [36, 50, 58, 75].map(t => pose(t))
  for (const s of [tuck, wrap, resting, alert]) {
    assert.ok(s.soles[0].x < s.wrists[0].x - 0.08 && s.soles[1].x > s.wrists[1].x + 0.08)
    assert.ok(s.pads.every((p, i) => p.y < 0.01 && p.distanceTo(tuck.pads[i]) < 0.01) && s.rump < 0.02)
    assert.ok(s.profile.frontGap < 0.03 && s.profile.frontGap < prone.profile.frontGap * 0.6)
    assert.ok(s.head.y > prone.head.y + 0.11 && s.head.z < prone.head.z - 0.14)
  }
  assert.ok(tuck.tail.y > 0.6 && wrap.tail.x < -0.55 && wrap.tail.y < 0.13)
  assert.ok(resting.tail.z > resting.middle.z + 0.12)
  for (const t of [52, 67]) assert.ok(pose(t).eyes.every(v => v > 0.2 && v < 0.7))
  for (const t of [56, 58, 61]) assert.ok(pose(t).eyes.every(v => v === 1))
  assert.ok(resting.arc > 0.6 && alert.eyes.every(v => v < 0.05))
  assert.ok(alert.head.y > resting.head.y + 0.13)
})

test('揣手结束时反向逐爪撑开，掌心落稳后起身', () => {
  const [left, one, right, both, up] = [84, 88, 93, 98, 108].map(t => pose(t))
  assert.ok(left.pads[0].y > 0.09 && left.pads[1].y < 0.008 && left.head.x < -0.1)
  assert.ok(one.soles[0].x > 0.29 && one.soles[1].x > -0.17 && one.pads[0].y < 0.008)
  assert.ok(right.pads[1].y > 0.05 && right.pads[0].y < 0.008 && right.head.x > 0.1)
  assert.ok(both.soles.every(p => Math.abs(p.x) > 0.29 && p.y < 0.025) && both.rump < 0.025)
  assert.ok(up.pads.every(p => p.y < 0.01) && up.rump > 0.17 && up.head.y > 1.38)
})
