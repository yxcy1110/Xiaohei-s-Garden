import { temporary } from '#tools/lib/temporary.mjs'
// Simulate a checkout without local footage or any derived caches. Every page
// of the handed-out folder has to find the others inside that folder.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from '#tools/build.mjs'
import { gamePages } from '#tools/build/home.mjs'
import { page, files, fileHash, report, read, root, shelf, writeJson, inside } from '#tools/lib/paths.mjs'

const manuals = ['help/studio.html', 'help/garden.html']
// Where this copy of the project lies must not be written down anywhere.
const home = [root, root.replaceAll('\\', '/'), pathToFileURL(root).href].map(s => s.replace(/[\\/]$/, ''))

await temporary('cold', out => {
  assert.ok(!fs.existsSync(path.join(out, 'media')), '冷构建的测试目录不应包含媒体')
  const make = () => build({ out, manifest: null, cold: true })
  const first = make()
  assert.deepEqual(make(), first, '相同输入的两次构建结果不同')
  assert.equal(first.studio.count, 0)
  assert.equal(files.englishGame, 'garden-en.html')
  assert.deepEqual(first.englishGame.modules, first.game.modules)
  assert.notEqual(first.englishGame.sha256, first.game.sha256)
  const names = Object.keys(files)
  assert.deepEqual(Object.keys(first), names)
  const made = fs
    .readdirSync(out, { recursive: true, withFileTypes: true })
    .filter(f => f.isFile())
    .map(f => path.relative(out, path.join(f.parentPath, f.name)).split(path.sep).join('/'))
  assert.deepEqual(made.sort(), [...Object.values(files), shelf, ...manuals].sort(), '生成了多余或缺少的文件')
  for (const name of made) assert.match(name, /^(?:help\/)?[a-z-]+\.html$/)

  const local = (from, href) => {
    const target = path.resolve(path.dirname(from), decodeURIComponent(href.split('#')[0]))
    assert.ok(inside(out, target) && fs.existsSync(target), path.relative(out, from) + ' → ' + href)
    return path.relative(out, target).split(path.sep).join('/')
  }
  function check(file) {
    const text = read(file),
      name = path.relative(out, file)
    if (name !== files.englishGame) assert.match(text, /<title>小黑 · 溪畔小院(?:｜[^<]+)?<\/title>/, name)
    assert.ok(!/@@[^@\s]{1,24}@@/.test(text), '未替换的模板字段 ' + name)
    assert.ok(
      !/<(?:script|img|video|source|link)\b[^>]+\b(?:src|href)=["'](?:https?:)?\/\//i.test(text),
      '运行时外部资源 ' + name
    )
    for (const place of home) assert.ok(!text.includes(place), name + ' 写进了本机路径')
    return text
  }
  // Links of the plain pages. Downloads carry their own data.
  function links(file) {
    const list = [...check(file).matchAll(/<a\s[^>]*?href="([^"]+)"/g)]
      .map(m => m[1])
      .filter(v => !v.startsWith('#') && !v.startsWith('data:'))
    assert.ok(list.length > 1, path.relative(out, file))
    return new Set(list.map(href => local(file, href)))
  }
  for (const key of names) {
    const f = page(key, out)
    assert.equal(fileHash(f), first[key].sha256)
    if (key === 'home') {
      const text = check(f)
      assert.equal(first[key].bytes, Buffer.byteLength(text))
      // Straight on to the garden. Only the old bookmarks go elsewhere.
      const [, showcase, garden] = text.match(/location\.replace\(.*\? '([^']+)' : '([^']+)'\)/)
      assert.deepEqual([showcase, garden], [shelf, files.game])
      assert.deepEqual([...links(f)].sort(), [files.game, files.studio, files.stand, shelf].sort())
      continue
    }
    const text = check(f)
    assert.equal(first[key].bytes, Buffer.byteLength(text))
    assert.equal((text.match(/id="glb"/g) || []).length, 1)
    assert.match(text, /<script type="importmap"/)
    assert.ok(first[key].modules.includes('packages/character/mesh/load.mjs'))
    if (key !== 'game' && key !== 'englishGame') continue
    const [, listed] = text.match(/<script type="application\/json" id="pages">(.+?)<\/script>/)
    assert.deepEqual(JSON.parse(listed), gamePages)
    assert.ok(text.includes(read('apps/game/i18n/english.css').trim()))
    for (const [, href] of gamePages) local(f, href)
    if (key === 'englishGame') {
      assert.ok(text.includes('<html lang="en">'))
      assert.ok(text.includes("<title>Xiaohei's Garden</title>"))
      assert.ok(text.includes('<span>Waking the kitten…</span>'))
      continue
    }
    assert.ok(text.includes('<html lang="zh-Hans">'))
    assert.ok(text.includes('<title>小黑 · 溪畔小院</title>'))
    assert.ok(text.includes('<span>正在唤醒小猫…</span>'))
  }
  const works = path.join(out, shelf),
    reached = links(works)
  assert.ok(!/data-film=["']/.test(read(works)), '无媒体时应该直接进入实时场景')
  for (const item of [files.studio, files.game, files.stand, ...manuals]) assert.ok(reached.has(item), item)
  for (const name of manuals) {
    const targets = links(path.join(out, name))
    assert.ok(targets.has(shelf) && targets.has(files.home), name)
  }
  for (const key of names) first[key].file = files[key]
  writeJson(report('cold.json'), first)
  console.log('两次无缓存构建逐字节一致，' + made.length + ' 个文件的链接都在离线目录内')
})
