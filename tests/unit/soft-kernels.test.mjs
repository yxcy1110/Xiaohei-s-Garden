import assert from 'node:assert/strict'
import test from 'node:test'
import { sample } from '#animation/motion.mjs'
import { displacement } from '#character/mesh/binding.mjs'
import { WorldCat } from '#character/physics/world-cat.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { K, inverses, rest } from '#tests/support/character.mjs'
import { gameLibrary } from '#tools/build/content.mjs'

const clip = gameLibrary().疾跑
function kitten() {
  const rig = new Rig(K, inverses).pose(sample(clip, 0))
  const s = new WorldCat(rig, rest)
  s.configure(clip.physics)
  s.toggle(true)
  s.mix = 1
  s.seek()
  return s
}
function plain() {
  const engine = globalThis.WebAssembly
  try {
    globalThis.WebAssembly = undefined
    return kitten()
  } finally {
    globalThis.WebAssembly = engine
  }
}
test('四轮软体约束切换独立尾巴和提起时，与无 WebAssembly 的每轮结果逐位相同', () => {
  const fast = kitten(),
    ref = plain()
  assert.ok(fast.constraints && fast.binding)
  assert.equal(ref.constraints, null)
  assert.equal(ref.binding, null)
  assert.deepEqual(fast.ctrl, ref.ctrl)
  const rounds = []
  let checked = 0
  for (const s of [ref, fast]) {
    const floor = s.floor
    s.floor = (...args) => {
      for (const a of [s.p, s.lam, s.accum]) {
        if (s === ref) rounds.push(a.slice())
        else assert.deepEqual(a, rounds.shift())
      }
      if (s === fast) checked++
      floor(...args)
    }
  }
  for (let i = 0; i < 24; i++) {
    const p = sample(clip, (clip.end * i) / 24)
    p['tail.unit'] = +(i >= 5 && i < 19)
    for (const s of [ref, fast]) {
      s.authored.pose(p)
      if (i === 7) s.at([0, 2.41, 0])
      if (i >= 7 && i < 14) s.pull(0.04 * (i - 7), 0.12 * (i - 7), 0.01)
      if (i === 14) s.release()
      s.tick(true)
      s.displace()
    }
    assert.equal(rounds.length, 0)
    for (const key of ['p', 'off', 'vel', 'ctrl']) assert.deepEqual(fast[key], ref[key], key + ' step ' + i)
    assert.equal(fast.failed, false)
  }
  assert.equal(checked, 4 * 24)
})
test('24 项带符号绑定保留双精度累加顺序和零的符号', () => {
  const s = kitten(),
    base = s.ctrl.slice(),
    wanted = base.slice()
  for (const amplitude of [0, 1e-7, 0.5, 1e5]) {
    for (let i = 0; i < s.off.length; i++) s.off[i] = Math.sin(i * 0.79) * amplitude
    for (let i = 0; i < base.length; i++) base[i] = amplitude ? s.rig.cPose[i] : -0
    displacement(K, s.off, base, wanted)
    s.binding.displace(s.off, base)
    assert.deepEqual(s.ctrl, wanted)
  }
})

test('分层前后每次正反扫都保留同一节点的写回顺序，跳过任意局部约束也一样', () => {
  const s = kitten(),
    ref = plain()
  const skip = (count, period) => Uint8Array.from({ length: count }, (_, i) => +(i % period === 0))
  const partial = { edge: skip(s.lam.length, 3), tet: skip(s.accum.length, 7) }
  const empty = { edge: skip(s.lam.length, 1), tet: skip(s.accum.length, 1) }
  // A single surviving item has to fill both lanes without advancing twice.
  const oneEdge = { edge: empty.edge.slice(), tet: empty.tet }
  const oneCell = { edge: empty.edge, tet: empty.tet.slice() }
  oneEdge.edge[2] = 0
  oneCell.tet[3] = 0
  for (const key of ['p', 'lam', 'accum']) {
    for (let i = 0; i < s[key].length; i++) s[key][i] += Math.sin(0.97 * i) * 0.005
    ref[key].set(s[key])
  }
  for (const mask of [null, partial, oneEdge, empty, oneCell, partial, null]) {
    ref.detached = mask
    for (const dir of [-1, 1, 1, -1]) {
      const relax = 1.8 + dir * 0.23
      s.constraints.solve(dir, relax, mask)
      ref.projectConstraints(dir, relax)
      for (const key of ['p', 'lam', 'accum']) assert.deepEqual(s[key], ref[key], key)
    }
  }
})
