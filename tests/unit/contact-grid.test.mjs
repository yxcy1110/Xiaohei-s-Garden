import assert from 'node:assert/strict'
import test from 'node:test'
import { WorldCat } from '#character/physics/world-cat.mjs'
import { r, rest } from '#tests/support/character.mjs'

test('共用对角线时，两片三角形的扫掠范围仍各自取六个端点', () => {
  const { self } = new WorldCat(r, rest)
  const { p, old, t, box } = self
  for (const sign of [1, -1]) {
    for (let i = 0; i < p.length; i++) {
      p[i] = sign * ((i % 7) - 3)
      old[i] = -sign * ((i % 11) - 5)
    }
    box.fill(NaN)
    for (const region of self.r) {
      region.ready = false
      self.boxes(region)
    }
    for (let i = 0; i < t.length; i += 3) {
      for (let axis = 0; axis < 3; axis++) {
        const ends = []
        for (let j = i; j < i + 3; j++) {
          const a = 3 * t[j] + axis
          ends.push(p[a], old[a])
        }
        assert.equal(box[2 * i + axis], Math.min(...ends))
        assert.equal(box[2 * i + axis + 3], Math.max(...ends))
      }
    }
  }
})

test('入格筛选保留哈希别名、跨格去重、间隙边界与原有溢出顺序', () => {
  const { self } = new WorldCat(r, rest)
  const a = { ready: true, tri: [0, 1], box: [-0.1, -0.1, 0, 0.15, 0.15, 0] }
  const b = { ready: true, tri: [2, 3, 4, 5, 6, 7], box: [-0.1, -0.1, 0, 4097, 0.15, 0.017] }
  for (const i of a.tri) self.box.set(a.box, 6 * i)
  // (-1,-1,0) and (1,1,0) alias. Triangle 4 spans both cells.
  for (const [i, x, z] of [
    [2, -0.09, 0],
    [3, 0.13, 0],
    [5, 0.13, 0.017],
    [6, 0.13, 0.017 - Number.EPSILON]
  ])
    self.box.set([x, x, z, x, x, z], 6 * i)
  self.box.set(a.box, 6 * 4)
  self.box.set([4096.13, 0.13, 0, 4096.13, 0.13, 0], 6 * 7)
  const scan = () => {
    const pairs = []
    self.pair = (i, j) => pairs.push([i / 3, j / 3])
    self.scan(a, b, 0)
    return pairs
  }
  self.ticket = 0xfffffffe
  self.seen.fill(1)
  const ordered = a.tri.flatMap(i => [6, 4, 3, 2].map(j => [i, j]))
  assert.deepEqual(scan(), ordered)
  assert.equal(self.ticket, 2)
  assert.deepEqual(scan(), ordered)
  assert.equal(self.ticket, 4)
  // At capacity the hash enumerates in reverse. Even a rejected triangle
  // must count toward overflow, which switches to mesh order without tickets.
  self.nodes = new Uint16Array(2)
  b.tri = [2, 3]
  assert.deepEqual(scan(), [
    [0, 3],
    [0, 2],
    [1, 3],
    [1, 2]
  ])
  assert.equal(self.ticket, 6)
  b.tri.push(7)
  assert.deepEqual(scan(), [
    [0, 2],
    [0, 3],
    [1, 2],
    [1, 3]
  ])
  assert.equal(self.ticket, 6)
})

test('同侧极浅接触与跨面扫掠仍保留原来的法线和深度', () => {
  const { self } = new WorldCat(r, rest)
  self.move = 0.04
  self.old.fill(0)
  self.old[0] = 0.02
  self.best = 0
  const check = x => self.check(0, 1, 2, 3, 1, -1, 0, 0, x, 0, 0, true)
  check(0.017)
  assert.equal(self.best, 0)
  check(0.017 - Number.EPSILON)
  assert.equal(self.best, Number.EPSILON)
  assert.equal(self.cross, false)
  check(-0.02)
  assert.equal(self.best, 0.017 + 0.02)
  assert.equal(self.nx, 1)
  assert.equal(self.cross, true)
})
