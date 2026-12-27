import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { targets, template, compilePage } from '#tools/build.mjs'
import { resolve, read } from '#tools/lib/paths.mjs'
import { compiler, resolveImport, importEdges } from '#tools/build/modules.mjs'
import { solverSignature } from '#tools/build/bookmarks.mjs'
import { classicBundle } from '#platform/inline-worker.mjs'
import { literal } from '#tools/build/content.mjs'

test('离线依赖只解析真实语句，忽略注释、字符串和 GLSL', () => {
  const example = [
    "// import { hidden } from 'not-a-package'",
    'const text = "import \'/not-loaded.js\'"',
    "import { feet } from '#animation/motion.mjs'",
    "export { Graph } from './editor/curves.mjs'"
  ].join('\n')
  const name = 'apps/studio/main.mjs'
  assert.deepEqual(
    importEdges(name, example).map(v => v.file),
    ['packages/animation/motion.mjs', 'apps/studio/editor/curves.mjs']
  )
  for (const value of [
    'https://cdn.example/module.mjs',
    '#tests/support/character.mjs',
    '../../tools/build.mjs',
    '../../../outside.js'
  ]) {
    assert.throws(() => resolveImport(name, value))
  }
  assert.throws(() => template('@@missing@@', {}), /缺少/)
  const content = '未知字符 $& </script> @@more@@'
  const cooked = template('@@clip@@', { clip: literal({ content }) })
  assert.ok(!cooked.includes('</script>'))
  assert.deepEqual(JSON.parse(cooked), { content })
})

const compile = compiler()
const pages = Object.fromEntries(Object.keys(targets).map(k => [k, compilePage(k, compile)]))
test('依赖图可达、无循环、三个应用各自独立，公共包不引用界面', () => {
  const used = new Set(['apps/home/client.mjs', 'apps/home/english.mjs', 'apps/home/guides.mjs'])
  for (const [app, { graph }] of Object.entries(pages)) {
    const modules = new Map([...graph.values()].map(v => [v.file, v]))
    const active = new Set(),
      complete = new Set()
    function visit(id) {
      if (complete.has(id)) return
      assert.ok(!active.has(id), '循环导入 ' + [...active, id].join(' → '))
      if (id.startsWith('apps/')) assert.ok(id.startsWith('apps/' + app + '/'), id)
      active.add(id)
      used.add(id)
      const unit = modules.get(id)
      assert.ok(unit, id)
      for (const dep of unit.dependencies) {
        if (!id.startsWith('apps/')) assert.ok(!dep.startsWith('apps/'), id + ' → ' + dep)
        if (id.startsWith('packages/core/')) assert.ok(dep.startsWith('packages/core/'), id + ' → ' + dep)
        if (id.startsWith('packages/animation/'))
          assert.match(dep, /^packages\/(core|animation)\//, id + ' → ' + dep)
        visit(dep)
      }
      active.delete(id)
      complete.add(id)
    }
    for (const id of modules.keys()) visit(id)
    assert.ok(used.has('apps/' + app + '/main.mjs'))
    assert.ok(modules.has('packages/character/mesh/load.mjs'))
    assert.ok(modules.has('packages/character/mesh/binding.mjs'))
  }
  const orphans = []
  for (const root of ['apps', 'packages', 'vendor']) {
    for (const name of fs.readdirSync(resolve(root), { recursive: true }).filter(n => /\.m?js$/.test(n))) {
      const file = path.join(root, name).split(path.sep).join('/')
      if (!used.has(file)) orphans.push(file)
    }
  }
  assert.deepEqual(orphans, [])
  assert.ok(read('apps/home/index.html').includes('@@client@@'))
})
test('嵌入的工作线程在不支持 importmap 的独立脚本中可解析和启动', () => {
  let workers = 0
  for (const [app, { plans, imports }] of Object.entries(pages)) {
    assert.equal(Object.keys(plans).length, targets[app].length)
    for (const [name, plan] of Object.entries(plans)) {
      const source = classicBundle(imports, plan)
      const self = {}
      new vm.Script(source, { filename: name }).runInNewContext(
        { self, AbortController, TextDecoder, TextEncoder, URL, Blob, performance },
        { timeout: 5000 }
      )
      assert.equal(typeof self.onmessage, 'function', name)
      assert.throws(() => classicBundle({}, plan), /缺少离线模块/)
      ++workers
    }
  }
  assert.ok(workers >= 3)
})
test('定位缓存随求解器失效，不受视图步骤或界面文案影响', () => {
  const graph = pages.studio.graph
  const key = solverSignature(graph)
  function changed(name) {
    const tmp = new Map(graph),
      old = graph.get('kitten/' + name)
    assert.ok(old)
    tmp.set(old.name, { ...old, source: old.source + '\n// change' })
    return solverSignature(tmp)
  }
  assert.notEqual(changed('character/physics/world-cat.mjs'), key)
  assert.notEqual(changed('core/time.mjs'), key)
  assert.equal(changed('studio/main.mjs'), key)
})
