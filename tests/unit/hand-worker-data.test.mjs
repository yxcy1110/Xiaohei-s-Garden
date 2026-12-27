import assert from 'node:assert/strict'
import test from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { feet, sample } from '#animation/motion.mjs'
import { verify } from '#character/mesh/binding.mjs'
import { pack } from '#character/playback/pose-frame.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { Pipeline, poseInit } from '#game/character/pipeline.mjs'
import { gameLibrary } from '#tools/build/content.mjs'
import { K, inverses, rest } from '#tests/support/character.mjs'
import { equalArray } from '#tests/support/equal-array.mjs'

test('姿势线程只带四掌与尾部所需的完整细分行，母模和尾部分区不变', () => {
  const r = new Rig(K, inverses)
  const tail = r.unit.detached.render.slice()
  const original = structuredClone(K)
  const data = structuredClone(poseInit(r))
  assert.ok(isDeepStrictEqual(K, original), '姿势线程初始化改动了母模')
  equalArray(r.unit.detached.render, tail, '初始化后的尾部分区')
  for (const key of ['bindIds', 'bindW', 'schema']) assert.ok(!(key in data.K))
  assert.throws(() => verify(data.K, rest), /模型或绑定版本不匹配/)

  // Rebuild even the normally cached row sets from the worker data alone.
  const worker = new Rig(data.K, inverses)
  equalArray(worker.unit.detached.render, tail, '线程内重建的尾部分区')
  const { plant } = worker.art
  assert.ok(
    isDeepStrictEqual(
      plant.ids.map(ids => plant.rowsFor(ids)),
      data.rows
    ),
    '重建的四掌细分行不符'
  )
  const paws = new Set(data.rows.flatMap(ids => [...ids]))
  const { renderColumns, renderWeights, renderOffsets } = data.K
  let at = 0
  for (let i = 0; i < tail.length; i++) {
    assert.equal(renderOffsets[i], at)
    if (!tail[i] && !paws.has(i)) continue
    for (let j = K.renderOffsets[i]; j < K.renderOffsets[i + 1]; j++) {
      assert.equal(renderColumns[at], K.renderColumns[j])
      assert.equal(renderWeights[at++], K.renderWeights[j])
    }
  }
  assert.equal(at, renderOffsets.at(-1))
  assert.equal(at, renderWeights.length)
  assert.equal(at, renderColumns.length)
  assert.ok(at < K.renderWeights.length)
})

test('预取和本地回退交替时，逐步顺序和完整姿势包仍与母模直接求解一致', () => {
  const local = new Rig(K, inverses)
  const expected = new Rig(K, inverses)
  const data = structuredClone(poseInit(local))
  const worker = new Rig(data.K, inverses)
  worker.art.plant.rows = data.rows
  const pipe = new Pipeline(local, false)
  const slot = {
    ready: true,
    count: 0,
    w: {
      postMessage({ index, buffer, p }) {
        slot.count--
        const packet = pack(worker.pose(p), buffer)
        if (index % 2) pipe.pending.get(index).packet = packet
      }
    }
  }
  pipe.jobs.push(slot)
  const lib = gameLibrary()
  const poses = ['站立', '行走', '跳跃', '疾跑', '游泳', '喝水'].map(name =>
    sample(lib[name], lib[name].end * 0.35)
  )
  poses[0]['stride.grip'] = 100
  for (const id of feet) poses[0][id + '.stance'] = 100
  for (let i = 0; i < poses.length + 5; i++) {
    const state = pipe.push({ tick: i, p: poses[i % poses.length] })
    if (i < 5) assert.equal(state, null)
    else {
      assert.equal(state.tick, i - 5)
      equalArray(pack(local), pack(expected.pose(poses[i - 5])), `第 ${i - 5} 个姿势包`)
    }
  }
  assert.deepEqual([pipe.hits, pipe.misses], [3, 3])
  assert.equal(worker.art.plant.surfaces.filter(Boolean).length, 4)
})
