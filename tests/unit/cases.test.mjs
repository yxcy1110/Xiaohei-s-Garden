import test from 'node:test'
import assert from 'node:assert/strict'
import { caseNames, runCases } from '#tests/support/cases.mjs'

test('回放无参跑全部，点名时按原顺序各跑一次', async t => {
  t.mock.method(console, 'log', () => {})
  const seen = []
  const cases = {
    async 开始() {
      await Promise.resolve()
      seen.push('开始')
    },
    跳转: () => seen.push('跳转'),
    接管: () => seen.push('接管')
  }
  await runCases(cases, [])
  assert.deepEqual(seen, ['开始', '跳转', '接管'])
  seen.length = 0
  await runCases(cases, ['接管', '开始', '接管'])
  assert.deepEqual(seen, ['开始', '接管'])
})

test('错名、报告参数和路径在执行首个回放用例前一起报出', async () => {
  let runs = 0
  const cases = { 开始: () => runs++ }
  await assert.rejects(runCases(cases, ['错名']), /未知用例名或参数.*错名.*可选用例.*开始/)
  await assert.rejects(runCases(cases, ['开始', '错名', '--json', 'out.json']), /错名.*--json.*out\.json/)
  assert.equal(runs, 0)
})

test('机位保留点名顺序，不接受继承属性、空串或未知选项', () => {
  const views = { plan: {}, near: {} }
  assert.deepEqual(caseNames(views, []), ['plan', 'near'])
  assert.deepEqual(caseNames(views, ['near', 'plan']), ['near', 'plan'])
  for (const arg of ['constructor', '__proto__', '', '--measur', 'out.json']) {
    assert.throws(() => caseNames(views, ['plan', arg]), /未知用例名或参数.*plan、near/)
  }
  assert.throws(() => caseNames({}, []), /没有可运行的用例/)
})
