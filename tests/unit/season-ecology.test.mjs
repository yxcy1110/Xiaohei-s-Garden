import test from 'node:test'
import assert from 'node:assert/strict'
import { Weather } from '#game/world/systems/weather.mjs'
import { Environment } from '#game/world/environment.mjs'
import { landUniforms } from '#game/world/lighting/landscape-shader.mjs'
import { earth } from '#game/world/terrain/land.mjs'
import { fruitTree } from '#game/world/trees/willow-fruit.mjs'
import { seats, treeBase } from '#game/world/trees/fruit-seats.mjs'
import { Canopy } from '#game/world/trees/canopy.mjs'
import { Seasons } from '#game/world/seasons/seasons.mjs'
import { LeafFall, F, stride, modes, leafCount } from '#game/world/seasons/leaf-fall.mjs'
import { Orchard, loose, hanging, mostLying } from '#game/world/seasons/orchard.mjs'
import { IceField, lieMap, thickness, nx, nz, x0, z0, pitch } from '#game/world/seasons/ice-field.mjs'
import {
  K,
  water,
  height,
  support,
  onRoof,
  indoors,
  overRim,
  boatAt,
  cushion
} from '#game/world/seasons/surface.mjs'

const autumn = { preset: '金秋', season: '秋' },
  winter = { preset: '晴夏', season: '冬' },
  snowy = { preset: '初雪', season: '冬' }
const sky = o => {
  const air = new Weather()
  air.change(o, true)
  return air
}
// What seasons.mjs reads of the kitten and its environment.
const cat = (x, z) => ({
  g: { o: { x: x / K, y: height(x / K, z / K), z: z / K } },
  s: { body: { h: 0 } },
  st: { yaw: 0, p: {} },
  d: { solid: [] },
  environment: { life: { q: {} } }
})
// Two weather ticks for one step, as in environment.mjs.
const play = (seasons, k, air, n, move) => {
  for (let i = 0; i < n; i++) {
    air.update()
    air.update()
    if (move) {
      move(k.g.o, i)
      k.g.o.y = height(k.g.o.x, k.g.o.z, k.g.o.y)
    }
    seasons.tick(k, air)
  }
}
const straight = speed => o => (o.x -= speed / 60)
const lying = (fall, x, z, r) => {
  const out = []
  for (let i = 0; i < leafCount; i++) {
    const j = i * stride
    if (fall.mode[i] === modes.ground && Math.hypot(fall.s[j] - x, fall.s[j + 2] - z) < r)
      out.push([i, fall.s[j], fall.s[j + 1], fall.s[j + 2]])
  }
  return out
}

test('果位表与果树网格逐项相同，掉落从枝头那一颗的位置开始', () => {
  const { u } = landUniforms(new Environment())
  const { seat, look } = fruitTree(u, earth).meshes.find(m => m.name === '果树 · 果').geometry.attributes
  assert.equal(seats.length, look.count)
  seats.forEach((row, i) => {
    const mesh = [seat.getX(i), seat.getY(i), seat.getZ(i), seat.getW(i), look.getY(i)]
    row.forEach((v, q) => assert.ok(Math.abs(v - mesh[q]) < 1e-3, i + ' ' + q))
  })
  assert.ok(Math.abs(treeBase[1] - earth(treeBase[0], treeBase[2])) < 1e-3)
  const air = sky(autumn),
    orchard = new Orchard()
  for (const i of loose.slice(0, 6)) {
    const at = hanging(i, air),
      f = orchard.drop(i, air)
    for (const c of ['x', 'y', 'z']) assert.equal(f[c], at[c])
  }
})
test('同样天气直接进入某季得到同一份落叶、落果和岸冰，与之前玩过什么无关', () => {
  for (const o of [autumn, winter, snowy]) {
    const fresh = new Seasons(),
      used = new Seasons(),
      k = cat(8, 101)
    play(used, k, sky({ preset: '晴夏', season: '夏' }), 200, straight(4))
    play(used, k, sky(autumn), 300, straight(6))
    fresh.prime(sky(o), [])
    used.prime(sky(o), [])
    assert.deepEqual(fresh.fall.save(), used.fall.save())
    assert.deepEqual(fresh.orchard.save(), used.orchard.save())
    assert.equal(fresh.ice.frost, used.ice.frost)
  }
})
test('中途存档再读回，后续逐位一致；旧档没有记录时按天气补齐', () => {
  const air = sky(autumn),
    k = cat(8, 101),
    seasons = new Seasons()
  play(seasons, k, air, 90, straight(6))
  const saved = structuredClone([seasons.save(), air.save(), k.g.o])
  play(seasons, k, air, 400, straight(3))
  const again = new Seasons(),
    air2 = new Weather(),
    k2 = cat(0, 0)
  air2.restore(saved[1])
  again.restore(saved[0])
  Object.assign(k2.g.o, saved[2])
  assert.deepEqual(again.save(), saved[0])
  play(again, k2, air2, 400, straight(3))
  assert.deepEqual(again.save(), seasons.save())
  // Broken ice belongs to the record as well.
  const cold = sky(winter),
    pond = new Seasons(),
    w = cat(-70, 30.5)
  play(pond, w, cold, 60)
  const ice = pond.ice.save()
  assert.ok(ice.cells.length > 0)
  const copy = new IceField()
  copy.restore(ice)
  assert.deepEqual(copy.save(), ice)
  const old = new Canopy(sky(autumn))
  old.restore(undefined, sky(autumn))
  assert.equal(old.seasons.ready, false)
  assert.ok(old.seasons.fall.live > 200)
  play(old.seasons, cat(8, 101), sky(autumn), 1)
  assert.ok(old.seasons.fall.live > 200 && old.seasons.orchard.fruit.length > 0)
})
test('落叶停在草、石、瓦和水面上，不悬空、不入地、不进屋，也不越过盆沿', () => {
  const air = sky(autumn),
    seasons = new Seasons()
  const check = () => {
    const { s, mode } = seasons.fall
    for (let i = 0; i < leafCount; i++) {
      const j = i * stride,
        [x, y, z] = [s[j], s[j + 1], s[j + 2]]
      assert.ok(Number.isFinite(x + y + z), '第 ' + i + ' 片')
      if (mode[i] === modes.ground) {
        const gap = y - support(x, z, y)
        assert.ok(gap > 0.019 && gap < cushion(x, z) + 0.106, i + ' 离地 ' + gap)
        assert.ok(!indoors(x, z, y) && !overRim(x, z), i + ' 位置')
      } else if (mode[i] === modes.water) {
        assert.equal(y, Math.fround(water))
        assert.ok(height(x, z, water) < water, i + ' 应在水上')
      } else if (mode[i] === modes.air) assert.ok(y > support(x, z, y) - 0.02, i + ' 应在空中')
    }
  }
  seasons.prime(air, [])
  check()
  let most = 0
  for (let q = 0; q < 30; q++) {
    play(seasons, cat(60, 90), air, 60)
    most = Math.max(most, seasons.fall.aloft)
    check()
  }
  const { mode } = seasons.fall
  assert.ok(most > 3 && most <= 58, '空中 ' + most)
  assert.ok(mode.filter(m => m === modes.water).length > 15)
  assert.ok(mode.filter(m => m === modes.ground).length > 120)
})
test('水上落叶随溪流往下游走，绕开船身', () => {
  const air = sky({ ...autumn, power: 0 }),
    fall = new LeafFall()
  fall.prime(air, null)
  const before = new Map()
  for (let i = 0; i < leafCount; i++)
    if (fall.mode[i] === modes.water && Math.abs(fall.s[i * stride] * K) < 60)
      before.set(i, fall.s[i * stride])
  for (let n = 0; n < 600; n++) {
    air.update()
    air.update()
    fall.tick(air, null, null, null)
  }
  let way = 0,
    count = 0
  for (const [i, x] of before) {
    const j = i * stride
    // One that sank and came down the falls again starts a new trip.
    if (fall.mode[i] !== modes.water || fall.s[j + F.age] < 10) continue
    way += fall.s[j] - x
    count++
    assert.ok((boatAt(fall.s[j], fall.s[j + 2], 0)?.[0] ?? 0) < 0.12, '船身内 ' + i)
  }
  assert.ok(count > 8 && way / count < -0.4, count + ' 片平均移动 ' + way / count)
})
test('静止不扰动落叶，慢走拨开，跑过卷起一片并回落，停下后不再触发', () => {
  const at = [-6, 101],
    calm = { ...autumn, power: 0 }
  const still = new Seasons(),
    air = sky(calm)
  still.prime(air, [])
  const spot = lying(still.fall, at[0] / K, at[1] / K, 1.4)
  assert.ok(spot.length > 1)
  play(still, cat(...at), air, 600)
  assert.equal(still.fall.gusts, 0)
  for (const [i, x, , z] of spot)
    if (still.fall.mode[i] === modes.ground)
      assert.ok(Math.hypot(still.fall.s[i * stride] - x, still.fall.s[i * stride + 2] - z) < 1e-6)
  const pass = speed => {
    const seasons = new Seasons(),
      sky_ = sky(calm),
      k = cat(8, 101),
      rest = Math.round((60 * 24) / K / speed)
    seasons.prime(sky_, [])
    const before = seasons.fall.s.slice()
    let up = 0
    play(seasons, k, sky_, 1)
    play(seasons, k, sky_, rest, straight(speed))
    let moved = 0
    for (let i = 0; i < leafCount; i++) {
      const j = i * stride,
        close = Math.abs(before[j + 2] - 101 / K) < 1.7 && before[j] * K < 9 && before[j] * K > -18
      if (!close) continue
      if (Math.hypot(seasons.fall.s[j] - before[j], seasons.fall.s[j + 2] - before[j + 2]) > 0.03) moved++
      up = Math.max(up, seasons.fall.s[j + 1] - height(seasons.fall.s[j], seasons.fall.s[j + 2]))
    }
    const thrown = seasons.fall.gusts
    // Standing at the end of the way for five seconds.
    play(seasons, k, sky_, 300)
    return { thrown, moved, later: seasons.fall.gusts - thrown, seasons, k }
  }
  const walk = pass(1.7),
    run = pass(7.2)
  assert.equal(walk.thrown, 0)
  assert.ok(walk.moved >= 3, '慢走拨动 ' + walk.moved)
  assert.ok(run.thrown >= 6 && run.thrown <= 45, '跑动卷起 ' + run.thrown)
  assert.equal(walk.later, 0)
  assert.equal(run.later, 0)
  // They came down again where they were thrown up, not round the kitten.
  const { x, z } = run.k.g.o
  assert.ok(lying(run.seasons.fall, x + 12 / K, z, 3).length > lying(run.seasons.fall, x, z, 0.4).length)
})
test('春夏没有落叶；入冬渐少只留少量，回春清空，全程不突变', () => {
  for (const season of ['春', '夏']) {
    const seasons = new Seasons()
    seasons.prime(sky({ preset: '晴夏', season }), [])
    assert.equal(seasons.fall.live, 0)
    play(seasons, cat(8, 101), sky({ preset: '晴夏', season }), 300)
    assert.equal(seasons.fall.live, 0)
  }
  const air = sky(autumn),
    seasons = new Seasons(),
    k = cat(60, 90)
  play(seasons, k, air, 60)
  let last = seasons.fall.live,
    step = 0
  const watch = n => {
    for (let i = 0; i < n; i++) {
      play(seasons, k, air, 1)
      step = Math.max(step, Math.abs(seasons.fall.live - last))
      last = seasons.fall.live
    }
  }
  assert.ok(last > 200)
  air.change(winter)
  watch(60 * 30)
  assert.ok(last > 20 && last < 100, '冬天剩 ' + last)
  air.change({ preset: '晴夏', season: '春' })
  watch(60 * 25)
  assert.equal(last, 0)
  assert.ok(step <= 5, '单步最多变化 ' + step)
})
test('每个会掉的果都落稳在院内地面，经瓦面滚下的不停在屋顶', () => {
  const air = sky(autumn)
  assert.ok(loose.length > 15)
  for (const i of loose) {
    const orchard = new Orchard(),
      f = orchard.drop(i, air)
    let n = 0
    for (; n < 60 * 8 && !f.settled; n++) orchard.roll(f, [])
    const low = f.y - f.r,
      floor = support(f.x, f.z, low)
    assert.ok(f.settled && !f.gone, i + ' 未停稳')
    assert.ok(f.hits >= 2, i + ' 应有弹跳')
    assert.ok(!onRoof(f.x, f.z, low) && !indoors(f.x, f.z, f.y) && !overRim(f.x, f.z), i + ' 位置')
    assert.ok(Math.abs(low - floor) < 0.1, i + ' 离地 ' + (low - floor))
  }
})
test('落果有稳定 id 和上限，树上同步减少，吃掉即收回并在原位再长', () => {
  const air = sky(autumn),
    seasons = new Seasons(),
    k = cat(-18, -72),
    toy = { id: 7, kind: '苹果', x: 0, y: 0, z: 0, age: 0 }
  const gifts = (k.environment.life.q.gifts = [toy])
  const { orchard } = seasons
  play(seasons, k, air, 1)
  const ids = new Set()
  let seen = 0
  for (let q = 0; q < 240; q++) {
    // Pacing under the tree shakes a few more loose.
    play(seasons, k, air, 60, (o, i) => (o.x += (i < 30 ? 2 : -2) / 60))
    const mine = gifts.filter(g => g.source === 'tree')
    seen = Math.max(seen, mine.length)
    assert.ok(mine.length <= mostLying)
    assert.equal(new Set(mine.map(g => g.id)).size, mine.length)
    assert.equal(orchard.onTree + orchard.empty.length, seats.length)
    for (const g of mine) {
      ids.add(g.id)
      assert.equal(g.kind, '落果')
      assert.match(g.id, /^落果-\d+$/)
      const f = orchard.fruit.find(f => f.id === g.id)
      assert.deepEqual([g.x, g.z, g.settled], [f.x, f.z, f.settled])
      if (g.settled) assert.ok(g.lift < 0.1)
    }
  }
  assert.ok(seen === mostLying && ids.size >= mostLying && ids.size < 14, ids.size + ' 颗')
  const g = gifts.find(g => g.source === 'tree' && g.settled),
    { seat } = orchard.fruit.find(f => f.id === g.id),
    off = orchard.onTree
  g.consumed = true
  play(seasons, k, air, 1)
  assert.ok(!gifts.includes(g) && gifts.includes(toy) && !toy.source)
  assert.ok(!orchard.fruit.some(f => f.id === g.id))
  assert.equal(orchard.onTree, off)
  assert.equal(orchard.grown(seat), 0)
  Object.assign(k.g.o, { x: 60 / K, z: 90 / K })
  play(seasons, k, air, 60 * 100)
  assert.equal(orchard.grown(seat), 1)
  assert.ok(!gifts.some(q => q.id === g.id))
  assert.deepEqual(structuredClone(gifts), gifts)
})
test('冬春不掉果，没有投放列表时不报错', () => {
  for (const o of [snowy, { preset: '晴夏', season: '春' }]) {
    const seasons = new Seasons()
    play(seasons, cat(-18, -72), sky(o), 60 * 40, (q, i) => (q.x += (i % 60 < 30 ? 2 : -2) / 60))
    assert.equal(seasons.orchard.serial, 0)
    assert.equal(seasons.orchard.onTree, seats.length)
  }
  const bare = cat(-18, -72)
  delete bare.environment
  play(new Seasons(), bare, sky(autumn), 10)
})

const share = frost => {
  const lie = lieMap()
  let wet = 0,
    ice = 0,
    deep = 0
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = (x0 + (i + 0.5) * pitch) / K,
        z = (z0 + (j + 0.5) * pitch) / K,
        h = height(x, z, water)
      if (h > water) continue
      wet++
      if (thickness(lie[j * nx + i] / 255, frost) < 0.05) continue
      ice++
      if (water - h > 2.2 / K) deep++
    }
  return [ice / wet, deep]
}
test('岸冰只在浅岸成片，深水和船位始终敞开，由岸向外渐厚，回暖退尽', () => {
  const air = sky({ preset: '晴夏', season: '秋' }),
    ice = new IceField()
  ice.prime(air)
  assert.equal(ice.frost, 0)
  air.change(winter)
  let before = 0,
    step = 0
  const go = (n, sign) => {
    for (let i = 0; i < n; i++) {
      air.update()
      air.update()
      ice.tick(air, null)
      step = Math.max(step, Math.abs(ice.frost - before))
      if (i > 60 * 12) assert.ok(sign * (ice.frost - before) >= -1e-9)
      before = ice.frost
    }
  }
  go(60 * 50, 1)
  const [part, deep] = share(ice.frost)
  assert.ok(part > 0.06 && part < 0.25, '覆盖 ' + part)
  assert.equal(deep, 0)
  assert.ok(share(ice.frost * 0.75)[0] < part * 0.9)
  for (let x = -100; x < 90; x += 2)
    for (let z = -60; z < 40; z += 2) if (boatAt(x / K, z / K, 0)) assert.ok(ice.at(x / K, z / K) < 0.05)
  air.change({ preset: '晴夏', season: '春' })
  go(60 * 40, -1)
  assert.equal(ice.frost, 0)
  assert.ok(step < 0.004, '单步变化 ' + step)
})
test('小猫涉水处冰先裂开，站定不再加裂，走后重新结上；岸边低头处留出水口', () => {
  const air = sky(winter),
    seasons = new Seasons(),
    k = cat(-70, 31)
  seasons.prime(air, [])
  const { ice } = seasons
  // The band of ice nearest to the kitten, before it wades in.
  const spots = []
  for (let x = -90; x < -40; x += 1)
    for (let z = 20; z < 44; z += 1)
      if (ice.at(x / K, z / K) > 0.35 && height(x / K, z / K) < water - 0.1) spots.push([x, z])
  assert.ok(spots.length > 10)
  const [x, z] = spots[Math.floor(spots.length / 2)]
  play(seasons, k, air, 1)
  Object.assign(k.g.o, { x: x / K, z: z / K })
  k.g.o.y = height(x / K, z / K)
  play(seasons, k, air, 30)
  assert.ok(ice.cracks.length > 0)
  for (let a = 0; a < 8; a++)
    assert.ok(ice.at(x / K + 0.7 * Math.cos(a), z / K + 0.7 * Math.sin(a)) < 0.05, '身旁仍有硬冰 ' + a)
  const cracked = ice.serial
  play(seasons, k, air, 600)
  assert.equal(ice.serial, cracked)
  Object.assign(k.g.o, { x: 60 / K, z: 90 / K })
  play(seasons, k, air, 60 * 60)
  assert.ok(ice.at(x / K, z / K) > 0.3 && ice.used === 0)
  // Drinking: it stands on the bank and bends over the edge.
  let bank = null
  for (let q = z; q < 60 && !bank; q += 0.25) if (height(x / K, q / K) > water + 0.1) bank = q
  Object.assign(k.g.o, { x: x / K, z: bank / K, y: height(x / K, bank / K) })
  k.st.yaw = Math.PI
  play(seasons, k, air, 20)
  assert.ok(ice.at(x / K, bank / K - 1.42) < 0.05, '饮水口')
})
