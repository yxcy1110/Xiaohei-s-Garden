import assert from 'node:assert/strict'
import test from 'node:test'
import { BufferAttribute, BufferGeometry, Vector3 } from '#three/three.module.js'
import { TICKS_PER_FRAME } from '#core/time.mjs'
import { sample } from '#animation/motion.mjs'
import { subdivide } from '#character/mesh/binding.mjs'
import { faceMaterial } from '#character/render/face.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { footprint, pawRegions } from '#character/rig/stance.mjs'
import { Mood } from '#game/character/mood.mjs'
import { cranium, muzzleVertex } from '#game/character/landmarks.mjs'
import { model } from '#tools/lib/model.mjs'
import { loadClip } from '#tools/build/content.mjs'

const { K, idx, uv, rest, inverses } = model()
const r = new Rig(K, inverses)
const out = rest.slice()
const geometry = new BufferGeometry()
  .setAttribute('uv', new BufferAttribute(uv, 2))
  .setIndex(new BufferAttribute(idx, 1))
const face = faceMaterial(geometry, rest)
const surface = ids => r.art.plant.rowsFor(ids)
const pads = pawRegions.map(k => surface(K.regions[k]))
// Track the same material even when a paw points up, away from the ground.
const soles = pads.map(ids => ids.filter(i => rest[3 * i + 1] < 0.05))
const body = surface(K.regions.body)
const belly = body.filter(i => rest[3 * i + 1] < 0.35 && Math.abs(rest[3 * i + 2] + 0.33) < 0.13)
const back = body.filter(i => rest[3 * i + 1] > 0.71 && Math.abs(rest[3 * i + 2] + 0.47) < 0.16)
const hips = body.filter(i => rest[3 * i + 2] < -0.78 && rest[3 * i + 1] > 0.45)
const tail = surface(K.regions.tail)
const tip = surface(K.regions.tail.slice(-16))

function pose(clip, t) {
  const p = sample(clip, t)
  new Mood().apply(p, clip.fieldSlot, 0)
  r.pose(p)
  subdivide(K, r.cPose, out)
  face.set(p, out)
  const at = i => new Vector3().fromArray(out, 3 * i)
  const mean = ids => ids.reduce((v, i) => v.add(at(i)), new Vector3()).divideScalar(ids.length)
  const u = face.uniforms
  assert.equal(u.eyeStrength.value, 1)
  return {
    pads: pads.map(ids => footprint(out, ids)),
    soles: soles.map(mean),
    belly: mean(belly),
    back: mean(back),
    hips: mean(hips),
    tail: mean(tip),
    tailLow: footprint(out, tail).y,
    head: mean(cranium),
    nose: at(muzzleVertex),
    left: u.face_eyeL.value.clone(),
    right: u.face_eyeR.value.clone(),
    pupil: u.face_look.value.clone(),
    lips: u.face_lips.value.clone(),
    fangs: u.face_fangs.value,
    round: u.face_round.value,
    tight: u.face_lashes.value.y,
    arc: u.face_upper.value.w
  }
}

test('弓背换脚后四爪撑住，侧身立尾，露牙哈气再松肩', () => {
  const clip = loadClip('game', '弓背')
  const [resting, first, second, arch, teeth, hiss, blink, relax] = [0, 8, 13, 20, 31, 43, 55, 58].map(t =>
    pose(clip, t)
  )
  assert.ok(first.pads[0].y > 0.06 && first.pads[3].y > 0.04)
  assert.ok(second.pads[1].y > 0.07 && second.pads[2].y > 0.06)
  for (const q of [arch, teeth, hiss]) {
    assert.ok(
      q.pads.every(v => v.y < 0.008),
      '背拱起来时后脚也要踩住'
    )
    assert.ok(q.head.x - q.hips.x > 0.5 && q.nose.x < q.head.x, '身体横过来，脸仍对着前方')
    assert.ok(q.belly.y > resting.belly.y + 0.16 && q.back.y > resting.back.y + 0.035)
    assert.ok(q.tail.y > q.hips.y + 0.64)
  }
  assert.ok(arch.lips.x < 0.05 && arch.fangs === 0)
  assert.ok(teeth.lips.x > 0.46 && teeth.fangs === 1 && teeth.lips.y > 1.3)
  assert.ok(hiss.lips.x > teeth.lips.x + 0.16 && hiss.fangs === 1)
  assert.ok(hiss.pupil.y < 0.4 && hiss.left.y > 0.35 && hiss.right.y > 0.35)
  assert.ok(blink.left.x === 1 && blink.right.x === 1 && blink.fangs === 0)
  assert.ok(relax.tail.y < 0.75 && relax.head.y < hiss.head.y - 0.2)
})

test('晒肚皮从同一侧翻回，仰卧抱爪、交替蹬腿和舒展各有停顿', () => {
  const clip = loadClip('game', '晒肚皮')
  const [side, hug, kickR, kickL, stretch, returning, upright] = [19, 40, 50, 60, 73, 95, 110].map(t =>
    pose(clip, t)
  )
  for (const q of [side, returning]) assert.ok(q.belly.x > q.back.x + 0.32)
  // Compare the two pad axes in the frontal plane. The forequarters turn
  // first in either direction, instead of all four paws banking in unison.
  const bank = (a, b) => Math.atan2(a.y - b.y, a.x - b.x)
  for (const [t, direction] of [
    [11, 1],
    [24, 1],
    [88, -1],
    [94, -1]
  ]) {
    const [fl, fr, hl, hr] = pose(clip, t).soles
    assert.ok(direction * (bank(fl, fr) - bank(hl, hr)) > 0.14, '翻身时肩带带动髋部')
  }
  assert.ok(side.left.x < 0.1 && side.right.x > 0.85, '侧躺时先睁上面那只眼')
  for (const q of [hug, kickR, kickL, stretch]) {
    assert.ok(q.belly.y > q.back.y + 0.34 && q.nose.y > q.head.y + 0.6)
    assert.ok(q.soles[0].y > 1 && q.soles[1].y > 1)
  }
  assert.ok(hug.soles[0].distanceTo(hug.soles[1]) < 0.48 && hug.pupil.x > 1.1)
  assert.ok(kickR.soles[3].z < kickR.soles[2].z - 0.24)
  assert.ok(kickL.soles[2].z < kickL.soles[3].z - 0.4)
  assert.ok(kickR.left.x === 1 && kickR.right.x === 1 && kickR.arc > 0.8)
  assert.ok(stretch.soles[0].distanceTo(stretch.soles[1]) > 0.78)
  assert.ok(stretch.soles[2].z < -1.3 && stretch.soles[3].z < -1.2)
  // The floor correction can kick the tip up and back between whole frames.
  for (const start of [28, 76]) {
    let previous = pose(clip, start)
    for (let i = 1; i <= 4 * TICKS_PER_FRAME; i++) {
      const q = pose(clip, start + i / TICKS_PER_FRAME)
      assert.ok(q.tailLow >= -0.001 && q.tail.distanceTo(previous.tail) < 0.05, '尾尖贴地时不能穿地或弹跳')
      previous = q
    }
  }
  assert.ok(upright.pads.every(v => v.y < 0.01) && upright.back.y > upright.belly.y + 0.4)
})

test('伏猎换胯时交替抬起对侧后爪，另外三爪踩稳，最后一下收短', () => {
  const clip = loadClip('game', '伏猎')
  const home = pose(clip, 19).pads
  for (const [start, peak, end, foot] of [
    [20, 23, 25, 3],
    [25, 28, 30, 2],
    [30, 33, 35, 3],
    [35, 37, 39, 2]
  ]) {
    const sign = foot === 3 ? 1 : -1
    for (let i = start * TICKS_PER_FRAME; i <= end * TICKS_PER_FRAME; i++) {
      const t = i / TICKS_PER_FRAME
      const q = pose(clip, t)
      for (const [j, pad] of q.pads.entries()) {
        if (j === foot && t > start && t < end) continue
        assert.ok(pad.distanceTo(home[j]) < 0.003, `第 ${t} 帧第 ${j} 爪偏离脚印`)
      }
      if (t !== peak) continue
      assert.ok(q.pads[foot].y > 0.065 && q.pads[foot].y < 0.16)
      assert.ok(q.pads[foot].z < home[foot].z - 0.012, '抬爪时向后收脚')
      assert.ok(sign * r.art.com.x > 0.026 && sign * q.hips.x > 0.075, '重心移向支撑侧')
      assert.ok(sign * q.tail.x > 0.14 && q.tail.y < q.hips.y)
      assert.ok(Math.abs(q.nose.x) < 0.07, '头朝向猎物')
    }
  }
  const load = pose(clip, 40)
  assert.ok(
    load.pads.every((v, i) => v.distanceTo(home[i]) < 0.003),
    '四爪归位后再扑'
  )
})

test('伏猎压低前胸，后脚蹬离，前掌先落地再探看', () => {
  const clip = loadClip('game', '伏猎')
  const [alert, low, load, launch, air, land, press, peek, check] = [9, 19, 40, 43, 46, 50, 53, 58, 66].map(
    t => pose(clip, t)
  )
  assert.ok(low.head.y < alert.head.y - 0.2 && low.nose.z > alert.nose.z + 0.2)
  assert.ok(load.pupil.x > 1.2 && load.left.y > 0.3)
  assert.ok(load.hips.y < low.hips.y - 0.08 && launch.hips.y > load.hips.y + 0.1, '后腿先压低再蹬伸')
  assert.ok(launch.pads[0].y > 0.025 && launch.pads[1].y > 0.025)
  assert.ok(launch.pads[2].y < 0.005 && launch.pads[3].y < 0.005, '前爪离地时两只后爪仍在发力')
  assert.ok(air.pads.every(v => v.y > 0.1 && v.y < 0.32))
  assert.ok(air.pads[0].z - air.pads[3].z > 1.7 && air.nose.z - load.nose.z > 0.4)
  assert.ok(air.pads[2].z - air.pads[3].z > 0.12, '蹬伸时两只后脚略微错开')
  assert.ok(air.belly.y > Math.max(...air.pads.map(v => v.y)) + 0.2, '腾空时四肢低于腹线')
  assert.ok(land.pads[1].y < 0.01 && land.pads[3].y > 0.2)
  assert.ok(press.pads.every(v => v.y < 0.008) && press.head.y < 1 && press.belly.y < 0.18)
  assert.ok(press.tight === 1 && press.left.x === 1 && press.right.x === 1)
  assert.ok(peek.left.x < 0.05 && peek.right.x === 1)
  assert.ok(check.left.z < 0 && check.right.z > 0 && check.lips.x > 0.2 && check.round > 0.9)
  for (let i = 0; i < 4; i++) assert.ok(check.pads[i].distanceTo(press.pads[i]) < 0.01, '探看时保持落点')
  for (const [t, foot] of [
    [68.4, 0],
    [73.4, 1]
  ]) {
    const q = pose(clip, t)
    assert.ok(q.pads[foot].y > 0.025 && q.pads[foot].z > 0.5, '撤步先抬腕再往回收')
    assert.ok(q.pads[1 - foot].y < 0.008 && q.pads[2 + foot].y < 0.008, '对侧前掌和同侧后爪撑住')
  }
})
