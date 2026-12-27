import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from '#three/three.module.js'
import { nearestVertex } from '#character/interaction/grip.mjs'
import { signedVolume } from '#character/mesh/measure.mjs'
import { paws, footprint } from '#character/rig/stance.mjs'
import { Kit } from '#game/simulation.mjs'
import { groundRim, roomAt } from '#game/movement/collision.mjs'
import { stones, height, blocks, start, bridgeX, bridgeZ, water } from '#game/world/terrain/terrain.mjs'
import { r, rest, idx, V } from '#tests/support/character.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { lib } from '#tests/support/traverse.mjs'

// A hand can lower the kitten closer to a stone than it could ever walk. Put
// down there it has to find a place for its paws by itself, without a jolt.
const kit = new Kit(r, rest, lib, { solid: stage() }),
  scruff = nearestVertex(rest, [0, 1.85, -0.35]),
  mesh = rest.slice(),
  v = new Vector3(),
  forward = { x: 0, z: 1, fast: true }
const floor = () => height(kit.d.x, kit.d.z, kit.d.basis),
  walkable = () => roomAt(kit.d.x, kit.d.z, 0, floor()) && blocks(kit.d.x, kit.d.z) < floor(),
  sound = () => !kit.s.failed && !kit.s.volume().flipped
// How much further from the stones walking would have kept.
const short = () => {
  const { x, z } = kit.d
  return Math.max(
    0,
    ...stones.map(stone => {
      const margin = groundRim(x, z, floor(), stone)
      return margin ? stone[2] + margin - Math.hypot(x - stone[0], z - stone[1]) : 0
    })
  )
}
const drawnHead = () => {
  kit.skin(mesh)
  return kit.g.toWorld(new Vector3().fromArray(mesh, 3 * scruff.tri[0]))
}
// Lift it, carry it over to the stone and, unless it is to be dropped from up
// there, press it to the ground and wait. Steps after the release count from 0.
const drop = 100
function beside(stone, yaw = 0, pressed = true) {
  const [x, z, radius] = stones[stone]
  kit.d.lively = true
  kit.reset({ x, z: z - radius - 1.55, yaw })
  const from = pressed ? 1 : 41
  for (let i = from; i < drop; i++) {
    const n = i - from + 1
    if (n === 6) kit.attach(scruff, true)
    if (n >= 6) {
      const up = 1.4 * Math.sin((Math.PI * Math.min(39, n - 5)) / 78),
        down = pressed ? 1.47 * Math.min(1, Math.max(0, n - 45) / 35) : 0,
        over = 0.89 * Math.min(1, (n - 5) / 45)
      kit.pull(-Math.sin(yaw) * over, up - down, Math.cos(yaw) * over)
    }
    kit.tick({})
  }
}
function run(steps, keys = {}, each) {
  for (let i = 0; i < steps; i++) {
    each?.(i)
    kit.tick(keys)
    assert.ok(sound(), '四面体不翻转')
  }
}

function checkLaunch(name, keys, restSteps = 0) {
  const pin = []
  let loaded = 0
  function check() {
    kit.skin(mesh)
    assert.ok(Math.abs(signedVolume(mesh, idx) / V - 1) < 0.02, name + '：起跳时体积')
    for (const [leg, { ids }] of kit.g.soles.rows.entries()) {
      if (!(kit.st.p[paws[leg] + '.stance'] >= 99.95)) {
        pin[leg] = null
        continue
      }
      let gap = Infinity
      for (const p of ids) {
        kit.g.toWorld(v.fromArray(mesh, 3 * p))
        gap = Math.min(gap, v.y - height(v.x, v.z, kit.st.y))
      }
      assert.ok(gap > -0.009 && gap < 0.012, name + '：承重脚底离地 ' + gap.toFixed(4))
      const at = kit.g.toWorld(footprint(mesh, ids).clone())
      pin[leg] ??= at
      assert.ok(Math.hypot(at.x - pin[leg].x, at.z - pin[leg].z) < 0.007, name + '：承重脚不滑')
      loaded++
    }
  }
  if (restSteps) {
    run(restSteps, {}, check)
    check()
    loaded = 0
  }
  kit.d.request('跳跃')
  run(38, keys, i => {
    if (i) check()
  })
  assert.ok(loaded > 40, name + '：覆盖起跳前的承重')
}

test('压到石旁走不到的地方再松手，平稳让到最近的落脚处，再跳时脚掌踩实', () => {
  for (const [stone, yaw] of [
    [2, 0],
    [1, 0],
    [1, 1.57]
  ]) {
    const name = '第 ' + (stone + 1) + ' 块石头，朝向 ' + yaw
    beside(stone, yaw)
    assert.ok(kit.s.body.h < 0.069 && !walkable(), name + '：先压在走不到的地方')
    const { x, z } = kit.d,
      need = short()
    let head = drawnHead(),
      jolt = 0
    kit.release()
    // Bookmarks of a replay clone it.
    assert.ok(Object.values(kit.landShift).every(Number.isFinite))
    assert.deepEqual(structuredClone(kit.landShift), kit.landShift)
    run(100, {}, () => {
      const now = drawnHead()
      jolt = Math.max(jolt, now.distanceTo(head))
      head = now
    })
    assert.ok(jolt < 0.06, name + '：头部单步 ' + jolt.toFixed(4))
    assert.ok(walkable() && !kit.landShift && kit.s.body.h < 0.005, name + '：站到走得到的地方')
    const moved = Math.hypot(kit.d.x - x, kit.d.z - z)
    assert.ok(moved < need + 0.1, name + '：只让出所需的 ' + need.toFixed(3) + '，实际 ' + moved.toFixed(3))
    checkLaunch(name, forward)
  }
})

test('从高处放下或朝石头甩出，落在走得到的地方，垂直放下不远移', () => {
  beside(1, 0, false)
  assert.ok(kit.s.body.h > 1 && !walkable())
  const { x, z } = kit.d,
    need = short()
  kit.release()
  run(130)
  assert.ok(walkable() && !kit.landShift)
  assert.ok(Math.hypot(kit.d.x - x, kit.d.z - z) < need + 0.1)

  beside(1, 0, false)
  for (const push of [0.96, 1.21, 1.46]) {
    kit.pull(0, 1.4, push)
    kit.tick({})
  }
  kit.release()
  run(130)
  assert.ok(walkable() && !kit.landShift)

  // The slope hides a wall from the centre. Compare with the actual walking boundary.
  const [a, b, radius] = stones[0]
  kit.reset({ x: a, z: b - radius - 0.3, yaw: 0 })
  kit.attach(scruff, true)
  run(40, {}, i => kit.pull(0, Math.min(0.5, 0.02 * i), 0))
  const remaining = short(),
    from = [kit.d.x, kit.d.z]
  assert.ok(remaining > 0.3 && !walkable(), '脚下坡面已进入石沿边界')
  let [px, pz] = from
  kit.release()
  run(110, {}, () => {
    assert.ok(Math.hypot(kit.d.x - px, kit.d.z - pz) < 0.03, '每步只让出一小段')
    px = kit.d.x
    pz = kit.d.z
  })
  const moved = Math.hypot(kit.d.x - from[0], kit.d.z - from[1])
  assert.ok(walkable() && !kit.landShift && !short())
  assert.ok(moved < remaining + 0.02, '除必要距离外只留脚掌余量')
  checkLaunch('低石旁原地起跳', {})
})

test('低石边高放，物理控制交回站立后沿着落地脚印蹬起', () => {
  const [x, z, radius] = stones[0]
  kit.reset({ x, z: z - radius - 1.55, yaw: 0 })
  run(128, {}, i => {
    if (i === 10) assert.ok(kit.attach(scruff, true))
    if (i >= 10) {
      const y = 1.5 * Math.sin(Math.PI * 0.5 * Math.min(1, (i - 9) / 39))
      const reach = 0.89 * Math.sin(Math.PI * 0.5 * Math.min(1, Math.max(0, (i - 41) / 60)))
      kit.pull(0, y, reach)
    }
  })
  assert.ok(kit.s.body.h > 1)
  kit.release()
  // Begin measuring twelve steps before takeoff, while the pose
  // is still coming back. Retain the same prints across the jump.
  run(107)
  assert.ok(walkable() && !kit.landShift && kit.s.body.handback)
  checkLaunch('低石高放', forward, 11)
})

test('松手前后按跳不丢也不提前，移让途中行走和重新抓起都接得上', () => {
  beside(1)
  kit.d.request('跳跃')
  run(6)
  assert.equal(kit.st.id, '站立', '还在手里不起跳')
  kit.release()
  run(1)
  assert.equal(kit.d.id, '跳跃', '松手后立刻起跳')
  run(170)
  assert.ok(walkable() && !kit.landShift && kit.st.id === '站立')

  // Towards the stone the shift has the last word, away from it the player.
  for (const dir of [1, -1]) {
    beside(1)
    const z = kit.d.z,
      need = short()
    kit.release()
    run(100, { x: 0, z: dir })
    assert.ok(walkable() && !kit.landShift)
    if (dir < 0) assert.ok(z - kit.d.z > need + 0.25, '往外走接着移让继续走')
  }

  beside(1)
  kit.release()
  run(14)
  assert.ok(kit.landShift)
  kit.attach(scruff, true)
  assert.equal(kit.landShift, null, '抓起后不再继续移让')
  run(20, {}, i => kit.pull(0, 0.02 * i, 0))
  kit.release()
  run(110)
  assert.ok(walkable() && !kit.landShift && kit.s.body.h < 0.005)
})

test('压在两石之间的窄缝里松手，落到其中一块石顶站稳', () => {
  const [x, z, radius] = stones[1],
    yaw = (240 * Math.PI) / 180
  kit.d.lively = true
  kit.reset({ x: x + Math.sin(yaw) * (radius + 0.25), z: z + Math.cos(yaw) * (radius + 0.25), yaw })
  kit.attach(scruff, true)
  run(84, {}, i => kit.pull(0, i < 30 ? i * 0.02 : Math.max(-0.04, 0.6 - (i - 30) * 0.025), 0))
  assert.ok(short() > 0.5 && blocks(kit.d.x, kit.d.z) < floor())
  kit.release()
  run(130)
  assert.ok(blocks(kit.d.x, kit.d.z) >= floor() && kit.s.body.h < 0.005 && !kit.landShift)
})

test('本来就有位置的地方原样放下，不移让也不多算一次表面', () => {
  const [x, z, radius] = stones[2],
    [x1, z1, radius1] = stones[0]
  kit.d.lively = true
  const places = {
    草地: start,
    石顶: { x, z, yaw: 0.6 },
    石旁: { x, z: z - radius - 0.86, yaw: 0 },
    第一块石旁: { x: x1, z: z1 - radius1 - 0.71, yaw: 0 },
    桥面: { x: bridgeX, z: bridgeZ, yaw: 1.57 },
    桥洞: { x: bridgeX, z: bridgeZ, yaw: 1.57, y: water - 0.5 }
  }
  const { skin } = kit.g
  let drawn = 0
  kit.g.skin = (...args) => {
    drawn++
    return skin.apply(kit.g, args)
  }
  try {
    for (const [name, at] of Object.entries(places))
      for (const low of [0.45, -0.04]) {
        kit.reset(at)
        const level = floor()
        kit.attach(scruff, true)
        run(50, {}, i => kit.pull(0, i < 25 ? 0.018 * i : Math.max(low, 0.45 - (i - 25) * 0.03), 0))
        const from = [kit.d.x, kit.d.z]
        kit.release()
        assert.equal(kit.landShift, null, name)
        run(40)
        // Under the bridge it is afloat and drifts a little.
        const drift = kit.st.id === '游泳' ? 0.1 : 0.03
        assert.ok(Math.hypot(kit.d.x - from[0], kit.d.z - from[1]) < drift, name + '：落在原处')
        assert.ok(Math.abs(floor() - level) < 0.05, name + '：还在同一层')
      }
  } finally {
    delete kit.g.skin
  }
  assert.equal(drawn, 0)
})

test('0.5 的录制保持原来的放下方式', () => {
  beside(2)
  kit.d.lively = false
  kit.release()
  assert.equal(kit.landShift, null)
  beside(1, 0, false)
  kit.d.lively = false
  kit.release()
  assert.deepEqual(Object.keys(kit.landShift).sort(), ['i', 'prev', 'shelf', 'ticks', 'u', 'v'])
  kit.d.lively = true
})
