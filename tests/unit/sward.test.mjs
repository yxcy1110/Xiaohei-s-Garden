import assert from 'node:assert/strict'
import test from 'node:test'
import { density, growth, layers, outer, share, sorted, swardZones } from '#game/world/plants/sward-rings.mjs'
import { meadowLight } from '#game/world/lighting/meadow-light.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { Weather } from '#game/world/systems/weather.mjs'

const lenses = [8, 12, 20, 29, 36, 49, 70, 94]
const step = 0.1 * K

test('草层只向近处累加，密度没有环状台阶', () => {
  for (const lens of lenses)
    for (const quality of [0.47, 0.75, 1]) {
      const z = swardZones(lens, quality)
      let last = density(z, 0),
        jump = 0
      for (let d = step; d < 30 * K; d += step) {
        const now = density(z, d)
        assert(now <= last + 1e-9, '离猫越远密度不应回升')
        jump = Math.max(jump, last - now)
        last = now
      }
      assert(last >= 1)
      // 旧方案在一条边界内整层互换；现在 0.1 个母模单位内最多换掉总密度的 8%
      assert(jump / density(z, 0) < 0.08, lens + ' / ' + quality + ' 台阶 ' + jump)
    }
})
test('拉远时近层的生长带更宽，单株变化更慢', () => {
  const width = z => (z.near[1] - z.near[0]) / z.near[1]
  assert(width(swardZones(50)) > 0.7 && width(swardZones(50)) > 1.4 * width(swardZones(12)))
  assert(growth >= 0.25)
})
test('预算和画质只收近层，远坡始终覆盖整座小院', () => {
  for (const lens of lenses)
    for (const quality of [0.47, 1]) {
      const low = swardZones(lens, quality, 0.62),
        high = swardZones(lens, quality, 1.35)
      assert(low.near[1] < high.near[1] && low.mid[1] < high.mid[1])
      assert.deepEqual(low.whole, high.whole)
      // 小猫走到院边，也能看到对面的草。园子最大半径约 135 个渲染单位。
      assert(low.whole[0] > 130 && outer(low.whole) > 200)
      assert.deepEqual(swardZones(lens, quality, 9), high)
    }
  assert.equal(share([2, 4], 1), 1)
  assert.equal(share([2, 4], 5), 0)
  assert.equal(layers.length, 3)
})
test('分块由近到远排列，不遗漏不重复', () => {
  const tiles = []
  for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) tiles.push({ x: i, z: j })
  const order = sorted(tiles)
  for (const a of [0, 1.1, 2.7, -2.2, Math.PI]) {
    const rows = order(Math.cos(a), Math.sin(a))
    assert.equal(new Set(rows).size, tiles.length)
    const depth = p => p.x * Math.cos(a) + p.z * Math.sin(a)
    assert(depth(rows[0]) < depth(rows.at(-1)) - 5)
  }
})
test('草浪花纹不绕世界原点旋转累计漂移', () => {
  // 先证明这种写法为何不行：漂移 15 分钟后，风向的微小摆动会甩出极快的横扫。
  const air = new Weather()
  for (let i = 0; i < 900 * 120; i++) air.update()
  let sweep = 0,
    travel = 0
  for (let i = 0; i < 480; i++) {
    const across = () => air.driftX * air.windZ - air.driftZ * air.windX
    const a = across(),
      x = air.driftX,
      z = air.driftZ
    air.update()
    sweep = Math.max(sweep, Math.abs(across() - a))
    travel = Math.max(travel, Math.hypot(air.driftX - x, air.driftZ - z))
  }
  assert(sweep > 8 * travel)
  // 因此风锋只取自 windStrength，自身既不读漂移也不按风向转坐标。
  const code = meadowLight.replace(/\/\/.*$/gm, '')
  assert(code.includes('windStrength('))
  assert(!code.includes('airDrift') && !/groundWind\.[xy]/.test(code))
})

test('细层随镜头连续退出，全景从猫脚到另一岸用同一片物理草', () => {
  for (const budget of [0.62, 1, 1.35]) {
    let last = 1
    for (let distance = 4; distance < 55; distance += 0.2) {
      const z = swardZones(distance, 1, budget)
      assert.ok(z.detail <= last && last - z.detail < 0.025)
      last = z.detail
    }
    const close = swardZones(10, 1, budget),
      far = swardZones(55, 1, budget)
    assert.ok(density(close, 0) > 2)
    assert.equal(far.detail, 0)
    assert.equal(density(far, 0), 1)
    assert.equal(density(far, 15 * K), density(far, 0))
  }
})

test('远处的玩具和另一头的墨门不会把本地压痕擦掉', async () => {
  const { TurfField, turfSpan } = await import('#game/world/systems/turf-field.mjs')
  const field = new TurfField()
  for (const dx of [-3.5, 4.25]) {
    const x = 32.125,
      z = -2.85
    field.reset()
    field.center(x, z)
    field.stamp(x + dx, z, 0.65, 1, 0, 0)
    field.stamp(x + dx - Math.sign(dx) * turfSpan, z, 2.27, 1, 0, 0)
    field.advance(x, z)
    assert.ok(field.read(x + dx, z)[2] > 0.15)
    assert.equal(field.read(x + dx - Math.sign(dx) * turfSpan, z)[2], 0)
    for (let n = 0; n < 180; n++) field.advance(x, z)
    assert.equal(field.n, 0)
  }
})
