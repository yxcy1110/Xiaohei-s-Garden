import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { build } from '#tools/build.mjs'
import { temporary } from '#tools/lib/temporary.mjs'
import { files, resolve, shelf } from '#tools/lib/paths.mjs'

// Written by every build up to 0.5. Kept here in full on purpose.
const earlier =
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>打开小猫</title><meta http-equiv="refresh" content="0;url=dist/00 打开小猫.html"><a href="dist/00 打开小猫.html">打开小猫首页</a></html>'
const strangers = {
  自己写的跳转页:
    '<!doctype html><title>打开小猫</title><meta http-equiv="refresh" content="0;url=别处.html">',
  改过的旧入口: earlier.replace('打开小猫首页', '我的小猫'),
  普通网页: '<!doctype html><title>笔记</title><p>小猫</p>',
  空文件: ''
}
const make = door => build({ only: ['home'], out: path.join(door, 'dist'), door, manifest: null })

test('根目录入口直达小院，旧入口会更新，别人的同名文件不动', async () => {
  await temporary('launcher', door => {
    const file = path.join(door, files.home),
      read = () => fs.readFileSync(file, 'utf8')
    make(door)
    const fresh = read()
    assert.ok(fresh.includes('dist/' + files.game))
    assert.ok(Buffer.byteLength(fresh) < 8192, '入口只做跳转，不能带一份游戏')
    // Both launchers differ in nothing but the way to the pages.
    const inner = fs.readFileSync(path.join(door, 'dist', files.home), 'utf8')
    assert.equal(fresh.replaceAll('dist/', ''), inner)
    assert.ok(fresh.includes('<title>小黑 · 溪畔小院</title>'))
    const previous = fresh.replaceAll('小黑 · 溪畔小院', '小猫 · 溪畔小院')
    for (const text of [earlier, previous, fresh.replace('进小院找小黑', '上一版的字')]) {
      fs.writeFileSync(file, text)
      make(door)
      assert.equal(read(), fresh)
    }
    for (const [name, text] of Object.entries(strangers)) {
      fs.writeFileSync(file, text)
      make(door)
      assert.equal(read(), text, name)
    }
  })
})
test('构建到别的目录时不碰仓库根目录，原展示页随入口一起生成', async () => {
  const root = resolve(files.home),
    state = () => (fs.existsSync(root) ? fs.statSync(root).mtimeMs : null)
  const before = state()
  await temporary('elsewhere', out => {
    build({ only: ['home'], out, manifest: null })
    assert.ok(fs.readFileSync(path.join(out, shelf), 'utf8').includes('class="hero"'))
    assert.ok(fs.existsSync(path.join(out, 'help', 'garden.html')))
  })
  assert.equal(state(), before)
})
