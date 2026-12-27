import { artFile } from '#tools/lib/artwork.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import { zstdDecompressSync } from 'node:zlib'
import { asset, reference, json, fileHash, resolve, relative } from '#tools/lib/paths.mjs'
import { sections } from '#game/movement/library.mjs'
import { moodKeys } from '#game/character/mood.mjs'
import { picks } from '#studio/reference/picks.mjs'
import { examples } from '#game/replay/examples.mjs'
import { comparisonPhotos } from '#tools/build/content.mjs'

const listFiles = folder =>
  fs
    .readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter(v => v.isFile())
    .map(v => path.join(v.parentPath, v.name))

function verify(files, locate) {
  for (const [name, { bytes, sha256 }] of Object.entries(files)) {
    const source = locate(name)
    assert.equal(fs.statSync(source).size, bytes, name)
    assert.equal(fileHash(source), sha256, name)
  }
}

test('逐项核验母模、遮蔽属性与 Three.js 原件的 SHA-256', () => {
  const { files } = json(asset('provenance.json'))
  assert.ok(Object.keys(files).length >= 8)
  verify(files, resolve)
  for (const root of ['assets/kitten', 'vendor/three']) {
    for (const file of listFiles(resolve(root)))
      assert.ok(Object.hasOwn(files, relative(file)), relative(file))
  }
})

test('压缩母模中不保留本机用户目录，包括字符串末尾的残留字节', () => {
  const file = zstdDecompressSync(fs.readFileSync(asset('kitten', 'kitten-neutral.blend')))
  assert.equal(file.subarray(0, 7).toString(), 'BLENDER')
  const localPath = /(?:[a-z]:[\\/]Users[\\/]|\/(?:Users|home)\/)/i
  assert.ok(!localPath.test(file.toString('latin1')), '请先清除母模中的本机用户目录')
})

test('动作预览始终含 96 个定位点，只有明确指定外部素材时才内嵌参考图', () => {
  const photos = comparisonPhotos()
  const paths = []
  for (const [key, { frames, first }] of Object.entries(picks)) {
    assert.ok(frames.includes(first))
    assert.deepEqual(
      frames,
      [...new Set(frames)].sort((a, b) => a - b)
    )
    for (const n of frames) paths.push(key + '-' + n + '.jpg')
  }
  assert.equal(paths.length, 96)
  if (!process.env.KITTEN_REFERENCES) return assert.deepEqual(photos, {})
  const index = json(reference('frames', '索引.json'))
  for (const [key, { frames }] of Object.entries(picks)) {
    assert.deepEqual(index[key].frames, frames)
    assert.deepEqual(Object.keys(photos[key]).map(Number), frames)
    for (const n of frames)
      assert.equal(photos[key][n], fs.readFileSync(reference('frames', key + '-' + n + '.jpg'), 'base64'))
  }
  assert.deepEqual(
    paths.sort(),
    fs
      .readdirSync(reference('frames'))
      .filter(p => p.endsWith('.jpg'))
      .sort()
  )
})
test('每个动作和表情均有对应的界面图标，不残留废弃条目', () => {
  const files = fs.readdirSync(asset('ui', 'game', 'portraits')).sort()
  const ids = [...sections.flatMap(([, slots]) => slots), ...moodKeys, '名片']
  assert.deepEqual(files, ids.map(id => artFile('portraits', id)).sort())
})
test('示范封面按名字关联，资源目录没有重复的二进制副本', () => {
  const names = fs.readdirSync(asset('ui', 'game', 'replays'))
  assert.deepEqual(names.sort(), examples.map(e => artFile('replays', e.name)).sort())
  const seen = new Map()
  for (const file of listFiles(asset()).filter(p => !p.endsWith('.json'))) {
    const id = fileHash(file)
    assert.ok(!seen.has(id), '重复资源 ' + relative(file) + ' ' + seen.get(id))
    seen.set(id, relative(file))
  }
})

test('可选外部原片、参考帧与研究图逐项核验 SHA-256', { skip: !process.env.KITTEN_REFERENCES }, () => {
  const { files, local } = json(reference('provenance.json'))
  const refs = Object.keys(files)
  assert.equal(refs.length, 146)
  assert.equal(refs.filter(f => f.endsWith('.mp4')).length, 4)
  verify(files, reference)
  for (const group of ['video', 'turnarounds', 'stills', 'concepts', 'details', 'frames']) {
    for (const file of listFiles(reference(group))) {
      const key = path.relative(reference(), file).split(path.sep).join('/')
      assert.ok(Object.hasOwn(files, key), key)
    }
  }
  assert.equal(Object.keys(local).length, 49)
  if (!fs.existsSync(reference('local', 'study'))) return
  for (const name of Object.keys(local)) assert.ok(name.startsWith('local/study/'))
  verify(local, reference)
})
