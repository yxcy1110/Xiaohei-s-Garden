import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { K, cross, out, r } from '#tests/support/character.mjs'
import { feet, sample, sampleTrack, validate } from '#animation/motion.mjs'
import { subdivide } from '#character/mesh/binding.mjs'
import { motion } from '#tools/lib/paths.mjs'
import { loadClip } from '#tools/build/content.mjs'
import { compose, drafts, finish, print } from '#tools/motion/drafts.mjs'
import { overlap, tips } from '#tools/motion/overlap.mjs'

const made = Object.fromEntries(Object.keys(drafts).map(id => [id, finish(id)]))
const { 探爪: tap, 踩奶: knead } = Object.fromEntries(Object.entries(made).map(([id, q]) => [id, q.clip]))
const pads = (m, t) => {
  r.pose(sample(m, t))
  return r.art.pads.map(p => p.toArray())
}

test('探爪和踩奶从站立接入接出，没有位移，生成结果可复现并可重新载入', () => {
  const standing = sample(loadClip('game', '闻闻'), 0)
  for (const [id, { clip }] of Object.entries(made)) {
    for (const t of [0, clip.end]) {
      const p = sample(clip, t)
      for (const key in p) assert.ok(Math.abs(p[key] - standing[key]) < 0.002, id + ' ' + t + ' ' + key)
    }
    for (let t = 0; t <= clip.end; t++) {
      const p = sample(clip, t)
      for (const key of ['forward', 'side', 'height', 'yaw']) assert.equal(p['travel.' + key], 0)
    }
    assert.ok(clip.once && clip.fieldSlot === id && clip.markers.length >= 6)
    assert.ok(clip.markers.every(([t], i) => t < clip.end && (!i || t > clip.markers[i - 1][0])))
    const text = print(clip)
    assert.deepEqual(validate(JSON.parse(text)), clip)
    assert.equal(print(finish(id).clip), text)
    // The file in the game library is generated. Edit the source, then write it
    // again. There is no second copy to keep in step.
    assert.equal(fs.readFileSync(motion('game', id), 'utf8').replaceAll('\r', ''), text, id)
  }
})

test('探爪先移重心再抬爪，悬停后两帧点到，按住，再快速缩回', () => {
  const lift = tap.curves['FR.stance'].find(q => q[1] === 0)[0]
  assert.ok(sample(tap, lift - 2)['chest.x'] > 0.035, '抬爪前重心已在左侧')
  const path = Array.from({ length: tap.end + 1 }, (_, t) => pads(tap, t)[1])
  const speed = t => Math.hypot(...path[t].map((v, i) => v - path[t - 1][i]))
  const held = (a, b) => Math.max(...Array.from({ length: b - a }, (_, i) => speed(a + 1 + i)))
  // Hover, first touch, and the longer second touch are all readable holds.
  assert.ok(held(16, 20) < 0.02, '悬停')
  assert.ok(held(22, 25) < 0.02, '第一点')
  assert.ok(held(38, 43) < 0.02, '第二点')
  for (const [from, to] of [
    [20, 22],
    [36, 38]
  ]) {
    assert.ok(path[from][1] - path[to][1] > 0.08 && path[to][2] - path[from][2] > 0.05, '往前下方点 ' + to)
    assert.ok(path[to][1] > 0 && path[to][1] < 0.17, '点到矮东西的高度 ' + path[to][1])
  }
  assert.ok(path[28][1] - path[25][1] > 0.12, '缩回')
  let turns = 0,
    last = 0
  for (let t = 45; t < 56; t++) {
    const s = Math.sign(sample(tap, t + 1)['FR.spread'] - sample(tap, t)['FR.spread'])
    if (s && last && s !== last) turns++
    if (s) last = s
  }
  assert.ok(turns >= 3, '甩爪 ' + turns)
})

test('踩奶总有一只前爪承重，身体压向落地的一侧，节奏逐渐放慢', () => {
  const lifted = { FL: [], FR: [] }
  for (let t = 0; t <= knead.end; t++) {
    const p = sample(knead, t),
      up = ['FL', 'FR'].filter(f => p[f + '.stance'] < 1)
    assert.ok(up.length < 2, '两只前爪同时离地 ' + t)
    assert.ok(p['HL.stance'] === 100 && p['HR.stance'] === 100)
    if (!up.length) continue
    const [f] = up
    if (lifted[f].at(-1)?.at(-1) === t - 1) lifted[f].at(-1).push(t)
    else lifted[f].push([t])
  }
  const beats = [...lifted.FL, ...lifted.FR].map(q => q[0]).sort((a, b) => a - b)
  assert.equal(lifted.FR.length, 3)
  assert.equal(lifted.FL.length, 2)
  const gaps = beats.slice(1).map((t, i) => t - beats[i])
  assert.ok(
    gaps.every((g, i) => !i || g > gaps[i - 1]),
    '间隔 ' + gaps
  )
  for (const [f, sign] of [
    ['FR', 1],
    ['FL', -1]
  ])
    for (const run of lifted[f]) {
      const mid = run[run.length >> 1]
      assert.ok(sample(knead, mid)['chest.x'] * sign > 0.02, f + ' 重心 ' + mid)
      assert.ok(pads(knead, mid)[f === 'FL' ? 0 : 1][1] > 0.05, f + ' 抬起 ' + mid)
      assert.ok(pads(knead, run.at(-1) + 4)[f === 'FL' ? 0 : 1][1] < 0.004, f + ' 落稳 ' + mid)
    }
})

test('承重的爪子不滑动，全程没有穿插', () => {
  for (const [id, { clip }] of Object.entries(made)) {
    const anchor = []
    for (let t = 0; t <= clip.end; t++) {
      const now = pads(clip, t)
      feet.forEach((f, i) => {
        if (r.p[f + '.stance'] < 99.9) anchor[i] = null
        else {
          anchor[i] ??= now[i]
          assert.ok(
            Math.hypot(now[i][0] - anchor[i][0], now[i][2] - anchor[i][2]) < 0.004,
            id + ' ' + f + ' ' + t
          )
        }
      })
      subdivide(K, r.cPose, out)
      assert.equal(cross(out).length, 0, id + ' 穿插 ' + t)
      assert.equal(r.volume().flipped, 0, id + ' 翻转 ' + t)
    }
  }
})

test('余动只改耳朵和尾巴，晚于头部，静止时什么也不加', () => {
  const source = compose('探爪'),
    before = structuredClone(source)
  const { clip, peak } = overlap(source)
  assert.deepEqual(source, before, '不改传入的动作')
  for (const key in clip.curves)
    if (!/^(ear[LR]\.(tilt|fold)|tail\d\.(up|side))$/.test(key))
      assert.deepEqual(clip.curves[key], source.curves[key], key)
  assert.deepEqual(clip.contacts, source.contacts)
  assert.deepEqual(clip.expressions, source.expressions)
  // Hand-placed keys stay on their frames, new ones fall on whole frames.
  for (const key in source.curves)
    for (const [t] of source.curves[key]) assert.ok(clip.curves[key].some(q => q[0] === t))
  assert.ok(peak['earL.tilt'] > 3 && peak['earL.tilt'] <= tips.earL.limit)
  const extra = (key, t) =>
    sampleTrack(clip.curves[key], t, key, 'auto') - sampleTrack(source.curves[key], t, key, 'auto')
  const strongest = (key, a, b) => {
    let at = a
    for (let t = a; t <= b; t += 0.2) if (Math.abs(extra(key, t)) > Math.abs(extra(key, at))) at = t
    return at
  }
  // The head is thrown back between frames 25 and 28. The ears swing after it.
  let fast = 25
  const rate = t => Math.abs(sample(source, t + 0.1)['head.nod'] - sample(source, t - 0.1)['head.nod'])
  for (let t = 25; t < 28; t += 0.2) if (rate(t) > rate(fast)) fast = t
  for (const ear of ['earL.tilt', 'earR.tilt']) assert.ok(strongest(ear, 25, 34) > fast, ear)
  const still = structuredClone(source)
  for (const part of ['curves', 'contacts'])
    for (const key in still[part]) still[part][key] = [[0, still[part][key][0][1]]]
  assert.deepEqual(overlap(still).clip, still)
})
