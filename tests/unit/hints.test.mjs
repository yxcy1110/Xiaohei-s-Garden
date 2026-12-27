// The switch, what it remembers, and which lines stay when it is off.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { Hints, advice, refusal, refusals, poseAfterReply } from '#game/controls/hints.mjs'
import { HZ } from '#core/time.mjs'
import { guide } from '#game/controls/guide.mjs'
import { bareBowl } from '#game/life/bowl.mjs'
import { replySeconds } from '#game/life/life.mjs'
import { games } from '#game/life/needs.mjs'
import { resolve } from '#tools/lib/paths.mjs'

function storage(value, run) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, ...value })
  try {
    return run()
  } finally {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else delete globalThis.localStorage
  }
}
const box = new Map()
const shelf = { getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)) }

test('首次打开是关的，只有改动才写入，重新打开仍记得', () => {
  box.clear()
  storage({ value: shelf }, () => {
    const hints = new Hints(true),
      seen = []
    hints.watch(on => seen.push(on))
    assert.equal(hints.on, false)
    assert.equal(hints.set(false), false)
    assert.equal(box.size, 0, '没有改动就不该写入')
    assert.equal(hints.set(true), true)
    assert.equal(hints.set(true), false)
    assert.deepEqual(seen, [true])
    assert.equal(new Hints(true).on, true)
    hints.set(false)
    assert.equal(new Hints(true).on, false)
    assert.ok(hints.stored)
  })
})
test('读到不认识的内容时按关处理，检查页不读也不写', () => {
  storage({ value: shelf }, () => {
    for (const value of ['', '1', 'TRUE', '{"on":true}', 'null']) {
      box.clear()
      box.set('kitten.hints.06', value)
      assert.equal(new Hints(true).on, false, value)
    }
    box.set('kitten.hints.06', 'true')
    const hints = new Hints(false)
    assert.equal(hints.on, false)
    hints.set(true)
    hints.set(false)
    assert.equal(box.get('kitten.hints.06'), 'true')
  })
})
test('不能存储时当次照样能开关，并说明没有保存', () => {
  const refuse = () => {
    throw new DOMException('denied', 'SecurityError')
  }
  for (const value of [
    { get: refuse },
    { value: { getItem: refuse, setItem: refuse } },
    { value: { getItem: () => null, setItem: refuse } },
    { value: null }
  ])
    storage(value, () => {
      const hints = new Hints(true)
      assert.deepEqual([hints.on, hints.stored], [false, true])
      assert.ok(hints.set(true) && hints.on && !hints.stored)
      assert.ok(hints.set(false) && !hints.on)
    })
})

const q = more => ({ auto: false, task: null, mode: '', message: '', seconds: 10, until: 0, ...more })
test('关闭时只留玩法和没做成的原因', () => {
  for (const message of refusals) {
    assert.equal(advice(q({ message, until: 12 })), message)
    assert.equal(advice(q({ message, until: 9 })), '', '过时的原因还在')
    assert.equal(advice(q({ message, until: 12, auto: true })), '', '小猫自己的事说了出来')
  }
  for (const message of ['喝足了水', '逛到了柳岸', '看了看就走开了', '等一会儿，小猫会自己挑想做的事'])
    assert.equal(advice(q({ message, until: 12 })), '', message)
})
test('手动进食会说明空碗和没够着，吃到几口和自主进食都不提示', () => {
  for (const message of [bareBowl, '没够着小碗']) {
    const meal = q({ message, until: 12 })
    assert.equal(advice(meal), message)
    assert.equal(advice({ ...meal, task: { id: '进食' } }), '')
    assert.equal(advice({ ...meal, auto: true }), '')
    assert.equal(advice({ ...meal, seconds: 12 }), '')
  }
  for (const message of ['吃了几口，剩下的留着', '舔干净了小碗'])
    assert.equal(advice(q({ message, until: 12 })), '', message)
})
test('回放只看答复之后的动作，暂停、倒退和同一步又被拒绝都按当时顺序', () => {
  // The clock in a take need not have started at zero. An answer from the
  // step itself follows the request by one tick. An empty bowl answers at once.
  const run = {
    events: [
      [0, 'act', '踩奶'],
      [10, 'act', '探爪'],
      [10, 'life', '进食'],
      [11, 'act', '探爪']
    ]
  }
  const changed = (t, cursor, start) =>
    poseAfterReply({ seconds: 7 + t / HZ, until: 7 + start / HZ + replySeconds }, { t, cursor, run })
  assert.equal(changed(10, 1, 1), false)
  assert.equal(changed(11, 3, 10), false, '同一步最后才点的进食，不能吞掉空碗答复')
  assert.equal(changed(12, 4, 10), true)
  assert.equal(changed(12, 4, 10), true)
  assert.equal(changed(11, 3, 10), false)
  assert.equal(changed(12, 4, 10), true)
  assert.equal(changed(12, 4, 12), false, '新一次没够到，不能沿用先前的隐藏状态')
})
test('一局玩耍里提示不随小猫的每一步变化', () => {
  for (const mode of games) {
    const lines = new Set()
    for (const stage of ['准备', '盯住', '靠近', '对准', '逗引', '动作', '滚回'])
      lines.add(advice(q({ mode, task: { id: mode, stage, note: '吓了一跳' }, lead: { held: true } })))
    lines.add(advice(q({ mode, message: '球传回来啦', until: 12 })))
    assert.equal(lines.size, 1, mode + ' ' + [...lines])
    assert.ok([...lines][0].includes('空地'))
  }
  const message = '换一块平坦的空地吧'
  assert.equal(refusal(q({ auto: true, mode: '逗猫', message, until: 12 })), message)
  assert.equal(refusal(q({ task: { id: '逗猫' }, message, until: 12 })), '')
})
// Life returns a string when something can't be done. If one is reworded or
// added there, it has to be listed as well, or the player is left without it.
test('放行的原因与生活逻辑里的原句一致', () => {
  const folder = resolve('apps/game/life'),
    read = name => fs.readFileSync(resolve(folder, name + '.mjs'), 'utf8')
  const source = fs
    .readdirSync(folder)
    .filter(name => name.endsWith('.mjs'))
    .map(name => read(name.slice(0, -4)))
    .join('\n')
  for (const line of refusals) assert.ok(source.includes(`'${line}'`), '生活逻辑里已没有：' + line)
  // Only the returned word, including either arm of a conditional. A guard
  // or a helper call on the same line may mention other actions or places.
  const word = /(?:^|[?:])\s*'([^']*[\u4e00-\u9fff]{4,}[^']*)'(?=\s*(?::|$))/g
  const said = ['activities', 'tease', 'asked'].flatMap(name =>
    read(name)
      .split('\n')
      .map(line => line.match(/\breturn\s+(.+)/)?.[1] ?? '')
      .flatMap(expr => [...expr.matchAll(word)].map(m => m[1]))
  )
  assert.ok(said.length > 12)
  assert.deepEqual(
    said.filter(line => !refusals.has(line)),
    [],
    '这些原因在关闭提示时不会显示'
  )
})
test('玩法说明在两种状态下都写明怎样找到开关', () => {
  assert.match(guide(true, false), /行为提示/)
  assert.doesNotMatch(guide(true, false), /左上角|心情和饥渴/)
  assert.match(guide(true, true), /左上角写着它正在做什么/)
  assert.equal(guide(false, false), guide(false, true))
})
