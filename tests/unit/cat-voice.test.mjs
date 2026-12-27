// The kitten's calls as shapes in time: does the mouth really open and close,
// is the tone soft, does the throat tremble instead of rattle.
import test from 'node:test'
import assert from 'node:assert/strict'
import { cries, cry } from '#game/audio/cat-voice.mjs'
import { Tract, mouths } from '#game/audio/throat.mjs'
import { renderSound, sounds } from '#game/audio/catalog.mjs'
import { RATE, loudness, peakOf } from '#game/audio/dsp.mjs'

const calls = ['开饭', '应声', '好奇', '离地', '受惊', '哈欠'],
  voiced = ['开饭', '应声', '好奇', '离地'],
  size = 1024
const all = calls.flatMap(id =>
  Array.from({ length: sounds.get(id)[0] }, (_, i) => ({ id, name: id + (i + 1), wave: renderSound(id, i) }))
)
const db = x => 10 * Math.log10(x + 1e-15)
const cosines = Float64Array.from({ length: size }, (_, i) => Math.cos((2 * Math.PI * i) / size))

// Power of the lines k * 31.25 Hz around one place, up to the given line.
function lines(wave, at, count, width = 640) {
  const out = new Float64Array(count),
    from = at - width / 2,
    piece = Float64Array.from(
      { length: width },
      (_, i) => (wave[from + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / width))
    )
  for (let k = 3; k < count; k++) {
    let a = 0,
      b = 0
    for (let i = 0; i < width; i++) {
      a += piece[i] * cosines[(i * k) % size]
      b += piece[i] * cosines[(i * k + size / 4) % size]
    }
    out[k] = a * a + b * b
  }
  return out
}
// Every 20 ms while the call is louder than its peak minus 22 dB: level, the
// middle of its spectrum below 5 kHz and how much lies above 3 kHz.
function track(wave) {
  const rows = []
  for (let at = 160; at < wave.length; at += 640) {
    const p = lines(wave, at, 320)
    let sum = 0,
      low = 0,
      turn = 0,
      high = 0
    p.forEach((v, k) => {
      sum += v
      if (k < 160) {
        low += v
        turn += v * k
      }
      if (k >= 96) high += v
    })
    rows.push({ level: db(sum), sum, high, centre: ((turn / (low || 1)) * RATE) / size })
  }
  const top = Math.max(...rows.map(r => r.level))
  return rows.slice(
    rows.findIndex(r => r.level > top - 22),
    rows.findLastIndex(r => r.level > top - 22) + 1
  )
}
const mean = (rows, key) => rows.reduce((s, r) => s + r[key], 0) / rows.length

test('口型的共鸣依次升高，张嘴落在幼猫实测范围', () => {
  const first = {}
  for (const [id, radii] of Object.entries(mouths)) {
    const tract = new Tract(),
      wave = new Float32Array(size)
    tract.shape(radii, 32)
    for (let i = 0; i < size; i++) wave[i] = tract.run(i ? 0 : 1, 0.7)
    // Undo the lift of the open air to see the pipe alone.
    let best = 0
    for (let k = 14; k < 100; k++) {
      let a = 0,
        b = 0
      for (let i = 0; i < size; i++) {
        a += wave[i] * cosines[(i * k) % size]
        b += wave[i] * cosines[(i * k + size / 4) % size]
      }
      const g = (a * a + b * b) / Math.sin((Math.PI * k) / size) ** 2
      if (g > best) [best, first[id]] = [g, (k * RATE) / size]
    }
  }
  const { m, u, o, e, a } = first
  assert.ok(m < u && u < o && o < e && e < a, JSON.stringify(first))
  assert.ok(m < 1100 && a > 1900 && a < 2650, JSON.stringify(first))
})
test('开饭和应声从闭嘴张开再收圆，亮度不会整段铺满', () => {
  for (const { id, name, wave } of all) {
    if (id !== '开饭' && id !== '应声') continue
    const rows = track(wave),
      n = rows.length,
      start = mean(rows.slice(0, Math.max(1, Math.round(n * 0.15))), 'centre'),
      end = mean(rows.slice(-Math.max(1, Math.round(n * 0.15))), 'centre'),
      top = Math.max(...rows.map(r => r.centre)),
      at = rows.findIndex(r => r.centre === top) / (n - 1),
      need = id === '开饭' ? 1.4 : 1.15
    assert.ok(top > need * start, `${name} 起头 ${start.toFixed()} 最亮 ${top.toFixed()}`)
    assert.ok(top > need * end, `${name} 收口 ${end.toFixed()} 最亮 ${top.toFixed()}`)
    assert.ok(at > 0.2 && at < 0.85, `${name} 最亮在 ${at.toFixed(2)}`)
  }
})
test('叫声柔和，三千赫以上只占少量', () => {
  for (const { id, name, wave } of all) {
    if (!voiced.includes(id)) continue
    const rows = track(wave),
      share = rows.reduce((s, r) => s + r.high, 0) / rows.reduce((s, r) => s + r.sum, 0)
    // Too little would be a hum behind a door, too much is a horn.
    assert.ok(db(share) < -11 && db(share) > -27, `${name} 高频 ${db(share).toFixed(1)} dB`)
  }
})
test('换任何种子都不会变成单音哨声', () => {
  const n = 1600
  for (const id of voiced)
    cries[id].takes.forEach((_, take) => {
      for (const seed of [11, 4021, 90210]) {
        const wave = cry(id, seed, take)
        let at = 0,
          best = 0
        for (let i = 0; i + n < wave.length; i += 400) {
          let s = 0
          for (let k = i; k < i + n; k++) s += wave[k] ** 2
          if (s > best) [best, at] = [s, i]
        }
        // Strongest narrow line against everything in the same window.
        const p = lines(wave, at + n / 2, 320, n)
        let sum = 0,
          line = 0
        for (let k = 3; k < 320; k++) {
          sum += p[k]
          line = Math.max(line, p[k - 1] + p[k] + (p[k + 1] ?? 0))
        }
        assert.ok(line / sum < 0.8, `${id}${take + 1} 种子 ${seed} 单音 ${(line / sum).toFixed(2)}`)
        assert.ok(peakOf(wave) <= 0.9201 && loudness(wave) > 0.07, id + ' 电平')
      }
    })
})
test('好奇的喉颤每秒二十多次，起伏柔和不断开', () => {
  for (const take of [0, 1, 2]) {
    const wave = renderSound('好奇', take),
      hop = 128,
      env = Array.from({ length: Math.floor(wave.length / hop) - 2 }, (_, i) => {
        let s = 0
        for (let k = i * hop; k < (i + 3) * hop; k++) s += wave[k] ** 2
        return Math.sqrt(s)
      }),
      dips = []
    // Valleys of the trembling part, each against the lower of its two hills.
    for (let i = 8; i < env.length * 0.45; i++) {
      if (!(env[i] < env[i - 1] && env[i] <= env[i + 1])) continue
      const left = Math.max(...env.slice(Math.max(0, i - 6), i)),
        right = Math.max(...env.slice(i + 1, i + 7)),
        depth = env[i] / Math.min(left, right)
      if (depth < 0.95) dips.push([i, depth])
    }
    assert.ok(dips.length >= 2, `好奇${take + 1} 颤动 ${dips.length} 次`)
    for (const [, depth] of dips) assert.ok(depth > 0.3, `好奇${take + 1} 断开 ${depth.toFixed(2)}`)
    const every = ((dips.at(-1)[0] - dips[0][0]) * hop) / RATE / (dips.length - 1)
    assert.ok(every > 0.03 && every < 0.055, `好奇${take + 1} 间隔 ${every.toFixed(3)} 秒`)
  }
})
test('受惊是轻轻倒吸一口气，不像喷嚏也不拖人声', () => {
  for (const { id, name, wave } of all) {
    if (id !== '受惊') continue
    const hop = 160,
      env = Array.from({ length: Math.floor(wave.length / hop) - 1 }, (_, i) => {
        let s = 0
        for (let k = i * hop; k < (i + 2) * hop; k++) s += wave[k] ** 2
        return Math.sqrt(s / hop / 2)
      }),
      // The pause between the drawn breath and what follows.
      rest = env.slice(12, 40).indexOf(Math.min(...env.slice(12, 40))) + 12,
      drawn = Math.max(...env.slice(0, rest)),
      tail = Math.max(...env.slice(rest)),
      last = env.findLastIndex(v => v > tail * 0.1)
    assert.ok(peakOf(wave) < 0.3, `${name} 峰值 ${peakOf(wave).toFixed(2)}`)
    assert.ok(drawn < 0.08 && drawn > 0.035, `${name} 吸气 ${drawn.toFixed(3)}`)
    assert.ok(env[1] < drawn * 0.5, `${name} 起峰太陡`)
    assert.ok(((last - rest) * hop) / RATE < 0.24, `${name} 尾音过长`)
  }
})
test('嘴形滑动时没有台阶声', () => {
  const tract = new Tract(),
    n = 6400,
    wave = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    if (i % 32 === 0)
      tract.shape(
        mouths.m.map((v, k) => v + (mouths.a[k] - v) * (0.5 - 0.5 * Math.cos((Math.PI * (i + 32)) / n))),
        32
      )
    wave[i] = tract.run(Math.sin((2 * Math.PI * 500 * i) / RATE), 0.7)
  }
  // Steps every 32 samples would repeat the tone at 1000 Hz distance.
  const p = lines(wave, n / 2, 240, 4096),
    tone = p[16]
  for (const k of [48, 80, 112, 144, 176])
    assert.ok(db(p[k] / tone) < -62, `${k * 31.25} Hz ${db(p[k] / tone).toFixed(1)} dB`)
})
