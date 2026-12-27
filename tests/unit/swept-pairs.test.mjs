import assert from 'node:assert/strict'
import test from 'node:test'
import { WorldCat } from '#character/physics/world-cat.mjs'
import { SelfContact } from '#character/physics/self-contact.mjs'
import { bridgeX, bridgeZ } from '#game/world/terrain/terrain.mjs'
import { garden } from '#tests/support/replay-garden.mjs'
import { r, rest } from '#tests/support/character.mjs'

// Exhaustive reference for a candidate that passed the rest-space seam test.
// Retain the solver's tie-breaking order and all its continuous contact tests.
function narrow(a, b) {
  const t = this.t
  this.best = 0
  for (let k = 0; k < 3; k++) this.vf(t[a + k], t[b], t[b + 1], t[b + 2])
  for (let k = 0; k < 3; k++) this.vf(t[b + k], t[a], t[a + 1], t[a + 2])
  for (let j = 0; j < 3; j++)
    for (let k = 0; k < 3; k++) this.ee(t[a + j], t[a + ((j + 1) % 3)], t[b + k], t[b + ((k + 1) % 3)])
}
function exhaustive(a, b) {
  const t = this.t,
    p = this.rest
  for (let j = 0; j < 3; j++)
    for (let k = 0; k < 3; k++) {
      const u = 3 * t[a + j],
        v = 3 * t[b + k]
      const x = p[u] - p[v],
        y = p[u + 1] - p[v + 1],
        z = p[u + 2] - p[v + 2]
      if (x * x + y * y + z * z < 0.0121) return
    }
  narrow.call(this, a, b)
  if (this.best > 0) this.project()
}

test('扫掠保持同向分离才可省去细查，步中交叉、退化边和临界距离与逐对检查一致', () => {
  const sim = new WorldCat(r, rest),
    self = sim.self
  const a = self.r[5].tri[0] * 3,
    b = self.r[6].tri[0] * 3
  const ids = [...self.t.slice(a, a + 3), ...self.t.slice(b, b + 3)]
  const hit = () =>
    self.best ? [self.best, self.i, self.j, self.k, self.l, self.nx, self.ny, self.nz, self.cross] : null
  let calls = 0
  for (const method of ['vf', 'ee']) {
    const check = self[method]
    self[method] = function (...args) {
      calls++
      return check.apply(this, args)
    }
  }
  self.which = 7
  self.move = 0.25
  // Advance both planes together by 0.2, or swap their order midway.
  const plane = (z, tilt = 0, flat = false) => [
    [0, 0, z],
    [0.08, 0, z + tilt],
    [0.04, flat ? 0 : 0.08, z - tilt]
  ]
  const cases = [
    [plane(0), plane(0.05), plane(0.2), plane(0.25), 0],
    [plane(0, 0.003), plane(0.05, -0.003), plane(0.2, -0.003), plane(0.25, 0.003), 0],
    [plane(0), plane(0.12), plane(0.12), plane(0), 15],
    [plane(0), plane(0.12, 1e-12, true), plane(0.12), plane(0, -1e-12, true), 15],
    [plane(0), plane(0.017 - 1e-10), plane(0.2), plane(0.217 - 1e-10), 15],
    [plane(0), plane(0.017 + 1e-10), plane(0.2), plane(0.217 + 1e-10), 15]
  ]
  let crossings = 0
  for (let k = 0; k < 3; k++)
    for (const [u, v] of [
      [a, b],
      [b, a]
    ])
      for (const [A, B, C, D, n] of cases) {
        for (const [pos, points] of [
          [self.old, [...A, ...B]],
          [self.p, [...C, ...D]]
        ])
          for (const [i, id] of ids.entries())
            for (let j = 0; j < 3; j++) pos[3 * id + ((j + k) % 3)] = points[i][j]
        narrow.call(self, u, v)
        const expected = hit()
        if (expected && self.cross) crossings++
        calls = 0
        self.pair(u, v)
        assert.equal(calls, n)
        assert.deepEqual(hit(), expected)
      }
  assert.ok(crossings >= 6)
})

test('桥中向栏杆疾跑起跳，从第一步到落地的投影顺序和节点与完整检测相同', () => {
  const yaw = Math.atan2(-0.16, -1)
  const { k, d, step } = garden({ auto: false, at: { x: bridgeX - 2.1, z: bridgeZ, yaw }, delay: 5 })
  const { s } = k,
    live = s.self,
    reference = new SelfContact(s)
  const initial = s.p.slice(),
    expected = s.p.slice(),
    solve = live.solve
  reference.pair = exhaustive
  let contacts = 0,
    jump = 0
  live.solve = function () {
    initial.set(s.p)
    reference.old.set(this.old)
    reference.ready = this.ready
    const before = reference.count
    reference.solve()
    expected.set(s.p)
    s.p.set(initial)
    const count = this.count
    solve.call(this)
    assert.equal(this.count - count, reference.count - before)
    assert.deepEqual(this.totals, reference.totals)
    assert.deepEqual(s.p, expected)
    contacts += this.count - count
  }
  const keys = { x: Math.sin(yaw), z: Math.cos(yaw), fast: true }
  for (let i = 1; i <= 228; i++) {
    if (i === 87) d.request('跳跃')
    if (i === 95) {
      live.ticket = 0xfffffffe
      live.serial = 0x7ffffffe
    }
    step(1, i <= 40 ? {} : keys)
    if (k.st.id === '跳跃') jump++
  }
  assert.ok(contacts > 0)
  assert.equal(jump, 121)
  assert.ok(k.st.z < bridgeZ - 7 && k.st.y > 0)
})
