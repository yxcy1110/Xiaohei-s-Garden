import { temporary } from '#tools/lib/temporary.mjs'
// Offline release rehearsal from a single Git tree. This command runs on the
// host, not inside test:all. A source archive has neither Git nor a pnpm store.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import {
  root,
  files,
  shelf,
  defaultArtifacts,
  relative,
  inside,
  report,
  json,
  writeJson,
  write
} from '#tools/lib/paths.mjs'

const args = process.argv.slice(2)
assert.ok(
  args.every(a => a === '--quick'),
  '用法 pnpm run test:checkout [--quick]'
)
const quick = args.includes('--quick')
const pm = process.env.npm_execpath
assert.ok(pm && /^pnpm(\.(mjs|cjs|js|exe))?$/i.test(path.basename(pm)), '请通过 pnpm run test:checkout 运行')
const env = { ...process.env }
for (const id of ['KITTEN_ARTIFACTS', 'KITTEN_REFERENCES', 'KITTEN_DIST', 'NODE_PATH', 'INIT_CWD'])
  delete env[id]
const command = (cwd, file, params) => {
  const result = spawnSync(file, params, {
    cwd,
    env,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024
  })
  if (result.error) throw result.error
  const output = result.stdout + '\n' + result.stderr
  if (result.status !== 0) throw Error(params.join(' ') + ' 失败\n' + output.slice(-2700))
  return output.trim()
}
const git = (...params) => command(root, 'git', params)
assert.equal(fs.realpathSync.native(git('rev-parse', '--show-toplevel')), fs.realpathSync.native(root))
const revision = git('rev-parse', '--verify', 'HEAD')
assert.match(revision, /^[0-9a-f]{40,64}$/)
const info = { revision, quick, ok: false, steps: [] }
const output = report('checks', quick ? 'checkout-quick.json' : 'checkout.json')
const log = report('logs', 'checkout-' + revision.slice(0, 7) + (quick ? '-quick' : '') + '.log')
const start = performance.now()
write(log, revision + '\n')
await temporary('checkout', folder => {
  const checkout = path.join(folder, '小猫 纯净检出')
  const file = (...parts) => path.join(checkout, ...parts)
  const resultFile = (...parts) => file(relative(defaultArtifacts), ...parts)
  assert.ok(inside(folder, resultFile()) && !inside(checkout, resultFile()))
  const persist = () =>
    writeJson(output, { ...info, seconds: +((performance.now() - start) / 1000).toFixed(2) })
  function step(...argv) {
    const task = argv.join(' ')
    console.log('检出复测', task)
    const t = performance.now()
    const out = /\.[cm]?js$/i.test(pm)
      ? command(checkout, process.execPath, [pm, ...argv])
      : command(checkout, pm, argv)
    const seconds = +((performance.now() - t) / 1000).toFixed(2)
    fs.appendFileSync(log, task + '\n' + out + '\n')
    info.steps.push({ task, seconds })
    persist()
  }
  try {
    persist()
    console.log('复测已提交版本', revision)
    // bsdtar on a Windows desktop can discard non-ASCII file names from a
    // plain tar header. ZIP carries the UTF-8 flag for these names.
    const format = process.platform === 'win32' ? 'zip' : 'tar'
    const archive = path.join(folder, 'tree.' + format)
    git('archive', '--format=' + format, '--output=' + archive, revision)
    fs.mkdirSync(checkout)
    command(folder, 'tar', ['-xf', archive, '-C', checkout])
    for (const item of ['dist', 'artifacts', 'node_modules', 'docs', '.scratch', '.git']) {
      assert.ok(!fs.existsSync(file(item)), item + ' 不应出现在检出内容中')
    }
    const videos = fs.readdirSync(file('references')).sort()
    assert.deepEqual(videos, [
      'reference-a.mp4',
      'reference-b-white-4s.mp4',
      'reference-b.mp4',
      'reference-c.mp4'
    ])
    step('install', '--offline', '--frozen-lockfile', '--ignore-scripts')
    const local = createRequire(file('package.json'))
    for (const dep of Object.keys(local('./package.json').devDependencies)) {
      const entry = fs.realpathSync.native(local.resolve(dep))
      assert.ok(inside(file('node_modules'), entry), '依赖需要由本次检出独立解析 ' + dep)
    }
    step('run', 'lint')
    step('run', 'format:check')
    step('test')
    step('run', 'build')
    const result = json(resultFile('build.json'))
    info.bookmarks = result.studio.count
    assert.equal(info.bookmarks, 0)
    assert.ok(!fs.existsSync(file('dist/media')))
    // Both launchers and everything they or the settings can lead to.
    const built = [...Object.values(files), shelf, 'help/garden.html', 'help/studio.html']
    for (const name of [files.home, ...built.map(name => 'dist/' + name)])
      assert.ok(fs.existsSync(file(name)), '缺少 ' + name)
    if (!quick) {
      // A preview only. The icons in assets/ stay as they were committed.
      step('exec', 'node', 'tools/media/portraits.mjs')
      info.portraits = fs.readdirSync(resultFile('screens/portraits')).length
      assert.ok(info.portraits > 0)
      step('run', 'test:browser')
      const checks = json(resultFile('checks/browser.json'))
      const home = json(resultFile('browser/入口检查.json'))
      assert.ok(checks.ok && checks.stage === 'complete' && checks.checks.length === checks.total)
      assert.equal(home.videos.length, 0)
      assert.ok(home.launcher)
      Object.assign(info, {
        browser: home.browser,
        launcher: home.launcher,
        bookmarks: 0,
        videos: 0,
        checked: home.checked,
        cases: checks.total
      })
    }
    assert.deepEqual(fs.readdirSync(file('references')).sort(), videos)
    for (const item of ['artifacts', 'docs']) assert.ok(!fs.existsSync(file(item)), '不应生成 ' + item)
    info.ok = true
    console.log('通过', output)
  } catch (error) {
    info.error = error.message
    throw error
  } finally {
    persist()
  }
})
