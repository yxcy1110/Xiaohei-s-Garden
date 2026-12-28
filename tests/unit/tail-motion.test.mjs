import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from '#three/three.module.js'
import { HZ, TICKS_PER_FRAME } from '#core/time.mjs'
import { defaults, sample } from '#animation/motion.mjs'
import { subdivide } from '#character/mesh/binding.mjs'
import { signedVolume } from '#character/mesh/measure.mjs'
import { WorldCat } from '#character/physics/world-cat.mjs'
import { captureDynamics, restoreCheckpoint } from '#character/playback/checkpoint.mjs'
import { pack, unpack } from '#game/replay/pack.mjs'
import { compact, expand } from '#studio/playback/bookmarks.mjs'
import { loadClip } from '#tools/build/content.mjs'
import { K, r, rest, idx, cross } from '#tests/support/character.mjs'

function physics(p) {
  r.pose(p)
  const s = new WorldCat(r, rest)
  s.toggle(true)
  s.mix = 1
  s.seek()
  return s
}

function checkChain({ base, links, n, low }) {
  let from = base,
    dir = n
  for (const l of links) {
    assert.ok(Math.abs(l.p.distanceTo(from) - l.length * l.stretch) < 1e-10)
    assert.ok(l.dir.angleTo(dir) < Math.min(0.231, l.length * 3.43) + 1e-8)
    from = l.p
    dir = l.dir
  }
  assert.ok(low >= 0, '尾巴穿地 ' + low)
}

// Drive the real socket and hocks together while holding all animation keys
// fixed. This isolates tail inertia from steering, breathing and the gait.
function fixture(extra) {
  const s = physics({
    ...defaults,
    'tail.unit': 1,
    'tail.arc': 0,
    'tail1.up': 33,
    'tail2.up': -2,
    'tail3.up': -10,
    ...extra
  })
  const u = r.unit,
    origin = u.base.clone(),
    ids = [...u.rim.map(i => 3 * i), ...u.legs],
    v = new Vector3()
  function move(x = 0, y = 0, yaw = 0) {
    const m = s.rig.matrices[1].makeRotationY(yaw)
    for (const i of ids) {
      v.fromArray(r.cPose, i).sub(origin).applyMatrix4(m).add(origin)
      v.x += x
      v.y += y
      v.toArray(s.rig.cPose, i)
    }
    s.tailMotion.step()
    checkChain(u)
    return u.links.at(-1).p.clone().sub(u.base)
  }
  return { s, u, move }
}

test('转髋时弯曲沿十二节依次传到尾尖，保留摆幅且不拉长', () => {
  const { move, u } = fixture()
  const period = HZ / 2
  const waves = u.links.map(() => ({ sin: 0, cos: 0 }))
  for (let i = 0; i < 3 * period; i++) {
    const t = (2 * Math.PI * i) / period
    move(0, 0, -0.38 * Math.sin(t))
    if (i < period) continue
    for (const l of u.links) {
      waves[l.i].sin += l.dir.x * Math.sin(t)
      waves[l.i].cos += l.dir.x * Math.cos(t)
    }
  }
  // Phase of the fundamental gives sub-tick resolution even at the root.
  const delay = waves.map(({ sin, cos }) => (-Math.atan2(cos, sin) * period) / (2 * Math.PI))
  assert.ok(
    delay.every((d, i) => !i || d > delay[i - 1]),
    delay.join(' ')
  )
  assert.ok(Math.abs(delay[0]) < 0.5 && delay.at(-1) > 4 && delay.at(-1) < 10)
  const tip = waves.at(-1)
  assert.ok(Math.hypot(tip.sin, tip.cos) / period > 0.25)
})

test('尾根平移时尾巴留在身后，再小幅回摆收住，跟随量为零或瞬移时不产生惯性', () => {
  const { move, s } = fixture()
  const start = move()
  const positions = Array.from({ length: 90 }, (_, i) => {
    const x = Math.min(12, i + 1) * 0.01
    return move(x, x / 2).sub(start)
  })
  assert.ok(positions[11].x < -0.015 && positions[11].y < -0.006)
  assert.ok(positions.slice(12).some(v => v.x > 0.001 && v.y > 0))
  assert.ok(positions.at(-1).length() < 1e-10 && !s.tailMotion.busy)
  assert.ok(move(1.2, 0.6).distanceTo(start) < 1e-10)
  const locked = fixture({ 'tail1.lag': 0, 'tail2.lag': 0, 'tail3.lag': 0 })
  assert.ok(locked.move().distanceTo(locked.move(0.1, 0.04)) < 1e-10)
})

test('落座时尾巴从两侧绕开后腿，尾端回弯且贴近地面', () => {
  const clip = loadClip('game', '坐姿')
  for (const frame of [0, 14, 56, 70]) {
    for (const side of [-1, 1]) {
      const p = sample(clip, frame)
      for (const k of ['tail.arc', 'tail1.side', 'tail2.side', 'tail3.side']) p[k] *= side
      r.pose(p)
      const u = r.unit,
        reach = u.links.at(-1).p.clone().sub(u.base),
        yaw = u.links.map(l => -side * Math.atan2(l.dir.x, -l.dir.z))
      checkChain(u)
      assert.ok(-side * reach.x > Math.abs(reach.z))
      assert.ok(Math.max(...yaw) - yaw.at(-1) > 0.12)
      assert.ok(u.low < 0.06 && u.gap(r.cPose) < 0.0005)
    }
  }
})

test('低趴时不扫尾，坐下和起身途中尾尖连续收放，坐稳前完成侧摆', () => {
  const p = sample(loadClip('game', '坐姿'), 0)
  r.pose(p)
  const u = r.unit
  function shape(sit) {
    u.aim({ ...p, 'action.sit': sit })
    return u.links.map(l => l.target.toArray())
  }
  assert.deepEqual(shape(49), shape(0))
  assert.deepEqual(shape(90), shape(92))
  assert.notDeepEqual(shape(70), shape(92))

  for (const action of ['坐下', '起身']) {
    const clip = loadClip('game', action)
    const s = physics(sample(clip, 0))
    s.configure(clip.physics)
    let previous, velocity
    for (let i = 1; i <= clip.end * TICKS_PER_FRAME; i++) {
      r.pose(sample(clip, i / TICKS_PER_FRAME))
      s.tick(true)
      checkChain(u)
      const tip = u.links.at(-1).p
      if (previous) {
        const step = tip.clone().sub(previous)
        if (velocity) assert.ok(step.distanceTo(velocity) < 0.027 * u.length, action + ' 第 ' + i + ' 步')
        velocity = step
      }
      previous = tip.clone()
    }
  }
})

test('腾空时尾根蒙皮减轻折痕，保持体积，静止时还原原始轮廓', () => {
  r.pose(sample(loadClip('game', '跳跃'), 17))
  const u = r.unit,
    c = r.cPose.slice(),
    delta = new Float64Array(36)
  const surface = controls => subdivide(K, controls, rest.slice())
  u.solve(c, r.p, r.art.pelvis, { delta })
  assert.deepEqual(surface(c), surface(r.cPose))

  // Deflect only the tip so the socket bones keep the same pose. Compare
  // both skins along each longitudinal line of the subdivided surface.
  delta[33] = 0.2
  u.solve(c, r.p, r.art.pelvis, { delta })
  const smooth = surface(c)
  u.transfer(c)
  const rigid = surface(c)
  function fold(mesh) {
    const point = id => new Vector3().fromArray(mesh, 3 * id)
    return Math.max(
      ...u.rim.map((id, i) => {
        const a = point(u.links[0].relative[i].id),
          b = point(u.links[1].relative[i].id)
        return b.sub(a).angleTo(a.sub(point(id)))
      })
    )
  }
  assert.ok(fold(smooth) < 0.85 * fold(rigid))
  assert.ok(Math.abs(signedVolume(smooth, idx) / signedVolume(rigid, idx) - 1) < 0.0001)
  assert.equal(cross(smooth).length, 0)
})

test('同样力度分别拉尾根、尾中和尾尖，受力处跟手，尾端保留不同摆幅', () => {
  function pull(band) {
    const s = physics(sample(loadClip('game', '站立'), 0))
    s.tailMotion.step()
    const { links } = r.unit,
      tip = links.at(-1).p,
      start = tip.clone()
    s.at(K.controls[links[band].relative[0].id], false)
    assert.ok(s.tailPicked())
    const finger = s.grip.position().clone()
    s.pull(0.24, 0.12, 0)
    for (let i = 0; i < 64; i++) s.tailMotion.step()
    return { held: s.grip.position().distanceTo(finger), swing: tip.distanceTo(start) }
  }
  const root = pull(1),
    middle = pull(5),
    tip = pull(10)
  assert.ok(root.held > 0.016 && middle.held > 0.06 && tip.held > 0.1)
  assert.ok(root.swing < 0.78 * middle.swing && middle.swing < 0.94 * tip.swing)
})

test('提拉尾尖的手松开后回归原形，四肢和躯干不受独立尾巴的冲量', () => {
  const { s, move } = fixture()
  const start = move(),
    before = s.rig.cPose.slice()
  s.at(K.controls[K.regions.tail.at(-1)], false)
  assert.ok(s.tailPicked())
  s.pull(0.18, 0.12, 0)
  let held
  for (let i = 0; i < 24; i++) held = move()
  assert.ok(held.x - start.x > 0.06 && held.y > start.y)
  for (let i = 0; i < before.length; i++)
    if (!s.detached.mask[Math.floor(i / 3)]) assert.equal(s.rig.cPose[i], before[i])
  s.release()
  for (let i = 0; i < HZ; i++) move()
  assert.ok(move().distanceTo(start) < 1e-10 && !s.tailMotion.busy)
})

test('坐卧时逆着尾巴大力推向身体，尾巴不翻向、不穿地，松开时也绕开后腿', () => {
  for (const [action, index, pull] of [
    ['坐姿', -1, [0.87, -0.36, -0.35]],
    ['熟睡', -1, [-0.5, 0.19, 0.85]],
    ['熟睡', 100, [-0.675, 0.113, 0.729]]
  ]) {
    const s = physics(sample(loadClip('game', action), 0))
    const u = r.unit,
      tip = u.links.at(-1).p,
      previous = tip.clone()
    s.at(K.controls[K.regions.tail.at(index)], false)
    assert.ok(s.tailPicked())
    s.pull(...pull)
    for (let i = 0; i < 72; i++) {
      if (i === 35) s.release()
      s.tailMotion.step()
      checkChain(u)
      assert.ok(tip.distanceTo(previous) < 0.08)
      assert.ok(u.gap(s.tailMotion.cage) < 0.0005)
      previous.copy(tip)
    }
  }
})

test('旧录像从臀部接缝复算尾根，新录像保留踏石抬身前的采样位置', () => {
  const clip = loadClip('game', '扑地')
  const s = physics(sample(clip, 0))
  s.configure(clip.physics)
  const step = i => {
    r.pose(sample(clip, i / TICKS_PER_FRAME))
    s.tick(true)
  }
  const tick = TICKS_PER_FRAME
  for (let i = 1; i <= tick; i++) step(i)
  const old = unpack(JSON.parse(JSON.stringify(pack(captureDynamics(s)))))
  const socket = old.tailSocket
  delete old.tailSocket
  assert.ok(Math.abs(new Vector3().fromArray(old.tail.last).length() - 1) < 1e-12)
  step(tick + 1)
  const expected = captureDynamics(s)
  restoreCheckpoint(s, clip, old)
  assert.deepEqual(s.tailMotion.socket.toArray(), socket)
  step(tick + 1)
  assert.deepEqual(captureDynamics(s).tail, expected.tail)

  // A carried kitten may be lifted clear of a stone after the physics tick.
  for (let i = 1; i < s.rig.cPose.length; i += 3) s.rig.cPose[i] += 0.06
  const shifted = unpack(JSON.parse(JSON.stringify(pack(captureDynamics(s)))))
  restoreCheckpoint(s, clip, shifted)
  assert.deepEqual(s.tailMotion.socket.toArray(), expected.tailSocket)
})

test('腾空时恢复压缩物理书签，着地后的尾巴和连续播放逐位相同', () => {
  const clip = loadClip('game', '跳跃')
  const mark = 21 * TICKS_PER_FRAME,
    last = 27 * TICKS_PER_FRAME
  const s = physics(sample(clip, 0))
  s.configure(clip.physics)
  function advance(from, to) {
    for (let i = from + 1; i <= to; i++) {
      r.pose(sample(clip, i / TICKS_PER_FRAME))
      s.tick(true)
      checkChain(r.unit)
    }
  }
  advance(0, mark)
  const saved = captureDynamics(s)
  assert.ok(saved.busy && saved.valid)
  assert.ok(!s.body.grounded)
  advance(mark, last)
  const expected = captureDynamics(s)
  assert.ok(s.body.grounded && s.body.lastLanding > saved.tick)
  const restored = expand(compact(saved), s, clip, mark, saved)
  restoreCheckpoint(s, clip, restored)
  advance(mark, last)
  const resumed = captureDynamics(s)
  assert.deepEqual(resumed.events, expected.events)
  assert.deepEqual(resumed.tailSocket, expected.tailSocket)
  assert.deepEqual(resumed.tail, expected.tail)
  assert.deepEqual(s.rig.cPose, expected.positions.cPose)
})
