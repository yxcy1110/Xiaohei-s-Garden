import { motionNames, motionFile } from '#tools/lib/motions.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Editor } from '#studio/editor/editor.mjs'
import { makeClip, sample, sampleTrack, keyframes, validate } from '#animation/motion.mjs'
import { validateRun } from '#game/replay/schema.mjs'
import { checkMotion } from '#game/movement/library.mjs'
import { examples } from '#game/replay/examples.mjs'
import { gameLibrary, studioLibrary, studioShelf } from '#tools/build/content.mjs'
import { shots } from '#studio/reference/chapters.mjs'
import { entries, shortcuts } from '#studio/catalog.mjs'
import { asset } from '#tools/lib/paths.mjs'
import fs from 'node:fs'

const game = gameLibrary()
test('下蹲中间帧可改深度、表情和锁爪，保存读回不改首尾', () => {
  const editor = new Editor(makeClip())
  editor.frame = 12
  const before = editor.pose
  const changes = { 'body.depth': 0.192, 'eyes.blink': 55, 'FR.lock': 0 }
  editor.perform(() => editor.write(changes))
  const clip = validate(JSON.parse(JSON.stringify(editor.clip)))
  assert.deepEqual(keyframes(clip), [0, 12, 24])
  assert.deepEqual(sample(clip, 0), sample(makeClip(), 0))
  assert.deepEqual(sample(clip, 24), sample(makeClip(), 24))
  for (const [key, value] of Object.entries(changes)) assert.equal(sample(clip, 12)[key], value)
  assert.equal(sample(clip, 11.999)['FR.lock'], 1)
  assert.equal(sample(clip, 23.9)['FR.lock'], 0)
  assert.equal(editor.undo(), true)
  assert.deepEqual(editor.pose, before)
  assert.equal(editor.undo(true), true)
  assert.deepEqual(editor.pose, sample(clip, 12))
})
test('一次拖动只记一个撤销点，失败的命令完整回滚', () => {
  const editor = new Editor(makeClip())
  editor.frame = 12
  editor.begin()
  for (let v = 10; v < 20; v++) editor.write({ 'body.depth': v / 100 })
  editor.end()
  const saved = editor.snapshot()
  assert.equal(editor.past.length, 1)
  assert.throws(() =>
    editor.perform(() => {
      editor.write({ 'tail2.side': 8 })
      editor.moveFrame(12, 24)
    })
  )
  assert.equal(editor.snapshot(), saved)
  assert.throws(() => editor.write({ 'body.depth': 0.24, 'head.pitch': NaN }))
  assert.equal(editor.snapshot(), saved)
  assert.equal(editor.initial, null)
  editor.undo()
  assert.equal(editor.pose['body.depth'], 0.165)
  editor.perform(() => editor.write({ 'body.depth': 0.14 }))
  assert.equal(editor.undo(true), false)
})
test('头尾跨越 180° 的最短转向与阶梯键边界', () => {
  const k = 'root.yaw',
    turn = [
      [0, 170],
      [10, -170]
    ]
  assert.equal(Math.abs(sampleTrack(turn, 5, k, 'linear')), 180)
  assert.equal(sampleTrack(turn, 7, k, 'linear'), -176)
  const step = [
    [0, 0.1, 'step'],
    [3, 0.16],
    [10, 0.21]
  ]
  assert.equal(sampleTrack(step, 2.999, 'body.depth'), 0.1)
  assert.equal(sampleTrack(step, 3, 'body.depth'), 0.16)
})
test('目录、动作版本和章节与文件一致，游戏动作槽均可重新导入', () => {
  const studio = studioLibrary({ covers: false })
  for (const [app, ids] of Object.entries(motionNames)) {
    const files = fs.readdirSync(asset('motions', app)).sort()
    assert.deepEqual(
      files,
      Object.keys(ids)
        .map(id => motionFile(app, id))
        .sort()
    )
  }
  for (const id of Object.values(shortcuts)) assert.ok(Object.hasOwn(motionNames.studio, id), id)
  assert.deepEqual(Object.keys(motionNames.studio).sort(), entries.map(([id]) => id).sort())
  for (const { id, clip, frame } of studio) {
    assert.ok(clip.end >= frame && frame >= 0, id)
    if (id.endsWith('完整动作')) for (const [t] of shots['参考' + id[0] + '.mp4']) assert.ok(t <= clip.end)
  }
  assert.equal(studio.find(v => v.id === '乙-白底扑跃96帧').clip.end, 95)
  assert.ok(Object.keys(game).length >= 40)
  for (const [id, m] of Object.entries(game)) checkMotion(game, id, structuredClone(m))
})
test('动作室可以直接编辑小院步态，动作源与小院相同，旧链接仍然指向原示例', () => {
  const shelf = studioShelf()
  assert.equal(new Set(shelf.map(row => row.id)).size, shelf.length)
  const links = new Set(Object.keys(shortcuts))
  for (const { id, shortcut, clip, cover } of shelf) {
    if (!shortcut) continue
    assert.ok(!links.has(shortcut), shortcut)
    links.add(shortcut)
    assert.deepEqual(clip, game[id])
    assert.match(cover, /^data:image\/webp;base64,/)
  }
  assert.ok(links.has('garden-walk') && links.has('garden-run'))
})
test('拒绝不同母模、帧率、错误的关键帧顺序和动作槽', () => {
  for (const patch of [
    { fps: 25 },
    { end: 0 },
    { bind: 'other' },
    { curves: { bad: [[0, 1]] } },
    {
      curves: {
        'body.depth': [
          [1, 0.1],
          [1, 0.2]
        ]
      }
    }
  ])
    assert.throws(() => validate({ ...makeClip(), ...patch }))
  assert.throws(() => checkMotion(game, '站立', structuredClone(game.跳跃)))
})
test('六段示范按 120 Hz 保存操作，拒绝越界或乱序的事件', () => {
  assert.equal(examples.length, 6)
  for (const { take, picture } of examples) {
    const copy = JSON.parse(JSON.stringify(take))
    validateRun(copy, game)
    assert.ok(picture < copy.steps)
    assert.throws(() => validateRun({ ...copy, hz: 60 }, game))
    assert.throws(() => validateRun({ ...copy, events: [[copy.steps, 'blink']] }, game))
    assert.throws(() =>
      validateRun(
        {
          ...copy,
          events: [
            [1, 'blink'],
            [0, 'blink']
          ]
        },
        game
      )
    )
  }
})
