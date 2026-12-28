// The handset mode: who gets it, what it opens with, what is written down, how
// evenly it draws and which shadows it may leave out. Desktop defaults are
// checked next to each of them.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '#three/three.module.js'
import { handheld, mobile, modes, settle } from '#game/mobile.mjs'
import {
  graphics,
  handsetProfile,
  presets,
  profileName,
  profiles,
  shadowSize
} from '#game/world/lighting/quality.mjs'
import { physicsSwitch } from '#game/controls/physics-switch.mjs'
import { qualityPanel } from '#game/controls/quality-controls.mjs'
import { translate } from '#game/i18n/text.mjs'
import { settingsPanel } from '#game/controls/settings-panel.mjs'
import { Pace, Relief, stride } from '#game/world/systems/pace.mjs'
import { shadeCull, Turns } from '#game/world/systems/turns.mjs'
import { PresentationClock } from '#game/character/presentation-clock.mjs'
import { nearestVertex } from '#character/interaction/grip.mjs'
import { gamePages } from '#tools/build/home.mjs'
import { rest } from '#tests/support/character.mjs'
import { prove } from '#tests/support/replay-garden.mjs'

const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0.0.0 Safari/537.36',
  mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/19.0 Safari/605.1.15',
  linux = 'Mozilla/5.0 (X11; Linux x86_64) Chrome/143.0.0.0 Safari/537.36',
  android = 'Mozilla/5.0 (Linux; Android 10; K) Chrome/143.0.0.0 Mobile Safari/537.36'
const devices = [
  ['安卓手机', true, { touch: 5, coarse: true, phone: true, agent: android, platform: 'Linux armv81' }],
  ['安卓平板', true, { touch: 10, coarse: true, agent: android.replace(' Mobile', '') }],
  ['安卓平板请求电脑版网页', true, { touch: 10, coarse: true, agent: linux, platform: 'Linux armv81' }],
  ['手机连着鼠标', true, { touch: 5, phone: true, agent: android, platform: 'Linux armv81' }],
  ['iPhone', true, { touch: 5, coarse: true, agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0)' }],
  ['iPad 自称 Mac', true, { touch: 5, coarse: true, agent: mac, platform: 'MacIntel' }],
  ['鸿蒙手机', true, { touch: 10, coarse: true, agent: 'Mozilla/5.0 (Phone; OpenHarmony 5.0) ArkWeb/4' }],
  ['Windows 触屏笔记本', false, { touch: 10, agent: windows, platform: 'Win32' }],
  ['Windows 平板模式', false, { touch: 10, coarse: true, agent: windows, platform: 'Win32' }],
  ['Mac', false, { touch: 0, agent: mac, platform: 'MacIntel' }],
  ['Linux 触屏笔记本', false, { touch: 10, agent: linux, platform: 'Linux x86_64' }],
  ['Chromebook', false, { touch: 10, coarse: true, agent: linux.replace('Linux', 'CrOS') }],
  ['电脑改了标识但没有触屏', false, { touch: 0, phone: true, agent: android }],
  ['什么都不知道', false, {}]
]
test('按触屏和系统识别手机平板，触屏电脑和窄窗口不算', () => {
  for (const [name, want, seen] of devices) assert.equal(handheld(seen), want, name)
})
test('网址优先于玩家的选择，选择优先于设备', () => {
  const [auto, on, off] = modes
  const rows = [
    ['', auto, true, true, '设备'],
    ['', auto, false, false, '设备'],
    ['', on, false, true, '选择'],
    ['', off, true, false, '选择'],
    ['?mobile=1', off, false, true, '网址'],
    ['?mobile=0&test=1', on, true, false, '网址'],
    ['?mobile=yes', auto, false, false, '设备'],
    ['?test=1', auto, true, true, '设备']
  ]
  for (const [search, mode, suits, want, by] of rows)
    assert.deepEqual(settle(search, mode, suits), { on: want, by }, search + mode + suits)
})

function put(name, descriptor) {
  const old = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, { configurable: true, ...descriptor })
  return () => (old ? Object.defineProperty(globalThis, name, old) : delete globalThis[name])
}
const refuse = {
  get() {
    throw new DOMException('denied', 'SecurityError')
  }
}
const drawer = entries => {
  const box = new Map(entries)
  return {
    box,
    value: {
      value: {
        getItem: k => box.get(k) ?? null,
        setItem: (k, v) => box.set(k, v),
        removeItem: k => box.delete(k)
      }
    }
  }
}
let visits = 0
// The module decides while it loads, so every visit needs a copy of its own.
async function open(search, seen, storage) {
  const undo = [
    put('document', { value: {} }),
    put('location', { value: { search } }),
    put('navigator', {
      value: { maxTouchPoints: seen.touch, userAgent: seen.agent, platform: seen.platform }
    }),
    put('matchMedia', { value: () => ({ matches: !!seen.coarse }) }),
    put('localStorage', storage)
  ]
  try {
    const { mobile, handset } = await import('../../apps/game/mobile.mjs?visit=' + ++visits)
    const first = [mobile, handset.by, handset.mode]
    return { first, choose: mode => handset.choose(mode), handset }
  } finally {
    for (const back of undo.reverse()) back()
  }
}
test('载入时定一次；没有页面的环境总是关着；禁存时照常打开', async () => {
  assert.equal(mobile, false, 'Node 和工作线程不能自己打开')
  const phone = devices[0][2],
    laptop = devices[7][2]
  const { box, value } = drawer()
  assert.deepEqual((await open('', phone, value)).first, [true, '设备', '自动'])
  assert.deepEqual((await open('', laptop, value)).first, [false, '设备', '自动'])
  assert.equal(box.size, 0, '自动识别的结果不能存成选择')
  box.set('kitten.handset.06', '关闭')
  assert.deepEqual((await open('', phone, value)).first, [false, '选择', '关闭'])
  assert.deepEqual((await open('?mobile=1', phone, value)).first, [true, '网址', '关闭'])
  // Checks do not read the choice, but they do get what the device asks for.
  assert.deepEqual((await open('?test=1', phone, value)).first, [true, '设备', '自动'])
  box.set('kitten.handset.06', '{}')
  assert.deepEqual((await open('', phone, value)).first, [true, '设备', '自动'])
  assert.deepEqual((await open('', phone, refuse)).first, [true, '设备', '自动'])
  assert.deepEqual((await open('?mobile=0', phone, refuse)).first, [false, '网址', '自动'])
})
test('改选择只记下来，当次不变；选回自动就清掉记录', async () => {
  const { box, value } = drawer(),
    a = await open('', devices[7][2], value),
    back = put('localStorage', value)
  try {
    assert.equal(a.choose('开启'), true)
    assert.equal(box.get('kitten.handset.06'), '开启')
    assert.deepEqual(a.first, [false, '设备', '自动'])
    assert.equal(a.choose('别的'), false)
    a.choose('自动')
    assert.equal(box.size, 0)
  } finally {
    back()
  }
  const away = put('localStorage', refuse)
  try {
    assert.equal(a.choose('关闭'), false, '存不下时要说出来')
  } finally {
    away()
  }
})

function garden() {
  const w = {
    quality: 1,
    sizes: [],
    params: { u: { renderBudget: { value: new T.Vector4(1, 1, 1, 1) } } },
    resize: q => w.sizes.push(q),
    renderer: { shadowMap: { enabled: true, autoUpdate: true }, capabilities: { maxTextureSize: 16384 } },
    scene: new T.Scene(),
    sun: new T.DirectionalLight()
  }
  return w
}
test('手持默认画质不写入，旧的电脑画质既不套用也不覆盖，选过的单独记住', () => {
  const old = JSON.stringify(profiles.特写),
    { box, value } = drawer([['kitten.graphics.05', old]]),
    back = put('localStorage', value)
  try {
    const w = garden(),
      a = graphics(w, true, true)
    assert.deepEqual(a.values, handsetProfile)
    assert.equal(profileName(a.values, presets(true)), '手持')
    assert.equal(w.quality, 0.85)
    assert.equal(w.sun.shadow.mapSize.x, 1536)
    assert.deepEqual([...box.keys()], ['kitten.graphics.05'])
    // Asking for the full rate is no choice of a picture.
    a.every = true
    const b = graphics(garden(), true, true)
    assert.deepEqual([b.every, b.values], [true, handsetProfile])
    for (const p of Object.values(profiles)) {
      a.apply(p)
      assert.deepEqual(graphics(garden(), true, true).values, p)
    }
    assert.equal(box.get('kitten.graphics.05'), old)
    // The computer still reads its own.
    assert.deepEqual(graphics(garden(), true, false).values, profiles.特写)
    assert.deepEqual(graphics(garden(), false, true).values, handsetProfile, '检查页也按手持开')
  } finally {
    back()
  }
  const away = put('localStorage', refuse)
  try {
    assert.deepEqual(graphics(garden(), true, true).values, handsetProfile)
    assert.deepEqual(graphics(garden(), true, false).values, profiles.精细)
  } finally {
    away()
  }
  const plain = garden()
  assert.deepEqual(graphics(plain, false, false).values, profiles.精细)
  assert.deepEqual([plain.sizes, Object.keys(presets(false))], [[], Object.keys(profiles)])
  assert.deepEqual([30, 54, 55, 60, 89, 90, 100].map(shadowSize), [1024, 1024, 1536, 1536, 1536, 2048, 2048])
})

function soft(keep, handset) {
  const log = [],
    s = {
      ...{ enabled: true, mix: 1, active: false, body: {} },
      toggle(on) {
        this.enabled = on
        log.push(on)
      }
    }
  const w = {
    kit: { s, hand: null, landShift: null },
    tape: { mode: '', takeOver() {}, note: (...a) => log.push(a.join(' ')) },
    ui: { say() {} }
  }
  const box = {},
    panel = physicsSwitch(w, keep, handset)
  panel.attach({
    querySelector: id =>
      id === '#phys' ? { addEventListener: (_, fn) => (box.fire = fn) } : { textContent: '' }
  })
  return { w, s, log, panel, flip: checked => box.fire({ target: { checked } }) }
}
test('手持默认关软体且不写入，旧的电脑选择不带过来，玩家打开后一直开着', () => {
  const { box, value } = drawer([['kitten.physics.06', 'true']]),
    back = put('localStorage', value)
  try {
    const a = soft(true, true)
    assert.deepEqual([a.s.enabled, a.s.mix], [false, 0])
    assert.equal(box.size, 1)
    assert.equal(soft(false, true).s.enabled, false)
    assert.equal(soft(true, false).s.enabled, true)
    a.flip(true)
    assert.equal(soft(true, true).s.enabled, true)
    a.flip(false)
    assert.equal(soft(true, true).s.enabled, false)
    assert.equal(box.get('kitten.physics.06'), 'true')
  } finally {
    back()
  }
})
test('手持提起后临时开启的软体，放稳半秒自动还原并记进录制，电脑、自选和回放中不动', () => {
  const run = (g, n) => {
    for (let i = 0; i < n; i++) g.w.softness.settle()
  }
  const g = soft(false, true),
    { s, log, w } = g
  s.enabled = s.active = true
  run(g, 500)
  assert.equal(s.enabled, true, '还提着')
  s.active = false
  s.body.override = true
  run(g, 500)
  assert.equal(s.enabled, true, '还没落稳')
  s.body.override = false
  run(g, 59)
  assert.equal(s.enabled, true)
  log.length = 0
  run(g, 1)
  assert.deepEqual([s.enabled, log], [false, ['physics false', false]])
  s.enabled = true
  w.tape.mode = 'play'
  run(g, 500)
  assert.equal(s.enabled, true, '回放里的开关属于片子')
  w.tape.mode = ''
  g.flip(true)
  run(g, 500)
  assert.equal(s.enabled, true, '玩家自己打开的')
  const desk = soft(false, false)
  run(desk, 500)
  assert.equal(desk.s.enabled, true)
})
// With the shipped solver and recorder. The film has to switch at the same
// step, also when it is entered in the middle or watched on another page.
test('提起、放下、自动关回软体，录下后连续看、跳着看、换一页看都一样', async () => {
  const grip = nearestVertex(rest, [0, 1.85, -0.35])
  const { run, live } = await prove('手持提放', {
    options: { auto: false, open: true },
    setup(live) {
      const { step, w } = live
      physicsSwitch(w, false, true)
      live.step = (n = 1, keys) => {
        for (let i = 0; i < n; i++) {
          w.softness.settle()
          step(1, keys)
        }
      }
      live.step(20)
      assert.equal(live.k.s.enabled, false)
    },
    during: [
      [
        5,
        ({ k, tape }) => {
          k.s.toggle(true)
          tape.note('physics', true)
          assert.ok(k.attach(grip, true))
        }
      ],
      ...[6, 12, 18, 24].map(i => [i, ({ k }) => k.pull(0, 0.04 * i, 0)]),
      [40, ({ k }) => k.release()]
    ],
    steps: 320,
    every: 20
  })
  const switches = run.events.filter(e => e[1] === 'physics')
  assert.deepEqual(
    switches.map(e => e[2]),
    [true, false]
  )
  assert.ok(switches[1][0] >= 100 && switches[1][0] < 300, '关回的时刻 ' + switches[1][0])
  assert.deepEqual([live.k.s.enabled, live.k.s.failed], [false, false])
})

// Time stamps of a screen, late pictures included. Returns the times drawn.
function watch(hz, seconds, { pace = new Pace(), cost = 0, jitter = 0, from = 0 } = {}) {
  const drawn = [],
    period = 1000 / hz
  let seed = 7
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * jitter
  for (let i = 0; i * period < seconds * 1000; i++) {
    const at = from + i * period + noise()
    if (!pace.due(at)) continue
    drawn.push(at)
    // The browser skips every refresh that passes while the page is busy.
    i += Math.max(0, Math.ceil(cost / period - 1e-6) - 1)
  }
  return { drawn, pace }
}
const gaps = a => a.slice(1).map((t, i) => t - a[i])
test('高刷屏整数分频，节拍总是均匀，九十赫兹取四十五', () => {
  assert.deepEqual(
    [60, 75, 90, 100, 119.88, 120, 144, 165, 180, 240].map(hz => stride(1000 / hz)),
    [1, 1, 2, 2, 2, 2, 2, 3, 3, 4]
  )
  for (const [hz, rate] of [
    [60, 60],
    [90, 45],
    [120, 60],
    [144, 72],
    [165, 55],
    [240, 60]
  ]) {
    const { drawn } = watch(hz, 12, { jitter: 0.25 }),
      late = gaps(drawn.filter(t => t > 1000))
    const mean = late.reduce((a, b) => a + b) / late.length
    assert.ok(Math.abs(1000 / mean - rate) < 0.5, hz + ' 赫兹平均 ' + 1000 / mean)
    assert.ok(Math.max(...late) - Math.min(...late) < 1.2, hz + ' 赫兹节拍不均')
  }
  const open = new Pace()
  open.capped = false
  assert.equal(watch(120, 5, { pace: open }).drawn.length, 600)
})
test('来不及画时不再额外跳帧，屏幕换刷新率后重新适应', () => {
  // Too slow for 120 Hz, just fast enough for every second refresh.
  for (const cost of [10, 20, 30]) {
    const { drawn } = watch(120, 12, { cost }),
      late = gaps(drawn.filter(t => t > 6000)),
      best = Math.ceil(cost / (1000 / 120)) * (1000 / 120)
    assert.ok(Math.max(...late) < best + 0.01, cost + ' ms 一帧时最长间隔 ' + Math.max(...late))
  }
  const { pace } = watch(120, 5)
  assert.ok(Math.abs(pace.period - 8.33) < 0.1)
  const slower = watch(60, 10, { pace, from: 5000 })
  assert.ok(Math.max(...gaps(slower.drawn)) < 17, '降到 60 赫兹时不能掉成 30')
  assert.ok(Math.abs(pace.period - 16.67) < 0.1)
  const again = watch(120, 5, { pace, from: 15000 })
  assert.ok(Math.abs(gaps(again.drawn).at(-1) - 16.67) < 0.1)
})
test('少画不改变仿真步数和每帧步数', () => {
  for (const hz of [60, 90, 120, 144]) {
    const { drawn } = watch(hz, 20),
      clock = new PresentationClock(),
      counts = new Set()
    let steps = 0
    clock.reset(drawn[0])
    for (const t of drawn.slice(1)) {
      const n = clock.advance(clock.elapsed(t), 1, 4)
      steps += n
      if (t > 2000) counts.add(n)
      assert.equal(clock.discarded, 0)
    }
    const span = (drawn.at(-1) - drawn[0]) / 1000
    assert.ok(Math.abs(steps - span * 120) <= 2, hz + ' 赫兹走了 ' + steps + ' 步')
    if (hz === 60 || hz === 120) assert.deepEqual([...counts], [2])
  }
})
test('太慢时逐级降清晰度，没用就还原，忙在主线程或玩家选过画质时不降', () => {
  const play = (relief, cost, busy, seconds) => {
    for (let t = 0; t < seconds * 1000;) {
      const gap = cost(relief.share)
      relief.frame(gap, busy)
      t += gap
    }
    return relief.share
  }
  const make = () => {
    const seen = [],
      relief = new Relief(v => seen.push(v))
    return { relief, seen }
  }
  assert.equal(
    play(make().relief, () => 16.7, 5, 60),
    1
  )
  // Every second refresh of 90 Hz is on time, and still is after the page has
  // been taken for a slower screen. Late pictures there do count.
  const fast = watch(90, 5).pace,
    even = make()
  assert.ok(Math.abs(fast.aim - 22.2) < 0.1)
  watch(45, 9, { pace: fast, from: 5000 })
  assert.ok(Math.abs(fast.aim - 22.2) < 0.1)
  for (let i = 0; i < 3000; i++) even.relief.frame(22.2, 5, fast.aim)
  assert.deepEqual(even.seen, [])
  for (let i = 0; i < 300; i++) even.relief.frame(33.3, 5, fast.aim)
  assert.equal(even.seen[0], 0.88)
  // Pixels are the cost: 34 ms at full size.
  const a = make()
  assert.equal(
    play(a.relief, s => 34 * s * s, 5, 60),
    0.77
  )
  assert.deepEqual(a.seen, [0.88, 0.77])
  // They are not: one try, then back for good.
  const b = make()
  assert.equal(
    play(b.relief, () => 34, 5, 60),
    1
  )
  assert.deepEqual(b.seen, [0.88, 1])
  assert.equal(
    play(make().relief, () => 34, 30, 60),
    1
  )
  // A tab that was away and single hitches are no reason.
  const c = make()
  for (let i = 0; i < 4000; i++) c.relief.frame(i % 90 ? 16.7 : 400, 4)
  assert.deepEqual(c.seen, [])

  const w = garden(),
    g = graphics(w, false, true)
  play({ frame: g.frame, share: 1 }, () => 40, 4, 6)
  assert.ok(g.share < 1 && w.quality < 0.85)
  assert.deepEqual(g.values, handsetProfile, '自动降级不改玩家看到的设置')
  g.apply(profiles.精细)
  play({ frame: g.frame, share: 1 }, () => 40, 4, 20)
  assert.deepEqual([g.share, w.quality], [1, 1])
})

// Six seconds of late pictures. What gives way does so by then.
const struggle = g => {
  for (let i = 0; i < 150; i++) g.frame(40, 4)
  return g.share
}
const picture = 'kitten.graphics.handset.06'
test('点手持回到会自动调节的默认，重开也是，别的档位和滑条一直照设定', () => {
  const { box, value } = drawer(),
    back = put('localStorage', value)
  // One visit, and the next one on the same phone.
  const visit = () => {
    const w = garden()
    return { w, g: graphics(w, true, true) }
  }
  try {
    const { w, g } = visit(),
      full = handsetProfile.quality / 100
    assert.deepEqual([g.auto, struggle(g) < 1, w.quality < full], [true, true, true])
    g.every = true
    const fixed = [
      ...Object.values(profiles),
      { quality: 60 },
      { shade: false },
      // The very numbers of the handset level, sent as an order.
      handsetProfile
    ]
    for (const order of fixed) {
      const name = JSON.stringify(order)
      g.apply(order)
      const { values } = g
      assert.deepEqual([g.auto, struggle(g), w.quality], [false, 1, values.quality / 100], name)
      const next = visit()
      assert.deepEqual([next.g.values, next.g.auto, struggle(next.g)], [values, false, 1], name + ' 重开')

      g.adapt()
      assert.deepEqual([g.values, g.auto, g.share, w.quality], [handsetProfile, true, 1, full], name)
      assert.equal(w.renderer.shadowMap.autoUpdate, true)
      assert.deepEqual(JSON.parse(box.get(picture)), { every: true }, '默认值不能存成选择')
      const again = visit()
      assert.deepEqual([again.g.values, again.g.auto, again.g.every], [handsetProfile, true, true])
      assert.ok(struggle(again.g) < 1 && struggle(g) < 1, name + ' 之后不再适应')
    }
    assert.deepEqual([...box.keys()], [picture], '只动画质这一格')

    // Fewer pixels were no help, so it gave up. Asking again is a fresh start.
    g.adapt()
    for (let i = 0; i < 1500; i++) g.frame(40, 4)
    assert.deepEqual([g.share, struggle(g)], [1, 1])
    g.adapt()
    assert.ok(struggle(g) < 1)
  } finally {
    back()
  }
  // A check page and a browser that keeps nothing still get it for the visit.
  const away = put('localStorage', refuse)
  try {
    for (const keep of [false, true]) {
      const g = graphics(garden(), keep, true)
      g.apply(profiles.精细)
      g.adapt()
      assert.ok(g.auto && struggle(g) < 1)
    }
  } finally {
    away()
  }
  // The computer has no such level.
  const desk = garden(),
    g = graphics(desk, false, false)
  g.apply({ quality: 70 }, false)
  g.adapt()
  assert.deepEqual([g.auto, struggle(g), g.values.quality, desk.quality], [false, 1, 70, 0.7])
})

// The few things of a page that the settings ask for.
function sheet(html = '') {
  const parts = new Map()
  const page = {
    getElementById: id => parts.get(id) ?? null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}
  }
  const show = text => {
    parts.clear()
    for (const [, id, words] of text.matchAll(/id="(\w+)"[^>]*>([^<]*)/g))
      parts.set(id, { textContent: words })
  }
  show(html)
  return { page, show, text: id => parts.get(id)?.textContent }
}
const slider = (key, name) => `<label>${name}<input data-key="${key}"></label>`,
  toggle = (id, title) => `<label>${title}<input id="${id}"></label>`
test('电脑默认开启景深，单独记住关闭选择，检查页只在本次切换，手机不使用', () => {
  const picture = 'kitten.graphics.05',
    old = JSON.stringify(profiles.均衡),
    { box, value } = drawer([[picture, old]]),
    storage = put('localStorage', value),
    { page } = sheet(),
    back = put('document', { value: page })
  const visit = (keep = true, hand = false) => {
    const w = garden()
    let input
    w.graphics = graphics(w, keep, hand)
    w.flush = () => (w.drawn = w.depthOfField)
    w.ui = { say: text => (w.message = text) }
    page.addEventListener = (type, fn) => {
      if (type === 'input') input = fn
    }
    const panel = qualityPanel(w, slider, toggle)
    return { w, panel, flip: checked => input({ target: { id: 'depthOfField', checked } }) }
  }
  try {
    const { w, panel, flip } = visit()
    assert.equal(w.depthOfField, true)
    assert.match(panel.markup(), /id="depthOfField"[^>]*checked/)
    assert.equal(box.size, 1)
    assert.equal(translate('景深'), 'Depth of field')
    const note = panel.markup().match(/id="depthNote">([^<]*)/)[1]
    assert.doesNotMatch(translate(note), /\p{Script=Han}/u)
    // A temporary quality change must stay temporary when the lens is saved.
    w.graphics.apply(profiles.特写, false)
    flip(false)
    assert.deepEqual([w.depthOfField, w.drawn, w.graphics.values], [false, false, profiles.特写])
    assert.doesNotMatch(panel.markup(), /id="depthOfField"[^>]*checked/)
    assert.equal(box.get(picture), old)
    const again = visit()
    assert.deepEqual([again.w.graphics.values, again.w.depthOfField], [profiles.均衡, false])
    again.panel.change('preset', '精细')
    assert.equal(again.w.depthOfField, false)
    const check = visit(false)
    assert.equal(check.w.depthOfField, true)
    check.flip(false)
    assert.equal(check.w.drawn, false)
    check.flip(true)
    assert.equal(check.w.drawn, true)
    const phone = visit(true, true)
    assert.doesNotMatch(phone.panel.markup(), /depthOfField/)
    phone.flip(true)
    assert.equal(phone.w.depthOfField, false)
    assert.equal(visit().w.depthOfField, false)
    again.flip(true)
    assert.equal(visit().w.depthOfField, true)
    assert.equal(visit(true, true).w.depthOfField, false)
    const restore = put('localStorage', refuse)
    try {
      const blocked = visit()
      assert.equal(blocked.w.depthOfField, true)
      blocked.flip(false)
      assert.equal(blocked.w.drawn, false)
      assert.match(blocked.w.message, /只在这次有效/)
    } finally {
      restore()
    }
  } finally {
    back()
    storage()
  }
})
test('设置里写明何时自动调节，五档逐个点都对得上，不把没测过的写成结论', () => {
  const { page, show, text } = sheet(),
    back = put('document', { value: page })
  try {
    const g = graphics(garden(), false, true),
      panel = qualityPanel({ graphics: g }, slider, toggle)
    const pressed = () =>
      [...panel.markup().matchAll(/data-budget="([^"]+)" aria-pressed="true"/g)].map(m => m[1])
    show(panel.markup())
    assert.deepEqual([pressed(), text('qualityNote')], [['手持'], '手持 · 1536 阴影'])
    assert.match(text('adaptNote'), /持续卡顿时会试着降低清晰度.*没有改善就还原/)
    // The line follows while the settings are open.
    const share = Math.round(100 * struggle(g))
    panel.watch()
    assert.equal(text('qualityNote'), `手持 · 1536 阴影 · 自动降到 ${share}% 清晰度`)
    for (const [name, size] of [
      ['轻量', 1024],
      ['均衡', 1536],
      ['精细', 2048],
      ['特写', 2048],
      ['手持', 1536]
    ]) {
      assert.equal(panel.change('preset', name), true)
      assert.deepEqual([pressed(), text('qualityNote')], [[name], `${name} · ${size} 阴影`])
      assert.equal(g.auto, name === '手持')
      assert.match(text('adaptNote'), g.auto ? /试着降低/ : /不会自动调.*点「手持」恢复/)
    }
    // Slid away and back to where it was. The button has to stay of use.
    panel.change('quality', 90)
    panel.change('quality', 85)
    assert.deepEqual([g.values, g.auto, pressed()], [handsetProfile, false, []])
    assert.equal(text('qualityNote'), '自定义 · 1536 阴影')
    panel.change('preset', '手持')
    assert.deepEqual([g.auto, pressed()], [true, ['手持']])
    assert.deepEqual([panel.change('preset', '别的'), panel.change('soft', 50)], [false, false])

    const desk = graphics(garden(), false, false),
      plain = qualityPanel({ graphics: desk }, slider, toggle)
    assert.doesNotMatch(plain.markup(), /data-budget="手持"|adaptNote|everyRefresh/)
    assert.equal(plain.change('preset', '手持'), false)
    assert.deepEqual(desk.values, profiles.精细)

    const words = [panel.markup(), soft(false, true).panel.markup()].map(t => t.replace(/<[^>]*>/g, ' '))
    for (const t of words) assert.doesNotMatch(t, /流畅|省电|费电|不变|[；：]/)
  } finally {
    back()
  }
})
test('手持的软体说明跟着玩家的选择，提起时临时开着不算选择', () => {
  const g = soft(false, true),
    note = () => g.panel.markup().match(/id="physNote">([^<]*)/)[1],
    usual = '手持时默认关闭，提起时临时开启，放稳后再关闭。'
  assert.equal(note(), usual)
  g.s.enabled = true
  assert.equal(note(), usual)
  g.flip(true)
  assert.match(note(), /按你的选择一直开着/)
  g.flip(false)
  assert.equal(note(), usual)
  assert.match(soft(false, false).panel.markup(), /卡顿时可以关掉，动作照常。手动提起小猫会开启。/)
})
test('单独一页时没有空的链接栏，有其他页面时原样列出，玩法说明一直在', () => {
  const render = pages => {
    const back = put('document', {
      value: { getElementById: () => ({ textContent: JSON.stringify(pages) }) }
    })
    try {
      const part = { markup: () => '' }
      const w = {
        ...{ kit: { s: { soft: 0.5 } }, rig: { halo: '留白' }, env: { buddy: { mode: '独处' } } },
        ...{ coat: { id: '融景', stored: true }, control: { mode: '自主活动', auto: true } },
        hints: { on: false, stored: true }
      }
      const others = { graphics: part, physics: part, record: part, mounts: new Map() }
      return settingsPanel(w, { slider, toggle, ...others }).markup()
    } finally {
      back()
    }
  }
  const full = render(gamePages),
    alone = render([]),
    said = '<p>以上页面与小院放在同一文件夹时可以打开。</p>',
    list = full.slice(full.indexOf('<div class="pages">'), full.indexOf(said) + said.length)
  assert.equal([...list.matchAll(/<a href=/g)].length, gamePages.length)
  for (const [title, href, note] of gamePages)
    assert.ok(
      list.includes(`<a href="${encodeURI(href)}" target="_blank"`) && list.includes(title + '</b>'),
      note
    )
  assert.equal(alone, full.replace(list, ''), '除了这一栏不该有别的变化')
  assert.doesNotMatch(alone, /class="pages"|同一文件夹/)
  for (const html of [full, alone]) assert.equal(html.split('data-panel="help">玩法说明</button>').length, 2)
})

// Every shadow point of everything left out is tried against the view.
test('被剔除的投影物，影子的任何一点都不在镜头里', () => {
  let seed = 11
  const r = (a, b) => a + (b - a) * ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const scene = new T.Scene(),
    walker = new T.Mesh(new T.BoxGeometry(2, 2, 2))
  walker.castShadow = true
  walker.position.set(900, 5, 0)
  scene.add(walker)
  for (let i = 0; i < 60; i++) {
    const m = new T.Mesh(new T.BoxGeometry(r(1, 30), r(1, 20), r(1, 30)))
    m.position.set(r(-110, 110), r(0, 25), r(-110, 110))
    m.rotation.y = r(0, 3)
    m.castShadow = i % 7 > 0
    scene.add(m)
  }
  const forest = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial(), 40)
  for (let i = 0; i < 40; i++)
    forest.setMatrixAt(i, new T.Matrix4().makeTranslation(r(-90, -60), r(0, 20), r(-90, -60)))
  forest.castShadow = true
  scene.add(forest)
  const sun = new T.DirectionalLight(),
    cull = shadeCull(scene, sun, [walker]),
    camera = new T.PerspectiveCamera(38, 0.45, 0.5, 700),
    v = new T.Vector3(),
    p = new T.Vector3()
  scene.updateMatrixWorld()
  const flags = () => scene.children.map(o => o.castShadow),
    before = flags()
  let gone = 0,
    tried = 0
  for (let view = 0; view < 60; view++) {
    camera.position.set(r(-60, 60), r(3, 40), r(-60, 60))
    camera.lookAt(camera.position.x + r(-1, 1), r(-10, 10), camera.position.z + r(-1, 1))
    camera.updateMatrixWorld()
    camera.updateProjectionMatrix()
    sun.position.set(r(-1, 1), r(0.25, 1), r(-1, 1)).normalize().multiplyScalar(90)
    const down = sun.position.clone().normalize().negate()
    gone += cull.apply([camera])
    assert.ok(walker.castShadow, '会走动的总要有影子')
    for (const o of scene.children) {
      if (o.castShadow || !before[scene.children.indexOf(o)]) continue
      const count = o.isInstancedMesh ? o.count : 1
      for (let k = 0; k < count; k++)
        for (const [x, y, z] of [0, 1, 2, 3, 4, 5, 6, 7].map(i => [i & 1, i & 2 ? 1 : 0, i & 4 ? 1 : 0])) {
          const { parameters: q } = o.geometry
          v.set((x - 0.5) * q.width, (y - 0.5) * q.height, (z - 0.5) * q.depth)
          if (o.isInstancedMesh) {
            const m = new T.Matrix4()
            o.getMatrixAt(k, m)
            v.applyMatrix4(m)
          }
          v.applyMatrix4(o.matrixWorld)
          for (let s = 0; s <= 24; s++) {
            p.copy(v).addScaledVector(down, (s / 24) * Math.max(0, (v.y + 14) / -down.y))
            p.project(camera)
            tried++
            assert.ok(
              Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || Math.abs(p.z) > 1,
              '第 ' + view + ' 个机位漏了影子'
            )
          }
        }
    }
    cull.restore()
    assert.deepEqual(flags(), before, '标志没有还原')
  }
  assert.ok(gone > 600 && tried > 1e5, '几乎没有剔除 ' + gone)
})
test('阴影与倒影轮流，强制重画、跳到远处和丢图时都补上，关掉的阴影不会被打开', () => {
  const pass = { autoUpdate: true },
    sun = { shadow: { map: {} } },
    seen = []
  const cull = { apply: () => seen.push('剔除'), restore: () => seen.push('还原') }
  const turns = new Turns({ shadowMap: pass }, sun, cull),
    at = new T.Vector3()
  const frame = force => {
    turns.next(at, force)
    let shade
    turns.paint([], () => (shade = pass.autoUpdate))
    assert.equal(pass.autoUpdate, true)
    return [shade, turns.pond]
  }
  assert.deepEqual(frame(), [true, true], '第一帧两样都要')
  for (let i = 0; i < 6; i++) assert.deepEqual(frame(), i % 2 ? [true, false] : [false, true])
  assert.deepEqual(frame(true), [true, true])
  at.x += 40
  assert.deepEqual(frame(), [true, true])
  sun.shadow.map = null
  assert.deepEqual(frame(), [true, true], '阴影图刚换过尺寸')
  assert.throws(() =>
    turns.paint([], () => {
      throw Error('绘制出错')
    })
  )
  assert.equal(pass.autoUpdate, true)
  pass.autoUpdate = false
  seen.length = 0
  for (let i = 0; i < 4; i++) {
    turns.next(at)
    turns.paint([], () => assert.equal(pass.autoUpdate, false))
  }
  assert.equal(pass.autoUpdate, false)
  assert.ok(!seen.includes('剔除'))
})
