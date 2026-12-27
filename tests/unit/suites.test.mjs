import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { command, schedule } from '#tools/qa/suites.mjs'
import { batchesByCost } from '#tools/qa/run.mjs'
import { artifacts, inside, read, resolve } from '#tools/lib/paths.mjs'

test('完整复测包含每个独立入口，路线去重，先构建再串行使用 GPU', () => {
  const stages = schedule('all')
  const labels = stages.flatMap(s => s.checks.map(t => t.label))
  assert.equal(labels.length, new Set(labels).size)
  for (const name of [
    'fast',
    'integration',
    'physics',
    'routes',
    'clips',
    'unit',
    'render',
    'browser',
    'performance'
  ]) {
    for (const { checks } of schedule(name))
      for (const check of checks) {
        assert.ok(labels.includes(check.label), check.label)
        const args = command(check.id, check.args)
        for (const file of args.filter(a => a.endsWith('.mjs'))) assert.ok(fs.existsSync(resolve(file)), file)
      }
  }
  for (const stage of stages) {
    if (['browser', 'render', 'performance'].includes(stage.group)) {
      assert.ok(stages.indexOf(stage) > stages.findIndex(s => s.group === 'build'))
      assert.equal(stage.limit, 1)
    }
  }
  const all = new Set(stages.flatMap(s => s.checks.map(c => c.id)))
  for (const folder of ['browser', 'render', 'integration', 'physics']) {
    for (const f of fs.readdirSync(resolve('tests', folder)).filter(f => f.endsWith('.mjs'))) {
      const name = f.slice(0, -4)
      if (name === 'routes') assert.ok(all.has('routes'))
      else assert.ok(all.has(folder + '/' + name), '未进入完整回归 ' + folder + '/' + name)
    }
  }
  assert.throws(() => schedule('unknown'), /未知测试组/)
})

test('报告路径各写各的，按名字挑用例的脚本不会收到路径而空跑', () => {
  const outputs = new Map(),
    checks = schedule('all').flatMap(s => s.checks)
  for (const { id, args, label } of checks) {
    if (['unit', 'build', 'routes'].includes(id)) continue
    const source = read('tests/' + id + '.mjs')
    if (!/process\.argv|parseArgs\(/.test(source)) assert.deepEqual(args, [], label + ' 不读取参数')
    // Every word given to these is the name of a case.
    if (/(?:names|wanted) = process\.argv\.slice\(2\)/.test(source))
      assert.deepEqual(args, [], label + ' 会把参数当成用例名')
    if (id === 'render/water') assert.deepEqual(args, ['--measure'], label + ' 只测动态和开销')
    if (id === 'render/recovery') assert.deepEqual(args, [resolve(artifacts, 'render', 'recovery.json')])
    // The same with flags in between.
    if (/ = args\.filter\((\w+) => !\1\.startsWith\('--'\)\)/.test(source))
      assert.ok(
        args.every(a => a.startsWith('--')),
        label + ' 会把路径当成用例名'
      )
    for (const arg of args) {
      if (/^(--[a-z]+|\d+)$/.test(arg)) continue
      assert.ok(arg.endsWith('.json') && inside(artifacts, arg), label + ' 参数 ' + arg)
      assert.ok(!outputs.has(arg), label + ' 与 ' + outputs.get(arg) + ' 写同一个文件')
      outputs.set(arg, label)
    }
  }
  assert.ok(outputs.size > 30)
  const named = checks.filter(
    c => c.id.startsWith('integration/replay-') || c.id === 'render/resource-cycles'
  )
  assert.ok(named.length >= 9 && named.every(c => !c.args.length))
})

test('按时长分组不漏项、不重复，权重无效时停止', () => {
  const tasks = [
    ['甲', 99],
    ['乙', 40],
    ['丙', 60],
    ['丁', 1]
  ]
  assert.deepEqual(batchesByCost(tasks, 2), [
    ['甲', '丁'],
    ['丙', '乙']
  ])
  assert.equal(batchesByCost(tasks, 8).length, 4)
  assert.deepEqual(batchesByCost([], 3), [])
  assert.throws(() => batchesByCost(tasks, 0))
  assert.throws(() => batchesByCost([['x', NaN]], 2))
})
