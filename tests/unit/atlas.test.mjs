import test from 'node:test'
import assert from 'node:assert/strict'
import { Trail } from '#game/movement/path.mjs'
import { routeGuide } from '#game/movement/atlas.mjs'
import { bearing } from '#game/movement/swimming.mjs'
import { locales, stones, bridgeX, bridgeZ, water } from '#game/world/terrain/terrain.mjs'
import { routeAtlas } from '#tools/build/atlas.mjs'
import { plainGround } from '#tools/build/navigation.mjs'
import { stage } from '#tests/support/geometry.mjs'

const start = locales[0],
  end = locales.find(v => v.id === 'bend')
let atlas
const data = () => (atlas ??= routeAtlas())
const cell = (t, v) => t.closest({ x: v.x, z: v.z, y: bearing(v.x, v.z, v.y) })

function plan(solid, config, ground) {
  const t = new Trail(solid),
    adjacent = t.adjacent,
    search = t.search
  const stats = { visits: 0, reads: 0, raw: [] }
  if (ground) t.readGround = () => ground
  if (config)
    t.guide = routeGuide(t, () => {
      stats.reads++
      return config
    })
  t.adjacent = function (v) {
    stats.visits++
    return adjacent.call(this, v)
  }
  t.search = function (a, b) {
    const path = search.call(this, a, b)
    stats.raw.push(path.map(v => v.key))
    return path
  }
  return { t, stats, find: p => t.find(start.x, start.z, p.x, p.z, undefined, p.y) }
}

test('地标只在长搜启用，船埠少展开，桥面、桥下、农舍、菜畦和跳石保留原格与原路点', () => {
  const solid = stage(),
    ground = plainGround(),
    original = plan(solid),
    fast = plan(solid, data(), ground)
  assert.ok(data())
  for (const p of [{ x: start.x + 0.5, z: start.z }, locales[1]])
    assert.deepEqual(fast.find(p), original.find(p))
  assert.equal(fast.stats.reads, 0)
  assert.deepEqual(fast.find(end), original.find(end))
  assert.ok(
    fast.stats.visits < original.stats.visits * 0.65,
    fast.stats.visits + ' / ' + original.stats.visits
  )
  for (const p of [
    locales[5],
    locales[10],
    { x: bridgeX, z: bridgeZ },
    { x: bridgeX, z: bridgeZ, y: water },
    ...stones.map(([x, z]) => ({ x, z })),
    end
  ]) {
    assert.deepEqual(fast.find(p), original.find(p))
  }
  // A real crossing whose two equal priorities can be overtaken by a child.
  // Keep the actual grid positions even if a future heap resolves it directly.
  const crossing = [13.696, -7.704, -19.259999999999998, 2.996, water, water]
  assert.deepEqual(fast.t.find(...crossing), original.t.find(...crossing))
  assert.equal(fast.stats.reads, 1)
  assert.deepEqual(fast.stats.raw, original.stats.raw)
})

test('单位、格网或障碍不合时回原搜，读不到表不阻止玩家寻路', () => {
  const solid = stage(),
    cfg = data(),
    moved = solid.map(v => v.slice())
  moved[0][0] += 1e-5
  for (const [scene, payload] of [
    [solid, { ...cfg, unit: cfg.unit + 1e-6 }],
    [solid, { ...cfg, cells: cfg.cells + 2 }],
    [solid, { ...cfg, columns: cfg.columns + 1 }],
    [solid, { ...cfg, data: cfg.data.slice(8) }],
    [moved, cfg],
    [solid.slice(1), cfg],
    [solid.concat([[0, 0, 0.12]]), cfg]
  ]) {
    const a = plan(scene),
      b = plan(scene, payload)
    assert.deepEqual(b.find(end), a.find(end))
    assert.equal(b.stats.reads, 1)
    assert.equal(b.stats.visits, a.stats.visits)
    assert.deepEqual(b.stats.raw, a.stats.raw)
  }
  const t = new Trail(solid),
    a = cell(t, start),
    b = cell(t, end)
  const fails = routeGuide(t, () => {
    throw Error('没有地标数据')
  })
  assert.ok(!fails(a, b))
  const guide = routeGuide(t, () => cfg)
  assert.ok(guide(a, b))
  assert.ok(!guide(a, t.rocks[0]))
  assert.ok(!guide(a, cell(t, { x: bridgeX, z: bridgeZ, y: water })))
})

test('障碍相切时微小偏差会改变通行性，构建应放弃生成整张表', () => {
  const { x, z } = cell(new Trail([]), start)
  // 普通格的检查半径 .133，小柱的间距余量 .52。
  assert.equal(routeAtlas([[x + 0.05 + 0.52 + 0.133, z, 0.05]]), null)
  assert.equal(routeAtlas([[0, 0, 100]]), null)
})

// A narrow approach long enough to trigger the reverse probe. A straight
// dead end branches into a symmetric pair. Both can reach the same child
// at the same cost, or one can offer a node ahead of its peer in the heap.
function fork(kind, prune) {
  const t = new Trail([]),
    nodes = []
  const vertex = (x, z = 0) => {
    const v = { key: nodes.length, x, z, y: 1, stone: -1, flat: [] }
    nodes.push(v)
    return v
  }
  const source = vertex(-300)
  for (let i = -299; i <= 0; i++) {
    const p = nodes.at(-1)
    p.flat.push(vertex(i))
  }
  const turn = nodes.at(-1),
    dead = vertex(1),
    up = vertex(1, 1),
    down = vertex(1, -1)
  const shared = kind === 'shared',
    goal = vertex(shared ? 3 : 40)
  turn.flat.push(dead, up, down)
  const left = vertex(2, shared ? 0 : 1),
    right = shared ? left : vertex(2, -1)
  up.flat.push(left)
  down.flat.push(right)
  left.flat.push(goal)
  if (!shared) right.flat.push(goal)
  let probes = 0
  t.hops = new Map()
  t.get = i => nodes[i]
  t.isolated = () => {
    probes++
    return false
  }
  if (prune) t.guide = () => key => kind === 'exhausted' || key === dead.key
  const ids = t.search(source, goal).map(v => v.key)
  assert.ok(!t.outgoing)
  return { ids, probes }
}

test('同价争用前驱、同分时插队或裁后无路，都重跑原搜并保留原父节点', () => {
  for (const kind of ['shared', 'earlier', 'exhausted']) {
    const plain = fork(kind, false),
      reduced = fork(kind, true)
    assert.equal(plain.probes, 1)
    assert.equal(reduced.probes, 2, kind)
    assert.deepEqual(reduced.ids, plain.ids)
  }
})
