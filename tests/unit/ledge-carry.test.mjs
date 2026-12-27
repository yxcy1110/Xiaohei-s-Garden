import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from '#three/three.module.js'
import { nearestVertex } from '#character/interaction/grip.mjs'
import { signedVolume } from '#character/mesh/measure.mjs'
import { Kit } from '#game/simulation.mjs'
import { groundRim, roomAt } from '#game/movement/collision.mjs'
import { height, stones } from '#game/world/terrain/terrain.mjs'
import { K, r, rest, out, cross, idx, V } from '#tests/support/character.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { copy, garden, look, prove } from '#tests/support/replay-garden.mjs'
import { lib } from '#tests/support/traverse.mjs'

const kit = new Kit(r, rest, lib, { solid: stage() })
const scruff = nearestVertex(rest, [0, 1.85, -0.35])

// The hand always starts on open ground. Measure the moving surface in world
// space, as a toe catching the lip can lift it even when the body is still.
function lower(stone, gap, yaw, toss = false) {
  const [x, z, radius] = stone,
    end = toss ? 159 : 177,
    low = toss ? 0.35 : -0.07
  kit.reset({ x, z: z - radius - 1.55, yaw })
  let last,
    peak = 0,
    released = 0
  const { d, s, g } = kit
  for (let i = 1; i < end + 116; i++) {
    if (i === 11) assert.ok(kit.attach(scruff, true))
    if (i >= 11 && i < end) {
      const up = 1.5 * Math.sin((Math.PI * Math.min(i - 10, 39)) / 78),
        down = (1.5 - low) * Math.min(1, Math.max(0, i - 85) / 39),
        carry = (1.55 - gap) * Math.sin((Math.PI * Math.min(60, Math.max(0, i - 42))) / 120),
        reach = carry + (toss ? 0.045 * Math.max(0, i - end + 10) : 0)
      kit.pull(-Math.sin(yaw) * reach, up - down, Math.cos(yaw) * reach)
    }
    if (i === end) kit.release()
    kit.tick({})
    if (i < 85) continue
    kit.skin(out)
    const head = g.toWorld(new Vector3().fromArray(out, 3 * scruff.tri[0]))
    if (last) {
      const delta = last.distanceTo(head)
      if (i < end) peak = Math.max(peak, delta)
      else released = Math.max(released, delta)
    }
    last = head
  }
  assert.ok(peak < 0.08, '手中单步位移 ' + peak)
  assert.ok(released < 0.06, '松手单步位移 ' + released)
  assert.ok(!s.failed && !kit.landShift && Math.abs(s.body.h) < 0.005)
  const y = height(d.x, d.z, d.basis),
    space = Math.hypot(d.x - x, d.z - z) - radius,
    need = groundRim(d.x, d.z, y, stone)
  assert.ok(roomAt(d.x, d.z, 0, y))
  assert.ok(space >= need && space < need + 0.1, '所需 ' + need + '，实际 ' + space)
}

test('压向低石前的斜坡，松手后站在能走到的位置再跳上石顶', () => {
  const stone = stones[0]
  lower(stone, 0.22, 0)
  kit.d.request('跳跃')
  for (let i = 0; i < 170; i++) kit.tick(i < 38 ? { x: 0, z: 1, fast: true } : {})
  assert.equal(height(kit.d.x, kit.d.z), stone[3])
})

test('斜放和背放时，伸出的前掌与后踵都能让开石沿', () => {
  for (const yaw of [0.58, Math.PI]) lower(stones[1], 0.66, yaw)
})

test('朝石沿轻甩，放手时刚好贴边也能落在可站位置', () => {
  lower(stones[2], 0.72, 0, true)
})

function acrossStones(i, release, yaw) {
  if (i === 11) assert.ok(kit.attach(scruff, true))
  if (i >= 11 && i < release) {
    const up = Math.sin((Math.PI * Math.min(i - 10, 39)) / 78)
    const down = Math.min(1, Math.max(0, i - 85) / 39)
    const across = 2.55 * Math.sin((Math.PI * Math.min(60, Math.max(0, i - 42))) / 120)
    kit.pull(-Math.sin(yaw) * across, 1.5 * (up - down), Math.cos(yaw) * across)
  }
  if (i === release) kit.release()
  kit.tick({})
}

test('在两块踏石的交界处快速下放，握住和松手时头部都不会猛然下坠', () => {
  const [x, z, radius, top] = stones[1]
  for (const release of [119, 166]) {
    kit.reset({ x: x + radius - 0.01, z: z - radius - 1.35, yaw: 0 })
    let last,
      peak = 0,
      landed = false
    for (let i = 1; i <= release + 30; i++) {
      acrossStones(i, release, 0)
      if (i < 106) continue
      kit.skin(out)
      const head = kit.g.toWorld(new Vector3().fromArray(out, 3 * scruff.tri[0]))
      if (last) peak = Math.max(peak, last.distanceTo(head))
      last = head
      if (!landed && kit.s.body.grounded) {
        let gap = Infinity
        const v = new Vector3()
        for (const { ids } of kit.g.soles.rows)
          for (const j of ids) {
            kit.g.toWorld(v.fromArray(out, 3 * j))
            gap = Math.min(gap, v.y - height(v.x, v.z, kit.st.y))
          }
        assert.ok(gap > -0.001 && gap < 0.012, '第一掌离石面 ' + gap)
        landed = true
      }
    }
    assert.ok(peak < 0.08, '下放单步位移 ' + peak)
    assert.equal(height(kit.d.x, kit.d.z, kit.d.basis), top)
    assert.ok(landed && !kit.s.failed && kit.s.body.grounded)
  }
})

// The two forepaws can touch one another as the prints come together.
// Identify the material on each side of a fold by its three vertices'
// combined subdivision weights, independent of how the paws are posed.
const trunk = new Set(K.regions.body)
const forelegs = new Set([...K.regions['fore.L'], ...K.regions['fore.R']])
function part(face) {
  const { renderOffsets, renderColumns, renderWeights } = K
  let torso = 0,
    front = 0
  for (let i = 0; i < 3; i++) {
    const vertex = idx[3 * face + i]
    for (let j = renderOffsets[vertex]; j < renderOffsets[vertex + 1]; j++) {
      const point = renderColumns[j]
      if (trunk.has(point)) torso += renderWeights[j]
      if (forelegs.has(point)) front += renderWeights[j]
    }
  }
  return torso / 3 > 0.5 ? 'body' : front / 3 > 0.5 ? 'fore' : 'other'
}

test('斜向压在两石之间，支撑交还时前掌不会挤进腹部', () => {
  const [x, z, radius] = stones[1]
  const yaw = -0.25,
    release = 168
  kit.reset({ x: x + radius - 0.01, z: z - radius - 1.35, yaw })
  let volume = 0,
    trunkPeak = 0,
    wristHits = 0,
    settling = false
  for (let i = 1; i <= release + 90; i++) {
    acrossStones(i, release, yaw)
    if (i < 120) continue
    kit.skin(out)
    const { body } = kit.s
    if (i < release) {
      assert.ok(body.carry)
      volume = Math.max(volume, Math.abs(signedVolume(out, idx) / V - 1))
    } else if (body.override) {
      settling = true
      assert.ok(!body.carry)
      let folds = 0
      for (const [a, b] of cross(out)) {
        const left = part(a),
          right = part(b)
        if (left !== 'body' && right !== 'body') continue
        folds++
        if (left === 'fore' || right === 'fore') wristHits++
      }
      trunkPeak = Math.max(trunkPeak, folds)
    }
  }
  assert.ok(settling && !kit.s.body.override && !kit.s.failed && kit.s.body.grounded)
  assert.equal(kit.d.basis, stones[2][3])
  assert.equal(wristHits, 0, '交还时前腕与躯干相交 ' + wristHits + ' 对')
  assert.ok(trunkPeak < 32, '交还时躯干单步自交 ' + trunkPeak)
  assert.ok(volume < 0.02, '手中体积偏差 ' + volume)
})

const at = { x: stones[0][0], z: stones[0][1] - stones[0][2] - 0.735, yaw: 0 }
function pick({ k, step }) {
  step(8)
  assert.ok(k.attach(scruff, true))
  k.pull(0, 0.77, 0.04)
  step(38)
  assert.ok(k.s.body.carry)
}

test('手中开始录制会先松手，第 3 步再抓，连续播放和乱序定位仍复原', async () => {
  const live = garden({ at, delay: 5, auto: false })
  pick(live)
  const { k, tape, step } = live
  tape.record()
  assert.ok(!k.s.active && k.s.body.override && !k.s.body.carry)
  // The pointer no longer belongs to the kitten once recording begins.
  // Compare with that new start, not with the hand still holding it.
  const frames = [look(live)]
  step(3)
  frames.push(look(live))
  assert.ok(k.attach(scruff, true))
  k.pull(0.024, 0.1, 0.03)
  step(4)
  frames.push(look(live))
  k.release()
  step(11)
  frames.push(look(live))
  tape.stop(false)
  const other = garden()
  other.tape.run = copy(tape.run)
  other.tape.play()
  for (const frame of frames) {
    other.step(frame.tick - other.tape.t)
    assert.deepEqual(look(other), frame)
  }
  for (const frame of frames.reverse()) {
    assert.ok(await other.tape.seek(frame.tick))
    assert.deepEqual(look(other), frame)
  }
})

for (const stage of ['落下', '交回'])
  test(stage + '时开始录制，连续播放、反复定位和异页一致', async () => {
    await prove(stage, {
      options: { at, delay: 0, auto: false },
      setup(g) {
        pick(g)
        const { k, step, until } = g,
          b = k.s.body
        k.release()
        step(2)
        assert.ok(b.override && !b.carry && b.h > 0.2)
        if (stage === '交回') {
          until('等待脚掌着地', () => b.handback && b.step - b.handback.from >= b.handback.duration - 4, 170)
          assert.ok(b.override)
        }
      },
      steps: 18,
      every: 3
    })
  })
