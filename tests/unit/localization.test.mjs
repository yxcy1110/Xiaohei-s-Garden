import assert from 'node:assert/strict'
import test from 'node:test'
import { moodKeys } from '#game/character/mood.mjs'
import { Basket } from '#game/controls/basket.mjs'
import { guide } from '#game/controls/guide.mjs'
import { refusals } from '#game/controls/hints.mjs'
import { garden } from '#game/i18n/garden.mjs'
import { menus } from '#game/i18n/menus.mjs'
import { play } from '#game/i18n/play.mjs'
import { english, localize, t, translate } from '#game/i18n/text.mjs'
import { offerKinds, offerNames } from '#game/life/offer-kinds.mjs'
import { places } from '#game/life/places.mjs'
import { sections } from '#game/movement/library.mjs'
import { examples } from '#game/replay/examples.mjs'
import { zones } from '#game/world/terrain/valley.mjs'
import { gameLibrary } from '#tools/build/content.mjs'
import { filmLibrary } from '#tools/build/home.mjs'
import { translate as translateGallery } from '../../apps/home/english.mjs'

const han = /\p{Script=Han}/u
function expectEnglish(source) {
  assert.ok(source?.trim(), '空白文案')
  const result = translate(source)
  assert.ok(result.trim(), source)
  assert.doesNotMatch(result, han, source + ' → ' + result)
  assert.equal(translate(result), result, source)
}

test('作品与工具页的影片标题和播放中切换的所有章节都有英文名', () => {
  for (const { title, parts } of Object.values(filmLibrary())) {
    for (const name of [title, ...parts.map(([, label]) => label)]) {
      const en = translateGallery(name)
      assert.ok(en.trim(), name)
      assert.doesNotMatch(en, han, name)
    }
  }
})

test('没有显式启用英文时保留原文，英文只翻译已知文字', () => {
  assert.equal(english, false)
  assert.equal(t('衔回'), '衔回')
  assert.equal(translate('衔回'), 'Fetch')
  assert.equal(translate('  跳跃 · 晴夏  '), '  Jump · Sunny summer  ')
  for (const source of ['My clip', '自编动作 03', 'A & B <demo>', '', 24, null])
    assert.equal(translate(source), source)
})

test('中英文共用同一套动作标识和文件内容，只有标签与无障碍描述被翻译', async () => {
  // Import a fresh instance so the static default above stays Chinese.
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document')
  let en
  try {
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { documentElement: { lang: 'en' } }
    })
    en = await import(import.meta.resolve('#game/i18n/text.mjs') + '?english-test')
  } finally {
    if (previous) Object.defineProperty(globalThis, 'document', previous)
    else delete globalThis.document
  }
  const attrs = { 'aria-label': '衔回', title: '衔回', 'data-offer': '衔回', value: '衔回' }
  const label = { nodeType: 3, data: '衔回' }
  const json = { nodeType: 3, data: '衔回' }
  const button = {
    matches: () => false,
    childNodes: [
      label,
      { nodeType: 1, matches: selector => selector.includes('script'), childNodes: [json] }
    ],
    getAttribute: k => attrs[k],
    setAttribute: (k, v) => {
      attrs[k] = v
    }
  }
  localize(button)
  assert.equal(label.data, '衔回')
  assert.equal(attrs.title, '衔回')
  assert.equal(en.t('衔回'), 'Fetch')
  en.localize(button)
  assert.equal(label.data, 'Fetch')
  assert.deepEqual(attrs, { 'aria-label': 'Fetch', title: 'Fetch', 'data-offer': '衔回', value: '衔回' })
  assert.equal(json.data, '衔回')

  const stats = [
    '站立   2.5 帧',
    '60.0 fps   物理 120 Hz',
    '支撑  ·  陆地',
    '体积 99.7%   翻转 0',
    '坐标 2.0 / 3.0'
  ].join('\n')
  const draws = []
  const draw = (_, line) => draws.push(line)
  const target = {}
  en.writeText(target, stats, draw)
  en.writeText(target, stats, draw)
  assert.equal(draws.length, 1, '重复帧不重写相同标签')
  assert.doesNotMatch(draws[0], han)
  assert.match(draws[0], /Volume 99\.7%/)
  en.writeText(target, stats.replace('99.7', '99.8'), draw)
  assert.equal(draws.length, 2)
  assert.match(draws[1], /Volume 99\.8%/)
})

test('动态说明保留数字、小数、时间和文件扩展名，嵌套名称也会翻译', () => {
  const stamp = '2026-12-03T05-09-48'
  const file = '小猫活动记录 · ' + stamp + '.json'
  assert.equal(translate('活动场 · 跳跃.json'), 'Garden · Jump.json')
  assert.equal(translate(file), 'Kitten replay · ' + stamp + '.json')
  assert.equal(translate('已保存「' + file + '」'), 'Saved “' + translate(file) + '”')
  assert.equal(translate('34.5 帧，共 87.5 帧'), 'Frame 34.5 of 87.5')
  assert.equal(translate('示范 01:28'), 'Demo 01:28')
  assert.equal(translate('心情 · 开心'), 'Mood · Happy')
})

test('每份词表都能被解析，较短的动态模板不会遮住较长的模板', () => {
  const fill = text => text.replace(/\{(\d)\}/g, (_, n) => 'sample' + n)
  for (const table of [garden, menus, play]) {
    for (const [key, value] of Object.entries(table)) {
      const sample = fill(key)
      expectEnglish(sample)
      assert.equal(translate(sample), fill(value), key)
    }
  }
})

test('临时状态、恢复提示、回放与导入失败都使用当前语言', () => {
  for (const text of [
    '已开启软体物理',
    '这里有些挤，试试旁边的空地',
    '显卡正在恢复…',
    '画面已恢复',
    '画面已恢复，换景时可能稍慢',
    '60.0 fps   骨骼',
    '手持 · 阴影已关 · 自动降到 75% 清晰度',
    '记下了 1.2 秒，在设置里可以保存',
    '200 个物理步 · 7 条操作与状态 · 1 处想法和录制时不同，按记录的目标继续',
    '未知动作 慢走',
    '「第一口」标记重复，请只保留一个',
    '请把「放开」放在上一处互动之后、动作结束之前'
  ])
    expectEnglish(text)
})

test('两种控制模式、提示开关、玩具说明和不能执行时的反馈都有译文', () => {
  for (const line of refusals) expectEnglish(line)
  for (const on of [false, true]) {
    for (const auto of [false, true]) {
      const lines = guide(auto, on)
        .split(/<[^>]+>/u)
        .filter(s => han.test(s))
      assert.ok(lines.length)
      for (const line of lines) expectEnglish(line)
    }
    for (const kind of [...offerKinds, '羽毛']) {
      expectEnglish(kind)
      expectEnglish(Basket.prototype.guide.call({ w: { hints: { on } } }, kind))
    }
  }
  for (const name of Object.values(offerNames)) expectEnglish(name)
})

test('动作库、表情、示范片段、地图和自主散步的地点使用当前数据核验', () => {
  for (const text of [...sections.flat(2), ...moodKeys]) expectEnglish(text)
  for (const { name } of [...Object.values(gameLibrary()), ...examples, ...zones]) expectEnglish(name)
  for (const { id } of places) {
    expectEnglish('去' + id + '走走')
    expectEnglish('逛到了' + id)
  }
})
