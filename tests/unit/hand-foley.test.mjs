// Cheaper drawing must not be heard. The fast units are held against the plain
// formulas they stand for, bit by bit, and the thread against its manners:
// steps first, what is missed next, rests in between, nothing in silence.
import test from 'node:test'
import assert from 'node:assert/strict'
import { opening, renderSound, sounds } from '#game/audio/catalog.mjs'
import { Bank } from '#game/audio/bank.mjs'
import { Queue } from '#game/audio/queue.mjs'
import { sound } from '#game/audio/sound.mjs'
import {
  RATE,
  Drift,
  Filter,
  Pink,
  breath,
  curve,
  dice,
  ease,
  grain,
  loudness,
  ring,
  seconds
} from '#game/audio/dsp.mjs'

const { PI, sin, cos, exp, min, max, sqrt } = Math
const everything = [...sounds].flatMap(([id, [n]]) => Array.from({ length: n }, (_, take) => id + take))

// ---- the formulas, written out ---------------------------------------------
function plainRing(out, at, f, decay, amp, { rise = 0, attack = 0.0006 } = {}) {
  const from = seconds(at),
    n = min(out.length - from, seconds(decay * 7 + attack))
  let phase = 0
  for (let i = 0; i < n; i++) {
    const t = i / RATE
    phase += (2 * PI * min(f * (1 + rise * t), RATE * 0.45)) / RATE
    out[from + i] += amp * sin(phase) * exp(-t / decay) * min(1, t / attack)
  }
}
function plainGrain(out, r, at, length, f, q, amp, skew = 0.3) {
  const from = seconds(at),
    n = min(out.length - from, seconds(length)),
    band = new Filter(f, q)
  for (let i = 0; i < n; i++) {
    const u = i / n,
      shape = u < skew ? sin((PI / 2) * (u / skew)) : cos((PI / 2) * ((u - skew) / (1 - skew))) ** 2
    out[from + i] += band.run(r() * 2 - 1) * shape * amp
  }
}
function plainPink(r) {
  let a = 0,
    b = 0,
    c = 0
  return () => {
    const w = r() * 2 - 1
    a = 0.99765 * a + w * 0.099046
    b = 0.963 * b + w * 0.2965164
    c = 0.57 * c + w * 1.0526913
    return (a + b + c + w * 0.1848) * 0.21
  }
}
function plainDrift(r, hz) {
  const k = 1 - exp((-PI * 2 * hz) / RATE)
  let a = 0,
    b = 0
  return () => {
    a += k * (r() * 2 - 1 - a)
    b += k * (a - b)
    return b * (1.1 / sqrt(k))
  }
}

test('余音、气泡和颗粒的快速算法与原公式逐位一致', () => {
  const r = dice(4711)
  // Something already sounds where the new parts are added.
  const bed = Float32Array.from({ length: seconds(0.9) }, () => r(-0.4, 0.4) * r() ** 6)
  const both = (name, fast, plain) => {
    const a = bed.slice(),
      b = bed.slice()
    fast(a)
    plain(b)
    assert.deepEqual(a, b, name)
  }
  for (let i = 0; i < 260; i++) {
    const args = [r(0.6), 60 * 200 ** r(), 0.001 * 90 ** r(), 10 ** r(-3, 0.3)],
      // Steady, bubbling up, cracking down, and through the ceiling of the pitch.
      more = [{}, { rise: r(0.5, 60) }, { rise: -2.2, attack: r(0.0003, 0.02) }, { rise: r(300, 900) }][i % 4]
    both(
      '余音 ' + [...args, JSON.stringify(more)],
      out => ring(out, ...args, more),
      out => plainRing(out, ...args, more)
    )
  }
  for (let i = 0; i < 160; i++) {
    const args = [r(0.6), i % 9 ? r(0.001, 0.05) : 0.3, r(300, 6800), r(0.45, 3), r(0.05, 1.3), r(0.08, 0.5)]
    both(
      '颗粒 ' + args,
      out => grain(out, dice(i), ...args),
      out => plainGrain(out, dice(i), ...args)
    )
  }
  // At the very end of the wave, with nothing left, and without strength.
  const edge = seconds(0.9) / RATE
  for (const args of [
    [edge - 0.001, 400, 0.05, 1],
    [edge, 400, 0.05, 1],
    [0.1, 400, 0.05, 0]
  ])
    both(
      '边界 ' + args,
      out => ring(out, ...args),
      out => plainRing(out, ...args)
    )
})
test('噪声、漂移、气息、曲线和响度保持原值，抽取随机数的顺序不变', () => {
  const a = dice(9),
    b = dice(9),
    pink = new Pink(a),
    drift = new Drift(a, 14),
    plain = [plainPink(b), plainDrift(b, 14)]
  for (let i = 0; i < 5000; i++) {
    assert.equal(pink.run(), plain[0]())
    assert.equal(drift.run(), plain[1]())
    assert.equal(a(2, 5), b(2, 5))
  }
  // Longer than one part, so it also crosses a pause.
  const wave = new Float32Array(seconds(1.3)),
    copy = wave.slice(),
    centre = t => 900 + 700 * t,
    level = t => 0.3 * exp(-t),
    source = plainPink(dice(31)),
    band = new Filter(1000, 0.9)
  breath(wave, dice(31), 0.05, 1.2, { centre, level, q: 0.9, air: 0.1 })
  for (let i = 0; i < seconds(1.2); i++) {
    if (i % 24 === 0) band.tune(centre(i / RATE))
    band.run(source())
    copy[seconds(0.05) + i] += (band.band + 0.1 * band.high) * level(i / RATE)
  }
  assert.deepEqual(wave, copy)

  const rows = [
      [0, 570],
      [0.18, 660],
      [0.4, 0],
      [1, 570.5]
    ],
    bend = curve(rows)
  for (const t of [0, 0.1, 0.5, 0.9, 1, 1.2, 0.3, 0.02, -0.1]) {
    const i = max(
      1,
      rows.findIndex(([at]) => t <= at)
    )
    const [p, x] = rows[t > 1 ? 2 : i - 1],
      [q, y] = rows[t > 1 ? 3 : i]
    assert.equal(bend(t), x + (y - x) * ease(p, q, t), '曲线 ' + t)
  }
  let best = 0
  for (let from = 0; from + 1280 <= wave.length; from += 640) {
    let sum = 0
    for (let i = from; i < from + 1280; i++) sum += wave[i] * wave[i]
    best = max(best, sum / 1280)
  }
  assert.equal(loudness(wave), sqrt(best))
})

// Taken from the waves before the drawing was made cheaper, all takes of a
// sound in one number. Whoever changes a recipe on purpose changes its number.
const prints = `
  步草 d51ad575 步石 cf1d106c 步土 95060e2a 步沙 e42b3785 步雪 e4aa40bd
  步水 f33fbbc7 落草 678bbc28 落石 e8acf845 落土 081a42a1 落沙 62c8216d
  落雪 26c359ec 落水 56bdc616 溪流 2b578989 应声 6f98608d 好奇 de958900
  开饭 ffb9c988 离地 15ebe0c9 受惊 57790475 嗅闻 790698c9 舔爪 f8f338ac
  哈欠 85070142 轻叹 06087b37 嘿咻 05ea483a 拨球 df5f0c75 弹球 9c95c102
  羽毛 c28f9d2c 纸团 5bfb5fe9 响豆 f736b24c 鱼干 37c226d6 咀嚼 62ace4ba
  舔水 1f75bab2 入水 548bf771 划水 e855d9c1 摇枝 09e786a0 落雪团 95e2d2d1
  抖水 7eca0f09 踏叶 574d390c 铜钱 8273c613 铜钱散 d33fdbe9 铜钱翻 408c6391
  铜钱叠 a9fc99d3 入洞 fe2d6349 出洞 39ebb702 船碰 5a9ea5ae 竹碰 c0eeaf2b
  椅响 a97748ba 冰裂 49a91369 果草 28e632f7 果石 d188e37d 果瓦 7247587d
  果水 4e2d735e 小跳 f71c688b 轻拍 55a73516 跌水 cb2d76c8 竹风 b8931fe6
  柳风 80074868 雨幕 e57fe942 瓦雨 ea91bce9 夜虫 9b087f69 山雀 4ecaa02d
  麻雀 42210080 画眉 f3083303 檐滴 27754055 呼噜 6d69d02d`
  .trim()
  .split(/\s+/)
const mix = (h, data) => {
  for (let i = 0; i < data.length; i++) h = Math.imul(h ^ data[i], 16777619)
  return h
}
const hex = h => (h >>> 0).toString(16).padStart(8, '0')
// Sines and powers differ in their last digit between engines, and so do the
// original waves. The numbers above belong to this one.
const probe = new Float64Array(3000)
for (let i = 0; i < 1000; i++) {
  probe[3 * i] = sin(i * 7.31)
  probe[3 * i + 1] = exp(-i / 97)
  probe[3 * i + 2] = (i / 1000) ** 1.3 + Math.tan(i / 700) + cos(i * 0.37) + Math.log(i + 0.5)
}
const engine = hex(mix(2166136261, new Uint32Array(probe.buffer)))
test(
  '整套声音与优化前的波形逐位一致',
  { skip: engine !== '9beb81c1' && '这个引擎的数学函数末位不同，指纹不适用，见逐位对照' },
  () => {
    assert.equal(prints.length, 2 * sounds.size)
    for (let k = 0; k < prints.length; k += 2) {
      let h = 2166136261
      for (let i = 0; i < sounds.get(prints[k])[0]; i++)
        h = mix(h, new Uint32Array(renderSound(prints[k], i).buffer))
      assert.equal(hex(h), prints[k + 1], prints[k])
    }
  }
)

test('排队先脚步和落地，再是等着听的，其余照旧，一份不多一份不少', () => {
  const queue = new Queue(),
    seen = []
  const take = n => {
    for (let i = 0; i < n; i++) seen.push(queue.next().join(''))
  }
  assert.ok(queue.list.slice(0, queue.soon).every(([id]) => opening.has(id)))
  assert.equal(new Set(queue.list.slice(0, queue.soon).map(([id]) => id)).size, 12)
  take(3)
  const steps = queue.soon
  queue.want('雨幕')
  queue.want('开饭')
  queue.want('雨幕')
  queue.want('步草')
  assert.equal(queue.soon, steps + 5)
  take(queue.soon)
  assert.deepEqual(seen.slice(-5), ['雨幕0', '开饭0', '开饭1', '开饭2', '开饭3'])
  take(1)
  assert.equal(seen.at(-1), '溪流0')
  queue.want('雨幕')
  assert.equal(queue.soon, 0)
  take(queue.list.length)
  assert.deepEqual(seen.toSorted(), everything.toSorted())
})

const replace = (t, key, value) => {
  const before = Object.getOwnPropertyDescriptor(globalThis, key)
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  t.after(() => {
    if (before) Object.defineProperty(globalThis, key, before)
    else delete globalThis[key]
  })
}

test('线程不等页面就先算脚步，干多久歇多久，被要求时插队，安静时停手', async t => {
  const seen = [],
    timers = new Map(),
    rests = []
  let count = 0,
    done = 0
  replace(t, 'self', { postMessage: data => (data.done ? done++ : seen.push(data.id + data.variant)) })
  replace(t, 'setTimeout', (f, ms = 0) => {
    timers.set(++count, f)
    rests.push(ms)
    return count
  })
  replace(t, 'clearTimeout', id => timers.delete(id))
  await import('#game/audio/render-job.mjs')
  const tick = () => {
    assert.equal(timers.size, 1, '同时只有一个待办')
    const [[id, f]] = timers
    timers.delete(id)
    f()
  }
  const tell = data => globalThis.self.onmessage({ data })
  assert.deepEqual([seen.length, timers.size], [0, 1])
  tick()
  const steps = everything.filter(name => opening.has(name.slice(0, -1)))
  assert.deepEqual(seen.slice(0, steps.length), steps)
  assert.ok(seen.length < everything.length, '一口气算完了')

  // Asked for: no waiting for the end of the rest.
  let before = seen.length
  tell({ want: '呼噜' })
  assert.equal(seen[before], '呼噜0')
  // Silence: no timer is left, and a wish is only written down.
  tell({ quiet: true })
  before = seen.length
  tell({ want: '檐滴' })
  assert.deepEqual([seen.length, timers.size], [before, 0])
  tell({ quiet: false })
  assert.equal(seen[before], '檐滴0')

  let turns = 0
  while (!done) {
    assert.ok(rests.at(-1) >= 8, '没有歇够 ' + rests.at(-1))
    assert.ok(++turns < 200)
    tick()
  }
  assert.deepEqual([done, timers.size], [1, 0])
  assert.deepEqual(seen.toSorted(), everything.toSorted())
})

const buffers = { createBuffer: () => ({ copyToChannel() {} }) }
test('缺哪个声音只向线程说一次，备齐或出错后不再打扰，备用路径安静时也不计算', async t => {
  const made = []
  replace(t, 'document', {
    querySelector: () => ({ textContent: '{"imports":{"x":"data:text/javascript;base64,"}}' }),
    getElementById: () => ({ textContent: '{"kitten/game/audio/render-job.mjs":[["x",[],""]]}' })
  })
  replace(
    t,
    'Worker',
    class {
      told = []
      gone = false
      constructor() {
        made.push(this)
      }
      postMessage(data) {
        assert.ok(!this.gone)
        this.told.push(data)
      }
      terminate() {
        this.gone = true
      }
    }
  )
  const bank = new Bank(buffers)
  bank.load()
  const [thread] = made
  assert.deepEqual(thread.told, [])
  assert.equal(
    bank.pick('雨幕', () => 0),
    null
  )
  bank.want('雨幕')
  bank.rest(true)
  bank.rest(true)
  bank.rest(false)
  assert.deepEqual(thread.told, [{ want: '雨幕' }, { quiet: true }, { quiet: false }])
  thread.onmessage({ data: { id: '雨幕', wave: new Float32Array(8) } })
  assert.ok(bank.pick('雨幕', () => 0))
  thread.onmessage({ data: { done: true } })
  await bank.ready
  assert.ok(thread.gone)
  bank.want('夜虫')
  bank.rest(true)
  assert.equal(thread.told.length, 3)

  // The thread fails half way: the page starts over and keeps nothing twice.
  const jobs = []
  replace(t, 'requestIdleCallback', f => jobs.push(f))
  const spare = new Bank(buffers)
  spare.load()
  made[1].onmessage({ data: { id: '步草', wave: new Float32Array(8) } })
  spare.want('呼噜')
  made[1].onerror()
  assert.deepEqual([made[1].gone, spare.source, spare.waves.size, spare.bytes], [true, 'page', 0, 0])
  const idle = () => {
    assert.equal(jobs.length, 1)
    jobs.shift()({ timeRemaining: () => 4 })
  }
  idle()
  spare.want('呼噜')
  spare.rest(true)
  const held = spare.bytes
  idle()
  assert.deepEqual([jobs.length, spare.bytes], [0, held], '安静时仍在计算')
  spare.rest(false)
  while (jobs.length) idle()
  await spare.ready
  const order = [...spare.waves.keys()]
  assert.ok(order.indexOf('呼噜') <= 13, '要听的没有提前 ' + order.indexOf('呼噜'))
  for (const [id, [n]] of sounds) assert.equal(spare.waves.get(id).length, n, id)
})

test('静音、切页、暂停都让合成停手，恢复后继续，从未出声就从不准备', t => {
  const loads = t.mock.method(Bank.prototype, 'load', () => {})
  const heard = {}
  // Any audio node: every property is a number, a parameter or another node.
  const node = () =>
    new Proxy(
      {},
      { get: (_, key) => (key === 'connect' ? to => to : { setTargetAtTime() {} }), set: () => true }
    )
  class Context {
    state = 'running'
    currentTime = 0
    createGain = node
    createDynamicsCompressor = node
    createDelay = node
    createBiquadFilter = node
    createStereoPanner = node
    async resume() {}
    async suspend() {}
  }
  const page = { hidden: false, hasFocus: () => true, addEventListener: (id, f) => (heard[id] = f) }
  replace(t, 'AudioContext', Context)
  replace(t, 'document', page)
  replace(t, 'navigator', { userActivation: { isActive: true } })
  replace(t, 'addEventListener', (id, f) => (heard[id] = f))
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const world = {},
    api = sound(world, false)
  api.set('on', false)
  heard.pointerdown({ isTrusted: true })
  page.hidden = true
  api.set('on', true)
  assert.equal(loads.mock.callCount(), 0)
  page.hidden = false
  heard.pointerdown({ isTrusted: true })
  assert.equal(loads.mock.callCount(), 1)
  const { bank } = api.graph
  const quiet = (name, off, on) => {
    assert.equal(bank.quiet, false, name + ' 之前')
    off()
    assert.equal(bank.quiet, true, name)
    on()
    assert.equal(bank.quiet, false, name + ' 之后')
  }
  quiet(
    '静音',
    () => api.set('on', false),
    () => api.set('on', true)
  )
  quiet(
    '总音量为零',
    () => api.set('master', 0),
    () => api.set('master', 80)
  )
  quiet(
    '失焦',
    () => heard.blur(),
    () => heard.focus()
  )
  quiet(
    '切页',
    () => {
      page.hidden = true
      heard.visibilitychange()
    },
    () => {
      page.hidden = false
      heard.visibilitychange()
    }
  )
  quiet(
    '暂停',
    () => {
      world.paused = true
      api.hear(0.016)
    },
    () => {
      world.paused = false
      api.set('master', 80)
    }
  )
  assert.equal(loads.mock.callCount(), 1)
})
