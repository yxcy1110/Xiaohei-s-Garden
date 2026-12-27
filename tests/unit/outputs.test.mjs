import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { artifacts, resolve } from '#tools/lib/paths.mjs'
import { temporary } from '#tools/lib/temporary.mjs'
import { capture } from '#tools/qa/browser.mjs'

test('素材和验收输出默认在仓库外，自定义相对路径以仓库为准', async () => {
  await temporary('paths', cwd => {
    const module = pathToFileURL(resolve('tools/lib/paths.mjs')).href
    const script = `import {report,reference} from ${JSON.stringify(module)};
      console.log(JSON.stringify([report('build.json'),reference('frames')]))`
    const run = (KITTEN_ARTIFACTS, KITTEN_REFERENCES) =>
      JSON.parse(
        execFileSync(process.execPath, ['--input-type=module', '-e', script], {
          cwd,
          env: { ...process.env, KITTEN_ARTIFACTS, KITTEN_REFERENCES },
          windowsHide: true
        })
      )
    assert.deepEqual(run('', ''), [
      resolve('../kitten-local/artifacts/build.json'),
      resolve('../kitten-local/references/frames')
    ])
    assert.deepEqual(run('../custom-output', cwd), [
      resolve('../custom-output/build.json'),
      path.join(cwd, 'frames')
    ])
    assert.deepEqual(fs.readdirSync(cwd), [])
  })
})

test('每次构建独享目录，异常退出只清理当次临时数据', async () => {
  const dir = await temporary('outer', async outer => {
    assert.equal(path.dirname(outer), artifacts)
    const keep = path.join(outer, '留存.txt')
    fs.writeFileSync(keep, 'outer')
    let other
    await assert.rejects(
      temporary('inner', folder => {
        other = folder
        assert.notEqual(other, outer)
        fs.writeFileSync(path.join(other, '临时页面.html'), 'temporary')
        throw Error('模拟构建失败')
      }),
      /模拟构建失败/
    )
    assert.ok(!fs.existsSync(other))
    assert.equal(fs.readFileSync(keep, 'utf8'), 'outer')
    return outer
  })
  assert.ok(!fs.existsSync(dir))
  await assert.rejects(temporary('../invalid', () => assert.fail()))
})
test('精简模式保留关键验收图与异常现场，完整模式可用于调光', () => {
  for (const name of ['入口 · 1440', '三视图施力.jpg', '秋 · 夕照.jpg', '调整下蹲三视图', 'studio-failure'])
    assert.ok(capture(name, 'minimal'))
  for (const name of ['入口 · 390', '草甸 · 跑过', '动作互通 · 原版']) {
    assert.ok(!capture(name, 'minimal'))
    assert.ok(capture(name, 'all'))
  }
})
