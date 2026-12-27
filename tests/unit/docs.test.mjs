import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { marked } from 'marked'
import { files, inside, json, read, relative, resolve, root, shelf } from '#tools/lib/paths.mjs'

test('两种语言的首页先标注参考视频、名称和许可，再介绍运行方式', () => {
  for (const name of ['README.md', 'README.zh-CN.md']) {
    const text = read(name)
    const zh = name === 'README.zh-CN.md'
    assert.equal(text.split(/\r?\n/)[0], zh ? '# 小黑 · 溪畔小院' : "# Xiaohei's Garden")
    assert.equal(text.match(/^## .+$/m)?.[0], zh ? '## 创作参考' : '## Creative references')
    for (const output of [files.game, files.englishGame])
      assert.ok(text.includes(output), name + ' → ' + output)
  }
  assert.equal(json('package.json').license, 'MIT')
  assert.match(read('LICENSE'), /^MIT License/)
  const videos = fs.readdirSync(resolve('references')).sort()
  assert.deepEqual(videos, [
    'reference-a.mp4',
    'reference-b-white-4s.mp4',
    'reference-b.mp4',
    'reference-c.mp4'
  ])
  for (const file of ['README.md', 'README.zh-CN.md']) {
    const text = read(file)
    assert.ok(text.includes('](LICENSE)'))
    const intro = text.split(/^## /m)[1]
    assert.ok(intro.includes('Kling 4.5'))
    for (const name of videos) assert.ok(intro.includes('(references/' + name + ')'))
  }
})

test('项目说明和测试指南不绑定应用版本号', () => {
  const version = json('package.json').version
  for (const file of [
    'README.md',
    'README.zh-CN.md',
    'tools/qa/endurance/README.md',
    'tools/qa/handheld/README.md'
  ]) {
    assert.ok(!read(file).includes(version), file)
  }
})

test('文档里写的命令都指向现有脚本', () => {
  const scripts = json('package.json').scripts,
    docs = ['README.md', 'README.zh-CN.md']
  let found = 0
  for (const name of docs) {
    const text = read(name)
    // Code only. Prose also speaks of pnpm and of scripts by their bare names.
    for (const [, block, inline] of text.matchAll(/```(?:sh|powershell)\n([^]*?)```|`([^`\n]+)`/g))
      for (const line of (block ?? inline).split('\n')) {
        const [tool, ...words] = line.split('#')[0].trim().split(/\s+/)
        if (tool === 'node')
          for (const file of words.filter(w => w.endsWith('.mjs'))) {
            assert.ok(fs.existsSync(resolve(file)), name + ' → ' + line)
            found++
          }
        if (tool !== 'pnpm') continue
        const [script] = words.filter(w => w !== 'run')
        assert.ok(script === 'install' || Object.hasOwn(scripts, script), name + ' → ' + line)
        found++
      }
  }
  assert.ok(found >= 12, '只找到 ' + found + ' 条命令')
})
test('维护中的文档链接可从干净检出解析，只有已知离线页面可以等到构建再生成', () => {
  const generated = new Set([...Object.values(files), shelf].map(n => resolve('dist', n)))
  const docs = ['README.md', 'README.zh-CN.md']
  for (const name of docs) {
    const tokens = marked.lexer(read(name))
    marked.walkTokens(tokens, t => {
      if (!['link', 'image'].includes(t.type) || /^(https?:|#)/.test(t.href)) return
      const file = path.resolve(path.dirname(resolve(name)), decodeURIComponent(t.href.split('#')[0]))
      const hint = name + ' → ' + t.href
      assert.ok(inside(root, file), hint)
      if (generated.has(file)) return
      assert.ok(!/^(dist|artifacts|node_modules|\.scratch)\//u.test(relative(file)), hint)
      assert.ok(fs.existsSync(file), hint)
      assert.ok(fs.readdirSync(path.dirname(file)).includes(path.basename(file)), '大小写不一致 ' + hint)
    })
  }
})
