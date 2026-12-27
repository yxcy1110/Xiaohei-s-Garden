// The waves themselves, measured without a browser.
import test from 'node:test'
import assert from 'node:assert/strict'
import { looped, renderSound, sounds } from '#game/audio/catalog.mjs'
import { Bank } from '#game/audio/bank.mjs'
import { balance, groups } from '#game/audio/balance.mjs'
import { cries } from '#game/audio/cat-voice.mjs'
import { RATE, loudness, peakOf } from '#game/audio/dsp.mjs'

const all = [...sounds].flatMap(([id, [n]]) =>
  Array.from({ length: n }, (_, take) => ({ id, take, name: id + (take + 1), wave: renderSound(id, take) }))
)
const of = id => all.filter(a => a.id === id).map(a => a.wave)
const power = (wave, from, to) => {
  let s = 0
  for (let i = from; i < to; i++) s += wave[i] * wave[i]
  return s / (to - from)
}
const db = x => 10 * Math.log10(x)

test('每个声音都有调音台条目，没有空条目', () => {
  assert.deepEqual([...sounds.keys()].sort(), Object.keys(balance).sort())
  for (const [id, [group, level, gap, rank]] of Object.entries(balance)) {
    assert.ok(groups.includes(group) && level < 0 && gap >= 0 && [1, 2, 3].includes(rank), id)
  }
})
test('样本有限、不过载，电平统一，总量受控', () => {
  let bytes = 0
  for (const { name, id, wave } of all) {
    bytes += wave.byteLength
    let sum = 0
    for (const v of wave) sum += v
    assert.ok(Number.isFinite(sum), name + ' 出现非有限值')
    assert.ok(Math.abs(sum / wave.length) < 0.003, name + ' 直流偏移')
    assert.ok(peakOf(wave) <= 0.9201, name + ' 峰值 ' + peakOf(wave))
    const loud = loudness(wave)
    assert.ok(loud > 0.07 && loud < 0.1201, name + ' 响度 ' + loud)
    if (!looped.has(id)) assert.ok(wave.length < 1.7 * RATE, name + ' 过长')
  }
  assert.ok(bytes < 16.5 * 2 ** 20, '样本共 ' + (bytes / 2 ** 20).toFixed(1) + ' MB')
})
test('单声首尾归零，没有起止爆音', () => {
  for (const { name, id, wave } of all) {
    if (looped.has(id)) continue
    assert.ok(Math.abs(wave[0]) < 1e-4 && Math.abs(wave.at(-1)) < 1e-4, name)
    // The last two milliseconds are far below the body of the sound.
    assert.ok(power(wave, wave.length - 64, wave.length) < 1e-6, name + ' 尾部')
  }
})
test('循环首尾相接处和别处一样平顺', () => {
  for (const { name, id, wave } of all) {
    if (!looped.has(id)) continue
    const steps = Float32Array.from(wave, (v, i) => Math.abs(v - wave[(i + 1) % wave.length]))
    const seam = steps[wave.length - 1],
      usual = steps.slice().sort()[Math.floor(wave.length * 0.9995)]
    assert.ok(seam <= usual, name + ' 接缝跳变 ' + seam + ' / ' + usual)
    if (id === '夜虫') continue // mostly gaps, level is meaningless there
    const w = RATE * 0.4,
      whole = db(power(wave, 0, wave.length)),
      edge = db((power(wave, 0, w) + power(wave, wave.length - w, wave.length)) / 2)
    assert.ok(Math.abs(edge - whole) < 7, name + ' 接缝能量差 ' + (edge - whole))
  }
})
test('同名同序号的样本逐点相同，变体互不相同', () => {
  for (const id of ['开饭', '步草', '铜钱散', '呼噜']) assert.deepEqual(renderSound(id, 0), of(id)[0], id)
  for (const [id, [n]] of sounds)
    if (n > 1) assert.notDeepEqual(of(id)[0].slice(0, 4000), of(id)[1].slice(0, 4000), id)
})

test('线程不可用且空闲时间不足一毫秒时，分段生成仍逐点一致', async t => {
  const jobs = []
  const old = Object.getOwnPropertyDescriptor(globalThis, 'requestIdleCallback')
  Object.defineProperty(globalThis, 'requestIdleCallback', {
    configurable: true,
    value: (fn, options) => {
      assert.ok(options.timeout > 0)
      jobs.push(fn)
    }
  })
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'requestIdleCallback', old)
    else delete globalThis.requestIdleCallback
  })
  let calls = 0
  const bank = new Bank({
    createBuffer: () => ({
      at: calls,
      copyToChannel(wave) {
        this.wave = wave
      }
    })
  })
  // The offline worker bundle is absent in Node. Alternate timeouts and tiny idle slots.
  bank.load()
  assert.equal(bank.source, 'page')
  while (jobs.length) {
    assert.equal(jobs.length, 1)
    assert.ok(++calls < 4096, '声音任务未能推进')
    const didTimeout = calls % 2 === 0
    jobs.shift()({ didTimeout, timeRemaining: () => (didTimeout ? 0 : 0.5) })
  }
  await bank.ready
  const long = new Set(['溪流', '跌水', '柳风', '铜钱散'])
  let previous = 0
  for (const { id, name, take, wave } of all) {
    const copy = bank.waves.get(id)[take]
    assert.deepEqual(copy.wave, wave, name)
    if (long.has(id)) assert.ok(copy.at > previous + 1, name + ' 应让出主线程')
    previous = copy.at
  }
  assert.equal(
    bank.bytes,
    all.reduce((sum, a) => sum + a.wave.byteLength, 0)
  )
})

// Share of one harmonic in a window around the loudest place.
function harmonics(wave, f0, count) {
  const n = 1600
  let at = 0,
    best = 0
  for (let i = 0; i + n < wave.length; i += 200) {
    const p = power(wave, i, i + n)
    if (p > best) [best, at] = [p, i]
  }
  const line = f => {
    let a = 0,
      b = 0
    for (let i = 0; i < n; i++) {
      const h = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n),
        t = (2 * Math.PI * f * i) / RATE
      a += wave[at + i] * h * Math.cos(t)
      b += wave[at + i] * h * Math.sin(t)
    }
    return (8 * (a * a + b * b)) / (n * n)
  }
  return { at, total: best, rows: Array.from({ length: count }, (_, k) => line(f0 * (k + 1))) }
}
function pitchAt(wave, at) {
  let best = 0,
    f = 0
  for (let lag = Math.floor(RATE / 1100); lag < RATE / 230; lag++) {
    let s = 0,
      e = 0
    for (let i = at; i < at + 1100; i++) {
      s += wave[i] * wave[i + lag]
      e += wave[i + lag] ** 2
    }
    const c = s / Math.sqrt(e + 1e-9) / lag ** 0.12
    if (c > best) [best, f] = [c, RATE / lag]
  }
  return f
}
test('猫声不是单一纯音，音高落在公开的猫叫范围内', () => {
  for (const id of ['开饭', '好奇', '应声', '离地'])
    of(id).forEach((wave, i) => {
      const { at } = harmonics(wave, 500, 1),
        f0 = pitchAt(wave, at),
        { rows, total } = harmonics(wave, f0, 2)
      const share = rows[0] / total
      assert.ok(f0 > 221 && f0 < 1185, id + (i + 1) + ' 音高 ' + f0)
      assert.ok(share < 0.72, id + (i + 1) + ' 基频占比 ' + share.toFixed(2))
    })
})
test('同一种叫声有不同长短和走向', () => {
  for (const id of ['开饭', '好奇']) {
    const { takes } = cries[id],
      lengths = takes.map(t => t.length),
      ends = takes.map(t => Math.sign(t.pitch.at(-1)[1] - t.pitch[0][1]))
    assert.ok(Math.max(...lengths) > 1.8 * Math.min(...lengths), id)
    assert.ok(ends.includes(1) && ends.includes(-1), id + ' 走向雷同')
  }
})
test('水声是细碎水流，既不咕噜冒泡也不是平铺噪声', () => {
  for (const id of ['溪流', '跌水']) {
    const [wave] = of(id),
      n = 512,
      peaks = [],
      levels = []
    for (let at = 0; at + n < wave.length; at += n * 3) {
      // Tones from 300 to 2500 Hz against the middle of their neighbourhood.
      const zone = []
      for (let k = 5; k < 40; k++) {
        let a = 0,
          b = 0
        for (let i = 0; i < n; i++) {
          const h = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n),
            p = (2 * Math.PI * k * i) / n
          a += wave[at + i] * h * Math.cos(p)
          b += wave[at + i] * h * Math.sin(p)
        }
        zone.push(a * a + b * b)
      }
      const top = Math.max(...zone)
      peaks.push(db(top / zone.sort((a, b) => a - b)[17]))
    }
    for (let at = 0; at + 800 < wave.length; at += 800) levels.push(Math.sqrt(power(wave, at, at + 800)))
    peaks.sort((a, b) => a - b)
    const middle = peaks[peaks.length >> 1],
      mean = levels.reduce((a, b) => a + b) / levels.length,
      sway = Math.sqrt(levels.reduce((a, b) => a + (b - mean) ** 2, 0) / levels.length) / mean
    assert.ok(middle < 14, id + ' 单音突出 ' + middle.toFixed(1) + ' dB')
    assert.ok(sway > 0.1, id + ' 起伏 ' + sway.toFixed(3))
  }
})
test('呼噜是每秒二十多次的轻颤，不是持续嗡鸣', () => {
  const [wave] = of('呼噜'),
    hop = 64,
    env = Array.from({ length: Math.floor(wave.length / hop) }, (_, i) =>
      Math.sqrt(power(wave, i * hop, (i + 1) * hop))
    ),
    mean = env.reduce((a, b) => a + b) / env.length
  let best = 0,
    rate = 0
  for (let f = 15; f <= 45; f += 0.25) {
    let a = 0,
      b = 0
    env.forEach((v, i) => {
      const t = (2 * Math.PI * f * i * hop) / RATE
      a += (v - mean) * Math.cos(t)
      b += (v - mean) * Math.sin(t)
    })
    if (a * a + b * b > best) [best, rate] = [a * a + b * b, f]
  }
  assert.ok(rate > 22 && rate < 32, '颤动 ' + rate + ' Hz')
})
