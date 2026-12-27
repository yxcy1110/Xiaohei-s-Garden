import test from 'node:test'
import assert from 'node:assert/strict'
import { stage } from '#tests/support/geometry.mjs'
import { Weather } from '#game/world/systems/weather.mjs'
import { Orchard, hanging, loose } from '#game/world/seasons/orchard.mjs'
import { indoors, onRoof, overRim, support } from '#game/world/seasons/surface.mjs'
import { locales } from '#game/world/terrain/terrain.mjs'
import { Trail } from '#game/movement/path.mjs'
import { nearby } from '#game/movement/obstacles.mjs'
import { ahead, faceSpot, gap, heading } from '#game/life/targets.mjs'

const solid = stage(),
  trail = new Trail(solid),
  starts = locales.filter(p => p.id === 'farm' || p.id === 'field')

// A free patch behind the drying rack may be cut off from the yard. Walk
// to the feeding stance, then check the muzzle, not the centre of the cat.
function checkApproach(g, from, label) {
  const reach = 1.31,
    p = faceSpot({ ...from, trail }, g, reach)
  assert.ok(p, label + ' 没有能低头进食的朝向')
  const path = trail.find(from.x, from.z, p.x, p.z, undefined, p.y),
    end = path.at(-1) ?? from
  assert.ok(gap(end, p) < 0.27, label + ' 到不了进食位置')
  const yaw = heading(end, g),
    mouth = ahead(end, yaw, reach)
  assert.ok(gap(mouth, g) < g.r && Math.abs(mouth.y - g.y) < 0.27, label + ' 嘴够不到')
  for (let i = 1; i <= 10; i++) {
    const q = ahead(end, yaw, (i * reach) / 10)
    assert.ok(!indoors(q.x, q.z, q.y), label + ' 隔着墙')
    for (const [x, z, r] of nearby(solid, q.x, q.z))
      assert.ok(Math.hypot(q.x - x, q.z - z) > r + 0.16, label + ' 嘴和果子之间有障碍')
  }
}

function drop(seat, air, tick, label) {
  const orchard = new Orchard(),
    start = hanging(seat, air)
  if (tick) {
    orchard.n = tick
    orchard.next = seat
    orchard.due = 0
  }
  const shift = orchard.shiver(),
    f = orchard.drop(seat, air)
  for (const key of ['x', 'y', 'z']) assert.equal(f[key], start[key] + shift[key], label)
  for (let n = 0; n < 480 && !f.settled; n++) {
    const { x, y, z, hits } = f
    orchard.n++
    orchard.roll(f, solid)
    assert.ok(!f.gone && !indoors(f.x, f.z, f.y), label + ' 越界或进屋')
    assert.ok(Math.hypot(f.x - x, f.z - z) < 0.24 && Math.abs(f.y - y) < 0.4, label + ' 跳变')
    if (f.hits > hits) {
      const sound = orchard.sounds.at(-1)
      assert.equal(sound.tick, orchard.n, label)
      assert.ok(gap(sound, f) < 1e-6 && Math.abs(sound.y - (f.y - f.r)) < 1e-6, label + ' 碰撞位置')
    }
  }
  const low = f.y - f.r
  assert.ok(f.settled && f.hits >= 2, label + ' 未弹跳或未停稳')
  assert.ok(!onRoof(f.x, f.z, low) && !overRim(f.x, f.z), label + ' 停在瓦面或盆沿')
  assert.ok(Math.abs(low - support(f.x, f.z, low)) < 0.1, label + ' 悬空')
  const gifts = []
  orchard.publish(gifts)
  assert.ok(gifts[0]?.settled && gifts[0].id === f.id, label)
  return gifts[0]
}

test('22 颗落果从枝头连续弹落，院子和菜畦都能走到嘴够得到的位置', () => {
  assert.equal(loose.length, 22)
  assert.equal(starts.length, 2)
  const cases = [{}, { power: 0 }]
  for (let direction = 0; direction < 360; direction += 45) {
    cases.push({ power: 2.2, direction }, { preset: '山雨', power: 2.2, direction, tick: 357 })
  }
  for (const { tick = 0, ...options } of cases) {
    const air = new Weather({ preset: '金秋', season: '秋', ...options })
    for (let n = 0; n < tick * 2; n++) air.update()
    for (const seat of loose) {
      const label = '果位 ' + seat + ' ' + JSON.stringify(air.options),
        gift = drop(seat, air, tick, label)
      for (const p of starts) checkApproach(gift, p, label + ' 从' + p.name)
    }
  }
})

test('直接进入金秋时两颗果子分开停稳，碰动再读档仍沿原方向滚动', () => {
  const air = new Weather({ preset: '金秋', season: '秋' }),
    orchard = new Orchard()
  orchard.prime(air, solid)
  const [f, other] = orchard.fruit
  assert.ok(f.settled && other.settled && gap(f, other) > f.r + other.r)
  assert.deepEqual(orchard.sounds, [])
  const start = { ...f }
  orchard.nudge(f, { x: f.x, z: f.z - 0.8, y: f.y - f.r, speed: 2, vx: 0, vz: 2 })
  assert.ok(!f.settled && f.vz > 0)
  const saved = orchard.save(),
    copy = new Orchard()
  copy.restore(saved)
  for (let i = 0; i < 120 && !f.settled; i++) {
    orchard.tick(air, null, solid)
    copy.tick(air, null, solid)
  }
  assert.ok(f.settled && f.z > start.z && gap(f, start) < 1)
  assert.deepEqual(copy.save(), orchard.save())
})
