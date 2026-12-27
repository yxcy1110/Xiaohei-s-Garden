import test from 'node:test'
import assert from 'node:assert/strict'
import { K } from '#game/world/terrain/units.mjs'
import { Weather } from '#game/world/systems/weather.mjs'
import { Canopy, boughs, lowBranches, crownBough, eventRoom, landing } from '#game/world/trees/canopy.mjs'

// A stand-in for the kitten: every probe rides on one moving point.
function puppet() {
  const zero = { x: 0, y: 0, z: 0 },
    names = ['ear.L', 'ear.R', 'head', 'body', 'tail']
  const rig = {
    K: { regions: Object.fromEntries(names.map(n => [n, [0]])) },
    controlInfo: [zero],
    cPose: [0, 0, 0]
  }
  const o = { x: 0, y: 0, z: 0 }
  return {
    s: { rig },
    g: {
      o,
      toWorld: v => {
        v.x += o.x
        v.y += o.y
        v.z += o.z
        return v
      }
    }
  }
}
const snowy = { preset: '初雪', season: '冬', power: 0.4 }
const weather = o => {
  const air = new Weather()
  air.change(o, true)
  return air
}
// One environment step: two weather ticks, as in environment.mjs.
function run(canopy, cat, air, n, move) {
  for (let i = 0; i < n; i++) {
    air.update()
    air.update()
    move?.(i)
    canopy.tick(cat, air)
  }
}
const target = 2,
  knot = boughs[target]
// A jump straight up into the knot and down again.
const jump = cat => i => {
  const t = i / 60
  cat.g.o.x = knot.x + 0.2
  cat.g.o.z = knot.z + 0.1
  cat.g.o.y = knot.y - 2.1 + Math.max(0, 7.4 * t - 10.5 * t * t)
}
const away = cat => () => Object.assign(cat.g.o, { x: 40, y: 0, z: 0 })

test('低位枝条坐标为母模单位，离地高度在小猫站立或起跳范围内', () => {
  assert.equal(lowBranches.length, boughs.length - 1)
  for (const b of lowBranches) {
    assert.ok(b.clear > 1.9 && b.clear < 4.4, b.name + ' ' + b.clear)
    assert.ok(Math.hypot(b.x + 24 / K, b.z - 94 / K) < 10.5)
  }
})
test('跳碰震落局部积雪，余枝大体保留，持续降雪后恢复，雪停不再增加', () => {
  const air = weather(snowy),
    cat = puppet(),
    canopy = new Canopy(air)
  assert.ok(canopy.bend[target * 3 + 1] < -0.1, '积雪压低枝条')
  run(canopy, cat, air, 45, jump(cat))
  const peak = canopy.bare[target]
  assert.ok(peak > 0.55, '震落比例 ' + peak)
  assert.ok(canopy.bare[4] < 0.2, '远侧枝条不应同样落空')
  assert.ok(canopy.events.length && canopy.events.every(e => e.kind === 0))
  assert.ok(canopy.events.some(e => landing(e).tick > e.tick + 8))
  run(canopy, cat, air, 60 * 6, away(cat))
  const early = canopy.bare[target]
  run(canopy, cat, air, 60 * 40, away(cat))
  assert.ok(early > 0.35 && canopy.bare[target] < 0.16, early + ' → ' + canopy.bare[target])
  assert.ok(canopy.events.length <= eventRoom)
  // Clear winter sky: what is knocked off stays off.
  run(canopy, cat, air, 45, jump(cat))
  air.change({ preset: '晴夏', season: '冬' })
  run(canopy, cat, air, 60 * 3, away(cat))
  const bare = canopy.bare[target]
  run(canopy, cat, air, 60 * 8, away(cat))
  assert.ok(canopy.bare[target] >= bare * 0.93)
})
test('无雪时轻弹后归位，雨天抖落水滴，晴夏没有碎屑', () => {
  const air = weather({ preset: '晴夏', season: '夏', power: 0 }),
    cat = puppet(),
    canopy = new Canopy(air)
  let most = 0,
    turns = 0,
    sign = 0
  run(canopy, cat, air, 40, jump(cat))
  run(canopy, cat, air, 240, () => {
    away(cat)()
    const y = canopy.bend[target * 3 + 1]
    most = Math.max(most, Math.abs(y))
    if (Math.abs(y) > 0.002 && Math.sign(y) !== sign) {
      sign = Math.sign(y)
      turns++
    }
  })
  assert.ok(most > 0.05 && turns >= 3, '应有欠阻尼的来回弹动 ' + most + ' ' + turns)
  assert.ok(Math.abs(canopy.bend[target * 3 + 1]) < 0.004)
  assert.equal(canopy.events.length, 0)
  const wet = weather({ preset: '山雨', season: '夏', power: 0.3 }),
    dripping = new Canopy(wet)
  run(dripping, cat, wet, 60, jump(cat))
  assert.ok(dripping.events.some(e => e.kind === 1))
})
test('存档恢复后逐位一致，重放得到同一串事件', () => {
  const act = () => {
    const air = weather(snowy),
      cat = puppet(),
      canopy = new Canopy(air)
    run(canopy, cat, air, 24, jump(cat))
    const at = [canopy.save(), air.save(), { ...cat.g.o }]
    run(canopy, cat, air, 200, i => jump(cat)(i + 24))
    return [canopy.save(), at]
  }
  const [first, at] = act(),
    [second] = act()
  assert.deepEqual(first, second)
  const air = new Weather(),
    cat = puppet(),
    canopy = new Canopy(air)
  air.restore(at[1])
  canopy.restore(at[0], air)
  assert.deepEqual(canopy.save(), at[0])
  Object.assign(cat.g.o, at[2])
  run(canopy, cat, air, 200, i => jump(cat)(i + 24))
  assert.deepEqual(canopy.save(), first)
  // An older take has no canopy record.
  canopy.restore(undefined, air)
  assert.equal(canopy.events.length, 0)
  assert.ok(crownBough === boughs.length - 1)
})
test('换季时落叶与新叶按固定步连续变化，手动跳转天气立即到位', () => {
  const air = weather({ preset: '晴夏', season: '夏', power: 0.5 }),
    cat = puppet(),
    canopy = new Canopy(air)
  away(cat)()
  air.change({ season: '冬' })
  let leaf = 1
  run(canopy, cat, air, 60 * 8, () => {
    assert.ok(Math.abs(canopy.year.leaf - leaf) < 0.0045)
    leaf = canopy.year.leaf
  })
  assert.ok(leaf < 0.001 && canopy.year.falling > 0.99)
  air.change({ season: '春' })
  run(canopy, cat, air, 60 * 8)
  assert.ok(canopy.year.leaf > 0.999 && canopy.year.tender > 0.99 && canopy.year.falling < 0.01)
  air.change({ season: '冬', preset: '初雪' }, true)
  assert.equal(canopy.leaves(air).leaf, 0)
  run(canopy, cat, air, 1)
  assert.equal(canopy.year.leaf, 0)
})
