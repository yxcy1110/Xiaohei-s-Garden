import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { gestures } from '#animation/gestures.mjs'
import { sample } from '#animation/motion.mjs'
import { buttons } from '#game/movement/actions.mjs'
import { checkMotion, sections } from '#game/movement/library.mjs'
import { freshNeeds, skills } from '#game/life/needs.mjs'
import { pastime } from '#game/life/places.mjs'
import { height } from '#game/world/terrain/terrain.mjs'
import { gameLibrary, studioShelf } from '#tools/build/content.mjs'
import { motion } from '#tools/lib/paths.mjs'
import { drafts, finish, print } from '#tools/motion/drafts.mjs'

const lib = gameLibrary()
test('猫咪百态由源曲线生成，能从站姿接入与接出，也能在动作室修改后放回小院', () => {
  const standing = sample(lib.闻闻, 0)
  const shelf = studioShelf({ covers: false })
  const ids = sections.flatMap(([, list]) => list)
  assert.deepEqual([...new Set(gestures)], gestures)
  assert.deepEqual(Object.keys(drafts).sort(), [...gestures, '探爪', '踩奶'].sort())
  for (const id of gestures) {
    assert.equal(buttons.filter(key => key === id).length, 1, id)
    assert.equal(ids.filter(key => key === id).length, 1, id)
    const m = lib[id]
    assert.equal(m.fieldSlot, id)
    assert.ok(m.once && m.markers.length >= 6, id)
    assert.ok(
      m.markers.every(([t], i) => t < m.end && (!i || t > m.markers[i - 1][0])),
      id
    )
    const matches = shelf.filter(a => a.id === id)
    assert.equal(matches.length, 1, id)
    assert.deepEqual(checkMotion(lib, id, matches[0].clip), m)
    for (const t of [0, m.end]) {
      const p = sample(m, t)
      for (const k of Object.keys(standing))
        assert.ok(Math.abs(p[k] - standing[k]) < 0.002, id + ' ' + t + ' ' + k)
    }
    for (const part of ['eye', 'gaze', 'mouth']) {
      const keys = Object.keys(m.expressions).filter(k => k.startsWith(part))
      assert.ok(
        keys.some(k => m.expressions[k].some(([, v]) => v !== standing[k])),
        id + ' ' + part
      )
    }
    const json = fs.readFileSync(motion('game', id), 'utf8').replaceAll('\r', '')
    assert.equal(print(finish(id).clip), json, id)
  }
})

test('落脚后按地点挑选日常动作，旧录像和旧动作库保持原选择', () => {
  const d = { lib, id: '站立', x: -9.47, z: -10.51, trail: { room: () => true } }
  d.basis = height(d.x, d.z)
  const q = { skills, needs: freshNeeds(), turn: 0, seed: 42 }
  const care = ['刨坑', '洗脸', '挠耳', '打哈欠', '揣手']
  const seen = new Set()
  const legacy = Object.fromEntries(Object.entries(lib).filter(([key]) => !gestures.includes(key)))
  for (let turn = 0; turn < 320; turn++) {
    q.turn = turn
    for (const place of ['草坡', '绣球丛', '屋檐下']) {
      const action = pastime(q, d, place)
      if (gestures.includes(action)) {
        seen.add(action)
        if (place === '绣球丛') assert.ok(['捉虫', '打喷嚏'].includes(action))
        else assert.ok(care.includes(action) && (place !== '屋檐下' || action !== '刨坑'))
        const slope = { ...d, trail: { room: () => false } }
        assert.ok(!gestures.includes(pastime(q, slope, place)))
      }
      const old = pastime({ ...q, skills: 2 }, d, place)
      assert.ok(!gestures.includes(old))
      assert.equal(pastime(q, { ...d, lib: legacy }, place), old)
    }
  }
  assert.deepEqual(seen, new Set([...care, '捉虫', '打喷嚏']))
  assert.equal(pastime(q, d, '睡莲池', true), '甩水')
  assert.equal(pastime({ ...q, skills: 2 }, d, '睡莲池', true), '甩头')
  assert.equal(pastime(q, { ...d, lib: legacy }, '睡莲池', true), '甩头')
})
