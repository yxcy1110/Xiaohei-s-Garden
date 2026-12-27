import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { root, resolve, write, sha256 } from '#tools/lib/paths.mjs'
import { temporary } from '#tools/lib/temporary.mjs'
import { lifetime, evidenceStore, mediaTypes, mediaFile } from '#tools/qa/evidence.mjs'

test('验收图片和视频只清理有凭据且满 7 天未被改过的本地文件', async () => {
  await temporary('receipt', async base => {
    const { register, prune } = evidenceStore(base)
    const create = (name, data = 'original') => write(path.join(base, name), data)
    const image = create('browser/站立.jpg')
    const film = create('captures/0.5/下雪.webm')
    const fresh = create('render/近景.png')
    const replaced = create('screens/姿势.png')
    const manual = create('screens/手工.jpg')
    const cover = create('screens/scenarios/总览.png')
    const reference = create('references/保留.mp4')
    const published = create('dist/保留.mp4')
    const now = Date.now()
    for (const name of [image, film, replaced, cover]) {
      fs.utimesSync(name, (now - lifetime - 2000) / 1000, (now - lifetime - 2000) / 1000)
      assert.equal(register(name), true)
    }
    assert.equal(register(fresh), true)
    assert.equal(register(reference), false)
    assert.equal(register(published), false)
    const old = fs.statSync(replaced).mtime
    fs.writeFileSync(replaced, 'modified')
    fs.utimesSync(replaced, old, old)
    // Even a receipt for a path outside an evidence bucket must be harmless.
    const bad = 'screens/../references/保留.mp4'
    create(
      '.evidence/' + sha256(bad) + '.json',
      JSON.stringify({ name: bad, time: 0, size: 8, digest: sha256('original') })
    )
    create('.evidence/' + sha256('broken') + '.json', '{')
    const estimate = prune({ now, dryRun: true })
    assert.equal(estimate.expired, 3)
    assert.equal(estimate.bytes, 24)
    assert.ok(fs.existsSync(image) && fs.existsSync(film))
    assert.deepEqual(prune({ now }), estimate)
    assert.equal(prune({ now }).expired, 0)
    for (const file of [image, film, cover]) assert.ok(!fs.existsSync(file))
    for (const file of [fresh, manual, replaced, reference, published]) assert.ok(fs.existsSync(file))
  })
})
test('文件复用硬链接后解除清理权限', async () => {
  await temporary('shared', async base => {
    const e = evidenceStore(base)
    const saved = write(path.join(base, 'screens', 'original.webp'), 'x')
    assert.ok(e.register(saved))
    fs.linkSync(saved, path.join(base, 'keep.webp'))
    assert.equal(e.prune({ now: Date.now() + lifetime + 1000 }).expired, 0)
    assert.ok(fs.existsSync(saved))
  })
})
test(
  'Git 仅跟踪正式界面图片和指定的四段参考视频，忽略验收媒体',
  { skip: !fs.existsSync(resolve('.git')) },
  () => {
    const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0')
    assert.deepEqual(
      tracked.filter(f => /\p{Script=Han}/u.test(f)),
      [],
      '仓库路径使用英文文件名'
    )
    const videos = ['a', 'b', 'b-white-4s', 'c'].map(id => 'references/reference-' + id + '.mp4')
    const leaks = tracked.filter(
      f =>
        !videos.includes(f) &&
        (/^(artifacts|dist|coverage|screenshots|captures|\.scratch|references)\//iu.test(f) ||
          (mediaFile(f) && !/^assets\/ui\/.*\.(?:jpe?g|png|webp|avif)$/iu.test(f)))
    )
    assert.deepEqual(leaks, [])
    const sentinels = [
      'artifacts/screens/场景.png',
      'artifacts/captures/preview.mp4',
      'artifacts/browser/short.webm',
      'dist/片段.mp4',
      '临时测试.png',
      'apps/game/临时测试.mp4',
      'assets/ui/home/临时录屏.MOV',
      ...mediaTypes.flatMap(ext => ['tests/验收.' + ext, '临时.' + ext.toUpperCase()]),
      'tests/render/临时测试.webp',
      'references/reference-d.mp4',
      'references/local/实机预览.png',
      'references/frames/新增参考.jpg',
      'references/video/新增原片.mp4',
      'references/新增参考.json'
    ]
    const ignored = execFileSync('git', ['-c', 'core.ignorecase=false', 'check-ignore', '--stdin', '-z'], {
      cwd: root,
      encoding: 'utf8',
      input: sentinels.join('\0') + '\0'
    })
    assert.deepEqual(ignored.split('\0').filter(Boolean), sentinels)
    const approved = ['assets/ui/home/正式按钮.webp', ...videos]
    const listed = execFileSync('git', ['check-ignore', '--no-index', '--stdin', '-z'], {
      cwd: root,
      encoding: 'utf8',
      input: [sentinels[0], ...approved].join('\0') + '\0'
    })
    assert.deepEqual(listed.split('\0').filter(Boolean), [sentinels[0]])
  }
)
