import assert from 'node:assert/strict'
import test from 'node:test'
import { fields, groups } from '#animation/motion.mjs'
import { translateStudio } from '#studio/english.mjs'
import { referenceFile, referenceId } from '#studio/reference/files.mjs'
import { shots } from '#studio/reference/chapters.mjs'
import { gameLibrary, studioLibrary } from '#tools/build/content.mjs'
import { translateStand } from '../../apps/stand/english.mjs'

const expectLabel = text => {
  const translated = translateStudio(text)
  assert.ok(translated.trim(), text)
  assert.doesNotMatch(translated, /\p{Script=Han}/u, text)
  assert.equal(translateStudio(translated), translated)
}

test('动作室的控制器、内置动作和时间标记均有英文显示名', () => {
  for (const { label, keys } of Object.values(groups)) {
    expectLabel(label)
    for (const key of keys) expectLabel(label + ' · ' + fields[key].title)
  }
  for (const { clip, category } of studioLibrary({ covers: false })) {
    expectLabel(category)
    expectLabel(clip.name)
    expectLabel('动作室 · ' + clip.name)
    for (const [frame, title] of clip.markers || []) expectLabel(frame + ' · ' + title)
  }
  for (const chapters of Object.values(shots))
    for (const [frame, title] of chapters) expectLabel(frame + '　' + title)
  assert.equal(translateStudio('我的自编片段'), '我的自编片段')
  assert.equal(translateStand('右耳   ·   体积 99.31%'), 'Right ear · Volume 99.31%')
})

test('从小院导入动作室时，名称、通知和时间标记均显示英文', () => {
  for (const clip of Object.values(gameLibrary())) {
    expectLabel(clip.name)
    expectLabel('已载入 ' + clip.name)
    expectLabel('动作室 · ' + clip.name)
    for (const [frame, title] of clip.markers || []) {
      expectLabel(title)
      expectLabel(frame + ' · ' + title)
    }
  }
})

test('对照页的英文视频名与原始动作 JSON 使用同一份参考', () => {
  for (const [id, name] of [
    ['参考甲.mp4', 'reference-a.mp4'],
    ['参考乙.mp4', 'reference-b.mp4'],
    ['参考丙.mp4', 'reference-c.mp4'],
    ['参考乙 · 可灵第一版白底 4 秒.mp4', 'reference-b-white-4s.mp4'],
    ['自编动作.mp4', '自编动作.mp4']
  ]) {
    assert.equal(referenceFile(id), name)
    assert.equal(referenceFile(name), name)
    assert.equal(referenceId(name), id)
    assert.equal(referenceId(id), id)
  }
})
