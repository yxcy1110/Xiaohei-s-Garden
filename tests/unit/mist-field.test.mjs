import test from 'node:test'
import assert from 'node:assert/strict'
import { MistField, mistPitch, mistSize } from '#game/world/systems/mist-field.mjs'
import { Weather } from '#game/world/systems/weather.mjs'
import { equalArray } from '#tests/support/equal-array.mjs'

const calm = new Weather({ preset: '晨雾', power: 0, direction: 0, cycle: false })
const breeze = new Weather({ preset: '晨雾', power: 0.8, direction: 0, cycle: false })
// One second of walking is 60 stirs and 30 steps, as in environment.mjs.
function walk(mist, air, { from = [0, 0], v = [1.4, 0], seconds = 1 }) {
  let [x, z] = from
  for (let i = 0; i < seconds * 60; i++) {
    x += v[0] / 60
    z += v[1] / 60
    mist.center(x, z)
    mist.stir(x, z, 0.62, v[0], v[1])
    if (i % 2) mist.advance(air)
  }
  return [x, z]
}
const wait = (mist, air, seconds) => {
  for (let i = 0; i < seconds * 30; i++) mist.advance(air)
}
const total = mist => mist.gap.reduce((a, b) => a + Math.max(0, b), 0)

test('走过的地方留下开口，两侧堆起，尾部先合拢，静置后完全回填', () => {
  const mist = new MistField()
  const [x, z] = walk(mist, calm, { seconds: 3 })
  assert.ok(mist.read(x, z).gap > 0.5, '身体所在处没有推开')
  assert.ok(mist.read(x - 1.2, z).gap > 0.3, '身后没有轨迹')
  // The path is long, not a disc that follows the body.
  assert.ok(mist.read(x - 2.6, z).gap > 0.15)
  assert.ok(Math.abs(mist.read(x - 1.2, z + 3).gap) < 0.05)
  const side = Math.min(...[0.7, 0.85, 1, 1.15, 1.3].map(d => mist.read(x + 0.3, z + d).gap))
  assert.ok(side < -0.02, '侧前方没有堆起')
  assert.ok(mist.read(x - 3, z).gap < mist.read(x - 1, z).gap, '尾部应当更早合拢')
  const before = total(mist)
  wait(mist, calm, 2)
  assert.ok(total(mist) < before * 0.75)
  wait(mist, calm, 40)
  assert.equal(mist.live, false)
  assert.equal(total(mist), 0)
  assert.ok(mist.data.every((v, i) => v === (i % 4 === 3 ? 0 : 128)))
})
test('坐着只留浅浅一圈，快跑推得更开，风把轨迹带向下风', () => {
  const still = new MistField(),
    run = new MistField(),
    blown = new MistField()
  walk(still, calm, { v: [0, 0], seconds: 0.5 })
  walk(run, calm, { v: [5, 0], seconds: 0.5 })
  assert.ok(total(run) > 2 * total(still))
  walk(blown, breeze, { v: [0, 1.4], seconds: 2 })
  const centre = m => {
    let a = 0,
      b = 0
    for (let i = -20; i <= 20; i++) {
      const g = Math.max(0, m.read(i * mistPitch, 1).gap)
      a += g * i * mistPitch
      b += g
    }
    return a / b
  }
  const at = centre(blown)
  wait(blown, breeze, 2)
  assert.ok(centre(blown) > at + 0.1, '没有顺风移动')
})
test('空气绕着身体流过，每次投影后散度剩下不到三成', () => {
  const slot = (i, j) => (i & (mistSize - 1)) + mistSize * (j & (mistSize - 1))
  const divergence = ({ u, v }, [i0, i1, j0, j1]) => {
    let sum = 0
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++)
        sum += (u[slot(i + 1, j)] - u[slot(i - 1, j)] + v[slot(i, j + 1)] - v[slot(i, j - 1)]) ** 2
    return Math.sqrt(sum)
  }
  for (const speed of [1.6, 6.5]) {
    const mist = new MistField(),
      left = []
    const settle = mist.settle.bind(mist)
    mist.settle = box => {
      const before = divergence(mist, box)
      settle(box)
      left.push(divergence(mist, box) / before)
    }
    for (let i = 0; i < 90; i++) {
      const x = (i * speed) / 60
      mist.center(x, 0)
      mist.stir(x, 0, 1, speed, 0, 1)
      if (i % 2) mist.advance(breeze)
    }
    assert.equal(left.length, 45)
    assert.ok(Math.max(...left) < 0.3, speed + ' ' + Math.max(...left))
  }
})
test('数值有界，窗口移动时不串到另一侧', () => {
  const mist = new MistField()
  let p = [0, 0]
  for (const v of [
    [6.5, 0],
    [-6.5, 2],
    [0, -6.5],
    [4, 4]
  ])
    p = walk(mist, breeze, { from: p, v, seconds: 2.2 })
  for (const k of ['gap', 'u', 'v', 'sx', 'sz'])
    assert.ok(
      mist[k].every(v => Number.isFinite(v) && Math.abs(v) < 8),
      k
    )
  assert.ok(mist.gap.every(v => v <= 1 && v >= -0.7))
  // Behind the window everything is calm again.
  const far = mistSize * mistPitch
  assert.equal(mist.read(p[0] + far, p[1]).gap, 0)
  mist.center(p[0] + 60, p[1])
  assert.ok(mist.gap.every(v => v === 0) && !mist.live)
})
test('推开后不等下一步就写进贴图，此刻存档恢复的画面相同', () => {
  const mist = new MistField(),
    other = new MistField()
  mist.center(0, 0)
  for (let i = 0; i < 40; i++) {
    mist.stir(i * 0.02, 0, 0.8, 1.6, 0.2, 1)
    if (i % 2) mist.advance({ wind: 0.4, windX: 1, windZ: 0 })
  }
  mist.stir(0.9, 0, 0.8, 1.6, 0.2, 1)
  other.restore(structuredClone(mist.save()))
  equalArray(other.data, mist.data, '推开雾后立即存取的贴图')
})
test('书签逐位还原，相同步骤得到相同的雾', () => {
  const a = new MistField(),
    b = new MistField(),
    c = new MistField()
  const p = walk(a, breeze, { seconds: 2 })
  walk(b, breeze, { seconds: 2 })
  equalArray(a.gap, b.gap, '相同步骤的雾场空隙')
  const saved = a.save()
  assert.ok(saved.cells.length < 7 * mistSize * mistSize * 0.5, '书签应当稀疏')
  c.restore(structuredClone(saved))
  equalArray(c.data, a.data, '恢复书签后的雾贴图')
  for (const m of [a, c]) {
    walk(m, breeze, { from: p, v: [-1, 1.5], seconds: 1.5 })
    wait(m, breeze, 1)
  }
  for (const k of ['gap', 'u', 'v', 'sx', 'sz', 'p']) equalArray(a[k], c[k], k)
  // Recordings and bookmarks made before there was any fog.
  c.restore(undefined)
  assert.ok(!c.live && c.gap.every(v => v === 0))
  assert.ok(c.save().cells === null, '没有雾时不应保存网格数据')
})
