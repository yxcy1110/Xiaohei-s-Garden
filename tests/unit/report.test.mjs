import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkName, renderResults } from '#tools/qa/report.mjs'
import { schedule } from '#tools/qa/suites.mjs'

const sample = {
  started: '2026-01-01T00:00:00Z',
  node: process.version,
  stage: 'complete',
  total: 1,
  seconds: 75,
  ok: true,
  checks: [{ label: 'unit', ok: true, seconds: 1, log: 'logs/unit.log' }]
}
test('只有完整、全部通过的检查才显示通过，缺项和中断可见', () => {
  const complete = renderResults(sample, { exists: () => true })
  assert.match(complete, /全部通过/)
  assert.match(complete, /href="logs\/unit.log"/)
  assert.doesNotMatch(complete, /undefined|NaN|<script|<img /)
  assert.doesNotMatch(renderResults({ ...sample, stage: 'physics' }), /全部通过/)
  assert.match(renderResults({ ...sample, total: 2 }), /尚有 1 项无结果/)
})
test('失败输出仅作文本显示，拒绝越出验证目录的日志链接', () => {
  const failed = renderResults(
    {
      ...sample,
      ok: false,
      checks: [
        { label: '<script>', ok: false, log: 'logs/../private.log', error: '<img src=x onerror="alert()">' }
      ]
    },
    { exists: () => true }
  )
  assert.match(failed, /未通过/)
  assert.match(failed, /&lt;img/)
  assert.doesNotMatch(failed, /private.log|<script|<img /)
})

// Tiny made-up tables. Values differ on purpose so a card that reads the
// wrong column, or averages where it should take a worst case, is caught.
const stability = {
  grass: [{ zoom: 42, motion: Array(20).fill(0.25) }],
  banks: [
    { share: 0.9, mouth: 0.85 },
    { share: 1, mouth: null },
    { share: 0.95, mouth: 0.97 }
  ]
}
const bridge = {
  views: [
    { name: '桥北', zoom: 10, angle: 0.1, az: 0, area: 2000, hidden: 0.021 },
    { name: '桥<南>', zoom: 6, angle: 0.1, az: 90, area: 2400, hidden: 0.134 }
  ],
  kept: [
    { name: '桥面', zoom: 10, az: 0, stone: 5000, holes: 0.0004 },
    { name: '全景', zoom: 300, az: 0, stone: 900, holes: 0.0012 }
  ]
}
const foreground = {
  views: [
    { name: '湖石', zoom: 9, az: 0, full: 3000, share: 0.912, shut: 0.402, land: 0.99 },
    { name: '石桌', zoom: 9, az: 30, full: 2800, share: 0.834, shut: 0.308, land: 0.97 },
    { name: '竹椅', zoom: 9, az: 60, full: 2600, share: 0.97, shut: 0.7, land: 1 }
  ],
  motion: [{ name: '绕石', jump: 0.1, pitch: 0.2, whole: 0.9 }],
  overview: []
}
const bridgeTitle = '石桥最大遮挡比例'
const foregroundTitle = '前景遮挡下的最低可见比例'
function cameraReport(data, ok = true) {
  const checks = ['render/stability', 'render/foreground'].map(label => ({ label, ok, seconds: 1 }))
  const html = renderResults({ ...sample, ok, total: 2, checks }, { get: (_, name) => data[name] ?? null })
  assert.doesNotMatch(html, /undefined|NaN|Infinity|null/)
  const card = title => html.split('<div><dt>').find(s => s.includes('>' + title + '</a>'))
  return { html, card }
}

test('石桥与前景两张卡各按实测数据取最差值，写明口径并可点开原始数据', () => {
  const { html, card } = cameraReport({
    'render/stability': { ...stability, bridge },
    'render/foreground': foreground
  })
  const stone = card(bridgeTitle)
  assert.match(stone, /href="render\/stability\.json"/)
  assert.match(stone, /<dd>13\.4%<\/dd>/)
  assert.match(stone, /2 组石桥机位，不计其他景物 · 遮挡最多的是桥&lt;南&gt; · /)
  assert.match(stone, /保留对照 2 组，像素差最多 0\.12%/)
  assert.match(stone, /3 组饮水机位另算，统计全部景物遮挡/)
  const front = card(foregroundTitle)
  assert.match(front, /href="render\/foreground\.json"/)
  assert.match(front, /<dd>83\.4%<\/dd>/)
  assert.match(front, /3 组前景机位 · 可见最少的是石桌 · 平均可见 90\.5%/)
  assert.match(front, /关掉避让平均 47\.0% · 只留地形和水面平均 98\.7%/)
  assert.match(html, /山石与院落家具前的镜头避让/)
})

test('旧版数据照常生成报告，缺少或残缺的新数据不显示对应的卡', () => {
  const old = cameraReport({ 'render/stability': stability })
  assert.match(old.card('喝水时正脸嘴边最少可见'), /<dd>85\.0%<\/dd>.*3 组机位/)
  assert.ok(old.card('草地两圈额外帧差峰值'))
  assert.ok(!old.card(bridgeTitle) && !old.card(foregroundTitle))

  for (const views of [undefined, null, [], [null], [{ name: '桥北' }], [bridge.views[0], { hidden: null }]])
    assert.ok(!cameraReport({ 'render/stability': { ...stability, bridge: { views } } }).card(bridgeTitle))
  for (const views of [undefined, [], [foreground.views[0], { share: null }], [{ share: 2400 }]])
    assert.ok(!cameraReport({ 'render/foreground': { views } }).card(foregroundTitle))

  // Optional comparisons disappear on their own, the main result stays.
  const lean = cameraReport({
    'render/stability': { grass: stability.grass, bridge: { views: bridge.views } },
    'render/foreground': { views: foreground.views.map(({ share }) => ({ share })) }
  })
  assert.match(lean.card(bridgeTitle), /13\.4%/)
  assert.doesNotMatch(lean.card(bridgeTitle), /保留对照|饮水/)
  assert.match(lean.card(foregroundTitle), /83\.4%.*3 组前景机位 · 平均可见 90\.5%<\/small>/)
})

test('比例只接受 0 至 1，主字段越界不出卡，可选字段越界只略过那一项', () => {
  const stone = (views, kept = bridge.kept) =>
    cameraReport({ 'render/stability': { ...stability, bridge: { views, kept } } }).card(bridgeTitle)
  const front = views => cameraReport({ 'render/foreground': { views } }).card(foregroundTitle)
  const invalid = [-0.01, 1.0001, 1.73, 2400]

  assert.match(stone([{ hidden: 0 }]), /<dd>0\.0%<\/dd>/)
  assert.match(stone([{ hidden: 0 }, { hidden: 1 }]), /<dd>100\.0%<\/dd>/)
  assert.match(front([{ share: 1 }]), /<dd>100\.0%<\/dd>/)
  assert.match(front([{ share: 0 }, { share: 1 }]), /<dd>0\.0%<\/dd>.*平均可见 50\.0%/)
  for (const v of invalid) {
    assert.ok(!stone([...bridge.views, { hidden: v }]), 'hidden ' + v)
    assert.ok(!front([...foreground.views, { share: v }]), 'share ' + v)
  }

  // Replace one row of one optional column, the others must stay.
  const spoil = (rows, key, v) => rows.map((r, i) => (i ? r : { ...r, [key]: v }))
  for (const v of [...invalid, null]) {
    const kept = stone(bridge.views, spoil(bridge.kept, 'holes', v))
    assert.match(kept, /<dd>13\.4%<\/dd>.*2 组石桥机位.*3 组饮水机位/)
    assert.doesNotMatch(kept, /保留对照/)
    const shut = front(spoil(foreground.views, 'shut', v))
    assert.match(shut, /<dd>83\.4%<\/dd>.*平均可见 90\.5% · 只留地形和水面平均 98\.7%/)
    assert.doesNotMatch(shut, /关掉避让/)
    const land = front(spoil(foreground.views, 'land', v))
    assert.match(land, /<dd>83\.4%<\/dd>.*平均可见 90\.5% · 关掉避让平均 47\.0%/)
    assert.doesNotMatch(land, /只留地形/)
  }
})

test('镜头检查失败时显示失败，留在磁盘上的数据不生成量测卡', () => {
  const data = { 'render/stability': { ...stability, bridge }, 'render/foreground': foreground }
  const { html, card } = cameraReport(data, false)
  assert.match(html, /未通过/)
  assert.match(html, /0 \/ 2 项通过/)
  assert.equal((html.match(/class="bad">失败/g) || []).length, 2)
  assert.doesNotMatch(html, /全部通过|量测结果/)
  assert.ok(!card(bridgeTitle) && !card(foregroundTitle))
})

test('每项检查在报告里都有中文名', () => {
  for (const { checks } of schedule('all'))
    for (const { label } of checks) assert.match(checkName(label) ?? '', /[\u4e00-\u9fff]/, label)
  assert.equal(checkName('browser/没有登记'), null)
})

// The shapes the producers write, one small sample each.
const today = {
  'browser/entrance': {
    直接操控被拦下: { 按键: 32, 点地: 2, 抓取: 1 },
    窄屏: ['390×844', '320×640']
  },
  'browser/hints': { 久看: { 取样: 150, 五分钟内不同行为: 14 } },
  'browser/offers': { checks: [{ name: '键盘' }, { name: '手机拖放' }, { name: '双指缩放' }] },
  'browser/tape': { steps: 2172, kb: 210, seen: Array(12).fill({}), jumps: [7, 2, 9] },
  'browser/sound': {
    离线混音: { crowd: { peak: 0.913 } },
    去重与并发: { 同时发声: 16 },
    缺少条件时: { 无音频仍可玩: true }
  },
  'physics/offer-contact': {
    rows: [
      { kind: '鱼干', contacts: [{ off: 0.02 }, { off: -0.05 }] },
      { kind: '铜钱', contacts: [{ off: 0.1 }] }
    ]
  },
  'render/gate': {
    rows: [
      { name: '草地', brightest: 0 },
      { name: '雪院', brightest: 3 }
    ]
  },
  'render/nightfall': { read: { ground: 80, coat: 30, eye: 190 }, cost: { late: 0 } },
  'render/seasons': {
    leaves: { run: { gusts: 16 }, halt: { gusts: 18 }, later: { gusts: 18 } },
    fruit: { before: 75, after: 74 },
    wade: { cracks: 7 }
  },
  'render/warmup': { play: { late: [] }, tour: { late: [1], programs: 61 }, coverage: { names: ['晴夏'] } },
  'render/recovery': {
    results: [
      { losses: [{ tick: 60 }, { tick: 61 }], after: { tick: 63 } },
      { before: [0, 7, null], after: [0, 6, null] }
    ]
  },
  'render/resource-cycles': {
    cycles: 6,
    summary: {
      returns: 3,
      travel: { usedSize: { net: 524288 } },
      changes: { usedSize: { net: -262144 } }
    }
  },
  'render/performance': {
    width: 1536,
    height: 900,
    places: [{ p95: 9 }],
    visit: {
      parts: [
        { name: '开场', p95: 12.4, worst: 30.2 },
        { name: '抛球', p95: 9.1, worst: 41.7 }
      ]
    }
  }
}
const titles = {
  'browser/entrance': ['自主时拦下的直接操控', /32 组按键.*点地 2 次、抓取 1 次 · 窄屏 390×844、320×640/],
  'browser/hints': ['关着行为提示时的文字检查', /150 次.*出现 14 种行为/],
  'browser/offers': ['玩具投放实操', /3 组.*含 2 组触屏与双指/],
  'browser/tape': ['录制、导出、换页读回', /12 处一致.*2,172 步 · 随机跳转 3 次 · 文件 210 KB/],
  'browser/sound': ['声音最密时的峰值', /0\.91.*同时最多 16 个声音/],
  'physics/offer-contact': [
    '嘴、鼻、爪离物件表面最远',
    /16\.0 毫米.*3 次接触 · 2 种物件 · 最多压入 8\.0 毫米/
  ],
  'render/gate': ['墨门圆口最亮处', /3 \/ 255.*2 处地面与画风 · 草地、雪院/],
  'render/nightfall': ['夜里小猫与背景的亮度差', /50 \/ 255.*眼白 190 · 黑毛 30 · 载入后新编译 0/],
  'render/seasons': ['跑过卷起落叶', /16 次.*停稳后新增 0 次 · 落果 1 颗 · 涉水裂冰 7 次/],
  'render/warmup': ['进院后才编译的着色器', /1 个.*1 种天气 · 程序 61 个/],
  'render/recovery': ['画面中断前后的最大步数差', /3 步.*2 组中断与恢复/],
  'render/resource-cycles': ['连续走动后堆内存变化', /\+0\.50 MiB.*换场 6 轮后 -0\.25 MiB · 往返 3 次/],
  'render/performance': ['双击进院后的帧间隔 P95', /12\.4 毫秒.*开场、抛球 · 最长 41\.7 毫秒，出现在抛球/]
}
test('0.6 的卡片取自对应检查的数据，缺字段时只少那一张', () => {
  const labels = Object.keys(today)
  const page = data =>
    renderResults(
      { ...sample, total: labels.length, checks: labels.map(label => ({ label, ok: true, seconds: 1 })) },
      { get: (_, name) => data[name] ?? null }
    )
  const card = (html, title) => html.split('<div><dt>').find(s => s.includes('>' + title + '</a>'))
  const whole = page(today)
  assert.doesNotMatch(whole, /undefined|NaN|Infinity|\[object/)
  assert.deepEqual(Object.keys(titles).sort(), labels.sort())
  for (const [name, [title, text]] of Object.entries(titles)) {
    const found = card(whole, title)
    assert.match(found ?? '', text, title)
    assert.ok(found.includes('href="' + name + '.json"'), title)
    // A producer that changes its shape loses its own card and no other.
    const broken = page({ ...today, [name]: { ...today[name], ...emptied(today[name]) } })
    assert.ok(!card(broken, title), title + ' 缺数据仍显示')
    for (const [other, [kept]] of Object.entries(titles))
      if (other !== name) assert.ok(card(broken, kept), title + ' 影响了 ' + kept)
  }
})
const emptied = data =>
  Object.fromEntries(Object.keys(data).map(key => [key, key === 'places' ? data[key] : null]))

test('报告抬头写明版本', () => {
  assert.match(renderResults({ ...sample, version: '0.6.0' }), /小猫工作室 0\.6\.0/)
  assert.doesNotMatch(renderResults(sample), /undefined/)
})

test('同机位对照仅内嵌本轮原图，清理后报告不依赖临时图片', async () => {
  const { sha256 } = await import('#tools/lib/paths.mjs')
  const { climates, climateGallery } = await import('#tools/qa/climate.mjs')
  const jpeg = Buffer.from([255, 216, 255, 238, 255, 217])
  const gallery = Object.fromEntries(climates.map(c => [c.name, sha256(jpeg)]))
  gallery['../../自动生成.jpg'] = sha256(jpeg)
  const source = { gallery }
  const html = climateGallery(source, name => {
    assert.ok(name.startsWith('screens/climate/'))
    if (name.includes('秋')) return null
    return name.includes('冬') ? Buffer.from([255, 216, 255, 217]) : jpeg
  })
  assert.equal((html.match(/data:image\/jpeg;base64,/g) || []).length, 2)
  assert.match(html, /春晴/)
  assert.match(html, /夏雨/)
  assert.doesNotMatch(html, /screens|秋暮|冬雪|自动生成/)
  assert.equal(
    climateGallery(source, () => null),
    ''
  )
  assert.equal(
    climateGallery(null, () => assert.fail()),
    ''
  )
})
